import { BotaoAcao } from "@/components/formulario";
import { Abrir, Cartao, Kpi, Vazio } from "@/components/ui";
import { brl, dataBR, nomeMes, plural } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";
import { desfazerFixosMes, excluirFixoMes, gerarFixosMes, salvarFixoMes } from "./actions";
import { FormGastoFixo, FormValorFixoMes } from "./forms";

type FixoMes = { id: number; gasto_fixo_id: number; valor: number; vencimento: string | null; pago: boolean; gastos_fixos: { descricao: string } | null };

async function carregar(mes: string) {
  const { sb } = await exigirUsuario();
  const [{ data: doMes }, { data: cadastro }] = await Promise.all([
    sb.from("gastos_fixos_mes").select("id, gasto_fixo_id, valor, vencimento, pago, gastos_fixos(descricao)").eq("mes", `${mes}-01`).order("vencimento"),
    sb.from("gastos_fixos").select("id, descricao, valor, dia_vencimento, ativo").order("ativo", { ascending: false }).order("dia_vencimento"),
  ]);
  return { doMes: (doMes ?? []) as unknown as FixoMes[], cadastro: cadastro ?? [] };
}

async function KpiTotal({ mes }: { mes: string }) {
  const { doMes, cadastro } = await carregar(mes);
  const total = doMes.length ? doMes.reduce((a, f) => a + Number(f.valor), 0) : cadastro.filter((c) => c.ativo).reduce((a, c) => a + Number(c.valor), 0);
  return <Kpi rotulo="Total fixo" valor={brl(total)} detalhe={doMes.length ? `${plural(doMes.length, "lançado", "lançados")} no mês` : "pelo cadastro (não lançado)"} />;
}

export async function GastosFixos({ mes }: { mes: string }) {
  const { doMes, cadastro } = await carregar(mes);
  const total = doMes.reduce((a, f) => a + Number(f.valor), 0);
  const lancados = new Set(doMes.map((f) => f.gasto_fixo_id));
  const faltam = cadastro.filter((c) => c.ativo && !lancados.has(c.id));
  const abertos = doMes.filter((f) => !f.pago);
  const somar = (l: { valor: number }[]) => brl(l.reduce((a, f) => a + Number(f.valor), 0));
  return (
    <>
      <Cartao titulo={<span>Gastos fixos de <span>{nomeMes(mes)}</span></span>}
        acao={<span className="flex flex-wrap gap-2">
          {faltam.length > 0 && (
            <BotaoAcao acao={gerarFixosMes} campos={{ mes }} variante="secundario"
              confirmar={`Lançar ${plural(faltam.length, "gasto fixo", "gastos fixos")} em ${nomeMes(mes)}, no total de ${somar(faltam)}?`}>
              {doMes.length ? `Lançar os ${faltam.length} que faltam` : `Lançar fixos do mês (${faltam.length})`}
            </BotaoAcao>
          )}
          {abertos.length > 0 && (
            <BotaoAcao acao={desfazerFixosMes} campos={{ mes }} variante="perigo"
              confirmar={`Retirar de ${nomeMes(mes)} ${plural(abertos.length, "gasto fixo em aberto", "gastos fixos em aberto")} (${somar(abertos)})? Os já pagos e o cadastro continuam.`}>
              Retirar os em aberto
            </BotaoAcao>
          )}
        </span>}>
        {doMes.length === 0 ? <Vazio>Nenhum gasto fixo lançado neste mês. Use “Lançar fixos do mês”.</Vazio> : (
          <>
            <ul className="divide-y divide-stone-100 text-sm">
              {doMes.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium">{f.gastos_fixos?.descricao}</span>
                    <span className="text-xs text-stone-600"> · vence {dataBR(f.vencimento)}{f.pago && <span className="text-emerald-700"> · pago</span>}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <details className="relative">
                      <summary className="cursor-pointer font-semibold tabular-nums">{brl(f.valor)}</summary>
                      <div className="absolute right-0 z-10 mt-1 w-56 rounded-lg border bg-white p-2 shadow"><FormValorFixoMes id={f.id} valor={f.valor} acao={salvarFixoMes} /></div>
                    </details>
                    <BotaoAcao acao={salvarFixoMes} campos={{ id: f.id, valor: String(f.valor), pago: f.pago ? "0" : "1" }} variante={f.pago ? "secundario" : "primario"}>
                      {f.pago ? "Desfazer" : "Pagar"}
                    </BotaoAcao>
                    <BotaoAcao acao={excluirFixoMes} campos={{ id: f.id }} variante="perigo"
                      confirmar={`Retirar ${f.gastos_fixos?.descricao ?? "este gasto"} (${brl(f.valor)}) de ${nomeMes(mes)}? O cadastro continua.`}>Retirar</BotaoAcao>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex justify-between border-t pt-2 text-sm font-semibold"><span>Total fixo do mês</span><span>{brl(total)}</span></p>
          </>
        )}
      </Cartao>
      <Abrir rotulo={`Cadastro de gastos fixos (${cadastro.filter((c) => c.ativo).length} ativos)`}>
        <div className="grid gap-4">
          <FormGastoFixo />
          <ul className="divide-y divide-stone-100 text-sm">
            {cadastro.map((c) => (
              <li key={c.id} className={`py-2 ${c.ativo ? "" : "opacity-60"}`}>
                <details>
                  <summary className="flex cursor-pointer justify-between">
                    <span>{c.descricao} <span className="text-xs text-stone-600">· dia {c.dia_vencimento}{!c.ativo && " · inativo"}</span></span>
                    <span className="tabular-nums">{brl(c.valor)}</span>
                  </summary>
                  <div className="mt-2"><FormGastoFixo fixo={c} /></div>
                </details>
              </li>
            ))}
          </ul>
        </div>
      </Abrir>
    </>
  );
}

GastosFixos.KpiTotal = KpiTotal;
