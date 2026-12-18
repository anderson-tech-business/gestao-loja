"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui";

const ABAS = [
  { href: "/analises", rotulo: "Geral" },
  { href: "/analises/previsao", rotulo: "Previsão de caixa" },
  { href: "/analises/produtos", rotulo: "Por produto" },
  { href: "/analises/indicadores", rotulo: "Indicadores do negócio" },
];

export function AbasAnalise() {
  const atual = usePathname();
  return (
    <nav aria-label="Seções de análise" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b-2 border-stone-300">
      {ABAS.map((a) => {
        const ativa = a.href === atual;
        return (
          <Link key={a.href} href={a.href} aria-current={ativa ? "page" : undefined}
            className={cn("-mb-0.5 inline-flex min-h-11 shrink-0 items-center border-b-4 px-4 text-sm font-bold uppercase tracking-wide",
              ativa ? "border-marca-600 text-stone-900" : "border-transparent text-stone-600 hover:text-stone-800")}>
            {a.rotulo}
          </Link>
        );
      })}
    </nav>
  );
}
