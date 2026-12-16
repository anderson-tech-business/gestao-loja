import { Formulario, Enviar } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { entrar } from "./actions";

export const metadata = { title: "Entrar — Gestão da Loja" };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold">Gestão da Loja</h1>
        <p className="mb-5 text-sm text-stone-500">Entre com seu e-mail e senha.</p>
        <Formulario acao={entrar} limparAoSalvar={false}>
          <Campo rotulo="E-mail">
            <input name="email" type="email" autoComplete="email" required className={inputCls} />
          </Campo>
          <Campo rotulo="Senha">
            <input name="senha" type="password" autoComplete="current-password" required className={inputCls} />
          </Campo>
          <Enviar>Entrar</Enviar>
        </Formulario>
      </div>
    </main>
  );
}
