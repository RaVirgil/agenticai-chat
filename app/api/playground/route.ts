// app/api/playground/route.ts
//
// Ruta Playground-ului: rulează DOUĂ prompturi pe ACELAȘI input, în paralel,
// și (opțional) pune un al treilea model să judece care răspuns e mai bun.
//
// De ce invoke() și nu stream()? Pentru o comparație nu vrem text "care curge",
// vrem rezultatul complet + tokenii + costul, dintr-o singură bucată. invoke()
// ne dă exact asta. (stream() l-am folosit la chat, unde conta efectul live.)

import { NextRequest } from "next/server";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { z } from "zod";
import {
  createModel,
  readProviderFromEnv,
  getActiveModelName,
} from "@/lib/llm";
import { calculateCost } from "@/lib/cost";

export const runtime = "nodejs";

// Rulează un singur prompt (system) pe un input și măsoară tokens / cost / timp.
async function runOne(systemPrompt: string, input: string) {
  const provider = readProviderFromEnv();
  const model = createModel(provider);

  const t0 = Date.now();
  const res = await model.invoke([
    new SystemMessage(systemPrompt),
    new HumanMessage(input),
  ]);
  const ms = Date.now() - t0;

  // usage_metadata poate lipsi pe unele providere (ex. Gemini free) → punem 0.
  const usage = res.usage_metadata ?? { input_tokens: 0, output_tokens: 0 };
  const modelName = getActiveModelName(provider);
  const cost = calculateCost(
    modelName,
    usage.input_tokens,
    usage.output_tokens,
  );

  // content e string la modelele text; la unele poate fi "content blocks".
  const text =
    typeof res.content === "string" ? res.content : JSON.stringify(res.content);

  return {
    text,
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cost,
    ms,
  };
}

// Schema verdictului — Zod. withStructuredOutput forțează modelul să întoarcă
// EXACT forma asta, fără să parsăm noi text liber.

//deci este un obiect cu câmpurile castigator, scorA, scorB și motiv, cu tipurile specificate mai sus.
const Verdict = z.object({
  castigator: z.enum(["A", "B", "egal"]),
  scorA: z.number().min(1).max(10),
  scorB: z.number().min(1).max(10),
  motiv: z.string(),
});

// Judecătorul: un model care compară cele două output-uri și dă un scor structurat.
async function judge(input: string, outA: string, outB: string) {
  // Folosim un model cu structured output, ca să nu trebuiască să parsăm text liber.
  const model = createModel(readProviderFromEnv()).withStructuredOutput(
    Verdict,
  );
  return model.invoke([
    new SystemMessage(
      "Ești un evaluator imparțial. Compari două răspunsuri la aceeași cerere. " +
        "Notează fiecare de la 1 la 10 și alege câștigătorul. " +
        "Ignoră lungimea; contează corectitudinea și utilitatea.",
    ),
    new HumanMessage(
      `Cerere:\n${input}\n\n--- Răspuns A ---\n${outA}\n\n--- Răspuns B ---\n${outB}`,
    ),
  ]);
  // Notă: dacă un provider se plânge de structured output, alternativa e un
  // "submit" tool dedicat — dar withStructuredOutput e calea v1 simplă.
}

// POST-ul rutei: primește input + promptA + promptB + score și returnează
export async function POST(req: NextRequest) {
  try {
    const { input, promptA, promptB, score } = await req.json();

    if (!input || !promptA || !promptB) {
      return Response.json(
        { error: "Lipsesc input / promptA / promptB." },
        { status: 400 },
      );
    }

    // A și B rulează ÎN PARALEL — nu unul după altul. Aici e câștigul de timp.
    const [a, b] = await Promise.all([
      runOne(promptA, input),
      runOne(promptB, input),
    ]);

    // Judecătorul e opțional (un apel în plus = cost în plus).
    const verdict = score ? await judge(input, a.text, b.text) : null;

    return Response.json({ a, b, verdict });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
