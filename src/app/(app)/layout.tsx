import Link from "next/link";
import { Navegacao } from "@/components/navegacao";
import { exigirUsuario } from "@/lib/supabase/server";
import { brl } from "@/lib/formato";
import { sair } from "../login/actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { sb } = await exigirUsuario();
  const { data: amanha } = await sb.from("v_boletos_amanha").select("id, valor");
  const qtd = amanha?.length ?? 0;
  const total = (amanha ?? []).reduce((a, b) => a + Number(b.valor), 0);
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col pb-20 sm:pb-6">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="flex items-center justify-between px-4 py-3">
          <Link href="/" className="font-bold text-emerald-800">Gestão da Loja</Link>
          <Navegacao variante="topo" />
          <form action={sair}>
            <button className="text-sm text-stone-500 hover:text-stone-800">Sair</button>
          </form>
        </div>
        {qtd > 0 && (
          <Link href="/saidas?amanha=1" className="block bg-amber-100 px-4 py-2 text-sm font-medium text-amber-900">
            ⚠ {qtd} boleto{qtd > 1 ? "s vencem" : " vence"} amanhã — {brl(total)}
          </Link>
        )}
      </header>
      <main className="grid min-w-0 gap-4 p-4 [&>*]:min-w-0">{children}</main>
      <Navegacao variante="rodape" />
    </div>
  );
}
