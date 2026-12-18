alter table public.boletos
  add column grupo_id uuid,
  add column parcela_numero integer not null default 1 check (parcela_numero between 1 and 24),
  add column parcelas_total integer not null default 1 check (parcelas_total between 1 and 24);

alter table public.boletos
  add constraint boletos_parcela_numero_valida check (parcela_numero <= parcelas_total);

create index boletos_grupo_id on public.boletos (grupo_id) where grupo_id is not null;
