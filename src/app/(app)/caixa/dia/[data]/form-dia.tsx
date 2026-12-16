"use client";

import { useState } from "react";
import { Enviar, Formulario } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { totaisDia } from "@/lib/calculos";
import { brl, lerValor, num } from "@/lib/formato";
import { salvarDia } from "../../actions";

const CAMPOS: [string, string][] = [
  ["abertura", "Abertura de caixa"], ["dinheiro", "Dinheiro"], ["cartao", "Cartão"], ["pix", "Pix"],
  ["fiado", "Fiado vendido"], ["saida", "Saída"], ["sistema", "Sistema"], ["pg_fiado", "Fiado recebido (pg. fiado)"],
  ["sangria", "Sangria"],
];

export function FormDia({ data, valores }: { data: string; valores: Record<string, number | string | null> }) {
  const [v, setV] = useState<Record<string, string>>(() =>
    Object.fromEntries(CAMPOS.map(([k]) => [k, valores[k] != null && Number(valores[k]) !== 0 ? num(Number(valores[k])) : ""])));
  const n = (k: string) => lerValor(v[k]) ?? 0;
  const t = totaisDia({ data, dinheiro: n("dinheiro"), cartao: n("cartao"), pix: n("pix"), saida: n("saida"), sistema: n("sistema"), pg_fiado: n("pg_fiado"), sangria: n("sangria") });
  return (
    <Formulario acao={salvarDia} limparAoSalvar={false}>
      <input type="hidden" name="data" value={data} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {CAMPOS.map(([k, rotulo]) => (
          <Campo key={k} rotulo={rotulo}>
            <input name={k} inputMode="decimal" placeholder="0,00" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={inputCls} />
          </Campo>
        ))}
      </div>
      <Campo rotulo="Observação">
        <input name="observacao" defaultValue={(valores.observacao as string) ?? ""} className={inputCls} />
      </Campo>
      <div className="grid grid-cols-3 gap-2 rounded-lg bg-stone-50 p-3 text-sm">
        <div><p className="text-xs text-stone-500">Total do dia</p><p className="font-semibold tabular-nums">{brl(t.totalDia)}</p></div>
        <div><p className="text-xs text-stone-500">Total entrada</p><p className="font-semibold tabular-nums">{brl(t.totalEntrada)}</p></div>
        <div><p className="text-xs text-stone-500">Conferência</p><p className={`font-semibold tabular-nums ${Math.abs(t.conferencia) > 5 ? "text-amber-700" : ""}`}>{brl(t.conferencia)}</p></div>
      </div>
      <Enviar>Salvar caixa do dia</Enviar>
    </Formulario>
  );
}
