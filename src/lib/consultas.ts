import "server-only";
import { cache } from "react";
import { calcularMes, saldoPorCliente, situacaoBoletos, type MesAnalise, type SaldoMes } from "./calculos";
import { hojeISO, limitesMes, somarDias } from "./formato";
import { exigirUsuario } from "./supabase/server";

export type BoletoUrgente = { id: number; descricao: string; valor: number; vencimento: string; pago: boolean; observacao: string | null };

/** Boletos não pagos vencidos, de hoje e de amanhã (uma consulta por requisição). */
export const boletosUrgentes = cache(async () => {
  const hoje = hojeISO();
  const { sb } = await exigirUsuario();
  const { data } = await sb.from("boletos").select("id, descricao, valor, vencimento, pago, observacao")
    .eq("pago", false).lte("vencimento", somarDias(hoje, 1))
    .order("vencimento").order("descricao").returns<BoletoUrgente[]>();
  return situacaoBoletos(data ?? [], hoje);
});

/** Quem deve fiado, somando todos os meses. */
export const fiadoAReceber = cache(async () => {
  const { sb } = await exigirUsuario();
  const { data } = await sb.from("v_fiado_cliente_mes").select("cliente_id, nome, mes_referencia, saldo")
    .neq("saldo", 0).limit(5000).returns<SaldoMes[]>();
  const clientes = saldoPorCliente(data ?? []);
  return { clientes, total: clientes.reduce((a, c) => a + c.total, 0) };
});

const CAMPOS_ANALISE = ["vendas", "dinheiro", "cartao", "pix", "fiado_vendido", "fiado_recebido", "saida_caixa", "dias_caixa", "boletos", "fixos", "compras", "venda_potencial"] as const;

/** Uma linha por mês (todos os meses com algum lançamento), já com despesas e lucro. */
export const analiseMensal = cache(async () => {
  const { sb } = await exigirUsuario();
  const { data } = await sb.from("v_analise_mes").select(["mes", ...CAMPOS_ANALISE].join(", ")).order("mes")
    .returns<Record<string, string | number>[]>();
  return (data ?? []).map((l) => {
    const m = { mes: String(l.mes).slice(0, 7) } as MesAnalise;
    for (const c of CAMPOS_ANALISE) (m as Record<string, unknown>)[c] = Number(l[c] ?? 0);
    return calcularMes(m);
  });
});

/** Gasto com compras de mercadoria por categoria, a partir do mês dado. */
export const comprasPorCategoria = cache(async (desde: string) => {
  const { sb } = await exigirUsuario();
  const { data } = await sb.from("v_compras_mes_categoria").select("categoria, total").gte("mes", `${desde}-01`)
    .returns<{ categoria: string; total: number }[]>();
  const soma = new Map<string, number>();
  for (const l of data ?? []) soma.set(l.categoria, (soma.get(l.categoria) ?? 0) + Number(l.total));
  return [...soma].map(([categoria, total]) => ({ categoria, total })).sort((a, b) => b.total - a.total);
});

export type CompraProdutoMes = {
  produto_id: number; nome: string; categoria_id: number; categoria: string; fornecedor: string | null; mes: string;
  gasto: number; venda_potencial: number; quantidade: number; compras: number; custo_medio: number; venda_media: number;
};

/** Compras por produto e mês no intervalo [de, ate] (meses "AAAA-MM"), buscando em páginas (a API devolve até 1000 linhas). */
export const comprasProdutoMes = cache(async (de: string, ate: string) => {
  const { sb } = await exigirUsuario();
  const linhas: CompraProdutoMes[] = [];
  for (let pagina = 0; pagina < 50; pagina++) {
    const { data } = await sb.from("v_compras_produto_mes")
      .select("produto_id, nome, categoria_id, categoria, fornecedor, mes, gasto, venda_potencial, quantidade, compras, custo_medio, venda_media")
      .gte("mes", `${de}-01`).lte("mes", `${ate}-01`).order("mes").order("produto_id")
      .range(pagina * 1000, pagina * 1000 + 999);
    const lote = (data ?? []).map((l) => ({
      ...l, mes: String(l.mes).slice(0, 7), gasto: Number(l.gasto), venda_potencial: Number(l.venda_potencial),
      quantidade: Number(l.quantidade), custo_medio: Number(l.custo_medio), venda_media: Number(l.venda_media),
    })) as CompraProdutoMes[];
    linhas.push(...lote);
    if (lote.length < 1000) break;
  }
  return linhas;
});

/** Vendas de cada dia no intervalo de meses (para médias por dia da semana), em páginas de 1000. */
export const vendasDiarias = cache(async (de: string, ate: string) => {
  const { sb } = await exigirUsuario();
  const dias: { data: string; total: number }[] = [];
  for (let pagina = 0; pagina < 20; pagina++) {
    const { data } = await sb.from("caixa_dias").select("data, total_dia")
      .gte("data", `${de}-01`).lte("data", limitesMes(ate).fim).order("data")
      .range(pagina * 1000, pagina * 1000 + 999);
    const lote = (data ?? []).map((d) => ({ data: d.data as string, total: Number(d.total_dia) }));
    dias.push(...lote);
    if (lote.length < 1000) break;
  }
  return dias;
});
