# Design

- **Celular primeiro:** barra de navegação inferior fixa no celular (Início, Fiado, Caixa, Saídas, Produtos) e no topo a partir de `sm`. Campos com 40px de altura mínima e `inputMode="decimal"` para teclado numérico. Fonte 16px nos inputs no celular, para evitar zoom no iOS.
- **Cores:** fundo `stone-100`, cartões brancos, ação principal `emerald-700`, débito/saída `red-700`, alertas `amber`.
- **Componentes** (`src/components/ui.tsx`): `Cartao`, `Kpi`/`Kpis`, `Titulo`, `SeletorMes` (‹ mês ›), `Campo`, `Abrir` (painel recolhível para formulários), `LinkBotao`, `Vazio`.
- **Formulários** (`src/components/formulario.tsx`): `Formulario` liga a uma Server Action com mensagem de erro/sucesso. `BotaoAcao` faz ações de um clique (pagar, quitar, excluir) com confirmação.
- **Alerta global:** faixa âmbar abaixo do cabeçalho em todas as telas quando há boletos vencendo amanhã.
- Tabelas largas (caixa) rolam na horizontal; listas usam linhas empilhadas.
- Valores sempre `R$ 1.234,56` (`brl`) ou `1.234,56` (`num`), datas `dd/mm/aaaa` (`dataBR`).

## Revisão de usabilidade (17/12/2026)
- Urgência primeiro: o aviso do topo, o Início e Saídas mostram boletos **vencidos, de hoje e de amanhã**, com "Pagar" ao lado. Vermelho = vencido ou vence hoje; âmbar = amanhã.
- Fiado: o número principal é o **total a receber de todos os meses** (`saldoPorCliente`), com a lista de quem deve; o mês vira filtro. Dinheiro a receber usa âmbar (`corReceber`), não vermelho.
- Ações do dia no topo: "Lançar fiado" aberto; na página do cliente, pagamento e "Quitar tudo" acima da tabela; boletos do mês mostram "Pendentes" por padrão.
- Caixa em grupos (vendas, fiado, saiu da gaveta, conferência) com ajuda curta; totais e Salvar fixos no rodapé do celular.
- Acabamento: alvos de toque de 44px no celular, ícones SVG no menu, `aria-current` na navegação, plurais corretos (`plural()`), produtos ordenáveis (recentes, nome, menor margem, mais tempo sem comprar).

## Identidade "loja de material de construção" (17/12/2026)
- Tokens em `src/app/globals.css`: `marca-*` (laranja de segurança, botões `marca-700` com 5,2:1 de contraste), `grafite-*` (cabeçalho), `sinal` (amarelo). Faixa zebrada `.faixa-obra` sob o cabeçalho; logo de tijolos em SVG.
- Tipografia: Barlow (texto) e Barlow Condensed (títulos em caixa alta).
- Layout em tela cheia (sem `max-w`), grades que crescem até 4 colunas em telas largas.
- Aba **Análises** (`/analises`): receita × despesas, lucro, crescimento ano contra ano, despesas por tipo, compras por mês e por categoria, formas de pagamento, fiado; tabela "o que melhorou/piorou" com seta + palavra (não só cor). Dados das views `v_analise_mes` e `v_compras_mes_categoria`.
- Gráficos (Recharts 2): paleta categórica validada em `analises/cores.ts` (fora do arquivo `"use client"`), um eixo por gráfico, sem animação.
