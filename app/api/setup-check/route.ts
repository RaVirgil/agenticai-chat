/**
 * Endpoint de verificare a setup-ului.
 *
 * Cheamă LLM-ul configurat cu un mesaj scurt. Dacă răspunde, setup-ul e OK.
 * Suportă cele 4 providers: azureopenai, gemini, openai, anthropic.
 */

import { NextRequest } from "next/server";
import { HumanMessage } from "@langchain/core/messages";
import {
  createModel,
  readProviderFromEnv,
  getActiveModelName,
  type LlmProvider,
} from "@/lib/llm";
import { calculateCost } from "@/lib/cost";

export const runtime = "nodejs";

interface ConfigStatus {
  provider: LlmProvider | "unknown";
  missing: string[];
}

/**
 * Verifică prezența variabilelor necesare pentru providerul ales.
 * Întoarce lista de variabile lipsă (gol = OK).
 */
function checkConfig(): ConfigStatus {
  const raw = (process.env.LLM_PROVIDER ?? "").toLowerCase();

  if (raw === "azureopenai") {
    const required = [
      "AZURE_OPENAI_API_KEY",
      "AZURE_OPENAI_API_INSTANCE_NAME",
      "AZURE_OPENAI_API_DEPLOYMENT_NAME",
      "AZURE_OPENAI_API_VERSION",
    ];
    const missing = required.filter((v) => !process.env[v]);
    return { provider: "azureopenai", missing };
  }

  if (raw === "gemini") {
    const missing = !process.env.GOOGLE_API_KEY ? ["GOOGLE_API_KEY"] : [];
    return { provider: "gemini", missing };
  }

  if (raw === "openai") {
    const missing = !process.env.OPENAI_API_KEY ? ["OPENAI_API_KEY"] : [];
    return { provider: "openai", missing };
  }

  if (raw === "anthropic") {
    const missing = !process.env.ANTHROPIC_API_KEY ? ["ANTHROPIC_API_KEY"] : [];
    return { provider: "anthropic", missing };
  }

  return { provider: "unknown", missing: ["LLM_PROVIDER"] };
}

export async function GET(_request: NextRequest) {
  // Pas 1: verifică config-ul ÎNAINTE să cheme modelul
  const config = checkConfig();

  if (config.provider === "unknown") {
    return Response.json({
      ok: false,
      stage: "config",
      message:
        `LLM_PROVIDER lipsă sau invalid. Acceptat: azureopenai | gemini | openai | anthropic. ` +
        `Source fișierul ~/.llm_* potrivit sau setează în .env.local.`,
      provider: process.env.LLM_PROVIDER ?? "(nesetat)",
    });
  }

  if (config.missing.length > 0) {
    return Response.json({
      ok: false,
      stage: "config",
      message: `Variabile lipsă pentru ${config.provider}: ${config.missing.join(", ")}. Source fișierul ~/.llm_* potrivit sau setează în .env.local.`,
      provider: config.provider,
      missing: config.missing,
    });
  }

  // Pas 2: invoke model
  try {
    const provider = readProviderFromEnv();
    const modelName = getActiveModelName(provider);
    const model = createModel(provider);

    const startTime = Date.now();
    const response = await model.invoke([
      new HumanMessage(
        "Răspunde cu un singur cuvânt: OK. Nu adăuga nimic altceva.",
      ),
    ]);
    const duration = Date.now() - startTime;

    const usage = response.usage_metadata;
    const inputTokens = usage?.input_tokens ?? 0;
    const outputTokens = usage?.output_tokens ?? 0;
    const cost = calculateCost(modelName, inputTokens, outputTokens);

    return Response.json({
      ok: true,
      stage: "complete",
      message: "Setup verificat cu succes! Ești gata pentru Lab 1. ✅",
      provider,
      model: modelName,
      reply: String(response.content).trim(),
      duration_ms: duration,
      tokens: {
        input: inputTokens,
        output: outputTokens,
      },
      cost_usd: cost,
    });
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : String(error);

    // Heuristice pentru mesaje mai prietenoase
    let friendlyMessage = errorMessage;
    const lower = errorMessage.toLowerCase();

    if (lower.includes("api key") || lower.includes("apikey") || lower.includes("authentication") || lower.includes("401")) {
      friendlyMessage = `API key invalid sau revocat. Verifică valoarea.\nDetalii: ${errorMessage}`;
    } else if (lower.includes("quota") || lower.includes("rate limit") || lower.includes("429")) {
      friendlyMessage = `Quota / rate limit depășit. Așteaptă 60s și reîncearcă.\nDetalii: ${errorMessage}`;
    } else if (lower.includes("not found") || lower.includes("model") || lower.includes("404")) {
      friendlyMessage = `Modelul/deployment-ul nu există sau e indisponibil. Verifică numele.\nDetalii: ${errorMessage}`;
    } else if (lower.includes("network") || lower.includes("econnrefused") || lower.includes("etimedout")) {
      friendlyMessage = `Problemă de rețea. Verifică conexiunea sau VPN-ul (Azure necesită uneori VPN corporate).\nDetalii: ${errorMessage}`;
    }

    return Response.json({
      ok: false,
      stage: "invoke",
      message: friendlyMessage,
      raw_error: errorMessage,
    });
  }
}
