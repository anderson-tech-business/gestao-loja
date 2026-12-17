import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseEnv } from "./env";

export async function criarSupabase() {
  // cookies() primeiro: marca a rota como dinâmica antes de qualquer erro de configuração.
  const cookieStore = await cookies();
  const { url, chave } = supabaseEnv();
  return createServerClient(url, chave, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (lista) => {
        try {
          lista.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Chamado de um Server Component: o proxy já renova a sessão.
        }
      },
    },
  });
}

/** Cliente autenticado; redireciona para /login se não houver sessão. */
export async function exigirUsuario() {
  const sb = await criarSupabase();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/login");
  // Defesa extra além do proxy e do banco: sem o código do autenticador, nada de dados.
  const { data: nivel } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (nivel?.currentLevel !== "aal2") redirect("/mfa");
  return { sb, usuario: data.user };
}
