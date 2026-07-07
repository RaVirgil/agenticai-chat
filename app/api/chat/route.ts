/**
 * Endpoint-ul pentru chatul normal (pasul 2 din flow-ul didactic).
 *
 * Primește istoricul conversației (user/assistant), apelează modelul în streaming
 * și trimite tokenii înapoi către browser prin SSE.
 */

// i import this one so that the typescript compiler knows about NextRequest,
// which is used in the POST function below.
import { NextRequest } from "next/server";

// i import these classes from langchain to represent the messages in the chat.
//  HumanMessage is for user messages,
// AIMessage is for assistant messages,
// and SystemMessage is for system messages (like prompts).
import { HumanMessage, AIMessage } from "@langchain/core/messages";

// i import these functions from my own lib/llm.ts file to create the model,
// read the provider from env, and get the active model name.

import {
  createModel,
  readProviderFromEnv,
  getActiveModelName,
  type LlmProvider,
} from "@/lib/llm";

// i import the BaseChatModel type from langchain to type the model variable.
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";

// i import the calculateCost function from my own lib/cost.ts file to calculate
// the cost of the request based on the number of tokens used.

import { calculateCost } from "@/lib/cost";

// Streaming-ul de la modele e mai fiabil pe runtime Node decât pe Edge.
export const runtime = "nodejs";

// i define a TypeScript interface for the chat messages that the frontend will send to this endpoint.
interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

// i define the POST function that will handle the incoming requests to this endpoint.
export async function POST(request: NextRequest) {
  // 1. Primim și validăm istoricul conversației.

  /// body este un JSON cu un array de mesaje {role, content} trimis de frontend.
  const body = await request.json();

  // messages e un array de mesaje de tipul ChatMessage, trimis de frontend.
  const { messages }: { messages: ChatMessage[] } = body;

  if (!messages || messages.length === 0) {
    return Response.json({ error: "Lipsă messages" }, { status: 400 });
  }

  // 2. Citim providerul din env și construim modelul.
  //    Dacă LLM_PROVIDER lipsește sau o cheie lipsește, prindem eroarea AICI
  //    (înainte de a deschide stream-ul) și răspundem cu JSON clar, nu cu un stream rupt.
  let provider: LlmProvider;

  // BaseChatModel e tipul comun pentru toate modelele de chat din LangChain (OpenAI, Azure, Google , Anthropic etc.).
  let model: BaseChatModel;
  try {
    provider = readProviderFromEnv(); //citim providerul din env (openai, google, azure...)
    model = createModel(provider); //construim modelul specific providerului (ex: ChatOpenAI, ChatGooglePaLM...)
  } catch (error) {
    return Response.json(
      // dacă e eroare la config (ex: cheie lipsă), răspundem cu JSON clar și status 500, în loc să încercăm să facem streaming.
      { error: error instanceof Error ? error.message : "Config LLM invalid" },
      { status: 500 },
    );
  }

  // Numele real al modelului activ — folosit pentru cost. NU mai există LLM_MODEL.
  const modelName = getActiveModelName(provider);

  // 3. Traducem {role, content} în obiectele tipizate LangChain.
  //  Traducem formatul nostru simplu (role + content) de la frontend în obiectele LangChain.
  //    LangChain are nevoie de clase tipizate, nu de JSON brut, ca să construiască
  //    requestul specific fiecărui provider.
  const langchainMessages = messages.map((m) =>
    m.role === "user" ? new HumanMessage(m.content) : new AIMessage(m.content),
  );

  // m e o variabila locală care reprezintă fiecare mesaj din istoricul conversației, trimis de frontend.

  // 4. Cerem un STREAM (async iterable de bucăți), nu invoke.
  //    stream() întoarce un async iterable: bucăți (chunks) pe măsură ce modelul generează.
  const stream = await model.stream(langchainMessages);
  // alterantiv, dacă modelul nu suportă stream, am putea folosi invoke()
  // și să așteptăm răspunsul complet, dar pierdem streaming-ul token-by-token.

  const encoder = new TextEncoder(); // pentru a converti stringurile în Uint8Array necesar de ReadableStream

  // 5. Împachetăm stream-ul de la model într-un ReadableStream care emite evenimente SSE
  //    către browser. Fiecare eveniment = "data: {json}\n\n".

  // SSE - serverul tine deschisa conexiunea si trimite bucati de raspuns pe masura ce sunt generate, in loc sa astepte raspunsul complet.
  // fara ca browserul sa faca requesturi repetate. Eficient pentru raspunsuri lungi sau cand vrem sa afisam progresul in timp real.

  //   Browser ---- HTTP Request ----> Server
  // Browser <--- token 1 ---------- Server
  // Browser <--- token 2 ---------- Server
  // Browser <--- token 3 ---------- Server
  // Browser <--- done ------------ Server
  // (conexiunea rămâne deschisă), deci vedem raspunsul char cu char, asa cum face chatGPT, in loc sa asteptam raspunsul complet ca la un request normal.

  //readable e un ReadableStream care va fi returnat ca răspuns la requestul HTTP. Browserul va citi din acest stream și va primi evenimentele SSE pe măsură ce vin de la model.
  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      //controller e un obiect care ne permite să controlăm stream-ul: să adăugăm date cu enqueue, să închidem stream-ul sau să raportăm erori.
      // start e apelat când browserul începe să citească din stream-ul nostru.
      let inputTokens = 0;
      let outputTokens = 0;

      try {
        for await (const chunk of stream) {
          // iterăm peste fiecare bucată de text generată de model
          const content = chunk.content; // conținutul textului venit de la model (poate fi un token sau mai multe)

          // 5a. Fiecare bucată de text → eveniment "token".
          if (typeof content === "string" && content.length > 0) {
            controller.enqueue(
              // emit un eveniment SSE de tip "token" cu conținutul venit de la model.
              encoder.encode(
                // formatul unui eveniment SSE: "data: {json}\n\n"
                `data: ${JSON.stringify({ type: "token", content })}\n\n`, // browserul va primi acest eveniment și va ști că e un token nou venit de la model.
              ),
            );
          }

          // 5b. Numărul de tokens vine de obicei pe ultima bucată; îl capturăm când apare.
          if (chunk.usage_metadata) {
            inputTokens = chunk.usage_metadata.input_tokens ?? inputTokens; // va fi tot mai mare pe măsură ce modelul procesează mai mult text, dar nu scade niciodată, see page.tsx
            outputTokens = chunk.usage_metadata.output_tokens ?? outputTokens;
          }
        }

        // 6. La final: cost + eveniment "done", cu numele REAL al modelului activ.
        const cost = calculateCost(modelName, inputTokens, outputTokens);

        controller.enqueue(
          // trimitem un eveniment final "done" cu usage și cost, pe care frontendul îl va folosi pentru a afișa costul și numărul de tokeni.
          encoder.encode(
            `data: ${JSON.stringify({
              //  formatul evenimentului SSE de tip "done"
              type: "done",
              usage: {
                input_tokens: inputTokens,
                output_tokens: outputTokens,
                cost,
              },
              model: modelName,
            })}\n\n`,
          ),
        );

        console.log(
          `[CHAT] ${provider}/${modelName} — tokens: ${inputTokens}→${outputTokens}, cost: $${cost.toFixed(6)}`,
        );
      } catch (error) {
        // 7. Eroare în timpul generării → eveniment "error".
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              type: "error",
              message:
                error instanceof Error ? error.message : "Eroare la streaming",
            })}\n\n`,
          ),
        );
        console.error("[CHAT] stream error:", error);
      } finally {
        // 8. Închidem mereu stream-ul.
        controller.close();
      }
    },
  });

  // 9. Content-Type text/event-stream ține conexiunea HTTP deschisă ca stream.
  // avem nevoie de asta pentru a putea trimite evenimentele SSE către browser pe măsură ce vin de la model, fără să închidem conexiunea după primul răspuns.
  // in lipsa ei, browserul ar aștepta răspunsul complet și nu am putea face streaming token-by-token.

  // default fetch timeout e 300s, dar dacă modelul răspunde în mai puțin de 300s, nu ar trebui să avem probleme. Dacă vrem să permitem răspunsuri mai lungi, am putea seta un timeout mai mare sau să îl dezactivăm.
  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream", // SSE, alternativa ar fi fost "application/json", dar nu am fi putut face streaming token-by-token.
      "Cache-Control": "no-cache, no-transform", // dezactivăm cache-ul și transformările intermediare (ex: proxy-uri) care ar putea strica stream-ul SSE.
      Connection: "keep-alive", // ținem conexiunea deschisă cât timp modelul generează răspunsul, pentru a putea trimite evenimentele SSE către browser pe măsură ce vin de la model.
    },
  });
}
