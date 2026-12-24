-- Conferência geral (24/12/2026): a contagem do material de proteção no carregamento/descarregamento/volta seguia a regra
-- antiga (permissão da Triagem). Agora é a mesma da conferência (operacao_pode_expedir).
CREATE OR REPLACE FUNCTION public.capas_contagem_salvar_antes_auto(p_pedido uuid, p_etapa text, p_contagens jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p separacoes_pedidos;b jsonb;x jsonb;r jsonb;antes capas_contagens;q integer;d integer;mid uuid;meus jsonb;
begin
 select * into strict p from separacoes_pedidos where id=p_pedido for update;
 if auth.uid() is null or not eh_membro_empresa(p.empresa_id) or not seguranca_2fa_ok()
  or not (case when p_etapa='triagem' then funcionario_tabela_permitida(p.empresa_id,'separacoes_itens','editar') else public.operacao_pode_expedir(p.empresa_id) end) then raise exception 'Sem permissão para conferir capas';end if;
 if p_etapa not in ('triagem','carregamento','descarregamento','retorno') then raise exception 'Etapa inválida';end if;
 if p.encerrado_operacional_em is not null then raise exception 'Operação encerrada';end if;
 if p_etapa<>'triagem' then perform operacao_validar_etapa(p,p_etapa);end if;
 if jsonb_typeof(p_contagens) is distinct from 'array' or jsonb_array_length(p_contagens)>2000 then raise exception 'Contagens inválidas';end if;
 b:=capas_pedido_base(p_pedido,p_etapa);
 for x in select * from jsonb_array_elements(p_contagens) loop
  r:=null;select value into r from jsonb_array_elements(b) where value->>'chave'=x->>'chave';
  if r is null or not (r->>'usa_capa')::boolean then raise exception 'Item sem capa configurada ou fora deste pedido';end if;
  if p_etapa='triagem' then
   meus:=separacao_meus_setores(p.empresa_id);
   if meus is not null and not (meus ? separacao_setor_item((r->>'item_id')::uuid)) then raise exception 'Este item pertence a outro setor de estoque';end if;
  end if;
  if (r->>'concluida')::boolean then raise exception 'Etapa já concluída; reabra a etapa para corrigir a contagem';end if;
  if coalesce(x->>'quantidade','')!~'^\d{1,7}$' or coalesce(x->>'danificadas','0')!~'^\d{1,7}$' then raise exception 'Informe quantidades inteiras de capas';end if;
  q:=(x->>'quantidade')::integer;d:=coalesce((x->>'danificadas')::integer,0);
  if q>1000000 or d>q then raise exception 'A quantidade danificada não pode ultrapassar o total contado';end if;
  mid:=(r->>'modelo_id')::uuid;
  select * into antes from capas_contagens where pedido_id=(r->>'pedido_id')::uuid and item_id=(r->>'item_id')::uuid and etapa=p_etapa for update;
  if coalesce((x->>'versao')::bigint,0)<>coalesce(antes.versao,0) then raise exception 'A contagem de capas foi alterada por outra pessoa. Atualize antes de conferir novamente';end if;
  insert into capas_contagens(empresa_id,pedido_id,pedido_conferencia_id,item_id,modelo_id,etapa,capacidade,esperado,quantidade,danificadas,observacao,usuario_id)
  values(p.empresa_id,(r->>'pedido_id')::uuid,p.id,(r->>'item_id')::uuid,mid,p_etapa,(r->>'capacidade')::integer,(r->>'esperado')::integer,q,d,left(coalesce(x->>'observacao',''),500),auth.uid())
  on conflict(pedido_id,item_id,etapa) do update set quantidade=excluded.quantidade,danificadas=excluded.danificadas,observacao=excluded.observacao,usuario_id=excluded.usuario_id,contado_em=now(),versao=capas_contagens.versao+1;
  if antes.id is null or (antes.quantidade,antes.danificadas,antes.observacao) is distinct from (q,d,left(coalesce(x->>'observacao',''),500)) then
   insert into capas_historico(empresa_id,modelo_id,pedido_id,etapa,acao,detalhes,usuario_id)
   values(p.empresa_id,mid,(r->>'pedido_id')::uuid,p_etapa,'contagem',jsonb_build_object('antes',case when antes.id is not null then to_jsonb(antes) end,'quantidade',q,'danificadas',d,'esperado',r->'esperado','observacao',left(coalesce(x->>'observacao',''),500)),auth.uid());
  end if;
 end loop;
 return capas_pedido_base(p_pedido,p_etapa);
end $function$
;
