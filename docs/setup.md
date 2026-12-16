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
