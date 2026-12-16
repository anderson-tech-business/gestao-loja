"use client";

import { Enviar, Formulario } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { lancarFiado } from "./actions";

export function FormFiado({ clientes, hoje, cliente }: { clientes: string[]; hoje: string; cliente?: string }) {
  return (
    <Formulario acao={lancarFiado} className="sm:grid-cols-2">
      <Campo rotulo="Cliente (digite para buscar ou cadastrar)">
        <input name="cliente" list="lista-clientes" required defaultValue={cliente} autoComplete="off" className={inputCls} />
        <datalist id="lista-clientes">{clientes.map((c) => <option key={c} value={c} />)}</datalist>
      </Campo>
      <Campo rotulo="Valor (R$)">
        <input name="valor" inputMode="decimal" placeholder="0,00" required className={inputCls} />
      </Campo>
      <Campo rotulo="Produto(s)" className="sm:col-span-2">
        <input name="produtos" placeholder="ex.: 2 sacos de cimento, 1 torneira" className={inputCls} />
      </Campo>
      <Campo rotulo="Data">
        <input name="data" type="date" defaultValue={hoje} required className={inputCls} />
      </Campo>
      <div className="flex items-end"><Enviar className="w-full">Lançar fiado</Enviar></div>
    </Formulario>
  );
}
