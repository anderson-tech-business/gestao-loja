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

## Usuários e permissões (migrations `20261218000002` e `20261218000004`)
- `perfis` (1 por usuário de `auth.users`, criado por gatilho): `admin`, `ativo` e `permissoes` (jsonb por aba: `fiado`, `caixa`, `saidas`, `produtos`, `analises`).
- Níveis: `ver`, `editar` e, só no Caixa, `lancar` (registra um dia novo sem ler nenhum valor e sem alterar dias existentes). Aba ausente = sem acesso. Admin acessa tudo.
- O banco aplica as regras: políticas RLS por aba com `pode_ver()`, `pode_editar()` e `pode_lancar()` (security definer). Quem vê Análises lê os dados de todas as abas (os gráficos somam tudo).
- No app: `src/lib/permissoes.ts` (`meuPerfil`, `pode`, `exigirModulo`, `exigirAdmin`). Cada aba tem um `layout.tsx` que barra o acesso ou desativa os formulários (`SomenteLeitura`). As Server Actions pedem `exigirModulo(aba, "editar")`.
- Criar/remover usuário e redefinir senha: Edge Function `supabase/functions/admin-usuarios` (a `service_role` existe só lá). Ela confere, pelo token de quem chamou, se é admin ativo. Publicar: `npx supabase functions deploy admin-usuarios`.

## Análises
- Views: `v_analise_mes` (mês a mês), `v_compras_mes_categoria`, `v_compras_produto_mes` (base da análise por produto).
- Abas: **Geral** (`/analises`), **Por produto** (`/analises/produtos`: filtros por período, categoria, fornecedor e nome; curva ABC; comparação de até 4 produtos) e **Indicadores** (`/analises/indicadores`: ROE, ROIC, ROA, margem, giro, P/L, valuation, payback).
- Indicadores usam o lucro de 12 meses e o "balanço" informado pela admin (`configuracoes` com chaves `neg_*`). O fiado a receber entra sozinho; o estoque, se não for informado, é estimado pelo cadastro.
- Lucro = vendas do caixa − (boletos + gastos fixos + saídas da gaveta). Comparações de despesas e lucro só usam meses que já tinham boletos/gastos fixos (a partir de 2026).
- Valores fora do normal na análise por produto (custo +300%, margem impossível) saem dos gráficos e aparecem em "Conferir cadastro".

## Verificação em duas etapas (MFA, migration `20261219000001`)
- Obrigatória para todos: depois da senha, o código de 6 números de um app autenticador (TOTP do Supabase Auth). No primeiro acesso a pessoa cadastra o app em `/mfa` (QR Code).
- Três camadas: o `proxy.ts` manda sessões sem AAL2 para `/mfa`; `exigirUsuario()` repete a checagem; no banco, a política restritiva `exige_mfa` em todas as tabelas só libera dados quando o JWT tem `aal = aal2`. A Edge Function também exige AAL2.
- Trocar a senha pede um código novo do autenticador.
- Perdeu o celular: a administradora usa "Zerar autenticador" no Perfil (Edge Function `zerar_mfa`) e a pessoa cadastra outro no próximo acesso. Se a própria administradora perder, remover o fator em Authentication → Users no painel do Supabase.
