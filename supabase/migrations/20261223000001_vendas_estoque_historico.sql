-- Sistema de vendas, estoque que acompanha compras e vendas, cadastro de clientes (telefone, limite, junção)
-- e histórico de alterações com "desfazer".

-- ================================================================ estoque
-- Um lugar só mexe no estoque. Devolve quanto realmente mudou: nunca fica negativo, e produto
-- sem contagem (null) não é "baixado" por venda.
create function public.mover_estoque(p_produto bigint, p_delta numeric)
returns numeric language plpgsql security definer set search_path = ''
as $$
declare v_antes numeric; v_depois numeric;
begin
  if coalesce(p_delta, 0) = 0 then return 0; end if;
  select estoque_atual into v_antes from public.produtos where id = p_produto for update;
  if not found or (v_antes is null and p_delta < 0) then return 0; end if;
  v_depois := greatest(coalesce(v_antes, 0) + p_delta, 0);
  -- O movimento já está na venda/compra; não repete no histórico de alterações.
  perform set_config('app.estoque_automatico', '1', true);
  update public.produtos set estoque_atual = v_depois where id = p_produto;
  perform set_config('app.estoque_automatico', '', true);
  return v_depois - coalesce(v_antes, 0);
end $$;
revoke execute on function public.mover_estoque(bigint, numeric) from public, anon, authenticated;

-- Compras já lançadas não mudam o estoque de hoje; as novas somam (a tela deixa desligar).
alter table public.compras_produto add column soma_estoque boolean not null default false;
alter table public.compras_produto alter column soma_estoque set default true;

create function public.compra_no_estoque()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op <> 'DELETE' and new.origem is not null then new.soma_estoque := false; end if; -- planilhas importadas
  if tg_op = 'UPDATE' and new.produto_id = old.produto_id then
    perform public.mover_estoque(new.produto_id,
      (case when new.soma_estoque then new.quantidade else 0 end) - (case when old.soma_estoque then old.quantidade else 0 end));
    return new;
  end if;
  if tg_op <> 'INSERT' and old.soma_estoque then perform public.mover_estoque(old.produto_id, -old.quantidade); end if;
  if tg_op <> 'DELETE' and new.soma_estoque then perform public.mover_estoque(new.produto_id, new.quantidade); end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke execute on function public.compra_no_estoque() from public, anon, authenticated;
create trigger compra_no_estoque before insert or update or delete on public.compras_produto
  for each row execute function public.compra_no_estoque();

-- Igual à versão anterior, sem somar o estoque: agora é o gatilho da compra que soma.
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

-- Contagem: grava vários produtos de uma vez. Campo ausente não muda; null apaga a contagem.
create function public.salvar_contagem(itens jsonb)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare v_n integer;
begin
  if not public.pode_editar('produtos') then raise exception 'Sem permissão para alterar o estoque' using errcode = '42501'; end if;
  update public.produtos p set
    estoque_atual = case when i.item ? 'estoque' then (i.item ->> 'estoque')::numeric else p.estoque_atual end,
    estoque_minimo = case when i.item ? 'minimo' then (i.item ->> 'minimo')::numeric else p.estoque_minimo end
  from (select x as item from jsonb_array_elements(itens) x) i
  where p.id = (i.item ->> 'id')::bigint;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.salvar_contagem(jsonb) from public, anon;
grant execute on function public.salvar_contagem(jsonb) to authenticated;

-- ================================================================ clientes e fiado
alter table public.clientes
  add column telefone text check (telefone ~ '^\d{10,11}$'),
  add column limite_fiado numeric(12,2) check (limite_fiado >= 0),
  add column ultima_cobranca date;
alter table public.fiado_pagamentos
  add column forma text check (forma in ('dinheiro', 'pix', 'cartao'));
create index fiado_pagamentos_data on public.fiado_pagamentos (data);

-- ================================================================ vendas
create table public.vendas (
  id bigint generated always as identity primary key,
  chave uuid not null unique,              -- gerada na tela: clicar duas vezes não vende duas vezes
  data date not null default public.hoje_sp(),
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid(),
  cliente_id bigint references public.clientes(id) on delete restrict,
  cliente_nome text,                       -- nome na hora da venda (comprovante)
  subtotal numeric(12,2) not null check (subtotal >= 0),
  desconto numeric(12,2) not null default 0 check (desconto >= 0),
  total numeric(12,2) not null check (total > 0),
  dinheiro numeric(12,2) not null default 0 check (dinheiro >= 0),
  cartao numeric(12,2) not null default 0 check (cartao >= 0),
  pix numeric(12,2) not null default 0 check (pix >= 0),
  fiado numeric(12,2) not null default 0 check (fiado >= 0),
  observacao text,
  cancelada_em timestamptz,
  cancelada_por uuid,
  motivo_cancelamento text,
  check (total = subtotal - desconto),
  check (total = dinheiro + cartao + pix + fiado),
  check (fiado = 0 or cliente_id is not null)
);
create index vendas_data on public.vendas (data);
create index vendas_cliente on public.vendas (cliente_id);

create table public.venda_itens (
  id bigint generated always as identity primary key,
  venda_id bigint not null references public.vendas(id) on delete cascade,
  produto_id bigint references public.produtos(id) on delete restrict, -- null = item avulso
  descricao text not null check (btrim(descricao) <> ''),
  unidade text not null default 'UN',
  quantidade numeric(12,3) not null check (quantidade > 0),
  preco_unitario numeric(12,2) not null check (preco_unitario >= 0),
  total numeric(12,2) not null check (total >= 0),
  custo_unitario numeric(14,6),            -- último custo na hora da venda
  baixa_estoque numeric(12,3) not null default 0 -- quanto saiu do estoque (volta igual no cancelamento)
);
create index venda_itens_venda on public.venda_itens (venda_id);
create index venda_itens_produto on public.venda_itens (produto_id);

-- Fiado nascido de uma venda: só o cancelamento da venda o apaga.
alter table public.fiados add column venda_id bigint unique references public.vendas(id) on delete restrict;

alter table public.vendas enable row level security;
alter table public.venda_itens enable row level security;
-- Quem só vende enxerga apenas as próprias vendas de hoje (para o comprovante).
create policy "ler" on public.vendas for select to authenticated using (
  public.pode_ver('vendas') or public.pode_ver('analises')
  or (public.pode_lancar('vendas') and criado_por = auth.uid() and data = public.hoje_sp()));
create policy "ler" on public.venda_itens for select to authenticated
  using (exists (select 1 from public.vendas v where v.id = venda_id)); -- segue o RLS da venda
create policy "exige_mfa" on public.vendas as restrictive for all to authenticated using (public.sessao_mfa()) with check (public.sessao_mfa());
create policy "exige_mfa" on public.venda_itens as restrictive for all to authenticated using (public.sessao_mfa()) with check (public.sessao_mfa());
-- Escrita só pelas funções abaixo.
revoke all on public.vendas, public.venda_itens from anon, authenticated;
grant select on public.vendas, public.venda_itens to authenticated;

-- Busca do balcão: nome (todas as palavras, em qualquer ordem) ou código exato. Não devolve custo.
create function public.buscar_produtos_venda(termo text)
returns table (id bigint, nome text, codigo text, unidade text, preco numeric, estoque numeric)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.nome, p.codigo, p.unidade, coalesce(c.preco_venda, 0), p.estoque_atual
  from public.produtos p
  left join lateral (select cp.preco_venda from public.compras_produto cp where cp.produto_id = p.id order by cp.data desc, cp.id desc limit 1) c on true
  where public.sessao_mfa() and (public.pode_lancar('vendas') or public.pode_ver('vendas')) and p.ativo
    and btrim(coalesce(termo, '')) <> ''
    and (upper(p.codigo) = upper(btrim(termo)) or not exists (
      select 1 from unnest(string_to_array(public.normalizar_nome(termo), ' ')) w where position(w in p.nome_normalizado) = 0))
  order by coalesce(upper(p.codigo) = upper(btrim(termo)), false) desc,
           p.nome_normalizado like public.normalizar_nome(split_part(btrim(termo), ' ', 1)) || '%' desc, p.nome
  limit 20
$$;

create function public.buscar_clientes_venda(termo text)
returns table (id bigint, nome text)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.nome from public.clientes c
  where public.sessao_mfa() and (public.pode_lancar('vendas') or public.pode_ver('vendas'))
    and btrim(coalesce(termo, '')) <> '' and position(public.normalizar_nome(termo) in c.nome_normalizado) > 0
  order by c.nome limit 10
$$;

create function public.registrar_venda(dados jsonb)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  it record;
  v_chave uuid := (dados ->> 'chave')::uuid;
  v_id bigint; v_cliente bigint := nullif(dados ->> 'cliente_id', '')::bigint;
  v_nome text := nullif(btrim(regexp_replace(coalesce(dados ->> 'cliente_nome', ''), '\s+', ' ', 'g')), '');
  v_sub numeric := 0; v_desc numeric := round(coalesce((dados ->> 'desconto')::numeric, 0), 2); v_total numeric;
  v_din numeric := round(coalesce((dados ->> 'dinheiro')::numeric, 0), 2);
  v_car numeric := round(coalesce((dados ->> 'cartao')::numeric, 0), 2);
  v_pix numeric := round(coalesce((dados ->> 'pix')::numeric, 0), 2);
  v_fia numeric := round(coalesce((dados ->> 'fiado')::numeric, 0), 2);
  v_lim numeric; v_deve numeric; v_baixa numeric; v_texto text;
begin
  if not public.sessao_mfa() or not public.pode_lancar('vendas') then
    raise exception 'Sem permissão para vender' using errcode = '42501';
  end if;
  if v_chave is null then raise exception 'Venda sem identificação. Atualize a página.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_chave::text, 0));
  select id into v_id from public.vendas where chave = v_chave and criado_por = auth.uid();
  if found then return v_id; end if;
  if jsonb_array_length(coalesce(dados -> 'itens', '[]'::jsonb)) not between 1 and 200 then
    raise exception 'A venda precisa ter de 1 a 200 itens.';
  end if;

  select sum(round((x ->> 'quantidade')::numeric * round((x ->> 'preco')::numeric, 2), 2)) into v_sub from jsonb_array_elements(dados -> 'itens') x;
  v_total := v_sub - v_desc;
  if v_desc < 0 or v_total <= 0 then raise exception 'O total da venda precisa ser maior que zero.'; end if;
  if v_din < 0 or v_car < 0 or v_pix < 0 or v_fia < 0 or v_din + v_car + v_pix + v_fia <> v_total then
    raise exception 'A soma dos pagamentos precisa ser igual ao total da venda.';
  end if;

  if v_cliente is null and v_nome is not null then
    insert into public.clientes (nome) values (v_nome) on conflict (nome_normalizado) do update set nome = public.clientes.nome returning id into v_cliente;
  end if;
  if v_cliente is not null then
    select nome, limite_fiado into v_nome, v_lim from public.clientes where id = v_cliente for update;
    if not found then raise exception 'Cliente não encontrado.'; end if;
  end if;
  if v_fia > 0 then
    if v_cliente is null then raise exception 'Venda fiada precisa do nome do cliente.'; end if;
    if v_lim is not null then
      v_deve := coalesce((select sum(valor) from public.fiados where cliente_id = v_cliente), 0)
              - coalesce((select sum(valor) from public.fiado_pagamentos where cliente_id = v_cliente), 0);
      if v_deve + v_fia > v_lim and not (coalesce((dados ->> 'liberar_limite')::boolean, false) and public.pode_editar('vendas')) then
        raise exception 'Esta venda passa do limite de fiado de %.', v_nome;
      end if;
    end if;
  end if;

  insert into public.vendas (chave, criado_por, cliente_id, cliente_nome, subtotal, desconto, total, dinheiro, cartao, pix, fiado, observacao)
  values (v_chave, auth.uid(), v_cliente, v_nome, v_sub, v_desc, v_total, v_din, v_car, v_pix, v_fia, nullif(btrim(left(dados ->> 'observacao', 300)), ''))
  returning id into v_id;

  -- Em ordem de produto: duas vendas ao mesmo tempo travam as linhas na mesma sequência.
  for it in
    select p.id as produto_id, coalesce(p.nome, btrim(left(x.i ->> 'descricao', 200))) as descricao, coalesce(p.unidade, 'UN') as unidade,
           nullif(x.i ->> 'produto_id', '') as pedido, round((x.i ->> 'quantidade')::numeric, 3) as qtd, round((x.i ->> 'preco')::numeric, 2) as preco,
           round((x.i ->> 'quantidade')::numeric * round((x.i ->> 'preco')::numeric, 2), 2) as total,
           (select cp.preco_compra from public.compras_produto cp where cp.produto_id = p.id order by cp.data desc, cp.id desc limit 1) as custo
    from jsonb_array_elements(dados -> 'itens') with ordinality as x(i, ordem)
    left join public.produtos p on p.id = nullif(x.i ->> 'produto_id', '')::bigint
    order by p.id nulls last, x.ordem
  loop
    if it.pedido is not null and it.produto_id is null then raise exception 'Um dos produtos não existe mais. Atualize a página.'; end if;
    v_baixa := case when it.produto_id is null then 0 else -public.mover_estoque(it.produto_id, -it.qtd) end;
    insert into public.venda_itens (venda_id, produto_id, descricao, unidade, quantidade, preco_unitario, total, custo_unitario, baixa_estoque)
    values (v_id, it.produto_id, it.descricao, it.unidade, it.qtd, it.preco, it.total, it.custo, v_baixa);
  end loop;

  if v_fia > 0 then
    select string_agg(trim(trailing '.' from trim(trailing '0' from to_char(quantidade, 'FM999999990.000'))) || ' ' || descricao, ', ' order by id)
      into v_texto from public.venda_itens where venda_id = v_id;
    insert into public.fiados (cliente_id, data, mes_referencia, valor, produtos, venda_id)
    values (v_cliente, public.hoje_sp(), date_trunc('month', public.hoje_sp())::date, v_fia, left(v_texto, 500), v_id);
  end if;
  return v_id;
end $$;

-- Cancela: devolve ao estoque o que saiu e apaga o fiado da venda. A venda continua na lista, marcada.
create function public.cancelar_venda(p_id bigint, p_motivo text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v public.vendas; it record;
begin
  if not public.sessao_mfa() or not public.pode_editar('vendas') then
    raise exception 'Sem permissão para cancelar vendas' using errcode = '42501';
  end if;
  select * into v from public.vendas where id = p_id for update;
  if not found then raise exception 'Venda não encontrada.'; end if;
  if v.cancelada_em is not null then raise exception 'Esta venda já foi cancelada.'; end if;
  for it in select produto_id, baixa_estoque from public.venda_itens where venda_id = p_id and baixa_estoque > 0 order by produto_id loop
    perform public.mover_estoque(it.produto_id, it.baixa_estoque);
  end loop;
  delete from public.fiados where venda_id = p_id;
  update public.vendas set cancelada_em = now(), cancelada_por = auth.uid(), motivo_cancelamento = nullif(btrim(left(p_motivo, 200)), '') where id = p_id;
end $$;

revoke execute on function public.buscar_produtos_venda(text), public.buscar_clientes_venda(text), public.registrar_venda(jsonb), public.cancelar_venda(bigint, text) from public, anon;
grant execute on function public.buscar_produtos_venda(text), public.buscar_clientes_venda(text), public.registrar_venda(jsonb), public.cancelar_venda(bigint, text) to authenticated;

-- ================================================================ cobrança e clientes repetidos
create view public.v_cobranca with (security_invoker = true) as
select c.id as cliente_id, c.nome, c.telefone, c.limite_fiado, c.ultima_cobranca,
       s.total, s.desde, m.ultimo_movimento
from public.clientes c
join (select cliente_id, sum(saldo)::numeric(12,2) as total, min(mes_referencia) filter (where saldo > 0) as desde
      from public.v_fiado_cliente_mes group by 1) s on s.cliente_id = c.id and s.total > 0
left join (select cliente_id, max(data) as ultimo_movimento
           from (select cliente_id, data from public.fiados union all select cliente_id, data from public.fiado_pagamentos) t group by 1) m on m.cliente_id = c.id;
revoke all on public.v_cobranca from anon, authenticated;
grant select on public.v_cobranca to authenticated, service_role;

create function public.clientes_parecidos()
returns table (id_a bigint, nome_a text, id_b bigint, nome_b text, semelhanca real)
language sql stable security invoker set search_path = ''
as $$
  select a.id, a.nome, b.id, b.nome, extensions.similarity(a.nome_normalizado, b.nome_normalizado)
  from public.clientes a join public.clientes b on a.id < b.id
  where extensions.similarity(a.nome_normalizado, b.nome_normalizado) >= 0.55
  order by 5 desc, 2 limit 60
$$;

-- Junta dois cadastros: tudo passa para o destino e a origem deixa de existir.
create function public.juntar_clientes(p_origem bigint, p_destino bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare o public.clientes; d public.clientes;
begin
  if not public.sessao_mfa() or not public.pode_editar('fiado') then
    raise exception 'Sem permissão para juntar clientes' using errcode = '42501';
  end if;
  if p_origem = p_destino then raise exception 'Escolha dois clientes diferentes.'; end if;
  perform 1 from public.clientes where id in (p_origem, p_destino) order by id for update;
  select * into o from public.clientes where id = p_origem;
  select * into d from public.clientes where id = p_destino;
  if o.id is null or d.id is null then raise exception 'Cliente não encontrado.'; end if;
  update public.fiados set cliente_id = p_destino where cliente_id = p_origem;
  update public.fiado_pagamentos set cliente_id = p_destino where cliente_id = p_origem;
  update public.vendas set cliente_id = p_destino where cliente_id = p_origem;
  update public.clientes set telefone = coalesce(d.telefone, o.telefone), limite_fiado = coalesce(d.limite_fiado, o.limite_fiado),
    ultima_cobranca = greatest(d.ultima_cobranca, o.ultima_cobranca) where id = p_destino;
  delete from public.clientes where id = p_origem;
end $$;
revoke execute on function public.clientes_parecidos(), public.juntar_clientes(bigint, bigint) from public, anon;
grant execute on function public.clientes_parecidos(), public.juntar_clientes(bigint, bigint) to authenticated;

-- ================================================================ histórico de alterações
create table public.historico (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  user_id uuid,
  tabela text not null,
  registro text not null,
  acao text not null check (acao in ('criou', 'alterou', 'excluiu')),
  antes jsonb,   -- em "alterou", só os campos que mudaram
  depois jsonb,
  desfeito_em timestamptz
);
create index historico_quando on public.historico (quando desc);
alter table public.historico enable row level security;
create policy "admin_le" on public.historico for select to authenticated using (public.eh_admin());
create policy "exige_mfa" on public.historico as restrictive for all to authenticated using (public.sessao_mfa()) with check (public.sessao_mfa());
revoke all on public.historico from anon, authenticated;
grant select on public.historico to authenticated;

create function public.gravar_historico()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_antes jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_depois jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_linha jsonb := coalesce(v_depois, v_antes);
begin
  if auth.uid() is null then return null; end if; -- importação e manutenção direto no banco
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, v_antes -> k), jsonb_object_agg(k, v_depois -> k) into v_antes, v_depois
      from jsonb_object_keys(v_linha) k where v_antes -> k is distinct from v_depois -> k;
    if v_antes is null then return null; end if;
    if tg_table_name = 'produtos' and current_setting('app.estoque_automatico', true) = '1' and v_antes - 'estoque_atual' = '{}'::jsonb then return null; end if;
  end if;
  insert into public.historico (user_id, tabela, registro, acao, antes, depois)
  values (auth.uid(), tg_table_name, coalesce(v_linha ->> 'id', v_linha ->> 'chave', v_linha ->> 'user_id'),
          case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'alterou' else 'excluiu' end, v_antes, v_depois);
  return null;
end $$;
revoke execute on function public.gravar_historico() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['clientes', 'fiados', 'fiado_pagamentos', 'caixa_dias', 'boletos', 'gastos_fixos', 'gastos_fixos_mes',
                           'produtos', 'compras_produto', 'configuracoes', 'vendas', 'perfis'] loop
    execute format('create trigger gravar_historico after insert or update or delete on public.%I for each row execute function public.gravar_historico()', t);
  end loop;
end $$;

-- Desfaz uma alteração, se ninguém mexeu nos mesmos campos depois.
create function public.desfazer(p_id bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare h public.historico; v_atual jsonb; v_cols text; v_sets text; v_mudou boolean;
begin
  if not public.sessao_mfa() or not public.eh_admin() then raise exception 'Só administradores podem desfazer' using errcode = '42501'; end if;
  select * into h from public.historico where id = p_id for update;
  if not found then raise exception 'Registro do histórico não encontrado.'; end if;
  if h.desfeito_em is not null then raise exception 'Esta alteração já foi desfeita.'; end if;
  if h.tabela in ('vendas', 'configuracoes', 'perfis') then raise exception 'Esta alteração só pode ser mudada na própria tela.'; end if;
  execute format('select to_jsonb(t) from public.%I t where t.id = $1 for update', h.tabela) into v_atual using h.registro::bigint;
  if coalesce(v_atual ->> 'venda_id', h.antes ->> 'venda_id', h.depois ->> 'venda_id') is not null then
    raise exception 'Este fiado veio de uma venda. Cancele a venda para desfazer.';
  end if;

  if h.acao = 'excluiu' then
    if v_atual is not null then raise exception 'Este registro já existe de novo.'; end if;
    select string_agg(quote_ident(attname), ', ' order by attnum) into v_cols from pg_catalog.pg_attribute
      where attrelid = format('public.%I', h.tabela)::regclass and attnum > 0 and not attisdropped and attgenerated = '';
    execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_record(null::public.%I, $1)', h.tabela, v_cols, v_cols, h.tabela) using h.antes;
  elsif v_atual is null then
    raise exception 'Este registro não existe mais.';
  elsif h.acao = 'criou' then
    if v_atual - 'estoque_atual' <> h.depois - 'estoque_atual' then raise exception 'Este registro mudou depois. Exclua pela própria tela.'; end if;
    execute format('delete from public.%I where id = $1', h.tabela) using h.registro::bigint;
  else
    select bool_or(v_atual -> k is distinct from h.depois -> k) into v_mudou from jsonb_object_keys(h.depois) k;
    if v_mudou then raise exception 'Este registro mudou de novo depois. Desfaça primeiro a alteração mais recente.'; end if;
    select string_agg(format('%1$I = r.%1$I', a.attname), ', ') into v_sets from pg_catalog.pg_attribute a
      where a.attrelid = format('public.%I', h.tabela)::regclass and a.attnum > 0 and not a.attisdropped
        and a.attgenerated = '' and a.attidentity = '' and h.antes ? a.attname;
    execute format('update public.%1$I t set %2$s from jsonb_populate_record(null::public.%1$I, $1) r where t.id = $2', h.tabela, v_sets) using h.antes, h.registro::bigint;
  end if;
  update public.historico set desfeito_em = now() where id = p_id;
exception
  when foreign_key_violation then raise exception 'Não dá para desfazer: há outros lançamentos ligados a este registro.';
  when unique_violation then raise exception 'Não dá para desfazer: já existe um registro igual.';
end $$;
revoke execute on function public.desfazer(bigint) from public, anon;
grant execute on function public.desfazer(bigint) to authenticated;
