-- Cadastro de produtos mais completo e visão mensal por produto para a análise.

alter table public.produtos
  add column codigo text check (codigo is null or btrim(codigo) <> ''),
  add column unidade text not null default 'UN' check (btrim(unidade) <> ''),
  add column fornecedor text,
  add column estoque_atual numeric(12,3) check (estoque_atual is null or estoque_atual >= 0),
  add column estoque_minimo numeric(12,3) check (estoque_minimo is null or estoque_minimo >= 0),
  add column ativo boolean not null default true,
  add column observacao text;

create unique index produtos_codigo_unico on public.produtos (upper(codigo)) where codigo is not null;
create index produtos_fornecedor on public.produtos (fornecedor);

-- Compras agregadas por produto e mês (base dos rankings, filtros e comparações por produto).
create view public.v_compras_produto_mes with (security_invoker = true) as
select c.produto_id, p.nome, p.categoria_id, cat.nome as categoria, p.fornecedor,
       date_trunc('month', c.data)::date as mes,
       sum(c.preco_compra * c.quantidade)::numeric(14,2) as gasto,
       sum(c.preco_venda * c.quantidade)::numeric(14,2) as venda_potencial,
       sum(c.quantidade)::numeric(14,3) as quantidade,
       count(*)::int as compras,
       round(avg(c.preco_compra), 2) as custo_medio,
       round(avg(c.preco_venda), 2) as venda_media,
       min(c.data) as primeira, max(c.data) as ultima
from public.compras_produto c
join public.produtos p on p.id = c.produto_id
join public.categorias cat on cat.id = p.categoria_id
group by c.produto_id, p.nome, p.categoria_id, cat.nome, p.fornecedor, date_trunc('month', c.data);
