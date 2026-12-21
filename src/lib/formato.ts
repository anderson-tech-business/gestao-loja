// Formatação pt-BR e datas no fuso da loja (America/Sao_Paulo).
export const FUSO = "America/Sao_Paulo";

const moeda = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1234.5 → "R$ 1.234,50" */
export function brl(v: number | string | null | undefined): string {
  return `R$ ${moeda.format(Number(v ?? 0))}`;
}

const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

const milesimos = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

/** Quantidade para editar, sem perder casas: 1.125 → "1,125", 1500 → "1.500". */
export function qtd(v: number | string | null | undefined): string {
  return milesimos.format(Number(v ?? 0));
}

const moedaFina = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 6 });

/** Custo unitário, que pode ter frações de centavo: 0.035 → "0,035", 8.7 → "8,70". */
export function custo(v: number | string | null | undefined): string {
  return moedaFina.format(Number(v ?? 0));
}

/** Percentuais e quantidades sem zeros sobrando: 8 → "8", 42.3 → "42,3". */
export function dec(v: number | string | null | undefined): string {
  return decimal.format(Number(v ?? 0));
}

/** 1234.5 → "1.234,50" */
export function num(v: number | string | null | undefined): string {
  return moeda.format(Number(v ?? 0));
}

/** Converte "1.234,56", "1234.56", "1.500" (mil e quinhentos), "(10,00)" em número. Retorna null se inválido. */
export function lerValor(txt: string | null | undefined): number | null {
  let s = String(txt ?? "").replace(/R\$|\s/g, "");
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || s.startsWith("-");
  s = s.replace(/[()\-]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); // ponto de milhar
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

/** Data ISO (aaaa-mm-dd) de hoje em São Paulo. */
export function hojeISO(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

/** Soma dias a uma data ISO, sem depender do fuso do servidor. */
export function somarDias(iso: string, dias: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1, d + dias));
  return t.toISOString().slice(0, 10);
}

/** Diferença em dias entre duas datas ISO (b − a). */
export function diasEntre(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** "2026-12-16" → "16/12/2026" */
export function dataBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

/** "2026-12-16" → "16/12" */
export function diaMes(iso: string): string {
  return dataBR(iso).slice(0, 5);
}

const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "2026-12" ou "2026-12-01" → "dezembro de 2026" */
export function nomeMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const nome = NOMES_MES[m - 1];
  return `${nome[0].toUpperCase()}${nome.slice(1)} de ${a}`;
}

/** Mês (aaaa-mm) válido a partir de um parâmetro; padrão: mês atual em SP. */
export function mesParam(v: string | string[] | undefined, hoje = hojeISO()): string {
  const s = Array.isArray(v) ? v[0] : v;
  return s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : hoje.slice(0, 7);
}

/** Data aaaa-mm-dd que existe no calendário (recusa 31/02, que o Date.parse aceita). */
export function isoValida(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s;
}

export function dataParam(v: string | string[] | undefined, padrao: string): string {
  const s = Array.isArray(v) ? v[0] : v;
  return isoValida(s) ? s : padrao;
}

/** Desloca um mês aaaa-mm em n meses. */
export function deslocarMes(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1 + n, 1));
  return t.toISOString().slice(0, 7);
}

/** Primeiro e último dia (ISO) de um mês aaaa-mm. */
export function limitesMes(mes: string): { inicio: string; fim: string } {
  const inicio = `${mes}-01`;
  const fim = somarDias(`${deslocarMes(mes, 1)}-01`, -1);
  return { inicio, fim };
}

/**
 * Período de datas (de/até) vindo da URL. Sem datas válidas, vale o mês inteiro.
 * Datas invertidas são trocadas; o período é limitado a 366 dias a partir de "de".
 */
export function periodoParam(
  de: string | string[] | undefined,
  ate: string | string[] | undefined,
  mes: string,
): { de: string; ate: string; mesInteiro: boolean } {
  const { inicio, fim } = limitesMes(mes);
  let a = dataParam(de, inicio);
  let b = dataParam(ate, fim);
  if (a > b) [a, b] = [b, a];
  const limite = somarDias(a, 365);
  if (b > limite) b = limite;
  return { de: a, ate: b, mesInteiro: a === inicio && b === fim };
}

export function texto(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

/** plural(1, "boleto") → "1 boleto"; plural(2, "boleto") → "2 boletos". */
export function plural(n: number, singular: string, pluralForma = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralForma}`;
}

/** Telefone só com DDD + número (10 ou 11 dígitos), sem o 55; null se não parecer um telefone do Brasil. */
export function lerTelefone(txt: string | null | undefined): string | null {
  const d = String(txt ?? "").replace(/\D/g, "").replace(/^0+/, "");
  const n = d.length > 11 && d.startsWith("55") ? d.slice(2) : d;
  return /^[1-9]\d{9,10}$/.test(n) ? n : null;
}

/** "84999990000" → "(84) 99999-0000" */
export function telefoneBR(t: string | null | undefined): string {
  return t ? t.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3") : "";
}

/** Link que abre a conversa no WhatsApp com o texto pronto (quem envia é a pessoa). Sem telefone, escolhe o contato lá. */
export function linkWhatsApp(telefone: string | null | undefined, mensagem: string): string {
  return `https://wa.me/${telefone ? `55${telefone}` : ""}?text=${encodeURIComponent(mensagem)}`;
}

/** Mensagem de cobrança do fiado. */
export function mensagemCobranca(nome: string, total: number, desde: string | null): string {
  const primeiro = nome.trim().split(/\s+/)[0].toLowerCase().replace(/^\p{L}/u, (c) => c.toUpperCase());
  return `Olá, ${primeiro}! Tudo bem? Aqui é da loja. Consta no seu fiado o valor de ${brl(total)}${desde ? `, com compras desde ${nomeMes(desde).toLowerCase()}` : ""}. `
    + "Quando puder, passe aqui ou me avise para combinarmos o pagamento. Se já pagou, me diga que eu confiro. Obrigado!";
}

/** Como o cliente pagou o fiado. */
export const FORMAS_FIADO = { dinheiro: "Dinheiro", pix: "Pix", cartao: "Cartão" } as const;
