-- Assistente de gestão: conversas e mensagens de cada usuário (cada um vê só as suas).
create table public.conversas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  titulo text not null default 'Nova conversa' check (char_length(titulo) <= 120),
  resumo text, -- resumo das mensagens antigas (economiza a cota da IA)
  resumo_ate bigint, -- última mensagem incluída no resumo
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index conversas_usuario on public.conversas (user_id, atualizado_em desc);

create table public.mensagens (
  id bigint generated always as identity primary key,
  conversa_id uuid not null references public.conversas(id) on delete cascade,
  papel text not null check (papel in ('user', 'assistant')),
  conteudo text not null check (char_length(conteudo) <= 20000),
  provedor text,
  modelo text,
  criado_em timestamptz not null default now()
);
create index mensagens_conversa on public.mensagens (conversa_id, id);

alter table public.conversas enable row level security;
alter table public.mensagens enable row level security;

create policy "dono" on public.conversas for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "dono" on public.mensagens for all to authenticated
  using (exists (select 1 from public.conversas c where c.id = conversa_id and c.user_id = auth.uid()))
  with check (exists (select 1 from public.conversas c where c.id = conversa_id and c.user_id = auth.uid()));
create policy "exige_mfa" on public.conversas as restrictive for all to authenticated using (public.sessao_mfa()) with check (public.sessao_mfa());
create policy "exige_mfa" on public.mensagens as restrictive for all to authenticated using (public.sessao_mfa()) with check (public.sessao_mfa());

revoke all on public.conversas, public.mensagens from anon;
revoke truncate, trigger, references on public.conversas, public.mensagens from authenticated;
