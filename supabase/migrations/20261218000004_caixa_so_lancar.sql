-- Nível "lancar" (só no Caixa): a pessoa registra o caixa de um dia ainda não lançado,
-- mas não lê nenhum valor (nem o que ela mesma lançou) e não altera dias existentes.
create or replace function public.pode_lancar(modulo text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select ativo and (admin or permissoes ->> modulo in ('editar', 'lancar'))
    from public.perfis where user_id = auth.uid()
  ), false)
$$;
revoke execute on function public.pode_lancar(text) from public, anon;
grant execute on function public.pode_lancar(text) to authenticated;

drop policy "inserir" on public.caixa_dias;
create policy "inserir" on public.caixa_dias for insert to authenticated with check (public.pode_lancar('caixa'));

-- Para "lancar" saber se o dia já foi lançado sem ver valores.
create or replace function public.caixa_dia_lancado(dia date)
returns boolean language sql stable security definer set search_path = ''
as $$ select public.pode_lancar('caixa') and exists (select 1 from public.caixa_dias where data = dia) $$;
revoke execute on function public.caixa_dia_lancado(date) from public, anon;
grant execute on function public.caixa_dia_lancado(date) to authenticated;
