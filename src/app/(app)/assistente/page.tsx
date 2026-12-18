import Link from "next/link";
import { BotaoAcao, Enviar, Formulario } from "@/components/formulario";
import { cn, inputCls } from "@/components/ui";
import { exigirModulo } from "@/lib/permissoes";
import { apagarConversa, renomearConversa } from "./actions";
import { Chat, type MensagemChat } from "./chat";

export const metadata = { title: "Assistente — Gestão da Loja" };

export default async function AssistentePage({ searchParams }: PageProps<"/assistente">) {
  const { sb } = await exigirModulo("analises");
  const sp = await searchParams;
  const atual = typeof sp.c === "string" && /^[0-9a-f-]{36}$/i.test(sp.c) ? sp.c : null;

  const { data: conversas } = await sb.from("conversas").select("id, titulo, atualizado_em").order("atualizado_em", { ascending: false }).limit(100);
  const selecionada = atual ? (conversas ?? []).find((c) => c.id === atual) ?? null : null;
  const { data: msgs } = selecionada
    ? await sb.from("mensagens").select("id, papel, conteudo, provedor, modelo").eq("conversa_id", selecionada.id).order("id").limit(500)
    : { data: [] };

  const lista = (
    <nav aria-label="Conversas" className="grid content-start gap-1">
      <Link href="/assistente" className="mb-2 flex min-h-11 items-center justify-center rounded-lg bg-marca-700 px-4 font-semibold text-white hover:bg-marca-800">+ Nova conversa</Link>
      {(conversas ?? []).map((c) => (
        <Link key={c.id} href={`/assistente?c=${c.id}`} aria-current={c.id === selecionada?.id ? "page" : undefined}
          className={cn("truncate rounded-lg px-3 py-2 text-sm", c.id === selecionada?.id ? "bg-grafite-900 text-white" : "hover:bg-stone-100")}>
          {c.titulo}
        </Link>
      ))}
      {!conversas?.length && <p className="px-3 text-sm text-stone-600">Nenhuma conversa ainda.</p>}
    </nav>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <aside className="hidden lg:block">{lista}</aside>
      <details className="rounded-lg border border-stone-200 bg-white p-3 lg:hidden">
        <summary className="cursor-pointer font-semibold">Conversas ({conversas?.length ?? 0})</summary>
        <div className="mt-3">{lista}</div>
      </details>

      <section className="grid min-h-[70dvh] grid-rows-[auto_1fr] gap-3 rounded-xl border border-stone-200 bg-white p-3 sm:p-5">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
          <h1 className="titulo-display text-xl font-bold uppercase tracking-wide">{selecionada?.titulo ?? "Assistente de gestão"}</h1>
          {selecionada && (
            <details className="relative">
              <summary className="cursor-pointer rounded-lg border border-stone-300 px-3 py-1.5 text-sm">Opções</summary>
              <div className="absolute right-0 z-10 mt-2 grid w-72 gap-3 rounded-lg border border-stone-200 bg-white p-3 shadow-lg">
                <Formulario acao={renomearConversa} limparAoSalvar={false}>
                  <input type="hidden" name="id" value={selecionada.id} />
                  <input name="titulo" defaultValue={selecionada.titulo} maxLength={120} aria-label="Nome da conversa" className={inputCls} />
                  <Enviar variante="secundario">Renomear</Enviar>
                </Formulario>
                <BotaoAcao acao={apagarConversa} campos={{ id: selecionada.id }} variante="perigo" confirmar="Apagar esta conversa? Não dá para desfazer.">Apagar conversa</BotaoAcao>
              </div>
            </details>
          )}
        </header>
        <Chat key={selecionada?.id ?? "nova"} conversaId={selecionada?.id ?? null} iniciais={(msgs ?? []) as MensagemChat[]} />
      </section>
    </div>
  );
}
