import Link from "next/link";
import type { ReactNode } from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { deslocarMes, nomeMes } from "@/lib/formato";

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

export function Cartao({ titulo, acao, children, className }: { titulo?: ReactNode; acao?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border border-stone-200 border-t-4 border-t-grafite-800 bg-white p-4 shadow-sm lg:p-5", className)}>
      {(titulo || acao) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {titulo && <h2 className="text-lg font-bold uppercase tracking-wide text-stone-800">{titulo}</h2>}
          {acao}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ rotulo, valor, detalhe, tom }: { rotulo: string; valor: ReactNode; detalhe?: ReactNode; tom?: "pos" | "neg" | "alerta" | "receber" }) {
  return (
    <div className={cn("rounded-xl border bg-white p-3",
      tom === "alerta" ? "border-amber-300 bg-amber-50" : "border-stone-200")}>
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-600">{rotulo}</p>
      <p className={cn("mt-1 text-xl font-semibold tabular-nums lg:text-2xl",
        tom === "pos" && "text-emerald-700", tom === "neg" && "text-red-700", tom === "receber" && "text-amber-800")}>{valor}</p>
      {detalhe && <p className="mt-0.5 text-xs text-stone-600">{detalhe}</p>}
    </div>
  );
}

export function Kpis({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{children}</div>;
}

export function Titulo({ children, acao }: { children: ReactNode; acao?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-bold uppercase tracking-wide text-stone-900 lg:text-3xl">{children}</h1>
      {acao}
    </div>
  );
}

/** Navegação ‹ mês › preservando outros parâmetros. */
export function SeletorMes({ mes, base, extra = {} }: { mes: string; base: string; extra?: Record<string, string> }) {
  const href = (m: string) => `${base}?${new URLSearchParams({ ...extra, mes: m })}`;
  return (
    <div className="flex items-center gap-1 rounded-lg border border-stone-200 bg-white p-1 text-sm">
      <Link href={href(deslocarMes(mes, -1))} className="flex min-h-10 min-w-10 items-center justify-center rounded hover:bg-stone-100" aria-label="Mês anterior">‹</Link>
      <span className="min-w-36 text-center font-medium">{nomeMes(mes)}</span>
      <Link href={href(deslocarMes(mes, 1))} className="flex min-h-10 min-w-10 items-center justify-center rounded hover:bg-stone-100" aria-label="Próximo mês">›</Link>
    </div>
  );
}

/** Dinheiro a receber (fiado): âmbar. Vermelho fica para o que está atrasado ou negativo. */
export const corReceber = "text-amber-800";

export function Voltar({ href }: { href: string }) {
  return <Link href={href} className="-mr-2 flex min-h-11 items-center rounded-lg px-3 text-sm text-stone-600 hover:bg-stone-100">‹ voltar</Link>;
}

export function Campo({ rotulo, children, className }: { rotulo: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("grid gap-1 text-sm", className)}>
      <span className="text-stone-600">{rotulo}</span>
      {children}
    </label>
  );
}

export const inputCls = "min-h-10 w-full rounded-lg border border-stone-300 bg-white px-3 text-base sm:text-sm focus:border-marca-600 focus:outline-none focus:ring-2 focus:ring-marca-600/25";

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-stone-600">{children}</p>;
}

export function LinkBotao({ href, children, variante = "primario" }: { href: string; children: ReactNode; variante?: "primario" | "secundario" }) {
  return (
    <Link href={href} className={cn("inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-medium",
      variante === "primario" ? "bg-marca-700 text-white hover:bg-marca-800" : "border border-stone-300 bg-white hover:bg-stone-50")}>
      {children}
    </Link>
  );
}

/** Painel recolhível (formulários de lançamento). */
export function Abrir({ rotulo, children, aberto }: { rotulo: string; children: ReactNode; aberto?: boolean }) {
  return (
    <details open={aberto} className="group rounded-xl border border-stone-200 bg-white shadow-sm">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 font-medium text-marca-800">
        {rotulo}<span className="text-stone-400 transition group-open:rotate-45">+</span>
      </summary>
      <div className="border-t border-stone-100 p-4">{children}</div>
    </details>
  );
}
