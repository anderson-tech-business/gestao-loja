import Link from "next/link";
import { Abrir, Cartao, Kpi, Kpis, SeletorMes, Titulo, Vazio, inputCls } from "@/components/ui";
import { brl, dataBR, dataParam, hojeISO, limitesMes, mesParam, nomeMes, somarDias, texto } from "@/lib/formato";
import { padraoBusca } from "@/lib/normalizar";
import { exigirUsuario } from "@/lib/supabase/server";
import { FormBoleto } from "./forms";
import { ListaBoletos, type BoletoLinha } from "./lista-boletos";
import { GastosFixos } from "./gastos-fixos";

const COLS = "id, descricao, valor, vencimento, pago, observacao";

export default async function SaidasPage({ searchParams }: PageProps<"/saidas">) {
  const sp = await searchParams;
  const hoje = hojeISO();
  const amanha = somarDias(hoje, 1);
  const mes = mesParam(sp.mes);
  const dia = dataParam(sp.dia, mes === hoje.slice(0, 7) ? hoje : `${mes}-01`);
  const q = texto(sp.q);
  const { inicio, fim } = limitesMes(mes);
  const { sb } = await exigirUsuario();

  const [bAmanha, bMes, bDia, fixosDia, busca] = await Promise.all([
    sb.from("boletos").select(COLS).eq("vencimento", amanha).eq("pago", false).order("descricao").returns<BoletoLinha[]>(),
    sb.from("boletos").select(COLS).gte("vencimento", inicio).lte("vencimento", fim).order("vencimento").order("descricao").returns<BoletoLinha[]>(),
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
  const totalDia = listaDia.reduce((a, b) => a + Number(b.valor), 0) + fixosNoDia.reduce((a, f) => a + Number(f.valor), 0);

  return (
    <>
      <Titulo acao={<SeletorMes mes={mes} base="/saidas" />}>Saídas</Titulo>

      <Cartao titulo={`Vencem amanhã (${dataBR(amanha)})`} className={(bAmanha.data ?? []).length ? "border-amber-300 bg-amber-50" : ""}>
        {(bAmanha.data ?? []).length === 0 ? <p className="text-sm text-stone-500">Nenhum boleto vence amanhã.</p> : (
          <ListaBoletos boletos={bAmanha.data ?? []} compacta />
        )}
      </Cartao>

      <Kpis>
        <Kpi rotulo="Boletos do mês" valor={brl(totalMes)} detalhe={`${doMes.length} boletos`} />
        <Kpi rotulo="Ainda a vencer" valor={brl(aVencer.reduce((a, b) => a + Number(b.valor), 0))} detalhe={`${aVencer.length} boletos`} tom="alerta" />
        <Kpi rotulo="Vencidos não pagos" valor={brl(vencidos.reduce((a, b) => a + Number(b.valor), 0))} detalhe={`${vencidos.length} boletos`} tom={vencidos.length ? "neg" : undefined} />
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
                <span>{f.gastos_fixos?.descricao} <span className="text-xs text-stone-500">(gasto fixo{f.pago ? ", pago" : ""})</span></span>
                <span className="tabular-nums">{brl(f.valor)}</span>
              </p>
            ))}
          </>
        )}
      </Cartao>

      <Abrir rotulo="+ Inserir boleto"><FormBoleto hoje={hoje} /></Abrir>

      <Cartao titulo="Buscar boleto (todos os meses)">
        <form action="/saidas" className="flex gap-2">
          <input type="hidden" name="mes" value={mes} />
          <input name="q" defaultValue={q} placeholder="ex.: eletroleste" className={inputCls} aria-label="Buscar boleto" />
          <button className="rounded-lg bg-stone-800 px-4 text-sm font-medium text-white">Buscar</button>
        </form>
        {busca && (
          <div className="mt-3">
            <p className="mb-2 flex justify-between text-sm text-stone-600">
              <span>{busca.data?.length ?? 0} resultado(s) · total {brl((busca.data ?? []).reduce((a, b) => a + Number(b.valor), 0))}</span>
              <Link href={`/saidas?mes=${mes}`} className="text-stone-500">limpar</Link>
            </p>
            <ListaBoletos boletos={busca.data ?? []} />
          </div>
        )}
      </Cartao>

      <Cartao titulo={<span>Boletos de {nomeMes(mes)}</span>}>
        {doMes.length === 0 ? <Vazio>Nenhum boleto neste mês.</Vazio> : <ListaBoletos boletos={doMes} />}
      </Cartao>

      <GastosFixos mes={mes} />
    </>
  );
}
