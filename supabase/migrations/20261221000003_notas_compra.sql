-- Notas de compra importadas (foto/PDF/XML), apelidos "descrição na nota → produto" e o arquivo da nota.

create table public.notas_compra (
  id bigint generated always as identity primary key,
  chave_acesso text unique check (chave_acesso ~ '^\d{44}$'),
  fornecedor text,
  cnpj text check (cnpj ~ '^\d{14}$'),
  numero text,
  data_emissao date not null,
  valor_total numeric(12,2) check (valor_total >= 0),
  arquivo_path text,
  leitura text not null default 'manual', -- como foi lida: xml, qrcode+ia, ia, manual
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
create unique index notas_compra_cnpj_numero on public.notas_compra (cnpj, numero) where cnpj is not null and numero is not null;

alter table public.compras_produto add column nota_id bigint references public.notas_compra(id) on delete set null;
create index compras_produto_nota on public.compras_produto (nota_id);

create table public.produto_apelidos (
  id bigint generated always as identity primary key,
  cnpj text not null default '', -- fornecedor da nota ('' quando não se sabe)
  descricao text not null check (btrim(descricao) <> ''),
  descricao_normalizada text generated always as (public.normalizar_nome(descricao)) stored,
  produto_id bigint not null references public.produtos(id) on delete cascade,
  usos integer not null default 1,
  atualizado_em timestamptz not null default now(),
  unique (cnpj, descricao_normalizada)
);
create index produto_apelidos_desc on public.produto_apelidos (descricao_normalizada);

-- RLS: mesmas regras da aba Produtos, e só com sessão confirmada pelo autenticador.
do $$
declare t text;
begin
  foreach t in array array['notas_compra', 'produto_apelidos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "ler" on public.%I for select to authenticated using (public.pode_ver(''produtos'') or public.pode_ver(''analises''))', t);
    execute format('create policy "inserir" on public.%I for insert to authenticated with check (public.pode_editar(''produtos''))', t);
    execute format('create policy "alterar" on public.%I for update to authenticated using (public.pode_editar(''produtos'')) with check (public.pode_editar(''produtos''))', t);
    execute format('create policy "excluir" on public.%I for delete to authenticated using (public.pode_editar(''produtos''))', t);
    execute format('create policy "exige_mfa" on public.%I as restrictive for all to authenticated using (public.sessao_mfa()) with check (public.sessao_mfa())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, trigger, references on public.%I from authenticated', t);
  end loop;
end $$;

-- Arquivos das notas: bucket privado; só quem vê/edita Produtos, com MFA.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notas', 'notas', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/xml', 'application/xml'])
on conflict (id) do nothing;

create policy "notas_ler" on storage.objects for select to authenticated
  using (bucket_id = 'notas' and public.sessao_mfa() and (public.pode_ver('produtos') or public.pode_ver('analises')));
create policy "notas_enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'notas' and public.sessao_mfa() and public.pode_editar('produtos'));
create policy "notas_apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'notas' and public.sessao_mfa() and public.pode_editar('produtos'));

-- Sugestão de produto para cada descrição da nota: apelido já usado (do mesmo fornecedor primeiro)
-- ou, na falta, o nome mais parecido.
create or replace function public.sugerir_produtos(cnpj_nota text, descricoes text[])
returns table (descricao text, produto_id bigint, nome text, categoria_id bigint, preco_venda numeric, fonte text)
language sql stable security invoker set search_path = ''
as $$
  select d.descricao, p.id, p.nome, p.categoria_id,
    (select cp.preco_venda from public.compras_produto cp where cp.produto_id = p.id order by cp.data desc, cp.id desc limit 1),
    s.fonte
  from unnest(descricoes) as d(descricao)
  cross join lateral (
    select x.pid, x.fonte from (
      select a.produto_id as pid, 'apelido'::text as fonte,
        case when a.cnpj = coalesce(cnpj_nota, '') then 0 else 1 end as ordem, 1::real as sim
      from public.produto_apelidos a
      where a.descricao_normalizada = public.normalizar_nome(d.descricao)
      union all
      select p2.id, 'parecido', 2, extensions.similarity(p2.nome_normalizado, public.normalizar_nome(d.descricao))
      from public.produtos p2
      where p2.nome_normalizado operator(extensions.%) public.normalizar_nome(d.descricao)
    ) x
    where x.fonte = 'apelido' or x.sim >= 0.45
    order by x.ordem, x.sim desc
    limit 1
  ) s
  join public.produtos p on p.id = s.pid
$$;

-- Grava a nota conferida numa transação só: nota, produtos novos, compras (custo), estoque,
-- apelidos e, se pedido, o boleto a pagar. security invoker: o RLS de quem chama vale para tudo.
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
    values (v_prod, v_data, round((it ->> 'valor_unitario')::numeric, 2), round((it ->> 'preco_venda')::numeric, 2), v_qtd, v_nota);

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

revoke execute on function public.importar_nota(jsonb) from public, anon;
grant execute on function public.importar_nota(jsonb) to authenticated;
revoke execute on function public.sugerir_produtos(text, text[]) from public, anon;
grant execute on function public.sugerir_produtos(text, text[]) to authenticated;
