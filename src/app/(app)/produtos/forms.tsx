"use client";

import { Enviar, Formulario } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { custo, dec, num, qtd } from "@/lib/formato";
import { criarProduto, renomearProduto, salvarAliquota, salvarCompra } from "./actions";

type Categoria = { id: number; nome: string };

export function FormNovoProduto({ categorias, categoriaAtual, hoje }: { categorias: Categoria[]; categoriaAtual?: number; hoje: string }) {
  return (
    <Formulario acao={criarProduto} className="sm:grid-cols-2">
      <Campo rotulo="Categoria">
        <select name="categoria_id" defaultValue={categoriaAtual ?? ""} className={inputCls}>
          <option value="">— escolha —</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </Campo>
      <Campo rotulo="…ou nova categoria"><input name="nova_categoria" className={inputCls} /></Campo>
      <Campo rotulo="Nome do produto" className="sm:col-span-2"><input name="nome" required className={inputCls} /></Campo>
      <CamposCadastro />
      <p className="text-xs text-stone-600 sm:col-span-2">Primeira compra (opcional). Ela entra no estoque; se você preencheu “Estoque atual” acima, vale o número informado.</p>
      <CamposCompra hoje={hoje} obrigatorio={false} />
      <Enviar className="sm:col-span-2">Cadastrar produto</Enviar>
    </Formulario>
  );
}

function CamposCompra({ hoje, compra, obrigatorio = true }: { hoje: string; compra?: Compra; obrigatorio?: boolean }) {
  return (
    <>
      <Campo rotulo="Preço de compra (R$)"><input name="preco_compra" inputMode="decimal" defaultValue={compra ? custo(compra.preco_compra) : ""} required={obrigatorio} className={inputCls} /></Campo>
      <Campo rotulo="Preço de venda (R$)"><input name="preco_venda" inputMode="decimal" defaultValue={compra ? num(compra.preco_venda) : ""} required={obrigatorio} className={inputCls} /></Campo>
      <Campo rotulo="Quantidade"><input name="quantidade" inputMode="decimal" defaultValue={compra ? qtd(compra.quantidade) : ""} required={obrigatorio} className={inputCls} /></Campo>
      <Campo rotulo="Data da compra"><input name="data" type="date" defaultValue={compra?.data ?? hoje} required={obrigatorio} className={inputCls} /></Campo>
    </>
  );
}

type Compra = { id: number; data: string; preco_compra: number; preco_venda: number; quantidade: number; soma_estoque: boolean };

export function FormCompra({ produtoId, hoje, compra }: { produtoId: number; hoje: string; compra?: Compra }) {
  return (
    <Formulario acao={salvarCompra} limparAoSalvar={!compra} className="grid-cols-2 sm:grid-cols-4">
      <input type="hidden" name="produto_id" value={produtoId} />
      <input type="hidden" name="id" value={compra?.id ?? ""} />
      <CamposCompra hoje={hoje} compra={compra} />
      <label className="col-span-2 flex min-h-10 items-center gap-2 text-sm sm:col-span-4">
        <input type="checkbox" name="soma_estoque" defaultChecked={compra ? compra.soma_estoque : true} className="size-5" />
        {compra ? "Esta compra conta no estoque (mudar aqui ajusta o estoque)" : "Somar ao estoque (desmarque se a mercadoria já foi contada)"}
      </label>
      <Enviar className="col-span-2 sm:col-span-4">{compra ? "Salvar compra" : "Lançar compra"}</Enviar>
    </Formulario>
  );
}

export type Cadastro = {
  codigo: string | null; unidade: string; fornecedor: string | null; estoque_atual: number | null;
  estoque_minimo: number | null; observacao: string | null; ativo: boolean;
};

/** Código, unidade, fornecedor, estoque e observação (usado no novo produto e na edição). */
function CamposCadastro({ p }: { p?: Cadastro }) {
  const q = (n: number | null | undefined) => (n == null ? "" : qtd(n));
  return (
    <>
      <Campo rotulo="Código / referência"><input name="codigo" defaultValue={p?.codigo ?? ""} maxLength={40} className={inputCls} /></Campo>
      <Campo rotulo="Unidade (UN, KG, M, SC, CX…)"><input name="unidade" defaultValue={p?.unidade ?? "UN"} maxLength={10} className={inputCls} /></Campo>
      <Campo rotulo="Fornecedor"><input name="fornecedor" list="fornecedores" defaultValue={p?.fornecedor ?? ""} maxLength={120} className={inputCls} /></Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Estoque atual"><input name="estoque_atual" inputMode="decimal" defaultValue={q(p?.estoque_atual)} className={inputCls} /></Campo>
        <Campo rotulo="Estoque mínimo"><input name="estoque_minimo" inputMode="decimal" defaultValue={q(p?.estoque_minimo)} className={inputCls} /></Campo>
      </div>
      <Campo rotulo="Observação" className="sm:col-span-2"><input name="observacao" defaultValue={p?.observacao ?? ""} maxLength={500} className={inputCls} /></Campo>
    </>
  );
}

export function FormProduto({ produto, categorias, fornecedores = [] }: {
  produto: { id: number; nome: string; categoria_id: number } & Cadastro; categorias: Categoria[]; fornecedores?: string[];
}) {
  return (
    <Formulario acao={renomearProduto} limparAoSalvar={false} className="sm:grid-cols-2">
      <input type="hidden" name="id" value={produto.id} />
      <Campo rotulo="Nome"><input name="nome" defaultValue={produto.nome} required className={inputCls} /></Campo>
      <Campo rotulo="Categoria">
        <select name="categoria_id" defaultValue={produto.categoria_id} className={inputCls}>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </Campo>
      <CamposCadastro p={produto} />
      <datalist id="fornecedores">{fornecedores.map((f) => <option key={f} value={f} />)}</datalist>
      <label className="flex min-h-10 items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="ativo" defaultChecked={produto.ativo} className="size-5" /> Produto ativo (desmarque se a loja parou de vender)
      </label>
      <Enviar variante="secundario" className="sm:col-span-2">Salvar cadastro</Enviar>
    </Formulario>
  );
}

export function FormAliquota({ atual }: { atual: number }) {
  return (
    <Formulario acao={salvarAliquota} limparAoSalvar={false} className="grid-cols-[1fr_auto]">
      <Campo rotulo="Alíquota de imposto (%)"><input name="aliquota" inputMode="decimal" defaultValue={dec(atual * 100)} className={inputCls} /></Campo>
      <div className="flex items-end"><Enviar variante="secundario">Salvar</Enviar></div>
    </Formulario>
  );
}
