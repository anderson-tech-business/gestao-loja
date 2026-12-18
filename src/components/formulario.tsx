"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { Estado } from "@/lib/acao";
import { avisar } from "./avisos";
import { cn } from "./ui";

type Acao = (estado: Estado, fd: FormData) => Promise<Estado>;

/** Mostra o sucesso como aviso fora do formulário, que pode sair da tela ao gravar. */
const comAviso = (acao: Acao): Acao => async (estado, fd) => {
  const r = await acao(estado, fd);
  if (r?.ok) avisar(r.ok);
  return r;
};

/** Formulário ligado a uma Server Action, com mensagem de erro/sucesso. `emAviso`: sucesso num aviso fora da lista. */
export function Formulario({
  acao, children, className, limparAoSalvar = true, aoSalvar, emAviso = false,
}: { acao: Acao; children: ReactNode; className?: string; limparAoSalvar?: boolean; aoSalvar?: () => void; emAviso?: boolean }) {
  const [estado, enviar] = useActionState(emAviso ? comAviso(acao) : acao, null);
  const ref = useRef<HTMLFormElement>(null);
  const tratado = useRef<Estado>(null);
  useEffect(() => {
    // Uma vez por resultado: `aoSalvar` muda a cada renderização e não pode repetir a limpeza.
    if (!estado?.ok || tratado.current === estado) return;
    tratado.current = estado;
    if (limparAoSalvar) ref.current?.reset();
    aoSalvar?.();
  }, [estado, limparAoSalvar, aoSalvar]);
  return (
    <form ref={ref} action={enviar}
      // Com `action` sozinho o React limpa os campos até quando dá erro; enviando por aqui, só limpamos ao gravar.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => enviar(fd));
      }}
      className={cn("grid gap-3", className)}>
      {children}
      {estado?.erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{estado.erro}</p>}
      {estado?.ok && !emAviso && <p role="status" className="rounded-lg bg-marca-50 px-3 py-2 text-sm text-emerald-700">{estado.ok}</p>}
    </form>
  );
}

export function Enviar({ children, variante = "primario", confirmar, className }: {
  children: ReactNode; variante?: "primario" | "secundario" | "perigo"; confirmar?: string; className?: string;
}) {
  const { pending } = useFormStatus();
  const estilos = {
    primario: "bg-marca-700 text-white hover:bg-marca-800",
    secundario: "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50",
    perigo: "border border-red-200 bg-white text-red-700 hover:bg-red-50",
  }[variante];
  return (
    <button
      type="submit"
      disabled={pending}
      onClick={(e) => { if (confirmar && !window.confirm(confirmar)) e.preventDefault(); }}
      className={cn("min-h-10 rounded-lg px-4 text-sm font-medium transition disabled:opacity-50", estilos, className)}
    >
      {pending ? "Salvando…" : children}
    </button>
  );
}

/** Botão de ação única (ex.: excluir, marcar pago) com campos ocultos. */
export function BotaoAcao({ acao, campos, children, variante = "secundario", confirmar }: {
  acao: Acao; campos: Record<string, string | number>; children: ReactNode;
  variante?: "primario" | "secundario" | "perigo"; confirmar?: string;
}) {
  const [estado, enviar] = useActionState(comAviso(acao), null);
  return (
    <form action={enviar} className="inline">
      {Object.entries(campos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Enviar variante={variante} confirmar={confirmar} className="min-h-11 px-3 text-sm sm:min-h-8 sm:text-xs">{children}</Enviar>
      {estado?.erro && <span role="alert" className="ml-2 text-xs text-red-700">{estado.erro}</span>}
    </form>
  );
}
