"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { erroBanco, falha, sucesso, validar, zValor, type Estado } from "@/lib/acao";
import { exigirAdmin } from "@/lib/permissoes";
import { CHAVES_PARAMETROS } from "./parametros";

/** Salva o "balanço" usado nos indicadores (só administradora). */
export async function salvarParametros(_: Estado, fd: FormData): Promise<Estado> {
  const forma = Object.fromEntries(CHAVES_PARAMETROS.map((c) => [c, zValor().optional().or(z.literal("").transform(() => undefined))]));
  const v = validar(z.object(forma), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirAdmin();
  const linhas = CHAVES_PARAMETROS.map((c) => ({ chave: `neg_${c}`, valor: String((v.dados as Record<string, number | undefined>)[c] ?? 0) }));
  const { error } = await sb.from("configuracoes").upsert(linhas, { onConflict: "chave" });
  if (error) return falha(erroBanco(error));
  revalidatePath("/analises/indicadores");
  return sucesso("Parâmetros salvos.");
}
