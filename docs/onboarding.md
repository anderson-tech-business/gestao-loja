# Onboarding

1. Leia [PRODUCT.md](../PRODUCT.md) (o que o sistema faz e as decisões com o dono) e [architecture.md](architecture.md).
2. Siga "Rodar localmente" no [README](../README.md): `npm install`, `npx supabase start`, `.env.local`, criar usuário no Studio, `npm run dev`.
3. Para ter dados, peça as planilhas ao dono, coloque-as em `planilhas/` e rode a importação. Os dados são privados e nunca vão para o Git.
4. Antes de abrir PR: `npm run check` e `npm run build`.

## Onde mexer
| Quero… | Arquivo |
|---|---|
| mudar uma regra de cálculo | `src/lib/calculos.ts` + view/coluna em nova migration + `calculos.test.ts` |
| nova tela/campo | `src/app/(app)/<modulo>/page.tsx`, `actions.ts`, `forms.tsx` |
| mudar o banco | `npx supabase migration new <nome>` (nunca edite migration já aplicada em produção) |
| ajustar a importação | `scripts/importar-planilhas.py` |

## Armadilhas
- Next 16: `proxy.ts` (não `middleware.ts`); `params`/`searchParams` são Promises. Consulte `node_modules/next/dist/docs/`.
- Arquivos `"use server"` só podem exportar funções async.
- PostgREST limita respostas a 1000 linhas por padrão: agregações grandes ficam em views (`v_produtos_somatoria`, `v_caixa_resumo_mes`).
- "Hoje" vem sempre de `hojeISO()` (fuso de São Paulo), nunca de `new Date().toISOString()`.
