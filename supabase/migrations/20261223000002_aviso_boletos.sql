-- Aviso diário de boletos por e-mail. O agendamento chama a Edge Function `aviso-boletos`.
-- Enquanto os dois segredos não estiverem no Vault (docs/setup.md), o agendamento não faz nada.
create extension if not exists pg_cron;
create extension if not exists pg_net;

alter table public.perfis add column aviso_boletos boolean not null default false;

create function public.alterar_meu_aviso(ligar boolean)
returns void language sql security definer set search_path = ''
as $$ update public.perfis set aviso_boletos = coalesce(ligar, false) where user_id = auth.uid() and public.sessao_mfa() $$;
revoke execute on function public.alterar_meu_aviso(boolean) from public, anon;
grant execute on function public.alterar_meu_aviso(boolean) to authenticated;

create function public.chamar_aviso_boletos()
returns void language plpgsql security definer set search_path = ''
as $$
declare v_url text; v_segredo text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'aviso_boletos_url';
  select decrypted_secret into v_segredo from vault.decrypted_secrets where name = 'aviso_boletos_segredo';
  if v_url is null or v_segredo is null then return; end if;
  perform net.http_post(url := v_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-aviso-segredo', v_segredo), timeout_milliseconds := 20000);
end $$;
revoke execute on function public.chamar_aviso_boletos() from public, anon, authenticated;

-- 10:00 UTC = 7:00 em São Paulo.
select cron.schedule('aviso-boletos', '0 10 * * *', 'select public.chamar_aviso_boletos()');
-- O histórico de alterações guarda um ano.
select cron.schedule('limpar-historico', '0 6 * * 0', $$delete from public.historico where quando < now() - interval '1 year'$$);
