<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Gestão da Loja — regras do projeto

- Leia `PRODUCT.md` e `docs/architecture.md` antes de mudar regras de negócio.
- Interface, mensagens e docs em português do Brasil; moeda via `brl()`/`num()`, datas via `dataBR()`, "hoje" via `hojeISO()` (America/Sao_Paulo).
- Escrita só por Server Actions com Zod (`src/lib/acao.ts`); nada de cliente Supabase no navegador; nunca use a `service_role` no app.
- Mudança de schema = nova migration em `supabase/migrations/` (nunca edite uma já aplicada em produção). Regras de cálculo vivem em `src/lib/calculos.ts` **e** nas views; mantenha os dois e os testes alinhados.
- `planilhas/` e `scripts/saida/` têm dados de clientes: nunca versionar nem enviar a serviços externos.
- Antes de concluir: `npm run check` e `npm run build`.
