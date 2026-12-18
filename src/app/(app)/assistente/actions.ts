"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { falha, sucesso, validar, type Estado } from "@/lib/acao";
import { exigirModulo } from "@/lib/permissoes";

const zConversa = z.uuid("Conversa inválida");

export async function renomearConversa(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zConversa, titulo: z.string().trim().min(1, "Informe um nome").max(120) }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("analises");
  const { error } = await sb.from("conversas").update({ titulo: v.dados.titulo }).eq("id", v.dados.id);
  if (error) return falha("Não foi possível renomear.");
  revalidatePath("/assistente");
  return sucesso("Conversa renomeada.");
}

export async function apagarConversa(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zConversa }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("analises");
  const { error } = await sb.from("conversas").delete().eq("id", v.dados.id);
  if (error) return falha("Não foi possível apagar.");
  revalidatePath("/assistente");
  redirect("/assistente");
}
