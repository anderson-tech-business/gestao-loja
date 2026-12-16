"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { erroBanco, falha, sucesso, validar, zData, zValorOuZero, type Estado } from "@/lib/acao";
import { exigirUsuario } from "@/lib/supabase/server";
import { dataBR } from "@/lib/formato";

const CAMPOS_CAIXA = ["abertura", "dinheiro", "cartao", "pix", "fiado", "saida", "sistema", "pg_fiado", "sangria"] as const;

const schema = z.object({
  data: zData,
  ...Object.fromEntries(CAMPOS_CAIXA.map((c) => [c, zValorOuZero])) as Record<(typeof CAMPOS_CAIXA)[number], typeof zValorOuZero>,
  observacao: z.string().trim().max(500).optional(),
});

export async function salvarDia(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(schema, fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirUsuario();
  const { observacao, ...resto } = v.dados;
  const { error } = await sb.from("caixa_dias").upsert({ ...resto, observacao: observacao || null }, { onConflict: "data" });
  if (error) return falha(erroBanco(error));
  revalidatePath("/caixa", "layout");
  revalidatePath("/");
  return sucesso(`Caixa de ${dataBR(v.dados.data)} salvo.`);
}

export async function excluirDia(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ data: zData }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirUsuario();
  const { error } = await sb.from("caixa_dias").delete().eq("data", v.dados.data);
  if (error) return falha(erroBanco(error));
  revalidatePath("/caixa", "layout");
  redirect(`/caixa?mes=${v.dados.data.slice(0, 7)}`);
}
