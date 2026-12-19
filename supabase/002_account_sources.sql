-- Fase 1.1: tercer origen de cuenta. Ejecutar una vez después de 001_private.sql.
begin;
alter table public.pf_accounts drop constraint if exists pf_accounts_source_check;
alter table public.pf_accounts add constraint pf_accounts_source_check check(source in ('mt5','file','api'));
commit;
