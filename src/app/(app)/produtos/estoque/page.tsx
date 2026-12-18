import Link from "next/link";
import { Cartao, Kpi, Kpis, Titulo, Vazio, Voltar, cn, inputCls } from "@/components/ui";
import { reposicao, valorEstoque } from "@/lib/calculos";
import { estoqueDosProdutos, type LinhaEstoque } from "@/lib/consultas";
import { brl, linkWhatsApp, plural, qtd, texto } from "@/lib/formato";
import { normalizar } from "@/lib/normalizar";
import { FormContagem } from "./form-contagem";

export const metadata = { title: "Estoque — Gestão da Loja" };
const POR_PAGINA = 50;
const FILTROS = [["", "Todos"], ["sem", "Sem contagem"], ["repor", "Para repor"]] as const;

export default async function EstoquePage({ searchParams }: PageProps<"/produtos/estoque">) {
  const sp = await searchParams;
  const q = texto(sp.q), filtro = texto(sp.filtro);
  const todos = await estoqueDosProdutos();
  const valor = valorEstoque(todos);
  const falta = (p: LinhaEstoque) => reposicao(p.contado, p.minimo);
  const repor = todos.filter((p) => falta(p) !== null);
  const palavras = normalizar(q).split(" ").filter(Boolean);
  const lista = todos.filter((p) => (filtro !== "sem" || p.contado === null) && (filtro !== "repor" || falta(p) !== null)
    && palavras.every((w) => normalizar(`${p.nome} ${p.categoria}`).includes(w)));
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const pagina = Math.min(paginas, Math.max(1, Math.floor(Number(texto(sp.p))) || 1));
  const visiveis = lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const url = (e: Record<string, string>) => `/produtos/estoque?${new URLSearchParams(Object.fromEntries(Object.entries({ q, filtro, ...e }).filter(([, v]) => v)))}`;

  const fornecedores = new Map<string, LinhaEstoque[]>();
  for (const p of repor) fornecedores.set(p.fornecedor?.trim() || "Sem fornecedor", [...(fornecedores.get(p.fornecedor?.trim() || "Sem fornecedor") ?? []), p]);

  return (
    <>
      <Titulo acao={<Voltar href="/produtos" />}>Estoque</Titulo>
      <Kpis>
        <Kpi rotulo="Valor a custo" valor={brl(valor.total)} detalhe={valor.estimados ? "parte estimada pela última compra" : "pela contagem"} />
        <Kpi rotulo="Produtos contados" valor={`${qtd(valor.contados)} de ${qtd(todos.length)}`} />
        <Kpi rotulo="Para repor" valor={repor.length} detalhe="no mínimo ou abaixo" tom={repor.length ? "alerta" : undefined} />
      </Kpis>

      {repor.length > 0 && (
        <Cartao titulo="Lista de reposição">
          <div className="grid gap-4 lg:grid-cols-2">
            {[...fornecedores].sort(([a], [b]) => a.localeCompare(b)).map(([nome, ps]) => (
              <section key={nome}>
                <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-1">
                  <h3 className="font-semibold">{nome}</h3>
                  <a href={linkWhatsApp(null, `Olá! Gostaria de um orçamento:\n${ps.map((p) => `- ${qtd(falta(p)!)} ${p.unidade} ${p.nome}`).join("\n")}`)} target="_blank" rel="noopener noreferrer"
                    className="inline-flex min-h-10 items-center text-sm text-marca-800 hover:underline">pedir pelo WhatsApp</a>
                </div>
                <ul className="divide-y divide-stone-100 text-sm">
                  {ps.map((p) => <li key={p.id} className="flex justify-between gap-3 py-1.5"><Link href={`/produtos/${p.id}`} className="hover:underline">{p.nome}</Link><span className="shrink-0 text-stone-600">tem {qtd(p.contado!)} · comprar <b className="text-stone-900">{qtd(falta(p)!)} {p.unidade}</b></span></li>)}
                </ul>
              </section>
            ))}
          </div>
          <p className="mt-3 text-xs text-stone-600">A sugestão completa até o dobro do estoque mínimo.</p>
        </Cartao>
      )}

      <form action="/produtos/estoque" className="flex gap-2">
        {filtro && <input type="hidden" name="filtro" value={filtro} />}
        <input name="q" defaultValue={q} placeholder="Buscar por produto ou categoria" aria-label="Buscar" className={inputCls} />
        <button className="rounded-lg bg-stone-800 px-4 text-sm font-medium text-white">Buscar</button>
      </form>
      <nav aria-label="Filtro" className="flex flex-wrap gap-2">
        {FILTROS.map(([f, r]) => <Link key={f} href={url({ filtro: f })} aria-current={f === filtro ? "page" : undefined}
          className={cn("flex min-h-10 items-center rounded-lg border px-4 text-sm font-medium", f === filtro ? "border-grafite-900 bg-grafite-900 text-white" : "border-stone-300 bg-white")}>{r}</Link>)}
      </nav>
      <Cartao titulo={`Contagem · ${plural(lista.length, "produto")}`}>
        <p className="mb-3 text-sm text-stone-700">Escreva o que há na prateleira e salve. Depois disso, compras somam e vendas baixam sozinhas. Quem fica vazio segue “sem contagem”.</p>
        {visiveis.length === 0 ? <Vazio>Nenhum produto aqui.</Vazio> : (
          <FormContagem key={visiveis.map((p) => `${p.id}:${p.contado}:${p.minimo}`).join()} produtos={visiveis.map((p) => ({ id: p.id, nome: p.nome, categoria: p.categoria, unidade: p.unidade, contado: p.contado === null ? "" : qtd(p.contado), minimo: p.minimo === null ? "" : qtd(p.minimo) }))} />
        )}
        {paginas > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm">
            {pagina > 1 ? <Link href={url({ p: String(pagina - 1) })} className="flex min-h-11 items-center px-2 text-marca-800">‹ anterior</Link> : <span />}
            <span>Página {pagina} de {paginas}</span>
            {pagina < paginas ? <Link href={url({ p: String(pagina + 1) })} className="flex min-h-11 items-center px-2 text-marca-800">próxima ›</Link> : <span />}
          </div>
        )}
      </Cartao>
    </>
  );
}
