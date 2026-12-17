-- Perfis de usuário e permissões por aba (módulo).
-- permissoes: {"fiado": "editar" | "ver", "caixa": ..., "saidas": ..., "produtos": ..., "analises": "ver"}
-- Módulo ausente = sem acesso. Admin acessa tudo e gerencia usuários.

create table public.perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  nome text,
  admin boolean not null default false,
  ativo boolean not null default true,
  permissoes jsonb not null default '{}'::jsonb
    check (jsonb_typeof(permissoes) = 'object'),
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------- funções de checagem
-- security definer: leem perfis sem depender do RLS da própria tabela (evita recursão).
create or replace function public.eh_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select admin and ativo from public.perfis where user_id = auth.uid()), false) $$;

create or replace function public.pode_ver(modulo text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select ativo and (admin or permissoes ->> modulo in ('ver', 'editar'))
    from public.perfis where user_id = auth.uid()
  ), false)
$$;

create or replace function public.pode_editar(modulo text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select ativo and (admin or permissoes ->> modulo = 'editar')
    from public.perfis where user_id = auth.uid()
  ), false)
$$;

revoke execute on function public.eh_admin(), public.pode_ver(text), public.pode_editar(text) from public, anon;
grant execute on function public.eh_admin(), public.pode_ver(text), public.pode_editar(text) to authenticated;

-- ---------------------------------------------------------------- perfis: RLS
alter table public.perfis enable row level security;
create policy "ver_proprio_ou_admin" on public.perfis for select to authenticated
  using (user_id = auth.uid() or public.eh_admin());
-- Usuário comum só muda o próprio nome; admin muda tudo (inclusive de outros).
create policy "admin_altera" on public.perfis for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
create policy "admin_remove" on public.perfis for delete to authenticated
  using (public.eh_admin() and user_id <> auth.uid());
revoke all on public.perfis from anon;
revoke insert, truncate, trigger, references on public.perfis from authenticated;

create or replace function public.alterar_meu_nome(novo_nome text)
returns void language sql security definer set search_path = ''
as $$ update public.perfis set nome = nullif(btrim(left(novo_nome, 80)), '') where user_id = auth.uid() $$;
revoke execute on function public.alterar_meu_nome(text) from public, anon;
grant execute on function public.alterar_meu_nome(text) to authenticated;

-- Perfil criado junto com o usuário (sem permissões; a admin libera as abas).
create or replace function public.criar_perfil()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.perfis (user_id, email) values (new.id, coalesce(new.email, '')) on conflict do nothing;
  return new;
end $$;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.criar_perfil();

-- Usuários que já existiam viram administradores (em produção: a dona da loja).
insert into public.perfis (user_id, email, admin)
select id, coalesce(email, ''), true from auth.users
on conflict (user_id) do update set admin = true;

-- ---------------------------------------------------------------- RLS por módulo
-- Leitura: quem vê o módulo, ou quem vê Análises (os gráficos somam dados de todos).
-- Escrita: só quem edita o módulo.
do $$
declare
  par text[];
  pares text[][] := array[
    ['clientes','fiado'], ['fiados','fiado'], ['fiado_pagamentos','fiado'],
    ['caixa_dias','caixa'],
    ['boletos','saidas'], ['gastos_fixos','saidas'], ['gastos_fixos_mes','saidas'],
    ['categorias','produtos'], ['produtos','produtos'], ['compras_produto','produtos'], ['configuracoes','produtos']
  ];
begin
  foreach par slice 1 in array pares loop
    execute format('drop policy if exists "autenticados_tudo" on public.%I', par[1]);
    execute format('create policy "ler" on public.%I for select to authenticated using (public.pode_ver(%L) or public.pode_ver(''analises''))', par[1], par[2]);
    execute format('create policy "inserir" on public.%I for insert to authenticated with check (public.pode_editar(%L))', par[1], par[2]);
    execute format('create policy "alterar" on public.%I for update to authenticated using (public.pode_editar(%L)) with check (public.pode_editar(%L))', par[1], par[2], par[2]);
    execute format('create policy "excluir" on public.%I for delete to authenticated using (public.pode_editar(%L))', par[1], par[2]);
  end loop;
end $$;
