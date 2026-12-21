import Link from "next/link";
import { Abrir, Cartao, Kpi, Kpis, SeletorMes, Titulo, Vazio, inputCls } from "@/components/ui";
import { boletosUrgentes } from "@/lib/consultas";
import { brl, dataBR, dataParam, hojeISO, limitesMes, mesParam, nomeMes, periodoParam, plural, texto } from "@/lib/formato";
import { padraoBusca } from "@/lib/normalizar";
import { exigirUsuario } from "@/lib/supabase/server";
import { FormBoleto } from "./forms";
import { ImportarBoleto } from "./importar-boleto";
import { ListaBoletos, type BoletoLinha } from "./lista-boletos";
import { GastosFixos } from "./gastos-fixos";

const COLS = "id, descricao, valor, vencimento, pago, observacao, parcela_numero, parcelas_total";

export default async function SaidasPage({ searchParams }: PageProps<"/saidas">) {
  const sp = await searchParams;
  const hoje = hojeISO();
  const mes = mesParam(sp.mes);
  const dia = dataParam(sp.dia, mes === hoje.slice(0, 7) ? hoje : `${mes}-01`);
  const q = texto(sp.q);
  // Lista de boletos: período (padrão: mês inteiro) e situação (padrão: todos).
  const periodo = periodoParam(sp.de, sp.ate, mes);
  const situacao = sp.situacao === "pendentes" || sp.situacao === "pagos" ? sp.situacao : "todos";
  const { inicio, fim } = limitesMes(mes);
  const { sb } = await exigirUsuario();

  const [urg, bMes, bPeriodo, bDia, fixosDia, busca] = await Promise.all([
    boletosUrgentes(),
    sb.from("boletos").select(COLS).gte("vencimento", inicio).lte("vencimento", fim).order("vencimento").order("descricao").returns<BoletoLinha[]>(),
    periodo.mesInteiro ? null
      : sb.from("boletos").select(COLS).gte("vencimento", periodo.de).lte("vencimento", periodo.ate).order("vencimento").order("descricao").limit(1000).returns<BoletoLinha[]>(),
    sb.from("boletos").select(COLS).eq("vencimento", dia).order("descricao").returns<BoletoLinha[]>(),
    sb.from("gastos_fixos_mes").select("id, valor, pago, gastos_fixos(descricao)").eq("vencimento", dia),
    q ? sb.from("boletos").select(COLS).ilike("descricao_normalizada", padraoBusca(q)).order("vencimento", { ascending: false }).limit(200).returns<BoletoLinha[]>() : null,
  ]);

  const doMes = bMes.data ?? [];
  const totalMes = doMes.reduce((a, b) => a + Number(b.valor), 0);
  const aVencer = doMes.filter((b) => !b.pago && b.vencimento >= hoje);
  const vencidos = doMes.filter((b) => !b.pago && b.vencimento < hoje);
  const listaDia = bDia.data ?? [];
  const fixosNoDia = (fixosDia.data ?? []) as unknown as { id: number; valor: number; pago: boolean; gastos_fixos: { descricao: string } | null }[];
  const doPeriodo = bPeriodo ? (bPeriodo.data ?? []) : doMes;
  const pendentesPeriodo = doPeriodo.filter((b) => !b.pago);
  const pagosPeriodo = doPeriodo.filter((b) => b.pago);
  const listaPeriodo = situacao === "pendentes" ? pendentesPeriodo : situacao === "pagos" ? pagosPeriodo : doPeriodo;
  const totalLista = listaPeriodo.reduce((a, b) => a + Number(b.valor), 0);
  const grupos = [
    { titulo: "Vencidos", g: urg.vencidos, cor: "text-red-700" },
    { titulo: "Vencem hoje", g: urg.hoje, cor: "text-red-700" },
    { titulo: "Vencem amanhã", g: urg.amanha, cor: "text-amber-800" },
  ].filter((x) => x.g.lista.length);
  const urgente = urg.vencidos.lista.length + urg.hoje.lista.length > 0;
  const linkSituacao = (s: string) => {
    const p = new URLSearchParams({ mes });
    if (!periodo.mesInteiro) { p.set("de", periodo.de); p.set("ate", periodo.ate); }
    if (s !== "todos") p.set("situacao", s);
    return `/saidas?${p}#boletos`;
  };
  const tituloLista = periodo.mesInteiro ? <>Boletos de {nomeMes(mes)}</> : <>Boletos de {dataBR(periodo.de)} a {dataBR(periodo.ate)}</>;
  const abas = [
    { s: "todos", rotulo: "Todos", n: doPeriodo.length },
    { s: "pendentes", rotulo: "Pendentes", n: pendentesPeriodo.length },
    { s: "pagos", rotulo: "Pagos", n: pagosPeriodo.length },
  ];
  const totalDia = listaDia.reduce((a, b) => a + Number(b.valor), 0) + fixosNoDia.reduce((a, f) => a + Number(f.valor), 0);

  return (
    <>
      <Titulo acao={<SeletorMes mes={mes} base="/saidas" />}>Saídas</Titulo>

      <Cartao titulo="Pagar agora" className={urgente ? "border-red-200 bg-red-50/60" : grupos.length ? "border-amber-300 bg-amber-50" : ""}>
        {grupos.length === 0 ? <p className="text-sm text-stone-600">Nada vencido, nem vencendo hoje ou amanhã.</p> : (
          <div className="grid gap-4">
            {grupos.map(({ titulo, g, cor }) => (
              <div key={titulo}>
                <p className={`flex justify-between text-sm font-semibold ${cor}`}>
                  <span>{titulo} · {plural(g.lista.length, "boleto")}</span><span className="tabular-nums">{brl(g.total)}</span>
                </p>
                <ListaBoletos boletos={g.lista} compacta />
              </div>
            ))}
          </div>
        )}
      </Cartao>

      <Kpis>
        <Kpi rotulo="Boletos do mês" valor={brl(totalMes)} detalhe={plural(doMes.length, "boleto")} />
        <Kpi rotulo="Ainda a vencer" valor={brl(aVencer.reduce((a, b) => a + Number(b.valor), 0))} detalhe={plural(aVencer.length, "boleto")} tom="alerta" />
        <Kpi rotulo="Vencidos não pagos" valor={brl(vencidos.reduce((a, b) => a + Number(b.valor), 0))} detalhe={plural(vencidos.length, "boleto")} tom={vencidos.length ? "neg" : undefined} />
        <GastosFixos.KpiTotal mes={mes} />
      </Kpis>

      <Cartao titulo="Valor a pagar no dia">
        <form action="/saidas" className="mb-3 flex gap-2">
          <input type="hidden" name="mes" value={mes} />
          <input type="date" name="dia" defaultValue={dia} className={inputCls} aria-label="Dia" />
          <button className="rounded-lg bg-stone-800 px-4 text-sm font-medium text-white">Ver</button>
        </form>
        <p className="mb-2 text-sm">Total em {dataBR(dia)}: <span className="text-lg font-semibold">{brl(totalDia)}</span></p>
        {listaDia.length === 0 && fixosNoDia.length === 0 ? <Vazio>Nada vence neste dia.</Vazio> : (
          <>
            <ListaBoletos boletos={listaDia} compacta />
            {fixosNoDia.map((f) => (
              <p key={f.id} className="flex justify-between border-t border-stone-100 py-2 text-sm">
                <span>{f.gastos_fixos?.descricao} <span className="text-xs text-stone-600">(gasto fixo{f.pago ? ", pago" : ""})</span></span>
                <span className="tabular-nums">{brl(f.valor)}</span>
              </p>
            ))}
          </>
        )}
      </Cartao>

      <Abrir rotulo="+ Importar boleto (foto ou PDF)"><ImportarBoleto hoje={hoje} /></Abrir>
      <Abrir rotulo="+ Inserir boleto à mão"><FormBoleto hoje={hoje} /></Abrir>

      <Cartao titulo="Buscar boleto (todos os meses)">
        <form action="/saidas" className="flex gap-2">
          <input type="hidden" name="mes" value={mes} />
          <input name="q" defaultValue={q} placeholder="ex.: eletroleste" className={inputCls} aria-label="Buscar boleto" />
          <button className="rounded-lg bg-stone-800 px-4 text-sm font-medium text-white">Buscar</button>
        </form>
        {busca && (
          <div className="mt-3">
            <p className="mb-2 flex justify-between text-sm text-stone-600">
              <span>{plural(busca.data?.length ?? 0, "resultado")} · total {brl((busca.data ?? []).reduce((a, b) => a + Number(b.valor), 0))}</span>
              <Link href={`/saidas?mes=${mes}`} className="text-stone-600">limpar</Link>
            </p>
            <ListaBoletos boletos={busca.data ?? []} />
          </div>
        )}
      </Cartao>

      <Cartao id="boletos" titulo={<span>{tituloLista}</span>}>
        <form action="/saidas#boletos" className="mb-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
          <input type="hidden" name="mes" value={mes} />
          {situacao !== "todos" && <input type="hidden" name="situacao" value={situacao} />}
          <label className="grid gap-1 text-sm"><span className="text-stone-600">De</span>
            <input type="date" name="de" defaultValue={periodo.de} className={inputCls} /></label>
          <label className="grid gap-1 text-sm"><span className="text-stone-600">Até</span>
            <input type="date" name="ate" defaultValue={periodo.ate} className={inputCls} /></label>
          <button className="min-h-11 rounded-lg bg-stone-800 px-4 text-sm font-medium text-white">Filtrar</button>
          {!periodo.mesInteiro && (
            <Link href={`/saidas?mes=${mes}#boletos`} className="flex min-h-11 items-center justify-center rounded-lg border border-stone-200 px-4 text-sm text-stone-700">Mês inteiro</Link>
          )}
        </form>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-lg border border-stone-200 p-0.5 text-sm" role="group" aria-label="Situação dos boletos">
            {abas.map((a) => (
              <Link key={a.s} href={linkSituacao(a.s)} aria-current={situacao === a.s ? "page" : undefined}
                className={`flex min-h-9 items-center rounded-md px-3 ${situacao === a.s ? "bg-stone-800 text-white" : "text-stone-600"}`}>{a.rotulo} ({a.n})</Link>
            ))}
          </div>
          <p className="text-sm text-stone-600">Total: <span className="font-semibold text-stone-900 tabular-nums">{brl(totalLista)}</span></p>
        </div>
        {listaPeriodo.length === 0
          ? <Vazio>{situacao === "pendentes" ? "Nenhum boleto pendente neste período." : situacao === "pagos" ? "Nenhum boleto pago neste período." : "Nenhum boleto neste período."}</Vazio>
          : <ListaBoletos boletos={listaPeriodo} />}
      </Cartao>

      <GastosFixos mes={mes} />
    </>
  );
}
