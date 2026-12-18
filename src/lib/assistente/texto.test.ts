import { describe, expect, it } from "vitest";
import { janelaMensagens, montarResumo, tituloDe, type MsgBanco } from "./texto";

const msgs = (n: number): MsgBanco[] => Array.from({ length: n }, (_, i) => ({ id: i + 1, papel: i % 2 ? "assistant" : "user", conteudo: `m${i + 1}` }));

describe("janelaMensagens", () => {
  it("até 20 mensagens: nada para resumir", () => {
    const r = janelaMensagens(msgs(12), null);
    expect(r.recentes).toHaveLength(12);
    expect(r.paraResumir).toHaveLength(0);
  });
  it("manda as 20 últimas e resume só o que ainda não foi resumido", () => {
    const r = janelaMensagens(msgs(30), 5);
    expect(r.recentes[0].id).toBe(11);
    expect(r.paraResumir.map((m) => m.id)).toEqual([6, 7, 8, 9, 10]);
  });
});

describe("tituloDe", () => {
  it("encurta perguntas longas", () => {
    expect(tituloDe("  como   foram as vendas? ")).toBe("como foram as vendas?");
    expect(tituloDe("x".repeat(100))).toHaveLength(58);
  });
});

describe("montarResumo", () => {
  it("traz números e nunca nomes de clientes do fiado", () => {
    const t = montarResumo({
      hoje: "2026-12-18",
      meses: [{ mes: "2026-11", vendas: 38465.74, dinheiro: 10000, cartao: 20000, pix: 8465.74, despesas: 40361.74, lucro: -1896, margem: -0.049, fiado_vendido: 0, fiado_recebido: 100, compras: 15000 }],
      dias: [{ data: "2026-12-17", total: 1500, dinheiro: 500, cartao: 700, pix: 300, conferencia: -20 }],
      fiadoAberto: 30850.8, devedores: 42,
      boletosVencidos: [{ descricao: "VILLAS DECCOR", valor: 504.04, vencimento: "2026-12-16" }],
      boletosAVencer: [],
      maisComprados: [{ nome: "CIMENTO 50", valor: 10838 }],
      menorMargem: [], estoqueBaixo: [],
    });
    expect(t).toContain("11/2026: vendas R$ 38.465,74");
    expect(t).toContain("margem -4,9%");
    expect(t).toContain("FIADO EM ABERTO: R$ 30.850,80 no total, de 42 clientes (nomes não são informados)");
    expect(t).toContain("16/12/2026: VILLAS DECCOR R$ 504,04");
    expect(t).toContain("conferência -R$ 20,00".replace("-R$ ", "R$ -"));
  });
});
