import { notFound } from "next/navigation";
import { BotaoAcao } from "@/components/formulario";
import { quitacaoDoMes } from "@/lib/calculos";
import { Abrir, Cartao, Kpi, Kpis, Titulo, Vazio, Voltar, corReceber } from "@/components/ui";
import { FORMAS_FIADO, brl, dataBR, hojeISO, linkWhatsApp, mensagemCobranca, nomeMes, num, plural, telefoneBR } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";
import { FormReceber } from "../../form-receber";
import { excluirFiado, excluirPagamento, quitarMes, quitarTudo } from "../../actions";
import { FormFiado } from "../../form-fiado";
import Link from "next/link";
import { FormContato, FormEditarFiado, FormJuntar, FormPagamento } from "./forms";

export default async function ClientePage({ params }: PageProps<"/fiado/cliente/[id]">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sb } = await exigirUsuario();
  const [{ data: cliente }, { data: meses }, { data: fiados }, { data: pagamentos }, { data: todos }] = await Promise.all([
    sb.from("clientes").select("id, nome, telefone, limite_fiado, ultima_cobranca").eq("id", id).maybeSingle(),
    sb.from("v_fiado_cliente_mes").select("mes_referencia, total_fiado, total_pago, saldo").eq("cliente_id", id).order("mes_referencia"),
    sb.from("fiados").select("id, data, mes_referencia, valor, produtos, venda_id").eq("cliente_id", id).order("data", { ascending: false }).order("id", { ascending: false }),
    sb.from("fiado_pagamentos").select("id, data, mes_referencia, valor, observacao, forma").eq("cliente_id", id).order("data", { ascending: false }),
    sb.from("clientes").select("nome").order("nome"),
  ]);
  if (!cliente) notFound();
  const hoje = hojeISO();
  const totalGeral = (meses ?? []).reduce((a, m) => a + Math.round(Number(m.saldo) * 100), 0) / 100;
  // Sem dívida no total, um mês ainda positivo está coberto pelo crédito de outro.
  const abertos = totalGeral > 0 ? (meses ?? []).filter((m) => Number(m.saldo) > 0) : [];

  return (
    <>
      <Titulo acao={<Voltar href="/fiado" />}>{cliente.nome}</Titulo>
      <Kpis>
        <Kpi rotulo="Total devendo" valor={brl(totalGeral)} tom={totalGeral > 0 ? "receber" : "pos"} />
        <Kpi rotulo="Meses em aberto" valor={abertos.length} />
        <Kpi rotulo="Telefone" valor={telefoneBR(cliente.telefone) || "—"} detalhe={cliente.ultima_cobranca && `cobrado em ${dataBR(cliente.ultima_cobranca)}`} />
        <Kpi rotulo="Limite de fiado" valor={cliente.limite_fiado === null ? "sem limite" : brl(cliente.limite_fiado)} tom={cliente.limite_fiado !== null && totalGeral > Number(cliente.limite_fiado) ? "alerta" : undefined} />
      </Kpis>

      {totalGeral > 0 && (
        <Cartao titulo="Receber" acao={abertos.length > 1 && (
          <BotaoAcao acao={quitarTudo} campos={{ cliente_id: id, data: hoje }} variante="primario"
            confirmar={`Quitar tudo: ${brl(totalGeral)} em ${plural(abertos.length, "mês", "meses")}?`}>Quitar tudo ({brl(totalGeral)})</BotaoAcao>
        )}>
          <FormReceber clienteId={id} data={hoje} />
          <p className="mt-2 text-xs text-stone-600">O valor abate primeiro o mês mais antigo.</p>
          <details className="mt-3"><summary className="inline-flex min-h-10 cursor-pointer items-center text-sm text-marca-800">Escolher o mês que está pagando</summary>
          <div className="mt-2"><FormPagamento clienteId={id} hoje={hoje} meses={(meses ?? []).map((m) => ({ mes: m.mes_referencia.slice(0, 7), saldo: Number(m.saldo) }))} /></div></details>
          <a href={linkWhatsApp(cliente.telefone, mensagemCobranca(cliente.nome, totalGeral, abertos[0]?.mes_referencia ?? null))} target="_blank" rel="noopener noreferrer"
            className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium hover:bg-stone-50">Cobrar pelo WhatsApp</a>
        </Cartao>
      )}

      <Cartao titulo="Por mês">
        {(meses ?? []).length === 0 ? <Vazio>Sem lançamentos.</Vazio> : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-stone-600">
              <tr><th className="py-2">Mês</th><th className="n">Fiado</th><th className="n hidden sm:table-cell">Pago</th><th className="n">Devendo</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {(meses ?? []).map((m) => (
                <tr key={m.mes_referencia}>
                  <td className="py-2">{nomeMes(m.mes_referencia)}</td>
                  <td className="n">{brl(m.total_fiado)}</td>
                  <td className="n hidden text-stone-600 sm:table-cell">{brl(m.total_pago)}</td>
                  <td className={`n font-medium ${Number(m.saldo) > 0 ? corReceber : "text-emerald-700"}`}>{brl(m.saldo)}</td>
                  <td className="pl-2 text-right">
                    {abertos.includes(m) && (
                      <BotaoAcao acao={quitarMes} campos={{ cliente_id: id, mes: m.mes_referencia, data: hoje }}
                        confirmar={`Quitar ${nomeMes(m.mes_referencia)} recebendo ${brl(quitacaoDoMes(meses ?? [], m.mes_referencia))}?${quitacaoDoMes(meses ?? [], m.mes_referencia) < Number(m.saldo) ? " O crédito de outro mês já foi descontado." : ""}`}>
                        Quitar{quitacaoDoMes(meses ?? [], m.mes_referencia) < Number(m.saldo) ? ` (${brl(quitacaoDoMes(meses ?? [], m.mes_referencia))})` : ""}</BotaoAcao>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Cartao>

      <Abrir rotulo="+ Lançar fiado para este cliente"><FormFiado clientes={[cliente.nome]} cliente={cliente.nome} hoje={hoje} /></Abrir>

      <Abrir rotulo="Cadastro: nome, telefone e limite">
        <FormContato cliente={{ id, nome: cliente.nome, telefone: telefoneBR(cliente.telefone), limite: cliente.limite_fiado === null ? "" : num(cliente.limite_fiado) }} />
      </Abrir>
      <Abrir rotulo="Juntar outro cadastro a este"><FormJuntar destino={id} nome={cliente.nome} nomes={(todos ?? []).map((c) => c.nome).filter((n) => n !== cliente.nome)} /></Abrir>

      <Cartao titulo="Lançamentos de fiado">
        {(fiados ?? []).length === 0 ? <Vazio>Nenhum fiado.</Vazio> : (
          <ul className="divide-y divide-stone-100">
            {(fiados ?? []).map((f) => (
              <li key={f.id} className="py-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>{dataBR(f.data)} · <span className="font-medium tabular-nums">{brl(f.valor)}</span>
                    {f.produtos && <span className="text-stone-600"> · {f.produtos}</span>}</span>
                  {f.venda_id ? <Link href={`/vendas/${f.venda_id}`} className="inline-flex min-h-9 items-center text-sm text-marca-800 hover:underline">venda nº {f.venda_id}</Link>
                    : <BotaoAcao acao={excluirFiado} campos={{ id: f.id }} variante="perigo" confirmar="Excluir este lançamento?">Excluir</BotaoAcao>}
                </div>
                {!f.venda_id && <details className="mt-1 text-sm">
                  <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm text-marca-800">Editar</summary>
                  <FormEditarFiado fiado={f} />
                </details>}
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      <Cartao titulo="Pagamentos">
        {(pagamentos ?? []).length === 0 ? <Vazio>Nenhum pagamento registrado.</Vazio> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {(pagamentos ?? []).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{dataBR(p.data)} · <span className="font-medium text-emerald-700">{brl(p.valor)}</span>
                  <span className="text-stone-600"> · ref. <span>{nomeMes(p.mes_referencia)}</span>{p.forma ? ` · ${FORMAS_FIADO[p.forma as keyof typeof FORMAS_FIADO]}` : ""}{p.observacao ? ` · ${p.observacao}` : ""}</span></span>
                <BotaoAcao acao={excluirPagamento} campos={{ id: p.id }} variante="perigo" confirmar="Excluir este pagamento?">Excluir</BotaoAcao>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </>
  );
}
