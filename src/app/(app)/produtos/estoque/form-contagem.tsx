"use client";

import { Enviar, Formulario } from "@/components/formulario";
import { inputCls } from "@/components/ui";
import { salvarContagem } from "./actions";

type Linha = { id: number; nome: string; categoria: string; unidade: string; contado: string; minimo: string };

export function FormContagem({ produtos }: { produtos: Linha[] }) {
  return (
    <Formulario acao={salvarContagem} limparAoSalvar={false} emAviso>
      <ul className="divide-y divide-stone-100">
        {produtos.map((p) => (
          <li key={p.id} className="grid grid-cols-2 items-end gap-2 py-2 text-sm sm:grid-cols-[1fr_9rem_9rem]">
            <span className="col-span-2 self-center sm:col-span-1"><span className="font-medium">{p.nome}</span><span className="block text-xs text-stone-600">{p.categoria} · {p.unidade}</span></span>
            {/* O valor de antes vai junto: só o que a pessoa mudou é gravado, para não apagar uma venda feita durante a contagem. */}
            {(["contado", "minimo"] as const).map((c) => (
              <label key={c} className="grid gap-1 text-xs text-stone-600">{c === "contado" ? "Tem agora" : "Mínimo"}
                <input name={`${c}_${p.id}`} inputMode="decimal" autoComplete="off" defaultValue={p[c]} placeholder={c === "contado" ? "sem contagem" : "—"} className={inputCls} />
                <input type="hidden" name={`antes_${c}_${p.id}`} value={p[c]} />
              </label>
            ))}
          </li>
        ))}
      </ul>
      <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] -mx-4 border-t border-stone-200 bg-white/95 p-3 backdrop-blur sm:bottom-0"><Enviar className="min-h-11 w-full sm:w-auto">Salvar contagem desta página</Enviar></div>
    </Formulario>
  );
}
