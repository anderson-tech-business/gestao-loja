"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { erroBanco, falha, sucesso, validar, zId, type Estado } from "@/lib/acao";
import { exigirAdmin } from "@/lib/permissoes";

export async function desfazer(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirAdmin();
  const { error } = await sb.rpc("desfazer", { p_id: v.dados.id });
  if (error) return falha(erroBanco(error));
  revalidatePath("/", "layout");
  return sucesso("Alteração desfeita.");
}
