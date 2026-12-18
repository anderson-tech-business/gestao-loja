"use server";

import { falha, sucesso, type Estado } from "@/lib/acao";
import { conversar, IaIndisponivel } from "@/lib/ia";
import { exigirAdmin } from "@/lib/permissoes";

/** Faz uma pergunta mínima para ver qual provedor responde agora (gasta 1 chamada da cota). */
export async function testarIa(): Promise<Estado> {
  await exigirAdmin();
  try {
    const r = await conversar([{ role: "user", content: "Responda apenas: ok" }], "", false);
    return sucesso(`Respondeu: ${r.provedor} (${r.modelo}) — “${r.texto.trim().slice(0, 40)}”`);
  } catch (e) {
    if (e instanceof IaIndisponivel) return falha(`Nenhum provedor respondeu. ${e.tentativas.join(" · ") || "Nenhuma chave configurada."}`);
    return falha("Não foi possível testar agora.");
  }
}
