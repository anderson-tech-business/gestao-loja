# Setup

## Origem
- Vibe Coding Toolkit, revisão `7ef68dd7b00ddfc5cd464458855e4ab66dd2128f` (08/11/2026), prompt `11-next-project-bootstrap`, aplicado em 16/12/2026.
- Base: `create-next-app@latest` → Next.js 16.5.2, React 19.3.1, Tailwind 4.3.3, ESLint 10, TypeScript 5. Opções: App Router, `src/`, alias `@/*`, Turbopack.

## Versões do ambiente
Node 23.6.0 · npm (o pnpm não está instalado) · Python 3.13 · Docker 29.7.2 · Supabase CLI 3.6.0 (devDependency `supabase`).

## Decisões em relação ao padrão do toolkit
| Padrão do toolkit | Escolha aqui | Motivo |
|---|---|---|
| Drizzle ORM + pg | `@supabase/ssr` + migrations SQL em `supabase/migrations` | pedido explícito do dono (Supabase, RLS, integração Vercel) |
| pnpm | npm | pnpm não instalado; nada global foi instalado |
| Pino | não instalado | sem necessidade de logs estruturados no MVP |
| `cacheComponents: true` (padrão do create-next-app) | `false` | app 100% autenticado e dinâmico |

## Não aplicado nesta rodada (pendências do toolkit)
- Skills da Vercel (`vercel-labs/agent-skills`), regras ESLint customizadas do toolkit (limite de 350 linhas etc.), Graphify, Context7 local e casos de harness. **Próxima ação:** rodar `docs/prompts/12-existing-project-setup.md` do toolkit neste projeto, se quiser o conjunto completo.
- Supabase local funcionando (Docker Desktop 4.88.1). Se o Docker fechar com erro em `sailor-ingest.sock`, apague `%LOCALAPPDATA%\Docker\run\sailor-ingest.sock` e reabra.

## Segurança
- `.env*` ignorados (exceto `.env.example`). `planilhas/` e `scripts/saida/` ignorados (dados de clientes).
- Cadastro público desligado em `supabase/config.jsonc` (`enable_signup: false`). Desligue também no painel de produção.
- RLS ligado em todas as tabelas, com acesso apenas a `authenticated`.

## Produção (17/12/2026)
- App: https://gestao-loja-omega.vercel.app — Vercel, projeto `gestao-loja` (equipe "Anderson's projects"), funções em gru1 (São Paulo), deploy automático a cada push na `main` de `anderson-tech-business/gestao-loja`.
- Banco: projeto Supabase `gestao-loja` criado direto no supabase.com (ref `vmfmkbazrjjmmencdqhy`, região sa-east-1), separado da integração do Marketplace.
- Auth em produção: cadastro público desligado, senha mínima 8, `site_url` = https://gestao-loja-omega.vercel.app. Ajustado com um config mínimo (só esses três itens) para não sobrescrever confirmação de e-mail e MFA do projeto.
- Variáveis na Vercel: `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` (chave publishable). A `service_role` não fica na Vercel.
- Senha do banco e URL do pooler ficam só no `.env.local` (`PROD_SUPABASE_DB_PASSWORD`, `PROD_DATABASE_URL`).
- Importação em produção rodada em 17/12/2026 com os mesmos totais do teste local.

## CI/CD
- `.github/workflows/ci.yml`: lint, typecheck, testes e build em todo push/PR.
- Migrations: na `main`, roda `supabase db push` se existirem os secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` e `SUPABASE_PROJECT_REF` no GitHub. Sem eles, o passo é pulado com aviso.
- `.github/workflows/supabase-keepalive.yml`: todo dia chama `public.hoje_sp()` pela API REST para o Supabase (plano free) não pausar o projeto por inatividade. Precisa dos secrets `SUPABASE_URL` e `SUPABASE_ANON_KEY` (chave publishable ou anon). Dá para rodar na hora em Actions > Supabase keep-alive > Run workflow. O GitHub desliga workflows agendados após 60 dias sem atividade no repositório; se isso acontecer, reative em Actions.

## Edge Function de usuários
- Código em `supabase/functions/admin-usuarios`. Local: `npx supabase functions serve`. Produção: `npx supabase functions deploy admin-usuarios` (usa o login da CLI; a `service_role` é injetada pelo Supabase, nunca vai para a Vercel).
- Usuário local "só lançar" para testes: `TESTE_CAIXA_EMAIL`/`TESTE_CAIXA_SENHA` no `.env.local`.

## Aviso diário de boletos por e-mail
Sem estes passos o resto do sistema funciona normalmente; só o e-mail não sai.
1. No [Resend](https://resend.com), verifique um domínio e crie uma chave de envio.
2. Publique a função: `npx supabase functions deploy aviso-boletos --no-verify-jwt` (quem protege é o segredo abaixo).
3. Crie um segredo longo e aleatório e guarde na função: `npx supabase secrets set AVISO_SEGREDO=... RESEND_API_KEY=... AVISO_REMETENTE="Loja <avisos@seudominio.com.br>"`.
4. No SQL Editor de produção, guarde o endereço e o **mesmo** segredo no Vault:
   `select vault.create_secret('https://vmfmkbazrjjmmencdqhy.supabase.co/functions/v1/aviso-boletos', 'aviso_boletos_url');`
   `select vault.create_secret('...', 'aviso_boletos_segredo');`
5. Cada pessoa liga o aviso em Perfil. Para testar na hora: `select public.chamar_aviso_boletos();`.

## Ordem de publicação da versão com Vendas
Migrations → `functions deploy admin-usuarios` (conhece a permissão de Vendas) → push na `main`. O app novo lê colunas que só existem depois das migrations.
