import type { ZodType } from "zod";
import type { Escolha } from "./config";
import { ErroProvedor } from "./provedores";

export type Registro = (provedor: string, sucesso: boolean) => Promise<void> | void;

export class IaIndisponivel extends Error {
  constructor(readonly tentativas: string[]) { super("Assistente indisponível agora, tente em alguns minutos."); }
}

/**
 * Tenta cada provedor na ordem; pula quem estourou o limite do dia e passa ao próximo
 * em 429/5xx/tempo esgotado/resposta inválida. Erros de programação (4xx comuns) também pulam.
 */
export async function comFailover<T>(
  lista: Escolha[], usoHoje: Record<string, number>, tentar: (p: Escolha) => Promise<T>, registrar: Registro,
): Promise<{ valor: T; provedor: Escolha }> {
  const tentativas: string[] = [];
  for (const p of lista) {
    if (p.limite !== null && (usoHoje[p.id] ?? 0) >= p.limite) { tentativas.push(`${p.id}: limite diário`); continue; }
    try {
      const valor = await tentar(p);
      await registrar(p.id, true);
      console.info(`[ia] respondeu: ${p.id} (${p.modelo})`);
      return { valor, provedor: p };
    } catch (e) {
      await registrar(p.id, false);
      const motivo = e instanceof ErroProvedor ? e.message : "erro inesperado";
      console.warn(`[ia] falhou: ${p.id} (${p.modelo}) — ${motivo}`);
      tentativas.push(`${p.id}: ${motivo}`);
    }
  }
  throw new IaIndisponivel(tentativas);
}

/** Converte o texto em JSON e valida; tira cercas ```json se vierem. */
export function validarJson<T>(texto: string, schema: ZodType<T>): T {
  const limpo = texto.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let bruto: unknown;
  try { bruto = JSON.parse(limpo); } catch { throw new ErroProvedor("JSON inválido"); }
  const r = schema.safeParse(bruto);
  if (!r.success) throw new ErroProvedor("JSON fora do formato");
  return r.data;
}

/** Repete uma vez em caso de JSON inválido antes de desistir do provedor. */
export async function comUmaRepeticao<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) {
    if (e instanceof ErroProvedor && e.message.startsWith("JSON")) return f();
    throw e;
  }
}
