import { describe, expect, it } from "vitest";
import { boletosAmanha, calcularMes, resumirProdutos, contarClasseA, calcularIndicadores, mediaPorDiaSemana, variacao, intervalosCompras, lucroLiquido, margem, parcela, resumoCaixa, saldoPorCliente, situacaoBoletos, somatoriaUltimaCompra, totaisDia } from "./calculos";
import { brl, dataBR, deslocarMes, hojeISO, lerValor, limitesMes, plural, somarDias } from "./formato";
import { normalizar } from "./normalizar";

describe("lucro líquido com 8% de imposto", () => {
  it("venda − compra − 8% da venda", () => {
    // LUVA 3/4 KRONA: compra 8,70 venda 17,50 → 17,50 − 8,70 − 1,40 = 7,40
    expect(lucroLiquido(8.7, 17.5)).toBe(7.4);
    expect(margem(8.7, 17.5)).toBe(42.3);
  });
  it("aceita alíquota configurável", () => {
    expect(lucroLiquido(10, 20, 0.1)).toBe(8);
  });
  it("margem negativa e venda zero", () => {
    expect(lucroLiquido(39.15, 5)).toBe(-34.55);
    expect(margem(10, 0)).toBeNull();
  });
});

describe("dias entre compras", () => {
  it("último intervalo e média, independente da ordem", () => {
    const r = intervalosCompras(["2026-05-15", "2026-11-19", "2026-08-01"]);
    expect(r.intervalos).toEqual([78, 110]);
    expect(r.ultimo).toBe(110);
    expect(r.media).toBe(94);
  });
  it("uma compra só não tem intervalo", () => {
    expect(intervalosCompras(["2026-05-15"])).toEqual({ ultimo: null, media: null, intervalos: [] });
  });
});

describe("somatória pela última compra", () => {
  const compras = [
    { produtoId: 1, categoria: "HIDRAULICA", id: 1, data: "2026-05-15", compra: 8, venda: 15, quantidade: 10 },
    { produtoId: 1, categoria: "HIDRAULICA", id: 2, data: "2026-11-19", compra: 8.7, venda: 17.5, quantidade: 12 },
    { produtoId: 2, categoria: "HIDRAULICA", id: 3, data: "2026-05-15", compra: 7.57, venda: 12, quantidade: 10 },
    { produtoId: 3, categoria: "ELETRICA", id: 4, data: "2026-06-01", compra: 10, venda: 20, quantidade: 2 },
  ];
  it("usa só a compra mais recente de cada produto", () => {
    const { total, porCategoria } = somatoriaUltimaCompra(compras);
    // P1: 8,70×12=104,40 / 17,50×12=210,00 · P2: 75,70 / 120,00 · P3: 20 / 40
    expect(total.produtos).toBe(3);
    expect(total.compra).toBe(200.1);
    expect(total.venda).toBe(370);
    expect(total.imposto).toBe(29.6);
    expect(total.lucro).toBe(140.3);
    expect(porCategoria.get("HIDRAULICA")?.venda).toBe(330);
    expect(porCategoria.get("ELETRICA")?.lucro).toBe(16.8);
  });
  it("empate de data: vence o lançamento mais novo", () => {
    const r = somatoriaUltimaCompra([
      { produtoId: 9, categoria: "X", id: 1, data: "2026-01-01", compra: 1, venda: 2, quantidade: 1 },
      { produtoId: 9, categoria: "X", id: 5, data: "2026-01-01", compra: 3, venda: 4, quantidade: 1 },
    ]);
    expect(r.total.compra).toBe(3);
  });
});

describe("totais de caixa", () => {
  // 01/01/2026 da planilha: dinheiro 104,75 cartão 124,40 pix 47 sistema 276,90 pg fiado 62,20
  const dia = { data: "2026-01-01", dinheiro: 104.75, cartao: 124.4, pix: 47, saida: 0, sistema: 276.9, pg_fiado: 62.2, sangria: 200 };
  it("total do dia, total entrada e conferência batem com a planilha", () => {
    expect(totaisDia(dia)).toEqual({ totalDia: 276.15, totalEntrada: 338.35, conferencia: -0.75 });
  });
  it("resumo do mês com saldo acumulado", () => {
    const r = resumoCaixa([
      { ...dia, data: "2026-01-02", dinheiro: 100, cartao: 0, pix: 0, pg_fiado: 0, saida: 30, sangria: 10 },
      dia,
    ]);
    expect(r.linhas.map((l) => l.data)).toEqual(["2026-01-01", "2026-01-02"]);
    expect(r.linhas.map((l) => l.acumulado)).toEqual([338.35, 408.35]);
    expect(r.entradas).toBe(438.35);
    expect(r.saidas).toBe(30);
    expect(r.saldo).toBe(408.35);
    expect(r.sangrias).toBe(210);
    expect(r.mediaDia).toBe(219.18);
  });
});

describe("boletos de amanhã", () => {
  const b = [
    { id: 1, descricao: "TAMBASA 5X4", valor: 913.8, vencimento: "2026-12-17", pago: false },
    { id: 2, descricao: "PAGO", valor: 1, vencimento: "2026-12-17", pago: true },
    { id: 3, descricao: "HOJE", valor: 1, vencimento: "2026-12-16", pago: false },
    { id: 4, descricao: "VIRADA", valor: 1, vencimento: "2027-01-01", pago: false },
  ];
  it("só não pagos com vencimento = hoje + 1", () => {
    expect(boletosAmanha(b, "2026-12-16").map((x) => x.id)).toEqual([1]);
    expect(boletosAmanha(b, "2026-12-31").map((x) => x.id)).toEqual([4]);
  });
  it("hoje é calculado no fuso de São Paulo", () => {
    // 02:30 UTC de 17/12 ainda é 16/12 em São Paulo (UTC−3)
    expect(hojeISO(new Date("2026-12-17T02:30:00Z"))).toBe("2026-12-16");
    expect(somarDias("2026-02-28", 1)).toBe("2026-03-01");
  });
  it("lê parcela da descrição", () => {
    expect(parcela("ELETROLESTE 4X1")).toEqual({ parcela: 1, total: 4 });
    expect(parcela("CIMENTO")).toBeNull();
  });
});

describe("formatos pt-BR", () => {
  it("moeda, datas e leitura de valores", () => {
    expect(brl(1234.56)).toBe("R$ 1.234,56");
    expect(dataBR("2026-12-16")).toBe("16/12/2026");
    expect(lerValor("1.234,56")).toBe(1234.56);
    expect(lerValor("(104,15)")).toBe(-104.15);
    expect(lerValor("12.5")).toBe(12.5);
    expect(lerValor("abc")).toBeNull();
    expect(limitesMes("2026-02")).toEqual({ inicio: "2026-02-01", fim: "2026-02-28" });
  });
  it("normaliza nomes como o banco", () => {
    expect(normalizar("  moça   sorvete ")).toBe("MOCA SORVETE");
    expect(normalizar("Açougue")).toBe("ACOUGUE");
  });
});

describe("situação dos boletos", () => {
  it("separa vencidos, hoje e amanhã, ignorando pagos", () => {
    const lista = [
      { id: 1, descricao: "A", valor: 100, vencimento: "2026-12-16", pago: false },
      { id: 2, descricao: "B", valor: 50.5, vencimento: "2026-12-17", pago: false },
      { id: 3, descricao: "C", valor: 20, vencimento: "2026-12-17", pago: true },
      { id: 4, descricao: "D", valor: 10, vencimento: "2026-12-18", pago: false },
      { id: 5, descricao: "E", valor: 99, vencimento: "2026-12-19", pago: false },
    ];
    const s = situacaoBoletos(lista, "2026-12-17");
    expect(s.vencidos.lista.map((b) => b.id)).toEqual([1]);
    expect(s.hoje.total).toBe(50.5);
    expect(s.amanha.lista.map((b) => b.id)).toEqual([4]);
  });
});

describe("fiado por cliente (todos os meses)", () => {
  it("soma os meses, desconta pagamentos e ordena pelo maior saldo", () => {
    const r = saldoPorCliente([
      { cliente_id: 1, nome: "ABJ", mes_referencia: "2026-05-01", saldo: 398.9 },
      { cliente_id: 1, nome: "ABJ", mes_referencia: "2026-12-01", saldo: 235.8 },
      { cliente_id: 2, nome: "NET", mes_referencia: "2026-12-01", saldo: 70.9 },
      { cliente_id: 3, nome: "QUITADO", mes_referencia: "2026-11-01", saldo: 0 },
    ]);
    expect(r.map((c) => [c.nome, c.total, c.meses, c.desde])).toEqual([
      ["ABJ", 634.7, 2, "2026-05-01"],
      ["NET", 70.9, 1, "2026-12-01"],
    ]);
  });
  it("plural em português", () => {
    expect(plural(1, "boleto")).toBe("1 boleto");
    expect(plural(3, "cliente")).toBe("3 clientes");
    expect(plural(2, "mês", "meses")).toBe("2 meses");
  });
});

describe("análises", () => {
  const base = { mes: "2026-11", vendas: 1000, dinheiro: 0, cartao: 0, pix: 0, fiado_vendido: 0, fiado_recebido: 0, saida_caixa: 50, dias_caixa: 20, boletos: 600, fixos: 100, compras: 0, venda_potencial: 0 };
  it("calcula despesas, lucro, margem e média por dia", () => {
    const m = calcularMes(base);
    expect(m.despesas).toBe(750);
    expect(m.lucro).toBe(250);
    expect(m.margem).toBeCloseTo(0.25);
    expect(m.ticketDia).toBe(50);
    expect(calcularMes({ ...base, vendas: 0, dias_caixa: 0 }).margem).toBeNull();
  });
  it("variação e deslocamento de mês", () => {
    expect(variacao(110, 100)).toBeCloseTo(0.1);
    expect(variacao(-50, -100)).toBeCloseTo(0.5);
    expect(variacao(10, 0)).toBeNull();
    expect(deslocarMes("2026-01", -1)).toBe("2025-12");
    expect(deslocarMes("2026-11", -12)).toBe("2025-11");
    expect(deslocarMes("2026-12", 1)).toBe("2027-01");
  });
});

describe("resumirProdutos", () => {
  it("soma meses, calcula margem bruta e aumento de custo", () => {
    const base = { nome: "CIMENTO", categoria: "SACARIA", fornecedor: null, compras: 1 };
    const r = resumirProdutos([
      { ...base, produto_id: 1, mes: "2026-01", gasto: 100, venda_potencial: 150, quantidade: 10, custo_medio: 10 },
      { ...base, produto_id: 1, mes: "2026-03", gasto: 120, venda_potencial: 160, quantidade: 10, custo_medio: 12 },
      { ...base, produto_id: 2, mes: "2026-02", gasto: 50, venda_potencial: 0, quantidade: 5, custo_medio: 10 },
    ]);
    const p1 = r.find((x) => x.produto_id === 1)!;
    expect(p1.gasto).toBe(220);
    expect(p1.quantidade).toBe(20);
    expect(p1.meses).toBe(2);
    expect(p1.margemBruta).toBeCloseTo(90 / 310);
    expect(p1.aumentoCusto).toBeCloseTo(0.2);
    const p2 = r.find((x) => x.produto_id === 2)!;
    expect(p2.margemBruta).toBeNull();
    expect(p2.aumentoCusto).toBeNull();
  });
});

describe("contarClasseA", () => {
  it("conta os itens que fazem 80% do total", () => {
    expect(contarClasseA([50, 30, 10, 5, 5])).toBe(2);
    expect(contarClasseA([10, 10, 10, 10, 10])).toBe(4);
    expect(contarClasseA([])).toBe(0);
  });
});

describe("calcularIndicadores", () => {
  const p = { estoque: 60000, caixaBanco: 20000, fiadoReceber: 20000, outrosAtivos: 0, dividas: 20000, capitalInvestido: 0, multiploLucro: 3, valorMercado: 0 };
  it("calcula ROA, ROE, ROIC, margem, valuation e P/L", () => {
    const i = calcularIndicadores(40000, 400000, p);
    expect(i.ativoTotal).toBe(100000);
    expect(i.patrimonioLiquido).toBe(80000);
    expect(i.roa).toBeCloseTo(0.4);
    expect(i.roe).toBeCloseTo(0.5);
    expect(i.roic).toBeCloseTo(0.4);
    expect(i.margemLiquida).toBeCloseTo(0.1);
    expect(i.giroAtivo).toBeCloseTo(4);
    expect(i.valuationLucro).toBe(120000);
    expect(i.pl).toBeCloseTo(3);
    expect(i.paybackAnos).toBeCloseTo(2.5);
  });
  it("prejuízo ou patrimônio negativo não gera divisão enganosa", () => {
    const i = calcularIndicadores(-5000, 100000, { ...p, dividas: 200000 });
    expect(i.valuationLucro).toBeNull();
    expect(i.pl).toBeNull();
    expect(i.roe).toBeNull();
    expect(i.paybackAnos).toBeNull();
    expect(calcularIndicadores(10000, 100000, { ...p, valorMercado: 50000 }).pl).toBeCloseTo(5);
  });
});

describe("mediaPorDiaSemana", () => {
  it("agrupa pela data (17/12/2026 é quinta)", () => {
    const r = mediaPorDiaSemana([{ data: "2026-12-17", total: 100 }, { data: "2026-12-10", total: 300 }, { data: "2026-12-13", total: 50 }]);
    expect(r[4]).toEqual({ nome: "Qui", media: 200, dias: 2 });
    expect(r[0].media).toBe(50);
    expect(r[1].dias).toBe(0);
  });
});
