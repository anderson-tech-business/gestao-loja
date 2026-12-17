import type { ReactNode } from "react";

/** Desativa todos os campos e botões de dentro quando o usuário só pode ver a aba. */
export function SomenteLeitura({ ativo, aba, children }: { ativo: boolean; aba: string; children: ReactNode }) {
  if (!ativo) return <>{children}</>;
  return (
    <>
      <p role="status" className="rounded-md border border-stone-300 bg-stone-50 px-4 py-2 text-sm text-stone-700">
        Você pode ver a aba {aba}, mas não alterar. Peça à administradora para liberar a edição.
      </p>
      <fieldset disabled className="contents [&_button]:cursor-not-allowed [&_button]:opacity-60 [&_input]:opacity-70">
        {children}
      </fieldset>
    </>
  );
}
