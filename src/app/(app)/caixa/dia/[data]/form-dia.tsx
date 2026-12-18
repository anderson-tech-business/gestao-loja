"use client";

import { useState } from "react";
import { Enviar, Formulario } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { totaisDia } from "@/lib/calculos";
import { brl, lerValor, num } from "@/lib/formato";
import { salvarDia } from "../../actions";

type Grupo = { titulo: string; ajuda?: string; campos: [string, string][] };

// Mesma ordem em que o caixa é fechado: vendas, fiado, o que saiu da gaveta e a conferência com o sistema.
const GRUPOS: Grupo[] = [
  { titulo: "Vendas do dia", campos: [["dinheiro", "Dinheiro"], ["cartao", "Cartão"], ["pix", "Pix"]] },
  { titulo: "Fiado", campos: [["fiado", "Vendido fiado"], ["pg_fiado", "Fiado recebido"]] },
  { titulo: "Saiu da gaveta", campos: [["saida", "Saída (pagamentos)"], ["sangria", "Sangria"]] },
  {
    titulo: "Conferência",
    ajuda: "Sistema: total de vendas que o sistema da loja registrou. Conferência = vendas do dia − sistema (o ideal é perto de zero).",
    campos: [["sistema", "Sistema"], ["abertura", "Abertura (troco inicial)"]],
  },
];
const CAMPOS = GRUPOS.flatMap((g) => g.campos);

/** `cego`: quem só lança o caixa não vê totais nem conferência, e a data pode ser escolhida. */
export function FormDia({ data, valores, cego = false, registrado }: { data: string; registrado?: Record<string, string>; valores: Record<string, number | string | null>; cego?: boolean }) {
  const [v, setV] = useState<Record<string, string>>(() =>
    Object.fromEntries(CAMPOS.map(([k]) => [k, valores[k] != null && Number(valores[k]) !== 0 ? num(Number(valores[k])) : ""])));
  const n = (k: string) => lerValor(v[k]) ?? 0;
  const t = totaisDia({ data, dinheiro: n("dinheiro"), cartao: n("cartao"), pix: n("pix"), saida: n("saida"), sistema: n("sistema"), pg_fiado: n("pg_fiado"), sangria: n("sangria") });
  const diferente = Math.abs(t.conferencia) > 5 && n("sistema") > 0;
  return (
    <Formulario acao={salvarDia} limparAoSalvar={cego} aoSalvar={cego ? () => setV(Object.fromEntries(CAMPOS.map(([k]) => [k, ""]))) : undefined} className="gap-5">
      {cego ? (
        <Campo rotulo="Data do caixa"><input type="date" name="data" defaultValue={data} required className={inputCls} /></Campo>
      ) : <input type="hidden" name="data" value={data} />}
      {registrado && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-50 p-3 text-sm">
          <span className="text-stone-700">Registrado aqui neste dia: {[registrado.sistema && `vendas à vista R$ ${registrado.sistema}`, registrado.fiado && `vendido fiado R$ ${registrado.fiado}`, registrado.pg_fiado && `fiado recebido R$ ${registrado.pg_fiado}`].filter(Boolean).join(" · ")}</span>
          <button type="button" onClick={() => setV({ ...v, ...registrado })} className="min-h-10 rounded-lg border border-stone-300 bg-white px-3 font-medium hover:bg-stone-50">Usar estes valores</button>
        </div>
      )}
      {GRUPOS.map((g) => (
        <fieldset key={g.titulo} className="grid gap-2">
          <legend className="mb-1 text-sm font-semibold text-stone-800">{g.titulo}</legend>
          {g.ajuda && <p className="-mt-1 text-xs text-stone-600">{g.ajuda}</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {g.campos.map(([k, rotulo]) => (
              <Campo key={k} rotulo={rotulo}>
                <input name={k} inputMode="decimal" enterKeyHint="next" autoComplete="off" value={v[k]}
                  onChange={(e) => setV({ ...v, [k]: e.target.value })} className={inputCls} />
              </Campo>
            ))}
          </div>
        </fieldset>
      ))}
      <Campo rotulo="Observação">
        <input name="observacao" defaultValue={(valores.observacao as string) ?? ""} className={inputCls} />
      </Campo>
      <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] -mx-4 grid gap-2 border-t border-stone-200 bg-white/95 px-4 pt-3 pb-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        {!cego && <div className="grid grid-cols-3 gap-2 rounded-lg bg-stone-50 p-3 text-sm" aria-live="polite">
          <div><p className="text-xs text-stone-600">Vendas do dia</p><p className="font-semibold tabular-nums">{brl(t.totalDia)}</p></div>
          <div><p className="text-xs text-stone-600">Entrada (+ fiado)</p><p className="font-semibold tabular-nums">{brl(t.totalEntrada)}</p></div>
          <div><p className="text-xs text-stone-600">Conferência</p><p className={`font-semibold tabular-nums ${diferente ? "text-amber-700" : ""}`}>{brl(t.conferencia)}</p></div>
        </div>}
        <Enviar className="min-h-11">Salvar caixa do dia</Enviar>
      </div>
    </Formulario>
  );
}
