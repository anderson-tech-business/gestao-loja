"use client";

import { Enviar, Formulario } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { brl, nomeMes, num } from "@/lib/formato";
import { editarFiado, juntarClientes, registrarPagamento, salvarContato } from "../../actions";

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

export function FormContato({ cliente }: { cliente: { id: number; nome: string; telefone: string; limite: string } }) {
  return (
    <Formulario acao={salvarContato} limparAoSalvar={false} className="sm:grid-cols-4">
      <input type="hidden" name="id" value={cliente.id} />
      <Campo rotulo="Nome"><input name="nome" defaultValue={cliente.nome} required maxLength={120} className={inputCls} /></Campo>
      <Campo rotulo="WhatsApp (com DDD)"><input name="telefone" type="tel" defaultValue={cliente.telefone} placeholder="(84) 99999-0000" className={inputCls} /></Campo>
      <Campo rotulo="Limite de fiado (vazio = sem limite)"><input name="limite" inputMode="decimal" defaultValue={cliente.limite} className={inputCls} /></Campo>
      <div className="flex items-end"><Enviar className="w-full">Salvar cadastro</Enviar></div>
    </Formulario>
  );
}

export function FormJuntar({ destino, nome, nomes }: { destino: number; nome: string; nomes: string[] }) {
  return (
    <Formulario acao={juntarClientes}>
      <input type="hidden" name="destino" value={destino} />
      <p className="text-sm text-stone-700">Os fiados, pagamentos e vendas do outro cadastro passam para <b>{nome}</b>, e o outro deixa de existir.</p>
      <Campo rotulo="Cadastro repetido"><input name="origem_nome" list="clientes-juntar" required autoComplete="off" className={inputCls} /></Campo>
      <datalist id="clientes-juntar">{nomes.map((n) => <option key={n} value={n} />)}</datalist>
      <Enviar variante="perigo" confirmar={`Juntar o cadastro escolhido a ${nome}? Não dá para separar depois.`}>Juntar cadastros</Enviar>
    </Formulario>
  );
}
