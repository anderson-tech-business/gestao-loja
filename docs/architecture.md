# Arquitetura

## Visão geral
```
Navegador ──► Next.js (Vercel)
               ├─ src/proxy.ts            renova sessão Supabase; sem sessão → /login
               ├─ Server Components        leem tabelas/views via @supabase/ssr (chave anon + cookie do usuário)
               └─ Server Actions (Zod)     escrevem; revalidatePath após cada escrita
                         │
                         ▼
               Supabase Postgres (RLS: só `authenticated`)
```
- Não há cliente Supabase no navegador. Toda leitura e escrita acontece no servidor, com a sessão do usuário, e o RLS vale sempre.
- A `service_role` não é usada pelo app. A importação conecta direto no Postgres via `DATABASE_URL`.
- `cacheComponents` está desligado em `next.config.ts`: todas as rotas dependem do usuário logado e são renderizadas por requisição. Ligado, o Next 16 exigiria `<Suspense>`/`io()` em cada leitura de data e cookie, sem ganho real aqui.
- Next 16: o antigo `middleware.ts` agora se chama `proxy.ts`. `params` e `searchParams` são Promises.

## Banco (`supabase/migrations/20261216000001_schema_inicial.sql`)
| Tabela | Chaves/regras |
|---|---|
| `configuracoes(chave, valor)` | `aliquota_imposto = 0.08` |
| `clientes` | `nome_normalizado` gerado por `normalizar_nome()` e único |
| `fiados` | `valor > 0`, `mes_referencia` = dia 1, `origem` única |
| `fiado_pagamentos` | pagamento de um `mes_referencia` |
| `caixa_dias` | `data` única; `total_dia`, `total_entrada`, `conferencia` são colunas geradas |
| `boletos` | `descricao_normalizada` gerada (busca), `pago`, `pago_em`, `observacao` |
| `gastos_fixos` / `gastos_fixos_mes` | cadastro + valor/vencimento/pago por mês (`unique(gasto_fixo_id, mes)`) |
| `categorias` / `produtos` / `compras_produto` | `unique(categoria_id, nome_normalizado)` |

Views (todas `security_invoker`, respeitam o RLS):
- `v_fiado_cliente_mes`: fiado, pago e saldo por cliente/mês.
- `v_caixa_resumo_mes`: entradas, saídas, saldo, sangrias e média/dia.
- `v_produto_ultima_compra`: última compra, lucro líquido, margem, último intervalo e média de dias.
- `v_produtos_somatoria`: totais por categoria pela última compra.
- `v_boletos_amanha`: não pagos com vencimento = `hoje_sp() + 1`.

`normalizar_nome()` (SQL), `normalizar()` (TS) e `normalizar()` (Python) seguem o mesmo critério: sem acento, maiúsculas, espaços simples. Busca com `ilike` + índice trigram.

## Regras de cálculo
Ficam em `src/lib/calculos.ts` (testadas) e são espelhadas nas views/colunas geradas. Mudou uma regra? Altere os dois lugares e os testes.

## Importação
`scripts/importar-planilhas.py` (openpyxl com `data_only`, psycopg sem prepared statements).
- **FIADOS:** blocos de 3 colunas; mês pelo título; um registro por linha no dia 1 do mês; 3ª coluna → `produtos`.
- **CAIXA_2026 + abas 2025 da SAIDAS:** cabeçalho localizado pelo texto (`DATA`/`ABRI CAIXA`), colunas mapeadas por nome (inclui `RECEBI FIADO`, `RECEB FIADOS`, `SAIDA CX`). Totais recalculados; divergências vão para o relatório (inclusive "só o sinal invertido"). BILHETE e anotações → `observacao`. Data repetida: fica a primeira. Data fora do mês da aba é corrigida se o dia não existir na aba.
- **SAIDAS 2026:** boletos em A/B/C; o bloco de gastos fixos é localizado pelo texto "GASTO FIXO" (a coluna muda por mês). Vencido antes de hoje → pago.
- **PRODUTOS:** grupos de compra detectados por cabeçalho `COMP…`/`PREÇO COMPRA`; VENDA/QUANT|UNID|QUAT/DATA mapeados por texto dentro do grupo; LUCRO/SOBRA recalculados. Produtos repetidos na mesma categoria têm as compras unidas.
- Sem `--atualizar`, registros já importados não são alterados.
