-- Gestão da Loja: schema inicial
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- Normalização de nomes: trim, maiúsculas, sem acento, espaços simples.
-- Mantenha em sincronia com src/lib/normalizar.ts e scripts/importar-planilhas.py.
create or replace function public.normalizar_nome(txt text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select upper(regexp_replace(btrim(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(txt, ''))), '\s+', ' ', 'g'))
$$;

-- Data de hoje no fuso da loja
create or replace function public.hoje_sp()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- ---------------------------------------------------------------- configuracoes
create table public.configuracoes (
  chave text primary key,
  valor text not null
);

-- ---------------------------------------------------------------- fiado
create table public.clientes (
  id bigint generated always as identity primary key,
  nome text not null check (btrim(nome) <> ''),
  nome_normalizado text generated always as (public.normalizar_nome(nome)) stored unique,
  criado_em timestamptz not null default now()
);
create index clientes_nome_trgm on public.clientes using gin (nome_normalizado extensions.gin_trgm_ops);

create table public.fiados (
  id bigint generated always as identity primary key,
  cliente_id bigint not null references public.clientes(id) on delete restrict,
  data date not null,
  mes_referencia date not null check (extract(day from mes_referencia) = 1),
  valor numeric(12,2) not null check (valor > 0),
  produtos text,
  origem text unique,
  criado_em timestamptz not null default now()
);
create index fiados_cliente_mes on public.fiados (cliente_id, mes_referencia);
create index fiados_mes on public.fiados (mes_referencia);

create table public.fiado_pagamentos (
  id bigint generated always as identity primary key,
  cliente_id bigint not null references public.clientes(id) on delete restrict,
  data date not null,
  mes_referencia date not null check (extract(day from mes_referencia) = 1),
  valor numeric(12,2) not null check (valor > 0),
  observacao text,
  criado_em timestamptz not null default now()
);
create index fiado_pagamentos_cliente_mes on public.fiado_pagamentos (cliente_id, mes_referencia);

-- ---------------------------------------------------------------- caixa
create table public.caixa_dias (
  id bigint generated always as identity primary key,
  data date not null unique,
  abertura numeric(12,2) not null default 0,
  dinheiro numeric(12,2) not null default 0,
  cartao numeric(12,2) not null default 0,
  pix numeric(12,2) not null default 0,
  fiado numeric(12,2) not null default 0,
  saida numeric(12,2) not null default 0,
  sistema numeric(12,2) not null default 0,
  pg_fiado numeric(12,2) not null default 0,
  sangria numeric(12,2) not null default 0,
  observacao text,
  origem text unique,
  total_dia numeric(12,2) generated always as (dinheiro + cartao + pix) stored,
  total_entrada numeric(12,2) generated always as (dinheiro + cartao + pix + pg_fiado) stored,
  conferencia numeric(12,2) generated always as (dinheiro + cartao + pix - sistema) stored,
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------- saídas
create table public.boletos (
  id bigint generated always as identity primary key,
  descricao text not null check (btrim(descricao) <> ''),
  descricao_normalizada text generated always as (public.normalizar_nome(descricao)) stored,
  valor numeric(12,2) not null check (valor >= 0),
  vencimento date not null,
  pago boolean not null default false,
  pago_em date,
  observacao text,
  origem text unique,
  criado_em timestamptz not null default now()
);
create index boletos_vencimento on public.boletos (vencimento);
create index boletos_desc_trgm on public.boletos using gin (descricao_normalizada extensions.gin_trgm_ops);

create table public.gastos_fixos (
  id bigint generated always as identity primary key,
  descricao text not null check (btrim(descricao) <> ''),
  descricao_normalizada text generated always as (public.normalizar_nome(descricao)) stored unique,
  valor numeric(12,2) not null default 0 check (valor >= 0),
  dia_vencimento int not null check (dia_vencimento between 1 and 31),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.gastos_fixos_mes (
  id bigint generated always as identity primary key,
  gasto_fixo_id bigint not null references public.gastos_fixos(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  valor numeric(12,2) not null check (valor >= 0),
  vencimento date,
  pago boolean not null default false,
  origem text unique,
  unique (gasto_fixo_id, mes)
);

-- ---------------------------------------------------------------- produtos
create table public.categorias (
  id bigint generated always as identity primary key,
  nome text not null unique check (btrim(nome) <> '')
);

create table public.produtos (
  id bigint generated always as identity primary key,
  categoria_id bigint not null references public.categorias(id) on delete restrict,
  nome text not null check (btrim(nome) <> ''),
  nome_normalizado text generated always as (public.normalizar_nome(nome)) stored,
  criado_em timestamptz not null default now(),
  unique (categoria_id, nome_normalizado)
);
create index produtos_nome_trgm on public.produtos using gin (nome_normalizado extensions.gin_trgm_ops);

create table public.compras_produto (
  id bigint generated always as identity primary key,
  produto_id bigint not null references public.produtos(id) on delete cascade,
  data date not null,
  preco_compra numeric(12,2) not null check (preco_compra >= 0),
  preco_venda numeric(12,2) not null check (preco_venda >= 0),
  quantidade numeric(12,3) not null default 0 check (quantidade >= 0),
  origem text unique,
  criado_em timestamptz not null default now()
);
create index compras_produto_produto_data on public.compras_produto (produto_id, data);

-- ---------------------------------------------------------------- RLS
do $$
declare t text;
begin
  foreach t in array array['configuracoes','clientes','fiados','fiado_pagamentos','caixa_dias','boletos',
                           'gastos_fixos','gastos_fixos_mes','categorias','produtos','compras_produto']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "autenticados_tudo" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- views
-- security_invoker: as views respeitam o RLS de quem consulta.

create view public.v_fiado_cliente_mes with (security_invoker = true) as
with f as (
  select cliente_id, mes_referencia, sum(valor) as total_fiado, count(*) as lancamentos
  from public.fiados group by 1, 2
), p as (
  select cliente_id, mes_referencia, sum(valor) as total_pago
  from public.fiado_pagamentos group by 1, 2
)
select
  c.id as cliente_id, c.nome, c.nome_normalizado,
  coalesce(f.mes_referencia, p.mes_referencia) as mes_referencia,
  coalesce(f.total_fiado, 0)::numeric(12,2) as total_fiado,
  coalesce(p.total_pago, 0)::numeric(12,2) as total_pago,
  (coalesce(f.total_fiado, 0) - coalesce(p.total_pago, 0))::numeric(12,2) as saldo,
  coalesce(f.lancamentos, 0) as lancamentos
from f
full join p on p.cliente_id = f.cliente_id and p.mes_referencia = f.mes_referencia
join public.clientes c on c.id = coalesce(f.cliente_id, p.cliente_id);

create view public.v_caixa_resumo_mes with (security_invoker = true) as
select
  date_trunc('month', data)::date as mes,
  count(*) as dias,
  sum(total_dia)::numeric(12,2) as total_vendas,
  sum(total_entrada)::numeric(12,2) as entradas,
  sum(saida)::numeric(12,2) as saidas,
  (sum(total_entrada) - sum(saida))::numeric(12,2) as saldo,
  sum(sangria)::numeric(12,2) as sangrias,
  sum(fiado)::numeric(12,2) as fiado_vendido,
  sum(pg_fiado)::numeric(12,2) as fiado_recebido,
  sum(sistema)::numeric(12,2) as sistema,
  sum(conferencia)::numeric(12,2) as conferencia,
  round(sum(total_entrada) / nullif(count(*), 0), 2) as media_dia
from public.caixa_dias
group by 1;

create view public.v_produto_ultima_compra with (security_invoker = true) as
with aliq as (
  select coalesce((select valor::numeric from public.configuracoes where chave = 'aliquota_imposto'), 0.08) as a
), c as (
  select cp.*,
    row_number() over (partition by produto_id order by data desc, id desc) as rn,
    data - lag(data) over (partition by produto_id order by data, id) as dias_desde_anterior,
    count(*) over (partition by produto_id) as n_compras,
    min(data) over (partition by produto_id) as primeira_data
  from public.compras_produto cp
)
select
  p.id as produto_id, p.nome, p.nome_normalizado, p.categoria_id, cat.nome as categoria,
  c.id as compra_id, c.data, c.preco_compra, c.preco_venda, c.quantidade,
  c.n_compras, c.dias_desde_anterior as dias_ultimo_intervalo,
  case when c.n_compras > 1 then round((c.data - c.primeira_data)::numeric / (c.n_compras - 1), 1) end as media_dias_entre_compras,
  round(c.preco_venda * aliq.a, 2) as imposto_unit,
  round(c.preco_venda - c.preco_compra - c.preco_venda * aliq.a, 2) as lucro_liquido_unit,
  case when c.preco_venda > 0 then round((c.preco_venda - c.preco_compra - c.preco_venda * aliq.a) / c.preco_venda * 100, 1) end as margem_pct,
  round(c.preco_compra * c.quantidade, 2) as total_compra,
  round(c.preco_venda * c.quantidade, 2) as total_venda,
  round((c.preco_venda - c.preco_compra - c.preco_venda * aliq.a) * c.quantidade, 2) as lucro_liquido_total
from public.produtos p
join public.categorias cat on cat.id = p.categoria_id
left join c on c.produto_id = p.id and c.rn = 1
cross join aliq;

-- Somatória pela última compra de cada produto, por categoria
create view public.v_produtos_somatoria with (security_invoker = true) as
select
  categoria_id, categoria,
  count(*) filter (where compra_id is not null) as produtos,
  coalesce(sum(total_compra), 0)::numeric(14,2) as total_compra,
  coalesce(sum(total_venda), 0)::numeric(14,2) as total_venda,
  coalesce(sum(total_venda * (select coalesce((select valor::numeric from public.configuracoes where chave = 'aliquota_imposto'), 0.08))), 0)::numeric(14,2) as imposto,
  coalesce(sum(lucro_liquido_total), 0)::numeric(14,2) as lucro_liquido
from public.v_produto_ultima_compra
group by categoria_id, categoria;

create view public.v_boletos_amanha with (security_invoker = true) as
select * from public.boletos
where not pago and vencimento = public.hoje_sp() + 1;

-- ---------------------------------------------------------------- seed
insert into public.configuracoes (chave, valor) values ('aliquota_imposto', '0.08')
on conflict (chave) do nothing;
