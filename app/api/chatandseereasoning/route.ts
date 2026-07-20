/**
 * Endpoint pentru chat cu reasoning vizibil (pasul avansat).
 *
 * Diferența față de /api/chat:
 *   - construim modelul cu { reasoning: true } (extended thinking / thoughts /
 *     reasoning summaries, în funcție de provider);
 *   - pe lângă tokenii de text, extragem și blocurile de "reasoning" din răspuns
 *     și le trimitem separat către browser prin SSE (type: "reasoning").
 *
 * Nu toate modelele divulgă reasoning. Dacă modelul nu emite niciun bloc de
 * reasoning, frontendul afișează un mesaj informativ.
 */

import { NextRequest } from "next/server";
import { HumanMessage, AIMessage } from "@langchain/core/messages";
import {
  createModel,
  readProviderFromEnv,
  getActiveModelName,
  type LlmProvider,
} from "@/lib/llm";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { calculateCost } from "@/lib/cost";

export const runtime = "nodejs";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

// Extrage textul reasoning-ului dintr-un bloc de content standardizat LangChain v1.
// Blocurile de tip "reasoning" au un câmp `reasoning`; unele providere folosesc
// varianta provider-native "thinking" cu câmp `thinking`.
function extractReasoningText(block: unknown): string | null {
  if (!block || typeof block !== "object") return null;
  const b = block as { type?: string; reasoning?: unknown; thinking?: unknown };
  if (b.type === "reasoning" && typeof b.reasoning === "string") {
    return b.reasoning;
  }
  if (b.type === "thinking" && typeof b.thinking === "string") {
    return b.thinking;
  }
  return null;
}

// Extrage textul propriu-zis (răspunsul) dintr-un bloc de content.
function extractText(block: unknown): string | null {
  if (!block || typeof block !== "object") return null;
  const b = block as { type?: string; text?: unknown };
  if (b.type === "text" && typeof b.text === "string") {
    return b.text;
  }
  return null;
}

// Endpointul principal pentru chat cu reasoning vizibil.
export async function POST(request: NextRequest) {
  const body = await request.json();
  const { messages }: { messages: ChatMessage[] } = body;

  if (!messages || messages.length === 0) {
    return Response.json({ error: "Lipsă messages" }, { status: 400 });
  }

  let provider: LlmProvider;
  let model: BaseChatModel;
  try {
    provider = readProviderFromEnv();
    // Aici e diferența cheie: cerem modelului să expună reasoning-ul.
    model = createModel(provider, { reasoning: true });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Config LLM invalid" },
      { status: 500 },
    );
  }

  const modelName = getActiveModelName(provider);

  // Transformăm mesajele în obiecte LangChain (HumanMessage / AIMessage).
  const langchainMessages = messages.map((m) =>
    m.role === "user" ? new HumanMessage(m.content) : new AIMessage(m.content),
  );

  // Începem streaming-ul răspunsului de la model.
  const stream = await model.stream(langchainMessages);
  const encoder = new TextEncoder();

  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      let inputTokens = 0;
      let outputTokens = 0;
      let hadReasoning = false;

      const send = (payload: Record<string, unknown>) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(payload)}\n\n`),
        );
      };

      try {
        for await (const chunk of stream) {
          // 1) Reasoning + text din blocurile standardizate (contentBlocks).
          //    Cu reasoning activat, content-ul vine ca listă de blocuri, nu string.
          const blocks = chunk.contentBlocks ?? [];
          for (const block of blocks) {
            const reasoning = extractReasoningText(block);
            if (reasoning) {
              hadReasoning = true;
              send({ type: "reasoning", content: reasoning });
              continue;
            }
            const text = extractText(block);
            if (text) {
              send({ type: "token", content: text });
            }
          }

          // 2) Fallback: unele providere (ex. xAI/Grok prin API OpenAI-compatibil)
          //    trimit reasoning-ul în additional_kwargs.reasoning_content.
          const reasoningContent = (
            chunk.additional_kwargs as
              | { reasoning_content?: unknown }
              | undefined
          )?.reasoning_content;
          if (
            typeof reasoningContent === "string" &&
            reasoningContent.length > 0
          ) {
            hadReasoning = true;
            send({ type: "reasoning", content: reasoningContent });
          }

          // 3) Fallback: modele fără reasoning trimit content ca string simplu.
          if (
            blocks.length === 0 &&
            typeof chunk.content === "string" &&
            chunk.content.length > 0
          ) {
            send({ type: "token", content: chunk.content });
          }

          // 4) Usage: unele providere (Anthropic, Gemini) trimit input_tokens
          //    într-un chunk timpuriu, iar ultimul chunk raportează 0. Nu
          //    suprascriem cu ultima valoare — păstrăm maximul văzut (input
          //    apare o singură dată; output e cumulativ, deci maximul = totalul).
          if (chunk.usage_metadata) {
            inputTokens = Math.max(
              inputTokens,
              chunk.usage_metadata.input_tokens ?? 0,
            );
            outputTokens = Math.max(
              outputTokens,
              chunk.usage_metadata.output_tokens ?? 0,
            );
          }
        }

        const cost = calculateCost(modelName, inputTokens, outputTokens);

        send({
          type: "done",
          usage: {
            input_tokens: inputTokens,
            output_tokens: outputTokens,
            cost,
          },
          model: modelName,
          hadReasoning,
        });

        console.log(
          `[REASONING] ${provider}/${modelName} — tokens: ${inputTokens}→${outputTokens}, reasoning: ${hadReasoning}, cost: $${cost.toFixed(6)}`,
        );
      } catch (error) {
        send({
          type: "error",
          message:
            error instanceof Error ? error.message : "Eroare la streaming",
        });
        console.error("[REASONING] stream error:", error);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
