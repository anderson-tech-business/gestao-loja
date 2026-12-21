import { describe, expect, it } from "vitest";
import { parcela } from "./calculos";
import { periodoParam } from "./formato";

describe("período de/até dos boletos", () => {
  it("sem datas, vale o mês inteiro (inclusive fevereiro e bissexto)", () => {
    expect(periodoParam(undefined, undefined, "2026-12")).toEqual({ de: "2026-12-01", ate: "2026-12-31", mesInteiro: true });
    expect(periodoParam(undefined, undefined, "2027-02")).toEqual({ de: "2027-02-01", ate: "2027-02-28", mesInteiro: true });
    expect(periodoParam(undefined, undefined, "2028-02").ate).toBe("2028-02-29");
  });
  it("usa as datas digitadas", () => {
    expect(periodoParam("2026-12-10", "2026-12-20", "2026-12")).toEqual({ de: "2026-12-10", ate: "2026-12-20", mesInteiro: false });
  });
  it("aceita período que cruza meses", () => {
    expect(periodoParam("2026-12-15", "2027-01-20", "2026-12")).toEqual({ de: "2026-12-15", ate: "2027-01-20", mesInteiro: false });
  });
  it("só uma das datas: a outra vem do mês", () => {
    expect(periodoParam("2026-12-10", undefined, "2026-12")).toMatchObject({ de: "2026-12-10", ate: "2026-12-31" });
    expect(periodoParam(undefined, "2026-12-05", "2026-12")).toMatchObject({ de: "2026-12-01", ate: "2026-12-05" });
  });
  it("datas invertidas são trocadas", () => {
    expect(periodoParam("2026-12-20", "2026-12-10", "2026-12")).toMatchObject({ de: "2026-12-10", ate: "2026-12-20" });
  });
  it("datas inválidas caem no mês", () => {
    expect(periodoParam("2026-02-31", "lixo", "2026-12")).toMatchObject({ de: "2026-12-01", ate: "2026-12-31" });
    expect(periodoParam(["2026-12-03", "x"], "", "2026-12")).toMatchObject({ de: "2026-12-03", ate: "2026-12-31" });
  });
  it("período limitado a 366 dias", () => {
    expect(periodoParam("2026-01-01", "2030-01-01", "2026-12").ate).toBe("2027-01-01");
  });
});

describe("parcela lida do texto do boleto", () => {
  it("entende 4X2 e ignora texto sem parcela", () => {
    expect(parcela("ELETROLESTE 4X2")).toEqual({ parcela: 2, total: 4 });
    expect(parcela("CIMENTO VOTORAM")).toBeNull();
  });
});
