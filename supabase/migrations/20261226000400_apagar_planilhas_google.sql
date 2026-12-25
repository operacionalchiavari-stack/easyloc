-- 26/12/2026 (pedido do usuário): as cópias das planilhas do Google, já vazias e sem uso desde nov/2026, saem de vez.
begin;
drop schema if exists arquivo_google cascade;
drop function if exists public.gs_eh_da_equipe();
drop function if exists public.gs_aba_protegida(text, text);
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('gs_eh_da_equipe','gs_aba_protegida') loop
    execute 'drop function ' || f; end loop; end $$;
commit;
