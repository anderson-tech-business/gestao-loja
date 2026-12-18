// Regras de negócio puras (testadas em calculos.test.ts).
import { diasEntre, limitesMes, somarDias } from "./formato";

export const ALIQUOTA_PADRAO = 0.08;

const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

// ---------------------------------------------------------------- produtos
/** Lucro líquido unitário = venda − compra − alíquota × venda. */
export function lucroLiquido(compra: number, venda: number, aliquota = ALIQUOTA_PADRAO): number {
  return r2(venda - compra - venda * aliquota);
}

/** Margem líquida em % sobre a venda (null se venda = 0). */
export function margem(compra: number, venda: number, aliquota = ALIQUOTA_PADRAO): number | null {
  if (!venda) return null;
  return Math.round(((venda - compra - venda * aliquota) / venda) * 1000) / 10;
}

/** Intervalos (dias) entre compras ordenadas por data: último e média. */
export function intervalosCompras(datas: string[]): { ultimo: number | null; media: number | null; intervalos: number[] } {
  const ord = [...datas].sort();
  const intervalos = ord.slice(1).map((d, i) => diasEntre(ord[i], d));
  if (!intervalos.length) return { ultimo: null, media: null, intervalos };
  const media = Math.round((intervalos.reduce((a, b) => a + b, 0) / intervalos.length) * 10) / 10;
  return { ultimo: intervalos[intervalos.length - 1], media, intervalos };
}

export type Compra = { produtoId: number; categoria: string; data: string; id: number; compra: number; venda: number; quantidade: number };

/** Somatória pela última compra de cada produto (total e por categoria). */
export function somatoriaUltimaCompra(compras: Compra[], aliquota = ALIQUOTA_PADRAO) {
  const ultima = new Map<number, Compra>();
  for (const c of compras) {
    const u = ultima.get(c.produtoId);
    if (!u || c.data > u.data || (c.data === u.data && c.id > u.id)) ultima.set(c.produtoId, c);
  }
  const vazio = () => ({ produtos: 0, compra: 0, venda: 0, imposto: 0, lucro: 0 });
  const total = vazio();
  const porCategoria = new Map<string, ReturnType<typeof vazio>>();
  for (const c of ultima.values()) {
    const cat = porCategoria.get(c.categoria) ?? vazio();
    const compra = c.compra * c.quantidade;
    const venda = c.venda * c.quantidade;
    const imposto = venda * aliquota;
    for (const t of [total, cat]) {
      t.produtos += 1;
      t.compra += compra;
      t.venda += venda;
      t.imposto += imposto;
      t.lucro += venda - compra - imposto;
    }
    porCategoria.set(c.categoria, cat);
  }
  const arred = (t: ReturnType<typeof vazio>) => ({ ...t, compra: r2(t.compra), venda: r2(t.venda), imposto: r2(t.imposto), lucro: r2(t.lucro) });
  return { total: arred(total), porCategoria: new Map([...porCategoria].map(([k, v]) => [k, arred(v)])) };
}

// ---------------------------------------------------------------- caixa
export type DiaCaixa = {
  data: string;
  abertura?: number; dinheiro: number; cartao: number; pix: number; fiado?: number;
  saida: number; sistema: number; pg_fiado: number; sangria: number;
};

export function totaisDia(d: DiaCaixa) {
  const totalDia = r2(d.dinheiro + d.cartao + d.pix);
  return { totalDia, totalEntrada: r2(totalDia + d.pg_fiado), conferencia: r2(totalDia - d.sistema) };
}

/** Resumo do mês com saldo acumulado dia a dia. */
export function resumoCaixa(dias: DiaCaixa[]) {
  const ord = [...dias].sort((a, b) => a.data.localeCompare(b.data));
  let acumulado = 0;
  let entradas = 0, saidas = 0, sangrias = 0;
  const linhas = ord.map((d) => {
    const t = totaisDia(d);
    entradas += t.totalEntrada;
    saidas += d.saida;
    sangrias += d.sangria;
    acumulado += t.totalEntrada - d.saida;
    return { ...d, ...t, saldoDia: r2(t.totalEntrada - d.saida), acumulado: r2(acumulado) };
  });
  return {
    linhas,
    entradas: r2(entradas),
    saidas: r2(saidas),
    saldo: r2(entradas - saidas),
    sangrias: r2(sangrias),
    mediaDia: linhas.length ? r2(entradas / linhas.length) : 0,
  };
}

// ---------------------------------------------------------------- saídas
export type Boleto = { id: number; descricao: string; valor: number; vencimento: string; pago: boolean };

/** Boletos não pagos que vencem amanhã (hoje em SP + 1). */
export function boletosAmanha<T extends Boleto>(boletos: T[], hoje: string): T[] {
  const amanha = somarDias(hoje, 1);
  return boletos.filter((b) => !b.pago && b.vencimento === amanha);
}

/** Separa os boletos não pagos em vencidos (antes de hoje), de hoje e de amanhã. */
export function situacaoBoletos<T extends Boleto>(boletos: T[], hoje: string) {
  const amanha = somarDias(hoje, 1);
  const abertos = boletos.filter((b) => !b.pago);
  const grupo = (lista: T[]) => ({ lista, total: soma(lista, (b) => b.valor) });
  return {
    vencidos: grupo(abertos.filter((b) => b.vencimento < hoje)),
    hoje: grupo(abertos.filter((b) => b.vencimento === hoje)),
    amanha: grupo(abertos.filter((b) => b.vencimento === amanha)),
  };
}

/** Interpreta "ELETROLESTE 4X1" → parcela 1 de 4. */
export function parcela(descricao: string): { parcela: number; total: number } | null {
  const m = /(\d{1,2})\s*X\s*(\d{1,2})\s*$/i.exec(descricao.trim());
  if (!m) return null;
  const total = Number(m[1]);
  const p = Number(m[2]);
  return p >= 1 && p <= total ? { parcela: p, total } : null;
}

export function soma<T>(itens: T[], f: (x: T) => number): number {
  return r2(itens.reduce((a, x) => a + Number(f(x) || 0), 0));
}

// ---------------------------------------------------------------- fiado
export type SaldoMes = { cliente_id: number; nome: string; mes_referencia: string; saldo: number };

/** Soma o saldo de todos os meses por cliente; só quem deve, do maior para o menor. */
export function saldoPorCliente(linhas: SaldoMes[]) {
  const mapa = new Map<number, { cliente_id: number; nome: string; total: number; meses: number; desde: string }>();
  for (const l of linhas) {
    const c = mapa.get(l.cliente_id) ?? { cliente_id: l.cliente_id, nome: l.nome, total: 0, meses: 0, desde: l.mes_referencia };
    c.total += Number(l.saldo);
    if (Number(l.saldo) > 0) {
      c.meses += 1;
      if (l.mes_referencia < c.desde) c.desde = l.mes_referencia;
    }
    mapa.set(l.cliente_id, c);
  }
  return [...mapa.values()]
    .map((c) => ({ ...c, total: r2(c.total) }))
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
}

/**
 * Pagamentos que quitam o cliente: um por mês em aberto, do mais antigo ao mais novo.
 * Mês pago a mais (saldo negativo) é crédito e abate os primeiros, então a soma é exatamente o total devido.
 */
export function dividirQuitacao(meses: { mes_referencia: string; saldo: number | string }[]) {
  const ord = meses.map((m) => ({ mes_referencia: m.mes_referencia, c: Math.round(Number(m.saldo) * 100) }))
    .sort((a, b) => a.mes_referencia.localeCompare(b.mes_referencia));
  let credito = ord.reduce((a, m) => a + Math.max(0, -m.c), 0);
  return ord.filter((m) => m.c > 0).map((m) => {
    const abate = Math.min(credito, m.c);
    credito -= abate;
    return { mes_referencia: m.mes_referencia, valor: (m.c - abate) / 100 };
  }).filter((m) => m.valor > 0);
}

/** Quanto o cliente deve de verdade (soma de todos os meses, crédito incluído). */
export function totalDevido(meses: { saldo: number | string }[]): number {
  return Math.max(0, meses.reduce((a, m) => a + Math.round(Number(m.saldo) * 100), 0) / 100);
}

/** Valor para quitar um mês: o saldo dele, nunca mais do que o cliente deve no total (há crédito em outro mês). */
export function quitacaoDoMes(meses: { mes_referencia: string; saldo: number | string }[], mes: string): number {
  const saldo = Number(meses.find((m) => m.mes_referencia === mes)?.saldo ?? 0);
  return r2(Math.max(0, Math.min(saldo, totalDevido(meses))));
}

/** Reparte um valor recebido pelos meses em aberto, do mais antigo ao mais novo. `sobra` = o que passou da dívida. */
export function distribuirPagamento(meses: { mes_referencia: string; saldo: number | string }[], valor: number) {
  let resta = Math.round(valor * 100);
  const partes: { mes_referencia: string; valor: number }[] = [];
  for (const m of dividirQuitacao(meses)) {
    const parte = Math.min(resta, Math.round(m.valor * 100));
    if (parte <= 0) break;
    partes.push({ mes_referencia: m.mes_referencia, valor: parte / 100 });
    resta -= parte;
  }
  return { partes, sobra: resta / 100 };
}

// ---------------------------------------------------------------- vendas
export type ItemVenda = { quantidade: number; preco: number };

/** Total do item igual ao do banco: conta em inteiros (milésimos × centavos), porque 1,5 × 10,35 em ponto flutuante perde 1 centavo. */
export const totalItem = (i: ItemVenda) => Math.round((Math.round(i.quantidade * 1000) * Math.round(i.preco * 100)) / 1000) / 100;

export function totaisVenda(itens: ItemVenda[], desconto: number) {
  const subtotal = soma(itens, totalItem);
  return { subtotal, total: r2(subtotal - desconto) };
}

/** O que falta pagar (negativo = passou do total). */
export function faltaPagar(total: number, pagamentos: number[]): number {
  return r2(total - soma(pagamentos, (p) => p));
}

// ---------------------------------------------------------------- estoque
export type ProdutoEstoque = { contado: number | null; ultimaQuantidade: number | null; custo: number | null };

/** Estoque a preço de custo: quantidade contada × último custo; sem contagem, estima pela última compra. */
export function valorEstoque(produtos: ProdutoEstoque[]) {
  const v = { total: 0, contados: 0, estimados: 0 };
  for (const p of produtos) {
    if (p.contado === null && p.ultimaQuantidade === null) continue;
    v.total += (p.contado ?? p.ultimaQuantidade ?? 0) * (p.custo ?? 0);
    if (p.contado === null) v.estimados += 1; else v.contados += 1;
  }
  return { ...v, total: r2(v.total) };
}

/** Precisa repor: contado e no mínimo ou abaixo. Sugere completar até o dobro do mínimo. */
export function reposicao(contado: number | null, minimo: number | null): number | null {
  if (contado === null || minimo === null || contado > minimo) return null;
  return Math.max(1, Math.ceil(minimo * 2 - contado));
}

// ---------------------------------------------------------------- previsão de caixa
/**
 * Saldo previsto dia a dia. `medias`: resultado médio do caixa por dia da semana (0 = domingo).
 * Conta vencida e não paga entra no primeiro dia.
 */
export function preverCaixa({ inicio, dias, saldoInicial, medias, contas }: {
  inicio: string; dias: number; saldoInicial: number; medias: number[]; contas: { data: string; valor: number }[];
}) {
  const pagar = new Map<string, number>();
  for (const c of contas) {
    const d = c.data < inicio ? inicio : c.data;
    pagar.set(d, (pagar.get(d) ?? 0) + c.valor);
  }
  let saldo = saldoInicial;
  const linhas = Array.from({ length: dias }, (_, i) => {
    const data = somarDias(inicio, i);
    const entra = r2(medias[diaSemana(data)] ?? 0);
    const sai = r2(pagar.get(data) ?? 0);
    saldo = r2(saldo + entra - sai);
    return { data, entra, sai, saldo };
  });
  const menor = linhas.reduce((a, l) => (l.saldo < a.saldo ? l : a), linhas[0]);
  return { linhas, menor, primeiroNegativo: linhas.find((l) => l.saldo < 0) ?? null, entra: soma(linhas, (l) => l.entra), sai: soma(linhas, (l) => l.sai) };
}

/** 0 = domingo … 6 = sábado, sem depender do fuso do servidor. */
export const diaSemana = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

// ---------------------------------------------------------------- diferenças do caixa
/** Dias em que o caixa não bateu com o sistema por mais de `tolerancia`. Dia sem valor do sistema fica de fora. */
export function diferencasCaixa<T extends { data: string; sistema: number; conferencia: number }>(dias: T[], tolerancia = 5) {
  const conferidos = dias.filter((d) => d.sistema > 0);
  const lista = conferidos.filter((d) => Math.abs(d.conferencia) > tolerancia);
  return {
    conferidos: conferidos.length, lista,
    falta: soma(lista.filter((d) => d.conferencia < 0), (d) => -d.conferencia),
    sobra: soma(lista.filter((d) => d.conferencia > 0), (d) => d.conferencia),
    porDiaSemana: DIAS_SEMANA.map((nome, i) => {
      const doDia = lista.filter((d) => diaSemana(d.data) === i);
      return { nome, dias: doDia.length, total: soma(doDia, (d) => Math.abs(d.conferencia)) };
    }),
  };
}

// ---------------------------------------------------------------- análises
export type MesAnalise = {
  mes: string; vendas: number; dinheiro: number; cartao: number; pix: number;
  fiado_vendido: number; fiado_recebido: number; saida_caixa: number; dias_caixa: number;
  boletos: number; fixos: number; compras: number; venda_potencial: number;
};

export type MesCalculado = MesAnalise & { despesas: number; lucro: number; margem: number | null; ticketDia: number | null };

/** Despesas = boletos + gastos fixos + saídas da gaveta. Lucro = vendas − despesas (resultado de caixa). */
export function calcularMes(m: MesAnalise): MesCalculado {
  const despesas = r2(m.boletos + m.fixos + m.saida_caixa);
  const lucro = r2(m.vendas - despesas);
  return {
    ...m, despesas, lucro,
    margem: m.vendas > 0 ? lucro / m.vendas : null,
    ticketDia: m.dias_caixa > 0 ? m.vendas / m.dias_caixa : null,
  };
}

/** Primeiros dias de um mês (até `dia`), para comparar um mês em andamento com os mesmos dias de outro. */
export function periodoParcial(mes: string, dia: number): { inicio: string; fim: string } {
  const { inicio, fim } = limitesMes(mes);
  const ate = `${mes}-${String(dia).padStart(2, "0")}`;
  return { inicio, fim: ate < fim ? ate : fim };
}

/** Variação relativa entre dois valores; null quando a base é zero. */
export function variacao(atual: number, anterior: number): number | null {
  if (!anterior) return null;
  return (atual - anterior) / Math.abs(anterior);
}



// ---------------------------------------------------------------- análise por produto
export type LinhaProdutoMes = {
  produto_id: number; nome: string; categoria: string; fornecedor: string | null; mes: string;
  gasto: number; venda_potencial: number; quantidade: number; compras: number; custo_medio: number;
};

export type ResumoProduto = {
  produto_id: number; nome: string; categoria: string; fornecedor: string | null;
  gasto: number; quantidade: number; compras: number; meses: number;
  margemBruta: number | null; custoInicial: number; custoFinal: number; aumentoCusto: number | null;
};

/** Junta os meses de cada produto: gasto, quantidade, margem bruta (antes do imposto) e variação do custo no período. */
export function resumirProdutos(linhas: LinhaProdutoMes[]): ResumoProduto[] {
  const mapa = new Map<number, ResumoProduto & { venda: number; primeiroMes: string; ultimoMes: string }>();
  for (const l of linhas) {
    const r = mapa.get(l.produto_id);
    if (!r) {
      mapa.set(l.produto_id, {
        produto_id: l.produto_id, nome: l.nome, categoria: l.categoria, fornecedor: l.fornecedor,
        gasto: l.gasto, quantidade: l.quantidade, compras: l.compras, meses: 1, venda: l.venda_potencial,
        margemBruta: null, custoInicial: l.custo_medio, custoFinal: l.custo_medio, aumentoCusto: null,
        primeiroMes: l.mes, ultimoMes: l.mes,
      });
      continue;
    }
    r.gasto += l.gasto; r.quantidade += l.quantidade; r.compras += l.compras; r.meses += 1; r.venda += l.venda_potencial;
    if (l.mes < r.primeiroMes) { r.primeiroMes = l.mes; r.custoInicial = l.custo_medio; }
    if (l.mes > r.ultimoMes) { r.ultimoMes = l.mes; r.custoFinal = l.custo_medio; }
  }
  return [...mapa.values()].map(({ venda, ...r }) => ({
    produto_id: r.produto_id, nome: r.nome, categoria: r.categoria, fornecedor: r.fornecedor,
    gasto: r2(r.gasto), quantidade: r.quantidade, compras: r.compras, meses: r.meses,
    custoInicial: r.custoInicial, custoFinal: r.custoFinal,
    margemBruta: venda > 0 ? (venda - r.gasto) / venda : null,
    aumentoCusto: r.meses > 1 && r.custoInicial > 0 ? r.custoFinal / r.custoInicial - 1 : null,
  }));
}

/** Curva ABC: quantos itens (do maior para o menor) somam até `corte` (padrão 80%) do total. */
export function contarClasseA(valores: number[], corte = 0.8): number {
  const ordenados = [...valores].sort((a, b) => b - a);
  const total = ordenados.reduce((a, v) => a + v, 0);
  let acumulado = 0;
  let n = 0;
  for (const v of ordenados) {
    if (acumulado >= total * corte) break;
    acumulado += v;
    n++;
  }
  return n;
}

// ---------------------------------------------------------------- indicadores do negócio
export type ParametrosNegocio = {
  estoque: number;          // valor do estoque a preço de custo
  caixaBanco: number;       // dinheiro em caixa e no banco
  fiadoReceber: number;     // contas a receber (fiado em aberto)
  outrosAtivos: number;     // equipamentos, veículos, imóvel próprio etc.
  dividas: number;          // empréstimos, financiamentos, fornecedores a pagar
  capitalInvestido: number; // quanto o dono colocou no negócio (0 = usar patrimônio + dívidas)
  multiploLucro: number;    // valuation = lucro anual × múltiplo
  valorMercado: number;     // preço pelo qual a loja seria vendida (0 = usar o valuation)
};

export type Indicadores = {
  ativoTotal: number; patrimonioLiquido: number; capitalInvestido: number;
  roa: number | null; roe: number | null; roic: number | null;
  margemLiquida: number | null; giroAtivo: number | null;
  valuationLucro: number | null; valorReferencia: number | null; pl: number | null; paybackAnos: number | null;
};

const div = (a: number, b: number) => (b > 0 ? a / b : null);

/** Indicadores anuais: lucro e receita dos últimos 12 meses contra o balanço informado. */
export function calcularIndicadores(lucro12: number, receita12: number, p: ParametrosNegocio): Indicadores {
  const ativoTotal = p.estoque + p.caixaBanco + p.fiadoReceber + p.outrosAtivos;
  const patrimonioLiquido = ativoTotal - p.dividas;
  const capitalInvestido = p.capitalInvestido > 0 ? p.capitalInvestido : patrimonioLiquido + p.dividas;
  const valuationLucro = lucro12 > 0 && p.multiploLucro > 0 ? lucro12 * p.multiploLucro : null;
  const valorReferencia = p.valorMercado > 0 ? p.valorMercado : valuationLucro;
  return {
    ativoTotal, patrimonioLiquido, capitalInvestido,
    roa: div(lucro12, ativoTotal),
    roe: div(lucro12, patrimonioLiquido),
    roic: div(lucro12, capitalInvestido),
    margemLiquida: div(lucro12, receita12),
    giroAtivo: div(receita12, ativoTotal),
    valuationLucro, valorReferencia,
    pl: valorReferencia !== null && lucro12 > 0 ? valorReferencia / lucro12 : null,
    paybackAnos: lucro12 > 0 ? capitalInvestido / lucro12 : null,
  };
}

const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Média de vendas por dia da semana (só dias com caixa lançado). */
export function mediaPorDiaSemana(dias: { data: string; total: number }[]) {
  const soma = Array(7).fill(0) as number[];
  const qtd = Array(7).fill(0) as number[];
  for (const d of dias) {
    const ds = diaSemana(d.data);
    soma[ds] += d.total;
    qtd[ds] += 1;
  }
  return DIAS_SEMANA.map((nome, i) => ({ nome, media: qtd[i] ? soma[i] / qtd[i] : 0, dias: qtd[i] }));
}
