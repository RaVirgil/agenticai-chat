"use client";

import { useState } from "react";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface Usage {
  input_tokens: number;
  output_tokens: number;
  cost: number;
}

export default function ChatInvokePage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  // Schimbare față de varianta cu stream:
  // nu mai așteptăm tokeni în timp real, ci un răspuns complet.
  // De aceea folosim isLoading ca stare simplă de așteptare,
  // nu isStreaming pentru consum incremental al răspunsului.
  const [isLoading, setIsLoading] = useState(false);
  const [lastUsage, setLastUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    setError(null);

    const userMessage: ChatMessage = { role: "user", content: input };
    const history = [...messages, userMessage];

    // Păstrăm același placeholder pentru assistant ca în varianta cu stream,
    // dar aici el nu va fi completat token-by-token. Va fi înlocuit o singură dată,
    // când primim întregul răspuns JSON de la ruta /api/chatinvoke.
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setIsLoading(true);

    try {
      const response = await fetch("/api/chatinvoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });

      // Schimbare importantă față de pagina /chat:
      // acolo citeam response.body ca stream și parsam SSE manual.
      // Aici ruta returnează JSON clasic, deci putem citi direct response.json().
      const data = await response.json().catch(() => null);

      if (!response.ok || !data) {
        throw new Error(data?.error ?? `HTTP ${response.status}`);
      }

      // În varianta cu stream, făceam append la content pe măsură ce veneau tokenii.
      // Aici nu mai concatenăm bucăți; înlocuim direct mesajul assistant gol
      // cu răspunsul final complet primit de la invoke().
      setMessages((prev) => {
        const updated = [...prev];
        const last = updated[updated.length - 1];
        if (last?.role === "assistant") {
          updated[updated.length - 1] = {
            ...last,
            content: data.content ?? "",
          };
        }
        return updated;
      });

      // Usage-ul vine într-un singur obiect final, nu la sfârșitul unui stream SSE.
      if (data.usage) {
        setLastUsage(data.usage);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Eroare de rețea");
      // Dacă requestul eșuează, scoatem placeholder-ul assistant adăugat înainte,
      // ca să nu rămână în UI un mesaj gol.
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="max-w-2xl mx-auto p-4 w-full">
      <h1 className="text-2xl font-bold mb-4">
        Chat cu LangChain folosind invoke()
      </h1>

      {/* Mesaj didactic: această pagină există tocmai ca să compare
          invoke() cu varianta clasică de streaming din /chat. */}
      <p className="text-sm text-gray-600 mb-4">
        Varianta aceasta nu face streaming token-by-token. Așteaptă răspunsul
        complet și apoi îl afișează dintr-o singură bucată.
      </p>

      <div className="space-y-4 mb-4">
        {messages.map((message, index) => (
          <div
            key={index}
            className={`p-3 rounded-lg ${
              message.role === "user"
                ? "bg-blue-100 text-gray-900 ml-12"
                : "bg-gray-100 text-gray-900 mr-12"
            }`}
          >
            <div className="text-xs text-gray-500 mb-1">
              {message.role === "user" ? "Tu" : "AI"}
            </div>
            <div className="whitespace-pre-wrap">
              {message.content ||
                (isLoading ? "Se generează răspunsul..." : "")}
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
          disabled={isLoading}
          className="flex-1 border rounded-lg px-3 py-2"
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg disabled:opacity-50"
        >
          {isLoading ? "…" : "Trimite"}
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
