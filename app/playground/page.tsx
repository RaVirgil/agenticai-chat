// app/playground/page.tsx
//
// Pagina Playground: scrii UN input și DOUĂ prompturi, apeși "Rulează", și vezi
// cele două răspunsuri unul lângă altul, cu metrici (tokens, cost, timp) și,
// opțional, verdictul unui model-judecător.
//
// Tot ce face pagina: un singur fetch la /api/playground și randează ce vine.
// Fără streaming, fără SSE — pentru o comparație nu avem nevoie de ele.

"use client";

import { useState } from "react";

type PanelResult = {
  text: string;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  ms: number;
};

type Verdict = {
  castigator: "A" | "B" | "egal";
  scorA: number;
  scorB: number;
  motiv: string;
};

export default function PlaygroundPage() {
  const [input, setInput] = useState(
    "Concediul de odihnă se poate reporta în anul următor?",
  );
  const [promptA, setPromptA] = useState(
    "Ești un asistent. Răspunde la întrebare.",
  );
  const [promptB, setPromptB] = useState(
    "Ești asistent juridic pe dreptul muncii din România. Răspunde scurt, " +
      "citează articolul din Codul Muncii dacă există, și spune clar dacă depinde de caz.",
  );
  const [score, setScore] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [a, setA] = useState<PanelResult | null>(null);
  const [b, setB] = useState<PanelResult | null>(null);
  const [verdict, setVerdict] = useState<Verdict | null>(null);

  async function run() {
    setLoading(true);
    setError(null);
    setA(null);
    setB(null);
    setVerdict(null);

    try {
      const res = await fetch("/api/playground", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input, promptA, promptB, score }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setA(data.a);
      setB(data.b);
      setVerdict(data.verdict);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl p-6">
      <h1 className="mb-4 text-2xl font-bold">Prompt Playground (A/B)</h1>

      {/* Input comun */}
      <label className="mb-1 block text-sm font-medium text-gray-700">
        Input (același pentru ambele)
      </label>
      <textarea
        className="mb-4 h-32 w-full rounded border border-gray-300 p-2"
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />

      {/* Cele două prompturi */}
      <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Prompt A (system)
          </label>
          <textarea
            className="w-full rounded border border-gray-300 p-2 font-mono text-sm"
            rows={12}
            style={{ minHeight: "18rem" }}
            value={promptA}
            onChange={(e) => setPromptA(e.target.value)}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Prompt B (system)
          </label>
          <textarea
            className="w-full rounded border border-gray-300 p-2 font-mono text-sm"
            rows={12}
            style={{ minHeight: "18rem" }}
            value={promptB}
            onChange={(e) => setPromptB(e.target.value)}
          />
        </div>
      </div>

      {/* Controale */}
      <div className="mb-6 flex items-center gap-4">
        <button
          onClick={run}
          disabled={loading}
          className="rounded bg-teal-700 px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          {loading ? "Rulez…" : "Rulează"}
        </button>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={score}
            onChange={(e) => setScore(e.target.checked)}
          />
          Scor cu LLM-judge
        </label>
      </div>

      {error && (
        <p className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* Rezultate side-by-side */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel title="Răspuns A" result={a} />
        <Panel title="Răspuns B" result={b} />
      </div>

      {/* Verdict */}
      {verdict && (
        <div className="mt-6 rounded border border-teal-200 bg-teal-50 p-4">
          <p className="font-semibold text-teal-900">
            Câștigător: {verdict.castigator} · A {verdict.scorA}/10 · B{" "}
            {verdict.scorB}/10
          </p>
          <p className="mt-1 text-sm text-gray-700">{verdict.motiv}</p>
        </div>
      )}
    </main>
  );
}

// Un panel = output-ul unui prompt + metricile lui.
function Panel({
  title,
  result,
}: {
  title: string;
  result: PanelResult | null;
}) {
  return (
    <div className="rounded border border-gray-200 p-4">
      <h2 className="mb-2 font-semibold">{title}</h2>
      {result ? (
        <>
          <p className="whitespace-pre-wrap text-sm text-gray-800">
            {result.text}
          </p>
          <p className="mt-3 border-t border-gray-100 pt-2 text-xs text-gray-500">
            {result.inputTokens}→{result.outputTokens} tokens · $
            {result.cost.toFixed(6)} · {result.ms} ms
          </p>
        </>
      ) : (
        <p className="text-sm text-gray-400">—</p>
      )}
    </div>
  );
}
