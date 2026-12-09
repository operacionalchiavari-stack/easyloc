-- 25/11/2026: o computador acompanha na hora o que o celular bipa (Triagem e Conferência).
-- separacoes_pedidos já estava na publicação do Realtime; entram as linhas e as etiquetas.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='separacoes_itens') then
    alter publication supabase_realtime add table public.separacoes_itens;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='separacoes_etiquetas') then
    alter publication supabase_realtime add table public.separacoes_etiquetas;
  end if;
end $$;
