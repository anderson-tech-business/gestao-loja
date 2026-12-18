import Link from "next/link";
import { notFound } from "next/navigation";
import { BotaoAcao } from "@/components/formulario";
import { Abrir, Cartao, Kpi, Kpis, Titulo, Vazio } from "@/components/ui";
import { intervalosCompras, lucroLiquido, margem } from "@/lib/calculos";
import { brl, custo, dataBR, dec, diasEntre, hojeISO, num, plural } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";
import { excluirCompra } from "../actions";
import { FormCompra, FormProduto } from "../forms";
import { COR } from "../../analises/cores";
import { Linhas } from "../../analises/graficos";

export default async function ProdutoPage({ params }: PageProps<"/produtos/[id]">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sb } = await exigirUsuario();
  const [{ data: produto }, { data: compras }, { data: categorias }, { data: cfg }] = await Promise.all([
    sb.from("produtos").select("id, nome, categoria_id, codigo, unidade, fornecedor, estoque_atual, estoque_minimo, observacao, ativo, categorias(nome)").eq("id", id).maybeSingle(),
    sb.from("compras_produto").select("id, data, preco_compra, preco_venda, quantidade, soma_estoque").eq("produto_id", id).order("data").order("id"),
    sb.from("categorias").select("id, nome").order("nome"),
    sb.from("configuracoes").select("valor").eq("chave", "aliquota_imposto").maybeSingle(),
  ]);
  const [{ data: daCategoria }, { data: fornecs }] = await Promise.all([
    produto ? sb.from("v_produto_ultima_compra").select("produto_id, margem_pct, dias_ultimo_intervalo, media_dias_entre_compras").eq("categoria_id", produto.categoria_id) : Promise.resolve({ data: [] }),
    sb.from("produtos").select("fornecedor").not("fornecedor", "is", null).limit(1000),
  ]);
  if (!produto) notFound();
  const aliquota = Number(cfg?.valor ?? 0.08);
  const lista = (compras ?? []).map((c) => ({ ...c, preco_compra: Number(c.preco_compra), preco_venda: Number(c.preco_venda), quantidade: Number(c.quantidade) }));
  const iv = intervalosCompras(lista.map((c) => c.data));
  const ultima = lista.at(-1);
  const hoje = hojeISO();
  const categoria = (produto.categorias as unknown as { nome: string } | null)?.nome;
  const fornecedores = [...new Set((fornecs ?? []).map((f) => f.fornecedor as string))].sort();
  // Comparação com a categoria: margem média e posição do produto.
  const margens = (daCategoria ?? []).map((c) => Number(c.margem_pct)).filter((n) => Number.isFinite(n));
  const margemCat = margens.length ? margens.reduce((a, b) => a + b, 0) / margens.length : null;
  const margemProd = ultima ? margem(ultima.preco_compra, ultima.preco_venda, aliquota) : null;
  const posicao = margemProd != null ? margens.filter((m) => m > margemProd).length + 1 : null;
  const primeira = lista[0];
  const aumentoCusto = primeira && ultima && primeira.preco_compra > 0 && lista.length > 1 ? (ultima.preco_compra / primeira.preco_compra - 1) * 100 : null;
  const gastoTotal = lista.reduce((a, c) => a + c.preco_compra * c.quantidade, 0);
  const qtdTotal = lista.reduce((a, c) => a + c.quantidade, 0);
  const estoqueBaixo = produto.estoque_atual != null && produto.estoque_minimo != null && Number(produto.estoque_atual) <= Number(produto.estoque_minimo);
  const serie = lista.map((c) => ({ rotulo: dataBR(c.data).slice(0, 5) + "/" + c.data.slice(2, 4), custo: c.preco_compra, venda: c.preco_venda }));

  return (
    <>
      <Titulo acao={<Link href={`/produtos?cat=${produto.categoria_id}`} className="text-sm text-stone-600">‹ {categoria}</Link>}>{produto.nome}</Titulo>
      {ultima ? (
        <Kpis>
          <Kpi rotulo="Última compra / venda" valor={`${custo(ultima.preco_compra)} / ${num(ultima.preco_venda)}`} detalhe={`${dataBR(ultima.data)} · ${dec(ultima.quantidade)} un.`} />
          <Kpi rotulo={`Lucro líquido (−${dec(aliquota * 100)}%)`} valor={brl(lucroLiquido(ultima.preco_compra, ultima.preco_venda, aliquota))}
            detalhe={`margem ${dec(margem(ultima.preco_compra, ultima.preco_venda, aliquota))}%`}
            tom={lucroLiquido(ultima.preco_compra, ultima.preco_venda, aliquota) < 0 ? "neg" : "pos"} />
          <Kpi rotulo="Dias entre compras" valor={iv.ultimo != null ? `${iv.ultimo} dias` : "—"} detalhe={iv.media != null ? `média ${dec(iv.media)} dias` : "só uma compra"} />
          <Kpi rotulo="Desde a última compra" valor={`${diasEntre(ultima.data, hoje)} dias`} detalhe={plural(lista.length, "compra")} />
        </Kpis>
      ) : <Cartao><Vazio>Este produto ainda não tem compras.</Vazio></Cartao>}

      <div className="grid gap-4 lg:grid-cols-3">
        <Cartao titulo="Cadastro">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            <dt className="text-stone-600">Código</dt><dd>{produto.codigo ?? "—"}</dd>
            <dt className="text-stone-600">Unidade</dt><dd>{produto.unidade}</dd>
            <dt className="text-stone-600">Fornecedor</dt><dd>{produto.fornecedor ?? "—"}</dd>
            <dt className="text-stone-600">Estoque</dt>
            <dd className={estoqueBaixo ? "font-semibold text-red-700" : ""}>
              {produto.estoque_atual != null ? `${dec(Number(produto.estoque_atual))} ${produto.unidade}` : "—"}
              {produto.estoque_minimo != null && <span className="text-stone-600"> (mín. {dec(Number(produto.estoque_minimo))})</span>}
              {estoqueBaixo && " ⚠ repor"}
            </dd>
            <dt className="text-stone-600">Situação</dt><dd>{produto.ativo ? "Ativo" : "Inativo"}</dd>
          </dl>
          {produto.observacao && <p className="mt-2 text-sm text-stone-600">{produto.observacao}</p>}
        </Cartao>
        <Cartao titulo="Comparado à categoria">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            <dt className="text-stone-600">Margem do produto</dt><dd className="font-semibold">{margemProd != null ? `${dec(margemProd)}%` : "—"}</dd>
            <dt className="text-stone-600">Média da categoria</dt><dd>{margemCat != null ? `${dec(margemCat)}%` : "—"}</dd>
            <dt className="text-stone-600">Posição na categoria</dt><dd>{posicao ? `${posicao}º de ${margens.length} em margem` : "—"}</dd>
          </dl>
          {margemProd != null && margemCat != null && (
            <p className="mt-2 text-sm">{margemProd >= margemCat ? "▲ Margem acima da média da categoria." : "▼ Margem abaixo da média da categoria: vale rever o preço de venda."}</p>
          )}
        </Cartao>
        <Cartao titulo="Histórico resumido">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            <dt className="text-stone-600">Total gasto</dt><dd>{brl(gastoTotal)}</dd>
            <dt className="text-stone-600">Quantidade comprada</dt><dd>{dec(qtdTotal)} {produto.unidade}</dd>
            <dt className="text-stone-600">Custo médio</dt><dd>{qtdTotal > 0 ? brl(gastoTotal / qtdTotal) : "—"}</dd>
            <dt className="text-stone-600">Custo: 1ª → última</dt>
            <dd className={aumentoCusto != null && aumentoCusto > 0 ? "text-red-700" : ""}>{aumentoCusto != null ? `${aumentoCusto > 0 ? "▲ +" : "▼ "}${dec(aumentoCusto)}%` : "—"}</dd>
          </dl>
        </Cartao>
      </div>

      {lista.length > 1 && (
        <Cartao titulo="Preço de compra × preço de venda ao longo do tempo">
          <Linhas altura={340} dados={serie} series={[
            { chave: "venda", nome: "Preço de venda", cor: COR.s1 },
            { chave: "custo", nome: "Preço de compra", cor: COR.s2 },
          ]} />
          <p className="mt-2 text-xs text-stone-600">A distância entre as linhas é o que sobra por unidade (antes do imposto).</p>
        </Cartao>
      )}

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
                    <span>{dataBR(c.data)}{dias != null && <span className="text-xs text-stone-600"> · {dias} dias após a anterior</span>}</span>
                    <span className="flex gap-3 text-xs tabular-nums">
                      <span>compra <b>{custo(c.preco_compra)}</b></span><span>venda <b>{num(c.preco_venda)}</b></span>
                      <span>qtd <b>{dec(c.quantidade)}</b></span>
                      <span className={liq < 0 ? "text-red-700" : "text-emerald-700"}>lucro <b>{num(liq)}</b> ({dec(margem(c.preco_compra, c.preco_venda, aliquota))}%)</span>
                    </span>
                  </div>
                  <details className="mt-1">
                    <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm text-marca-800">Editar</summary>
                    <div className="mt-2 grid gap-2">
                      <FormCompra produtoId={id} hoje={hoje} compra={c} />
                      <div><BotaoAcao acao={excluirCompra} campos={{ id: c.id }} variante="perigo" confirmar={c.soma_estoque ? `Excluir esta compra? ${dec(c.quantidade)} ${produto.unidade} saem do estoque.` : "Excluir esta compra?"}>Excluir compra</BotaoAcao></div>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>

      <Abrir rotulo="Editar cadastro do produto"><FormProduto categorias={categorias ?? []} fornecedores={fornecedores}
        produto={{ ...produto, estoque_atual: produto.estoque_atual == null ? null : Number(produto.estoque_atual), estoque_minimo: produto.estoque_minimo == null ? null : Number(produto.estoque_minimo) }} /></Abrir>
    </>
  );
}
