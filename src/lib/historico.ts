import { brl, dataBR, nomeMes } from "./formato";

/** Nome de cada tabela como aparece na tela. */
export const TABELAS: Record<string, string> = {
  vendas: "Venda", fiados: "Fiado", fiado_pagamentos: "Pagamento de fiado", clientes: "Cliente", caixa_dias: "Caixa do dia",
  boletos: "Boleto", gastos_fixos: "Cadastro de gasto fixo", gastos_fixos_mes: "Gasto fixo do mês", produtos: "Produto",
  compras_produto: "Compra de produto", configuracoes: "Configuração", perfis: "Usuário",
};
const SO_NA_TELA = new Set(["vendas", "configuracoes", "perfis"]);

const CAMPOS: Record<string, string> = {
  nome: "nome", descricao: "descrição", valor: "valor", data: "data", vencimento: "vencimento", pago: "pago", data_pagamento: "data do pagamento",
  observacao: "observação", produtos: "produtos", mes_referencia: "mês", mes: "mês", telefone: "telefone", limite_fiado: "limite de fiado",
  ultima_cobranca: "última cobrança", estoque_atual: "estoque", estoque_minimo: "estoque mínimo", preco_compra: "preço de compra", preco_venda: "preço de venda",
  quantidade: "quantidade", abertura: "abertura", dinheiro: "dinheiro", cartao: "cartão", pix: "pix", fiado: "vendido fiado", saida: "saída", sistema: "sistema",
  pg_fiado: "fiado recebido", sangria: "sangria", dia_vencimento: "dia do vencimento", ativo: "ativo", codigo: "código", unidade: "unidade", fornecedor: "fornecedor",
  cliente_id: "cliente (nº)", categoria_id: "categoria (nº)", produto_id: "produto (nº)", soma_estoque: "soma no estoque", forma: "forma", admin: "administradora",
  permissoes: "permissões", motivo_cancelamento: "motivo do cancelamento", total: "total", aviso_boletos: "aviso de boletos", linha_digitavel: "linha digitável",
};
const DINHEIRO = new Set(["valor", "limite_fiado", "preco_compra", "preco_venda", "abertura", "dinheiro", "cartao", "pix", "fiado", "saida", "sistema", "pg_fiado", "sangria", "total"]);

function mostrar(campo: string, v: unknown, tabela: string): string {
  if (v === null || v === undefined || v === "") return "vazio";
  if (typeof v === "boolean") return v ? "sim" : "não";
  if ((campo === "mes" || campo === "mes_referencia") && typeof v === "string") return nomeMes(v).toLowerCase();
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return dataBR(v);
  if (DINHEIRO.has(campo) && tabela !== "configuracoes") return brl(Number(v));
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

export function descreverMudanca(h: { tabela: string; registro: string; acao: string; antes: Record<string, unknown> | null; depois: Record<string, unknown> | null }) {
  const linha = h.depois ?? h.antes ?? {};
  const desfazivel = !SO_NA_TELA.has(h.tabela) && !(h.acao === "criou" && h.depois?.venda_id);
  if (h.acao === "alterou") {
    // Campos calculados (normalizados, totais) não dizem nada a quem lê.
    const mudancas = Object.keys(h.depois ?? {}).filter((k) => k in CAMPOS)
      .map((k) => `${CAMPOS[k]}: ${mostrar(k, h.antes?.[k], h.tabela)} → ${mostrar(k, h.depois?.[k], h.tabela)}`);
    return { titulo: `nº ${h.registro}`, mudancas, desfazivel };
  }
  const partes = ["nome", "descricao", "data", "mes", "valor", "total", "quantidade", "preco_compra", "produtos"]
    .filter((k) => linha[k] !== null && linha[k] !== undefined).map((k) => mostrar(k, linha[k], h.tabela));
  return { titulo: partes.slice(0, 4).join(" · ") || `nº ${h.registro}`, mudancas: [] as string[], desfazivel };
}
