/**
 * Endpoint TTS — primește o frază, întoarce audio (MP3) de la xAI.
 *
 * Frontendul (/chatandseereasoning cu "gândește cu voce tare") trimite aici
 * fiecare frază din reasoning pe măsură ce se acumulează, apoi redă audio-ul
 * în ordine. Motorul e xAI (XAI_API_KEY), independent de providerul de chat.
 */

import { NextRequest } from "next/server";
import { synthesizeSpeech } from "@/lib/tts";

export const runtime = "nodejs";

// Guard: fraze rezonabile, ca să nu trimitem blocuri uriașe la TTS.
const MAX_CHARS = 800;

export async function POST(request: NextRequest) {
  let body: { text?: string; voice?: string; language?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON invalid" }, { status: 400 });
  }

  const text = (body.text ?? "").trim();
  if (!text) {
    return Response.json({ error: "Lipsă text" }, { status: 400 });
  }
  if (text.length > MAX_CHARS) {
    return Response.json(
      { error: `Text prea lung (max ${MAX_CHARS} caractere)` },
      { status: 400 },
    );
  }

  try {
    const audio = await synthesizeSpeech(text, {
      voice: body.voice,
      language: body.language,
    });

    return new Response(audio, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Eroare TTS" },
      { status: 500 },
    );
  }
}
