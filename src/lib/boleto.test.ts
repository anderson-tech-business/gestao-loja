import { describe, expect, it } from "vitest";
import { acharBoletoNoTexto, barrasParaLinha, formatarLinha, lerBoleto, linhaParaBarras, mod10, mod11Bancario, vencimentoPeloFator } from "./boleto";

// Monta um código de barras bancário válido: banco 341, moeda 9, fator, valor e campo livre.
function barrasBancario(fator: number, centavos: number, livre = "1234567890123456789012345") {
  const semDv = `3419${String(fator).padStart(4, "0")}${String(centavos).padStart(10, "0")}${livre}`;
  return semDv.slice(0, 4) + mod11Bancario(semDv) + semDv.slice(4);
}

describe("dígitos verificadores", () => {
  it("módulo 10 e 11 em exemplos conhecidos", () => {
    expect(mod10("001905009")).toBe(5);
    expect(mod11Bancario("0019373700000001000500940144816060680935031")).toBe(3);
  });
});

describe("fator de vencimento", () => {
  it("antes da virada de 2025", () => {
    expect(vencimentoPeloFator(1000, "2000-07-01")).toBe("2000-07-03");
  });
  it("depois da virada: fator 1000 = 22/02/2025", () => {
    expect(vencimentoPeloFator(1000, "2026-12-18")).toBe("2025-02-22");
    expect(vencimentoPeloFator(1665, "2026-12-18")).toBe("2026-12-19");
  });
  it("fator zero = sem vencimento", () => {
    expect(vencimentoPeloFator(0, "2026-12-18")).toBeNull();
  });
});

describe("lerBoleto", () => {
  const barras = barrasBancario(1665, 123456);
  const linha = barrasParaLinha(barras);

  it("ida e volta barras ↔ linha", () => {
    expect(linha).toHaveLength(47);
    expect(linhaParaBarras(linha)).toBe(barras);
  });
  it("lê valor e vencimento da linha formatada", () => {
    const r = lerBoleto(formatarLinha(linha), "2026-12-18");
    expect(r).toMatchObject({ tipo: "bancario", valor: 1234.56, vencimento: "2026-12-19", banco: "341", barras });
  });
  it("lê pelo código de barras também", () => {
    expect(lerBoleto(barras, "2026-12-18")?.linha).toBe(linha);
  });
  it("recusa dígito trocado", () => {
    const errada = linha.slice(0, 12) + ((Number(linha[12]) + 1) % 10) + linha.slice(13);
    expect(lerBoleto(errada, "2026-12-18")).toBeNull();
  });
  it("arrecadação (48 dígitos, módulo 10)", () => {
    const semDv = "8360000001234567890123456789012345678901234";
    const b = semDv.slice(0, 3) + mod10(semDv) + semDv.slice(3);
    const r = lerBoleto(barrasParaLinha(b), "2026-12-18");
    expect(r).toMatchObject({ tipo: "arrecadacao", valor: 123.45, vencimento: null });
    expect(r?.linha).toHaveLength(48);
  });
});

describe("acharBoletoNoTexto", () => {
  it("acha a linha no meio do texto de um PDF", () => {
    const linha = formatarLinha(barrasParaLinha(barrasBancario(1700, 50000)));
    const texto = `Beneficiário: ELETROLESTE LTDA\nVencimento 23/01/2027\n${linha}\nValor R$ 500,00`;
    expect(acharBoletoNoTexto(texto, "2026-12-18")).toMatchObject({ valor: 500, vencimento: "2027-01-23" });
  });
  it("texto sem boleto", () => {
    expect(acharBoletoNoTexto("CNPJ 12.345.678/0001-90 telefone 11 99999-9999", "2026-12-18")).toBeNull();
  });
});
