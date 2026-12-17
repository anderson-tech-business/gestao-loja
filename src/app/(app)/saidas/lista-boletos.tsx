import { BotaoAcao } from "@/components/formulario";
import { parcela } from "@/lib/calculos";
import { brl, dataBR, hojeISO } from "@/lib/formato";
import { alternarPagoBoleto, excluirBoleto } from "./actions";
import { FormBoleto } from "./forms";

export type BoletoLinha = { id: number; descricao: string; valor: number; vencimento: string; pago: boolean; observacao: string | null };

export function ListaBoletos({ boletos, compacta }: { boletos: BoletoLinha[]; compacta?: boolean }) {
  const hoje = hojeISO();
  return (
    <ul className="divide-y divide-stone-100">
      {boletos.map((b) => {
        const p = parcela(b.descricao);
        const vencido = !b.pago && b.vencimento < hoje;
        return (
          <li key={b.id} className={`py-2 text-sm ${b.pago ? "text-stone-500" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium">
                  {b.descricao}
                  {p && <span className="ml-2 rounded bg-stone-100 px-1.5 py-0.5 text-xs font-normal text-stone-600">parcela {p.parcela}/{p.total}</span>}
                </p>
                <p className="text-xs text-stone-500">
                  vence {dataBR(b.vencimento)}
                  {b.pago ? <span className="text-emerald-700"> · pago</span> : vencido ? <span className="text-red-700"> · vencido</span> : null}
                  {b.observacao && <> · {b.observacao}</>}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`tabular-nums ${b.pago ? "line-through decoration-stone-300" : "font-semibold"}`}>{brl(b.valor)}</span>
                <BotaoAcao acao={alternarPagoBoleto} campos={{ id: b.id, pago: b.pago ? "0" : "1" }} variante={b.pago ? "secundario" : "primario"}>
                  {b.pago ? "Desfazer" : "Pagar"}
                </BotaoAcao>
              </div>
            </div>
            {!compacta && (
              <details className="mt-1">
                <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm text-emerald-800">Editar</summary>
                <div className="mt-2 grid gap-2">
                  <FormBoleto boleto={b} hoje={hoje} />
                  <div><BotaoAcao acao={excluirBoleto} campos={{ id: b.id }} variante="perigo" confirmar={`Excluir “${b.descricao}”?`}>Excluir boleto</BotaoAcao></div>
                </div>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
