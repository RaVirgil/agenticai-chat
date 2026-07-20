"use client"; // react hook-uri și state în acest fișier, deci trebuie să fie client-side

import Link from "next/link"; // pentru a naviga între pagini fără refresh complet
import { useState } from "react"; // pentru a ține state-ul conversației, input-ului și altele

// Reprezintă mesajele pe care le ținem în istoric în UI.
// Păstrăm doar user/assistant pentru că acestea sunt rolurile pe care le trimitem din client.
interface ChatMessage {
  role: "user" | "assistant"; // ele sunt standard, nu putem folosi alte roluri aici, pentru că backend-ul așteaptă doar acestea
  content: string;
}

// Datele de usage vin din backend la finalul stream-ului.
// Le folosim pentru a afișa costul și numărul de tokeni pentru ultima tură.

interface Usage {
  input_tokens: number;
  output_tokens: number;
  cost: number;
}

// asta e componenta principală a paginii de chat,care conține UI-ul și logica de trimitere a mesajelor și de citire a răspunsului ca stream SSE.

export default function ChatPage() {
  // State-ul principal al paginii: conversație, input curent, loading și erori.
  const [messages, setMessages] = useState<ChatMessage[]>([]); // Istoricul conversației, actualizat în timp real pe măsură ce vin tokenii din stream.
  const [input, setInput] = useState(""); // pentru a controla input-ul din formular
  const [isStreaming, setIsStreaming] = useState(false); //
  const [lastUsage, setLastUsage] = useState<Usage | null>(null); // pentru a afișa usage după fiecare mesaj
  const [error, setError] = useState<string | null>(null);

  // Fluxul unei trimiteri:
  // 1) adăugăm mesajul user în istoric,
  // 2) apelăm API-ul,
  // 3) citim răspunsul ca stream token-by-token,
  // 4) actualizăm UI-ul în timp real.
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;

    setError(null);

    const userMessage: ChatMessage = { role: "user", content: input };
    const history = [...messages, userMessage]; // istoric complet, inclusiv mesajul curent

    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setIsStreaming(true);

    try {
      // Apel asincron către ruta noastră de chat, vezi ruta în app/api/chat/route.ts.
      // Trimitem istoricul complet, iar backend-ul răspunde ca stream SSE.
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });

      // Dacă backend-ul nu poate face stream, încercăm să citim eroarea JSON și o arătăm în UI.
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error ?? `HTTP ${response.status}`);
      }

      // Reader-ul ne permite să consumăm stream-ul incremental, nu tot răspunsul odată.
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      // Bucla citește fiecare fragment venit din backend.
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // Evenimentele SSE sunt separate prin linie goală.
        // Păstrăm în buffer ultimul fragment incomplet pentru următoarea iterație.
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
          };
          try {
            parsed = JSON.parse(jsonStr);
          } catch {
            continue;
          }

          // token: concatenăm textul în ultimul mesaj assistant.
          // done: primim usage/cost pentru ultima tură.
          // error: afișăm mesajul de eroare.
          if (parsed.type === "token" && parsed.content) {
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
          } else if (parsed.type === "done" && parsed.usage) {
            setLastUsage(parsed.usage);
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

  // Render UI: link util, lista de mesaje, feedback de eroare,
  // formular de trimitere și usage pentru ultima tură.
  return (
    <main className="max-w-2xl mx-auto p-4 w-full">
      <div className="mb-4 flex gap-4 text-sm">
        <Link
          href="/chatinvoke"
          className="text-blue-600 underline font-medium"
        >
          Vezi varianta cu invoke(): /chatinvoke
        </Link>

        <Link
          href="/specializedchat"
          className="text-blue-600 underline font-medium"
        >
          Vezi chatul specializat: /specializedchat
        </Link>
      </div>

      {/* <div className="mb-4">
        <Link
          href="/specializedchat"
          className="text-sm text-blue-600 underline font-medium"
        >
          Mergi la chatul specializat: /specializedchat
        </Link>
      </div> */}

      <h1 className="text-2xl font-bold mb-4">Primul tău chat cu LangChain</h1>

      <div className="space-y-4 mb-4">
        {messages.map((m, i) => (
          <div
            key={i}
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
              {m.content || (isStreaming ? "…" : "")}
            </div>
          </div>
        ))}
      </div>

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
        </div>
      )}
    </main>
  );
}
