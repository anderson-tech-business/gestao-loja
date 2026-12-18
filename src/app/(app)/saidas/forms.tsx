"use client";

import { useState } from "react";

import { Enviar, Formulario } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { num } from "@/lib/formato";
import { salvarBoleto, salvarGastoFixo } from "./actions";

type Boleto = { id: number; descricao: string; valor: number; vencimento: string; pago: boolean };

export type BoletoInicial = { descricao: string; valor: number | null; vencimento: string | null; linha: string | null };

export function FormBoleto({ boleto, hoje, inicial, aoSalvar }: { boleto?: Boleto; hoje: string; inicial?: BoletoInicial; aoSalvar?: () => void }) {
  const [total, setTotal] = useState(boleto ? num(boleto.valor) : inicial?.valor ? num(inicial.valor) : "");
  const [quantidade, setQuantidade] = useState(1);
  const [datas, setDatas] = useState([boleto?.vencimento ?? inicial?.vencimento ?? hoje]);
  const [valores, setValores] = useState([boleto ? num(boleto.valor) : ""]);
  const totalCentavos = Math.round((Number(total.replaceAll(".", "").replace(",", ".")) || 0) * 100);
  const valoresCentavos = valores.map((v) => Math.round((Number(v.replaceAll(".", "").replace(",", ".")) || 0) * 100));
  const somaCentavos = valoresCentavos.reduce((a, b) => a + b, 0);
  const linhasDatas = Array.from({ length: quantidade }, (_, i) => {
    if (datas[i]) return datas[i];
    const anterior = datas[i - 1] ?? hoje;
    const d = new Date(`${anterior}T12:00:00`); d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const base = Math.floor(totalCentavos / quantidade);
  const linhasValores = Array.from({ length: quantidade }, (_, i) => valores[i] ?? num((i === quantidade - 1 ? totalCentavos - base * (quantidade - 1) : base) / 100));
  return (
    <Formulario acao={salvarBoleto} limparAoSalvar={!boleto && !inicial} aoSalvar={aoSalvar} className="sm:grid-cols-2">
      <input type="hidden" name="id" value={boleto?.id ?? ""} />
      {inicial?.linha && <input type="hidden" name="linha_digitavel" value={inicial.linha} />}
      <Campo rotulo="Descrição / fornecedor (ex.: ELETROLESTE 4X1)" className="sm:col-span-2">
        <input name="descricao" defaultValue={boleto?.descricao ?? inicial?.descricao} required autoFocus={Boolean(inicial && !inicial.descricao)} className={inputCls} />
      </Campo>
      <Campo rotulo={boleto ? "Valor (R$)" : "Valor total (R$)"}>
        <input name="valor" inputMode="decimal" placeholder="0,00" value={total} onChange={(e) => setTotal(e.target.value)} required className={inputCls} />
      </Campo>
      {boleto ? <Campo rotulo="Vencimento"><input name="vencimento" type="date" defaultValue={boleto.vencimento} required className={inputCls} /></Campo> : <>
        <Campo rotulo="Parcelado em quantas vezes?"><input name="quantidade" type="number" min={1} max={24} value={quantidade} onChange={(e) => setQuantidade(Math.min(24, Math.max(1, Number(e.target.value) || 1)))} className={inputCls} /></Campo>
        <div className="sm:col-span-2 grid gap-2">
          {linhasDatas.map((data, i) => <div key={i} className="grid grid-cols-[auto_1fr_1fr] items-end gap-2">
            <span className="pb-2 text-sm">Parcela {i + 1}/{quantidade}</span>
            <Campo rotulo="Data de vencimento"><input name="datas" type="date" required value={data} onChange={(e) => setDatas((d) => d.map((x, j) => j === i ? e.target.value : x))} className={inputCls} /></Campo>
            <Campo rotulo="Valor da parcela"><input name="valores" inputMode="decimal" required value={linhasValores[i]} onChange={(e) => setValores((vs) => { const next = [...vs]; next[i] = e.target.value; return next; })} className={inputCls} /></Campo>
          </div>)}
          <input type="hidden" name="soma_valores" value={somaCentavos} />
          {somaCentavos !== totalCentavos && <p role="alert" className="text-sm text-amber-800">A soma das parcelas ({num(somaCentavos / 100)}) deve ser igual ao valor total ({num(totalCentavos / 100)}).</p>}
        </div>
      </>}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="pago" defaultChecked={boleto?.pago} className="size-4" /> Já está pago
      </label>
      <Enviar>{boleto ? "Salvar boleto" : inicial ? "Confirmar e salvar" : "Inserir boleto"}</Enviar>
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
