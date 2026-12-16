"use client";

import { Enviar, Formulario } from "@/components/formulario";
import { Campo, inputCls } from "@/components/ui";
import { dec, num } from "@/lib/formato";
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
      <p className="text-xs text-stone-500 sm:col-span-2">Primeira compra (opcional):</p>
      <CamposCompra hoje={hoje} obrigatorio={false} />
      <Enviar className="sm:col-span-2">Cadastrar produto</Enviar>
    </Formulario>
  );
}

function CamposCompra({ hoje, compra, obrigatorio = true }: { hoje: string; compra?: Compra; obrigatorio?: boolean }) {
  return (
    <>
      <Campo rotulo="Preço de compra (R$)"><input name="preco_compra" inputMode="decimal" defaultValue={compra ? num(compra.preco_compra) : ""} required={obrigatorio} className={inputCls} /></Campo>
      <Campo rotulo="Preço de venda (R$)"><input name="preco_venda" inputMode="decimal" defaultValue={compra ? num(compra.preco_venda) : ""} required={obrigatorio} className={inputCls} /></Campo>
      <Campo rotulo="Quantidade"><input name="quantidade" inputMode="decimal" defaultValue={compra?.quantidade ?? ""} required={obrigatorio} className={inputCls} /></Campo>
      <Campo rotulo="Data da compra"><input name="data" type="date" defaultValue={compra?.data ?? hoje} required={obrigatorio} className={inputCls} /></Campo>
    </>
  );
}

type Compra = { id: number; data: string; preco_compra: number; preco_venda: number; quantidade: number };

export function FormCompra({ produtoId, hoje, compra }: { produtoId: number; hoje: string; compra?: Compra }) {
  return (
    <Formulario acao={salvarCompra} limparAoSalvar={!compra} className="grid-cols-2 sm:grid-cols-4">
      <input type="hidden" name="produto_id" value={produtoId} />
      <input type="hidden" name="id" value={compra?.id ?? ""} />
      <CamposCompra hoje={hoje} compra={compra} />
      <Enviar className="col-span-2 sm:col-span-4">{compra ? "Salvar compra" : "Lançar compra"}</Enviar>
    </Formulario>
  );
}

export function FormProduto({ produto, categorias }: { produto: { id: number; nome: string; categoria_id: number }; categorias: Categoria[] }) {
  return (
    <Formulario acao={renomearProduto} limparAoSalvar={false} className="sm:grid-cols-[1fr_220px_auto]">
      <input type="hidden" name="id" value={produto.id} />
      <Campo rotulo="Nome"><input name="nome" defaultValue={produto.nome} required className={inputCls} /></Campo>
      <Campo rotulo="Categoria">
        <select name="categoria_id" defaultValue={produto.categoria_id} className={inputCls}>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </Campo>
      <div className="flex items-end"><Enviar variante="secundario">Salvar</Enviar></div>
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
