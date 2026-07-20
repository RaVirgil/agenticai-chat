"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { calculateTtsCost } from "@/lib/cost";

// Mesajele din UI. Față de /chat, mesajul assistant are și un câmp `reasoning`
// în care acumulăm blocurile de reasoning venite din stream.
interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  reasoning?: string; // ? inseamna că poate fi undefined dacă modelul nu a emis reasoning
}

interface Usage {
  input_tokens: number;
  output_tokens: number;
  cost: number;
}

// Panou colapsabil care afișează reasoning-ul unui mesaj assistant.
function ReasoningPanel({
  reasoning,
  streaming,
}: {
  reasoning: string;
  streaming: boolean;
}) {
  const [open, setOpen] = useState(true);
  if (!reasoning) return null;

  return (
    // daca modelul a emis reasoning, afișăm panoul colapsabil cu reasoning-ul
    <div className="mb-2 rounded-md border border-amber-200 bg-amber-50">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-1.5 text-xs font-medium text-amber-800"
      >
        <span> Reasoning {streaming ? "(în curs…)" : ""}</span>
        <span>{open ? "▾" : "▸"}</span> // daca
      </button>
      {open && (
        <div className="whitespace-pre-wrap px-3 pb-2 text-xs text-amber-900">
          {reasoning}
        </div>
      )}
    </div>
  );
}

export default function ChatAndSeeReasoningPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [lastUsage, setLastUsage] = useState<Usage | null>(null);
  const [noReasoningNote, setNoReasoningNote] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // --- Text-to-Speech ("gândește cu voce tare") ---
  const [speakReasoning, setSpeakReasoning] = useState(false);
  const [ttsChars, setTtsChars] = useState(0);
  const [ttsError, setTtsError] = useState<string | null>(null);

  // Refs pentru pipeline-ul audio (evită closure-uri stale între chunk-uri SSE).
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const textQueueRef = useRef<string[]>([]); // fraze de sintetizat, în ordine
  const workerRunningRef = useRef(false); // un singur worker serial
  const ttsAbortRef = useRef(false); // semnal de oprire (mesaj nou / unmount)
  const reasoningBufferRef = useRef(""); // acumulare pentru împărțire pe fraze
  const ttsCharsRef = useRef(0); // total caractere trimise la TTS în tura curentă

  // Oprește redarea și golește cozile (la mesaj nou sau la unmount).
  const stopTts = () => {
    ttsAbortRef.current = true;
    textQueueRef.current = [];
    reasoningBufferRef.current = "";
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.src = "";
    }
  };

  useEffect(() => {
    // Cleanup la părăsirea paginii.
    return () => stopTts();
  }, []);

  // Redă un blob audio și rezolvă când s-a terminat (redare secvențială).
  const playBlob = (blob: Blob): Promise<void> => {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      audio.src = url;
      const cleanup = () => {
        URL.revokeObjectURL(url);
        audio.onended = null;
        audio.onerror = null;
        resolve();
      };
      audio.onended = cleanup;
      audio.onerror = cleanup;
      void audio.play().catch(() => cleanup());
    });
  };

  // Worker serial: ia fraza următoare -> cere audio la /api/tts -> o redă.
  // Serial => audio-ul iese exact în ordinea în care a apărut reasoning-ul.

  // alternativa mai complicata ar fi să folosim un queue cu Promises și să le redăm în ordinea în care au fost adăugate, dar pentru simplitate, folosim un while loop cu await.
  const runTtsWorker = async () => {
    if (workerRunningRef.current) return;
    workerRunningRef.current = true;
    try {
      while (textQueueRef.current.length > 0 && !ttsAbortRef.current) {
        const sentence = textQueueRef.current.shift();
        if (!sentence) continue;
        try {
          const res = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: sentence }),
          });
          if (ttsAbortRef.current) break;
          if (!res.ok) {
            const data = await res.json().catch(() => null);
            setTtsError(data?.error ?? `TTS HTTP ${res.status}`);
            continue;
          }
          const blob = await res.blob();
          if (ttsAbortRef.current) break;
          await playBlob(blob);
        } catch (err) {
          setTtsError(err instanceof Error ? err.message : "Eroare TTS");
        }
      }
    } finally {
      workerRunningRef.current = false;
    }
  };

  // Pune o frază în coadă și pornește worker-ul (dacă nu rulează deja).
  const enqueueTts = (sentence: string) => {
    const s = sentence.trim();
    if (!s) return;
    ttsCharsRef.current += s.length;
    setTtsChars(ttsCharsRef.current);
    textQueueRef.current.push(s);
    void runTtsWorker();
  };

  // Extrage fraze complete din buffer și le trimite la TTS.
  // Frazele scurte (<15 char) se lipesc de următoarea, ca să nu spamăm API-ul.
  const flushSentences = (final = false) => {
    const buf = reasoningBufferRef.current;
    const regex = /[^.!?\n]+[.!?\n]+/g;
    let consumed = 0;
    let pending = "";
    let m: RegExpExecArray | null;
    while ((m = regex.exec(buf)) !== null) {
      pending += m[0];
      consumed = regex.lastIndex;
      if (pending.trim().length >= 15) {
        enqueueTts(pending);
        pending = "";
      }
    }
    // Ce nu s-a trimis încă (fraze scurte + fraza parțială) rămâne în buffer.
    reasoningBufferRef.current = pending + buf.slice(consumed);
    if (final) {
      const rest = reasoningBufferRef.current.trim();
      if (rest.length > 0) enqueueTts(rest);
      reasoningBufferRef.current = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;

    setError(null);
    setNoReasoningNote(false);

    // Reset pipeline TTS pentru noua tură.
    const speak = speakReasoning;
    stopTts();
    ttsAbortRef.current = false;
    ttsCharsRef.current = 0;
    setTtsChars(0);
    setTtsError(null);

    const userMessage: ChatMessage = { role: "user", content: input };
    const history = [...messages, userMessage];

    setMessages([
      ...history,
      { role: "assistant", content: "", reasoning: "" },
    ]);
    setInput("");
    setIsStreaming(true);

    try {
      const response = await fetch("/api/chatandseereasoning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Trimitem doar role/content; reasoning-ul e local, nu-l retrimitem.
        body: JSON.stringify({
          messages: history.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error ?? `HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const event of events) {
          if (!event.startsWith("data: ")) continue;
          const jsonStr = event.slice(6).trim();
          if (!jsonStr) continue;

          let parsed: {
            type: string;
            content?: string;
            usage?: Usage;
            message?: string;
            hadReasoning?: boolean;
          };
          try {
            parsed = JSON.parse(jsonStr);
          } catch {
            continue;
          }

          if (parsed.type === "reasoning" && parsed.content) {
            // Acumulăm reasoning-ul în mesajul assistant curent.
            setMessages((prev) => {
              const updated = [...prev];
              const last = updated[updated.length - 1];
              if (last?.role === "assistant") {
                updated[updated.length - 1] = {
                  ...last,
                  reasoning: (last.reasoning ?? "") + parsed.content,
                };
              }
              return updated;
            });
            // „Gândește cu voce tare": trimitem frazele complete la TTS.
            if (speak) {
              reasoningBufferRef.current += parsed.content;
              flushSentences();
            }
          } else if (parsed.type === "token" && parsed.content) {
            setMessages((prev) => {
              const updated = [...prev];
              const last = updated[updated.length - 1];
              if (last?.role === "assistant") {
                updated[updated.length - 1] = {
                  ...last,
                  content: last.content + parsed.content,
                };
              }
              return updated;
            });
          } else if (parsed.type === "done") {
            if (parsed.usage) setLastUsage(parsed.usage);
            if (parsed.hadReasoning === false) setNoReasoningNote(true);
            // Flush final: citește și ultima frază parțială din reasoning.
            if (speak) flushSentences(true);
          } else if (parsed.type === "error") {
            setError(parsed.message ?? "Eroare necunoscută");
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Eroare de rețea");
    } finally {
      setIsStreaming(false);
    }
  };

  return (
    <main className="max-w-2xl mx-auto p-4 w-full">
      <div className="mb-4 flex flex-wrap gap-4 text-sm">
        <Link href="/chat" className="text-blue-600 underline font-medium">
          /chat
        </Link>
        <Link
          href="/chatinvoke"
          className="text-blue-600 underline font-medium"
        >
          /chatinvoke
        </Link>
        <Link
          href="/specializedchat"
          className="text-blue-600 underline font-medium"
        >
          /specializedchat
        </Link>
      </div>

      <h1 className="text-2xl font-bold mb-2">Chat cu reasoning vizibil</h1>
      <p className="text-sm text-gray-600 mb-4">
        Pe lângă răspuns, afișăm și reasoning-ul modelului (extended thinking /
        thoughts / reasoning summaries), dacă modelul îl divulgă.
      </p>

      <label className="mb-4 flex items-center gap-2 text-sm text-gray-700">
        <input
          type="checkbox"
          checked={speakReasoning}
          onChange={(e) => {
            setSpeakReasoning(e.target.checked);
            if (!e.target.checked) stopTts();
          }}
          className="h-4 w-4"
        />
        🔊 Gândește cu voce tare{" "}
        <span className="text-gray-400">
          (reasoning-ul e citit prin xAI TTS)
        </span>
      </label>

      <div className="space-y-4 mb-4">
        {messages.map((m, i) => {
          const isLast = i === messages.length - 1;
          return (
            <div key={i}>
              {m.role === "assistant" && (
                <ReasoningPanel
                  reasoning={m.reasoning ?? ""}
                  streaming={isStreaming && isLast}
                />
              )}
              <div
                className={`p-3 rounded-lg ${
                  m.role === "user"
                    ? "bg-blue-100 text-gray-900 ml-12"
                    : "bg-gray-100 text-gray-900 mr-12"
                }`}
              >
                <div className="text-xs text-gray-500 mb-1">
                  {m.role === "user" ? "Tu" : "AI"}
                </div>
                <div className="whitespace-pre-wrap">
                  {m.content || (isStreaming && isLast ? "…" : "")}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {noReasoningNote && (
        <div className="mb-4 p-3 rounded-lg bg-gray-100 text-gray-600 text-sm">
          Acest model nu a divulgat reasoning pentru ultima tură (fie nu
          suportă, fie nu a fost activat).
        </div>
      )}

      {ttsError && (
        <div className="mb-4 p-3 rounded-lg bg-orange-100 text-orange-800 text-sm">
          Voce indisponibilă: {ttsError}
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-100 text-red-800 text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2 mb-4">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Scrie un mesaj…"
          disabled={isStreaming}
          className="flex-1 border rounded-lg px-3 py-2"
        />
        <button
          type="submit"
          disabled={isStreaming || !input.trim()}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg disabled:opacity-50"
        >
          {isStreaming ? "…" : "Trimite"}
        </button>
      </form>

      {lastUsage && (
        <div className="text-xs text-gray-500 border-t pt-2">
          Ultimul mesaj: {lastUsage.input_tokens} input →{" "}
          {lastUsage.output_tokens} output tokens · cost $
          {lastUsage.cost.toFixed(6)}
          {ttsChars > 0 && (
            <>
              {" · "}Voce: {ttsChars} caractere · $
              {calculateTtsCost(ttsChars).toFixed(6)}
            </>
          )}
        </div>
      )}
    </main>
  );
}
