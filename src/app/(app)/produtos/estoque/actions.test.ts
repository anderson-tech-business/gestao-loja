import { beforeEach, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ itens: null as unknown }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/permissoes", () => ({
  exigirModulo: async () => ({ sb: { rpc: async (_: string, p: { itens: unknown[] }) => { banco.itens = p.itens; return { data: p.itens.length, error: null }; } } }),
}));

import { salvarContagem } from "./actions";

const fd = (campos: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(campos)) f.set(k, v); return f; };
beforeEach(() => { banco.itens = null; });

it("grava só o que mudou; campo apagado volta a “sem contagem”", async () => {
  const r = await salvarContagem(null, fd({
    contado_1: "7,5", antes_contado_1: "", minimo_1: "2", antes_minimo_1: "2",
    contado_2: "", antes_contado_2: "4", contado_3: "9", antes_contado_3: "9",
  }));
  expect(r?.ok).toBeTruthy();
  expect(banco.itens).toEqual([{ id: 1, estoque: 7.5 }, { id: 2, estoque: null }]);
});

it("não grava nada quando uma quantidade é inválida ou nada mudou", async () => {
  expect((await salvarContagem(null, fd({ contado_1: "5", antes_contado_1: "", contado_2: "abc", antes_contado_2: "" })))?.erro).toBeTruthy();
  expect((await salvarContagem(null, fd({ contado_1: "5", antes_contado_1: "5" })))?.erro).toBeTruthy();
  expect(banco.itens).toBeNull();
});
