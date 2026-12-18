-- Controle de uso dos provedores de IA gratuitos (limite diário por provedor).
create table public.uso_ia (
  id bigint generated always as identity primary key,
  data date not null default (now() at time zone 'America/Sao_Paulo')::date,
  provedor text not null,
  tipo text not null check (tipo in ('visao', 'chat')),
  sucesso boolean not null default false,
  user_id uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
create index uso_ia_data_provedor on public.uso_ia (data, provedor);

alter table public.uso_ia enable row level security;
-- Qualquer usuário logado registra o próprio uso; só a admin lê o detalhe.
create policy "registrar" on public.uso_ia for insert to authenticated with check (user_id = auth.uid());
create policy "ler" on public.uso_ia for select to authenticated using (public.eh_admin());
create policy "exige_mfa" on public.uso_ia as restrictive for all to authenticated using (public.sessao_mfa()) with check (public.sessao_mfa());
revoke all on public.uso_ia from anon;
revoke truncate, trigger, references on public.uso_ia from authenticated;

-- Total de chamadas de hoje por provedor (só números, para aplicar o limite para todos os usuários).
create or replace function public.uso_ia_hoje()
returns table (provedor text, total bigint, sucessos bigint)
language sql stable security definer set search_path = ''
as $$
  select u.provedor, count(*), count(*) filter (where u.sucesso)
  from public.uso_ia u
  where public.sessao_mfa() and u.data = (now() at time zone 'America/Sao_Paulo')::date
  group by u.provedor
$$;
revoke execute on function public.uso_ia_hoje() from public, anon;
grant execute on function public.uso_ia_hoje() to authenticated;
