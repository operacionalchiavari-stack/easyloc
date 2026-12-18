-- Mais tabelas com aviso em tempo real (Entregas e Coletas, Fechamentos de fretes, Painel do CFO).
do $$
declare t text;
begin
  foreach t in array array['operacao_registros','logistica_frete_conferencias','fin_custos_evento'] loop
    if to_regclass('public.'||t) is not null
       and not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
