-- Regras de vendas, estoque, clientes e histórico. Roda numa transação desfeita no fim:
--   docker exec -i supabase_db_loja-sistema psql -U postgres -v ON_ERROR_STOP=1 -q < supabase/tests/vendas_estoque_historico.sql
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'admin@teste.local'), ('00000000-0000-0000-0000-0000000000b2', 'balcao@teste.local');
update public.perfis set admin = true where user_id = '00000000-0000-0000-0000-0000000000a1';
update public.perfis set permissoes = '{"vendas":"lancar"}' where user_id = '00000000-0000-0000-0000-0000000000b2';

create function pg_temp.entrar(u text, aal text default 'aal2') returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create function pg_temp.ok(c boolean, t text) returns void language plpgsql as
$$ begin if c is not true then raise exception 'FALHOU: %', t; end if; raise notice 'ok: %', t; end $$;
create function pg_temp.recusa(q text, parte text) returns void language plpgsql as
$$ begin
  begin execute q; exception when others then
    if sqlerrm like '%' || parte || '%' then raise notice 'ok: recusou (%)', sqlerrm; return; end if;
    raise exception 'FALHOU: erro inesperado em % → %', q, sqlerrm;
  end;
  raise exception 'FALHOU: deveria recusar %', q;
end $$;
create function pg_temp.est(p bigint) returns numeric language sql as $$ select estoque_atual from public.produtos where id = p $$;
create temp table ids (k text primary key, id bigint);
grant all on ids to authenticated;
set local role authenticated;
select pg_temp.entrar('00000000-0000-0000-0000-0000000000a1');

-- compra manual soma; editar, desligar e excluir acertam a diferença
with c as (insert into public.categorias (nome) values ('TESTE CAT') returning id), p as (
  insert into public.produtos (categoria_id, nome, codigo) select id, n, cod from c, (values ('CIMENTO 50KG TESTE', '789'), ('LUVA SOLDAVEL TESTE', null)) v(n, cod) returning id, nome)
insert into ids select case when nome like 'CIM%' then 'cim' else 'luva' end, id from p;
with x as (insert into public.compras_produto (produto_id, data, preco_compra, preco_venda, quantidade) select id, current_date, 30, 40, 10 from ids where k = 'cim' returning id) insert into ids select 'compra', id from x;
select pg_temp.ok(pg_temp.est(id) = 10, 'compra manual soma') from ids where k = 'cim';
update public.compras_produto set quantidade = 12 where id = (select id from ids where k = 'compra');
select pg_temp.ok(pg_temp.est(id) = 12, 'editar compra ajusta a diferença') from ids where k = 'cim';
update public.compras_produto set soma_estoque = false where id = (select id from ids where k = 'compra');
select pg_temp.ok(pg_temp.est(id) = 0, 'desligar tira do estoque') from ids where k = 'cim';
update public.compras_produto set soma_estoque = true, quantidade = 10 where id = (select id from ids where k = 'compra');
select pg_temp.ok(public.importar_nota(jsonb_build_object('nota', jsonb_build_object('fornecedor', 'F'), 'itens', jsonb_build_array(jsonb_build_object('produto_id', id, 'quantidade', 5, 'valor_unitario', 30, 'preco_venda', 40)))) > 0, 'nota gravada') from ids where k = 'cim';
select pg_temp.ok(pg_temp.est(id) = 15, 'nota soma uma vez só') from ids where k = 'cim';
insert into public.compras_produto (produto_id, data, preco_compra, preco_venda, quantidade, origem) select id, current_date - 9, 1, 2, 99, 'planilha-teste' from ids where k = 'cim';
select pg_temp.ok(pg_temp.est(id) = 15, 'planilha importada não soma') from ids where k = 'cim';

-- balcão: só vende
insert into public.clientes (nome, limite_fiado) values ('JOAO TESTE', 100);
insert into ids select 'joao', id from public.clientes where nome = 'JOAO TESTE';
select pg_temp.entrar('00000000-0000-0000-0000-0000000000b2');
select pg_temp.ok((select count(*) from public.produtos) = 0, 'balcão não lê a tabela de produtos');
select pg_temp.ok((select count(*) from public.buscar_produtos_venda('teste cim')) = 1, 'busca por palavras em qualquer ordem');
select pg_temp.ok((select nome from public.buscar_produtos_venda('789')) like 'CIMENTO%', 'busca por código');
create function pg_temp.venda(chave uuid, resto jsonb) returns bigint language sql as
$$ select public.registrar_venda(jsonb_build_object('chave', chave, 'itens', jsonb_build_array(
     jsonb_build_object('produto_id', (select id from ids where k = 'cim'), 'quantidade', '2', 'preco', '40'),
     jsonb_build_object('produto_id', (select id from ids where k = 'luva'), 'quantidade', '1.5', 'preco', '10'),
     jsonb_build_object('descricao', 'Frete', 'quantidade', '1', 'preco', '5'))) || resto) $$;
insert into ids select 'v1', pg_temp.venda('11111111-1111-4111-8111-111111111111', jsonb_build_object('desconto', 10, 'dinheiro', 30, 'fiado', 60, 'cliente_id', (select id from ids where k = 'joao')));
select pg_temp.ok(pg_temp.venda('11111111-1111-4111-8111-111111111111', '{"dinheiro":100}') = (select id from ids where k = 'v1'), 'clique duplo não vende de novo');
select pg_temp.ok((select count(*) = 1 and sum(total) = 90 from public.vendas), 'balcão vê a própria venda de hoje');
select pg_temp.recusa($$select pg_temp.venda(gen_random_uuid(), '{"dinheiro":99}')$$, 'soma dos pagamentos');
select pg_temp.recusa($$select pg_temp.venda(gen_random_uuid(), '{"fiado":100}')$$, 'precisa do nome');
select pg_temp.recusa($$select pg_temp.venda(gen_random_uuid(), jsonb_build_object('fiado', 100, 'liberar_limite', true, 'cliente_id', (select id from ids where k = 'joao')))$$, 'passa do limite');
select pg_temp.recusa($$select public.cancelar_venda((select id from ids where k = 'v1'), 'x')$$, 'Sem permissão');
select pg_temp.recusa($$select public.mover_estoque(1, 5)$$, 'permission denied');
select pg_temp.recusa($$insert into public.vendas (chave, subtotal, total, dinheiro) values (gen_random_uuid(), 1, 1, 1)$$, 'permission denied');
select pg_temp.ok((select count(*) from public.historico) = 0, 'balcão não vê o histórico');
select pg_temp.entrar('00000000-0000-0000-0000-0000000000b2', 'aal1');
select pg_temp.recusa($$select pg_temp.venda(gen_random_uuid(), '{"dinheiro":100}')$$, 'Sem permissão');
select pg_temp.ok((select count(*) from public.buscar_produtos_venda('teste')) = 0, 'sem o autenticador a busca não devolve nada');

select pg_temp.entrar('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ok(pg_temp.est(id) = 13, 'venda baixa o estoque') from ids where k = 'cim';
select pg_temp.ok(pg_temp.est(id) is null, 'produto sem contagem continua sem contagem') from ids where k = 'luva';
select pg_temp.ok((select valor = 60 and produtos = '2 CIMENTO 50KG TESTE, 1.5 LUVA SOLDAVEL TESTE, 1 Frete' from public.fiados where venda_id = (select id from ids where k = 'v1')), 'fiado criado com os itens');
select pg_temp.recusa($$select public.desfazer(id) from public.historico where tabela = 'fiados'$$, 'veio de uma venda');
-- vende mais do que tem: baixa só o que havia e o cancelamento devolve só isso
insert into ids select 'v2', public.registrar_venda(jsonb_build_object('chave', gen_random_uuid(), 'dinheiro', 800, 'itens', jsonb_build_array(jsonb_build_object('produto_id', id, 'quantidade', 20, 'preco', 40)))) from ids where k = 'cim';
select pg_temp.ok(pg_temp.est(id) = 0, 'estoque não fica negativo') from ids where k = 'cim';
select public.cancelar_venda((select id from ids where k = 'v2'), 'teste');
select pg_temp.ok(pg_temp.est(id) = 13, 'cancelar devolve só o que saiu') from ids where k = 'cim';
select public.cancelar_venda((select id from ids where k = 'v1'), 'teste');
select pg_temp.ok(pg_temp.est(id) = 15, 'cancelar devolve o estoque') from ids where k = 'cim';
select pg_temp.ok(not exists (select 1 from public.fiados where venda_id is not null), 'cancelar apaga o fiado');
select pg_temp.recusa($$select public.cancelar_venda((select id from ids where k = 'v1'), 'x')$$, 'já foi cancelada');

-- histórico e desfazer
select pg_temp.ok(not exists (select 1 from public.historico where tabela = 'produtos' and acao = 'alterou'), 'movimento automático de estoque não enche o histórico');
insert into public.boletos (descricao, valor, vencimento) values ('BOLETO TESTE', 50, current_date);
update public.boletos set valor = 70 where descricao = 'BOLETO TESTE';
update public.boletos set valor = 80 where descricao = 'BOLETO TESTE';
select pg_temp.recusa($$select public.desfazer(id) from public.historico where tabela = 'boletos' and depois ->> 'valor' = '70.00'$$, 'mudou de novo');
select public.desfazer(id) from public.historico where tabela = 'boletos' and acao = 'alterou' and depois ->> 'valor' = '80.00';
select pg_temp.ok((select valor from public.boletos where descricao = 'BOLETO TESTE') = 70, 'desfaz a alteração');
insert into ids select 'bol', id from public.boletos where descricao = 'BOLETO TESTE';
delete from public.boletos where descricao = 'BOLETO TESTE';
select public.desfazer(id) from public.historico where tabela = 'boletos' and acao = 'excluiu';
select pg_temp.ok((select id = (select id from ids where k = 'bol') and descricao_normalizada is not null from public.boletos where descricao = 'BOLETO TESTE'), 'recupera o excluído com o mesmo número');
delete from public.compras_produto where id = (select id from ids where k = 'compra');
select pg_temp.ok(pg_temp.est(id) = 5, 'excluir compra tira do estoque') from ids where k = 'cim';
select public.desfazer(id) from public.historico where tabela = 'compras_produto' and acao = 'excluiu';
select pg_temp.ok(pg_temp.est(id) = 15, 'recuperar a compra devolve ao estoque') from ids where k = 'cim';

-- contagem, clientes
select pg_temp.ok(public.salvar_contagem(jsonb_build_array(jsonb_build_object('id', id, 'estoque', 7))) = 1, 'contagem grava') from ids where k = 'cim';
select pg_temp.ok(pg_temp.est(id) = 7, 'contagem vale') from ids where k = 'cim';
insert into public.clientes (nome, telefone) values ('JOAO TESTES', '84999990000');
insert into ids select 'joao2', id from public.clientes where nome = 'JOAO TESTES';
insert into public.fiados (cliente_id, data, mes_referencia, valor) select id, '2026-10-05', '2026-10-01', 30 from ids where k in ('joao', 'joao2');
select pg_temp.ok((select count(*) from public.clientes_parecidos() where nome_a like 'JOAO TEST%') = 1, 'acha os parecidos');
select public.juntar_clientes((select id from ids where k = 'joao2'), (select id from ids where k = 'joao'));
select pg_temp.ok((select total = 60 and telefone = '84999990000' and limite_fiado = 100 and ultimo_movimento = '2026-10-05' from public.v_cobranca where nome = 'JOAO TESTE'), 'juntou dívida e telefone');
select pg_temp.ok(not exists (select 1 from public.clientes where nome = 'JOAO TESTES'), 'origem some');
reset role;
select public.chamar_aviso_boletos();
select pg_temp.ok((select count(*) from cron.job where jobname in ('aviso-boletos', 'limpar-historico')) = 2, 'agendamentos criados');
rollback;
