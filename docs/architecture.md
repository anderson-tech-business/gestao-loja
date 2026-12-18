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
- `perfis` (1 por usuário de `auth.users`, criado por gatilho): `admin`, `ativo` e `permissoes` (jsonb por aba: `vendas`, `fiado`, `caixa`, `saidas`, `produtos`, `analises`).
- Níveis: `ver`, `editar` e, em Caixa e Vendas, `lancar` (em Vendas: registra vendas sem ver custo nem cancelar; no Caixa: registra um dia novo sem ler nenhum valor e sem alterar dias existentes). Aba ausente = sem acesso. Admin acessa tudo.
- O banco aplica as regras: políticas RLS por aba com `pode_ver()`, `pode_editar()` e `pode_lancar()` (security definer). Quem vê Análises lê os dados de todas as abas (os gráficos somam tudo).
- No app: `src/lib/permissoes.ts` (`meuPerfil`, `pode`, `exigirModulo`, `exigirAdmin`). Cada aba tem um `layout.tsx` que barra o acesso ou desativa os formulários (`SomenteLeitura`). As Server Actions pedem `exigirModulo(aba, "editar")`.
- Criar/remover usuário e redefinir senha: Edge Function `supabase/functions/admin-usuarios` (a `service_role` existe só lá). Ela confere, pelo token de quem chamou, se é admin ativo. Publicar: `npx supabase functions deploy admin-usuarios`.

## Vendas, estoque e histórico (migration `20261223000001`)
- `vendas` e `venda_itens` só são escritas por `registrar_venda(jsonb)` e `cancelar_venda(id, motivo)`. Tudo numa transação: itens, baixa no estoque, cliente novo e fiado (`fiados.venda_id`). A `chave` enviada pela tela evita venda dobrada em clique repetido.
- O estoque muda por `mover_estoque()`, chamada pela venda e pelo gatilho `compra_no_estoque` em `compras_produto`. `soma_estoque = false` marca compra que não entra no saldo (todas as anteriores à migration). `estoque_atual` nulo = sem contagem, e aí nada é somado. `salvar_contagem(jsonb)` grava em lote só os campos alterados.
- `historico` recebe antes/depois por gatilho em 12 tabelas. Só admin lê; ninguém escreve direto. `desfazer(id)` não vale para vendas, configurações e perfis.
- `v_cobranca`, `clientes_parecidos()` e `juntar_clientes(origem, destino)` atendem Cobrança e Cadastros.
- Teste das regras no banco (desfaz tudo no fim): `docker exec -i supabase_db_loja-sistema psql -U postgres -v ON_ERROR_STOP=1 -q -At < supabase/tests/vendas_estoque_historico.sql`.

## Aviso diário de boletos (migration `20261223000002`)
`pg_cron` (10h UTC = 7h em São Paulo) → `chamar_aviso_boletos()` → `pg_net` → Edge Function `aviso-boletos` → e-mail pelo Resend. Endereço e segredo ficam no Vault; sem eles, nada é enviado. Recebe quem ligou o aviso no Perfil, está ativo e pode ver Saídas.

## Análises
- **Previsão** (`/analises/previsao`): saldo informado + média por dia da semana das últimas 8 semanas (vendas + fiado recebido − saídas da gaveta) − boletos e gastos fixos em aberto. Cálculo em `preverCaixa()`.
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

## IA e importação de documentos
- Camada única em `src/lib/ia/` (só servidor): `lerDocumento(arquivo, schemaZod, instrução)` e `conversar(mensagens, contexto, stream)`. Provedores gratuitos em ordem (`AI_ORDEM_VISAO`, `AI_ORDEM_CHAT`), troca automática em 429/5xx/15 s/JSON inválido (1 repetição antes de trocar), limite diário por provedor (`AI_LIMITE_DIARIO_*`) contado na tabela `uso_ia`. Uso do dia em `/configuracoes` (admin).
- Regra: nada lido por máquina ou IA é gravado direto. Sempre há tela de conferência editável e o botão "Confirmar e salvar"; o preenchimento manual continua disponível.
- Boleto (Saídas → "Importar boleto"): 1) PDF com texto: pdf.js no navegador acha a linha digitável; 2) foto ou PDF escaneado: zxing lê o código de barras ITF; 3) `src/lib/boleto.ts` valida os dígitos e calcula valor e vencimento (fator de vencimento com a virada de 22/02/2025); 4) só se falhar, IA (`lerBoletoComIa`), e a linha que ela devolver é conferida de novo. A linha digitável fica na coluna `boletos.linha_digitavel` (única) e bloqueia lançamento duplicado.
- Nota de compra (Produtos → "Importar nota"): 1) XML da NF-e/NFC-e é lido direto (`src/lib/nota.ts`), sem IA; 2) foto/PDF: procura a chave de acesso (texto do PDF, QR Code da NFC-e ou código de barras do DANFE) e valida o dígito; 3) os itens vêm da IA a partir da imagem comprimida (~1600 px; PDF vira imagem da 1ª página). A consulta dos itens na SEFAZ pela chave não é feita (exige certificado/captcha); a chave fica guardada.
- Conferência: cada item é associado a um produto (sugestão por `sugerir_produtos`: apelido já usado, depois nome parecido) ou vira produto novo; aviso quando a soma dos itens difere do total. "Confirmar e salvar" chama `importar_nota(jsonb)`, que numa transação grava `notas_compra`, produtos novos, `compras_produto` (custo unitário com até 6 casas, com `nota_id`), soma o estoque, atualiza `produto_apelidos` e, se marcado, lança o boleto. O arquivo fica no bucket privado `notas` do Storage.
- Assistente (`/assistente`, botão flutuante em todas as telas; só para quem vê Análises): conversas e mensagens em `conversas`/`mensagens` (cada usuário vê só as suas). A rota `POST /api/assistente` monta no servidor um resumo do negócio (`src/lib/assistente/contexto.ts`: vendas por mês e forma de pagamento, caixa e conferência dos últimos 14 dias, fiado em aberto SEM nomes, boletos vencidos e a vencer em 30 dias, produtos com mais compras, menores margens, estoque baixo), manda só as últimas 20 mensagens + o resumo das antigas e responde em streaming, mostrando o modelo que respondeu. Depois da resposta, `after()` resume as mensagens que saíram da janela. Não usa function calling (os provedores grátis variam); o resumo cobre as perguntas de leitura.
