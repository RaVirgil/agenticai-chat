/**
 * Provider abstraction pentru LangChain v1 — Lab 1 starter
 *
 * Aliniat cu convenția din Health Investigator standalone, demo lab 1:
 *   - LLM_PROVIDER: "azureopenai" | "gemini" | "openai" | "anthropic"
 *   - Azure: AZURE_OPENAI_* (5 variabile)
 *   - Gemini: GOOGLE_API_KEY + GEMINI_MODEL
 *   - OpenAI: OPENAI_API_KEY + OPENAI_MODEL
 *   - Anthropic: ANTHROPIC_API_KEY + ANTHROPIC_MODEL
 *
 * Cursantul își sursează fișierul ~/.llm_* potrivit înainte de `pnpm dev`,
 * sau folosește .env.local pentru variabile.
 */

import { AzureChatOpenAI, ChatOpenAI } from "@langchain/openai";
import { ChatAnthropic } from "@langchain/anthropic";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";

export type LlmProvider = "azureopenai" | "gemini" | "openai" | "anthropic";

// Max output tokens — destul pentru chat responses lungi.
const MAX_OUTPUT_TOKENS = 4096;

/**
 * Detectează deployments de reasoning models (gpt-5*, o-series).
 * Acestea cer `max_completion_tokens` în loc de `max_tokens`.
 */
function isReasoningDeployment(deploymentName: string): boolean {
  const name = deploymentName.toLowerCase();
  return name.startsWith("gpt-5") || /^o\d/.test(name);
}

/**
 * Citește providerul din environment. Aruncă eroare descriptivă dacă lipsește
 * sau e invalid.
 */
export function readProviderFromEnv(): LlmProvider {
  const raw = (process.env.LLM_PROVIDER ?? "").toLowerCase();
  if (
    raw === "azureopenai" ||
    raw === "gemini" ||
    raw === "openai" ||
    raw === "anthropic"
  ) {
    return raw;
  }
  throw new Error(
    `LLM_PROVIDER lipsește sau invalid (primit "${process.env.LLM_PROVIDER ?? ""}"). ` +
      `Valori acceptate: azureopenai | gemini | openai | anthropic. ` +
      `Source fișierul ~/.llm_* potrivit sau setează în .env.local.`,
  );
}

/**
 * Întoarce numele modelului activ pentru afișare / cost calculator.
 */
export function getActiveModelName(provider: LlmProvider): string {
  switch (provider) {
    case "azureopenai":
      return process.env.AZURE_OPENAI_API_DEPLOYMENT_NAME ?? "?";
    case "gemini":
      return process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
    case "openai":
      return process.env.OPENAI_MODEL ?? "gpt-4o-mini";
    case "anthropic":
      return process.env.ANTHROPIC_MODEL ?? "claude-haiku-4-5";
  }
}

/**
 * Creează un model LangChain pe baza configurării din environment.
 * Aruncă eroare descriptivă dacă variabilele necesare lipsesc.
 */
export function createModel(provider: LlmProvider): BaseChatModel {
  switch (provider) {
    case "azureopenai": {
      const apiKey = process.env.AZURE_OPENAI_API_KEY;
      const instanceName = process.env.AZURE_OPENAI_API_INSTANCE_NAME;
      const deploymentName = process.env.AZURE_OPENAI_API_DEPLOYMENT_NAME;
      const apiVersion = process.env.AZURE_OPENAI_API_VERSION;
      const basePath = process.env.AZURE_OPENAI_BASE_PATH;

      if (!apiKey || !instanceName || !deploymentName || !apiVersion) {
        throw new Error(
          "Variabile Azure OpenAI lipsă. Necesare: AZURE_OPENAI_API_KEY, " +
            "AZURE_OPENAI_API_INSTANCE_NAME, AZURE_OPENAI_API_DEPLOYMENT_NAME, " +
            "AZURE_OPENAI_API_VERSION. Source fișierul ~/.llm_* potrivit.",
        );
      }

      const tokenLimitKey = isReasoningDeployment(deploymentName)
        ? "max_completion_tokens"
        : "max_tokens";

      return new AzureChatOpenAI({
        azureOpenAIApiKey: apiKey,
        azureOpenAIApiInstanceName: instanceName,
        azureOpenAIApiDeploymentName: deploymentName,
        azureOpenAIApiVersion: apiVersion,
        ...(basePath ? { azureOpenAIBasePath: basePath } : {}),
        modelKwargs: { [tokenLimitKey]: MAX_OUTPUT_TOKENS },
      }) as unknown as BaseChatModel;
    }

    case "gemini": {
      const apiKey = process.env.GOOGLE_API_KEY;
      if (!apiKey) {
        throw new Error(
          "GOOGLE_API_KEY lipsă. Source ~/.llm_gemini sau setează în .env.local.",
        );
      }
      const modelName = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
      return new ChatGoogleGenerativeAI({
        apiKey,
        model: modelName,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
      }) as unknown as BaseChatModel;
    }

    case "openai": {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        throw new Error(
          "OPENAI_API_KEY lipsă. Setează-l în .env.local sau ~/.llm_openai.",
        );
      }
      const modelName = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
      return new ChatOpenAI({
        apiKey,
        model: modelName,
      }) as unknown as BaseChatModel;
    }

    case "anthropic": {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) {
        throw new Error(
          "ANTHROPIC_API_KEY lipsă. Setează-l în .env.local sau ~/.llm_anthropic.",
        );
      }
      const modelName = process.env.ANTHROPIC_MODEL ?? "claude-haiku-4-5";
      return new ChatAnthropic({
        apiKey,
        model: modelName,
      }) as unknown as BaseChatModel;
    }
  }
}
