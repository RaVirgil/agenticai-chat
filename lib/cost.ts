/**
 * Cost calculator pentru LLM-uri (Lab 1 starter).
 *
 * Pricing actualizat IUNIE 2026. Verifică providerii pentru valorile curente:
 *   - OpenAI:    https://openai.com/api/pricing
 *   - Anthropic: https://www.anthropic.com/pricing#api
 *   - Google:    https://ai.google.dev/gemini-api/docs/pricing
 *
 * Notă pentru Gemini 2.5 Pro și Gemini 3.x Pro: pricing-ul are tier-uri
 * după lungimea prompt-ului. Valorile de mai jos sunt pentru prompt-uri
 * sub 200K tokens (cazul tipic). Peste 200K, prețul se dublează.
 */

const PRICING_PER_M_TOKENS: Record<string, { input: number; output: number }> = {
  // ============================================================
  // OpenAI — public + Azure deployments
  // ============================================================
  // Generația GPT-5.x (curent)
  "gpt-5": { input: 1.25, output: 10 },
  "gpt-5.2": { input: 1.75, output: 14 },         // actualizat: era greșit $1.25/$10
  "gpt-5-nano": { input: 0.05, output: 0.4 },
  "gpt-5.4": { input: 2.5, output: 15 },          // lansat 5 martie 2026
  "gpt-5.4-mini": { input: 0.25, output: 2 },     // lansat 17 martie 2026
  "gpt-5.4-nano": { input: 0.2, output: 1.25 },   // lansat 17 martie 2026
  "gpt-5.5": { input: 5, output: 30 },            // flagship curent

  // Generația GPT-4.x (încă disponibilă)
  "gpt-4o": { input: 2.5, output: 10 },           // legacy, încă funcțional
  "gpt-4o-mini": { input: 0.15, output: 0.6 },    // popular pentru dev
  "gpt-4.1": { input: 2.0, output: 8 },
  "gpt-4.1-mini": { input: 0.4, output: 1.6 },
  "gpt-4.1-nano": { input: 0.1, output: 0.4 },

  // Modele de reasoning (o-series)
  "o3": { input: 2, output: 8 },                  // post-launch cut
  "o4-mini": { input: 1.1, output: 4.4 },

  // ============================================================
  // Anthropic
  // ============================================================
  "claude-haiku-4-5": { input: 1.0, output: 5.0 },
  "claude-sonnet-4-6": { input: 3.0, output: 15.0 },
  "claude-opus-4-7": { input: 5.0, output: 25.0 },   // lansat 16 aprilie 2026
  "claude-opus-4-8": { input: 5.0, output: 25.0 },   // lansat 28 mai 2026, flagship

  // Legacy (încă uneori folosit)
  "claude-opus-4": { input: 15, output: 75 },        // mai vechi, scump

  // ============================================================
  // Google Gemini
  // ============================================================
  // Generația 2.5 (la zi)
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },   // actualizat: era $0.075/$0.30
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
  "gemini-2.5-pro": { input: 1.25, output: 10.0 },        // actualizat output: era $5

  // Generația 3.x (mai nouă)
  "gemini-3-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3-flash": { input: 0.5, output: 3.0 },
  "gemini-3.1-pro": { input: 2.0, output: 12.0 },         // sub 200K context
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3.5-flash": { input: 1.5, output: 9.0 },        // lansat 19 mai 2026
};

export function calculateCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const pricing = PRICING_PER_M_TOKENS[model.toLowerCase()];
  if (!pricing) {
    // Model necunoscut — întoarce 0 ca să nu crape UI-ul.
    // Adaugă model-ul în PRICING_PER_M_TOKENS dacă e nou.
    return 0;
  }
  return (
    (inputTokens / 1_000_000) * pricing.input +
    (outputTokens / 1_000_000) * pricing.output
  );
}

export function formatCost(cost: number): string {
  if (cost === 0) return "n/a";
  if (cost < 0.0001) {
    return `$${(cost * 1_000_000).toFixed(2)} µ`;
  }
  return `$${cost.toFixed(6)}`;
}