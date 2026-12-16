# Qualidade

## Portões
| Comando | Cobre |
|---|---|
| `npm run lint` | ESLint (config do `eslint-config-next`) |
| `npm run typecheck` | `next typegen` + `tsc --noEmit` |
| `npm test` | Vitest: `src/lib/calculos.test.ts` |
| `npm run build` | build de produção (não conecta ao banco) |
| `npm run check` | lint + typecheck + testes |

## Testes existentes (14)
Lucro líquido com 8% (e alíquota configurável), margem, dias entre compras (último e média), somatória pela última compra (total, por categoria, empate de data), totais do dia de caixa com valores reais da planilha, resumo mensal com saldo acumulado, boletos de amanhã (incluindo virada de ano), "hoje" no fuso de São Paulo, parcela "4X1", formatos pt-BR e normalização de nomes.

## Validação no Supabase local (16/12/2026)
- `npx supabase start` (Postgres 17.12) aplicou a migration sem erro.
- Importação: 90 clientes, 159 fiados, 585 dias de caixa, 561 boletos, 29 gastos fixos, 145 gastos fixos/mês, 37 categorias, 969 produtos, 1.208 compras. Segunda execução: 0 novos (idempotente).
- Conferido com a planilha: total de fiado dos 8 meses; entradas de jan/2026 (40.787,71) e mar/2026 (47.015,23); boletos de dez/2026 (34.991,28); total fixo de dez/2026 (11.605,73).
- RLS: com a chave anon e sem login, leitura das tabelas e views retorna vazio, inserção é negada (42501) e o cadastro (`/auth/v1/signup`) é recusado.
- Navegador, logado com usuário de teste local: login e redirecionamento; dashboard; busca de fiado ("daniel"); lançar fiado criando cliente com acento; pagamento parcial; quitar mês; lançar caixa do dia (totais 276,15 / 338,35 / −0,75 ao vivo); visão do mês; boleto pago atualiza o alerta global; busca de boletos; valor a pagar no dia; somatória de produtos; nova compra com dias entre compras e lucro. Layout conferido em 375px (celular). Dados de teste removidos depois.

## Não validado
- Deploy na Vercel e banco de produção.
- Fluxos de edição/exclusão de boleto, gasto fixo, produto novo e alíquota foram testados só pela compilação, não clicados.

## Revisão de segurança
Para uma revisão de segurança somente leitura, use o prompt `docs/prompts/13-security-review.md` do Vibe Coding Toolkit (revisão `7ef68dd`, veja docs/setup.md).
