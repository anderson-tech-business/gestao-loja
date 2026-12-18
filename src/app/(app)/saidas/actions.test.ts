import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ inseridos: [] as Record<string, unknown>[], afetadas: [] as { id: number }[] }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/permissoes", () => {
  const resposta = () => ({ eq: () => ({ select: async () => ({ data: banco.afetadas, error: null }) }) });
  return {
    exigirModulo: async () => ({
      sb: { from: () => ({ insert: async (l: Record<string, unknown>[]) => { banco.inseridos = l; return { error: null }; }, update: resposta, delete: resposta }) },
    }),
  };
});

import { hojeISO } from "@/lib/formato";
import { alternarPagoBoleto, excluirBoleto, salvarBoleto } from "./actions";

function boleto(campos: Record<string, string>, parcelas: [string, string][]) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ id: "", descricao: "TESTE", vencimento: parcelas[0][0], quantidade: String(parcelas.length), ...campos })) fd.set(k, v);
  for (const [d, v] of parcelas) { fd.append("datas", d); fd.append("valores", v); }
  return fd;
}
const so = (campos: Record<string, string>) => { const fd = new FormData(); for (const [k, v] of Object.entries(campos)) fd.set(k, v); return fd; };

describe("salvarBoleto", () => {
  beforeEach(() => { banco.inseridos = []; banco.afetadas = []; });

  it("grava como pago quando a opção está marcada", async () => {
    const r = await salvarBoleto(null, boleto({ valor: "100,00", pago: "on" }, [["2027-01-10", "100,00"]]));
    expect(r?.ok).toBeTruthy();
    expect(banco.inseridos[0]).toMatchObject({ pago: true, pago_em: hojeISO(), valor: 100 });
  });
  it.each([["1234.56", 1234.56], ["R$ 100,00", 100], ["1.500", 1500]])("aceita o valor %s", async (texto, valor) => {
    const r = await salvarBoleto(null, boleto({ valor: texto }, [["2027-01-10", texto]]));
    expect(r?.erro).toBeUndefined();
    expect(banco.inseridos[0]).toMatchObject({ valor, pago: false, pago_em: null });
  });
  it("não ignora “já está pago” em compra parcelada", async () => {
    const r = await salvarBoleto(null, boleto({ valor: "100", pago: "on" }, [["2027-01-10", "50"], ["2027-02-10", "50"]]));
    expect(r?.erro).toBeTruthy();
    expect(banco.inseridos).toEqual([]);
  });
  it("recusa data vazia", async () => {
    expect((await salvarBoleto(null, boleto({ valor: "100" }, [["", "100"]])))?.erro).toBeTruthy();
  });
  it("não diz que gravou quando nenhuma linha foi atingida", async () => {
    const editar = () => salvarBoleto(null, so({ id: "9", descricao: "X", valor: "10", vencimento: "2027-01-10" }));
    expect((await editar())?.erro).toMatch(/Nada foi gravado/);
    expect((await alternarPagoBoleto(null, so({ id: "9", pago: "1" })))?.erro).toMatch(/Nada foi gravado/);
    expect((await excluirBoleto(null, so({ id: "9" })))?.erro).toMatch(/Nada foi gravado/);
    banco.afetadas = [{ id: 9 }];
    expect((await editar())?.ok).toBe("Boleto atualizado.");
  });
});
