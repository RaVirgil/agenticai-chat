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

export default function SpecializedChatPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [lastUsage, setLastUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;

    setError(null);

    const userMessage: ChatMessage = { role: "user", content: input };
    const history = [...messages, userMessage];

    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setIsStreaming(true);

    try {
      const response = await fetch("/api/specializedchat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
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
          };
          try {
            parsed = JSON.parse(jsonStr);
          } catch {
            continue;
          }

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

  return (
    <main className="max-w-2xl mx-auto p-4 w-full">
      <h1 className="text-2xl font-bold mb-4">Specialized Chat · Teologie</h1>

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
