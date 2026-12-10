-- Brindes (10/12/2026): respostas do link de endereço entram na tela sem atualizar (Realtime).
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='brindes_respostas') then
    alter publication supabase_realtime add table public.brindes_respostas;
  end if;
end $$;
