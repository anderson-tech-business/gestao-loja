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
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col pb-20 sm:pb-6">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="flex items-center justify-between px-4">
          <Link href="/" className="flex min-h-12 items-center font-bold text-emerald-800">Gestão da Loja</Link>
          <Navegacao variante="topo" />
          <form action={sair}>
            <button className="-mr-2 min-h-11 rounded-lg px-3 text-sm text-stone-600 hover:bg-stone-100 hover:text-stone-900">Sair</button>
          </form>
        </div>
        {partes.length > 0 && (
          <Link href="/saidas" className={urgente
            ? "block bg-red-50 px-4 py-2 text-sm font-medium text-red-800 hover:bg-red-100"
            : "block bg-amber-100 px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-200"}>
            <span aria-hidden>⚠ </span>Boletos: {partes.join(" · ")} ›
          </Link>
        )}
      </header>
      <main className="grid min-w-0 gap-4 p-4 [&>*]:min-w-0">{children}</main>
      <Navegacao variante="rodape" />
    </div>
  );
}
