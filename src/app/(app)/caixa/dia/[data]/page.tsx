import { notFound } from "next/navigation";
import { BotaoAcao } from "@/components/formulario";
import { Cartao, Titulo, Voltar } from "@/components/ui";
import Link from "next/link";
import { soma } from "@/lib/calculos";
import { fiadoAReceber } from "@/lib/consultas";
import { FORMAS_FIADO, brl, dataBR, num } from "@/lib/formato";
import { meuPerfil, pode } from "@/lib/permissoes";
import { exigirUsuario } from "@/lib/supabase/server";
import { excluirPagamento } from "../../../fiado/actions";
import { FormReceber } from "../../../fiado/form-receber";
import { excluirDia } from "../../actions";
import { FormDia } from "./form-dia";

export default async function DiaPage({ params }: PageProps<"/caixa/dia/[data]">) {
  const { data } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data))) notFound();
  const { sb } = await exigirUsuario();
  const { data: dia } = await sb.from("caixa_dias")
    .select("abertura, dinheiro, cartao, pix, fiado, saida, sistema, pg_fiado, sangria, observacao")
    .eq("data", data).maybeSingle();

  const perfil = await meuPerfil();
  const veFiado = pode(perfil, "fiado");
  const [{ data: pagamentos }, { data: vendas }, devedores] = await Promise.all([
    veFiado ? sb.from("fiado_pagamentos").select("id, valor, forma, mes_referencia, clientes(id, nome)").eq("data", data).order("id") : { data: null },
    pode(perfil, "vendas") ? sb.from("vendas").select("total, fiado").eq("data", data).is("cancelada_em", null).limit(1000) : { data: null },
    pode(perfil, "fiado", "editar") ? fiadoAReceber() : null,
  ]);
  const identificado = soma(pagamentos ?? [], (p) => Number(p.valor));
  const falta = Math.round((Number(dia?.pg_fiado ?? 0) - identificado) * 100) / 100;
  // Valores registrados no sistema; a pessoa escolhe usar, nunca entram sozinhos.
  const registrado = vendas?.length || identificado > 0 ? {
    ...(vendas?.length && { sistema: num(soma(vendas, (v) => Number(v.total) - Number(v.fiado))), fiado: num(soma(vendas, (v) => Number(v.fiado))) }),
    ...(identificado > 0 && { pg_fiado: num(identificado) }),
  } : undefined;

  return (
    <>
      <Titulo acao={<Voltar href={`/caixa?mes=${data.slice(0, 7)}`} />}>
        Caixa de {dataBR(data)}
      </Titulo>
      <Cartao titulo={dia ? "Editar lançamento" : "Novo lançamento"}
        acao={dia && <BotaoAcao acao={excluirDia} campos={{ data }} variante="perigo" confirmar="Excluir o caixa deste dia?">Excluir</BotaoAcao>}>
        <FormDia data={data} registrado={registrado} valores={dia ? Object.fromEntries(Object.entries(dia).map(([k, v]) => [k, v as number | string | null])) : {}} />
      </Cartao>
      {veFiado && (
        <Cartao titulo="Quem pagou fiado neste dia">
          {dia && Math.abs(falta) >= 0.01 && (
            <p role="status" className="mb-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {falta > 0 ? <>O caixa tem {brl(dia.pg_fiado)} de fiado recebido e só {brl(identificado)} com nome. <b>Falta identificar {brl(falta)}</b>: enquanto isso, a dívida desses clientes não baixa.</>
                : <>Há {brl(identificado)} de pagamentos com nome, mas o caixa tem {brl(dia.pg_fiado)} em “Fiado recebido”. Confira o campo acima.</>}
            </p>
          )}
          {(pagamentos ?? []).length > 0 && (
            <ul className="mb-3 divide-y divide-stone-100 text-sm">
              {(pagamentos ?? []).map((p) => {
                const c = p.clientes as unknown as { id: number; nome: string } | null;
                return (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span><Link href={`/fiado/cliente/${c?.id}`} className="text-marca-800 hover:underline">{c?.nome}</Link> · <b className="tabular-nums">{brl(p.valor)}</b>{p.forma && ` · ${FORMAS_FIADO[p.forma as keyof typeof FORMAS_FIADO]}`}</span>
                    {devedores && <BotaoAcao acao={excluirPagamento} campos={{ id: p.id }} variante="perigo" confirmar="Excluir este pagamento? A dívida volta para o cliente.">Excluir</BotaoAcao>}
                  </li>
                );
              })}
            </ul>
          )}
          {devedores && <FormReceber data={data} clientes={[...devedores.clientes].sort((a, b) => a.nome.localeCompare(b.nome)).map((c) => ({ id: c.cliente_id, rotulo: `${c.nome} (deve ${brl(c.total)})` }))} sugerido={falta > 0 ? num(falta) : undefined} />}
        </Cartao>
      )}
    </>
  );
}
