-- Conferência geral (24/12/2026): carregamento, descarregamento, escolha do caminhão, Entregas e Coletas e reabrir
-- conferência exigiam a permissão da Triagem ("executar separação"). Quem tem Expedição › Carregamento (líder e auxiliar de
-- carregamento) ou edita o planejamento da logística recebia "Sem permissão para conferir". Vale qualquer uma delas.
create or replace function public.operacao_pode_expedir(p_empresa uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select auth.uid() is not null and public.eh_membro_empresa(p_empresa) and (
    public.funcionario_tabela_permitida(p_empresa,'separacoes_pedidos','editar')
    or public.funcionario_pode(p_empresa,auth.uid(),'logistica.expedicao.carregamento')
    or public.funcionario_pode(p_empresa,auth.uid(),'logistica.expedicao.distribuir')
    or public.funcionario_pode(p_empresa,auth.uid(),'logistica.planejamento.editar'))
$$;
revoke all on function public.operacao_pode_expedir(uuid) from public, anon;
grant execute on function public.operacao_pode_expedir(uuid) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.expedicao_pode_reabrir(p separacoes_pedidos)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select auth.uid() is not null and seguranca_2fa_ok() and eh_membro_empresa(p.empresa_id)
 and public.operacao_pode_expedir(p.empresa_id)
 and p.status in ('separado','separado_com_divergencia')
 and p.status_comercial in ('aprovado','enviado','finalizado')
 and p.encerrado_operacional_em is null
 and coalesce(p.status_operacional,'') in ('','carregado')
 and p.operacao->'carregamento'->>'concluido_em' is not null
 and p.operacao->'entrega'->>'iniciado_em' is null and p.operacao->'entrega'->>'concluido_em' is null
 and p.operacao->'coleta'->>'concluido_em' is null
 and p.operacao->'retorno'->>'iniciado_em' is null and p.operacao->'retorno'->>'concluido_em' is null
 and p.operacao->'descarregamento'->>'iniciado_em' is null and p.operacao->'descarregamento'->>'concluido_em' is null
 and not exists(select 1 from logistica_confirmacoes where pedido_id=p.id and etapa in ('entrega','coleta'))
 and not exists(select 1 from operacao_etapas e join operacao_apontamentos a on a.etapa_id=e.id and a.empresa_id=e.empresa_id
  where e.pedido_id=p.id and e.tipo='montagem' and a.inicio is not null)
 and not exists(select 1 from operacao_etapas e join free_vagas v on v.etapa_id=e.id and v.empresa_id=e.empresa_id
  join free_inscricoes i on i.vaga_id=v.id and i.empresa_id=v.empresa_id
  where e.pedido_id=p.id and e.tipo='montagem' and v.status<>'CANCELADA' and i.status='CONFIRMADO' and i.checkin_em is not null)
$function$
;

CREATE OR REPLACE FUNCTION public.expedicao_reabrir_conferencia(p_pedido uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p separacoes_pedidos;op jsonb;anterior text;
begin
 select * into p from separacoes_pedidos where id=p_pedido for update;
 if not found or not seguranca_2fa_ok() or not eh_membro_empresa(p.empresa_id) or auth.uid() is null
  or not public.operacao_pode_expedir(p.empresa_id) then raise exception 'Sem permissão para reabrir a conferência';end if;
 if not expedicao_pode_reabrir(p) then raise exception 'Não é possível reabrir: a entrega já iniciou, a operação avançou ou o carregamento não está concluído.';end if;
 op:=jsonb_set(p.operacao,'{transferencias}',coalesce(p.operacao->'transferencias','[]')||jsonb_build_array(
  jsonb_build_object('acao','reabrir_conferencia','em',now(),'usuario_id',auth.uid(),'conferencia_anterior',p.operacao->'carregamento')));
 op:=jsonb_set(op,'{carregamento}',((p.operacao->'carregamento')-array['concluido_em','por','por_id'])||jsonb_build_object('iniciado_em',coalesce(p.operacao->'carregamento'->>'iniciado_em',now()::text)));
 anterior:=current_setting('app.fluxo_transferencia',true);
 perform set_config('app.fluxo_transferencia','sim',true);
 update separacoes_pedidos set status_operacional=null,operacao=op,revisao=revisao+1,atualizado_em=now() where id=p.id;
 perform set_config('app.fluxo_transferencia',coalesce(anterior,''),true);
end $function$
;

CREATE OR REPLACE FUNCTION public.logistica_confirmacao_enviar(p_id uuid, p_pedido uuid, p_etapa text, p_token text, p_itens jsonb, p_responsavel text, p_observacao text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p separacoes_pedidos;e logistica_envios;h text;r jsonb;begin
 select * into strict p from separacoes_pedidos where id=p_pedido for update;
 if auth.uid() is null or not eh_membro_empresa(p.empresa_id) or not public.operacao_pode_expedir(p.empresa_id) then raise exception 'Sem permissão para sincronizar';end if;
 h:=md5(jsonb_build_array(p_pedido,p_etapa,p_token,p_itens,p_responsavel,p_observacao)::text);
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into e from logistica_envios where id=p_id;
 if found then if e.usuario_id<>auth.uid() or e.hash<>h or e.empresa_id<>p.empresa_id then raise exception 'Envio já utilizado com outro conteúdo';end if;return e.resposta;end if;
 r:=logistica_confirmacao_salvar(p_pedido,p_etapa,p_token,p_itens,p_responsavel,p_observacao);
 insert into logistica_envios values(p_id,p.empresa_id,p.id,auth.uid(),h,r,now());return r;
end $function$
;

CREATE OR REPLACE FUNCTION public.logistica_confirmacao_salvar(p_pedido uuid, p_etapa text, p_token text, p_itens jsonb, p_responsavel text, p_observacao text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare motivo_tipo text;motivo_nome text;motivos_validos jsonb;exige_motivo boolean;estrito_previsto numeric;p separacoes_pedidos;x jsonb;lista jsonb:='[]';b jsonb;novos jsonb;d numeric;a numeric;fica numeric;foto boolean;app jsonb;id_conf uuid;reg acervo_retornos;ev jsonb;t text;novo boolean;id_retorno uuid;
begin
 select * into strict p from separacoes_pedidos where id=p_pedido for update;
 if auth.uid() is null or not eh_membro_empresa(p.empresa_id) or not public.operacao_pode_expedir(p.empresa_id) then raise exception 'Sem permissao para confirmar';end if;
 if jsonb_typeof(p_itens) is distinct from 'array' then raise exception 'Lista invalida';end if;
 app:=case when p_etapa='coleta' then operacao_danificados_app(p.id) else '{}'::jsonb end;
 for x in select * from jsonb_array_elements(p_itens) loop
  if p_etapa='entrega' and x ? 'entregue_local' then
   if jsonb_typeof(x->'entregue_local') is distinct from 'number' or jsonb_typeof(x->'desistencia') is distinct from 'number' or jsonb_typeof(x->'danificado') is distinct from 'number' then raise exception 'Informe entregue, desistencia e danificado';end if;
   fica:=(x->>'entregue_local')::numeric;d:=(x->>'desistencia')::numeric;a:=(x->>'danificado')::numeric;
   if least(fica,d,a)<0 or trunc(fica)<>fica or trunc(d)<>d or trunc(a)<>a then raise exception 'Quantidades invalidas';end if;
   
   if x->>'conferencia_versao'='2' then
    b:=logistica_confirmacao_base(p.id,'entrega');
    select (z->>'previsto')::numeric into estrito_previsto from jsonb_array_elements(b->'itens') z where z->>'chave'=x->>'chave';
    if estrito_previsto is null or fica+coalesce((x->>'retirado_lista')::numeric,0)>estrito_previsto or a>fica or d+coalesce((x->>'retirado_lista')::numeric,0)>estrito_previsto then raise exception 'Quantidades invalidas para a entrega';end if;
    
    if x ? 'motivos' then
     if jsonb_typeof(x->'motivos') is distinct from 'object' then raise exception 'Motivos invalidos';end if;
     motivos_validos:='{}';
     foreach motivo_tipo in array array['entregue','danificado','desistencia'] loop
      exige_motivo:=case motivo_tipo when 'entregue' then fica+coalesce((x->>'retirado_lista')::numeric,0)<estrito_previsto or coalesce((x->>'retirado_lista')::numeric,0)>0 when 'danificado' then a>0 else d>0 end;
      if not exige_motivo then continue;end if;
      select nome into motivo_nome from logistica_motivos where id::text=x->'motivos'->motivo_tipo->>'id' and empresa_id=p.empresa_id and etapa='entrega' and ativo;
      if motivo_nome is null then raise exception 'Selecione o motivo de %',motivo_tipo;end if;
      motivos_validos:=motivos_validos||jsonb_build_object(motivo_tipo,jsonb_build_object('id',x->'motivos'->motivo_tipo->>'id','descricao',motivo_nome));
     end loop;
     x:=x||jsonb_build_object('motivos',motivos_validos);
    end if;
    x:=x||jsonb_build_object('entregue',fica,'voltou_antes'
,greatest(a,fica-greatest(0,estrito_previsto-d-coalesce((x->>'retirado_lista')::numeric,0))));
   else
    x:=x||jsonb_build_object('entregue',fica+d+a,'voltou_antes',d+a);
   end if;

  else d:=coalesce((x->>'voltou_antes')::numeric,0);a:=coalesce((x->>'danificado')::numeric,0);end if;
  if (p_etapa in ('entrega','coleta') and a>0) then
   select exists(select 1 from logistica_evidencias where pedido_id=p.id and empresa_id=p.empresa_id and etapa=p_etapa and chave=x->>'chave') into foto;
   if not foto and not(p_etapa='coleta' and jsonb_array_length(coalesce(app->(x->>'chave')->'fotos','[]'))>0) then raise exception 'Adicione uma foto dos itens que voltam ou estao danificados.';end if;
  end if;
  lista:=lista||jsonb_build_array(x);
 end loop;
 b:=logistica_confirmacao_salvar_antes_colunas(p_pedido,p_etapa,p_token,lista,p_responsavel,p_observacao);
 if p_etapa='entrega' then
  select id,itens into id_conf,novos from logistica_confirmacoes where pedido_id=p.id and etapa='entrega' order by versao desc limit 1;
  select jsonb_agg(z||case when v_entrega ? 'entregue_local' then jsonb_build_object('entregue_local',v_entrega->'entregue_local','desistencia',v_entrega->'desistencia','danificado',v_entrega->'danificado','conferencia_versao',v_entrega->'conferencia_versao','motivos',coalesce(v_entrega->'motivos','{}'::jsonb)) else '{}'::jsonb end)
  into novos from jsonb_array_elements(novos) z join jsonb_array_elements(lista) v_entrega on v_entrega->>'chave'=z->>'chave';
  update logistica_confirmacoes set itens=novos where id=id_conf;
  for x in select * from jsonb_array_elements(novos) loop
   foreach t in array array['avaria','revisao'] loop
   
   a:=case when x->>'conferencia_versao'='2' and t='revisao'
    then greatest(0,coalesce((x->>'voltou_antes')::numeric,0)-coalesce((x->>'danificado')::numeric,0))
    else coalesce((x->>case when t='avaria' then 'danificado' else 'desistencia' end)::numeric,0) end;

   select * into reg from acervo_retornos where pedido_id=p.id and chave='entrega:'||(x->>'chave') and tipo=t for update;
   if reg.id is not null and reg.quantidade<>a and (reg.estado not in('aguardando_retorno','triagem') or reg.os_id is not null) then raise exception 'A avaria deste item ja esta em tratamento na Gestao do acervo.';end if;
   novo:=reg.id is null;
   if a>0 then
    select coalesce(jsonb_agg(jsonb_build_object('path',path,'bucket','evidencias-operacionais','origem','entrega')),'[]') into ev from logistica_evidencias where pedido_id=p.id and etapa='entrega' and chave=x->>'chave';
    insert into acervo_retornos(empresa_id,pedido_id,chave,item_id,tipo,quantidade,estado,motivo,atualizado_por,origem,evidencias)
    values(p.empresa_id,p.id,'entrega:'||(x->>'chave'),(x->>'item_id')::uuid,t,a,'aguardando_retorno',coalesce(x->>'observacao','Dano na entrega'),auth.uid(),'triagem_retorno',ev)
    on conflict(pedido_id,chave,tipo) do update set quantidade=excluded.quantidade,evidencias=excluded.evidencias,motivo=excluded.motivo returning id into id_retorno;
    if novo then insert into acervo_historico(empresa_id,retorno_id,estado,motivo,usuario_id) values(p.empresa_id,id_retorno,'aguardando_retorno','Retorno antecipado registrado na entrega',auth.uid());end if;
   elsif reg.id is not null then
    delete from acervo_historico where retorno_id=reg.id;delete from acervo_retornos where id=reg.id;
   end if;
   end loop;
  end loop;
 elsif p_etapa='coleta' then
  for x in select * from jsonb_array_elements(lista) loop
   if coalesce((x->>'danificado')::numeric,0)<=0 then continue;end if;
   select coalesce(jsonb_agg(jsonb_build_object('path',path,'bucket','evidencias-operacionais','origem','coleta')),'[]') into ev from logistica_evidencias where pedido_id=p.id and etapa='coleta' and chave=x->>'chave';
   if jsonb_array_length(ev)>0 then
    update acervo_retornos ar set evidencias=(select jsonb_agg(distinct elemento) from jsonb_array_elements(coalesce(ar.evidencias,'[]')||ev) elemento)
     where ar.pedido_id=any(pedido_grupo(p.id)) and ar.chave=x->>'chave' and ar.tipo='avaria';
   end if;
  end loop;
 end if;
 return logistica_confirmacao_base(p.id,p_etapa);
end $function$
;

CREATE OR REPLACE FUNCTION public.logistica_confirmacao_salvar_antes_fluxo(p_pedido uuid, p_etapa text, p_token text, p_itens jsonb, p_responsavel text, p_observacao text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p separacoes_pedidos; b jsonb; x jsonb; v jsonb; resultado jsonb:='[]'; q numeric; entregue numeric; antes numeric; retirado numeric; coletado numeric; dano numeric; obs text; versao_nova int;
begin
 select * into strict p from separacoes_pedidos where id=p_pedido for update;
 if auth.uid() is null or not eh_membro_empresa(p.empresa_id) or not public.operacao_pode_expedir(p.empresa_id) then raise exception 'Sem permissão para confirmar';end if;
 b:=logistica_confirmacao_base(p.id,p_etapa);
 if b->>'bloqueio' is not null then raise exception '%',b->>'bloqueio';end if;
 if p_token is distinct from b->>'token' then raise exception 'A lista mudou ou outra pessoa confirmou. Atualize a tela e revise os itens.';end if;
 if length(trim(coalesce(p_responsavel,''))) not between 2 and 150 then raise exception 'Informe o responsável pela entrega ou coleta';end if;
 if jsonb_typeof(p_itens) is distinct from 'array' then raise exception 'Lista de itens inválida';end if;
 if jsonb_array_length(b->'itens')=0 or jsonb_array_length(p_itens)<>jsonb_array_length(b->'itens') or (select count(distinct t->>'chave') from jsonb_array_elements(p_itens) t)<>jsonb_array_length(p_itens) then raise exception 'Preencha todos os itens uma única vez';end if;
 for x in select * from jsonb_array_elements(b->'itens') loop
  select t into v from jsonb_array_elements(p_itens) t where t->>'chave'=x->>'chave';
  if v is null then raise exception 'Item ausente: %',x->>'nome';end if;
  
  q:=(x->>'previsto')::numeric;obs:='';
  if nullif(v->>'motivo_id','') is not null then
   select nome into obs from logistica_motivos where id=(v->>'motivo_id')::uuid and empresa_id=p.empresa_id and etapa=p_etapa and ativo;
   if not found then raise exception 'Motivo inválido ou inativo. Revise os motivos em Parâmetros';end if;
  elsif length(trim(coalesce(v->>'observacao','')))>0 then
   raise exception 'Selecione um motivo cadastrado em Parâmetros';
  end if;
 
  if length(obs)>2000 then raise exception 'Observação do item muito longa';end if;
  if p_etapa='entrega' then
   if jsonb_typeof(v->'entregue') is distinct from 'number' or jsonb_typeof(v->'voltou_antes') is distinct from 'number' or jsonb_typeof(v->'retirado_lista') is distinct from 'number' then raise exception 'Informe todas as quantidades';end if;
   entregue:=(v->>'entregue')::numeric;antes:=(v->>'voltou_antes')::numeric;retirado:=(v->>'retirado_lista')::numeric;
   if least(entregue,antes,retirado)<0 or entregue+retirado>q or antes>entregue or trunc(entregue)<>entregue or trunc(antes)<>antes or trunc(retirado)<>retirado then raise exception 'Quantidades inválidas para %',x->>'nome';end if;
   if (entregue<q or antes>0 or retirado>0) and length(obs)<3 then raise exception 'Explique a diferença ou o retorno antecipado de %',x->>'nome';end if;
   resultado:=resultado||jsonb_build_array(x||jsonb_build_object('entregue',entregue,'voltou_antes',antes,'retirado_lista',retirado,'nao_entregue',q-entregue-retirado,'observacao',obs,'motivo_id',v->>'motivo_id'));
  else
   if jsonb_typeof(v->'coletado') is distinct from 'number' or jsonb_typeof(v->'danificado') is distinct from 'number' or jsonb_typeof(v->'retirado_lista') is distinct from 'number' then raise exception 'Informe todas as quantidades';end if;
   coletado:=(v->>'coletado')::numeric;dano:=(v->>'danificado')::numeric;retirado:=(v->>'retirado_lista')::numeric;
   if least(coletado,dano,retirado)<0 or coletado+retirado>q or dano>coletado or trunc(coletado)<>coletado or trunc(dano)<>dano or trunc(retirado)<>retirado then raise exception 'Quantidades inválidas para %',x->>'nome';end if;
   if (coletado<q or dano>0 or retirado>0) and length(obs)<3 then raise exception 'Descreva o dano, a falta ou a retirada de %',x->>'nome';end if;
   resultado:=resultado||jsonb_build_array(x||jsonb_build_object('coletado',coletado,'danificado',dano,'retirado_lista',retirado,'nao_coletado',q-coletado-retirado,'observacao',obs,'motivo_id',v->>'motivo_id'));
  end if;
 end loop;
 select coalesce(max(versao),0)+1 into versao_nova from logistica_confirmacoes where pedido_id=p.id and etapa=p_etapa;
 insert into logistica_confirmacoes(empresa_id,pedido_id,etapa,versao,criado_por,responsavel,observacao,itens)
 values(p.empresa_id,p.id,p_etapa,versao_nova,auth.uid(),trim(p_responsavel),left(coalesce(p_observacao,''),4000),resultado);
 return logistica_confirmacao_base(p.id,p_etapa);
end $function$
;

CREATE OR REPLACE FUNCTION public.logistica_evidencia_acesso(p_path text, p_editar boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select exists(select 1 from separacoes_pedidos p where p.empresa_id::text=split_part(p_path,'/',1) and p.id::text=split_part(p_path,'/',2) and eh_membro_empresa(p.empresa_id) and auth.uid() is not null and
 case when p_editar then public.operacao_pode_expedir(p.empresa_id) else funcionario_tabela_permitida(p.empresa_id,'separacoes_pedidos','select') or funcionario_tabela_permitida(p.empresa_id,'itens','select') or fin_pode(p.empresa_id,'financeiro.fluxo.visualizar') end);
$function$
;

CREATE OR REPLACE FUNCTION public.logistica_evidencia_registrar(p_id uuid, p_empresa uuid, p_pedido uuid, p_etapa text, p_chave text, p_path text, p_descricao text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p separacoes_pedidos;v logistica_evidencias;begin
 if not eh_membro_empresa(p_empresa) or not public.operacao_pode_expedir(p_empresa) then raise exception 'Sem permissão para anexar evidências';end if;
 select * into strict p from separacoes_pedidos where id=p_pedido and empresa_id=p_empresa for update;
 select * into v from logistica_evidencias where id=p_id;
 if found then if v.empresa_id<>p_empresa or v.pedido_id<>p_pedido or v.criado_por<>auth.uid() or v.etapa is distinct from p_etapa or v.chave is distinct from p_chave or v.path is distinct from p_path then raise exception 'Evidência já utilizada';end if;return v.id;end if;
 if pedido_fluxo_etapa(p)<>p_etapa then raise exception 'A etapa do pedido mudou. Revise a evidência antes de anexar';end if;
 if p_path<>p_empresa::text||'/'||p_pedido::text||'/'||p_id::text||'.jpg' then raise exception 'Caminho de evidência inválido';end if;
 if not exists(select 1 from jsonb_array_elements(logistica_confirmacao_base(p.id,p_etapa)->'itens') x where x->>'chave'=p_chave) then raise exception 'Item não pertence à conferência';end if;
 if not exists(select 1 from storage.objects where bucket_id='evidencias-operacionais' and name=p_path) then raise exception 'Envie a foto antes de registrar';end if;
 insert into logistica_evidencias values(p_id,p_empresa,p_pedido,p_etapa,p_chave,p_path,left(coalesce(p_descricao,''),500),auth.uid(),coalesce(auth.jwt()->'user_metadata'->>'nome',auth.jwt()->>'email',auth.uid()::text),now());return p_id;
end $function$
;

CREATE OR REPLACE FUNCTION public.operacao_carga_veiculo_salvar(p_pedido uuid, p_caminhao uuid, p_itens jsonb, p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p separacoes_pedidos; b jsonb; cam caminhoes; v jsonb; x jsonb; outros jsonb; total numeric; lista jsonb:='[]'; q numeric;
begin
 select * into strict p from separacoes_pedidos where id=p_pedido for update;
 if auth.uid() is null or not eh_membro_empresa(p.empresa_id) or not public.operacao_pode_expedir(p.empresa_id) then raise exception 'Sem permissao para conferir'; end if;
 if p.encerrado_operacional_em is not null or coalesce(p.status_comercial,'') not in ('aprovado','enviado') then raise exception 'Pedido nao esta liberado'; end if;
 perform pedido_pagamento_conferir(p.id,'carregamento');
 perform operacao_caminhao_conferir(p.id);
 b:=operacao_carga_veiculo_base(p.id);
 if (b->>'concluido')::boolean then raise exception 'Carregamento ja concluido'; end if;
 if p_token is distinct from b->>'token' then raise exception 'A carga mudou. Atualize antes de salvar'; end if;
 select * into cam from caminhoes where id=p_caminhao and empresa_id=p.empresa_id;
 if cam.id is null then raise exception 'Caminhao invalido'; end if;
 if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens)<>jsonb_array_length(b->'itens')
  or (select count(distinct t->>'chave') from jsonb_array_elements(p_itens) t)<>jsonb_array_length(p_itens) then raise exception 'Confira todos os itens uma unica vez'; end if;
 select coalesce(jsonb_agg(t),'[]') into outros from jsonb_array_elements(b->'veiculos') t where t->>'caminhao_id'<>p_caminhao::text;
 for x in select * from jsonb_array_elements(b->'itens') loop
  select t into v from jsonb_array_elements(p_itens) t where t->>'chave'=x->>'chave';
  if v is null or jsonb_typeof(v->'quantidade') is distinct from 'number' then raise exception 'Quantidade ausente'; end if;
  q:=(v->>'quantidade')::numeric;
  if q::text in ('NaN','Infinity','-Infinity') or q<0 or q<>trunc(q) then raise exception 'Quantidade invalida'; end if;
  select coalesce(sum((i->>'quantidade')::numeric),0) into total from jsonb_array_elements(outros) c,
   jsonb_array_elements(c->'itens') i where i->>'chave'=x->>'chave';
  if total+q>(x->>'esperado')::numeric then raise exception 'A soma nos caminhoes excede o pedido: %',x->>'nome'; end if;
  lista:=lista||jsonb_build_array(jsonb_build_object('chave',x->>'chave','nome',x->>'nome','quantidade',q));
 end loop;
 if exists(select 1 from jsonb_array_elements(lista) i where (i->>'quantidade')::numeric>0) then
  outros:=outros||jsonb_build_array(jsonb_build_object('caminhao_id',cam.id,'codigo',cam.codigo,'placa',cam.placa,'itens',lista,'por',auth.uid(),'em',now()));
 end if;
 update separacoes_pedidos set operacao=jsonb_set(coalesce(operacao,'{}'),'{carga_por_veiculo}',outros),atualizado_em=now() where id=p.id;
 return operacao_carga_veiculo_base(p.id);
end $function$
;

CREATE OR REPLACE FUNCTION public.operacao_carregamento_lote(p_pedido uuid, p_caminhao uuid, p_itens jsonb, p_token text, p_observacoes jsonb DEFAULT '{}'::jsonb, p_finalizar boolean DEFAULT false, p_pendencia jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p separacoes_pedidos;b jsonb;obs jsonb;totais jsonb;completo boolean;registro jsonb;ids uuid[];
begin
 select * into strict p from separacoes_pedidos where id=p_pedido for update;
 b:=operacao_carga_veiculo_base(p.id);
 if not public.operacao_pode_expedir(p.empresa_id) then raise exception 'Sem permissao para conferir';end if;
 if (b->>'concluido')::boolean then raise exception 'Carregamento ja concluido';end if;
 if p_token is distinct from b->>'token' then raise exception 'A carga mudou. Atualize antes de salvar';end if;
 perform pedido_pagamento_conferir(p.id,'carregamento');perform operacao_caminhao_conferir(p.id);
 if p_observacoes is null then p_observacoes:='{}';end if;
 if jsonb_typeof(p_observacoes)<>'object' then raise exception 'Observacoes invalidas';end if;
 if p_caminhao is not null then
  if exists(select 1 from jsonb_array_elements(b->'veiculos') c where c->>'caminhao_id'=p_caminhao::text) then raise exception 'Este caminhao ja teve o carregamento concluido. Selecione outro caminhao';end if;
  if not exists(select 1 from caminhoes where id=p_caminhao and empresa_id=p.empresa_id and status='ativo') then raise exception 'Caminhao inativo ou invalido';end if;
  if jsonb_typeof(p_itens) is distinct from 'array' then raise exception 'Itens invalidos';end if;
  if not exists(select 1 from jsonb_array_elements(p_itens) i where jsonb_typeof(i->'quantidade')='number' and (i->>'quantidade')::numeric>0) then raise exception 'Informe os itens carregados neste caminhao';end if;
  b:=operacao_carga_veiculo_salvar(p.id,p_caminhao,p_itens,p_token);
 elsif not p_finalizar then raise exception 'Selecione um unico caminhao';end if;
 obs:=coalesce(p.operacao->'carregamento_observacoes','{}')||p_observacoes;
 update separacoes_pedidos set operacao=jsonb_set(coalesce(operacao,'{}'),'{carregamento_observacoes}',obs) where id=p.id;
 select coalesce(jsonb_object_agg(x->>'chave',coalesce((select sum((i->>'quantidade')::numeric) from jsonb_array_elements(b->'veiculos') c,jsonb_array_elements(c->'itens') i where i->>'chave'=x->>'chave'),0)),'{}') into totais from jsonb_array_elements(b->'itens') x;
 select not exists(select 1 from jsonb_array_elements(b->'itens') x where coalesce((totais->>(x->>'chave'))::numeric,0)<>(x->>'esperado')::numeric) into completo;
 if completo or p_finalizar then
  if jsonb_array_length(b->'veiculos')=0 then raise exception 'Nenhum caminhao carregado';end if;
  if not completo and p_pendencia is null then raise exception 'Informe o motivo e a programacao dos itens pendentes';end if;
  select array_agg((c->>'caminhao_id')::uuid) into ids from jsonb_array_elements(b->'veiculos') c;
  perform operacao_registrar_caminhoes(p.id,ids);
  if completo then registro:=operacao_concluir_conferencia(p.id,'carregamento',false,totais,obs);
  else registro:=operacao_concluir_com_pendencia(p.id,'carregamento',true,totais,obs,p_pendencia);end if;
  b:=operacao_carga_veiculo_base(p.id);
 end if;
 select * into p from separacoes_pedidos where id=p.id;
 return jsonb_build_object('base',b,'operacao',p.operacao,'registro',registro);
end $function$
;

CREATE OR REPLACE FUNCTION public.operacao_concluir_conferencia_sem_pagamento(p_pedido uuid, p_etapa text, p_aceitar_faltas boolean DEFAULT false, p_quantidades jsonb DEFAULT NULL::jsonb, p_observacoes jsonb DEFAULT NULL::jsonb, p_primeira jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p public.separacoes_pedidos; campo text; registro jsonb; faltas jsonb; total numeric; lidas numeric; itens jsonb; base jsonb; vazios int; sobras jsonb:='[]'; v_grupo uuid[]; agrupado boolean;
begin
  select * into strict p from public.separacoes_pedidos where id=p_pedido for update;
  if not public.eh_membro_empresa(p.empresa_id) or not public.operacao_pode_expedir(p.empresa_id) then raise exception 'Sem permissão para concluir'; end if;
  perform public.operacao_validar_etapa(p,p_etapa);
  if p_etapa='carregamento' and jsonb_array_length(coalesce(p.operacao->'carregamento_caminhoes','[]'))=0 then
    raise exception 'Selecione o caminhão em que o pedido foi carregado.';
  end if;
  v_grupo:=public.pedido_grupo(p.id); agrupado:=p_etapa<>'carregamento' and p.pedido_origem_id is null and cardinality(v_grupo)>1;
  if p.pedido_origem_id is not null and p_etapa<>'carregamento' then raise exception 'A volta deste pedido extra é conferida junto com o pedido principal'; end if;
  campo:=case p_etapa when 'carregamento' then 'lida_carregamento_em' when 'descarregamento' then 'lida_descarregamento_em' else 'lida_retorno_em' end;
  select count(*),count(to_jsonb(t)->>campo),coalesce(jsonb_agg(jsonb_build_object('codigo',t.codigo,'item_id',t.item_id,'item',coalesce(i.item_nome,'Item'))) filter(where to_jsonb(t)->>campo is null),'[]')
    into total,lidas,faltas from public.separacoes_etiquetas t left join public.separacoes_itens i on i.id=t.separacao_item_id
    where t.separacao_pedido_id=p.id and (p_etapa='carregamento' or t.lida_carregamento_em is not null);

  if total>0 and coalesce(p.modo_separacao,'qr')='qr' and not agrupado and (p_etapa<>'retorno' or p_quantidades is null) then
    if total>lidas and not p_aceitar_faltas then raise exception 'Existem peças faltando. Confirme a conclusão com pendência'; end if;
    registro:=jsonb_build_object('concluido_em',now(),'usuario_id',auth.uid(),'por',coalesce(auth.jwt()->>'email','Equipe'),'total',total,'lidas',lidas,'faltando',faltas,'as_cegas',p_etapa='retorno');
  else
    -- Sem etiquetas: conferência por quantidade.
    if p_quantidades is null or jsonb_typeof(p_quantidades)<>'object' then raise exception 'Informe a quantidade de cada item'; end if;
    base:=case when p_etapa<>'carregamento' then case when agrupado then public.pedido_grupo_carregamento(p.id) else p.operacao->'carregamento'->'itens' end end;
    with pecas as (
      select pc.chave, pc.item_id, pc.nome, pc.pedido_numero,
             coalesce((select (x->>'conferido')::numeric from jsonb_array_elements(base) x where x->>'chave'=pc.chave),
                      case when agrupado or p_etapa='retorno' then (select count(*) filter(where t.lida_carregamento_em is not null) from public.separacoes_etiquetas t where t.separacao_item_id::text||'|'||t.item_id::text=pc.chave having count(*)>0) end,
                      case when base is null or agrupado then pc.esperado end, 0) esperado,
             case when p_quantidades->>pc.chave ~ '^\d+(\.\d+)?$' then (p_quantidades->>pc.chave)::numeric end conferido
        from public.operacao_conferencia_pecas(p.id, agrupado) pc)
    select coalesce(jsonb_agg(jsonb_build_object('chave',chave,'item_id',item_id,'pedido_numero',pedido_numero,'item',nome,'esperado',esperado,'conferido',conferido,'obs',nullif(left(btrim(coalesce(p_observacoes->>chave,'')),500),'')) order by nome),'[]'),
           coalesce(sum(esperado),0), coalesce(sum(least(conferido,esperado)),0),
           coalesce(jsonb_agg(jsonb_build_object('codigo',chave,'item_id',item_id,'item',nome,'esperado',esperado,'conferido',conferido,'faltam',esperado-conferido)) filter(where conferido<esperado),'[]'),
           count(*) filter(where conferido is null),
           coalesce(jsonb_agg(jsonb_build_object('codigo',chave,'item_id',item_id,'item',nome,'esperado',esperado,'conferido',conferido,'sobram',conferido-esperado)) filter(where conferido>esperado),'[]')
      into itens,total,lidas,faltas,vazios,sobras
      from pecas;
    if jsonb_array_length(itens)=0 then raise exception 'Este pedido não tem itens para conferir'; end if;
    if vazios>0 then raise exception 'Informe a quantidade de todos os itens'; end if;
    if jsonb_array_length(faltas)>0 and not p_aceitar_faltas then raise exception 'Existem peças faltando. Confirme a conclusão com pendência'; end if;
    registro:=jsonb_build_object('concluido_em',now(),'usuario_id',auth.uid(),'por',coalesce(auth.jwt()->>'email','Equipe'),'total',total,'lidas',lidas,'faltando',faltas,
      'as_cegas',p_etapa='retorno','sem_etiquetas',true,'itens',itens,'sobrando',sobras)
      ||case when jsonb_typeof(p_primeira)='object' then jsonb_build_object('primeira_contagem',p_primeira) else '{}'::jsonb end;
  end if;

  if p_etapa='carregamento' and jsonb_array_length(coalesce(registro->'faltando','[]'))>0
     and coalesce(current_setting('acervo.pendencia_ok',true),'')<>'1' then
    raise exception 'Informe o motivo e a data de carregamento das pendências.';
  end if;
  if p_etapa='carregamento' then registro:=registro||jsonb_build_object('caminhoes',p.operacao->'carregamento_caminhoes'); end if;
  update public.separacoes_pedidos set operacao=jsonb_set(coalesce(operacao,'{}'),array[p_etapa],registro),
    status_operacional=case when p.operacao->'retorno'->>'concluido_em' is not null then 'retornado' else case p_etapa when 'carregamento' then 'carregado' when 'descarregamento' then 'descarregado' else 'retornado' end end,
    revisao=revisao+1,atualizado_em=now() where id=p.id;
  -- pedido com extras: a volta foi conferida junto; as etiquetas de todos saem do trânsito e os extras ficam com a etapa concluída
  if agrupado then
    update public.separacoes_etiquetas t set lida_descarregamento_em=case when p_etapa='descarregamento' then coalesce(t.lida_descarregamento_em,now()) else t.lida_descarregamento_em end,
           lida_retorno_em=case when p_etapa='retorno' then coalesce(t.lida_retorno_em,now()) else t.lida_retorno_em end
     where t.separacao_pedido_id=any(v_grupo) and t.lida_carregamento_em is not null;
    perform set_config('app.fluxo_transferencia','sim',true);
    update public.separacoes_pedidos x set operacao=jsonb_set(coalesce(x.operacao,'{}'),array[p_etapa],
           jsonb_build_object('concluido_em',now(),'usuario_id',auth.uid(),'por',coalesce(auth.jwt()->>'email','Equipe'),'unificado_no',p.id,'pedido_principal',p.numero_pedido)),
           status_operacional=case when p_etapa='retorno' or x.operacao->'retorno'->>'concluido_em' is not null then 'retornado' else 'descarregado' end,
           revisao=x.revisao+1, atualizado_em=now()
     where x.id=any(v_grupo) and x.id<>p.id;
    perform set_config('app.fluxo_transferencia','',true);
  end if;
  -- Divergências da volta (Expedição: descarregamento; Triagem: retorno) ficam abertas até alguém resolver.
  -- Concluir de novo (recontagem) troca as divergências ainda abertas desta etapa pelas novas.
  if p_etapa in ('retorno','descarregamento') then
    delete from public.operacao_ocorrencias where pedido_id=p.id and tipo in ('falta','sobra') and resolvida_em is null and coalesce(etapa,'retorno')=p_etapa;
    insert into public.operacao_ocorrencias(empresa_id,pedido_id,item_id,codigo,tipo,quantidade,descricao,etapa,esperado,conferido)
      select p.empresa_id,p.id,(x->>'item_id')::uuid,case when p_etapa='retorno' then x->>'codigo' else 'descarregamento:'||(x->>'codigo') end,'falta',
             greatest(coalesce((x->>'faltam')::numeric,1),1),
             case when p_etapa='retorno' then 'Peça não devolvida: ' else 'Peça não descarregada: ' end||(x->>'item')||case when x ? 'faltam' then ' ('||(x->>'faltam')||')' else '' end,
             p_etapa,(x->>'esperado')::numeric,(x->>'conferido')::numeric
        from jsonb_array_elements(registro->'faltando') x
      on conflict(pedido_id,codigo,tipo) do nothing;
    insert into public.operacao_ocorrencias(empresa_id,pedido_id,item_id,codigo,tipo,quantidade,descricao,etapa,esperado,conferido)
      select p.empresa_id,p.id,(x->>'item_id')::uuid,case when p_etapa='retorno' then x->>'codigo' else 'descarregamento:'||(x->>'codigo') end,'sobra',
             (x->>'sobram')::numeric,'Veio a mais: '||(x->>'item')||' ('||(x->>'sobram')||')',p_etapa,(x->>'esperado')::numeric,(x->>'conferido')::numeric
        from jsonb_array_elements(coalesce(registro->'sobrando','[]')) x
      on conflict(pedido_id,codigo,tipo) do nothing;
  end if;
  if p_etapa='retorno' then
    update public.operacao_ocorrencias o set resolvida_em=now(),resolucao='Peça conferida no retorno'
      where pedido_id=p.id and tipo='falta' and resolvida_em is null and exists(select 1 from public.separacoes_etiquetas e where e.separacao_pedido_id=p.id and e.codigo=o.codigo and e.lida_retorno_em is not null);
  end if;
  return registro;
end $function$
;

CREATE OR REPLACE FUNCTION public.operacao_descarregamento_lote(p_pedido uuid, p_caminhao uuid, p_itens jsonb, p_token text, p_observacoes jsonb DEFAULT '{}'::jsonb, p_finalizar boolean DEFAULT false, p_pendencia jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p separacoes_pedidos;b jsonb;cam caminhoes;x jsonb;v jsonb;q numeric;lista jsonb:='[]';veiculos jsonb;totais jsonb;obs jsonb;registro jsonb;completo boolean;lidas numeric;
begin
 select * into strict p from separacoes_pedidos where id=p_pedido for update;
 b:=operacao_descarga_veiculo_base(p.id);
 if not public.operacao_pode_expedir(p.empresa_id) then raise exception 'Sem permissao';end if;
 perform operacao_validar_etapa(p,'descarregamento');
 if (b->>'concluido')::boolean then raise exception 'Descarregamento ja concluido';end if;
 if p_token is distinct from b->>'token' then raise exception 'A descarga mudou. Atualize antes de salvar';end if;
 if jsonb_typeof(p_observacoes) is distinct from 'object' then raise exception 'Observacoes invalidas';end if;
 veiculos:=b->'veiculos';
 if p_caminhao is not null then
  select * into cam from caminhoes where id=p_caminhao and empresa_id=p.empresa_id and status='ativo';
  if cam.id is null then raise exception 'Caminhao invalido';end if;
  if exists(select 1 from jsonb_array_elements(veiculos) c where c->>'caminhao_id'=p_caminhao::text) then raise exception 'Este caminhao ja teve o descarregamento concluido';end if;
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens)<>jsonb_array_length(b->'itens') or (select count(distinct i->>'chave') from jsonb_array_elements(p_itens) i)<>jsonb_array_length(p_itens) then raise exception 'Itens invalidos';end if;
  for x in select * from jsonb_array_elements(b->'itens') loop
   select i into v from jsonb_array_elements(p_itens) i where i->>'chave'=x->>'chave';
   if v is null or jsonb_typeof(v->'quantidade') is distinct from 'number' then raise exception 'Quantidade ausente';end if;
   q:=(v->>'quantidade')::numeric;
   if q::text in ('NaN','Infinity','-Infinity') or q<0 or q<>trunc(q) then raise exception 'Quantidade invalida';end if;
   if coalesce(p.modo_separacao,'qr')='qr' and exists(select 1 from separacoes_etiquetas where separacao_pedido_id=p.id) and cardinality(pedido_grupo(p.id))=1 then
    select count(*) into lidas from separacoes_etiquetas e where e.separacao_item_id::text||'|'||e.item_id::text=x->>'chave' and e.empresa_id=p.empresa_id and e.lida_descarregamento_em is not null;
    if q+coalesce((select sum((i->>'quantidade')::numeric) from jsonb_array_elements(veiculos) c,jsonb_array_elements(c->'itens') i where i->>'chave'=x->>'chave'),0)>lidas then raise exception 'Bipe os itens deste caminhao antes de concluir';end if;
   end if;
   lista:=lista||jsonb_build_array(jsonb_build_object('chave',x->>'chave','nome',x->>'nome','quantidade',q));
  end loop;
  if not exists(select 1 from jsonb_array_elements(lista) i where (i->>'quantidade')::numeric>0) then raise exception 'Informe os itens descarregados neste caminhao';end if;
  veiculos:=veiculos||jsonb_build_array(jsonb_build_object('caminhao_id',cam.id,'codigo',cam.codigo,'placa',cam.placa,'itens',lista,'por',auth.uid(),'em',now()));
 elsif not p_finalizar then raise exception 'Selecione um unico caminhao';end if;
 obs:=coalesce(p.operacao->'descarregamento_observacoes','{}')||p_observacoes;
 update separacoes_pedidos set operacao=coalesce(operacao,'{}')||jsonb_build_object('descarga_por_veiculo',veiculos,'descarregamento_observacoes',obs),atualizado_em=now() where id=p.id;
 select coalesce(jsonb_object_agg(z->>'chave',coalesce((select sum((i->>'quantidade')::numeric) from jsonb_array_elements(veiculos) c,jsonb_array_elements(c->'itens') i where i->>'chave'=z->>'chave'),0)),'{}') into totais from jsonb_array_elements(b->'itens') z;
 select not exists(select 1 from jsonb_array_elements(b->'itens') z where coalesce((totais->>(z->>'chave'))::numeric,0)<(z->>'esperado')::numeric) into completo;
 if completo or p_finalizar then
  if jsonb_array_length(veiculos)=0 then raise exception 'Nenhum caminhao descarregado';end if;
  registro:=operacao_concluir_conferencia(p.id,'descarregamento',p_finalizar,totais,obs);
 end if;
 select * into p from separacoes_pedidos where id=p.id;
 return jsonb_build_object('base',operacao_descarga_veiculo_base(p.id),'operacao',p.operacao,'registro',registro);
end $function$
;

CREATE OR REPLACE FUNCTION public.operacao_iniciar_conferencia_sem_pagamento(p_pedido uuid, p_etapa text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p separacoes_pedidos;registro jsonb;
begin
 select * into strict p from separacoes_pedidos where id=p_pedido for update;
 if auth.uid() is null or not eh_membro_empresa(p.empresa_id) or not public.operacao_pode_expedir(p.empresa_id) then raise exception 'Sem permissão para conferir';end if;
 if p_etapa not in ('carregamento','descarregamento','retorno') then raise exception 'Etapa inválida';end if;
 if p.operacao->p_etapa->>'concluido_em' is not null then return to_jsonb(p);end if;
 perform operacao_validar_etapa(p,p_etapa);
 if p.operacao->p_etapa->>'iniciado_em' is null then
  registro:=coalesce(p.operacao->p_etapa,'{}')||jsonb_build_object('iniciado_em',now(),'iniciado_por',auth.uid());
  update separacoes_pedidos set operacao=jsonb_set(coalesce(operacao,'{}'),array[p_etapa],registro),revisao=revisao+1,atualizado_em=now() where id=p.id returning * into p;
 end if;
 return to_jsonb(p);
end $function$
;

CREATE OR REPLACE FUNCTION public.operacao_registrar_caminhoes(p_pedido uuid, p_caminhoes uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p public.separacoes_pedidos; lista jsonb;
begin
  select * into strict p from public.separacoes_pedidos where id=p_pedido for update;
  if not public.eh_membro_empresa(p.empresa_id) or not public.operacao_pode_expedir(p.empresa_id) then
    raise exception 'Sem permissão para conferir';
  end if;
  if p.operacao->'carregamento'->>'concluido_em' is not null then raise exception 'O carregamento já foi concluído'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'codigo',c.codigo,'placa',c.placa,'modelo',c.modelo) order by c.codigo, c.placa),'[]')
    into lista from public.caminhoes c where c.empresa_id=p.empresa_id and c.id=any(coalesce(p_caminhoes,'{}'));
  if jsonb_array_length(lista)=0 then raise exception 'Selecione o caminhão em que o pedido foi carregado.'; end if;
  update public.separacoes_pedidos
     set operacao=jsonb_set(coalesce(operacao,'{}'),'{carregamento_caminhoes}',lista), atualizado_em=now()
   where id=p.id;
  return lista;
end $function$
;

CREATE OR REPLACE FUNCTION public.operacao_transferir_pedido(p_pedido uuid, p_acao text, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p separacoes_pedidos;op jsonb;
begin
 select * into strict p from separacoes_pedidos where id=p_pedido for update;
 if not eh_membro_empresa(p.empresa_id) or auth.uid() is null then raise exception 'Sem acesso ao pedido';end if;
 if p.encerrado_operacional_em is not null then raise exception 'Operação encerrada';end if;
 if p_acao='devolver_triagem' then
  if not public.operacao_pode_expedir(p.empresa_id) then raise exception 'Sem permissão da Expedição';end if;
  if p.operacao->'carregamento'->>'concluido_em' is not null or coalesce(p.status_operacional,'')<>'' then raise exception 'O carregamento já foi concluído. Não é possível devolver essa conferência em andamento';end if;
  if p.operacao->'carregamento'->>'iniciado_em' is null then raise exception 'A conferência ainda não começou';end if;
 elsif p_acao in ('reabrir_triagem','devolver_comercial','retomar_triagem') then
  if not funcionario_tabela_permitida(p.empresa_id,'separacoes_itens','editar') then raise exception 'Sem permissão da Triagem';end if;
  if p.operacao->'carregamento'->>'iniciado_em' is not null or coalesce(p.status_operacional,'')<>'' then raise exception 'A Expedição assumiu o pedido. Solicite a liberação para a Triagem';end if;
  if p_acao='reabrir_triagem' and p.status not in ('separado','separado_com_divergencia') then raise exception 'A triagem não está concluída';end if;
 else raise exception 'Transferência inválida';end if;
 if p_acao in ('devolver_triagem','devolver_comercial') and length(trim(coalesce(p_motivo,'')))<5 then raise exception 'Informe o motivo da devolução';end if;
 if p_acao='retomar_triagem' and p.reducao_liberada_em is not null
   and p.operacao->'revisao_comercial'->'liberacao'=to_jsonb(p.reducao_liberada_em) then
   raise exception 'O Comercial já abriu o pedido para edição';
 end if;
 op:=coalesce(p.operacao,'{}');
 if p_acao='devolver_triagem' then
  op:=op-'carregamento';
  update separacoes_etiquetas set lida_carregamento_em=null where separacao_pedido_id=p.id;
  delete from operacao_patrimonios_lidos where pedido_id=p.id and etapa='carregamento';
 end if;
 op:=jsonb_set(op,'{transferencias}',coalesce(op->'transferencias','[]')||jsonb_build_array(jsonb_build_object('acao',p_acao,'motivo',left(p_motivo,1000),'em',now(),'usuario_id',auth.uid())));
 perform set_config('app.fluxo_transferencia','sim',true);
 update separacoes_pedidos set status=case when p_acao='devolver_comercial' then 'pendente' else 'em_separacao' end,
  reducao_liberada_em=case when p_acao='devolver_comercial' then now() end,reducao_liberada_por=case when p_acao='devolver_comercial' then auth.uid() end,
  finalizado_em=null,finalizado_por=null,operacao=op,revisao=revisao+1,atualizado_em=now() where id=p.id returning * into p;
 perform set_config('app.fluxo_transferencia','nao',true);
 return to_jsonb(p);
end $function$
;
