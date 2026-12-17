# Threat model: Gestão da Loja
<!-- threat-model-format: 1 -->

> RASCUNHO gerado por agente em 2026-12-17. Itens marcados `(assumed)` precisam ser confirmados pela dona do sistema.

## System
App web interno de uma loja de materiais de construção: fiado, caixa diário, saídas (boletos e gastos fixos),
produtos e análises. Next.js 16 (App Router, Server Components + Server Actions) na Vercel, Supabase (Postgres com
RLS, Auth e-mail/senha, uma Edge Function `admin-usuarios`). Single-tenant: uma loja, poucos usuários criados pela
administradora; cadastro público desligado no painel do Supabase (assumed: configuração de produção, não está no repo).
Não vai para produção: `scripts/importar-planilhas.py` (roda na máquina da operadora), `referencia/`, testes, docs.

## Principals
- P1 Visitante anônimo na internet: alcança a URL da Vercel, `/login`, a API pública do Supabase (URL e chave anon
  são `NEXT_PUBLIC_*`) e a URL da Edge Function. Controls: requisições HTTP, campos do login, cookies. Trusted for: nothing.
- P2 Funcionário(a) logado(a) com permissões parciais (`perfis.permissoes` por aba: `ver`, `editar`, `lancar` só no
  Caixa). Controls: campos de formulário e argumentos das Server Actions, parâmetros de rota/busca, e também chamadas
  diretas ao PostgREST/RPC do Supabase com o próprio JWT (o cookie de sessão é do Supabase). Trusted for: só as abas e
  níveis que a admin liberou; editar o próprio nome e a própria senha.
- P3 Usuário desativado (`ativo = false`) ou removido, com sessão/JWT ainda válido. Controls: o mesmo que P2.
  Trusted for: nothing.
- P4 Administradora (`admin = true`, `ativo = true`, a dona da loja). Controls: tudo no app, gestão de usuários pela
  Edge Function. Trusted for: tudo nos dados da loja.
- P5 Operadora/infra: variáveis de ambiente da Vercel e do Supabase, `DATABASE_URL`, planilhas importadas,
  migrations. Trusted for: tudo.

## Assets
- A1 Dados financeiros da loja (caixa, saídas, lucros, indicadores): sigilo diante de funcionários sem a aba.
- A2 Dados pessoais de clientes do fiado (nome, dívidas): sigilo (LGPD) e integridade.
- A3 Integridade dos lançamentos (caixa, fiado, pagamentos, boletos): um funcionário não pode alterar ou apagar o
  que não pode editar; quem só lança não altera dias já lançados.
- A4 Contas e permissões (`perfis`, `auth.users`): ninguém além da admin cria usuários, muda permissões ou senhas alheias.
- A5 Chave `service_role` (só na Edge Function) e credenciais do banco.

## Wanted
- W1 Funcionário(a) ganha permissão que não tem: vira admin, muda `permissoes`/`ativo` de si ou de outro, ou chama
  ações da Edge Function. Where: S2, S3, S4. Why: quebra todo o modelo de acesso. (assumed)
- W2 Leitura ou escrita de uma aba sem a permissão, pelo app ou por chamada direta ao Supabase (tabelas, views, RPC,
  funções `security definer`). Where: S2, S4. Why: o RLS é a fronteira real. (assumed)
- W3 Quem só pode "lançar" caixa lê valores ou altera/apaga dias existentes. Where: S2, S4. (assumed)
- W4 Usuário desativado ou removido continua acessando dados. Where: S1, S2, S4. (assumed)
- W5 Acesso anônimo a qualquer dado ou ação. Where: S1, S3, S4. (assumed)
- W6 XSS armazenado ou injeção a partir de textos digitados (nomes de clientes, observações, descrições). Where: S2. (assumed)

## Not wanted

## Validation
- V1 Uma descoberta nomeia o principal (P1–P3), a requisição ou chamada (Server Action, rota, endpoint PostgREST/RPC
  ou Edge Function) e o caminho até a operação, incluindo a política RLS ou checagem que falta.
- V2 Para W2/W3, mostrar a política RLS (migration e nome) que permite a operação, considerando todas as migrations em ordem.

## Surfaces
### S1 Sessão e login
- paths: `src/proxy.ts`, `src/app/login/**`, `src/lib/supabase/**`
- reached by: P1, P2, P3
- input: e-mail e senha, cookies de sessão do Supabase, caminho da requisição
- invariants:
  - I1 Toda rota fora de `/login` exige usuário válido no Supabase (`auth.getUser`). Enforced: `src/proxy.ts` `proxy`; `src/lib/supabase/server.ts` `exigirUsuario`.
- sinks: `signInWithPassword`, redirecionamentos

### S2 Telas e Server Actions das abas
- paths: `src/app/(app)/**`, `src/lib/**`, `src/components/**`
- reached by: P2, P3, P4
- input: FormData das Server Actions, `params` e `searchParams`
- invariants:
  - I2 Toda Server Action que escreve chama `exigirModulo(aba, "editar")` (ou `"lancar"` no Caixa) antes de escrever. Enforced: `src/lib/permissoes.ts` `exigirModulo`.
  - I3 Ações de administração chamam `exigirAdmin`; a admin não remove o próprio acesso. Enforced: `src/app/(app)/perfil/actions.ts` `salvarPermissoes`, `funcaoAdmin`.
  - I4 Quem só lança grava com `insert` (nunca `upsert`) e não vê valores. Enforced: `src/app/(app)/caixa/actions.ts` `salvarDia`; `src/app/(app)/caixa/layout.tsx`.
  - I5 Entradas passam por Zod antes de chegar ao banco. Enforced: `src/lib/acao.ts` `validar`.
- sinks: `sb.from(...).insert/update/upsert/delete`, `sb.rpc`, `sb.functions.invoke`, renderização de textos do banco

### S3 Edge Function de usuários
- paths: `supabase/functions/**`
- reached by: P1, P2, P3, P4 (URL pública do Supabase)
- input: header `Authorization`, corpo JSON (`acao`, `email`, `senha`, `user_id`, `admin`, `permissoes`)
- invariants:
  - I6 Toda ação confere que o token é de um perfil `admin` e `ativo` antes de usar a `service_role`. Enforced: `supabase/functions/admin-usuarios/index.ts` handler.
  - I7 Permissões gravadas são filtradas por módulo e nível. Enforced: `supabase/functions/admin-usuarios/index.ts` `limparPermissoes`.
- sinks: `auth.admin.createUser`, `deleteUser`, `updateUserById`, update em `perfis`

### S4 Banco: RLS, views e funções
- paths: `supabase/migrations/**`, `supabase/config.jsonc`
- reached by: P1 (chave anon), P2, P3 (JWT direto no PostgREST)
- input: qualquer consulta PostgREST/RPC que o papel `anon` ou `authenticated` permita
- invariants:
  - I8 `anon` não tem privilégio em tabelas, sequências nem funções de `public`. Enforced: `supabase/migrations/20261218000001_endurecer_permissoes.sql`.
  - I9 Cada tabela de aba só é lida com `pode_ver(aba)` ou `pode_ver('analises')` e escrita com `pode_editar(aba)`. Enforced: `supabase/migrations/20261218000002_perfis_permissoes.sql` bloco `RLS por módulo`.
  - I10 Só admin altera `perfis`; usuário comum só muda o nome via `alterar_meu_nome`. Enforced: `supabase/migrations/20261218000002_perfis_permissoes.sql` policy `admin_altera`.
  - I11 Inserir em `caixa_dias` exige `pode_lancar('caixa')`. Enforced: `supabase/migrations/20261218000004_caixa_so_lancar.sql` policy `inserir`.
  - I12 Views usam `security_invoker`, para respeitar o RLS. Enforced: migrations de views.
- sinks: tabelas, views, funções `security definer`

## Global invariants
- G1 O RLS do Postgres é a fronteira de autorização; as checagens do app (`exigirModulo`, layouts) são uma segunda camada. Enforced: `supabase/migrations/**`.
- G2 A `service_role` não é usada pelo app na Vercel; existe só na Edge Function. Enforced: `src/lib/supabase/env.ts` `supabaseEnv`.
