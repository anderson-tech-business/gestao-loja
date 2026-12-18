import { describe, expect, it } from "vitest";
import { zQuantidade, zQuantidadeOpcional } from "./acao";
import { dividirQuitacao } from "./calculos";
import { custo, lerValor, qtd } from "./formato";

describe("leitura de números digitados", () => {
  it("ponto decimal, ponto de milhar e vírgula", () => {
    expect(lerValor("10.5")).toBe(10.5);
    expect(lerValor("1234.56")).toBe(1234.56);
    expect(lerValor("1.500")).toBe(1500);
    expect(lerValor("1.234.567")).toBe(1234567);
    expect(lerValor("0.035")).toBe(0.035);
    expect(lerValor("R$ 1.234,56")).toBe(1234.56);
  });
  it("estoque: 10.5 não vira 105, vazio é null e texto é recusado", () => {
    expect(zQuantidadeOpcional.parse("10.5")).toBe(10.5);
    expect(zQuantidadeOpcional.parse("1.500")).toBe(1500);
    expect(zQuantidadeOpcional.parse("")).toBeNull();
    expect(zQuantidadeOpcional.safeParse("abc").success).toBe(false);
    expect(zQuantidade.safeParse("").success).toBe(false);
    expect(zQuantidade.parse("1.234,5")).toBe(1234.5);
  });
  it("o que a tela mostra para editar volta com o mesmo valor", () => {
    for (const n of [0, 1.125, 10.5, 1500, 1234567.891]) expect(lerValor(qtd(n))).toBe(n);
    for (const n of [0.035, 8.7, 1234.5, 0.123456]) expect(lerValor(custo(n))).toBe(n);
  });
});

describe("quitar tudo", () => {
  it("abate o crédito e soma exatamente o total devido", () => {
    const r = dividirQuitacao([
      { mes_referencia: "2026-12-01", saldo: -30 }, { mes_referencia: "2026-11-01", saldo: "50.00" }, { mes_referencia: "2026-10-01", saldo: 100 },
    ]);
    expect(r).toEqual([{ mes_referencia: "2026-10-01", valor: 70 }, { mes_referencia: "2026-11-01", valor: 50 }]);
  });
  it("sem crédito paga cada mês; crédito maior que a dívida não gera pagamento", () => {
    expect(dividirQuitacao([{ mes_referencia: "2026-10-01", saldo: 0.1 }, { mes_referencia: "2026-11-01", saldo: 0.2 }]).map((m) => m.valor)).toEqual([0.1, 0.2]);
    expect(dividirQuitacao([{ mes_referencia: "2026-10-01", saldo: 20 }, { mes_referencia: "2026-11-01", saldo: -20 }])).toEqual([]);
  });
});
