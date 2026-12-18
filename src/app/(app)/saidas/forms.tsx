"use client";

import { useState } from "react";

import { Enviar, Formulario } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { lerValor, num } from "@/lib/formato";
import { salvarBoleto, salvarGastoFixo } from "./actions";

type Boleto = { id: number; descricao: string; valor: number; vencimento: string; pago: boolean };

export type BoletoInicial = { descricao: string; valor: number | null; vencimento: string | null; linha: string | null };

const centavosDe = (v: string) => Math.round((lerValor(v) ?? 0) * 100);

/** dd/mm/aaaa digitado → aaaa-mm-dd (ou "" se inválida). */
function isoDeBR(t: string): string {
  const m = t.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return "";
  const ano = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const d = new Date(Date.UTC(ano, Number(m[2]) - 1, Number(m[1])));
  if (d.getUTCDate() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1) return "";
  return d.toISOString().slice(0, 10);
}
const brDeIso = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");

/** Mesmo dia, N meses depois (31/01 + 1 mês = 28/02). */
function somarMeses(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + n, Math.min(d, ultimo))).toISOString().slice(0, 10);
}
function somarDiasIso(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Máscara: só números, barras automáticas (17122026 → 17/12/2026). */
function mascaraData(t: string) {
  const n = t.replace(/\D/g, "").slice(0, 8);
  return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join("/");
}

/** Campo de data digitável (dd/mm/aaaa) com calendário ao lado. Data incompleta vira "" e impede o envio. */
function CampoData({ valor, aoMudar, rotulo, nome }: { valor: string; aoMudar: (iso: string, texto: string) => void; rotulo: string; nome?: string }) {
  const [texto, setTexto] = useState(brDeIso(valor));
  const [ultimo, setUltimo] = useState(valor);
  if (valor !== ultimo) { setUltimo(valor); if (isoDeBR(texto) !== valor) setTexto(brDeIso(valor)); }
  const invalida = texto.length > 0 && !isoDeBR(texto);
  return (
    <div className="flex gap-1">
      <input ref={(el) => el?.setCustomValidity(invalida ? "Digite a data completa: dia, mês e ano (dd/mm/aaaa)." : "")}
        required aria-label={rotulo} inputMode="numeric" placeholder="dd/mm/aaaa" maxLength={10} value={texto} aria-invalid={invalida}
        onChange={(e) => { const t = mascaraData(e.target.value); setTexto(t); aoMudar(isoDeBR(t), t); }}
        className={`${inputCls} ${invalida ? "border-red-500" : ""}`} />
      <input type="date" aria-label={`${rotulo} (calendário)`} value={valor} tabIndex={-1}
        onChange={(e) => e.target.value && aoMudar(e.target.value, brDeIso(e.target.value))}
        className="w-11 shrink-0 cursor-pointer rounded-lg border border-stone-300 bg-white px-2 text-transparent [&::-webkit-calendar-picker-indicator]:m-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer" />
      {nome && <input type="hidden" name={nome} value={valor} />}
    </div>
  );
}

const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaSemana = (iso: string) => iso && DIAS_SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()];

export function FormBoleto({ boleto, hoje, inicial, aoSalvar }: { boleto?: Boleto; hoje: string; inicial?: BoletoInicial; aoSalvar?: () => void }) {
  const [total, setTotal] = useState(boleto ? num(boleto.valor) : inicial?.valor ? num(inicial.valor) : "");
  const [quantidade, setQuantidade] = useState(1);
  const [intervalo, setIntervalo] = useState<"mes" | "30" | "28">("mes");
  const [primeira, setPrimeira] = useState(boleto?.vencimento ?? (inicial ? (inicial.vencimento ?? "") : hoje));
  // Datas e valores que a pessoa mudou à mão (o resto é calculado).
  const [datasMao, setDatasMao] = useState<Record<number, string>>({});
  const [valoresMao, setValoresMao] = useState<Record<number, string>>({});
  const [vencimentoEdicao, setVencimentoEdicao] = useState(boleto?.vencimento ?? hoje);

  const totalCentavos = centavosDe(total);
  // Cada parcela automática conta a partir da última data fixa (1ª ou uma mudada à mão),
  // assim 31/01 → 28/02 → 31/03 (o dia 31 não "encolhe").
  const datas: string[] = [];
  let ancora = primeira, passos = 0;
  for (let i = 0; i < quantidade; i++) {
    if (i === 0) { datas.push(primeira); continue; }
    if (datasMao[i]) { ancora = datasMao[i]; passos = 0; datas.push(ancora); continue; }
    passos++;
    // Sem 1ª data, ou com esta parcela ainda sendo digitada, fica em branco.
    if (!ancora || datasMao[i] === "") { datas.push(""); continue; }
    datas.push(intervalo === "mes" ? somarMeses(ancora, passos) : somarDiasIso(ancora, passos * Number(intervalo)));
  }
  // Parcelas não editadas dividem o que sobra do total.
  const fixos = Object.entries(valoresMao).filter(([i]) => Number(i) < quantidade);
  const somaFixos = fixos.reduce((a, [, v]) => a + centavosDe(v), 0);
  const livres = quantidade - fixos.length;
  const resto = totalCentavos - somaFixos;
  const base = livres > 0 ? Math.floor(resto / livres) : 0;
  const idxLivres = Array.from({ length: quantidade }, (_, i) => i).filter((i) => valoresMao[i] === undefined);
  const valores = Array.from({ length: quantidade }, (_, i) =>
    valoresMao[i] ?? num(Math.max(0, i === idxLivres[idxLivres.length - 1] ? resto - base * (livres - 1) : base) / 100));
  const somaCentavos = valores.reduce((a, v) => a + centavosDe(v), 0);
  const diferenca = totalCentavos - somaCentavos;

  function mudarQuantidade(n: number) {
    setQuantidade(Math.min(24, Math.max(1, n || 1)));
  }
  function refazer() { setDatasMao({}); setValoresMao({}); }

  return (
    <Formulario acao={salvarBoleto} limparAoSalvar={!boleto && !inicial} emAviso={Boolean(boleto)}
      aoSalvar={() => { if (!boleto) { refazer(); setQuantidade(1); setIntervalo("mes"); setTotal(""); setPrimeira(hoje); } aoSalvar?.(); }} className="sm:grid-cols-2">
      <input type="hidden" name="id" value={boleto?.id ?? ""} />
      {inicial?.linha && <input type="hidden" name="linha_digitavel" value={inicial.linha} />}
      <Campo rotulo="Fornecedor ou descrição (ex.: ELETROLESTE)" className="sm:col-span-2">
        <input name="descricao" defaultValue={boleto?.descricao ?? inicial?.descricao} required autoFocus={Boolean(inicial && !inicial.descricao)} className={inputCls} />
      </Campo>
      <Campo rotulo={boleto ? "Valor (R$)" : "Valor total da compra (R$)"}>
        <input name="valor" inputMode="decimal" placeholder="0,00" value={total} onChange={(e) => setTotal(e.target.value)} required className={inputCls} />
      </Campo>
      {boleto ? (
        <Campo rotulo="Vencimento (dd/mm/aaaa)">
          <CampoData rotulo="Vencimento" nome="vencimento" valor={vencimentoEdicao} aoMudar={(iso) => setVencimentoEdicao(iso)} />
        </Campo>
      ) : <>
        <Campo rotulo="Em quantas parcelas?">
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Uma parcela a menos" onClick={() => mudarQuantidade(quantidade - 1)} className="min-h-11 w-11 rounded-lg border border-stone-300 text-xl">−</button>
            <input name="quantidade" type="number" inputMode="numeric" min={1} max={24} value={quantidade} onChange={(e) => mudarQuantidade(Number(e.target.value))} className={`${inputCls} text-center`} />
            <button type="button" aria-label="Uma parcela a mais" onClick={() => mudarQuantidade(quantidade + 1)} className="min-h-11 w-11 rounded-lg border border-stone-300 text-xl">+</button>
          </div>
        </Campo>
        <Campo rotulo={quantidade > 1 ? "1º vencimento (dd/mm/aaaa)" : "Vencimento (dd/mm/aaaa)"}>
          <CampoData rotulo="Primeiro vencimento" valor={primeira} aoMudar={(iso) => setPrimeira(iso)} />
          {inicial && !inicial.vencimento && <span className="text-sm font-medium text-amber-700">Não consegui ler o vencimento: confira no boleto e digite.</span>}
        </Campo>
        {quantidade > 1 && (
          <Campo rotulo="Próximas parcelas vencem">
            <select value={intervalo} onChange={(e) => { setIntervalo(e.target.value as typeof intervalo); setDatasMao({}); }} className={inputCls}>
              <option value="mes">No mesmo dia, todo mês</option>
              <option value="30">A cada 30 dias</option>
              <option value="28">A cada 28 dias</option>
            </select>
          </Campo>
        )}
        <input type="hidden" name="vencimento" value={datas[0]} />
        {quantidade > 1 && (
          <fieldset className="sm:col-span-2 grid gap-2 rounded-lg border border-stone-200 p-3">
            <legend className="px-1 font-semibold">Parcelas: confira e mude o que precisar</legend>
            <p className="text-sm text-stone-600">Digite a data com os números (ex.: 15012027) ou use o calendário. Ao mudar um valor, as outras parcelas se ajustam para fechar o total.</p>
            <div className="hidden grid-cols-[6rem_1fr_1fr] gap-2 text-sm font-medium text-stone-600 sm:grid">
              <span>Parcela</span><span>Vencimento</span><span>Valor (R$)</span>
            </div>
            {datas.map((data, i) => (
              <div key={i} className="grid grid-cols-2 items-center gap-2 border-t border-stone-100 pt-2 sm:grid-cols-[6rem_1fr_1fr] sm:border-0 sm:pt-0">
                <span className="col-span-2 font-medium sm:col-span-1">{i + 1}ª de {quantidade} <span className="text-sm font-normal text-stone-500">{data && `(${diaSemana(data)})`}</span></span>
                <CampoData rotulo={`Vencimento da parcela ${i + 1}`} nome="datas" valor={data}
                  aoMudar={(iso) => (i === 0 ? setPrimeira(iso) : setDatasMao((d) => ({ ...d, [i]: iso })))} />
                <input name="valores" inputMode="decimal" required aria-label={`Valor da parcela ${i + 1}`} value={valores[i]}
                  onChange={(e) => setValoresMao((v) => ({ ...v, [i]: e.target.value }))}
                  className={`${inputCls} ${valoresMao[i] !== undefined ? "bg-amber-50" : ""}`} />
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-2">
              <p className={`text-sm font-medium ${diferenca === 0 ? "text-green-800" : "text-red-700"}`} role={diferenca === 0 ? undefined : "alert"}>
                {diferenca === 0 ? `✓ Soma das parcelas: R$ ${num(somaCentavos / 100)} (bate com o total)`
                  : `Soma das parcelas: R$ ${num(somaCentavos / 100)}. ${diferenca > 0 ? `Faltam R$ ${num(diferenca / 100)}` : `Passou R$ ${num(-diferenca / 100)}`} para fechar o total de R$ ${num(totalCentavos / 100)}.`}
              </p>
              {(Object.keys(datasMao).length > 0 || Object.keys(valoresMao).length > 0) && (
                <button type="button" onClick={refazer} className="rounded-lg border border-stone-300 px-3 py-2 text-sm hover:bg-stone-50">Desfazer mudanças e dividir igual</button>
              )}
            </div>
          </fieldset>
        )}
        {quantidade === 1 && <><input type="hidden" name="datas" value={datas[0]} /><input type="hidden" name="valores" value={total} /></>}
        <input type="hidden" name="soma_valores" value={somaCentavos} />
      </>}
      {quantidade > 1 ? (
        <p className="text-sm text-stone-600 sm:col-span-2">Se alguma parcela já foi paga, marque “Pagar” nela depois de lançar.</p>
      ) : (
        <label className="flex min-h-11 items-center gap-2 sm:col-span-2">
          <input type="checkbox" name="pago" defaultChecked={boleto?.pago} className="size-5" /> Já está pago
        </label>
      )}
      <Enviar>{boleto ? "Salvar boleto" : inicial ? "Confirmar e salvar" : quantidade > 1 ? `Lançar ${quantidade} parcelas` : "Lançar boleto"}</Enviar>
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
