/**
 * Boletos: linha digitável (47 dígitos, bancário; 48 dígitos, arrecadação/convênio) e
 * código de barras (44 dígitos). Tudo calculado aqui, sem IA.
 */

export type LeituraBoleto = {
  tipo: "bancario" | "arrecadacao";
  linha: string; // só dígitos (47 ou 48)
  barras: string; // 44 dígitos
  valor: number | null;
  vencimento: string | null; // AAAA-MM-DD
  banco: string | null;
};

export const somenteDigitos = (s: string) => s.replace(/\D/g, "");

/** Módulo 10 (pesos 2,1 da direita para a esquerda). */
export function mod10(num: string) {
  let soma = 0;
  let peso = 2;
  for (let i = num.length - 1; i >= 0; i--) {
    let p = Number(num[i]) * peso;
    if (p > 9) p = Math.floor(p / 10) + (p % 10);
    soma += p;
    peso = peso === 2 ? 1 : 2;
  }
  const r = soma % 10;
  return r === 0 ? 0 : 10 - r;
}

/** Módulo 11 do boleto bancário (pesos 2..9); resultados 0, 10 e 11 viram 1. */
export function mod11Bancario(num: string) {
  let soma = 0;
  let peso = 2;
  for (let i = num.length - 1; i >= 0; i--) {
    soma += Number(num[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const dv = 11 - (soma % 11);
  return dv === 0 || dv === 10 || dv === 11 ? 1 : dv;
}

/** Módulo 11 da arrecadação (pesos 2..9); restos 0 e 1 dão 0, resto 10 dá 1 (FEBRABAN). */
export function mod11Arrecadacao(num: string) {
  let soma = 0;
  let peso = 2;
  for (let i = num.length - 1; i >= 0; i--) {
    soma += Number(num[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  if (resto === 0 || resto === 1) return 0;
  if (resto === 10) return 1;
  return 11 - resto;
}

const UM_DIA = 86_400_000;
const somar = (iso: string, dias: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + dias * UM_DIA).toISOString().slice(0, 10);

/**
 * Fator de vencimento: dias desde 07/10/1997. Em 22/02/2025 o fator chegou a 9999 e
 * recomeçou em 1000; escolhe a data possível mais próxima de hoje.
 */
export function vencimentoPeloFator(fator: number, hoje: string): string | null {
  if (!fator) return null;
  const candidatos = [somar("1997-10-07", fator)];
  if (fator >= 1000) candidatos.push(somar("2025-02-22", fator - 1000));
  const ref = Date.parse(`${hoje}T12:00:00Z`);
  return candidatos.sort((a, b) => Math.abs(Date.parse(`${a}T12:00:00Z`) - ref) - Math.abs(Date.parse(`${b}T12:00:00Z`) - ref))[0];
}

function lerBancarioDeBarras(barras: string, hoje: string): Omit<LeituraBoleto, "linha"> {
  const valor = Number(barras.slice(9, 19)) / 100;
  return {
    tipo: "bancario", barras, banco: barras.slice(0, 3),
    valor: valor > 0 ? valor : null,
    vencimento: vencimentoPeloFator(Number(barras.slice(5, 9)), hoje),
  };
}

function lerArrecadacaoDeBarras(barras: string): Omit<LeituraBoleto, "linha"> {
  // 3º dígito 6 ou 8: valor efetivo em reais; 7 ou 9: valor de referência (não usar).
  const efetivo = barras[2] === "6" || barras[2] === "8";
  const valor = efetivo ? Number(barras.slice(4, 15)) / 100 : 0;
  return { tipo: "arrecadacao", barras, banco: null, valor: valor > 0 ? valor : null, vencimento: null };
}

const dvArrecadacao = (barras: string) => (barras[2] === "6" || barras[2] === "7" ? mod10 : mod11Arrecadacao);

/** Código de barras (44) → linha digitável (47 ou 48). */
export function barrasParaLinha(barras: string): string {
  if (barras[0] === "8") {
    const dv = dvArrecadacao(barras);
    return [0, 11, 22, 33].map((i) => { const b = barras.slice(i, i + 11); return b + dv(b); }).join("");
  }
  const c1 = barras.slice(0, 4) + barras.slice(19, 24);
  const c2 = barras.slice(24, 34);
  const c3 = barras.slice(34, 44);
  return `${c1}${mod10(c1)}${c2}${mod10(c2)}${c3}${mod10(c3)}${barras[4]}${barras.slice(5, 19)}`;
}

/** Linha digitável (47 ou 48) → código de barras (44). */
export function linhaParaBarras(linha: string): string {
  if (linha.length === 48) return [0, 12, 24, 36].map((i) => linha.slice(i, i + 11)).join("");
  return linha.slice(0, 4) + linha[32] + linha.slice(33, 47) + linha.slice(4, 9) + linha.slice(10, 20) + linha.slice(21, 31);
}

/** Confere todos os dígitos verificadores do código de barras de 44 dígitos. */
export function barrasValido(barras: string): boolean {
  if (!/^\d{44}$/.test(barras)) return false;
  if (barras[0] === "8") return Number(barras[3]) === dvArrecadacao(barras)(barras.slice(0, 3) + barras.slice(4));
  return Number(barras[4]) === mod11Bancario(barras.slice(0, 4) + barras.slice(5));
}

/** Confere os dígitos de cada campo da linha digitável e o dígito geral. */
export function linhaValida(linha: string): boolean {
  if (/^\d{47}$/.test(linha)) {
    const ok = [[0, 9], [10, 20], [21, 31]].every(([a, b]) => Number(linha[b]) === mod10(linha.slice(a, b)));
    return ok && barrasValido(linhaParaBarras(linha));
  }
  if (/^8\d{47}$/.test(linha)) {
    const dv = dvArrecadacao(linha);
    const ok = [0, 12, 24, 36].every((i) => Number(linha[i + 11]) === dv(linha.slice(i, i + 11)));
    return ok && barrasValido(linhaParaBarras(linha));
  }
  return false;
}

/** Lê linha digitável ou código de barras (com ou sem pontos e espaços). Devolve null se não for válido. */
export function lerBoleto(entrada: string, hoje: string): LeituraBoleto | null {
  const d = somenteDigitos(entrada);
  let linha: string;
  let barras: string;
  if (d.length === 44) {
    if (!barrasValido(d)) return null;
    barras = d;
    linha = barrasParaLinha(d);
  } else if (d.length === 47 || d.length === 48) {
    if (!linhaValida(d)) return null;
    linha = d;
    barras = linhaParaBarras(d);
  } else return null;
  const base = barras[0] === "8" ? lerArrecadacaoDeBarras(barras) : lerBancarioDeBarras(barras, hoje);
  return { ...base, linha };
}

/** Formata a linha como aparece no boleto: 00000.00000 00000.000000 00000.000000 0 00000000000000. */
export function formatarLinha(linha: string): string {
  if (linha.length === 47) {
    return `${linha.slice(0, 5)}.${linha.slice(5, 10)} ${linha.slice(10, 15)}.${linha.slice(15, 21)} ${linha.slice(21, 26)}.${linha.slice(26, 32)} ${linha[32]} ${linha.slice(33)}`;
  }
  return [0, 12, 24, 36].map((i) => `${linha.slice(i, i + 11)}-${linha[i + 11]}`).join(" ");
}

/** Procura uma linha digitável válida dentro de um texto (ex.: extraído de um PDF). */
export function acharBoletoNoTexto(texto: string, hoje: string): LeituraBoleto | null {
  // Junta trechos de dígitos separados por pontos, espaços, hífens ou quebras.
  const candidatos = texto.match(/\d[\d.\s-]{42,80}\d/g) ?? [];
  for (const c of candidatos) {
    const d = somenteDigitos(c);
    for (const tam of [47, 48, 44]) {
      for (let i = 0; i + tam <= d.length; i++) {
        const r = lerBoleto(d.slice(i, i + tam), hoje);
        if (r) return r;
      }
    }
  }
  return null;
}
