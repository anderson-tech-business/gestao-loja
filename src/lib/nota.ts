/** Nota fiscal de compra: chave de acesso (44 dígitos) e leitura do XML da NF-e/NFC-e. Sem IA. */

export type ItemNota = { descricao: string; quantidade: number; unidade: string; valor_unitario: number; valor_total: number };
export type DadosNota = {
  fornecedor: string; cnpj: string; numero: string; data_emissao: string | null;
  itens: ItemNota[]; valor_total_nota: number | null; chave_acesso: string | null;
};

/** Dígito verificador da chave (módulo 11, pesos 2..9; resto 0 ou 1 dá 0). */
export function dvChave(chave43: string) {
  let soma = 0;
  let peso = 2;
  for (let i = chave43.length - 1; i >= 0; i--) {
    soma += Number(chave43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const r = soma % 11;
  return r < 2 ? 0 : 11 - r;
}

export const chaveValida = (c: string) => /^\d{44}$/.test(c) && Number(c[43]) === dvChave(c.slice(0, 43));

/** O que a própria chave informa: CNPJ do emitente, modelo, série, número e mês de emissão. */
export function infoDaChave(c: string) {
  return {
    cnpj: c.slice(6, 20),
    mes: `20${c.slice(2, 4)}-${c.slice(4, 6)}`,
    modelo: c.slice(20, 22), // 55 = NF-e, 65 = NFC-e
    serie: String(Number(c.slice(22, 25))),
    numero: String(Number(c.slice(25, 34))),
  };
}

/** Procura uma chave válida em texto (DANFE em PDF) ou no conteúdo de um QR Code de NFC-e. */
export function acharChave(texto: string): string | null {
  const blocos = texto.match(/\d[\d\s.]{42,70}\d/g) ?? [];
  for (const b of [...blocos, texto]) {
    const d = b.replace(/\D/g, "");
    for (let i = 0; i + 44 <= d.length; i++) {
      const c = d.slice(i, i + 44);
      if (chaveValida(c)) return c;
    }
  }
  return null;
}

const tag = (xml: string, nome: string) => xml.match(new RegExp(`<${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</${nome}>`))?.[1]?.trim() ?? "";
const bloco = (xml: string, nome: string) => tag(xml, nome);
const numero = (s: string) => (s ? Number(s) : 0);
const desescapar = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

/** Lê o XML da NF-e/NFC-e (nfeProc ou NFe). Devolve null se não for uma nota. */
export function lerXmlNota(xml: string): DadosNota | null {
  const inf = xml.match(/<infNFe[^>]*>([\s\S]*?)<\/infNFe>/);
  if (!inf) return null;
  const corpo = inf[1];
  const idChave = inf[0].match(/Id="NFe(\d{44})"/)?.[1] ?? null;
  const emit = bloco(corpo, "emit");
  const ide = bloco(corpo, "ide");
  const itens = [...corpo.matchAll(/<det[^>]*>([\s\S]*?)<\/det>/g)].map((m) => {
    const prod = bloco(m[1], "prod");
    return {
      descricao: desescapar(tag(prod, "xProd")),
      quantidade: numero(tag(prod, "qCom")),
      unidade: tag(prod, "uCom").toUpperCase(),
      valor_unitario: numero(tag(prod, "vUnCom")),
      valor_total: numero(tag(prod, "vProd")),
    };
  });
  const emissao = tag(ide, "dhEmi") || tag(ide, "dEmi");
  return {
    fornecedor: desescapar(tag(emit, "xFant") || tag(emit, "xNome")),
    cnpj: tag(emit, "CNPJ"),
    numero: tag(ide, "nNF"),
    data_emissao: /^\d{4}-\d{2}-\d{2}/.test(emissao) ? emissao.slice(0, 10) : null,
    itens,
    valor_total_nota: tag(bloco(corpo, "ICMSTot"), "vNF") ? numero(tag(bloco(corpo, "ICMSTot"), "vNF")) : null,
    chave_acesso: idChave && chaveValida(idChave) ? idChave : null,
  };
}

/** Diferença entre a soma dos itens e o total da nota (em reais; 0 se não houver total). */
export function diferencaTotal(itens: Pick<ItemNota, "valor_total">[], total: number | null) {
  if (total === null) return 0;
  const soma = itens.reduce((a, i) => a + Math.round(i.valor_total * 100), 0);
  return (Math.round(total * 100) - soma) / 100;
}
