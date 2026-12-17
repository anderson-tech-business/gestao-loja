-- Verificação em duas etapas obrigatória: os dados só aparecem para sessões AAL2
-- (senha + código do app autenticador). Política "restrictive" soma-se às já existentes.
create or replace function public.sessao_mfa()
returns boolean language sql stable set search_path = ''
as $$ select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' $$;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "exige_mfa" on public.%I', t);
    execute format('create policy "exige_mfa" on public.%I as restrictive for all to authenticated using (public.sessao_mfa()) with check (public.sessao_mfa())', t);
  end loop;
end $$;

-- Funções security definer não passam pelo RLS: conferem a sessão por conta própria.
create or replace function public.caixa_dia_lancado(dia date)
returns boolean language sql stable security definer set search_path = ''
as $$ select public.sessao_mfa() and public.pode_lancar('caixa') and exists (select 1 from public.caixa_dias where data = dia) $$;

create or replace function public.alterar_meu_nome(novo_nome text)
returns void language sql security definer set search_path = ''
as $$ update public.perfis set nome = nullif(btrim(left(novo_nome, 80)), '') where user_id = auth.uid() and public.sessao_mfa() $$;
