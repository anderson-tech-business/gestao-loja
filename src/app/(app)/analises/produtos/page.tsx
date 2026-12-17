import Link from "next/link";
import { Cartao, Kpi, Kpis, inputCls, cn } from "@/components/ui";
import { contarClasseA, resumirProdutos, type ResumoProduto } from "@/lib/calculos";
import { comprasProdutoMes } from "@/lib/consultas";
import { brl, dec, deslocarMes, hojeISO, nomeMes, texto } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";
import { COR } from "../cores";
import { Barras, BarrasHorizontais, Linhas } from "../graficos";

export const metadata = { title: "Análise por produto — Gestão da Loja" };

const ORDENS = {
  gasto: { rotulo: "Mais gasto", fn: (a: ResumoProduto, b: ResumoProduto) => b.gasto - a.gasto },
  quantidade: { rotulo: "Mais quantidade", fn: (a: ResumoProduto, b: ResumoProduto) => b.quantidade - a.quantidade },
  compras: { rotulo: "Mais vezes comprado", fn: (a: ResumoProduto, b: ResumoProduto) => b.compras - a.compras },
  aumento: { rotulo: "Custo que mais subiu", fn: (a: ResumoProduto, b: ResumoProduto) => (b.aumentoCusto ?? -9) - (a.aumentoCusto ?? -9) },
  margem: { rotulo: "Menor margem", fn: (a: ResumoProduto, b: ResumoProduto) => (a.margemBruta ?? 9) - (b.margemBruta ?? 9) },
} as const;
type Ordem = keyof typeof ORDENS;

const CORES_COMPARA = [COR.s1, COR.s2, COR.s3, COR.s4];
const mesValido = (v: unknown, padrao: string) => (typeof v === "string" && /^\d{4}-\d{2}$/.test(v) ? v : padrao);
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const curto = (m: string) => `${m.slice(5)}/${m.slice(2, 4)}`;

export default async function AnaliseProdutos({ searchParams }: PageProps<"/analises/produtos">) {
  const sp = await searchParams;
  const mesAtual = hojeISO().slice(0, 7);
  let de = mesValido(sp.de, deslocarMes(mesAtual, -11));
  let ate = mesValido(sp.ate, mesAtual);
  if (de > ate) [de, ate] = [ate, de];
  const categoria = texto(sp.categoria);
  const fornecedor = texto(sp.fornecedor);
  const busca = texto(sp.q).toUpperCase();
  const ordem: Ordem = typeof sp.ordem === "string" && sp.ordem in ORDENS ? (sp.ordem as Ordem) : "gasto";
  const limite = [20, 50, 100, 500].includes(Number(sp.mostrar)) ? Number(sp.mostrar) : 20;

  const { sb } = await exigirUsuario();
  const [todas, { data: cats }] = await Promise.all([
    comprasProdutoMes(de, ate),
    sb.from("categorias").select("nome").order("nome"),
  ]);
  const fornecedores = [...new Set(todas.map((l) => l.fornecedor).filter(Boolean) as string[])].sort();
  const linhas = todas.filter((l) =>
    (!categoria || l.categoria === categoria) && (!fornecedor || l.fornecedor === fornecedor) && (!busca || l.nome.includes(busca)));

  const produtos = resumirProdutos(linhas).sort(ORDENS[ordem].fn);
  const gastoTotal = produtos.reduce((a, p) => a + p.gasto, 0);
  const vendaTotal = linhas.reduce((a, l) => a + l.venda_potencial, 0);
  // Variação de custo acima de +300% ou margem fora de −100%..95% quase sempre é erro de digitação
  // (unidade trocada, preço por rolo × por metro). Ficam fora dos gráficos e aparecem para conferência.
  const suspeito = (p: ResumoProduto) => (p.aumentoCusto ?? 0) > 3 || (p.aumentoCusto ?? 0) < -0.9 || (p.margemBruta !== null && (p.margemBruta < -1 || p.margemBruta > 0.95));
  const suspeitos = produtos.filter(suspeito);
  const emAlta = produtos.filter((p) => (p.aumentoCusto ?? 0) > 0.05).length;
  const comVariacao = produtos.filter((p) => p.aumentoCusto !== null).length;

  // Curva ABC: quantos produtos fazem 80% do gasto.
  const porGasto = [...produtos].sort((a, b) => b.gasto - a.gasto);
  const classeA = contarClasseA(porGasto.map((p) => p.gasto));

  // Meses do período (eixo X dos gráficos ao longo do tempo).
  const meses: string[] = [];
  for (let m = de; m <= ate; m = deslocarMes(m, 1)) meses.push(m);

  // Gasto por mês: top 5 categorias (ou top 5 produtos se uma categoria estiver filtrada) + "Outros".
  const porGrupo = new Map<string, number>();
  const chaveGrupo = (l: (typeof linhas)[number]) => (categoria ? l.nome : l.categoria);
  for (const l of linhas) porGrupo.set(chaveGrupo(l), (porGrupo.get(chaveGrupo(l)) ?? 0) + l.gasto);
  const top5 = [...porGrupo].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([g]) => g);
  const empilhado = meses.map((m) => {
    const linha: Record<string, string | number> = { rotulo: curto(m) };
    top5.forEach((g, i) => (linha[`g${i}`] = 0));
    linha.outros = 0;
    for (const l of linhas.filter((x) => x.mes === m)) {
      const i = top5.indexOf(chaveGrupo(l));
      if (i >= 0) linha[`g${i}`] = (linha[`g${i}`] as number) + l.gasto; else linha.outros = (linha.outros as number) + l.gasto;
    }
    return linha;
  });
  const coresGrupo = [COR.s1, COR.s2, COR.s3, COR.s4, "#ee7fac"];

  // Comparação de produtos: escolhidos na tabela (até 4) ou os 3 de maior gasto.
  const escolhidos = (typeof sp.comparar === "string" ? sp.comparar.split(",") : Array.isArray(sp.comparar) ? sp.comparar : [])
    .map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 4);
  const comparados = (escolhidos.length ? escolhidos : porGasto.slice(0, 3).map((p) => p.produto_id))
    .map((id) => produtos.find((p) => p.produto_id === id)).filter(Boolean) as ResumoProduto[];
  const serieCusto = meses.map((m) => {
    const linha: Record<string, string | number | null> = { rotulo: curto(m) };
    comparados.forEach((p, i) => {
      const l = linhas.find((x) => x.produto_id === p.produto_id && x.mes === m);
      linha[`p${i}`] = l ? l.custo_medio : null;
    });
    return linha;
  });

  const porFornecedor = new Map<string, number>();
  for (const l of linhas) if (l.fornecedor) porFornecedor.set(l.fornecedor, (porFornecedor.get(l.fornecedor) ?? 0) + l.gasto);

  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ de, ate, ordem, mostrar: String(limite), ...(categoria && { categoria }), ...(fornecedor && { fornecedor }), ...(busca && { q: busca }), ...extra });
    return `/analises/produtos?${p}`;
  };

  return (
    <>
      <form method="get" className="grid gap-3 rounded-lg border border-stone-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 lg:items-end">
        <label className="grid gap-1 text-sm"><span className="font-semibold">De</span><input type="month" name="de" defaultValue={de} className={inputCls} /></label>
        <label className="grid gap-1 text-sm"><span className="font-semibold">Até</span><input type="month" name="ate" defaultValue={ate} className={inputCls} /></label>
        <label className="grid gap-1 text-sm"><span className="font-semibold">Categoria</span>
          <select name="categoria" defaultValue={categoria} className={inputCls}>
            <option value="">Todas</option>{(cats ?? []).map((c) => <option key={c.nome} value={c.nome}>{c.nome}</option>)}
          </select></label>
        <label className="grid gap-1 text-sm"><span className="font-semibold">Fornecedor</span>
          <select name="fornecedor" defaultValue={fornecedor} className={inputCls}>
            <option value="">Todos</option>{fornecedores.map((f) => <option key={f} value={f}>{f}</option>)}
          </select></label>
        <label className="grid gap-1 text-sm"><span className="font-semibold">Produto contém</span><input name="q" defaultValue={busca} className={inputCls} /></label>
        <label className="grid gap-1 text-sm"><span className="font-semibold">Ordenar</span>
          <select name="ordem" defaultValue={ordem} className={inputCls}>
            {(Object.keys(ORDENS) as Ordem[]).map((o) => <option key={o} value={o}>{ORDENS[o].rotulo}</option>)}
          </select></label>
        <label className="grid gap-1 text-sm"><span className="font-semibold">Mostrar</span>
          <select name="mostrar" defaultValue={limite} className={inputCls}>{[20, 50, 100, 500].map((n) => <option key={n} value={n}>{n} produtos</option>)}</select></label>
        <div className="flex gap-2">
          <button className="min-h-10 flex-1 rounded-md bg-marca-700 px-4 text-sm font-semibold text-white hover:bg-marca-800">Filtrar</button>
          <Link href="/analises/produtos" className="inline-flex min-h-10 items-center rounded-md border border-stone-300 px-3 text-sm">Limpar</Link>
        </div>
      </form>

      <Kpis>
        <Kpi rotulo={`Gasto com compras · ${curto(de)} a ${curto(ate)}`} valor={brl(gastoTotal)} detalhe={`${produtos.length} produtos comprados`} />
        <Kpi rotulo="Margem bruta das compras" valor={pct(vendaTotal > 0 ? (vendaTotal - gastoTotal) / vendaTotal : null)} detalhe="(venda − custo) ÷ venda, antes do imposto" />
        <Kpi rotulo="Curva ABC" valor={`${classeA} produtos`} detalhe={`fazem 80% do gasto (${pct(produtos.length ? classeA / produtos.length : null)} do total)`} />
        <Kpi rotulo="Custo subindo (+5% ou mais)" valor={`${emAlta} de ${comVariacao}`} detalhe="produtos comprados em mais de um mês" tom={emAlta > comVariacao / 2 ? "alerta" : undefined} />
      </Kpis>

      <div className="grid gap-4 lg:gap-6 2xl:grid-cols-2">
        <Cartao titulo="Onde vai o dinheiro das compras (top 15)">
          {porGasto.length ? <BarrasHorizontais dados={porGasto.slice(0, 15).map((p) => ({ nome: p.nome, valor: p.gasto }))} /> : <p className="text-sm text-stone-500">Nenhuma compra com esses filtros.</p>}
        </Cartao>
        <Cartao titulo={categoria ? `Gasto por mês · produtos de ${categoria}` : "Gasto por mês · categorias"}>
          <Barras empilhado dados={empilhado} series={[
            ...top5.map((g, i) => ({ chave: `g${i}`, nome: g, cor: coresGrupo[i] })),
            { chave: "outros", nome: "Outros", cor: COR.neutro },
          ]} />
        </Cartao>
        <Cartao titulo="Custo que mais subiu no período">
          {(() => {
            const alta = produtos.filter((p) => p.aumentoCusto !== null && !suspeito(p)).sort((a, b) => (b.aumentoCusto ?? 0) - (a.aumentoCusto ?? 0)).slice(0, 12);
            return alta.length ? <BarrasHorizontais formato="pct" nomeSerie="Aumento do custo" cor={COR.s2} dados={alta.map((p) => ({ nome: p.nome, valor: p.aumentoCusto ?? 0 }))} />
              : <p className="text-sm text-stone-500">Precisa de produtos comprados em mais de um mês do período.</p>;
          })()}
        </Cartao>
        <Cartao titulo="Menor margem bruta (revise o preço de venda)">
          {(() => {
            const baixa = produtos.filter((p) => p.margemBruta !== null && !suspeito(p)).sort((a, b) => (a.margemBruta ?? 0) - (b.margemBruta ?? 0)).slice(0, 12);
            return baixa.length ? <BarrasHorizontais formato="pct" nomeSerie="Margem bruta" cor={COR.s3} dados={baixa.map((p) => ({ nome: p.nome, valor: p.margemBruta ?? 0 }))} />
              : <p className="text-sm text-stone-500">Sem dados de margem.</p>;
          })()}
        </Cartao>
        <Cartao titulo={`Comparar custo por mês: ${comparados.map((p) => p.nome).join(" × ") || "—"}`} className="2xl:col-span-2">
          {comparados.length ? (
            <Linhas altura={420} dados={serieCusto} series={comparados.map((p, i) => ({ chave: `p${i}`, nome: p.nome, cor: CORES_COMPARA[i] }))} />
          ) : <p className="text-sm text-stone-500">Sem produtos para comparar.</p>}
          <p className="mt-2 text-xs text-stone-500">Marque até 4 produtos na tabela abaixo e clique em “Comparar selecionados”. Sem seleção, mostra os 3 de maior gasto.</p>
        </Cartao>
        {suspeitos.length > 0 && (
          <Cartao titulo={`Conferir cadastro · ${suspeitos.length} produtos com valores fora do normal`}>
            <p className="mb-2 text-sm text-stone-600">Custo que mudou demais ou margem impossível: provavelmente unidade ou preço digitado errado. Eles ficam fora dos gráficos acima até serem corrigidos.</p>
            <ul className="max-h-96 divide-y divide-stone-100 overflow-y-auto text-sm">
              {suspeitos.slice(0, 60).map((p) => (
                <li key={p.produto_id} className="flex flex-wrap justify-between gap-2 py-2">
                  <Link href={`/produtos/${p.produto_id}`} className="font-medium text-marca-800 hover:underline">{p.nome}</Link>
                  <span className="tabular-nums text-stone-600">custo {brl(p.custoInicial)} → {brl(p.custoFinal)} · margem {pct(p.margemBruta)}</span>
                </li>
              ))}
            </ul>
          </Cartao>
        )}
        {porFornecedor.size > 0 && (
          <Cartao titulo="Gasto por fornecedor">
            <BarrasHorizontais cor={COR.s1} dados={[...porFornecedor].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([nome, valor]) => ({ nome, valor }))} />
          </Cartao>
        )}
      </div>

      <Cartao titulo={`Ranking · ${ORDENS[ordem].rotulo.toLowerCase()} (${Math.min(limite, produtos.length)} de ${produtos.length})`}>
        <form method="get" action="/analises/produtos">
          {Object.entries({ de, ate, ordem, mostrar: String(limite), categoria, fornecedor, q: busca }).filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="w-10 py-2"><span className="sr-only">Comparar</span></th><th>Produto</th><th>Categoria</th>
                  <th className="n">Gasto</th><th className="n">% do total</th><th className="n">Qtd.</th><th className="n">Compras</th>
                  <th className="n">Custo 1º → último mês</th><th className="n">Variação</th><th className="n">Margem bruta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {produtos.slice(0, limite).map((p) => (
                  <tr key={p.produto_id} className="hover:bg-stone-50">
                    <td className="py-2"><input type="checkbox" name="comparar" value={p.produto_id} defaultChecked={comparados.some((c) => c.produto_id === p.produto_id)} className="size-5" aria-label={`Comparar ${p.nome}`} /></td>
                    <td><Link href={`/produtos/${p.produto_id}`} className="font-medium text-marca-800 hover:underline">{p.nome}</Link></td>
                    <td className="text-stone-600"><Link href={qs({ categoria: p.categoria })} className="hover:underline">{p.categoria}</Link></td>
                    <td className="n font-semibold">{brl(p.gasto)}</td>
                    <td className="n">{pct(gastoTotal ? p.gasto / gastoTotal : null)}</td>
                    <td className="n">{dec(p.quantidade)}</td>
                    <td className="n">{p.compras}</td>
                    <td className="n">{brl(p.custoInicial)} → {brl(p.custoFinal)}</td>
                    <td className={cn("n", (p.aumentoCusto ?? 0) > 0.05 && "font-semibold text-red-700", (p.aumentoCusto ?? 0) < -0.05 && "text-green-700")}>
                      {p.aumentoCusto === null ? "—" : `${p.aumentoCusto > 0 ? "▲ +" : p.aumentoCusto < 0 ? "▼ " : ""}${pct(p.aumentoCusto)}`}
                    </td>
                    <td className="n">{pct(p.margemBruta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="mt-3 min-h-11 rounded-md bg-grafite-900 px-4 text-sm font-semibold text-white">Comparar selecionados (até 4)</button>
        </form>
        <p className="mt-2 text-xs text-stone-500">Período: {nomeMes(de)} a {nomeMes(ate)}. Custo do mês = média dos preços de compra daquele mês.</p>
      </Cartao>
    </>
  );
}
