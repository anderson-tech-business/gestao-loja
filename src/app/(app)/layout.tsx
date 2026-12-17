import Link from "next/link";
import { Navegacao } from "@/components/navegacao";
import { boletosUrgentes } from "@/lib/consultas";
import { brl, plural } from "@/lib/formato";
import { sair } from "../login/actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { vencidos, hoje, amanha } = await boletosUrgentes();
  const partes = [
    vencidos.lista.length && `${plural(vencidos.lista.length, "boleto vencido", "boletos vencidos")} (${brl(vencidos.total)})`,
    hoje.lista.length && `${plural(hoje.lista.length, "vence", "vencem")} hoje (${brl(hoje.total)})`,
    amanha.lista.length && `${plural(amanha.lista.length, "vence", "vencem")} amanhã (${brl(amanha.total)})`,
  ].filter(Boolean);
  const urgente = vencidos.lista.length + hoje.lista.length > 0;
  return (
    <div className="flex min-h-dvh flex-col pb-20 sm:pb-6">
      <header className="sticky top-0 z-10 bg-grafite-900 text-white shadow">
        <div className="flex items-center justify-between gap-4 px-4 lg:px-8">
          <Link href="/" className="flex min-h-14 items-center gap-2">
            <svg aria-hidden viewBox="0 0 32 32" className="size-8 rounded bg-marca-600 p-1">
              {/* tijolos */}
              <path d="M3 7h12v5H3zM17 7h12v5H17zM3 14h6v5H3zM11 14h10v5H11zM23 14h6v5h-6zM3 21h12v5H3zM17 21h12v5H17z" fill="#fff" />
            </svg>
            <span className="titulo-display text-xl font-bold uppercase tracking-wide">Gestão da Loja</span>
          </Link>
          <Navegacao variante="topo" />
          <form action={sair}>
            <button className="-mr-2 min-h-11 rounded-md px-3 text-sm text-stone-300 hover:bg-grafite-700 hover:text-white">Sair</button>
          </form>
        </div>
        {partes.length > 0 && (
          <Link href="/saidas" className={urgente
            ? "block bg-red-50 px-4 py-2 lg:px-8 text-sm font-medium text-red-800 hover:bg-red-100"
            : "block bg-amber-100 px-4 py-2 lg:px-8 text-sm font-medium text-amber-900 hover:bg-amber-200"}>
            <span aria-hidden>⚠ </span>Boletos: {partes.join(" · ")} ›
          </Link>
        )}
        <div className="faixa-obra" aria-hidden />
      </header>
      <main className="grid min-w-0 gap-4 p-4 lg:gap-6 lg:px-8 lg:py-6 [&>*]:min-w-0">{children}</main>
      <Navegacao variante="rodape" />
    </div>
  );
}
