import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { exigirUsuario } from "./supabase/server";

export const MODULOS = [
  { chave: "vendas", rotulo: "Vendas", lancar: "Só vender (não vê totais)" },
  { chave: "fiado", rotulo: "Fiado" },
  { chave: "caixa", rotulo: "Caixa", lancar: "Só lançar (não vê valores)" },
  { chave: "saidas", rotulo: "Saídas" },
  { chave: "produtos", rotulo: "Produtos" },
  { chave: "analises", rotulo: "Análises" },
] as const;
export type Modulo = (typeof MODULOS)[number]["chave"];
/** "lancar" existe no Caixa (registra o dia sem ver nenhum valor) e em Vendas (vende e vê só as próprias vendas de hoje). */
export type Nivel = "ver" | "editar" | "lancar";

export type Perfil = {
  user_id: string; email: string; nome: string | null; admin: boolean; ativo: boolean; aviso_boletos?: boolean;
  permissoes: Partial<Record<Modulo, Nivel>>;
};

/** Perfil de quem está logado (uma consulta por requisição). O banco aplica as mesmas regras via RLS. */
export const meuPerfil = cache(async () => {
  const { sb, usuario } = await exigirUsuario();
  const { data } = await sb.from("perfis").select("user_id, email, nome, admin, ativo, permissoes, aviso_boletos")
    .eq("user_id", usuario.id).maybeSingle<Perfil>();
  return data ?? { user_id: usuario.id, email: usuario.email ?? "", nome: null, admin: false, ativo: false, permissoes: {} };
});

export function pode(perfil: Perfil, modulo: Modulo, nivel: Nivel = "ver"): boolean {
  if (!perfil.ativo) return false;
  if (perfil.admin) return true;
  const p = perfil.permissoes[modulo];
  if (nivel === "ver") return p === "ver" || p === "editar";
  if (nivel === "lancar") return p === "lancar" || p === "editar";
  return p === "editar";
}

/** Para páginas e Server Actions: sem permissão, volta ao Início com aviso. */
export async function exigirModulo(modulo: Modulo, nivel: Nivel = "ver") {
  const perfil = await meuPerfil();
  if (!pode(perfil, modulo, nivel)) redirect(`/?sem_acesso=${modulo}`);
  const { sb, usuario } = await exigirUsuario();
  return { sb, usuario, perfil };
}

export async function exigirAdmin() {
  const perfil = await meuPerfil();
  if (!perfil.ativo || !perfil.admin) redirect("/perfil");
  const { sb, usuario } = await exigirUsuario();
  return { sb, usuario, perfil };
}
