import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({
  meses: [] as { mes_referencia: string; saldo: number }[], vendaId: null as number | null,
  inseridos: [] as Record<string, unknown>[], gravado: null as Record<string, unknown> | null, rpc: [] as unknown[],
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/permissoes", () => ({
  exigirModulo: async () => ({
    sb: {
      rpc: async (...a: unknown[]) => { banco.rpc = a; return { error: null }; },
      from: (tabela: string) => ({
        select: () => ({
          eq: () => tabela === "v_fiado_cliente_mes"
            ? Promise.resolve({ data: banco.meses, error: null })
            : { maybeSingle: async () => ({ data: { venda_id: banco.vendaId } }) },
        }),
        insert: async (l: Record<string, unknown>[]) => { banco.inseridos = l; return { error: null }; },
        update: (g: Record<string, unknown>) => ({ eq: () => ({ select: async () => { banco.gravado = g; return { data: [{ id: 1 }], error: null }; } }) }),
        delete: () => ({ eq: () => ({ select: async () => ({ data: [{ id: 1 }], error: null }) }) }),
      }),
    },
  }),
}));

import { excluirFiado, juntarClientes, receberFiado, salvarContato } from "./actions";

const fd = (campos: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(campos)) f.set(k, v); return f; };
const pagamento = (valor: string) => fd({ cliente_id: "1", valor, data: "2026-12-18", forma: "pix" });

describe("fiado", () => {
  beforeEach(() => {
    Object.assign(banco, { meses: [{ mes_referencia: "2026-11-01", saldo: 80 }, { mes_referencia: "2026-08-01", saldo: 100 }], vendaId: null, inseridos: [], gravado: null, rpc: [] });
  });

  it("abate o pagamento do mês mais antigo para o mais novo", async () => {
    expect((await receberFiado(null, pagamento("130")))?.ok).toMatch(/Ainda deve/);
    expect(banco.inseridos).toMatchObject([{ mes_referencia: "2026-08-01", valor: 100, forma: "pix" }, { mes_referencia: "2026-11-01", valor: 30 }]);
  });
  it("recusa pagamento maior que a dívida", async () => {
    expect((await receberFiado(null, pagamento("180,01")))?.erro).toMatch(/não pode ser maior/);
    expect(banco.inseridos).toEqual([]);
  });
  it("não exclui fiado que veio de uma venda", async () => {
    banco.vendaId = 7;
    expect((await excluirFiado(null, fd({ id: "1" })))?.erro).toMatch(/cancele a venda/);
    banco.vendaId = null;
    expect((await excluirFiado(null, fd({ id: "1" })))?.ok).toBeTruthy();
  });
  it("guarda o telefone só com números e mantém o limite quando o campo não veio", async () => {
    expect((await salvarContato(null, fd({ id: "1", telefone: "(84) 99999-0000" })))?.ok).toBeTruthy();
    expect(banco.gravado).toEqual({ telefone: "84999990000" });
    expect((await salvarContato(null, fd({ id: "1", telefone: "123" })))?.erro).toMatch(/Telefone inválido/);
  });
  it("junta os cadastros no sentido certo", async () => {
    await juntarClientes(null, fd({ origem: "5", destino: "4" }));
    expect(banco.rpc).toEqual(["juntar_clientes", { p_origem: 5, p_destino: 4 }]);
  });
});
