import type { Escolha } from "./config";

export type Mensagem = { role: "system" | "user" | "assistant"; content: string };
export type Arquivo = { base64: string; mime: string };

/** Erro que manda tentar o próximo provedor (429, 5xx, tempo esgotado, resposta inválida). */
export class ErroProvedor extends Error {
  constructor(msg: string, readonly status?: number) { super(msg); }
}

export const TEMPO_LIMITE_MS = 15_000;

async function postar(url: string, headers: Record<string, string>, corpo: unknown, sinal?: AbortSignal) {
  let r: Response;
  try {
    r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(corpo), signal: sinal ?? AbortSignal.timeout(TEMPO_LIMITE_MS) });
  } catch (e) {
    throw new ErroProvedor(e instanceof Error && e.name.includes("Timeout") ? "tempo esgotado" : "falha de rede");
  }
  if (!r.ok) throw new ErroProvedor(`HTTP ${r.status}`, r.status);
  return r;
}

const ehPdf = (a: Arquivo) => a.mime === "application/pdf";

/** Lê um documento e devolve o texto JSON bruto (ainda não validado). */
export async function lerDocumentoEm(p: Escolha, arquivo: Arquivo, instrucao: string, jsonSchema: object): Promise<string> {
  if (p.id === "gemini") {
    // API nativa: aceita imagem e PDF direto e força JSON pelo schema.
    const r = await postar(`${p.base}/models/${encodeURIComponent(p.modelo)}:generateContent`, { "x-goog-api-key": p.chave }, {
      contents: [{ role: "user", parts: [{ inline_data: { mime_type: arquivo.mime, data: arquivo.base64 } }, { text: instrucao }] }],
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: jsonSchema, temperature: 0 },
    });
    const j = await r.json();
    const texto = j?.candidates?.[0]?.content?.parts?.map((x: { text?: string }) => x.text ?? "").join("");
    if (!texto) throw new ErroProvedor("resposta vazia");
    return texto;
  }
  // APIs compatíveis com OpenAI recebem só imagem.
  if (ehPdf(arquivo)) throw new ErroProvedor("PDF não suportado por este provedor");
  const r = await postar(`${p.base}/chat/completions`, { Authorization: `Bearer ${p.chave}` }, {
    model: p.modelo,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [{
      role: "user",
      content: [
        { type: "text", text: `${instrucao}\nResponda SOMENTE com um JSON válido neste formato (JSON Schema): ${JSON.stringify(jsonSchema)}` },
        { type: "image_url", image_url: { url: `data:${arquivo.mime};base64,${arquivo.base64}` } },
      ],
    }],
  });
  const j = await r.json();
  const texto: string | undefined = j?.choices?.[0]?.message?.content;
  if (!texto) throw new ErroProvedor("resposta vazia");
  return texto;
}

const urlChat = (p: Escolha) => (p.id === "gemini" ? `${p.base}/openai/chat/completions` : `${p.base}/chat/completions`);

/** Conversa sem streaming. */
export async function conversarEm(p: Escolha, mensagens: Mensagem[]): Promise<string> {
  const r = await postar(urlChat(p), { Authorization: `Bearer ${p.chave}` }, { model: p.modelo, messages: mensagens, temperature: 0.3 });
  const j = await r.json();
  const texto: string | undefined = j?.choices?.[0]?.message?.content;
  if (!texto) throw new ErroProvedor("resposta vazia");
  return texto;
}

/**
 * Conversa com streaming (SSE). Só considera o provedor válido depois do primeiro pedaço de texto,
 * para que a troca automática aconteça antes de qualquer coisa chegar à tela.
 */
export async function conversarStreamEm(p: Escolha, mensagens: Mensagem[]): Promise<AsyncIterable<string>> {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
  const r = await postar(urlChat(p), { Authorization: `Bearer ${p.chave}` }, { model: p.modelo, messages: mensagens, temperature: 0.3, stream: true }, controle.signal)
    .catch((e) => { clearTimeout(relogio); throw e; });
  if (!r.body) { clearTimeout(relogio); throw new ErroProvedor("sem corpo"); }
  const pedacos = lerSSE(r.body);
  const it = pedacos[Symbol.asyncIterator]();
  let primeiro: IteratorResult<string>;
  try {
    primeiro = await it.next();
  } catch {
    throw new ErroProvedor("tempo esgotado");
  } finally {
    clearTimeout(relogio);
  }
  if (primeiro.done) throw new ErroProvedor("resposta vazia");
  return (async function* () {
    yield primeiro.value;
    for (let n = await it.next(); !n.done; n = await it.next()) yield n.value;
  })();
}

/** Extrai o texto dos eventos "data: {...}" de uma resposta SSE no formato OpenAI. */
export async function* lerSSE(corpo: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const leitor = corpo.getReader();
  const dec = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await leitor.read();
    if (done) break;
    buffer += dec.decode(value, { stream: true });
    const linhas = buffer.split("\n");
    buffer = linhas.pop() ?? "";
    for (const linha of linhas) {
      const l = linha.trim();
      if (!l.startsWith("data:")) continue;
      const dado = l.slice(5).trim();
      if (dado === "[DONE]") return;
      try {
        const t = JSON.parse(dado)?.choices?.[0]?.delta?.content;
        if (t) yield t as string;
      } catch { /* pedaço incompleto: ignora */ }
    }
  }
}
