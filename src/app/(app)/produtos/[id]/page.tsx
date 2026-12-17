import Link from "next/link";
import { notFound } from "next/navigation";
import { BotaoAcao } from "@/components/formulario";
import { Abrir, Cartao, Kpi, Kpis, Titulo, Vazio } from "@/components/ui";
import { intervalosCompras, lucroLiquido, margem } from "@/lib/calculos";
import { brl, dataBR, dec, diasEntre, hojeISO, num, plural } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";
import { excluirCompra } from "../actions";
import { FormCompra, FormProduto } from "../forms";

export default async function ProdutoPage({ params }: PageProps<"/produtos/[id]">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sb } = await exigirUsuario();
  const [{ data: produto }, { data: compras }, { data: categorias }, { data: cfg }] = await Promise.all([
    sb.from("produtos").select("id, nome, categoria_id, categorias(nome)").eq("id", id).maybeSingle(),
    sb.from("compras_produto").select("id, data, preco_compra, preco_venda, quantidade").eq("produto_id", id).order("data").order("id"),
    sb.from("categorias").select("id, nome").order("nome"),
    sb.from("configuracoes").select("valor").eq("chave", "aliquota_imposto").maybeSingle(),
  ]);
  if (!produto) notFound();
  const aliquota = Number(cfg?.valor ?? 0.08);
  const lista = (compras ?? []).map((c) => ({ ...c, preco_compra: Number(c.preco_compra), preco_venda: Number(c.preco_venda), quantidade: Number(c.quantidade) }));
  const iv = intervalosCompras(lista.map((c) => c.data));
  const ultima = lista.at(-1);
  const hoje = hojeISO();
  const categoria = (produto.categorias as unknown as { nome: string } | null)?.nome;

  return (
    <>
      <Titulo acao={<Link href={`/produtos?cat=${produto.categoria_id}`} className="text-sm text-stone-500">‹ {categoria}</Link>}>{produto.nome}</Titulo>
      {ultima ? (
        <Kpis>
          <Kpi rotulo="Última compra / venda" valor={`${num(ultima.preco_compra)} / ${num(ultima.preco_venda)}`} detalhe={`${dataBR(ultima.data)} · ${dec(ultima.quantidade)} un.`} />
          <Kpi rotulo={`Lucro líquido (−${dec(aliquota * 100)}%)`} valor={brl(lucroLiquido(ultima.preco_compra, ultima.preco_venda, aliquota))}
            detalhe={`margem ${dec(margem(ultima.preco_compra, ultima.preco_venda, aliquota))}%`}
            tom={lucroLiquido(ultima.preco_compra, ultima.preco_venda, aliquota) < 0 ? "neg" : "pos"} />
          <Kpi rotulo="Dias entre compras" valor={iv.ultimo != null ? `${iv.ultimo} dias` : "—"} detalhe={iv.media != null ? `média ${dec(iv.media)} dias` : "só uma compra"} />
          <Kpi rotulo="Desde a última compra" valor={`${diasEntre(ultima.data, hoje)} dias`} detalhe={plural(lista.length, "compra")} />
        </Kpis>
      ) : <Cartao><Vazio>Este produto ainda não tem compras.</Vazio></Cartao>}

      <Abrir rotulo="+ Lançar nova compra" aberto={!ultima}><FormCompra produtoId={id} hoje={hoje} /></Abrir>

      <Cartao titulo="Histórico de compras">
        {lista.length === 0 ? <Vazio>Sem compras.</Vazio> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {[...lista].reverse().map((c) => {
              const i = lista.indexOf(c);
              const dias = i > 0 ? diasEntre(lista[i - 1].data, c.data) : null;
              const liq = lucroLiquido(c.preco_compra, c.preco_venda, aliquota);
              return (
                <li key={c.id} className="py-2">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>{dataBR(c.data)}{dias != null && <span className="text-xs text-stone-500"> · {dias} dias após a anterior</span>}</span>
                    <span className="flex gap-3 text-xs tabular-nums">
                      <span>compra <b>{num(c.preco_compra)}</b></span><span>venda <b>{num(c.preco_venda)}</b></span>
                      <span>qtd <b>{dec(c.quantidade)}</b></span>
                      <span className={liq < 0 ? "text-red-700" : "text-emerald-700"}>lucro <b>{num(liq)}</b> ({dec(margem(c.preco_compra, c.preco_venda, aliquota))}%)</span>
                    </span>
                  </div>
                  <details className="mt-1">
                    <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm text-emerald-800">Editar</summary>
                    <div className="mt-2 grid gap-2">
                      <FormCompra produtoId={id} hoje={hoje} compra={c} />
                      <div><BotaoAcao acao={excluirCompra} campos={{ id: c.id }} variante="perigo" confirmar="Excluir esta compra?">Excluir compra</BotaoAcao></div>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>

      <Abrir rotulo="Editar produto"><FormProduto produto={produto} categorias={categorias ?? []} /></Abrir>
    </>
  );
}
