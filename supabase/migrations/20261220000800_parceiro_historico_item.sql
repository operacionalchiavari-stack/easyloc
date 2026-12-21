-- Identifica o item de cada movimento para consultar o histórico por peça.
do $$
declare
  definicao text := pg_get_functiondef('public.parceiro_painel(text)'::regprocedure);
  trecho text := '''id'', m.id, ''item'',';
begin
  if position('''item_id'', m.item_id' in definicao) = 0 then
    if position(trecho in definicao) = 0 then
      raise exception 'Trecho do histórico não encontrado em parceiro_painel';
    end if;
    execute replace(definicao, trecho, '''id'', m.id, ''item_id'', m.item_id, ''item'',');
  end if;
end $$;
