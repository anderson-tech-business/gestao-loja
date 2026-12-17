"use client";

import { useState, useTransition } from "react";
import { Enviar, Formulario } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { concluirCadastro, iniciarCadastro, type Cadastro } from "./actions";

export function CampoCodigo() {
  return (
    <Campo rotulo="Código de 6 números">
      <input name="codigo" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus
        className={`${inputCls} text-center text-2xl tracking-[0.4em]`} />
    </Campo>
  );
}

/** Mostra o QR Code e pede o primeiro código para ativar. */
export function CadastroAutenticador() {
  const [dados, setDados] = useState<Cadastro | null>(null);
  const [gerando, iniciar] = useTransition();
  if (!dados || "erro" in dados) {
    return (
      <div className="grid gap-3">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-700">
          <li>Instale no celular um app autenticador (Google Authenticator ou Microsoft Authenticator).</li>
          <li>Toque no botão abaixo e escaneie o QR Code com o app.</li>
          <li>Digite o código de 6 números que o app mostrar.</li>
        </ol>
        {dados && "erro" in dados && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{dados.erro}</p>}
        <button type="button" disabled={gerando} onClick={() => iniciar(async () => setDados(await iniciarCadastro()))}
          className="min-h-12 rounded-lg bg-marca-700 px-4 font-semibold text-white hover:bg-marca-800 disabled:opacity-50">
          {gerando ? "Gerando…" : "Gerar QR Code"}
        </button>
      </div>
    );
  }
  return (
    <div className="grid gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG gerado pelo Supabase (data URI) */}
      <img src={dados.qr} alt="QR Code para o app autenticador" className="mx-auto size-56 rounded-lg border border-stone-200 bg-white p-2" />
      <details className="text-sm text-stone-600">
        <summary className="cursor-pointer">Não consegue escanear? Digite a chave no app</summary>
        <code className="mt-2 block break-all rounded bg-stone-100 p-2 text-base">{dados.segredo}</code>
      </details>
      <Formulario acao={concluirCadastro} limparAoSalvar={false}>
        <input type="hidden" name="factorId" value={dados.factorId} />
        <CampoCodigo />
        <Enviar className="min-h-12 text-base">Ativar e entrar</Enviar>
      </Formulario>
    </div>
  );
}
