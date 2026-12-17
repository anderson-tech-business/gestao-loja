"use server";

import { redirect } from "next/navigation";
import { falha, type Estado } from "@/lib/acao";
import { codigoValido, conferirCodigo, fatorVerificado } from "@/lib/mfa";
import { criarSupabase } from "@/lib/supabase/server";

async function sessao() {
  const sb = await criarSupabase();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/login");
  return sb;
}

/** Login: confere o código do autenticador já cadastrado. */
export async function confirmarCodigo(_: Estado, fd: FormData): Promise<Estado> {
  const codigo = fd.get("codigo");
  if (!codigoValido(codigo)) return falha("Digite os 6 números que aparecem no app.");
  const sb = await sessao();
  const fator = await fatorVerificado(sb);
  if (!fator) redirect("/mfa");
  if (!(await conferirCodigo(sb, fator.id, codigo.replace(/\s/g, "")))) return falha("Código incorreto ou vencido. Use o número que está no app agora.");
  redirect("/");
}

export type Cadastro = { factorId: string; qr: string; segredo: string } | { erro: string };

/** Primeiro acesso: gera o QR Code para o app autenticador. */
export async function iniciarCadastro(): Promise<Cadastro> {
  const sb = await sessao();
  if (await fatorVerificado(sb)) return { erro: "Você já tem um autenticador cadastrado." };
  // Remove tentativas anteriores não concluídas.
  const { data: lista } = await sb.auth.mfa.listFactors();
  for (const f of lista?.all ?? []) if (f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Gestão da Loja", issuer: "Gestão da Loja" });
  if (error || !data) return { erro: "Não foi possível gerar o QR Code. Tente de novo." };
  return { factorId: data.id, qr: data.totp.qr_code, segredo: data.totp.secret };
}

/** Primeiro acesso: confirma o código para ativar o autenticador. */
export async function concluirCadastro(_: Estado, fd: FormData): Promise<Estado> {
  const codigo = fd.get("codigo");
  const factorId = fd.get("factorId");
  if (!codigoValido(codigo)) return falha("Digite os 6 números que aparecem no app.");
  if (typeof factorId !== "string" || !/^[0-9a-f-]{36}$/i.test(factorId)) return falha("Gere o QR Code de novo.");
  const sb = await sessao();
  if (!(await conferirCodigo(sb, factorId, codigo.replace(/\s/g, "")))) return falha("Código incorreto. Confira se escaneou o QR Code e use o número atual.");
  redirect("/");
}
