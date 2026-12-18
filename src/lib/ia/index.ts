import "server-only";
import { z, type ZodType } from "zod";
import { criarSupabase } from "@/lib/supabase/server";
import { ordemProvedores, type TipoUso } from "./config";
import { comFailover, comUmaRepeticao, validarJson, IaIndisponivel } from "./failover";
import { conversarEm, conversarStreamEm, lerDocumentoEm, type Arquivo, type Mensagem } from "./provedores";

export { IaIndisponivel };
export type { Arquivo, Mensagem };

// Camada única de IA. Chaves só no servidor; quem chama já passou por exigirUsuario/exigirModulo.
// Privacidade: envie só o necessário (nunca nomes/CPF de clientes do fiado).

async function contexto(tipo: TipoUso) {
  const sb = await criarSupabase();
  const { data } = await sb.rpc("uso_ia_hoje");
  const usoHoje = Object.fromEntries(((data ?? []) as { provedor: string; total: number }[]).map((u) => [u.provedor, Number(u.total)]));
  const registrar = async (provedor: string, sucesso: boolean) => {
    await sb.from("uso_ia").insert({ provedor, tipo, sucesso });
  };
  return { lista: ordemProvedores(tipo), usoHoje, registrar };
}

/** Lê uma imagem ou PDF e devolve JSON validado pelo schema (passe pela tela de conferência antes de gravar). */
export async function lerDocumento<T>(arquivo: Arquivo, schema: ZodType<T>, instrucao: string) {
  const { lista, usoHoje, registrar } = await contexto("visao");
  const jsonSchema = z.toJSONSchema(schema, { target: "draft-7" });
  const { valor, provedor } = await comFailover(lista, usoHoje,
    (p) => comUmaRepeticao(async () => validarJson(await lerDocumentoEm(p, arquivo, instrucao, jsonSchema), schema)), registrar);
  return { dados: valor, provedor: provedor.id, modelo: provedor.modelo };
}

/** Conversa: com stream=true devolve um iterador de pedaços de texto. */
export async function conversar(mensagens: Mensagem[], contextoTexto: string, stream: true): Promise<{ texto: AsyncIterable<string>; provedor: string; modelo: string }>;
export async function conversar(mensagens: Mensagem[], contextoTexto: string, stream?: false): Promise<{ texto: string; provedor: string; modelo: string }>;
export async function conversar(mensagens: Mensagem[], contextoTexto: string, stream = false): Promise<{ texto: string | AsyncIterable<string>; provedor: string; modelo: string }> {
  const { lista, usoHoje, registrar } = await contexto("chat");
  const msgs: Mensagem[] = contextoTexto ? [{ role: "system", content: contextoTexto }, ...mensagens] : mensagens;
  const { valor, provedor } = await comFailover<string | AsyncIterable<string>>(lista, usoHoje,
    (p) => (stream ? conversarStreamEm(p, msgs) : conversarEm(p, msgs)), registrar);
  return { texto: valor, provedor: provedor.id, modelo: provedor.modelo };
}
