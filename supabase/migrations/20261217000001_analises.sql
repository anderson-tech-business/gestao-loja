-- Visões mensais para a aba Análises. Agregam no banco para não depender do limite de linhas da API.
-- security_invoker: respeitam o RLS de quem consulta (só usuários autenticados).

-- Um mês por linha, juntando caixa, boletos, gastos fixos e compras de mercadoria.
create view public.v_analise_mes with (security_invoker = true) as
with caixa as (
  select date_trunc('month', data)::date as mes,
         sum(total_dia) as vendas, sum(dinheiro) as dinheiro, sum(cartao) as cartao, sum(pix) as pix,
         sum(total_entrada) as entradas, sum(fiado) as fiado_vendido, sum(pg_fiado) as fiado_recebido,
         sum(saida) as saida_caixa, sum(sangria) as sangria, count(*)::int as dias_caixa
  from public.caixa_dias group by 1
), bol as (
  select date_trunc('month', vencimento)::date as mes, sum(valor) as boletos, count(*)::int as qtd_boletos
  from public.boletos group by 1
), fix as (
  select mes, sum(valor) as fixos from public.gastos_fixos_mes group by 1
), comp as (
  select date_trunc('month', data)::date as mes,
         sum(preco_compra * quantidade) as compras, sum(preco_venda * quantidade) as venda_potencial,
         count(*)::int as qtd_compras
  from public.compras_produto group by 1
)
select mes,
       coalesce(vendas, 0)::numeric(14,2) as vendas,
       coalesce(dinheiro, 0)::numeric(14,2) as dinheiro,
       coalesce(cartao, 0)::numeric(14,2) as cartao,
       coalesce(pix, 0)::numeric(14,2) as pix,
       coalesce(entradas, 0)::numeric(14,2) as entradas,
       coalesce(fiado_vendido, 0)::numeric(14,2) as fiado_vendido,
       coalesce(fiado_recebido, 0)::numeric(14,2) as fiado_recebido,
       coalesce(saida_caixa, 0)::numeric(14,2) as saida_caixa,
       coalesce(sangria, 0)::numeric(14,2) as sangria,
       coalesce(dias_caixa, 0) as dias_caixa,
       coalesce(boletos, 0)::numeric(14,2) as boletos,
       coalesce(qtd_boletos, 0) as qtd_boletos,
       coalesce(fixos, 0)::numeric(14,2) as fixos,
       coalesce(compras, 0)::numeric(14,2) as compras,
       coalesce(venda_potencial, 0)::numeric(14,2) as venda_potencial,
       coalesce(qtd_compras, 0) as qtd_compras
from caixa
full join bol using (mes)
full join fix using (mes)
full join comp using (mes);

-- Gasto com compras de mercadoria por mês e categoria.
create view public.v_compras_mes_categoria with (security_invoker = true) as
select date_trunc('month', c.data)::date as mes,
       cat.id as categoria_id, cat.nome as categoria,
       sum(c.preco_compra * c.quantidade)::numeric(14,2) as total,
       count(*)::int as qtd
from public.compras_produto c
join public.produtos p on p.id = c.produto_id
join public.categorias cat on cat.id = p.categoria_id
group by 1, 2, 3;
