import Link from "next/link";
import { Cartao, Titulo, cn, inputCls } from "@/components/ui";
import { mediaPorDiaSemana, variacao, type MesCalculado } from "@/lib/calculos";
import { analiseMensal, comprasPorCategoria, parcialDoMes, ultimoDiaCaixa, vendasDiarias } from "@/lib/consultas";
import { brl, deslocarMes, hojeISO, nomeMes } from "@/lib/formato";
import { COR } from "./cores";
import { Barras, BarrasHorizontais, Linhas } from "./graficos";

export const metadata = { title: "Análises — Gestão da Loja" };

const PERIODOS = { "6": "6 meses", "12": "12 meses", "24": "24 meses", tudo: "Tudo" } as const;
type Periodo = keyof typeof PERIODOS;

const ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const curto = (mes: string) => `${ABREV[Number(mes.slice(5)) - 1]}/${mes.slice(2, 4)}`;
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);

/** Indicadores comparados. "melhorSobe": se subir é bom (vendas) ou ruim (despesas). */
const INDICADORES: { chave: keyof MesCalculado; nome: string; melhorSobe: boolean; formato?: "pct" }[] = [
  { chave: "vendas", nome: "Receita (vendas)", melhorSobe: true },
  { chave: "despesas", nome: "Despesas", melhorSobe: false },
  { chave: "lucro", nome: "Lucro (receita − despesas)", melhorSobe: true },
  { chave: "margem", nome: "Margem de lucro", melhorSobe: true, formato: "pct" },
  { chave: "ticketDia", nome: "Média de vendas por dia", melhorSobe: true },
  { chave: "boletos", nome: "Boletos (fornecedores)", melhorSobe: false },
  { chave: "fixos", nome: "Gastos fixos", melhorSobe: false },
  { chave: "compras", nome: "Compras de mercadoria", melhorSobe: false },
  { chave: "fiado_vendido", nome: "Fiado vendido", melhorSobe: false },
  { chave: "fiado_recebido", nome: "Fiado recebido", melhorSobe: true },
];

export default async function AnalisesPage({ searchParams }: PageProps<"/analises">) {
  const sp = await searchParams;
  const periodo: Periodo = typeof sp.periodo === "string" && sp.periodo in PERIODOS ? (sp.periodo as Periodo) : "12";
  const mesAtual = hojeISO().slice(0, 7);
  const fechado = deslocarMes(mesAtual, -1);

  const todos = await analiseMensal();
  const porMes = new Map(todos.map((m) => [m.mes, m]));
  // Período: datas escolhidas (de/até) ou um dos atalhos.
  const mesOk = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}$/.test(v) ? v : null);
  let inicio = mesOk(sp.de) ?? (periodo === "tudo" ? (todos[0]?.mes ?? mesAtual) : deslocarMes(mesAtual, -(Number(periodo) - 1)));
  let fim = mesOk(sp.ate) ?? mesAtual;
  if (inicio > fim) [inicio, fim] = [fim, inicio];
  const personalizado = Boolean(mesOk(sp.de) || mesOk(sp.ate));
  const meses = todos.filter((m) => m.mes >= inicio && m.mes <= fim);
  const [categorias, diarias] = await Promise.all([comprasPorCategoria(inicio), vendasDiarias(inicio, fim)]);
  const semana = mediaPorDiaSemana(diarias).filter((d) => d.dias > 0);

  const rot = (m: MesCalculado) => (m.mes === mesAtual ? `${curto(m.mes)}*` : curto(m.mes));
  const dados = meses.map((m) => ({
    rotulo: rot(m), vendas: m.vendas, despesas: m.despesas, lucro: m.lucro, boletos: m.boletos, fixos: m.fixos,
    saida: m.saida_caixa, compras: m.compras, dinheiro: m.dinheiro, cartao: m.cartao, pix: m.pix,
    fiadoVendido: m.fiado_vendido, fiadoRecebido: m.fiado_recebido,
    // Relações (fração das vendas do mês)
    margem: m.margem, ticketDia: m.ticketDia,
    pctBoletos: m.vendas ? m.boletos / m.vendas : null, pctFixos: m.vendas ? m.fixos / m.vendas : null,
    pctCompras: m.vendas ? m.compras / m.vendas : null, pctFiado: m.vendas ? m.fiado_vendido / m.vendas : null,
    pctCartao: m.vendas ? m.cartao / m.vendas : null, pctPix: m.vendas ? m.pix / m.vendas : null, pctDinheiro: m.vendas ? m.dinheiro / m.vendas : null,
  }));
  const lucroAcumulado = meses.map((m, i) => ({ rotulo: rot(m), acumulado: meses.slice(0, i + 1).reduce((t, x) => t + x.lucro, 0) }));

  // Vendas: cada mês do período contra o mesmo mês do ano anterior.
  const anoContraAno = meses.map((m) => ({
    rotulo: rot(m), atual: m.vendas, anterior: porMes.get(deslocarMes(m.mes, -12))?.vendas ?? null,
  }));

  // Mês em andamento: só até o último dia com caixa lançado, contra os mesmos dias do mês e do ano anterior.
  // No começo do mês, sem nenhum caixa, o destaque mostra o último mês fechado.
  const dia = await ultimoDiaCaixa(mesAtual);
  const [ult, ant, anoPassado] = dia
    ? await Promise.all([parcialDoMes(mesAtual, dia), parcialDoMes(deslocarMes(mesAtual, -1), dia), parcialDoMes(deslocarMes(mesAtual, -12), dia)])
    : [porMes.get(fechado), porMes.get(deslocarMes(fechado, -1)), porMes.get(deslocarMes(fechado, -12))];
  const destaque = dia ? `${nomeMes(mesAtual).split(" ")[0]} até dia ${dia}` : nomeMes(fechado);
  const mesesAnteriores = dia ? "mesmos dias do mês anterior" : "mês anterior";
  // Tabela "melhorou/piorou": sempre meses completos.
  const mFechado = porMes.get(fechado);
  const mAntes = porMes.get(deslocarMes(fechado, -1));
  const mAno = porMes.get(deslocarMes(fechado, -12));
  // Despesas, lucro e margem só se comparam com meses que já tinham boletos/gastos fixos lançados.
  const temDespesas = (m?: MesCalculado) => (m && m.boletos + m.fixos > 0 ? m : undefined);
  const SO_COM_DESPESAS = new Set(["despesas", "lucro", "margem", "boletos", "fixos"]);

  const totPeriodo = meses.reduce((a, m) => ({ vendas: a.vendas + m.vendas, despesas: a.despesas + m.despesas, lucro: a.lucro + m.lucro, compras: a.compras + m.compras }),
    { vendas: 0, despesas: 0, lucro: 0, compras: 0 });

  return (
    <>
      <Titulo>Análises</Titulo>
      <nav aria-label="Período" className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold uppercase tracking-wide text-stone-600">Período:</span>
        {(Object.keys(PERIODOS) as Periodo[]).map((p) => (
          <Link key={p} href={`/analises?periodo=${p}`} aria-current={p === periodo && !personalizado ? "page" : undefined}
            className={cn("inline-flex min-h-10 items-center rounded-md border px-4 text-sm font-semibold",
              p === periodo && !personalizado ? "border-grafite-900 bg-grafite-900 text-white" : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50")}>
            {PERIODOS[p]}
          </Link>
        ))}
        <form method="get" className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1 text-sm">de <input type="month" name="de" defaultValue={inicio} className={cn(inputCls, "w-40")} /></label>
          <label className="flex items-center gap-1 text-sm">até <input type="month" name="ate" defaultValue={fim} className={cn(inputCls, "w-40")} /></label>
          <button className={cn("min-h-10 rounded-md px-4 text-sm font-semibold", personalizado ? "bg-grafite-900 text-white" : "bg-marca-700 text-white hover:bg-marca-800")}>Aplicar</button>
        </form>
        <span className="text-xs text-stone-600">* {nomeMes(mesAtual)} ainda em andamento</span>
      </nav>

      {/* Mês atual em destaque, com comparações */}
      <section aria-label={`Resultado de ${destaque}`} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Destaque rotulo={`Receita · ${destaque}`} base={mesesAnteriores} valor={ult?.vendas} anterior={ant?.vendas} anoPassado={anoPassado?.vendas} melhorSobe />
        <Destaque rotulo={`Despesas · ${destaque}`} base={mesesAnteriores} valor={ult?.despesas} anterior={temDespesas(ant)?.despesas} anoPassado={temDespesas(anoPassado)?.despesas} melhorSobe={false} />
        <Destaque rotulo={`Lucro · ${destaque}`} base={mesesAnteriores} valor={ult?.lucro} anterior={temDespesas(ant)?.lucro} anoPassado={temDespesas(anoPassado)?.lucro} melhorSobe />
        <Destaque rotulo={`Compras · ${destaque}`} base={mesesAnteriores} valor={ult?.compras} anterior={ant?.compras} anoPassado={anoPassado?.compras} melhorSobe={false} />
        {dia && <p className="text-xs text-stone-600 sm:col-span-2 xl:col-span-4">O mês ainda não terminou: a comparação usa só os dias 1 a {dia} de cada mês (boletos e gastos fixos pela data de vencimento).</p>}
      </section>

      <div className="grid gap-4 lg:gap-6 2xl:grid-cols-2">
        <Cartao titulo="Receita × despesas por mês">
          <Barras dados={dados} series={[
            { chave: "vendas", nome: "Receita", cor: COR.s1 },
            { chave: "despesas", nome: "Despesas", cor: COR.s2 },
          ]} />
        </Cartao>
        <Cartao titulo="Lucro por mês">
          <Barras dados={dados} series={[{ chave: "lucro", nome: "Lucro", cor: COR.s3 }]} />
          <p className="mt-2 text-xs text-stone-600">Lucro = vendas do caixa − (boletos + gastos fixos + saídas da gaveta). Abaixo da linha do zero = mês no prejuízo.</p>
        </Cartao>
        <Cartao titulo="Crescimento das vendas: este ano × ano anterior">
          <Linhas dados={anoContraAno} series={[
            { chave: "atual", nome: "Vendas no mês", cor: COR.s1 },
            { chave: "anterior", nome: "Mesmo mês do ano anterior", cor: COR.neutro, tracejado: true },
          ]} />
        </Cartao>
        <Cartao titulo="Para onde vai o dinheiro (despesas)">
          <Barras empilhado dados={dados} series={[
            { chave: "boletos", nome: "Boletos", cor: COR.s1 },
            { chave: "fixos", nome: "Gastos fixos", cor: COR.s2 },
            { chave: "saida", nome: "Saídas da gaveta", cor: COR.s3 },
          ]} />
        </Cartao>
        <Cartao titulo="Compras de mercadoria por mês">
          <Barras dados={dados} series={[{ chave: "compras", nome: "Compras", cor: COR.s2 }]} />
          <p className="mt-2 text-xs text-stone-600">Soma de preço de compra × quantidade lançados em Produtos (no período: {brl(totPeriodo.compras)}).</p>
        </Cartao>
        <Cartao titulo="Gasto com compras por categoria (período)">
          {categorias.length ? (
            <BarrasHorizontais dados={categorias.slice(0, 12).map((c) => ({ nome: c.categoria, valor: c.total }))} />
          ) : <p className="text-sm text-stone-600">Nenhuma compra no período.</p>}
        </Cartao>
        <Cartao titulo="Como os clientes pagam">
          <Barras empilhado dados={dados} series={[
            { chave: "dinheiro", nome: "Dinheiro", cor: COR.s1 },
            { chave: "cartao", nome: "Cartão", cor: COR.s2 },
            { chave: "pix", nome: "Pix", cor: COR.s3 },
          ]} />
        </Cartao>
        <Cartao titulo="Fiado: vendido × recebido">
          <Barras dados={dados} series={[
            { chave: "fiadoVendido", nome: "Fiado vendido", cor: COR.s2 },
            { chave: "fiadoRecebido", nome: "Fiado recebido", cor: COR.s1 },
          ]} />
        </Cartao>
      </div>

      <h2 className="mt-2 text-xl font-bold uppercase tracking-wide text-stone-800">Relações: quanto cada coisa pesa nas vendas</h2>
      <div className="grid gap-4 lg:gap-6 2xl:grid-cols-2">
        <Cartao titulo="Margem de lucro por mês">
          <Linhas formato="pct" dados={dados} series={[{ chave: "margem", nome: "Margem (lucro ÷ vendas)", cor: COR.s3 }]} />
        </Cartao>
        <Cartao titulo="Quanto das vendas vai para cada gasto">
          <Linhas formato="pct" dados={dados} series={[
            { chave: "pctBoletos", nome: "Boletos ÷ vendas", cor: COR.s1 },
            { chave: "pctFixos", nome: "Gastos fixos ÷ vendas", cor: COR.s2 },
            { chave: "pctCompras", nome: "Compras de mercadoria ÷ vendas", cor: COR.s3 },
          ]} />
          <p className="mt-2 text-xs text-stone-600">Se uma linha sobe e as vendas não acompanham, aquele gasto está pesando mais.</p>
        </Cartao>
        <Cartao titulo="Média de vendas por dia da semana">
          <Barras formato="brl" rotuloX="nome" dados={semana.map((d) => ({ nome: d.nome, media: d.media }))}
            series={[{ chave: "media", nome: "Média por dia", cor: COR.s1 }]} />
          <p className="mt-2 text-xs text-stone-600">Com base em {diarias.length} dias de caixa lançados no período. Ajuda a decidir horário, equipe e promoções.</p>
        </Cartao>
        <Cartao titulo="Média de vendas por dia trabalhado">
          <Linhas dados={dados} series={[{ chave: "ticketDia", nome: "Vendas ÷ dias com caixa", cor: COR.s1 }]} />
        </Cartao>
        <Cartao titulo="Participação de cada forma de pagamento">
          <Linhas formato="pct" dados={dados} series={[
            { chave: "pctDinheiro", nome: "Dinheiro", cor: COR.s1 },
            { chave: "pctCartao", nome: "Cartão", cor: COR.s2 },
            { chave: "pctPix", nome: "Pix", cor: COR.s3 },
          ]} />
        </Cartao>
        <Cartao titulo="Fiado: parte das vendas feita a prazo">
          <Linhas formato="pct" dados={dados} series={[{ chave: "pctFiado", nome: "Fiado vendido ÷ vendas", cor: COR.s2 }]} />
        </Cartao>
        <Cartao titulo="Lucro acumulado no período" className="2xl:col-span-2">
          <Linhas dados={lucroAcumulado} series={[{ chave: "acumulado", nome: "Lucro acumulado", cor: COR.s3 }]} />
          <p className="mt-2 text-xs text-stone-600">Subindo = a loja está juntando dinheiro; descendo = os gastos estão maiores que as vendas.</p>
        </Cartao>
      </div>

      <Cartao titulo={`O que melhorou e o que piorou · ${nomeMes(fechado)}`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-stone-600">
              <tr>
                <th className="py-2">Indicador</th><th className="n">{curto(fechado)}</th>
                <th className="n">vs. {curto(deslocarMes(fechado, -1))}</th><th className="n">vs. {curto(deslocarMes(fechado, -12))}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {INDICADORES.map((ind) => {
                const v = (m?: MesCalculado) => (m ? (m[ind.chave] as number | null) : null);
                const fmt = (x: number | null) => (x === null ? "—" : ind.formato === "pct" ? pct(x) : brl(x));
                return (
                  <tr key={ind.chave}>
                    <td className="py-2.5 font-medium">{ind.nome}</td>
                    <td className="n font-semibold">{fmt(v(mFechado))}</td>
                    <td className="n"><Mudanca atual={v(mFechado)} base={v(SO_COM_DESPESAS.has(ind.chave) ? temDespesas(mAntes) : mAntes)} melhorSobe={ind.melhorSobe} pontos={ind.formato === "pct"} /></td>
                    <td className="n"><Mudanca atual={v(mFechado)} base={v(SO_COM_DESPESAS.has(ind.chave) ? temDespesas(mAno) : mAno)} melhorSobe={ind.melhorSobe} pontos={ind.formato === "pct"} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Cartao>

      <Cartao titulo="Tabela mês a mês">
        <details>
          <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm font-semibold text-marca-800">Ver os números de cada mês</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-stone-600">
                <tr><th className="py-2">Mês</th><th className="n">Receita</th><th className="n">Boletos</th><th className="n">Fixos</th><th className="n">Saídas</th><th className="n">Despesas</th><th className="n">Lucro</th><th className="n">Margem</th><th className="n">Compras</th></tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {[...meses].reverse().map((m) => (
                  <tr key={m.mes}>
                    <td className="py-2">{nomeMes(m.mes)}{m.mes === mesAtual && " *"}</td>
                    <td className="n">{brl(m.vendas)}</td><td className="n">{brl(m.boletos)}</td><td className="n">{brl(m.fixos)}</td>
                    <td className="n">{brl(m.saida_caixa)}</td><td className="n">{brl(m.despesas)}</td>
                    <td className={cn("n font-semibold", m.lucro < 0 && "text-red-700")}>{brl(m.lucro)}</td>
                    <td className="n">{pct(m.margem)}</td><td className="n">{brl(m.compras)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-stone-300 font-semibold">
                <tr><td className="py-2">Total do período</td><td className="n">{brl(totPeriodo.vendas)}</td><td colSpan={3} /><td className="n">{brl(totPeriodo.despesas)}</td><td className="n">{brl(totPeriodo.lucro)}</td><td className="n">{pct(totPeriodo.vendas ? totPeriodo.lucro / totPeriodo.vendas : null)}</td><td className="n">{brl(totPeriodo.compras)}</td></tr>
              </tfoot>
            </table>
          </div>
        </details>
        <p className="mt-2 text-xs text-stone-600">Boletos e gastos fixos começam em janeiro de 2026 (antes disso só há vendas e saídas do caixa), então o lucro de 2025 aparece maior do que foi.</p>
      </Cartao>
    </>
  );
}

function Destaque({ rotulo, valor, anterior, anoPassado, melhorSobe, base, nota }:
  { rotulo: string; valor?: number; anterior?: number; anoPassado?: number; melhorSobe: boolean; base: string; nota?: string }) {
  return (
    <div className="rounded-lg border border-stone-200 border-t-4 border-t-marca-600 bg-white p-4 shadow-sm lg:p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-600">{rotulo}</p>
      <p className="mt-1 font-display text-3xl font-bold tabular-nums lg:text-4xl">{valor === undefined ? "—" : brl(valor)}</p>
      <div className="mt-2 grid gap-1 text-sm">
        {anterior !== undefined && <p>vs. {base}: <Mudanca atual={valor ?? null} base={anterior} melhorSobe={melhorSobe} /></p>}
        {anoPassado !== undefined && <p>vs. ano passado: <Mudanca atual={valor ?? null} base={anoPassado} melhorSobe={melhorSobe} /></p>}
        {nota && <p className="text-xs text-stone-600">{nota}</p>}
      </div>
    </div>
  );
}

/** Variação com seta + palavra (não depende só da cor). */
function Mudanca({ atual, base, melhorSobe, pontos }: { atual: number | null; base: number | null; melhorSobe: boolean; pontos?: boolean }) {
  if (atual === null || base === null) return <span className="text-stone-400">—</span>;
  const delta = pontos ? atual - base : variacao(atual, base);
  if (delta === null) return <span className="text-stone-400">—</span>;
  if (Math.abs(delta) < 0.005) return <span className="text-stone-600">= estável</span>;
  const subiu = delta > 0;
  const bom = subiu === melhorSobe;
  const texto = pontos
    ? `${subiu ? "+" : "−"}${Math.abs(delta * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} p.p.`
    : `${subiu ? "+" : "−"}${Math.abs(delta * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  return (
    <span className={cn("font-semibold whitespace-nowrap", bom ? "text-green-700" : "text-red-700")}>
      {subiu ? "▲" : "▼"} {texto} <span className="font-normal">({bom ? "melhorou" : "piorou"})</span>
    </span>
  );
}
