"use client";

import { useState } from "react";
import Link from "next/link";

interface SetupResult {
  ok: boolean;
  stage: string;
  message: string;
  provider?: string;
  model?: string;
  reply?: string;
  duration_ms?: number;
  tokens?: { input: number; output: number };
  cost_usd?: number;
  raw_error?: string;
}

export default function SetupCheckPage() {
  const [result, setResult] = useState<SetupResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const runCheck = async () => {
    setIsRunning(true);
    setResult(null);
    try {
      const response = await fetch("/api/setup-check");
      const data = (await response.json()) as SetupResult;
      setResult(data);
    } catch (err) {
      setResult({
        ok: false,
        stage: "network",
        message:
          "Nu pot conecta la /api/setup-check. Server-ul Next.js e pornit?",
        raw_error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <main className="max-w-2xl mx-auto p-8 w-full">
      <Link
        href="/"
        className="text-sm text-blue-600 underline mb-4 inline-block"
      >
        ← înapoi
      </Link>

      <h1 className="text-3xl font-bold mb-4">Setup Verification</h1>
      <p className="mb-6 text-gray-700">Acest test verifică că:</p>
      <ul className="list-disc ml-6 space-y-1 mb-6 text-gray-700">
        <li>
          <code className="bg-gray-100 px-1 rounded">.env.local</code> e citit
          corect
        </li>
        <li>API key-ul tău e valid</li>
        <li>Modelul ales e accesibil</li>
        <li>Răspunde la o cerere simplă</li>
      </ul>

      <button
        onClick={runCheck}
        disabled={isRunning}
        className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {isRunning ? "Se verifică..." : "Test API Key"}
      </button>

      {result && (
        <div
          className={`mt-6 p-6 rounded-lg border-2 ${
            result.ok
              ? "bg-green-50 border-green-300"
              : "bg-red-50 border-red-300"
          }`}
        >
          <div className="flex items-start gap-3 mb-3">
            <span className="text-3xl">{result.ok ? "✅" : "❌"}</span>
            <div className="flex-1">
              <h2
                className={`font-bold text-lg ${
                  result.ok ? "text-green-800" : "text-red-800"
                }`}
              >
                {result.ok ? "Setup OK" : "Setup eșuat"}
              </h2>
              <p
                className={`whitespace-pre-wrap ${
                  result.ok ? "text-green-700" : "text-red-700"
                }`}
              >
                {result.message}
              </p>
            </div>
          </div>

          {result.ok && (
            <div className="mt-4 pt-4 border-t border-green-300 text-sm text-green-900 space-y-1">
              <div>
                <strong>Provider:</strong> {result.provider}
              </div>
              <div>
                <strong>Model:</strong> {result.model}
              </div>
              <div>
                <strong>Răspuns LLM:</strong>{" "}
                <code className="bg-white px-2 py-0.5 rounded">
                  {result.reply}
                </code>
              </div>
              <div>
                <strong>Durată:</strong> {result.duration_ms}ms
              </div>
              {result.tokens && (
                <div>
                  <strong>Tokens:</strong> {result.tokens.input} input →{" "}
                  {result.tokens.output} output
                </div>
              )}
              {typeof result.cost_usd === "number" && (
                <div>
                  <strong>Cost:</strong> ${result.cost_usd.toFixed(8)}
                </div>
              )}
            </div>
          )}

          {!result.ok && result.raw_error && (
            <details className="mt-3 text-sm text-red-800">
              <summary className="cursor-pointer font-medium">
                Eroare brută (pentru debugging)
              </summary>
              <pre className="mt-2 bg-white p-3 rounded border border-red-200 overflow-x-auto whitespace-pre-wrap">
                {result.raw_error}
              </pre>
            </details>
          )}
        </div>
      )}

      {result && !result.ok && (
        <div className="mt-6 p-4 bg-yellow-50 border border-yellow-300 rounded">
          <h3 className="font-semibold text-yellow-900 mb-2">💡 Sfaturi</h3>
          <ul className="list-disc ml-6 text-sm text-yellow-900 space-y-1">
            <li>
              <code className="bg-white px-1 rounded">LLM_PROVIDER</code> e
              setat? Acceptat:{" "}
              <code className="bg-white px-1 rounded">azureopenai</code>,{" "}
              <code className="bg-white px-1 rounded">gemini</code>,{" "}
              <code className="bg-white px-1 rounded">openai</code>,{" "}
              <code className="bg-white px-1 rounded">anthropic</code>
            </li>
            <li>
              Variabilele pentru providerul ales sunt setate?
              <br />— Azure:{" "}
              <code className="bg-white px-1 rounded">
                AZURE_OPENAI_API_KEY
              </code>{" "}
              +{" "}
              <code className="bg-white px-1 rounded">
                AZURE_OPENAI_API_INSTANCE_NAME
              </code>{" "}
              +{" "}
              <code className="bg-white px-1 rounded">
                AZURE_OPENAI_API_DEPLOYMENT_NAME
              </code>{" "}
              +{" "}
              <code className="bg-white px-1 rounded">
                AZURE_OPENAI_API_VERSION
              </code>
              <br />— Gemini:{" "}
              <code className="bg-white px-1 rounded">GOOGLE_API_KEY</code> +{" "}
              <code className="bg-white px-1 rounded">GEMINI_MODEL</code>
              <br />— OpenAI:{" "}
              <code className="bg-white px-1 rounded">
                OPENAI_API_KEY
              </code> +{" "}
              <code className="bg-white px-1 rounded">OPENAI_MODEL</code>
              <br />— Anthropic:{" "}
              <code className="bg-white px-1 rounded">
                ANTHROPIC_API_KEY
              </code> +{" "}
              <code className="bg-white px-1 rounded">ANTHROPIC_MODEL</code>
            </li>
            <li>
              <strong>
                După modificarea .env.local sau ~/.llm_*, oprește (Ctrl+C) și
                pornește din nou
                <code className="bg-white px-1 rounded mx-1">pnpm dev</code>
              </strong>{" "}
              — variabilele de mediu sunt citite doar la pornire
            </li>
            <li>
              Dacă folosești{" "}
              <code className="bg-white px-1 rounded">~/.llm_*</code> shell
              files, ai făcut{" "}
              <code className="bg-white px-1 rounded">source ~/.llm_xxx</code>{" "}
              în terminal ÎNAINTE de{" "}
              <code className="bg-white px-1 rounded">pnpm dev</code>?
            </li>
            <li>API key-ul e activ și are credit pe contul provider-ului?</li>
          </ul>
        </div>
      )}
    </main>
  );
}
