# Gestão da Loja

Sistema web da loja de materiais de construção: **fiado**, **caixa diário**, **saídas** (boletos e gastos fixos) e **produtos** (preço de compra/venda, lucro líquido, dias entre compras). Substitui as 4 planilhas Google. Interface em português, valores em R$, datas dd/mm/aaaa, fuso America/Sao_Paulo, feita para celular.

**Stack:** Next.js 16 (App Router) + TypeScript + Tailwind 4 · Supabase (Postgres + Auth e-mail/senha) · Server Actions com Zod · Vitest · deploy na Vercel.

## Rodar localmente

Pré-requisitos: Node 20+ (testado com 23), Docker Desktop rodando, Python 3.11+ (só para a importação).

```powershell
npm install
npx supabase start          # sobe Postgres/Auth locais e aplica supabase/migrations
npx supabase status         # mostra API URL, anon key e DB URL
```

Crie `.env.local` a partir de `.env.example` com os valores do `supabase status`:

```
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
```

```powershell
npm run dev                 # http://localhost:3000
```

## Criar usuário

O cadastro público está **desligado** (qualquer usuário logado vê todos os dados). Crie os usuários manualmente:

- **Local:** Supabase Studio em http://127.0.0.1:54323 → Authentication → Add user → e-mail e senha (marque "Auto confirm").
- **Produção:** painel do Supabase → Authentication → Users → Add user. Em Authentication → Sign In / Providers, deixe **"Allow new users to sign up" desligado**.

## Importar as planilhas

Coloque os `.xlsx` em `planilhas/` (pasta ignorada pelo Git, pois tem dados de clientes).

```powershell
python -m venv .venv
.venv\Scripts\pip install -r scripts/requirements.txt
.venv\Scripts\python scripts/importar-planilhas.py --dry-run   # simula e gera o relatório
.venv\Scripts\python scripts/importar-planilhas.py             # grava no banco do DATABASE_URL
```

- O relatório sai em `scripts/saida/relatorio-importacao.md`: registros por tabela, linhas ignoradas (com motivo), possíveis clientes duplicados, divergências de totais do caixa, datas corrigidas e margens negativas.
- **Idempotente:** cada registro guarda `origem = planilha:ARQUIVO/ABA!CÉLULA`. Rodar de novo não duplica e **não sobrescreve** edições feitas no sistema. Use `--atualizar` para regravar com os valores da planilha.
- Regras aplicadas estão em [docs/architecture.md](docs/architecture.md#importação).

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm run check` | lint + typecheck + testes |
| `npm test` | testes dos cálculos (Vitest) |
| `npm run build` | build de produção |
| `npx supabase db reset` | recria o banco local do zero (apaga dados locais) |
| `npx supabase migration new <nome>` | nova migration SQL |

## Deploy na Vercel

1. Suba o repositório para o GitHub (privado) e importe-o na Vercel (framework Next.js, sem `vercel.json`).
2. No projeto da Vercel → **Storage / Marketplace → Supabase → Create/Connect**. A integração cria `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` e `POSTGRES_URL*` em todos os ambientes.
   - Sem a integração: crie o projeto em supabase.com e cadastre `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` em Settings → Environment Variables. A `SUPABASE_SERVICE_ROLE_KEY` nunca vai para variáveis `NEXT_PUBLIC_*`.
3. Aplique as migrations no banco de produção:
   ```powershell
   npx supabase login
   npx supabase link --project-ref <ref-do-projeto>
   npx supabase db push
   ```
4. Desligue o cadastro público e crie o(s) usuário(s) (ver acima). Em Authentication → URL Configuration, coloque a URL da Vercel em **Site URL**.
5. Importe as planilhas no banco de produção, usando a conexão **direta** (Supabase → Connect → Direct connection, ou `POSTGRES_URL_NON_POOLING` da Vercel):
   ```powershell
   $env:DATABASE_URL = "<string de conexão de produção>"
   .venv\Scripts\python scripts/importar-planilhas.py
   ```
6. Faça o deploy (push na branch principal) e entre com o usuário criado.

## Estrutura

```
src/app/login          tela de login
src/app/(app)          telas autenticadas: / (dashboard), fiado, caixa, saidas, produtos
src/lib                formatação pt-BR, cálculos (testados), cliente Supabase, validação
src/proxy.ts           renova a sessão e protege as rotas
supabase/migrations    schema, RLS, views e configuração inicial
scripts/               importação das planilhas
docs/                  arquitetura, design, qualidade, setup, onboarding
```

Mais detalhes: [PRODUCT.md](PRODUCT.md) · [docs/architecture.md](docs/architecture.md) · [docs/onboarding.md](docs/onboarding.md).
