"use server";

import { revalidatePath } from "next/cache";
import { NADA_GRAVADO, erroBanco, falha, sucesso, zQuantidadeOpcional, type Estado } from "@/lib/acao";
import { plural } from "@/lib/formato";
import { exigirModulo } from "@/lib/permissoes";

/** Grava só os campos que a pessoa mudou (compara com o valor que a tela mostrava). */
export async function salvarContagem(_: Estado, fd: FormData): Promise<Estado> {
  const { sb } = await exigirModulo("produtos", "editar");
  const itens = new Map<number, { id: number; estoque?: number | null; minimo?: number | null }>();
  for (const [nome, valor] of fd.entries()) {
    const m = /^(contado|minimo)_(\d+)$/.exec(nome);
    if (!m || typeof valor !== "string" || valor.trim() === String(fd.get(`antes_${nome}`) ?? "")) continue;
    const r = zQuantidadeOpcional.safeParse(valor);
    if (!r.success || (r.data ?? 0) > 999_999_999) return falha(`“${valor}” não é uma quantidade válida. Nada foi salvo.`);
    const id = Number(m[2]);
    itens.set(id, { ...(itens.get(id) ?? { id }), [m[1] === "contado" ? "estoque" : "minimo"]: r.data });
  }
  if (itens.size === 0) return falha("Nenhuma quantidade foi alterada.");
  const { data, error } = await sb.rpc("salvar_contagem", { itens: [...itens.values()] });
  if (error) return falha(erroBanco(error));
  if (Number(data) < itens.size) return falha(NADA_GRAVADO);
  revalidatePath("/", "layout");
  return sucesso(`${plural(itens.size, "produto atualizado", "produtos atualizados")}.`);
}
