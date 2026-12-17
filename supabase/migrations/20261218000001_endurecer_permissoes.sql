-- Defesa em profundidade: o RLS já bloqueia o papel anon, mas ele ainda tinha os privilégios
-- padrão do Supabase (inclusive TRUNCATE, que o RLS não cobre). O app só usa usuários logados.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;

-- Logados: só o que o app usa (ler e escrever linhas). TRUNCATE, TRIGGER e REFERENCES saem.
revoke truncate, trigger, references on all tables in schema public from authenticated;
alter default privileges in schema public revoke truncate, trigger, references on tables from authenticated;
