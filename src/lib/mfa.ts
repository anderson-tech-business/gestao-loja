import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Autenticador (TOTP) já confirmado do usuário logado, se houver. */
export async function fatorVerificado(sb: SupabaseClient) {
  const { data } = await sb.auth.mfa.listFactors();
  return data?.totp?.find((f) => f.status === "verified") ?? null;
}

/** Confere um código de 6 dígitos do app autenticador; sobe a sessão para AAL2. */
export async function conferirCodigo(sb: SupabaseClient, factorId: string, codigo: string) {
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: codigo });
  return !error;
}

export const codigoValido = (v: unknown): v is string => typeof v === "string" && /^\d{6}$/.test(v.replace(/\s/g, ""));
