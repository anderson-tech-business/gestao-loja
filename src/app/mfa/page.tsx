import { redirect } from "next/navigation";
import { Enviar, Formulario } from "@/components/formulario";
import { fatorVerificado } from "@/lib/mfa";
import { criarSupabase } from "@/lib/supabase/server";
import { sair } from "../login/actions";
import { confirmarCodigo } from "./actions";
import { CadastroAutenticador, CampoCodigo } from "./cadastro";

export const metadata = { title: "Verificação em duas etapas — Gestão da Loja" };

export default async function MfaPage() {
  const sb = await criarSupabase();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/login");
  const fator = await fatorVerificado(sb);

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold">Verificação em duas etapas</h1>
        <p className="mb-5 text-sm text-stone-600">
          {fator
            ? "Abra o app autenticador no celular e digite o código de “Gestão da Loja”."
            : "Para proteger a loja, cada pessoa precisa ligar um app autenticador à sua conta. Isso é feito só uma vez."}
        </p>
        {fator ? (
          <Formulario acao={confirmarCodigo} limparAoSalvar={false}>
            <CampoCodigo />
            <Enviar className="min-h-12 text-base">Confirmar</Enviar>
          </Formulario>
        ) : (
          <CadastroAutenticador />
        )}
        <form action={sair} className="mt-5 border-t border-stone-200 pt-4 text-center">
          <button className="text-sm text-stone-600 underline">Sair e entrar com outra conta</button>
        </form>
        <p className="mt-3 text-xs text-stone-600">Perdeu o celular? Peça à administradora para zerar seu autenticador.</p>
      </div>
    </main>
  );
}
