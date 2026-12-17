-- configuracoes: as chaves "neg_*" (balanço dos Indicadores) são só da administradora.
-- Antes, a tabela seguia as regras da aba Produtos: quem via Produtos lia o balanço e quem editava Produtos o alterava.
-- Agora: neg_* -> leitura por admin ou quem vê Análises; escrita só admin.
--        demais chaves (aliquota_imposto) -> como antes (Produtos), lidas também por Análises (views usam a alíquota).
-- E todo valor precisa ser numérico: as views fazem valor::numeric e um texto qualquer quebraria as telas.

drop policy if exists "ler" on public.configuracoes;
drop policy if exists "inserir" on public.configuracoes;
drop policy if exists "alterar" on public.configuracoes;
drop policy if exists "excluir" on public.configuracoes;

create policy "ler" on public.configuracoes for select to authenticated using (
  case when chave like 'neg\_%' then public.eh_admin() or public.pode_ver('analises')
       else public.pode_ver('produtos') or public.pode_ver('analises') end
);
create policy "inserir" on public.configuracoes for insert to authenticated with check (
  case when chave like 'neg\_%' then public.eh_admin() else public.pode_editar('produtos') end
);
create policy "alterar" on public.configuracoes for update to authenticated
  using (case when chave like 'neg\_%' then public.eh_admin() else public.pode_editar('produtos') end)
  with check (case when chave like 'neg\_%' then public.eh_admin() else public.pode_editar('produtos') end);
create policy "excluir" on public.configuracoes for delete to authenticated using (
  case when chave like 'neg\_%' then public.eh_admin() else public.pode_editar('produtos') end
);

alter table public.configuracoes add constraint configuracoes_valor_numerico
  check (valor ~ '^-?[0-9]+(\.[0-9]+)?([eE][-+]?[0-9]+)?$');
