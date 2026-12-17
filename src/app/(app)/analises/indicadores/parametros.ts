// Chaves dos parâmetros do negócio (salvos em configuracoes como "neg_<chave>").
export const CHAVES_PARAMETROS = ["estoque", "caixaBanco", "outrosAtivos", "dividas", "capitalInvestido", "multiploLucro", "valorMercado"] as const;
export type ChaveParametro = (typeof CHAVES_PARAMETROS)[number];

export const ROTULOS: Record<ChaveParametro, { rotulo: string; ajuda: string }> = {
  estoque: { rotulo: "Valor do estoque (a custo)", ajuda: "Deixe 0 para estimar pelo cadastro de produtos." },
  caixaBanco: { rotulo: "Dinheiro em caixa e no banco", ajuda: "Saldo disponível hoje." },
  outrosAtivos: { rotulo: "Outros bens da loja", ajuda: "Equipamentos, veículos, prateleiras, imóvel próprio." },
  dividas: { rotulo: "Dívidas", ajuda: "Empréstimos, financiamentos e contas a pagar em aberto." },
  capitalInvestido: { rotulo: "Capital investido pelo dono", ajuda: "Quanto foi colocado no negócio. 0 = patrimônio + dívidas." },
  multiploLucro: { rotulo: "Múltiplo de lucro (valuation)", ajuda: "Pequeno varejo costuma valer de 2 a 4 vezes o lucro anual." },
  valorMercado: { rotulo: "Valor de mercado da loja", ajuda: "Se tiver uma proposta ou avaliação. 0 = usar o valuation." },
};
