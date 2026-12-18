"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "./ui";

// Ícones de traço (24×24), desenhados aqui para não depender de fonte nem de biblioteca.
const ICONES: Record<string, string> = {
  inicio: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  fiado: "M4 5h16v14H4zM8 9h8M8 13h5",
  vendas: "M3 4h2l2.5 11h10L20 7H6.5M9 20h.01M17 20h.01",
  caixa: "M3 7h18v12H3zM3 11h18M7 15h2",
  saidas: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  produtos: "M3 7.5 12 3l9 4.5v9L12 21l-9-4.5zM3 7.5l9 4.5 9-4.5M12 12v9",
  analises: "M4 20V10M10 20V4M16 20v-7M22 20H2",
};

const ITENS = [
  { href: "/", rotulo: "Início", icone: "inicio" },
  { href: "/vendas", rotulo: "Vendas", icone: "vendas" },
  { href: "/fiado", rotulo: "Fiado", icone: "fiado" },
  { href: "/caixa", rotulo: "Caixa", icone: "caixa" },
  { href: "/saidas", rotulo: "Saídas", icone: "saidas" },
  { href: "/produtos", rotulo: "Produtos", icone: "produtos" },
  { href: "/analises", rotulo: "Análises", icone: "analises" },
];

function Icone({ nome }: { nome: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONES[nome]} />
    </svg>
  );
}

/** `liberados`: hrefs que o usuário pode ver (o Início sempre aparece). */
export function Navegacao({ variante, liberados }: { variante: "topo" | "rodape"; liberados: string[] }) {
  const atual = usePathname();
  const itens = ITENS.filter((i) => i.href === "/" || liberados.includes(i.href));
  const ativo = (href: string) => (href === "/" ? atual === "/" : atual.startsWith(href));
  if (variante === "topo") {
    return (
      <nav aria-label="Principal" className="hidden gap-1 sm:flex">
        {itens.map((i) => (
          <Link key={i.href} href={i.href} aria-current={ativo(i.href) ? "page" : undefined}
            className={cn("rounded-md px-1.5 py-2 text-[13px] font-semibold uppercase lg:px-3 lg:text-sm lg:tracking-wide",
              ativo(i.href) ? "bg-marca-600 text-white" : "text-stone-300 hover:bg-grafite-700 hover:text-white")}>
            {i.rotulo}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <nav aria-label="Principal" style={{ gridTemplateColumns: `repeat(${itens.length}, minmax(0, 1fr))` }}
      className="fixed inset-x-0 bottom-0 z-10 grid border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden print:hidden">
      {itens.map((i) => (
        <Link key={i.href} href={i.href} aria-current={ativo(i.href) ? "page" : undefined}
          className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] leading-tight min-[430px]:text-[13px]",
            ativo(i.href) ? "font-semibold text-marca-800" : "text-stone-600")}>
          <Icone nome={i.icone} />
          {i.rotulo}
        </Link>
      ))}
    </nav>
  );
}
