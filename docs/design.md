# Design

- **Celular primeiro:** barra de navegação inferior fixa no celular (Início, Fiado, Caixa, Saídas, Produtos) e no topo a partir de `sm`. Campos com 40px de altura mínima e `inputMode="decimal"` para teclado numérico. Fonte 16px nos inputs no celular, para evitar zoom no iOS.
- **Cores:** fundo `stone-100`, cartões brancos, ação principal `emerald-700`, débito/saída `red-700`, alertas `amber`.
- **Componentes** (`src/components/ui.tsx`): `Cartao`, `Kpi`/`Kpis`, `Titulo`, `SeletorMes` (‹ mês ›), `Campo`, `Abrir` (painel recolhível para formulários), `LinkBotao`, `Vazio`.
- **Formulários** (`src/components/formulario.tsx`): `Formulario` liga a uma Server Action com mensagem de erro/sucesso. `BotaoAcao` faz ações de um clique (pagar, quitar, excluir) com confirmação.
- **Alerta global:** faixa âmbar abaixo do cabeçalho em todas as telas quando há boletos vencendo amanhã.
- Tabelas largas (caixa) rolam na horizontal; listas usam linhas empilhadas.
- Valores sempre `R$ 1.234,56` (`brl`) ou `1.234,56` (`num`), datas `dd/mm/aaaa` (`dataBR`).
