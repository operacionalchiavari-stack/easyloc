-- Contagem da desmontagem no App do Montador: espera o que foi ENTREGUE (confirmação da entrega), não o que foi carregado.
begin;
CREATE OR REPLACE FUNCTION public.mont_contagem_itens(p_token text, p_etapa uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s app_sessoes := app_sessao(p_token, 'montador'); e operacao_etapas; p separacoes_pedidos; r operacao_registros;
begin
  select * into e from operacao_etapas where id = p_etapa;
  if e.id is null or not mont_pode_ver(s, p_etapa) then raise exception 'Entre no app como responsável por esta etapa.'; end if;
  select * into p from separacoes_pedidos where id = e.pedido_id;
  select * into r from operacao_registros where etapa_id = p_etapa and tipo = 'contagem_itens';
  return jsonb_build_object('enviado', r.id is not null, 'quantidades', coalesce(r.dados->'itens', '{}'), 'danificados', coalesce(r.dados->'danificados', '{}'), 'autor', r.autor,
    'itens', coalesce((select jsonb_agg(jsonb_build_object('chave', c.chave, 'item_id', c.item_id, 'nome', c.nome, 'kit_nome', c.kit_nome, 'por_kit', c.por_kit, 'pedido_numero', case when cardinality(pedido_grupo(p.id)) > 1 then c.pedido_numero end,
        'esperado', coalesce((select greatest(0,(x->>'entregue')::numeric-coalesce((x->>'voltou_antes')::numeric,0)) from separacoes_pedidos g cross join lateral (select l.itens from logistica_confirmacoes l where l.pedido_id=g.id and l.etapa='entrega' order by l.versao desc limit 1) le cross join lateral jsonb_array_elements(coalesce(le.itens,'[]')) x where g.id=any(pedido_grupo(p.id)) and x->>'chave'=c.chave and x ? 'entregue' limit 1), (select (x->>'conferido')::numeric from jsonb_array_elements(coalesce(pedido_grupo_carregamento(p.id), '[]')) x where x->>'chave' = c.chave limit 1), c.esperado),
        'foto', (select foto_url from itens where id = c.item_id)) order by c.kit_nome nulls first, c.nome)
      from operacao_conferencia_pecas(p.id, true) c), '[]'));
end $function$
;
commit;
