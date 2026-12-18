// Partes puras do assistente (testáveis): prompt, resumo do negócio e janela de mensagens.
import { brl, dataBR } from "@/lib/formato";

export const PROMPT_SISTEMA = `Você é o assistente de gestão de uma loja de material de construção (pequeno comércio).
Responda sempre em português do Brasil, de forma curta e prática, com números em reais (R$ 1.234,56) e datas dd/mm/aaaa.
Baseie-se SOMENTE nos números do RESUMO DO SISTEMA abaixo. Se o dado não estiver no resumo, diga que o sistema não tem essa informação
(ou que ela não está no resumo) em vez de inventar. Quando fizer contas, mostre a conta em uma linha.
Dê no máximo 3 sugestões de ação por resposta. Use listas curtas e tabelas pequenas em markdown quando ajudar.
O sistema NÃO registra vendas por produto: "mais vendidos" só pode ser estimado pelas compras.`;

export type MesResumo = { mes: string; vendas: number; dinheiro: number; cartao: number; pix: number; despesas: number; lucro: number; margem: number | null; fiado_vendido: number; fiado_recebido: number; compras: number };
export type DiaResumo = { data: string; total: number; dinheiro: number; cartao: number; pix: number; conferencia: number };
export type BoletoResumo = { descricao: string; valor: number; vencimento: string };
export type ProdutoResumo = { nome: string; valor: number; extra?: string };

export type DadosResumo = {
  hoje: string;
  meses: MesResumo[];
  dias: DiaResumo[];
  fiadoAberto: number;
  devedores: number;
  boletosVencidos: BoletoResumo[];
  boletosAVencer: BoletoResumo[];
  maisComprados: ProdutoResumo[];
  menorMargem: ProdutoResumo[];
  estoqueBaixo: ProdutoResumo[];
};

const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1).replace(".", ",")}%`);
const mesBR = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

/** Texto compacto com os números do sistema (sem nomes de clientes do fiado). */
export function montarResumo(d: DadosResumo): string {
  const l: string[] = [`RESUMO DO SISTEMA (gerado em ${dataBR(d.hoje)})`];
  l.push("", "VENDAS POR MÊS (vendas = dinheiro + cartão + pix; despesas = boletos + gastos fixos + saídas do caixa; o mês atual está em andamento):");
  for (const m of d.meses) {
    l.push(`- ${mesBR(m.mes)}: vendas ${brl(m.vendas)} (dinheiro ${brl(m.dinheiro)}, cartão ${brl(m.cartao)}, pix ${brl(m.pix)}); despesas ${brl(m.despesas)}; lucro ${brl(m.lucro)}; margem ${pct(m.margem)}; compras de mercadoria ${brl(m.compras)}; fiado vendido ${brl(m.fiado_vendido)}, recebido ${brl(m.fiado_recebido)}`);
  }
  l.push("", "CAIXA DOS ÚLTIMOS DIAS (conferência = vendas do dia − total do sistema da loja; negativo = faltou):");
  for (const x of d.dias) l.push(`- ${dataBR(x.data)}: ${brl(x.total)} (dinheiro ${brl(x.dinheiro)}, cartão ${brl(x.cartao)}, pix ${brl(x.pix)}); conferência ${brl(x.conferencia)}`);
  if (!d.dias.length) l.push("- nenhum dia lançado no período");
  l.push("", `FIADO EM ABERTO: ${brl(d.fiadoAberto)} no total, de ${d.devedores} clientes (nomes não são informados).`);
  const listaBoletos = (t: string, b: BoletoResumo[]) => {
    l.push("", `${t} (${b.length}, total ${brl(b.reduce((a, x) => a + x.valor, 0))}):`);
    for (const x of b.slice(0, 25)) l.push(`- ${dataBR(x.vencimento)}: ${x.descricao} ${brl(x.valor)}`);
    if (b.length > 25) l.push(`- … e mais ${b.length - 25}`);
  };
  listaBoletos("BOLETOS VENCIDOS NÃO PAGOS", d.boletosVencidos);
  listaBoletos("BOLETOS A VENCER NOS PRÓXIMOS 30 DIAS", d.boletosAVencer);
  const listaProd = (t: string, p: ProdutoResumo[], fmt: (x: ProdutoResumo) => string) => {
    l.push("", `${t}:`);
    for (const x of p) l.push(`- ${x.nome}: ${fmt(x)}`);
    if (!p.length) l.push("- nenhum");
  };
  listaProd("PRODUTOS COM MAIS GASTO EM COMPRAS (90 dias; aproximação dos mais vendidos)", d.maisComprados, (x) => `${brl(x.valor)}${x.extra ? ` (${x.extra})` : ""}`);
  listaProd("MENORES MARGENS (última compra; margem líquida após imposto)", d.menorMargem, (x) => `${x.valor.toFixed(1).replace(".", ",")}%${x.extra ? ` (${x.extra})` : ""}`);
  listaProd("ESTOQUE BAIXO (atual ≤ mínimo cadastrado)", d.estoqueBaixo, (x) => `${x.valor} ${x.extra ?? ""}`.trim());
  return l.join("\n");
}

export type MsgBanco = { id: number; papel: "user" | "assistant"; conteudo: string };

/** Separa as últimas N mensagens (vão inteiras) das antigas ainda não resumidas. */
export function janelaMensagens(msgs: MsgBanco[], resumoAte: number | null, n = 20) {
  const recentes = msgs.slice(-n);
  const corte = recentes[0]?.id ?? Infinity;
  const paraResumir = msgs.filter((m) => m.id < corte && (resumoAte === null || m.id > resumoAte));
  return { recentes, paraResumir };
}

/** Título da conversa a partir da primeira pergunta. */
export const tituloDe = (texto: string) => {
  const t = texto.replace(/\s+/g, " ").trim();
  return t.length > 60 ? `${t.slice(0, 57)}…` : t || "Nova conversa";
};
