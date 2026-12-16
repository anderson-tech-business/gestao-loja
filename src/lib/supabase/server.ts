import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseEnv } from "./env";

export async function criarSupabase() {
  const { url, chave } = supabaseEnv();
  const cookieStore = await cookies();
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
  return { sb, usuario: data.user };
}
