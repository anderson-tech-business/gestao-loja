"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { erroBanco, falha, sucesso, validar, zData, zId, zTexto, zValor, type Estado } from "@/lib/acao";
import { exigirModulo } from "@/lib/permissoes";

const atualizar = () => { revalidatePath("/produtos", "layout"); revalidatePath("/"); };
const opcional = <T extends z.ZodType>(s: T) => z.union([z.literal("").transform(() => undefined), s]).optional();

const schemaCompra = z.object({
  preco_compra: zValor(),
  preco_venda: zValor(),
  quantidade: z.preprocess((v) => (typeof v === "string" ? Number(v.replace(",", ".")) : v), z.number({ error: "Quantidade inválida" }).min(0)),
  data: zData,
});

const qtdOpcional = z.preprocess(
  (v) => (typeof v === "string" ? (v.trim() === "" ? null : Number(v.replace(/\./g, "").replace(",", "."))) : v),
  z.number({ error: "Quantidade inválida" }).min(0, "Quantidade não pode ser negativa").nullable(),
);
const textoOpcional = (max: number) => z.string().trim().max(max).transform((t) => t.replace(/\s+/g, " ") || null).optional();

/** Campos de cadastro além de nome e categoria. */
const camposCadastro = {
  codigo: textoOpcional(40),
  unidade: z.string().trim().max(10).transform((t) => t.toUpperCase() || "UN").optional(),
  fornecedor: textoOpcional(120),
  estoque_atual: qtdOpcional.optional(),
  estoque_minimo: qtdOpcional.optional(),
  observacao: textoOpcional(500),
};

const schemaProduto = z.object({
  ...camposCadastro,
  categoria_id: opcional(zId),
  nova_categoria: z.string().trim().max(80).optional(),
  nome: zTexto("o nome do produto", 200),
  preco_compra: z.string().optional(),
  preco_venda: z.string().optional(),
  quantidade: z.string().optional(),
  data: z.string().optional(),
});

export async function criarProduto(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(schemaProduto, fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("produtos", "editar");
  let categoriaId = v.dados.categoria_id;
  if (v.dados.nova_categoria) {
    const nome = v.dados.nova_categoria.toUpperCase();
    await sb.from("categorias").upsert({ nome }, { onConflict: "nome", ignoreDuplicates: true });
    const { data } = await sb.from("categorias").select("id").eq("nome", nome).single();
    categoriaId = data?.id;
  }
  if (!categoriaId) return falha("Escolha ou crie uma categoria.");
  const temCompra = !!v.dados.preco_compra?.trim();
  const compra = temCompra ? schemaCompra.safeParse(v.dados) : null;
  if (compra && !compra.success) return falha(compra.error.issues.map((i) => i.message).join("; "));
  const { data: prod, error } = await sb.from("produtos").insert({
    categoria_id: categoriaId, nome: v.dados.nome.replace(/\s+/g, " "),
    codigo: v.dados.codigo ?? null, unidade: v.dados.unidade ?? "UN", fornecedor: v.dados.fornecedor ?? null,
    estoque_atual: v.dados.estoque_atual ?? null, estoque_minimo: v.dados.estoque_minimo ?? null, observacao: v.dados.observacao ?? null,
  }).select("id").single();
  if (error || !prod) return falha(erroBanco(error));
  if (compra?.success) {
    const r = await sb.from("compras_produto").insert({ produto_id: prod.id, ...compra.data });
    if (r.error) return falha(erroBanco(r.error));
  }
  atualizar();
  redirect(`/produtos/${prod.id}`);
}

export async function salvarCompra(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(schemaCompra.extend({ produto_id: zId, id: opcional(zId) }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("produtos", "editar");
  const { id, ...linha } = v.dados;
  const { error } = id
    ? await sb.from("compras_produto").update(linha).eq("id", id).eq("produto_id", linha.produto_id)
    : await sb.from("compras_produto").insert(linha);
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso(id ? "Compra atualizada." : "Compra lançada.");
}

export async function excluirCompra(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("produtos", "editar");
  const { error } = await sb.from("compras_produto").delete().eq("id", v.dados.id);
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso("Compra excluída.");
}

export async function renomearProduto(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId, nome: zTexto("o nome", 200), categoria_id: zId, ativo: z.string().optional(), ...camposCadastro }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("produtos", "editar");
  const { error } = await sb.from("produtos").update({
    nome: v.dados.nome.replace(/\s+/g, " "), categoria_id: v.dados.categoria_id, ativo: v.dados.ativo === "on",
    codigo: v.dados.codigo ?? null, unidade: v.dados.unidade ?? "UN", fornecedor: v.dados.fornecedor ?? null,
    estoque_atual: v.dados.estoque_atual ?? null, estoque_minimo: v.dados.estoque_minimo ?? null, observacao: v.dados.observacao ?? null,
  }).eq("id", v.dados.id);
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso("Produto atualizado.");
}

export async function salvarAliquota(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ aliquota: zValor() }), fd);
  if ("erro" in v) return falha(v.erro);
  if (v.dados.aliquota >= 100) return falha("Alíquota deve ser menor que 100%.");
  const { sb } = await exigirModulo("produtos", "editar");
  const { error } = await sb.from("configuracoes").upsert({ chave: "aliquota_imposto", valor: String(v.dados.aliquota / 100) });
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso("Alíquota atualizada.");
}
