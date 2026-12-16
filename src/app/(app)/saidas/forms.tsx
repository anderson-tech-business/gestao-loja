"use client";

import { Enviar, Formulario } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { num } from "@/lib/formato";
import { salvarBoleto, salvarGastoFixo } from "./actions";

type Boleto = { id: number; descricao: string; valor: number; vencimento: string; pago: boolean };

export function FormBoleto({ boleto, hoje }: { boleto?: Boleto; hoje: string }) {
  return (
    <Formulario acao={salvarBoleto} limparAoSalvar={!boleto} className="sm:grid-cols-2">
      <input type="hidden" name="id" value={boleto?.id ?? ""} />
      <Campo rotulo="Descrição / fornecedor (ex.: ELETROLESTE 4X1)" className="sm:col-span-2">
        <input name="descricao" defaultValue={boleto?.descricao} required className={inputCls} />
      </Campo>
      <Campo rotulo="Valor (R$)">
        <input name="valor" inputMode="decimal" placeholder="0,00" defaultValue={boleto ? num(boleto.valor) : ""} required className={inputCls} />
      </Campo>
      <Campo rotulo="Vencimento">
        <input name="vencimento" type="date" defaultValue={boleto?.vencimento ?? hoje} required className={inputCls} />
      </Campo>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="pago" defaultChecked={boleto?.pago} className="size-4" /> Já está pago
      </label>
      <Enviar>{boleto ? "Salvar boleto" : "Inserir boleto"}</Enviar>
    </Formulario>
  );
}

type Fixo = { id: number; descricao: string; valor: number; dia_vencimento: number; ativo: boolean };

export function FormGastoFixo({ fixo }: { fixo?: Fixo }) {
  return (
    <Formulario acao={salvarGastoFixo} limparAoSalvar={!fixo} className="grid-cols-2 sm:grid-cols-4">
      <input type="hidden" name="id" value={fixo?.id ?? ""} />
      <Campo rotulo="Descrição" className="col-span-2">
        <input name="descricao" defaultValue={fixo?.descricao} required className={inputCls} />
      </Campo>
      <Campo rotulo="Valor (R$)">
        <input name="valor" inputMode="decimal" defaultValue={fixo ? num(fixo.valor) : ""} required className={inputCls} />
      </Campo>
      <Campo rotulo="Dia do vencimento">
        <input name="dia_vencimento" type="number" min={1} max={31} defaultValue={fixo?.dia_vencimento} required className={inputCls} />
      </Campo>
      {fixo && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="ativo" defaultChecked={fixo.ativo} className="size-4" /> Ativo
        </label>
      )}
      <Enviar>{fixo ? "Salvar" : "Cadastrar gasto fixo"}</Enviar>
    </Formulario>
  );
}

export function FormValorFixoMes({ id, valor, acao }: { id: number; valor: number; acao: Parameters<typeof Formulario>[0]["acao"] }) {
  return (
    <Formulario acao={acao} limparAoSalvar={false} className="grid-cols-[1fr_auto]">
      <input type="hidden" name="id" value={id} />
      <input name="valor" inputMode="decimal" defaultValue={num(valor)} aria-label="Valor no mês" className={inputCls} />
      <Enviar variante="secundario">Salvar</Enviar>
    </Formulario>
  );
}
