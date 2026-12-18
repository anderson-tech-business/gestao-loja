"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { erroBanco, falha, sucesso, validar, zId, type Estado } from "@/lib/acao";
import { exigirModulo } from "@/lib/permissoes";

export type ProdutoVenda = { id: number; nome: string; codigo: string | null; unidade: string; preco: number; estoque: number | null };

export async function buscarProdutos(termo: string): Promise<ProdutoVenda[]> {
  const t = z.string().trim().min(1).max(100).safeParse(termo);
  const { sb } = await exigirModulo("vendas", "lancar");
  if (!t.success) return [];
  const { data, error } = await sb.rpc("buscar_produtos_venda", { termo: t.data });
  if (error) throw new Error("Falha na busca de produtos");
  return ((data ?? []) as ProdutoVenda[]).map((p) => ({ ...p, preco: Number(p.preco), estoque: p.estoque === null ? null : Number(p.estoque) }));
}

export async function buscarClientes(termo: string): Promise<{ id: number; nome: string }[]> {
  const t = z.string().trim().min(2).max(120).safeParse(termo);
  const { sb } = await exigirModulo("vendas", "lancar");
  if (!t.success) return [];
  const { data } = await sb.rpc("buscar_clientes_venda", { termo: t.data });
  return (data ?? []) as { id: number; nome: string }[];
}

const dinheiro = z.number().min(0).max(9_999_999);
const schemaVenda = z.object({
  chave: z.uuid(),
  itens: z.array(z.object({
    produto_id: z.number().int().positive().nullable(),
    descricao: z.string().trim().min(1, "Dê um nome ao item avulso").max(200),
    quantidade: z.number({ error: "Quantidade inválida" }).positive("A quantidade precisa ser maior que zero").max(999_999),
    preco: dinheiro,
  })).min(1, "Adicione pelo menos um item").max(200),
  desconto: dinheiro, dinheiro, cartao: dinheiro, pix: dinheiro, fiado: dinheiro,
  cliente_nome: z.string().trim().max(120),
  observacao: z.string().trim().max(300),
  liberar_limite: z.boolean(),
});
export type NovaVenda = z.infer<typeof schemaVenda>;

/** Grava a venda inteira numa transação (venda, itens, estoque e fiado). Repetir a mesma `chave` devolve a mesma venda. */
export async function registrarVenda(venda: NovaVenda): Promise<{ id: number } | { erro: string }> {
  const v = schemaVenda.safeParse(venda);
  if (!v.success) return { erro: v.error.issues.map((i) => i.message).join("; ") };
  const { sb } = await exigirModulo("vendas", "lancar");
  const { data, error } = await sb.rpc("registrar_venda", { dados: v.data });
  if (error) return { erro: erroBanco(error) };
  revalidatePath("/", "layout");
  return { id: Number(data) };
}

export async function cancelarVenda(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId, motivo: z.string().trim().min(3, "Escreva o motivo do cancelamento").max(200) }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("vendas", "editar");
  const { error } = await sb.rpc("cancelar_venda", { p_id: v.dados.id, p_motivo: v.dados.motivo });
  if (error) return falha(erroBanco(error));
  revalidatePath("/", "layout");
  return sucesso("Venda cancelada. O estoque voltou e o fiado dela, se havia, foi apagado.");
}
