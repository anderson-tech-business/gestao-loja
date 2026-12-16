"use client";

import { Enviar, Formulario } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { brl, nomeMes, num } from "@/lib/formato";
import { editarFiado, registrarPagamento } from "../../actions";

export function FormEditarFiado({ fiado }: { fiado: { id: number; data: string; valor: number; produtos: string | null } }) {
  return (
    <Formulario acao={editarFiado} limparAoSalvar={false} className="mt-2 sm:grid-cols-4">
      <input type="hidden" name="id" value={fiado.id} />
      <Campo rotulo="Valor"><input name="valor" inputMode="decimal" defaultValue={num(fiado.valor)} required className={inputCls} /></Campo>
      <Campo rotulo="Data"><input name="data" type="date" defaultValue={fiado.data} required className={inputCls} /></Campo>
      <Campo rotulo="Produtos"><input name="produtos" defaultValue={fiado.produtos ?? ""} className={inputCls} /></Campo>
      <div className="flex items-end"><Enviar className="w-full">Salvar</Enviar></div>
    </Formulario>
  );
}

export function FormPagamento({ clienteId, hoje, meses }: { clienteId: number; hoje: string; meses: { mes: string; saldo: number }[] }) {
  const atual = hoje.slice(0, 7);
  const opcoes = meses.some((m) => m.mes === atual) ? meses : [...meses, { mes: atual, saldo: 0 }];
  const padrao = meses.find((m) => m.saldo > 0)?.mes ?? atual;
  return (
    <Formulario acao={registrarPagamento} className="sm:grid-cols-2">
      <input type="hidden" name="cliente_id" value={clienteId} />
      <Campo rotulo="Mês que está pagando">
        <select name="mes" defaultValue={padrao} className={inputCls}>
          {opcoes.map((m) => <option key={m.mes} value={m.mes}>{nomeMes(m.mes)} — devendo {brl(m.saldo)}</option>)}
        </select>
      </Campo>
      <Campo rotulo="Valor pago (R$)"><input name="valor" inputMode="decimal" placeholder="0,00" required className={inputCls} /></Campo>
      <Campo rotulo="Data"><input name="data" type="date" defaultValue={hoje} required className={inputCls} /></Campo>
      <Campo rotulo="Observação"><input name="observacao" className={inputCls} /></Campo>
      <Enviar className="sm:col-span-2">Registrar pagamento</Enviar>
    </Formulario>
  );
}
