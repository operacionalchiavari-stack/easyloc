begin;
drop function public.parceiro_historico_completo(text,uuid,integer);
create function public.parceiro_historico_completo(p_token text,p_item uuid,p_offset integer default 0,p_grupo text default 'todos') returns jsonb
language plpgsql security definer set search_path=public as $$
declare s app_sessoes:=parceiro_sessao_(p_token); result jsonb;
begin
  if not exists(select 1 from terceirizacao_itens where id=p_item and fornecedor_id=s.fornecedor_id and empresa_id=s.empresa_id) then raise exception 'Item não encontrado.'; end if;
  with registros as (
    select 'mov-'||m.id as id,m.criado_em,jsonb_build_object('tipo',m.tipo,'quantidade',m.quantidade,'motivo',m.motivo,'por_nome',m.por_nome,'criado_em',m.criado_em) as dados
    from parceiro_estoque_mov m where m.item_id=p_item and m.fornecedor_id=s.fornecedor_id and m.empresa_id=s.empresa_id
    union all
    select 'avaria-'||a.id,a.criado_em,jsonb_build_object('tipo','avaria','quantidade',a.quantidade,'motivo',a.descricao,'fotos',a.fotos,'situacao',a.situacao,'resposta',a.resposta,'criado_em',a.criado_em)
    from parceiro_avarias a where a.item_id=p_item and a.fornecedor_id=s.fornecedor_id and a.empresa_id=s.empresa_id
    union all
    select 'portal-'||r.id,r.criado_em,jsonb_build_object('tipo',r.tipo,'quantidade',r.dados->'quantidade','motivo',r.dados->>'descricao','fotos',r.dados->'fotos','situacao',r.situacao,'resposta',r.resposta,'por_nome',r.autor,'criado_em',r.criado_em)
    from parceiro_portal_registros r where r.item_id=p_item and r.fornecedor_id=s.fornecedor_id and r.empresa_id=s.empresa_id and r.tipo in ('catalogo','substituicao','ocorrencia')
  ), filtrados as (
    select * from registros where p_grupo='todos'
      or (p_grupo='entradas' and dados->>'tipo'='entrada')
      or (p_grupo='saidas' and dados->>'tipo'='baixa')
      or (p_grupo='manutencao' and dados->>'tipo' in ('manutencao','volta'))
      or (p_grupo='avarias' and dados->>'tipo'='avaria')
      or (p_grupo='cadastro' and dados->>'tipo' in ('catalogo','substituicao'))
  ) select jsonb_build_object('total',(select count(*) from filtrados),'registros',coalesce((select jsonb_agg(p.dados order by p.criado_em desc,p.id) from (select * from filtrados order by criado_em desc,id limit 50 offset greatest(p_offset,0)) p),'[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.parceiro_historico_completo(text,uuid,integer,text) from public;
grant execute on function public.parceiro_historico_completo(text,uuid,integer,text) to anon,authenticated;
commit;
