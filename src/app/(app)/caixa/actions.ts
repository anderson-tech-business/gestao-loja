"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { NADA_GRAVADO, erroBanco, falha, sucesso, validar, zData, zValorOuZero, type Estado } from "@/lib/acao";
import { exigirModulo, pode } from "@/lib/permissoes";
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
  const { sb, perfil } = await exigirModulo("caixa", "lancar");
  const { observacao, ...resto } = v.dados;
  const linha = { ...resto, observacao: observacao || null };
  // Quem só lança não lê nem altera dias existentes: grava apenas um dia novo.
  const { error } = pode(perfil, "caixa", "editar")
    ? await sb.from("caixa_dias").upsert(linha, { onConflict: "data" })
    : await sb.from("caixa_dias").insert(linha);
  if (error?.code === "23505") return falha(`O caixa de ${dataBR(v.dados.data)} já foi lançado. Para corrigir, fale com a administradora.`);
  if (error) return falha(erroBanco(error));
  revalidatePath("/caixa", "layout");
  revalidatePath("/");
  return sucesso(`Caixa de ${dataBR(v.dados.data)} salvo.`);
}

export async function excluirDia(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ data: zData }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("caixa", "editar");
  const { data, error } = await sb.from("caixa_dias").delete().eq("data", v.dados.data).select("id");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha(NADA_GRAVADO);
  revalidatePath("/caixa", "layout");
  redirect(`/caixa?mes=${v.dados.data.slice(0, 7)}`);
}
