# Prompt para o Claude Code — Sistema "Gestão da Loja"

> Cole este arquivo inteiro no Claude Code, a partir da pasta raiz deste pacote (onde estão `planilhas/` e `referencia/`).

---

## Contexto

Sou dono de uma loja de materiais de construção. Hoje controlo tudo em 4 planilhas Google (exportadas em `planilhas/` como .xlsx). Já existe um protótipo funcional em `referencia/prototipo-gestao-loja.html` que lê e grava direto no Google Sheets — use-o como **referência de telas, regras e cálculos**, mas o sistema novo deve usar um **banco de dados próprio**.

Quero um sistema web em **produção na Vercel**, com banco **Supabase (Postgres)** — pode ser a integração Supabase do Marketplace da Vercel, para as variáveis de ambiente virem automáticas. Interface 100% em **português do Brasil**, moeda em R$ (formato `1.234,56`), datas `dd/mm/aaaa`, fuso `America/Sao_Paulo`. Precisa funcionar bem no celular.

## Stack

- Next.js (App Router) + TypeScript + Tailwind
- Supabase (Postgres + Auth por e-mail/senha). Migrations SQL versionadas em `supabase/migrations/`.
- Server Actions ou Route Handlers para escrita; validação com Zod.
- Deploy na Vercel (configure `vercel.json` só se necessário).
- Row Level Security ligado em todas as tabelas: só usuários autenticados leem/escrevem.

## Módulos e regras

### 1. Fiado
- Busca por nome do cliente (parcial, sem acento, sem diferenciar maiúsculas) mostrando o que ele deve em cada mês e o total geral.
- Valor que o cliente está devendo no mês selecionado.
- **Somatória do mês** de fiados (total + nº de clientes + maior débito).
- Lançar fiado: cliente (autocomplete, cria se não existir), valor, **produto(s) em débito**, data. Cada lançamento é um registro (histórico), não sobrescreve.
- Registrar pagamento / quitar débito (lançamento negativo ou tabela de pagamentos), editar e excluir lançamentos.

### 2. Caixa
- Fluxo diário com as colunas da planilha: abertura de caixa, dinheiro, cartão, pix, fiado vendido, saída, sistema, fiado recebido (PG. FIADO), sangria.
- Calculados: **total do dia** = dinheiro + cartão + pix; **total entrada** = total do dia + fiado recebido; **conferência** = total do dia − sistema.
- Visão do mês: entradas, saídas, saldo (entradas − saídas), sangrias, saldo acumulado dia a dia, média por dia. Botão "Lançar caixa de hoje".
- Uma linha por dia (unique por data).

### 3. Saídas (boletos e gastos fixos)
- **Alerta dos boletos que vencem amanhã** (no topo, sempre visível) — e opcionalmente no dashboard inicial.
- Escolher um dia e ver **o valor a ser pago no dia** (lista + total).
- Inserir boleto: descrição/fornecedor (ex.: "ELETROLESTE 4X1" = parcela 1 de 4), valor, vencimento; marcar como pago.
- Busca de boletos por nome em todos os meses.
- **Gastos fixos** (Weslei, Fabiola, Sistema, Luz, Água, Telefone, Aluguel, Contador, Davis, Alessandra, PIC, porta…): cadastro com valor e dia de vencimento, exibidos com total do mês.
- Resumo do mês: total de boletos, ainda a vencer, total fixo.

### 4. Produtos
- Busca por nome e filtro por categoria (cada aba da planilha PRODUTOS é uma categoria).
- Cada produto tem um **histórico de compras** (preço de compra, preço de venda, quantidade, data).
- Mostrar **quantos dias entre uma compra e outra** (último intervalo e média).
- **Lucro líquido = venda − compra − 8% de imposto sobre a venda**; margem %. Deixe a alíquota (8%) configurável numa tabela `configuracoes`.
- **Somatória**: soma de compra × quantidade e venda × quantidade **considerando a última compra de cada produto**, total geral e por categoria, com imposto e lucro líquido.
- Cadastrar produto, lançar nova compra, editar compra.

### 5. Dashboard inicial
Boletos de amanhã, caixa de hoje, total de fiados do mês, lucro estimado — em cards.

## Modelo de dados (sugestão — ajuste se achar melhor)

```
clientes(id, nome, nome_normalizado unique, criado_em)
fiados(id, cliente_id, data, valor numeric(12,2), produtos text, mes_referencia date, origem text, criado_em)
fiado_pagamentos(id, cliente_id, data, valor, observacao)
caixa_dias(id, data unique, abertura, dinheiro, cartao, pix, fiado, saida, sistema, pg_fiado, sangria, observacao)
boletos(id, descricao, valor, vencimento date, pago boolean default false, pago_em date, origem text)
gastos_fixos(id, descricao, valor, dia_vencimento int, ativo boolean)
gastos_fixos_mes(id, gasto_fixo_id, mes date, valor, pago boolean)   -- opcional
categorias(id, nome unique)
produtos(id, categoria_id, nome, nome_normalizado, unique(categoria_id, nome_normalizado))
compras_produto(id, produto_id, data, preco_compra, preco_venda, quantidade)
configuracoes(chave pk, valor)  -- ex.: aliquota_imposto = 0.08
```
Crie views SQL para: total de fiado por cliente/mês, resumo mensal de caixa, última compra por produto (com lucro líquido), boletos de amanhã.

## Importação das planilhas (povoar o banco)

Crie `scripts/importar-planilhas.ts` (ou Python com openpyxl), idempotente (pode rodar de novo sem duplicar — use `origem` = "planilha:ABA!CÉLULA" como chave única), lendo os `.xlsx` de `planilhas/`. Use os **valores calculados** das células (`data_only`), pois muitas células são fórmulas como `=56+23+11,5`. Gere um relatório no final: quantos registros por tabela e linhas ignoradas (com motivo).

Layouts reais (confira abrindo os arquivos antes de codar):

**FIADOS.xlsx → aba `FIADO 2026`** (a aba `Página2` está vazia)
- Blocos lado a lado, 3 colunas cada: `[CLIENTE, VALOR, (vazia/produtos)]`. Linha 1: `MES` + nome do mês (MAIO, JUNHO… DEZEMBRO). Linha 2: `TOTAL` + soma. Linha 3: cabeçalho `CLIENTE/VALORES` em alguns meses; em NOVEMBRO e DEZEMBRO a linha 3 já é dado.
- Ano 2026. Cada linha com nome = 1 registro de fiado no dia 1 do mês (mes_referencia). A 3ª coluna do bloco, se tiver texto, vai em `produtos`.
- Nomes vêm com espaços e grafias variadas ("DANIEL RUA DE CIMA", "DANIEL R.CIMA", "DANIEL RUA CIMA"). Normalize (trim, maiúsculas, sem acento, espaços simples) para `nome_normalizado`; **não** tente fundir grafias diferentes automaticamente — liste os possíveis duplicados no relatório.

**CAIXA_2026.xlsx** — uma aba por mês (`JANEIRO 2026`, `FEVERREIRO 2026`, `MARÇO 2026`, …, `JULHO 26`, `AGOSTO`, `SETEMBRO `, `OUTUBRO 26`, `NOVEMBRO 26`, `DEZEMBRO 26`). Identifique o mês pelo prefixo do nome.
- Cabeçalho na linha 2 (`DATA, ABRI CAIXA, DINHEIRO, CARTAO, PIX, [FIADO], SAIDA, SISTEMA, PG. FIADO, TOTAL DIA, TOTAL ENTRADA, SANGRIA, CONFERENCIA`). **As colunas mudam de mês para mês** (ex.: novembro tem FIADO, dezembro não) — mapeie pelo texto do cabeçalho, nunca pela posição.
- Linha 1 tem totais (ignore). Dados a partir da linha 3, coluna A = data (serial do Excel ou "dd/mm"). Ignore dias sem nenhum valor. Valores como `(104,15)` são negativos.
- Importe só os campos de entrada; recalcule os totais no sistema e reporte divergências.

**SAIDAS_2026.xlsx** — abas `JANEIRO 2026`/`Janeiro 2026`, `FEVEREIRO2026`, … `DEZEMBRO 2026` são de 2026. As abas `MES 12`, `MES11`, `MES 10`, `MES 09`, `MES 08`, `Mes 07`, `CAIXA 05`, `caixa 06`, `Saidas 05 A08` são **de 2025 e de layout antigo** — abra e veja; importe só se o layout permitir com segurança, senão liste no relatório.
- Colunas A/B/C (a partir da linha 3): descrição do boleto, valor, data de vencimento (serial ou "dd/mm", às vezes "5/12"). Linha 2 = `VARIAVEIS` + total. Linhas sem valor numérico são separadores.
- Colunas F/G/H (linhas 3–14): gastos fixos — descrição, valor, dia. Ignore textos como "iniciou devendo banco".
- Colunas D/E são resumos semanais manuais — não importe.
- Boletos com vencimento anterior a hoje podem ser importados como `pago = true`. A coluna D às vezes tem "D" — investigue o significado e pergunte-me se não ficar claro.

**PRODUTOS.xlsx** — 38 abas; cada aba = categoria (nomes com espaços no fim, trim).
- Linha 1 = cabeçalho; coluna A = nome do produto. Depois, **grupos repetidos** de compras lado a lado. Dois layouts:
  - `[PREÇO COMPRA, VENDA, LUCRO, QUANT, DATA]` (ex.: aba `PRODUTOS `)
  - `[COMPRA, VENDA, QUANT, SOBRA, DATA]` (ex.: aba `HIDRAULICA`)
  Detecte cada grupo procurando "COMPRA" no cabeçalho e mapeie VENDA/QUANT/DATA dentro do grupo pelo texto. Pode haver dados em grupos além do último cabeçalho, seguindo a mesma largura.
- LUCRO/SOBRA é fórmula (venda − compra): não importe, recalcule.
- Linhas com nome mas sem compra (ex.: "SIFÃO ", "ESGOTO ") são títulos de seção → produto sem compra ou ignorar (pergunte se tiver dúvida). Linhas vazias são separadores.
- Datas: serial do Excel (2026). Se vier só "dd/mm", assuma 2026 e, se a data for menor que a compra anterior da mesma linha, some um ano.
- Atenção a valores esquisitos (ex.: compra de caixa com 24 unidades e venda unitária) — reporte margens negativas no relatório, não corrija.

## Entregáveis e ordem de trabalho

1. Abrir e inspecionar as 4 planilhas (imprimir as primeiras linhas de algumas abas) e confirmar os layouts acima.
2. Criar o projeto Next.js + Supabase, migrations, RLS e seed de `configuracoes`.
3. Script de importação + relatório. Rodar contra o Supabase local (`supabase start`) primeiro.
4. Telas: Dashboard, Fiado, Caixa, Saídas, Produtos (como no protótipo), login.
5. Testes dos cálculos (lucro líquido com 8%, dias entre compras, somatória pela última compra, totais de caixa, boletos de amanhã).
6. Deploy na Vercel: criar projeto, conectar Supabase, variáveis `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (só no servidor/script). Rodar a importação no banco de produção.
7. README em português: como rodar local, importar, criar usuário e fazer deploy.

Antes de começar a codar, me mostre o plano e o schema final para eu aprovar. Não coloque chaves/segredos no repositório.
