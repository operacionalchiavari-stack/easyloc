-- O parceiro recebe seu próprio preço (custo), sem o valor cobrado ao cliente.
do $$
declare
  definicao text := pg_get_functiondef('public.parceiro_painel(text)'::regprocedure);
  trecho text := '''profundidade'', i.profundidade,';
begin
  if position('''custo'', i.custo' in definicao) = 0 then
    if position(trecho in definicao) = 0 then
      raise exception 'Trecho de medidas não encontrado em parceiro_painel';
    end if;
    execute replace(definicao, trecho, trecho || ' ''custo'', i.custo,');
  end if;
end $$;
