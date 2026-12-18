import Link from "next/link";
import { Cartao, Kpi, Kpis, Titulo, Vazio, cn, inputCls } from "@/components/ui";
import { soma } from "@/lib/calculos";
import { FUSO, brl, dataBR, dataParam, hojeISO, limitesMes, nomeMes, plural, qtd } from "@/lib/formato";
import { meuPerfil, pode } from "@/lib/permissoes";
import { exigirUsuario } from "@/lib/supabase/server";
import { Balcao } from "./balcao";

export const metadata = { title: "Vendas — Gestão da Loja" };

type Venda = { id: number; criado_em: string; cliente_nome: string | null; total: number; dinheiro: number; cartao: number; pix: number; fiado: number; cancelada_em: string | null };
const FORMAS = [["dinheiro", "Dinheiro"], ["cartao", "Cartão"], ["pix", "Pix"], ["fiado", "Fiado"]] as const;

export default async function VendasPage({ searchParams }: PageProps<"/vendas">) {
  const perfil = await meuPerfil();
  const veTudo = pode(perfil, "vendas");
  const hoje = hojeISO();
  const dia = veTudo ? dataParam((await searchParams).dia, hoje) : hoje;
  const { sb } = await exigirUsuario();
  // Quem só vende recebe apenas as próprias vendas de hoje (regra do banco).
  const { data } = await sb.from("vendas").select("id, criado_em, cliente_nome, total, dinheiro, cartao, pix, fiado, cancelada_em")
    .eq("data", dia).order("id", { ascending: false }).limit(1000).returns<Venda[]>();
  const vendas = data ?? [];
  const validas = vendas.filter((v) => !v.cancelada_em);
  const total = soma(validas, (v) => Number(v.total));

  const { inicio, fim } = limitesMes(dia.slice(0, 7));
  const { data: itens } = veTudo ? await sb.from("venda_itens").select("descricao, unidade, quantidade, total, vendas!inner(data, cancelada_em)")
    .gte("vendas.data", inicio).lte("vendas.data", fim).is("vendas.cancelada_em", null).order("id", { ascending: false }).limit(1000) : { data: null };
  const mais = new Map<string, { nome: string; unidade: string; quantidade: number; total: number }>();
  for (const i of itens ?? []) {
    const m = mais.get(i.descricao) ?? { nome: i.descricao, unidade: i.unidade, quantidade: 0, total: 0 };
    m.quantidade += Number(i.quantidade); m.total += Number(i.total);
    mais.set(i.descricao, m);
  }
  const campeoes = [...mais.values()].sort((a, b) => b.total - a.total).slice(0, 10);
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });

  return (
    <>
      <Titulo>Vendas</Titulo>
      {pode(perfil, "vendas", "lancar") && <Balcao podeLiberarLimite={pode(perfil, "vendas", "editar")} />}

      <Cartao titulo={veTudo ? `Vendas de ${dataBR(dia)}` : "Minhas vendas de hoje"} acao={veTudo && (
        <form className="flex gap-2">
          <input key={dia} type="date" name="dia" defaultValue={dia} max={hoje} aria-label="Dia" className={cn(inputCls, "w-40")} />
          <button className="min-h-10 rounded-lg bg-stone-800 px-4 text-sm font-medium text-white">Ver</button>
        </form>
      )}>
        {veTudo && validas.length > 0 && (
          <div className="mb-4">
            <Kpis>
              <Kpi rotulo="Total vendido" valor={brl(total)} detalhe={plural(validas.length, "venda")} tom="pos" />
              <Kpi rotulo="Média por venda" valor={brl(total / validas.length)} />
              {FORMAS.map(([f, rotulo]) => <Kpi key={f} rotulo={rotulo} valor={brl(soma(validas, (v) => Number(v[f])))} tom={f === "fiado" ? "receber" : undefined} />)}
            </Kpis>
          </div>
        )}
        {vendas.length === 0 ? <Vazio>Nenhuma venda neste dia.</Vazio> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {vendas.map((v) => (
              <li key={v.id}>
                <Link href={`/vendas/${v.id}`} className="-mx-2 flex min-h-12 items-center justify-between gap-3 rounded-lg px-2 hover:bg-stone-50">
                  <span>
                    <span className="font-medium">nº {v.id}</span> · {hora.format(new Date(v.criado_em))}{v.cliente_nome && ` · ${v.cliente_nome}`}
                    <span className="block text-xs text-stone-600">{v.cancelada_em ? <span className="font-semibold text-red-700">cancelada</span> : FORMAS.filter(([f]) => Number(v[f]) > 0).map(([, r]) => r.toLowerCase()).join(" + ")}</span>
                  </span>
                  <span className={cn("font-semibold tabular-nums", v.cancelada_em && "text-stone-500 line-through")}>{brl(v.total)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      {campeoes.length > 0 && (
        <Cartao titulo={`Mais vendidos · ${nomeMes(dia.slice(0, 7))}`}>
          <ol className="divide-y divide-stone-100 text-sm">
            {campeoes.map((c) => (
              <li key={c.nome} className="flex justify-between gap-3 py-2"><span>{c.nome} <span className="text-xs text-stone-600">· {qtd(c.quantidade)} {c.unidade}</span></span><span className="font-semibold tabular-nums">{brl(c.total)}</span></li>
            ))}
          </ol>
          {(itens?.length ?? 0) >= 1000 && <p className="mt-2 text-xs text-stone-600">Com base nos últimos 1.000 itens vendidos no mês.</p>}
        </Cartao>
      )}
    </>
  );
}
