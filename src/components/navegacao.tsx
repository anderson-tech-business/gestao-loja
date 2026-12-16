"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "./ui";

const ITENS = [
  { href: "/", rotulo: "Início", icone: "⌂" },
  { href: "/fiado", rotulo: "Fiado", icone: "✎" },
  { href: "/caixa", rotulo: "Caixa", icone: "$" },
  { href: "/saidas", rotulo: "Saídas", icone: "⇩" },
  { href: "/produtos", rotulo: "Produtos", icone: "▦" },
];

export function Navegacao({ variante }: { variante: "topo" | "rodape" }) {
  const atual = usePathname();
  const ativo = (href: string) => (href === "/" ? atual === "/" : atual.startsWith(href));
  if (variante === "topo") {
    return (
      <nav className="hidden gap-1 sm:flex">
        {ITENS.map((i) => (
          <Link key={i.href} href={i.href} className={cn("rounded-lg px-3 py-1.5 text-sm",
            ativo(i.href) ? "bg-emerald-50 font-medium text-emerald-800" : "text-stone-600 hover:bg-stone-100")}>
            {i.rotulo}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden">
      {ITENS.map((i) => (
        <Link key={i.href} href={i.href} className={cn("flex flex-col items-center py-2 text-xs",
          ativo(i.href) ? "font-semibold text-emerald-800" : "text-stone-500")}>
          <span aria-hidden className="text-lg leading-none">{i.icone}</span>
          {i.rotulo}
        </Link>
      ))}
    </nav>
  );
}
