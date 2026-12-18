import { Enviar, Formulario } from "@/components/formulario";
import { Abrir, Campo, Cartao, cn, inputCls } from "@/components/ui";
import { calcularIndicadores, valorEstoque, variacao, type MesCalculado, type ParametrosNegocio } from "@/lib/calculos";
import { analiseMensal, contasEmAberto, estoqueDosProdutos, fiadoAReceber } from "@/lib/consultas";
import { brl, dec, deslocarMes, hojeISO, nomeMes, num } from "@/lib/formato";
import { meuPerfil } from "@/lib/permissoes";
import { exigirUsuario } from "@/lib/supabase/server";
import { COR } from "../cores";
import { Linhas } from "../graficos";
import { salvarParametros } from "./actions";
import { CHAVES_PARAMETROS, ROTULOS, type ChaveParametro } from "./parametros";

export const metadata = { title: "Indicadores do negócio — Gestão da Loja" };

const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const vezes = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}×`);
const num0 = (n: number) => n.toLocaleString("pt-BR");
const soma = (ms: MesCalculado[], k: "vendas" | "lucro") => ms.reduce((a, m) => a + m[k], 0);

export default async function IndicadoresPage() {
  const perfil = await meuPerfil();
  const { sb } = await exigirUsuario();
  const [todos, fiado, { data: cfg }, produtos, contas] = await Promise.all([
    analiseMensal(),
    fiadoAReceber(),
    sb.from("configuracoes").select("chave, valor").like("chave", "neg_%"),
    estoqueDosProdutos(),
    contasEmAberto(),
  ]);

  const salvo = Object.fromEntries((cfg ?? []).map((c) => [c.chave.slice(4), Number(c.valor)])) as Partial<Record<ChaveParametro, number>>;
  // Estoque: valor informado; senão a contagem de cada produto × último custo e, onde não há contagem, a última compra.
  const estoque = valorEstoque(produtos);
  const origemEstoque = salvo.estoque ? "informado" : `${num0(estoque.contados)} produtos contados e ${num0(estoque.estimados)} estimados pela última compra`;
  const aberto = contas.reduce((a, c) => a + c.valor, 0);
  // Sem saber o dinheiro e os bens da loja, o patrimônio é só uma parte: não dá para dizer se o retorno é bom.
  const balancoIncompleto = !salvo.caixaBanco || !salvo.outrosAtivos;

  const p: ParametrosNegocio = {
    estoque: salvo.estoque || estoque.total,
    caixaBanco: salvo.caixaBanco ?? 0,
    fiadoReceber: fiado.total,
    outrosAtivos: salvo.outrosAtivos ?? 0,
    dividas: (salvo.dividas ?? 0) + aberto,
    capitalInvestido: salvo.capitalInvestido ?? 0,
    multiploLucro: salvo.multiploLucro || 3,
    valorMercado: salvo.valorMercado ?? 0,
  };

  // Últimos 12 meses fechados e os 12 anteriores.
  const fechado = deslocarMes(hojeISO().slice(0, 7), -1);
  const janela = (fim: string) => todos.filter((m) => m.mes > deslocarMes(fim, -12) && m.mes <= fim);
  const atual = janela(fechado);
  const anterior = janela(deslocarMes(fechado, -12));
  const ind = calcularIndicadores(soma(atual, "lucro"), soma(atual, "vendas"), p);
  // Só compara com 12 meses completos que já tinham boletos/gastos fixos lançados (antes de 2026 não há despesas).
  const comparavel = anterior.length === 12 && anterior.every((m) => m.boletos + m.fixos > 0);
  const indAnt = comparavel ? calcularIndicadores(soma(anterior, "lucro"), soma(anterior, "vendas"), p) : null;

  // Evolução: lucro e receita acumulados em 12 meses (janela móvel) e margem líquida de cada mês.
  const evolucao = todos.filter((m) => m.mes <= fechado).slice(-24).map((m) => {
    const j = janela(m.mes);
    return { rotulo: `${m.mes.slice(5)}/${m.mes.slice(2, 4)}`, receita12: soma(j, "vendas"), lucro12: soma(j, "lucro"), margem: m.boletos + m.fixos > 0 ? m.margem : null };
  });

  const cartoes: { nome: string; valor: string; explica: string; antes?: number | null; agora?: number | null; bom?: (v: number) => boolean; semBalanco?: boolean }[] = [
    { nome: "ROE · retorno sobre o patrimônio", valor: pct(ind.roe), agora: ind.roe, antes: indAnt?.roe, bom: (v) => v >= 0.15,
      explica: "Lucro de 12 meses ÷ patrimônio líquido (bens − dívidas). Quanto o dinheiro do dono rendeu." },
    { nome: "ROIC · retorno sobre o capital investido", valor: pct(ind.roic), agora: ind.roic, antes: indAnt?.roic, bom: (v) => v >= 0.12,
      explica: "Lucro ÷ capital investido (do dono + emprestado). Acima de ~12% ao ano supera aplicações comuns." },
    { nome: "ROA · retorno sobre os ativos", valor: pct(ind.roa), agora: ind.roa, antes: indAnt?.roa, bom: (v) => v >= 0.08,
      explica: "Lucro ÷ tudo o que a loja tem (estoque, caixa, fiado, bens). Mede a eficiência dos recursos." },
    { nome: "Margem líquida", valor: pct(ind.margemLiquida), agora: ind.margemLiquida, antes: indAnt?.margemLiquida, bom: (v) => v >= 0.05,
      explica: "Lucro ÷ vendas. De cada R$ 100 vendidos, quanto sobra." },
    { nome: "Giro do ativo", valor: vezes(ind.giroAtivo), agora: ind.giroAtivo, antes: indAnt?.giroAtivo, bom: (v) => v >= 2,
      explica: "Vendas ÷ ativos. Quantas vezes por ano os recursos da loja \"giram\" em vendas." },
    { nome: "P/L · preço sobre lucro", valor: vezes(ind.pl), explica: "Valor da loja ÷ lucro anual. Em quantos anos de lucro o comprador recupera o preço." },
    { nome: "Valuation pelo lucro", valor: ind.valuationLucro === null ? "—" : brl(ind.valuationLucro),
      explica: `Lucro de 12 meses × ${dec(p.multiploLucro)} (múltiplo). Sem lucro, não há valuation por esse método.` },
    { nome: "Payback do capital", valor: ind.paybackAnos === null ? "—" : `${dec(ind.paybackAnos)} anos`,
      explica: "Capital investido ÷ lucro anual. Em quanto tempo o investimento volta." },
  ];

  return (
    <>
      <section aria-label="Base do cálculo" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Base rotulo={`Vendas · 12 meses até ${nomeMes(fechado).toLowerCase()}`} valor={brl(soma(atual, "vendas"))}
          comparar={anterior.length === 12 ? variacao(soma(atual, "vendas"), soma(anterior, "vendas")) : null} />
        <Base rotulo="Lucro · 12 meses" valor={brl(soma(atual, "lucro"))}
          comparar={indAnt ? variacao(soma(atual, "lucro"), soma(anterior, "lucro")) : null} />
        <Base rotulo="Ativo total" valor={brl(ind.ativoTotal)} nota={`estoque ${brl(p.estoque)} (${origemEstoque}) + caixa ${brl(p.caixaBanco)} + fiado ${brl(p.fiadoReceber)} + bens ${brl(p.outrosAtivos)}`} />
        <Base rotulo="Patrimônio líquido" valor={brl(ind.patrimonioLiquido)} nota={`ativo − dívidas (${brl(p.dividas)}: ${brl(aberto)} em boletos e gastos fixos em aberto + ${brl(salvo.dividas ?? 0)} informados)`} />
      </section>

      {balancoIncompleto && (
        <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Faltam {[!salvo.caixaBanco && "o dinheiro em caixa e no banco", !salvo.outrosAtivos && "os outros bens da loja"].filter(Boolean).join(" e ")} no balanço.
          Sem isso, ROE, ROIC, ROA e giro saem maiores do que são.{perfil.admin ? " Preencha em “Editar parâmetros”, no fim da página." : ""}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cartoes.map((c) => {
          const delta = c.agora != null && c.antes != null ? c.agora - c.antes : null;
          return (
            <div key={c.nome} className="rounded-lg border border-stone-200 border-t-4 border-t-grafite-800 bg-white p-4 shadow-sm lg:p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-600">{c.nome}</p>
              <p className="mt-1 font-display text-4xl font-bold tabular-nums">{c.valor}</p>
              {c.bom && c.agora != null && (balancoIncompleto && !c.semBalanco ? (
                <p className="mt-1 text-sm font-semibold text-stone-600">estimativa: falta preencher o balanço</p>
              ) : (
                <p className={cn("mt-1 text-sm font-semibold", c.bom(c.agora) ? "text-green-700" : "text-amber-800")}>
                  {c.bom(c.agora) ? "✓ saudável" : "! abaixo do recomendado"}
                </p>
              ))}
              {delta !== null && Math.abs(delta) > 0.0005 && (
                <p className={cn("text-sm", delta > 0 ? "text-green-700" : "text-red-700")}>
                  {delta > 0 ? "▲" : "▼"} {c.nome.startsWith("Giro") ? `${dec(Math.abs(delta))}×` : `${dec(Math.abs(delta) * 100)} p.p.`} vs. 12 meses anteriores ({delta > 0 ? "melhorou" : "piorou"})
                </p>
              )}
              <p className="mt-2 text-xs text-stone-600">{c.explica}</p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 lg:gap-6 2xl:grid-cols-2">
        <Cartao titulo="Vendas e lucro acumulados em 12 meses (janela móvel)">
          <Linhas dados={evolucao} series={[
            { chave: "receita12", nome: "Vendas em 12 meses", cor: COR.s1 },
            { chave: "lucro12", nome: "Lucro em 12 meses", cor: COR.s3 },
          ]} />
          <p className="mt-2 text-xs text-stone-600">Cada ponto soma os 12 meses anteriores: tira o efeito de meses fortes ou fracos e mostra a tendência real.</p>
        </Cartao>
        <Cartao titulo="Margem líquida de cada mês">
          <Linhas formato="pct" dados={evolucao} series={[{ chave: "margem", nome: "Margem líquida", cor: COR.s2 }]} />
          <p className="mt-2 text-xs text-stone-600">Lucro do mês ÷ vendas do mês. Abaixo de zero = mês no prejuízo.</p>
        </Cartao>
      </div>

      <Cartao titulo="Balanço da loja (parâmetros dos indicadores)">
        <p className="mb-3 text-sm text-stone-600">
          ROE, ROA, ROIC e valuation dependem de números que não estão nas planilhas (dinheiro no banco, dívidas, bens).
          {perfil.admin ? " Preencha abaixo; o fiado a receber entra automaticamente." : " Só a administradora pode alterar."}
        </p>
        {perfil.admin ? (
          <Abrir rotulo="Editar parâmetros" aberto={!cfg?.length}>
            <Formulario acao={salvarParametros} limparAoSalvar={false}>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {CHAVES_PARAMETROS.map((c) => (
                  <Campo key={c} rotulo={ROTULOS[c].rotulo}>
                    <input name={c} inputMode="decimal" defaultValue={salvo[c] ? num(salvo[c]!) : c === "multiploLucro" ? "3" : ""} className={inputCls} />
                    <span className="mt-1 block text-xs text-stone-600">{ROTULOS[c].ajuda}</span>
                  </Campo>
                ))}
              </div>
              <Enviar>Salvar parâmetros</Enviar>
            </Formulario>
          </Abrir>
        ) : null}
        <p className="mt-3 text-xs text-stone-600">
          Lucro = vendas do caixa − (boletos + gastos fixos + saídas da gaveta). Boletos e gastos fixos só existem a partir de janeiro de 2026;
          meses anteriores aparecem com lucro maior do que o real. Os indicadores são estimativas para comparar a loja com ela mesma ao longo do tempo.
        </p>
      </Cartao>
    </>
  );
}

function Base({ rotulo, valor, nota, comparar }: { rotulo: string; valor: string; nota?: string; comparar?: number | null }) {
  return (
    <div className="rounded-lg border border-stone-200 border-t-4 border-t-marca-600 bg-white p-4 shadow-sm lg:p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-600">{rotulo}</p>
      <p className="mt-1 font-display text-3xl font-bold tabular-nums lg:text-4xl">{valor}</p>
      {comparar != null && (
        <p className={cn("text-sm font-semibold", comparar >= 0 ? "text-green-700" : "text-red-700")}>
          {comparar >= 0 ? "▲ +" : "▼ "}{pct(comparar)} vs. 12 meses anteriores
        </p>
      )}
      {nota && <p className="mt-1 text-xs text-stone-600">{nota}</p>}
    </div>
  );
}
