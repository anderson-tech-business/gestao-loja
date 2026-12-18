"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { NADA_GRAVADO, falha, sucesso, validar, type Estado } from "@/lib/acao";
import { MODULOS, exigirAdmin, type Modulo, type Nivel } from "@/lib/permissoes";
import { codigoValido, conferirCodigo, fatorVerificado } from "@/lib/mfa";
import { exigirUsuario } from "@/lib/supabase/server";

const zSenha = z.string().min(8, "A senha precisa ter pelo menos 8 caracteres").max(72);
const zUuid = z.uuid("Usuário inválido");

/** Lê os campos perm_<modulo> ("", "ver", "editar") do formulário. */
function lerPermissoes(fd: FormData): Partial<Record<Modulo, Nivel>> {
  const p: Partial<Record<Modulo, Nivel>> = {};
  for (const m of MODULOS) {
    const { chave } = m;
    const v = fd.get(`perm_${chave}`);
    if (v === "ver" || v === "editar") p[chave] = chave === "analises" ? "ver" : v;
    if (v === "lancar" && "lancar" in m) p[chave] = "lancar";
  }
  return p;
}

/** Chama a Edge Function com o token de quem está logado; ela confere se é admin. */
async function funcaoAdmin(corpo: Record<string, unknown>): Promise<string | null> {
  const { sb } = await exigirAdmin();
  const { data, error } = await sb.functions.invoke("admin-usuarios", { body: corpo });
  if (error) {
    const msg = await error.context?.json?.().then((j: { erro?: string }) => j.erro).catch(() => null);
    return msg ?? "Não foi possível concluir. Tente de novo.";
  }
  return (data as { erro?: string })?.erro ?? null;
}

// ---------------------------------------------------------------- meu perfil
export async function salvarMeuNome(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ nome: z.string().trim().max(80) }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirUsuario();
  const { error } = await sb.rpc("alterar_meu_nome", { novo_nome: v.dados.nome });
  if (error) return falha("Não foi possível salvar o nome.");
  revalidatePath("/", "layout");
  return sucesso("Nome salvo.");
}

export async function alternarAviso(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ ligar: z.enum(["0", "1"]) }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirUsuario();
  const ligar = v.dados.ligar === "1";
  const { error } = await sb.rpc("alterar_meu_aviso", { ligar });
  if (error) return falha("Não foi possível mudar o aviso.");
  revalidatePath("/perfil");
  return sucesso(ligar ? "Aviso ligado." : "Aviso desligado.");
}

export async function trocarMinhaSenha(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ senha: zSenha, confirmar: z.string() }), fd);
  if ("erro" in v) return falha(v.erro);
  if (v.dados.senha !== v.dados.confirmar) return falha("As duas senhas não são iguais.");
  const codigo = fd.get("codigo");
  if (!codigoValido(codigo)) return falha("Digite o código de 6 números do app autenticador.");
  const { sb } = await exigirUsuario();
  const fator = await fatorVerificado(sb);
  if (!fator || !(await conferirCodigo(sb, fator.id, codigo.replace(/\s/g, "")))) return falha("Código do autenticador incorreto ou vencido.");
  const { error } = await sb.auth.updateUser({ password: v.dados.senha });
  if (error) return falha(error.message.includes("different") ? "A nova senha precisa ser diferente da atual." : "Não foi possível trocar a senha.");
  return sucesso("Senha trocada.");
}

// ---------------------------------------------------------------- administração
export async function criarUsuario(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({
    email: z.email("E-mail inválido"), nome: z.string().trim().max(80).optional(), senha: zSenha, admin: z.string().optional(),
  }), fd);
  if ("erro" in v) return falha(v.erro);
  const erro = await funcaoAdmin({
    acao: "criar", email: v.dados.email, nome: v.dados.nome ?? "", senha: v.dados.senha,
    admin: v.dados.admin === "on", permissoes: lerPermissoes(fd),
  });
  if (erro) return falha(erro);
  revalidatePath("/perfil");
  return sucesso(`Usuário ${v.dados.email} criado. Passe a senha para a pessoa; ela pode trocar no Perfil.`);
}

export async function salvarPermissoes(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ user_id: zUuid, admin: z.string().optional(), ativo: z.string().optional() }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb, usuario } = await exigirAdmin();
  const admin = v.dados.admin === "on";
  const ativo = v.dados.ativo === "on";
  if (v.dados.user_id === usuario.id && (!admin || !ativo)) {
    return falha("Você não pode tirar o seu próprio acesso de administradora.");
  }
  const { data, error } = await sb.from("perfis").update({ admin, ativo, permissoes: lerPermissoes(fd) }).eq("user_id", v.dados.user_id).select("user_id");
  if (error) return falha("Não foi possível salvar as permissões.");
  if (!data?.length) return falha(NADA_GRAVADO);
  revalidatePath("/", "layout");
  return sucesso("Permissões salvas.");
}

export async function redefinirSenha(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ user_id: zUuid, senha: zSenha }), fd);
  if ("erro" in v) return falha(v.erro);
  const erro = await funcaoAdmin({ acao: "redefinir_senha", user_id: v.dados.user_id, senha: v.dados.senha });
  return erro ? falha(erro) : sucesso("Senha redefinida.");
}

export async function removerUsuario(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ user_id: zUuid }), fd);
  if ("erro" in v) return falha(v.erro);
  const erro = await funcaoAdmin({ acao: "remover", user_id: v.dados.user_id });
  if (erro) return falha(erro);
  revalidatePath("/perfil");
  return sucesso("Usuário removido.");
}

export async function zerarAutenticador(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ user_id: zUuid }), fd);
  if ("erro" in v) return falha(v.erro);
  const erro = await funcaoAdmin({ acao: "zerar_mfa", user_id: v.dados.user_id });
  return erro ? falha(erro) : sucesso("Autenticador zerado. No próximo acesso a pessoa cadastra um novo.");
}
