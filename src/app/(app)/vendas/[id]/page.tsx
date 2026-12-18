import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { Enviar, Formulario } from "@/components/formulario";
import { Abrir, Campo, Cartao, Titulo, Voltar, inputCls } from "@/components/ui";
import { FUSO, brl, dataBR, linkWhatsApp, num, qtd } from "@/lib/formato";
import { meuPerfil, pode } from "@/lib/permissoes";
import { exigirUsuario } from "@/lib/supabase/server";
import { cancelarVenda } from "../actions";
import { BotaoImprimir } from "./imprimir";

export const metadata = { title: "Comprovante — Gestão da Loja" };

export default async function VendaPage({ params }: PageProps<"/vendas/[id]">) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const perfil = await meuPerfil();
  const { sb } = await exigirUsuario();
  const [{ data: v }, { data: itens }] = await Promise.all([
    sb.from("vendas").select("*").eq("id", id).maybeSingle(),
    sb.from("venda_itens").select("id, descricao, unidade, quantidade, preco_unitario, total, custo_unitario").eq("venda_id", id).order("id"),
  ]);
  if (!v) notFound();
  const { data: cliente } = v.cliente_id ? await sb.from("clientes").select("telefone").eq("id", v.cliente_id).maybeSingle() : { data: null };
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(new Date(v.criado_em));
  const formas = ([["dinheiro", "Dinheiro"], ["cartao", "Cartão"], ["pix", "Pix"], ["fiado", "Fiado"]] as const).filter(([f]) => Number(v[f]) > 0);
  // Lucro só para quem também vê Produtos, e só quando todos os itens têm custo conhecido.
  const custos = (itens ?? []).map((i) => (i.custo_unitario === null ? null : Number(i.custo_unitario) * Number(i.quantidade)));
  const lucro = pode(perfil, "produtos") && custos.every((c) => c !== null) ? Number(v.total) - custos.reduce<number>((a, c) => a + (c ?? 0), 0) : null;
  const mensagem = [`Comprovante da venda nº ${v.id} · ${dataBR(v.data)} ${hora}`,
    ...(itens ?? []).map((i) => `${qtd(i.quantidade)} ${i.unidade} ${i.descricao}: ${brl(i.total)}`),
    ...(Number(v.desconto) > 0 ? [`Desconto: ${brl(v.desconto)}`] : []),
    `Total: ${brl(v.total)} (${formas.map(([f, r]) => `${r} ${brl(v[f])}`).join(" + ")})`, "Não é documento fiscal."].join("\n");

  return (
    <>
      <div className="print:hidden"><Titulo acao={<Voltar href={`/vendas?dia=${v.data}`} />}>Venda nº {v.id}</Titulo></div>
      {v.cancelada_em && (
        <p role="status" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <b>Venda cancelada</b> em {dataBR(new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date(v.cancelada_em)))}{v.motivo_cancelamento && `: ${v.motivo_cancelamento}`}.
        </p>
      )}
      <div className="max-w-xl print:max-w-none">
        <Cartao titulo="Comprovante">
          <p className="text-sm text-stone-700">Venda nº {v.id} · {dataBR(v.data)} às {hora}{v.cliente_nome && <> · <b>{v.cliente_nome}</b></>}</p>
          <table className="mt-3 w-full text-sm">
            <thead className="border-b border-stone-300 text-left text-xs text-stone-600"><tr><th className="py-2">Item</th><th className="n">Qtd.</th><th className="n">Preço</th><th className="n">Total</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {(itens ?? []).map((i) => (
                <tr key={i.id}><td className="py-2 pr-2">{i.descricao}</td><td className="n whitespace-nowrap">{qtd(i.quantidade)} {i.unidade}</td><td className="n">{num(i.preco_unitario)}</td><td className="n">{num(i.total)}</td></tr>
              ))}
            </tbody>
          </table>
          <dl className="mt-3 grid gap-1 border-t border-stone-300 pt-3 text-sm">
            {Number(v.desconto) > 0 && <><Linha r="Subtotal" v={brl(v.subtotal)} /><Linha r="Desconto" v={`− ${brl(v.desconto)}`} /></>}
            <Linha r={<b className="text-lg">Total</b>} v={<b className="text-lg">{brl(v.total)}</b>} />
            {formas.map(([f, r]) => <Linha key={f} r={r} v={brl(v[f])} />)}
          </dl>
          {v.observacao && <p className="mt-2 text-sm text-stone-600">Obs.: {v.observacao}</p>}
          <p className="mt-3 text-xs text-stone-600">Comprovante simples de controle da loja. Não é documento fiscal.</p>
          {lucro !== null && !v.cancelada_em && <p className="mt-2 text-xs text-stone-600 print:hidden">Sobra sobre o custo: {brl(lucro)} (pelo último custo de cada item; não aparece na impressão).</p>}
        </Cartao>
      </div>
      {!v.cancelada_em && (
        <div className="flex flex-wrap gap-2 print:hidden">
          <BotaoImprimir />
          <a href={linkWhatsApp(cliente?.telefone, mensagem)} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium hover:bg-stone-50">Enviar pelo WhatsApp</a>
        </div>
      )}
      {!v.cancelada_em && pode(perfil, "vendas", "editar") && (
        <div className="max-w-xl print:hidden">
          <Abrir rotulo="Cancelar esta venda">
            <Formulario acao={cancelarVenda}>
              <input type="hidden" name="id" value={v.id} />
              <p className="text-sm text-stone-700">Os produtos voltam ao estoque{Number(v.fiado) > 0 && ` e o fiado de ${brl(v.fiado)} sai da conta do cliente`}. A venda continua na lista, marcada como cancelada.</p>
              <Campo rotulo="Motivo"><input name="motivo" required minLength={3} maxLength={200} placeholder="ex.: cliente devolveu" className={inputCls} /></Campo>
              <Enviar variante="perigo" confirmar={`Cancelar a venda nº ${v.id} de ${brl(v.total)}? Isso não pode ser desfeito.`}>Cancelar venda</Enviar>
            </Formulario>
          </Abrir>
        </div>
      )}
    </>
  );
}

function Linha({ r, v }: { r: ReactNode; v: ReactNode }) {
  return <div className="flex justify-between gap-3"><dt>{r}</dt><dd className="tabular-nums">{v}</dd></div>;
}
