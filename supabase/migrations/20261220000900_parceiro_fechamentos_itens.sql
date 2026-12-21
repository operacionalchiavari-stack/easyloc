-- Detalhes do fechamento pelo custo registrado, sem cliente ou preço de venda.
do $$
declare
  definicao text := pg_get_functiondef('public.parceiro_painel(text)'::regprocedure);
  trecho text := $q$'origem', g.origem, 'valor', g.valor$q$;
  novo text := $q$'itens_fechamento', case when g.origem = 'sublocacao' then (
    select coalesce(jsonb_agg(jsonb_build_object(
      'nome', coalesce(nullif(t->>'nome_fornecedor',''), nullif(i.nome_fornecedor,''), i.produto, 'Item sublocado'),
      'foto', coalesce(i.foto_url, t->>'foto'), 'evento', p.data_evento,
      'quantidade', coalesce((t->>'quantidade')::numeric, 0),
      'custo', coalesce((t->>'custo')::numeric, 0),
      'total', round(coalesce((t->>'custo')::numeric, 0) * coalesce((t->>'quantidade')::numeric, 0), 2))
      order by coalesce(nullif(i.nome_fornecedor,''), i.produto)), '[]'::jsonb)
    from separacoes_pedidos p
    cross join lateral jsonb_array_elements(case when jsonb_typeof(p.observacoes->'projeto_comercial'->'dados'->'terceirizados') = 'array'
      then p.observacoes->'projeto_comercial'->'dados'->'terceirizados' else '[]'::jsonb end) t
    left join terceirizacao_itens i on i.id = nullif(t->>'terceirizado_id','')::uuid and i.fornecedor_id = f.id and i.empresa_id = s.empresa_id
    where p.id = g.origem_id and p.empresa_id = s.empresa_id
      and nullif(t->>'fornecedor_id','')::uuid = f.id
      and coalesce((t->>'quantidade')::numeric, 0) > 0
  ) else '[]'::jsonb end, 'origem', g.origem, 'valor', g.valor$q$;
begin
  if position('''itens_fechamento''' in definicao) = 0 then
    if position(trecho in definicao) = 0 then raise exception 'Trecho financeiro não encontrado'; end if;
    execute replace(definicao, trecho, novo);
  end if;
end $$;
