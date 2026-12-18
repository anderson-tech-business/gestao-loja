import { describe, expect, it } from "vitest";
import { acharChave, chaveValida, diferencaTotal, dvChave, infoDaChave, lerXmlNota } from "./nota";

// Monta uma chave válida: SP(35), dez/2026, CNPJ, modelo 55, série 1, número 1234.
const base = "35" + "2612" + "12345678000195" + "55" + "001" + "000001234" + "1" + "12345678";
const chave = base + dvChave(base);

describe("chave de acesso", () => {
  it("valida e recusa dígito errado", () => {
    expect(chave).toHaveLength(44);
    expect(chaveValida(chave)).toBe(true);
    expect(chaveValida(chave.slice(0, 43) + ((Number(chave[43]) + 1) % 10))).toBe(false);
  });
  it("extrai CNPJ, número e mês", () => {
    expect(infoDaChave(chave)).toMatchObject({ cnpj: "12345678000195", numero: "1234", mes: "2026-12", modelo: "55", serie: "1" });
  });
  it("acha a chave no QR Code de NFC-e e no texto do DANFE", () => {
    expect(acharChave(`https://www.nfce.fazenda.sp.gov.br/qrcode?p=${chave}|2|1|1|ABC`)).toBe(chave);
    const espacada = chave.match(/.{4}/g)!.join(" ");
    expect(acharChave(`CHAVE DE ACESSO\n${espacada}\nConsulta de autenticidade`)).toBe(chave);
    expect(acharChave("sem chave 123")).toBeNull();
  });
});

describe("XML da NF-e", () => {
  const xml = `<?xml version="1.0"?><nfeProc><NFe><infNFe Id="NFe${chave}" versao="4.00">
    <ide><nNF>1234</nNF><dhEmi>2026-12-15T10:00:00-03:00</dhEmi></ide>
    <emit><CNPJ>12345678000195</CNPJ><xNome>ELETRO &amp; CIA LTDA</xNome></emit>
    <det nItem="1"><prod><xProd>CIMENTO CP II 50KG</xProd><uCom>sc</uCom><qCom>10.0000</qCom><vUnCom>35.5000</vUnCom><vProd>355.00</vProd></prod></det>
    <det nItem="2"><prod><xProd>AREIA MEDIA</xProd><uCom>M3</uCom><qCom>2</qCom><vUnCom>120</vUnCom><vProd>240.00</vProd></prod></det>
    <total><ICMSTot><vNF>595.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;
  it("lê fornecedor, itens e total", () => {
    const r = lerXmlNota(xml)!;
    expect(r).toMatchObject({ fornecedor: "ELETRO & CIA LTDA", cnpj: "12345678000195", numero: "1234", data_emissao: "2026-12-15", valor_total_nota: 595, chave_acesso: chave });
    expect(r.itens).toEqual([
      { descricao: "CIMENTO CP II 50KG", quantidade: 10, unidade: "SC", valor_unitario: 35.5, valor_total: 355 },
      { descricao: "AREIA MEDIA", quantidade: 2, unidade: "M3", valor_unitario: 120, valor_total: 240 },
    ]);
    expect(diferencaTotal(r.itens, r.valor_total_nota)).toBe(0);
  });
  it("aponta diferença entre itens e total", () => {
    expect(diferencaTotal([{ valor_total: 10.1 }, { valor_total: 0.2 }], 10.5)).toBe(0.2);
  });
  it("arquivo que não é nota", () => {
    expect(lerXmlNota("<html></html>")).toBeNull();
  });
});
