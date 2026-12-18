import { Campo, Cartao, Kpi, Kpis, Titulo, inputCls } from "@/components/ui";
import { diaSemana, preverCaixa } from "@/lib/calculos";
import { contasEmAberto } from "@/lib/consultas";
import { brl, dataBR, diaMes, hojeISO, lerValor, limitesMes, num, somarDias, texto } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";
import { COR } from "../cores";
import { Linhas } from "../graficos";

export const metadata = { title: "Previsão de caixa — Gestão da Loja" };
const DIAS = 30;
const SEMANAS = 8;

export default async function PrevisaoPage({ searchParams }: PageProps<"/analises/previsao">) {
  const simulado = lerValor(texto((await searchParams).saldo));
  const hoje = hojeISO();
  const fim = somarDias(hoje, DIAS - 1);
  const { sb } = await exigirUsuario();
  const meses = [...new Set([hoje.slice(0, 7), fim.slice(0, 7)])];
  const [abertas, { data: cfg }, { data: caixa }, { data: fixos }, { data: lancados }] = await Promise.all([
    contasEmAberto(),
    sb.from("configuracoes").select("valor").eq("chave", "neg_caixaBanco").maybeSingle(),
    sb.from("caixa_dias").select("data, total_dia, pg_fiado, saida").gte("data", somarDias(hoje, -7 * SEMANAS)).lt("data", hoje),
    sb.from("gastos_fixos").select("id, descricao, valor, dia_vencimento").eq("ativo", true),
    sb.from("gastos_fixos_mes").select("gasto_fixo_id, mes").in("mes", meses.map((m) => `${m}-01`)),
  ]);

  // Média por dia da semana, dividida por todas as semanas do período com caixa: dia fechado entra como zero.
  const primeiro = (caixa ?? []).reduce((a, d) => (String(d.data) < a ? String(d.data) : a), hoje);
  const vezes = Array(7).fill(0) as number[];
  for (let d = primeiro; d < hoje; d = somarDias(d, 1)) vezes[diaSemana(d)] += 1;
  const medias = Array(7).fill(0) as number[];
  for (const d of caixa ?? []) medias[diaSemana(String(d.data))] += Number(d.total_dia) + Number(d.pg_fiado) - Number(d.saida);
  medias.forEach((v, i) => { medias[i] = vezes[i] ? v / vezes[i] : 0; });

  // Gasto fixo ainda não lançado no mês entra pelo cadastro, se o vencimento for daqui para a frente.
  const ja = new Set((lancados ?? []).map((l) => `${l.gasto_fixo_id}/${String(l.mes).slice(0, 7)}`));
  const previstos = meses.flatMap((m) => (fixos ?? []).filter((f) => !ja.has(`${f.id}/${m}`)).map((f) => ({
    descricao: String(f.descricao), valor: Number(f.valor), fixo: true,
    data: `${m}-${String(Math.min(f.dia_vencimento, Number(limitesMes(m).fim.slice(8)))).padStart(2, "0")}`,
  })).filter((f) => f.data >= hoje));
  const contas = [...abertas, ...previstos].filter((c) => c.data <= fim).sort((a, b) => a.data.localeCompare(b.data));
  const saldoInicial = simulado ?? Number(cfg?.valor ?? 0);
  const p = preverCaixa({ inicio: hoje, dias: DIAS, saldoInicial, medias, contas });
  const vencidas = contas.filter((c) => c.data < hoje);

  return (
    <>
      <Titulo>Previsão de caixa</Titulo>
      <form className="flex flex-wrap items-end gap-2" action="/analises/previsao">
        <Campo rotulo="Dinheiro disponível hoje, em caixa e no banco (R$)"><input name="saldo" inputMode="decimal" defaultValue={saldoInicial ? num(saldoInicial) : ""} placeholder="0,00" className={inputCls} /></Campo>
        <button className="min-h-10 rounded-lg bg-stone-800 px-4 text-sm font-medium text-white">Calcular</button>
      </form>
      {p.primeiroNegativo ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <b>O dinheiro pode faltar em {dataBR(p.primeiroNegativo.data)}.</b> No pior dia ({dataBR(p.menor.data)}), a falta prevista é de {brl(-p.menor.saldo)}.
          {!saldoInicial && " Você não informou o dinheiro disponível hoje; preencha acima para uma previsão correta."}
        </p>
      ) : <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-emerald-900">Pela previsão, o dinheiro cobre as contas dos próximos {DIAS} dias. Dia mais apertado: {dataBR(p.menor.data)}, com {brl(p.menor.saldo)}.</p>}
      <Kpis>
        <Kpi rotulo="Disponível hoje" valor={brl(saldoInicial)} detalhe={simulado !== null ? "valor digitado" : "dos parâmetros do negócio"} />
        <Kpi rotulo="Deve entrar" valor={brl(p.entra)} detalhe={`média das últimas ${SEMANAS} semanas`} tom="pos" />
        <Kpi rotulo="Contas a pagar" valor={brl(p.sai)} detalhe={vencidas.length ? `inclui ${brl(vencidas.reduce((a, c) => a + c.valor, 0))} já vencidos` : undefined} tom="neg" />
        <Kpi rotulo={`Saldo em ${diaMes(fim)}`} valor={brl(p.linhas[DIAS - 1].saldo)} tom={p.linhas[DIAS - 1].saldo < 0 ? "neg" : "pos"} />
      </Kpis>
      <Cartao titulo="Saldo previsto dia a dia">
        <Linhas altura={320} dados={p.linhas.map((l) => ({ rotulo: diaMes(l.data), saldo: l.saldo }))} series={[{ chave: "saldo", nome: "Saldo previsto", cor: COR.s1 }]} />
      </Cartao>
      <Cartao titulo="Contas consideradas">
        {contas.length === 0 ? <p className="text-sm text-stone-600">Nenhuma conta em aberto até {dataBR(fim)}.</p> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {contas.map((c, i) => (
              <li key={i} className="flex justify-between gap-3 py-2"><span><span className={c.data < hoje ? "font-semibold text-red-700" : "text-stone-600"}>{dataBR(c.data)}</span> · {c.descricao}{c.fixo && <span className="text-xs text-stone-600"> · gasto fixo</span>}</span><span className="tabular-nums">{brl(c.valor)}</span></li>
            ))}
          </ul>
        )}
      </Cartao>
      <p className="text-xs text-stone-600">
        Entrada de cada dia = média do mesmo dia da semana (vendas + fiado recebido − saídas da gaveta). Vendas no cartão contam no dia da venda, mas costumam cair na conta depois.
        Se boletos são pagos com dinheiro da gaveta, eles aparecem dos dois lados e a previsão fica mais pessimista. Compras ainda sem boleto não entram.
      </p>
    </>
  );
}
