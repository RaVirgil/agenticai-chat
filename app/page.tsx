import Link from "next/link";

export default function HomePage() {
  return (
    <main className="max-w-2xl mx-auto p-8 w-full">
      <h1 className="text-3xl font-bold mb-4">
        Agentic AI Lab 1 — Starter Template
      </h1>

      <p className="mb-6 text-gray-700">
        Acesta e starter-ul pentru <strong>Lab 1</strong> al cursului{" "}
        <em>Agentic AI &amp; React</em>. Înainte de prima sesiune, verifică că
        setup-ul tău funcționează:
      </p>

      <div className="border rounded-lg p-6 bg-white shadow-sm mb-6">
        <h2 className="text-xl font-semibold mb-3">📋 Pași</h2>
        <ol className="list-decimal ml-6 space-y-2 text-gray-700">
          <li>
            Verifică că ai pus API key-ul în{" "}
            <code className="bg-gray-100 px-1 rounded">.env.local</code>
          </li>
          <li>
            Mergi la pagina de verificare:{" "}
            <Link
              href="/setup-check"
              className="text-blue-600 underline font-medium"
            >
              /setup-check
            </Link>
          </li>
          <li>
            Apasă butonul <strong>&quot;Test API Key&quot;</strong>
          </li>
          <li>Dacă vezi ✅ verde — ești gata pentru Lab 1</li>
          <li>Dacă vezi ❌ roșu — citește mesajul de eroare și fix-uiește</li>

          <li>
            Mergi la chat:{" "}
            <Link href="/chat" className="text-blue-600 underline font-medium">
              /chat
            </Link>
          </li>

          <li>
            Mergi la chat specializat:{" "}
            <Link
              href="/specializedchat"
              className="text-blue-600 underline font-medium"
            >
              /specializedchat
            </Link>
          </li>

          <li>
            Mergi la chat cu reasoning vizibil:{" "}
            <Link
              href="/chatandseereasoning"
              className="text-blue-600 underline font-medium"
            >
              /chatandseereasoning
            </Link>
          </li>
        </ol>
      </div>

      <div className="border rounded-lg p-6 bg-blue-50 border-blue-200">
        <h2 className="text-xl font-semibold mb-3">🎓 În Lab 1 vom construi</h2>
        <p className="text-gray-700 mb-2">
          Pe acest starter, vom adăuga împreună:
        </p>
        <ul className="list-disc ml-6 space-y-1 text-gray-700">
          <li>
            Endpoint{" "}
            <code className="bg-white px-1 rounded">app/api/chat/route.ts</code>{" "}
            cu streaming SSE
          </li>
          <li>UI de chat cu parsing live al stream-ului</li>
          <li>Cost awareness în consolă și în interfață</li>
          <li>Multi-provider switching (Google / OpenAI/...)</li>
        </ul>
      </div>

      <p className="mt-6 text-sm text-gray-500">Lab 1</p>
    </main>
  );
}
