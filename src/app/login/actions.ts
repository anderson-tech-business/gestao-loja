"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { falha, validar, type Estado } from "@/lib/acao";
import { criarSupabase } from "@/lib/supabase/server";

const schema = z.object({
  email: z.email("E-mail inválido"),
  senha: z.string().min(1, "Informe a senha"),
});

export async function entrar(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(schema, fd);
  if ("erro" in v) return falha(v.erro);
  const sb = await criarSupabase();
  const { error } = await sb.auth.signInWithPassword({ email: v.dados.email, password: v.dados.senha });
  if (error) return falha("E-mail ou senha incorretos.");
  redirect("/");
}

export async function sair() {
  const sb = await criarSupabase();
  await sb.auth.signOut();
  redirect("/login");
}
