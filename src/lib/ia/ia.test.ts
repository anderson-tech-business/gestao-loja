import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ordemProvedores } from "./config";
import { comFailover, comUmaRepeticao, IaIndisponivel, validarJson } from "./failover";
import { ErroProvedor, lerSSE } from "./provedores";

describe("ordemProvedores", () => {
  it("segue a ordem, ignora quem não tem chave e aceita modelo na própria lista", () => {
    const env = { AI_ORDEM_CHAT: "groq, gemini, zai:glm-x", GROQ_API_KEY: "g", ZAI_API_KEY: "z", AI_LIMITE_DIARIO_GROQ: "50" };
    const r = ordemProvedores("chat", env);
    expect(r.map((p) => p.id)).toEqual(["groq", "zai"]);
    expect(r[0]).toMatchObject({ modelo: "openai/gpt-oss-120b", limite: 50 });
    expect(r[1].modelo).toBe("glm-x");
  });
  it("OpenRouter só entra com modelo definido", () => {
    expect(ordemProvedores("visao", { OPENROUTER_API_KEY: "o" })).toEqual([]);
    expect(ordemProvedores("visao", { OPENROUTER_API_KEY: "o", AI_MODELO_VISAO_OPENROUTER: "x/y:free" })[0].modelo).toBe("x/y:free");
  });
});

const p = (id: "gemini" | "groq" | "zai", limite: number | null = null) => ({ id, modelo: "m", chave: "k", base: "b", limite });

describe("comFailover", () => {
  it("passa para o próximo em 429 e registra os dois", async () => {
    const reg = vi.fn();
    const r = await comFailover([p("gemini"), p("groq")], {}, async (x) => {
      if (x.id === "gemini") throw new ErroProvedor("HTTP 429", 429);
      return "ok";
    }, reg);
    expect(r.provedor.id).toBe("groq");
    expect(reg.mock.calls).toEqual([["gemini", false], ["groq", true]]);
  });
  it("pula quem chegou no limite do dia", async () => {
    const tentar = vi.fn(async () => "ok");
    const r = await comFailover([p("gemini", 10), p("zai")], { gemini: 10 }, tentar, () => {});
    expect(r.provedor.id).toBe("zai");
    expect(tentar).toHaveBeenCalledTimes(1);
  });
  it("todos falhando gera mensagem amigável", async () => {
    await expect(comFailover([p("gemini")], {}, async () => { throw new ErroProvedor("tempo esgotado"); }, () => {}))
      .rejects.toBeInstanceOf(IaIndisponivel);
  });
});

describe("validarJson e repetição", () => {
  const s = z.object({ valor: z.number() });
  it("aceita JSON com cercas de código", () => {
    expect(validarJson('```json\n{"valor": 2}\n```', s)).toEqual({ valor: 2 });
  });
  it("JSON inválido tenta mais uma vez", async () => {
    let n = 0;
    const r = await comUmaRepeticao(async () => validarJson(n++ === 0 ? "{quebrado" : '{"valor":1}', s));
    expect(r).toEqual({ valor: 1 });
  });
  it("formato errado vira erro de provedor (para trocar)", () => {
    expect(() => validarJson('{"valor":"x"}', s)).toThrow(ErroProvedor);
  });
});

describe("lerSSE", () => {
  it("junta os pedaços do streaming", async () => {
    const txt = 'data: {"choices":[{"delta":{"content":"Ol"}}]}\n\ndata: {"choices":[{"delta":{"content":"á"}}]}\n\ndata: [DONE]\n\n';
    const corpo = new Response(txt).body!;
    let saida = "";
    for await (const t of lerSSE(corpo)) saida += t;
    expect(saida).toBe("Olá");
  });
});
