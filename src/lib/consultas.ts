import "server-only";
import { cache } from "react";
import { calcularMes, periodoParcial, saldoPorCliente, situacaoBoletos, type MesAnalise, type SaldoMes } from "./calculos";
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

/** Números de um mês só até o dia `dia`, para comparar o mês em andamento com os mesmos dias de outros meses. */
export const parcialDoMes = cache(async (mes: string, dia: number) => {
  const { sb } = await exigirUsuario();
  const { inicio, fim } = periodoParcial(mes, dia);
  const [{ data: caixa }, { data: boletos }, { data: fixos }, { data: compras }] = await Promise.all([
    sb.from("caixa_dias").select("total_dia, dinheiro, cartao, pix, fiado, pg_fiado, saida").gte("data", inicio).lte("data", fim),
    sb.from("boletos").select("valor").gte("vencimento", inicio).lte("vencimento", fim),
    sb.from("gastos_fixos_mes").select("valor").eq("mes", inicio).lte("vencimento", fim),
    sb.from("compras_produto").select("preco_compra, preco_venda, quantidade").gte("data", inicio).lte("data", fim),
  ]);
  if (!caixa?.length && !boletos?.length) return undefined;
  const s = <T extends Record<string, unknown>>(l: T[] | null, f: (x: T) => number) => (l ?? []).reduce((a, x) => a + f(x), 0);
  return calcularMes({
    mes, dias_caixa: caixa?.length ?? 0,
    vendas: s(caixa, (c) => Number(c.total_dia)), dinheiro: s(caixa, (c) => Number(c.dinheiro)), cartao: s(caixa, (c) => Number(c.cartao)),
    pix: s(caixa, (c) => Number(c.pix)), fiado_vendido: s(caixa, (c) => Number(c.fiado)), fiado_recebido: s(caixa, (c) => Number(c.pg_fiado)),
    saida_caixa: s(caixa, (c) => Number(c.saida)), boletos: s(boletos, (b) => Number(b.valor)), fixos: s(fixos, (f) => Number(f.valor)),
    compras: s(compras, (c) => Number(c.preco_compra) * Number(c.quantidade)), venda_potencial: s(compras, (c) => Number(c.preco_venda) * Number(c.quantidade)),
  });
});

/** Último dia com caixa lançado no mês (até onde o mês em andamento pode ser comparado). */
export const ultimoDiaCaixa = cache(async (mes: string) => {
  const { sb } = await exigirUsuario();
  const { inicio, fim } = limitesMes(mes);
  const { data } = await sb.from("caixa_dias").select("data").gte("data", inicio).lte("data", fim).order("data", { ascending: false }).limit(1).maybeSingle();
  return data ? Number(String(data.data).slice(8)) : null;
});

/** Contas em aberto (boletos e gastos fixos lançados e não pagos), de qualquer vencimento. */
export const contasEmAberto = cache(async () => {
  const { sb } = await exigirUsuario();
  const [{ data: boletos }, { data: fixos }] = await Promise.all([
    sb.from("boletos").select("descricao, valor, vencimento").eq("pago", false).order("vencimento").limit(1000),
    sb.from("gastos_fixos_mes").select("valor, vencimento, mes, gastos_fixos(descricao)").eq("pago", false).order("vencimento").limit(1000),
  ]);
  return [
    ...(boletos ?? []).map((b) => ({ descricao: String(b.descricao), valor: Number(b.valor), data: String(b.vencimento), fixo: false })),
    ...(fixos ?? []).map((f) => ({ descricao: (f.gastos_fixos as unknown as { descricao: string } | null)?.descricao ?? "Gasto fixo",
      valor: Number(f.valor), data: String(f.vencimento ?? f.mes), fixo: true })),
  ];
});

export type LinhaEstoque = {
  id: number; nome: string; categoria: string; unidade: string; fornecedor: string | null;
  contado: number | null; minimo: number | null; ultimaQuantidade: number | null; custo: number | null;
};

/** Todos os produtos ativos com contagem, mínimo e última compra (em páginas: a API devolve até 1000 linhas). */
export const estoqueDosProdutos = cache(async () => {
  const { sb } = await exigirUsuario();
  const tudo = async <T,>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null }>) => {
    const linhas: T[] = [];
    for (let i = 0; i < 20; i++) {
      const { data } = await pagina(i * 1000, i * 1000 + 999);
      linhas.push(...(data ?? []));
      if ((data?.length ?? 0) < 1000) break;
    }
    return linhas;
  };
  const [produtos, compras] = await Promise.all([
    tudo((de, ate) => sb.from("produtos").select("id, nome, unidade, fornecedor, estoque_atual, estoque_minimo, categorias(nome)").eq("ativo", true).order("nome").order("id").range(de, ate)),
    tudo((de, ate) => sb.from("v_produto_ultima_compra").select("produto_id, preco_compra, quantidade").not("compra_id", "is", null).order("produto_id").range(de, ate)),
  ]);
  const ultima = new Map(compras.map((c) => [c.produto_id, c]));
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return produtos.map((p): LinhaEstoque => ({
    id: p.id, nome: p.nome, unidade: p.unidade, fornecedor: p.fornecedor, categoria: (p.categorias as unknown as { nome: string } | null)?.nome ?? "",
    contado: n(p.estoque_atual), minimo: n(p.estoque_minimo), ultimaQuantidade: n(ultima.get(p.id)?.quantidade), custo: n(ultima.get(p.id)?.preco_compra),
  }));
});
