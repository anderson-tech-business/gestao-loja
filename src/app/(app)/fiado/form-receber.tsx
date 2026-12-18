"use client";

import { Enviar, Formulario } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { FORMAS_FIADO } from "@/lib/formato";
import { receberFiado } from "./actions";

/** Recebe fiado: na ficha do cliente (`clienteId`) ou no caixa do dia, escolhendo quem pagou (`clientes`). */
export function FormReceber({ clienteId, clientes, data, sugerido }: {
  clienteId?: number; clientes?: { id: number; rotulo: string }[]; data: string; sugerido?: string;
}) {
  return (
    <Formulario acao={receberFiado} emAviso className="sm:grid-cols-4">
      {clienteId ? <input type="hidden" name="cliente_id" value={clienteId} /> : (
        <Campo rotulo="Quem pagou">
          <select name="cliente_id" required defaultValue="" className={inputCls}>
            <option value="" disabled>Escolha o cliente</option>
            {(clientes ?? []).map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
          </select>
        </Campo>
      )}
      <Campo rotulo="Valor recebido (R$)"><input name="valor" inputMode="decimal" placeholder={sugerido ?? "0,00"} required className={inputCls} /></Campo>
      <Campo rotulo="Forma">
        <select name="forma" defaultValue="dinheiro" className={inputCls}>{Object.entries(FORMAS_FIADO).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select>
      </Campo>
      {clienteId ? <Campo rotulo="Data"><input name="data" type="date" defaultValue={data} required className={inputCls} /></Campo> : <input type="hidden" name="data" value={data} />}
      <div className={clienteId ? "sm:col-span-4" : "flex items-end"}><Enviar className="w-full">Registrar recebimento</Enviar></div>
    </Formulario>
  );
}
