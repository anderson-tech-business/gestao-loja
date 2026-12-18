-- Linha digitável do boleto importado (só dígitos). Impede lançar o mesmo boleto duas vezes.
alter table public.boletos add column linha_digitavel text check (linha_digitavel ~ '^\d{44,48}$');
create unique index boletos_linha_digitavel_unica on public.boletos (linha_digitavel) where linha_digitavel is not null;
