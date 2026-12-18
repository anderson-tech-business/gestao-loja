-- Custo unitário com frações de centavo (ex.: parafuso a R$ 0,035): com 2 casas, 1.000 un. viravam R$ 40,00 em vez de R$ 35,00.
-- O Postgres não muda o tipo de uma coluna usada por views: elas saem e voltam iguais
-- (só custo_medio passa a ter 6 casas). Os valores já gravados não mudam.

drop view public.v_produtos_somatoria, public.v_produto_ultima_compra, public.v_analise_mes, public.v_compras_mes_categoria, public.v_compras_produto_mes;

alter table public.compras_produto alter column preco_compra type numeric(14,6);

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

create view public.v_compras_mes_categoria with (security_invoker = true) as
select date_trunc('month', c.data)::date as mes,
       cat.id as categoria_id, cat.nome as categoria,
       sum(c.preco_compra * c.quantidade)::numeric(14,2) as total,
       count(*)::int as qtd
from public.compras_produto c
join public.produtos p on p.id = c.produto_id
join public.categorias cat on cat.id = p.categoria_id
group by 1, 2, 3;

create view public.v_compras_produto_mes with (security_invoker = true) as
select c.produto_id, p.nome, p.categoria_id, cat.nome as categoria, p.fornecedor,
       date_trunc('month', c.data)::date as mes,
       sum(c.preco_compra * c.quantidade)::numeric(14,2) as gasto,
       sum(c.preco_venda * c.quantidade)::numeric(14,2) as venda_potencial,
       sum(c.quantidade)::numeric(14,3) as quantidade,
       count(*)::int as compras,
       round(avg(c.preco_compra), 6) as custo_medio,
       round(avg(c.preco_venda), 2) as venda_media,
       min(c.data) as primeira, max(c.data) as ultima
from public.compras_produto c
join public.produtos p on p.id = c.produto_id
join public.categorias cat on cat.id = p.categoria_id
group by c.produto_id, p.nome, p.categoria_id, cat.nome, p.fornecedor, date_trunc('month', c.data);

-- Views novas: só leitura, só para quem está logado (o RLS das tabelas continua valendo).
revoke all on public.v_produtos_somatoria, public.v_produto_ultima_compra, public.v_analise_mes, public.v_compras_mes_categoria, public.v_compras_produto_mes from anon, authenticated;
grant select on public.v_produtos_somatoria, public.v_produto_ultima_compra, public.v_analise_mes, public.v_compras_mes_categoria, public.v_compras_produto_mes to authenticated;
grant select on public.v_produtos_somatoria, public.v_produto_ultima_compra, public.v_analise_mes, public.v_compras_mes_categoria, public.v_compras_produto_mes to service_role;

-- Igual à versão anterior, mas guarda o custo unitário com até 6 casas.
create or replace function public.importar_nota(dados jsonb)
returns bigint
language plpgsql security invoker set search_path = ''
as $$
declare
  n jsonb := dados -> 'nota';
  it jsonb;
  v_nota bigint;
  v_prod bigint;
  v_data date := coalesce(nullif(n ->> 'data_emissao', '')::date, (now() at time zone 'America/Sao_Paulo')::date);
  v_cnpj text := regexp_replace(coalesce(n ->> 'cnpj', ''), '\D', '', 'g');
  v_forn text := nullif(btrim(coalesce(n ->> 'fornecedor', '')), '');
  v_qtd numeric;
begin
  if not public.pode_editar('produtos') then
    raise exception 'Sem permissão para lançar notas' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(dados -> 'itens', '[]'::jsonb)) = 0 then
    raise exception 'A nota precisa de pelo menos um item' using errcode = '23514';
  end if;

  insert into public.notas_compra (chave_acesso, fornecedor, cnpj, numero, data_emissao, valor_total, arquivo_path, leitura)
  values (nullif(n ->> 'chave_acesso', ''), v_forn, nullif(v_cnpj, ''), nullif(btrim(coalesce(n ->> 'numero', '')), ''), v_data,
          nullif(n ->> 'valor_total', '')::numeric, nullif(n ->> 'arquivo_path', ''), coalesce(nullif(n ->> 'leitura', ''), 'manual'))
  returning id into v_nota;

  for it in select * from jsonb_array_elements(dados -> 'itens') loop
    v_prod := nullif(it ->> 'produto_id', '')::bigint;
    v_qtd := (it ->> 'quantidade')::numeric;
    if v_prod is null then
      insert into public.produtos (categoria_id, nome, unidade, fornecedor)
      values ((it ->> 'categoria_id')::bigint, btrim(it ->> 'novo_nome'),
              coalesce(nullif(upper(btrim(coalesce(it ->> 'unidade', ''))), ''), 'UN'), v_forn)
      on conflict (categoria_id, nome_normalizado) do update set nome = public.produtos.nome
      returning id into v_prod;
    end if;

    insert into public.compras_produto (produto_id, data, preco_compra, preco_venda, quantidade, nota_id)
    values (v_prod, v_data, round((it ->> 'valor_unitario')::numeric, 6), round((it ->> 'preco_venda')::numeric, 2), v_qtd, v_nota);

    update public.produtos set estoque_atual = coalesce(estoque_atual, 0) + v_qtd where id = v_prod;

    if btrim(coalesce(it ->> 'descricao', '')) <> '' then
      insert into public.produto_apelidos (cnpj, descricao, produto_id)
      values (v_cnpj, btrim(it ->> 'descricao'), v_prod)
      on conflict (cnpj, descricao_normalizada)
      do update set produto_id = excluded.produto_id, usos = public.produto_apelidos.usos + 1, atualizado_em = now();
    end if;
  end loop;

  if dados ? 'boleto' and jsonb_typeof(dados -> 'boleto') = 'object' then
    insert into public.boletos (descricao, valor, vencimento)
    values (coalesce(v_forn, 'Nota de compra') || coalesce(' · NF ' || nullif(n ->> 'numero', ''), ''),
            (dados -> 'boleto' ->> 'valor')::numeric, (dados -> 'boleto' ->> 'vencimento')::date);
  end if;

  return v_nota;
end $$;
