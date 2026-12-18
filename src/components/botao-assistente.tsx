"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Atalho flutuante do assistente. Não aparece em Vendas, onde cobriria o botão de finalizar. */
export function BotaoAssistente() {
  if (usePathname().startsWith("/vendas")) return null;
  return (
    <Link href="/assistente" aria-label="Abrir o assistente de gestão"
      className="fixed bottom-24 right-4 z-20 flex min-h-14 items-center gap-2 rounded-full bg-marca-700 px-5 font-semibold text-white shadow-lg hover:bg-marca-800 sm:bottom-6 sm:right-6 print:hidden">
      <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></svg>
      <span className="hidden sm:inline">Assistente</span>
    </Link>
  );
}
