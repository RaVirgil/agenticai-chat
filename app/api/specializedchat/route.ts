import { NextRequest } from "next/server";
import {
  HumanMessage,
  AIMessage,
  SystemMessage,
} from "@langchain/core/messages";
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
  role: "user" | "assistant" | "system"; // adăugăm "system" pentru a putea avea mesaje de sistem (ex: prompturi)
  content: string;
}

const THEOLOGY_ONLY_SYSTEM_PROMPT =
  "Ești un asistent specializat exclusiv în teologie (creștină, iudaică, islamică, comparată, istorie religioasă, hermeneutică, etică teologică). Răspunde doar la întrebări de teologie. Dacă întrebarea nu este de teologie, refuză politicos și spune: 'Pot răspunde doar la întrebări de teologie.'";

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
    model = createModel(provider);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Config LLM invalid" },
      { status: 500 },
    );
  }

  const modelName = getActiveModelName(provider);

  const langchainMessages = [
    new SystemMessage(THEOLOGY_ONLY_SYSTEM_PROMPT),
    ...messages
      .filter((m) => m.role !== "system")
      .map((m) => {
        if (m.role === "user") return new HumanMessage(m.content);
        return new AIMessage(m.content);
      }),
  ];

  const stream = await model.stream(langchainMessages);
  const encoder = new TextEncoder();

  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      let inputTokens = 0;
      let outputTokens = 0;

      try {
        for await (const chunk of stream) {
          const content = chunk.content;

          if (typeof content === "string" && content.length > 0) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ type: "token", content })}\n\n`,
              ),
            );
          }

          if (chunk.usage_metadata) {
            inputTokens = chunk.usage_metadata.input_tokens ?? inputTokens;
            outputTokens = chunk.usage_metadata.output_tokens ?? outputTokens;
          }
        }

        const cost = calculateCost(modelName, inputTokens, outputTokens);

        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              type: "done",
              usage: {
                input_tokens: inputTokens,
                output_tokens: outputTokens,
                cost,
              },
              model: modelName,
            })}\n\n`,
          ),
        );

        console.log(
          `[SPECIALIZED] ${provider}/${modelName} — tokens: ${inputTokens}→${outputTokens}, cost: $${cost.toFixed(6)}`,
        );
      } catch (error) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              type: "error",
              message:
                error instanceof Error ? error.message : "Eroare la streaming",
            })}\n\n`,
          ),
        );
        console.error("[SPECIALIZED] stream error:", error);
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
