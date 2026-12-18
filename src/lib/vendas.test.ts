import { describe, expect, it } from "vitest";
import { diaSemana, diferencasCaixa, distribuirPagamento, faltaPagar, periodoParcial, preverCaixa, quitacaoDoMes, reposicao, totaisVenda, valorEstoque } from "./calculos";
import { lerTelefone, linkWhatsApp, mensagemCobranca, telefoneBR } from "./formato";

const meses = [{ mes_referencia: "2026-10-01", saldo: 1000 }, { mes_referencia: "2026-11-01", saldo: -50 }];

describe("quitar um mês", () => {
  it("desconta o crédito de outro mês", () => {
    expect(quitacaoDoMes(meses, "2026-10-01")).toBe(950);
    expect(quitacaoDoMes([...meses, { mes_referencia: "2026-12-01", saldo: "200.00" }], "2026-12-01")).toBe(200);
    expect(quitacaoDoMes(meses, "2026-11-01")).toBe(0);
    expect(quitacaoDoMes([{ mes_referencia: "2026-10-01", saldo: 20 }, { mes_referencia: "2026-11-01", saldo: -30 }], "2026-10-01")).toBe(0);
  });
});

describe("receber fiado de qualquer valor", () => {
  const dois = [{ mes_referencia: "2026-11-01", saldo: 30 }, { mes_referencia: "2026-10-01", saldo: 20.1 }];
  it("paga primeiro o mês mais antigo", () => {
    expect(distribuirPagamento(dois, 35)).toEqual({ partes: [{ mes_referencia: "2026-10-01", valor: 20.1 }, { mes_referencia: "2026-11-01", valor: 14.9 }], sobra: 0 });
  });
  it("informa o que passou da dívida", () => {
    expect(distribuirPagamento(dois, 60).sobra).toBe(9.9);
    expect(distribuirPagamento([], 10)).toEqual({ partes: [], sobra: 10 });
  });
});

describe("venda", () => {
  it("soma itens fracionados e desconto", () => {
    expect(totaisVenda([{ quantidade: 1.5, preco: 10.35 }, { quantidade: 3, preco: 0.1 }], 0.83)).toEqual({ subtotal: 15.83, total: 15 });
    expect(faltaPagar(15, [10, 4.9])).toBe(0.1);
    expect(faltaPagar(15, [20])).toBe(-5);
  });
});

describe("estoque", () => {
  it("usa a contagem quando existe e a última compra quando não", () => {
    expect(valorEstoque([
      { contado: 10, ultimaQuantidade: 100, custo: 2 }, { contado: 0, ultimaQuantidade: 5, custo: 9 },
      { contado: null, ultimaQuantidade: 4, custo: 5 }, { contado: null, ultimaQuantidade: null, custo: null },
    ])).toEqual({ total: 40, contados: 2, estimados: 1 });
  });
  it("sugere reposição", () => {
    expect(reposicao(2, 5)).toBe(8);
    expect(reposicao(0, 0)).toBe(1);
    expect(reposicao(6, 5)).toBeNull();
    expect(reposicao(null, 5)).toBeNull();
  });
});

describe("previsão de caixa", () => {
  it("põe a conta vencida no primeiro dia e acha o dia em que falta", () => {
    expect(diaSemana("2026-12-18")).toBe(5);
    const r = preverCaixa({ inicio: "2026-12-18", dias: 3, saldoInicial: 100, medias: [0, 0, 0, 0, 0, 50, 10],
      contas: [{ data: "2026-12-01", valor: 120 }, { data: "2026-12-19", valor: 45 }, { data: "2027-03-01", valor: 999 }] });
    expect(r.linhas.map((l) => l.saldo)).toEqual([30, -5, -5]);
    expect(r.primeiroNegativo?.data).toBe("2026-12-19");
    expect(r.menor.saldo).toBe(-5);
  });
});

describe("diferenças do caixa", () => {
  it("separa falta e sobra e ignora dia sem sistema", () => {
    const r = diferencasCaixa([
      { data: "2026-12-14", sistema: 100, conferencia: -20 }, { data: "2026-12-15", sistema: 100, conferencia: 8 },
      { data: "2026-12-16", sistema: 100, conferencia: 5 }, { data: "2026-12-17", sistema: 0, conferencia: 300 },
    ]);
    expect(r).toMatchObject({ conferidos: 3, falta: 20, sobra: 8 });
    expect(r.porDiaSemana[1]).toEqual({ nome: "Seg", dias: 1, total: 20 });
  });
});

describe("mês em andamento", () => {
  it("compara os mesmos dias, respeitando meses curtos", () => {
    expect(periodoParcial("2026-11", 17)).toEqual({ inicio: "2026-11-01", fim: "2026-11-17" });
    expect(periodoParcial("2026-02", 30).fim).toBe("2026-02-28");
  });
});

describe("cobrança", () => {
  it("lê telefones escritos de vários jeitos", () => {
    for (const t of ["(84) 99999-0000", "+55 84 99999-0000", "084999990000"]) expect(lerTelefone(t)).toBe("84999990000");
    expect(lerTelefone("8433330000")).toBe("8433330000");
    expect(lerTelefone("99999-0000")).toBeNull();
    expect(telefoneBR("84999990000")).toBe("(84) 99999-0000");
  });
  it("monta a mensagem e o link", () => {
    const m = mensagemCobranca("ÉDER DA SILVA", 1234.5, "2026-08-01");
    expect(m).toMatch(/^Olá, Éder!/);
    expect(m).toContain("R$ 1.234,50, com compras desde agosto de 2026.");
    expect(linkWhatsApp("84999990000", "a b&c")).toBe("https://wa.me/5584999990000?text=a%20b%26c");
  });
});
