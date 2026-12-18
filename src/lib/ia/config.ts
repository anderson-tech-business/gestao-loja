/** Provedores de IA gratuitos e como chamá-los. Tudo vem de variáveis de ambiente do servidor. */
export type ProvedorId = "gemini" | "groq" | "zai" | "openrouter";
export type TipoUso = "visao" | "chat";

type Def = { chave: string; base: string; visao: string; chat: string; nome: string };

/** Modelos padrão; podem ser trocados por AI_MODELO_VISAO_<P> / AI_MODELO_CHAT_<P> (os grátis mudam muito). */
export const PROVEDORES: Record<ProvedorId, Def> = {
  gemini: { nome: "Google Gemini", chave: "GEMINI_API_KEY", base: "https://generativelanguage.googleapis.com/v1beta", visao: "gemini-flash-latest", chat: "gemini-flash-lite-latest" },
  groq: { nome: "Groq", chave: "GROQ_API_KEY", base: "https://api.groq.com/openai/v1", visao: "qwen/qwen3.6-27b", chat: "openai/gpt-oss-120b" },
  zai: { nome: "Z.ai", chave: "ZAI_API_KEY", base: "https://api.z.ai/api/paas/v4", visao: "glm-4.6v-flash", chat: "glm-4.7-flash" },
  openrouter: { nome: "OpenRouter", chave: "OPENROUTER_API_KEY", base: "https://openrouter.ai/api/v1", visao: "", chat: "" },
};

export const IDS = Object.keys(PROVEDORES) as ProvedorId[];

export type Escolha = { id: ProvedorId; modelo: string; chave: string; base: string; limite: number | null };

type Env = Record<string, string | undefined>;

/** Lista, na ordem configurada, os provedores com chave e modelo definidos. */
export function ordemProvedores(tipo: TipoUso, env: Env = process.env): Escolha[] {
  const bruta = env[tipo === "visao" ? "AI_ORDEM_VISAO" : "AI_ORDEM_CHAT"] || IDS.join(",");
  const vistos = new Set<string>();
  const saida: Escolha[] = [];
  for (const item of bruta.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    // Aceita "groq" ou "groq:modelo/especifico".
    const [id, ...resto] = item.split(":");
    if (!(id in PROVEDORES) || vistos.has(item)) continue;
    vistos.add(item);
    const p = PROVEDORES[id as ProvedorId];
    const chave = env[p.chave]?.trim();
    const modelo = resto.join(":") || env[`AI_MODELO_${tipo === "visao" ? "VISAO" : "CHAT"}_${id.toUpperCase()}`]?.trim() || (tipo === "visao" ? p.visao : p.chat);
    if (!chave || !modelo) continue;
    const lim = Number(env[`AI_LIMITE_DIARIO_${id.toUpperCase()}`]);
    saida.push({ id: id as ProvedorId, modelo, chave, base: p.base, limite: Number.isFinite(lim) && lim > 0 ? lim : null });
  }
  return saida;
}
