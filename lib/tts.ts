/**
 * Serviciu Text-to-Speech (xAI) — Lab 1.
 *
 * Motorul de voce e DECUPLAT de providerul de chat: folosește MEREU
 * XAI_API_KEY, indiferent de LLM_PROVIDER. Așa putem face chat pe Anthropic
 * (sau orice provider) și reda vocea prin xAI.
 *
 * Cheia se citește din environment (ex. `export XAI_API_KEY="xai-..."` în
 * ~/.llm_claude). Nu depinde de .env.local.
 *
 * API xAI TTS: POST https://api.x.ai/v1/tts -> întoarce audio (MP3).
 * Cost: $15 / 1M caractere (vezi lib/cost.ts -> calculateTtsCost).
 */

const XAI_TTS_URL = "https://api.x.ai/v1/tts";

export interface SynthesizeOptions {
  voice?: string;
  language?: string;
}

/**
 * Convertește text în audio (MP3) folosind xAI TTS.
 * Aruncă eroare descriptivă dacă lipsește cheia sau dacă xAI întoarce eroare.
 */
export async function synthesizeSpeech(
  text: string,
  options: SynthesizeOptions = {},
): Promise<ArrayBuffer> {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "XAI_API_KEY lipsă. Vocea folosește xAI indiferent de providerul de chat. " +
        'Adaugă `export XAI_API_KEY="xai-..."` în ~/.llm_claude și re-sursează.',
    );
  }

  const voice = options.voice ?? process.env.XAI_TTS_VOICE ?? "eve";
  const language = options.language ?? process.env.XAI_TTS_LANGUAGE ?? "en";

  const response = await fetch(XAI_TTS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text, voice_id: voice, language }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `xAI TTS a eșuat (HTTP ${response.status}). ${detail.slice(0, 300)}`,
    );
  }

  return response.arrayBuffer();
}
