import Link from "next/link";
import { Avisos } from "@/components/avisos";
import { Navegacao } from "@/components/navegacao";
import { boletosUrgentes } from "@/lib/consultas";
import { MODULOS, meuPerfil, pode } from "@/lib/permissoes";
import { brl, plural } from "@/lib/formato";
import { sair } from "../login/actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const perfil = await meuPerfil();
  if (!perfil.ativo) {
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="max-w-sm">
          <h1 className="text-2xl font-bold uppercase">Acesso desativado</h1>
          <p className="mt-2 text-stone-600">Seu usuário está desativado. Fale com a administradora da loja.</p>
          <form action={sair} className="mt-4"><button className="min-h-11 rounded-md bg-grafite-900 px-4 text-white">Sair</button></form>
        </div>
      </main>
    );
  }
  const liberados = MODULOS.filter((m) => pode(perfil, m.chave) || (m.chave === "caixa" && pode(perfil, "caixa", "lancar"))).map((m) => `/${m.chave}`);
  const verSaidas = pode(perfil, "saidas");
  const { vencidos, hoje, amanha } = verSaidas ? await boletosUrgentes()
    : { vencidos: { lista: [], total: 0 }, hoje: { lista: [], total: 0 }, amanha: { lista: [], total: 0 } };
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
          <Navegacao variante="topo" liberados={liberados} />
          <div className="-mr-2 flex items-center">
          <Link href="/perfil" className="flex min-h-11 items-center gap-1.5 rounded-md px-3 text-sm text-stone-300 hover:bg-grafite-700 hover:text-white">
            <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>
            <span className="max-w-32 truncate">{perfil.nome?.split(" ")[0] || "Perfil"}</span>
          </Link>
          <form action={sair}>
            <button className="min-h-11 rounded-md px-3 text-sm text-stone-300 hover:bg-grafite-700 hover:text-white">Sair</button>
          </form>
          </div>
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
      {pode(perfil, "analises") && (
        <Link href="/assistente" aria-label="Abrir o assistente de gestão"
          className="fixed bottom-24 right-4 z-20 flex min-h-14 items-center gap-2 rounded-full bg-marca-700 px-5 font-semibold text-white shadow-lg hover:bg-marca-800 sm:bottom-6 sm:right-6">
          <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></svg>
          <span className="hidden sm:inline">Assistente</span>
        </Link>
      )}
      <Avisos />
      <Navegacao variante="rodape" liberados={liberados} />
    </div>
  );
}
