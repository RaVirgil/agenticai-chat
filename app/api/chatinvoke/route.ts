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

interface Usage {
  input_tokens: number;
  output_tokens: number;
  cost: number;
}

// Schimbare față de varianta cu stream:
// la invoke(), conținutul final poate veni fie ca string simplu,
// fie ca structură compusă. Normalizăm totul la un singur string
// înainte să-l trimitem înapoi în JSON către frontend.
function extractTextContent(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (
          part &&
          typeof part === "object" &&
          "text" in part &&
          typeof (part as { text?: unknown }).text === "string"
        ) {
          return (part as { text: string }).text;
        }
        return "";
      })
      .join("");
  }

  return "";
}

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

  const langchainMessages = messages.map((message) =>
    message.role === "user"
      ? new HumanMessage(message.content)
      : new AIMessage(message.content),
  );

  try {
    // Schimbarea principală față de ruta /api/chat:
    // aici NU mai cerem model.stream(...), ci model.invoke(...).
    // Asta înseamnă că așteptăm răspunsul complet dintr-o singură bucată,
    // în loc să primim chunks token-by-token.
    const result = await model.invoke(langchainMessages);

    // În varianta cu stream, frontendul construia răspunsul treptat din tokeni.
    // Aici extragem direct conținutul complet al răspunsului final.
    const content = extractTextContent(result.content);

    // La invoke(), usage-ul vine atașat răspunsului final.
    // Nu mai acumulăm tokenii într-o buclă for-await; îi citim direct o singură dată.
    const inputTokens = result.usage_metadata?.input_tokens ?? 0;
    const outputTokens = result.usage_metadata?.output_tokens ?? 0;
    const usage: Usage = {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      cost: calculateCost(modelName, inputTokens, outputTokens),
    };

    console.log(
      `[CHATINVOKE] ${provider}/${modelName} — tokens: ${inputTokens}→${outputTokens}, cost: $${usage.cost.toFixed(6)}`,
    );

    // Schimbare importantă pentru frontend:
    // în loc să returnăm un stream SSE, returnăm JSON clasic cu
    // răspunsul complet + usage. Din cauza asta, pagina /chatinvoke
    // folosește response.json() și NU mai citește reader/readable stream.
    return Response.json({ content, usage, model: modelName });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Eroare la generarea răspunsului",
      },
      { status: 500 },
    );
  }
}
