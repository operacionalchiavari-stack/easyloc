-- BV usado para quitar ocorrencias: reduz igualmente a cobranca e a comissao, sem cobrar duas vezes.
CREATE OR REPLACE FUNCTION public.fin_posicao_final_salvar_antes_fluxo(p_empresa uuid, p_pedido uuid, p_fonte text, p_versao integer, p_decisoes jsonb, p_confirmar boolean DEFAULT false, p_bv jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p separacoes_pedidos%rowtype; f fin_posicoes_finais%rowtype; b jsonb; x jsonb; d jsonb;
 itens jsonb:='[]'; cre numeric:=0; cob numeric:=0; decisao text; motivo text; credito_id uuid; receber_id uuid; desconto numeric; valor_liquido numeric; motivo_desconto text; motivo_id uuid; motivo_salvo jsonb;
 bvd text; bv_desc numeric:=0; bv_motivo text; bc fin_bv_comissoes%rowtype; bv_aprov numeric; bv_cat uuid; bv_n int; bv_i int:=0; bv_dist numeric:=0; bv_parte numeric; pt record; bv_tit uuid; bv_salvo jsonb; bv_compensar boolean:=false; bv_compensado numeric:=0;
begin
 if not eh_membro_empresa(p_empresa) or not fin_pode(p_empresa,'financeiro.contas_receber.editar')
  or not fin_pode(p_empresa,'financeiro.contas_pagar.editar') then
  raise exception 'Sem permissão para salvar a posição final' using errcode='42501'; end if;
 select * into p from separacoes_pedidos where id=p_pedido and empresa_id=p_empresa for update;
 if not found then raise exception 'Pedido não encontrado nesta empresa'; end if;
 select * into f from fin_posicoes_finais where pedido_id=p.id for update;
 if f.status='confirmado' then raise exception 'Esta posição final já foi confirmada'; end if;
 if coalesce(f.versao,0) is distinct from p_versao then raise exception 'A posição final mudou. Abra o pedido novamente'; end if;
 b:=fin_posicao_final_base(p_empresa,p.id);
 if p_fonte is distinct from b->>'fonte' then raise exception 'Entrega, coleta ou preços mudaram. Abra o pedido novamente'; end if;
 if jsonb_typeof(p_decisoes) is distinct from 'array' then raise exception 'Decisões inválidas'; end if;
 if exists(select 1 from jsonb_array_elements(p_decisoes) v group by v->>'chave' having count(*)>1)
  or exists(select 1 from jsonb_array_elements(p_decisoes) v where not exists(select 1 from jsonb_array_elements(b->'itens') i where i->>'chave'=v->>'chave')) then
  raise exception 'Ocorrências inválidas'; end if;
 for x in select * from jsonb_array_elements(b->'itens') loop
  select v into d from jsonb_array_elements(p_decisoes) v where v->>'chave'=x->>'chave';
  decisao:=coalesce(d->>'decisao','pendente');
  motivo:=btrim(coalesce(d->>'justificativa',''));motivo_id:=null;

  if decisao='dispensar' then

   select v into motivo_salvo from jsonb_array_elements(coalesce(f.itens,'[]')) v where v->>'chave'=x->>'chave' and v->>'decisao'='dispensar';

   if motivo_salvo is not null and motivo_salvo->>'justificativa'=motivo and coalesce(motivo_salvo->>'justificativa_id','')=coalesce(d->>'justificativa_id','') then

    motivo_id:=nullif(motivo_salvo->>'justificativa_id','')::uuid;

   else

    select id,nome into motivo_id,motivo from fin_posicao_motivos where empresa_id=p_empresa and id::text=d->>'justificativa_id' and ativo;

    if motivo_id is null then raise exception 'Selecione um motivo cadastrado em Parametros > Financeiro para nao cobrar';end if;

   end if;

  elsif decisao='sem_credito' then motivo:=left(motivo,500);
  else motivo:='';end if;


  if (x->>'tipo'='credito' and decisao not in ('credito','sem_credito','pendente')) or (x->>'tipo'<>'credito' and decisao not in ('pendente','cobrar','dispensar')) then raise exception 'Decisão inválida'; end if;
  if p_confirmar and decisao='pendente' then raise exception 'Decida cada ocorrência: cobrar ou não, e se o item não entregue entra como crédito'; end if;
  if decisao='sem_credito' and motivo='' then raise exception 'Informe o motivo para não dar o crédito'; end if;
  if decisao='dispensar' and motivo='' then raise exception 'Informe o motivo para não cobrar'; end if;
  if p_confirmar and decisao in ('credito','cobrar') and ((x->>'unitario') is null or (x->>'unitario')::numeric<0 or x->>'unitario' in ('NaN','Infinity','-Infinity')) then
   raise exception 'Há item sem preço válido no pedido. Confira os valores de locação e reposição'; end if;
  if decisao='credito' then cre:=cre+coalesce((x->>'valor')::numeric,0); end if;
  if d ? 'desconto' and jsonb_typeof(d->'desconto') is distinct from 'number' then raise exception 'Desconto invalido';end if;

  desconto:=coalesce((d->>'desconto')::numeric,0);motivo_desconto:=btrim(coalesce(d->>'motivo_desconto',''));

  if desconto::text in ('NaN','Infinity','-Infinity') or desconto<0 or desconto<>round(desconto,2) or desconto>coalesce((x->>'valor')::numeric,0) then raise exception 'Desconto deve estar entre zero e o valor da ocorrencia';end if;

  if desconto>0 and decisao<>'cobrar' then raise exception 'Desconto permitido apenas nas ocorrencias a cobrar';end if;

  if desconto>0 and motivo_desconto='' then raise exception 'Informe o motivo do desconto';end if;

  valor_liquido:=case when decisao='cobrar' then coalesce((x->>'valor')::numeric,0)-desconto else 0 end;

  if decisao='cobrar' then cob:=cob+valor_liquido;end if;


  itens:=itens||jsonb_build_array(x||jsonb_build_object('decisao',decisao,'justificativa',motivo,'justificativa_id',motivo_id,'desconto',desconto,'motivo_desconto',motivo_desconto,'valor_cobrar',valor_liquido));
 end loop;
 -- BV (nov/2026): o Comercial indica quem recebe e quanto; aqui o Financeiro aprova (com desconto, ex.: avarias) ou não.
 select * into bc from fin_bv_comissoes where pedido_id=p.id for update;
 bvd:=nullif(btrim(coalesce(p_bv->>'decisao','')),'');
 if bvd is not null and bvd not in ('aprovar','reprovar') then raise exception 'Decisão do BV inválida'; end if;
 if p_bv ? 'desconto' and jsonb_typeof(p_bv->'desconto') is distinct from 'number' then raise exception 'Desconto do BV inválido'; end if;
 bv_desc:=coalesce((p_bv->>'desconto')::numeric,0); bv_motivo:=btrim(coalesce(p_bv->>'motivo',''));
 if bc.pedido_id is not null and bc.ativo and coalesce(bc.valor,0)>0 and coalesce(bc.aprovacao,'pendente')='pendente' then
  if bv_desc::text in ('NaN','Infinity','-Infinity') or bv_desc<0 or bv_desc<>round(bv_desc,2) or bv_desc>bc.valor then raise exception 'O desconto do BV deve ficar entre zero e o valor do BV'; end if;
  if p_confirmar and bvd is null then raise exception 'Decida se o BV deste pedido será aprovado'; end if;
  if p_confirmar and bvd='aprovar' and bv_desc>0 and bv_motivo='' then raise exception 'Informe o motivo do desconto no BV'; end if;
  if p_confirmar and bvd='reprovar' and bv_motivo='' then raise exception 'Informe o motivo para não aprovar o BV'; end if;
 end if;
 if p_bv ? 'compensar' and jsonb_typeof(p_bv->'compensar') is distinct from 'boolean' then raise exception 'Compensacao do BV invalida'; end if;
 bv_compensar:=coalesce((p_bv->>'compensar')::boolean,false);
 if bv_compensar and bvd='aprovar' and bc.pedido_id is not null and bc.ativo and coalesce(bc.aprovacao,'pendente')='pendente' then
  if bv_desc>cob then raise exception 'O abatimento do BV nao pode superar as ocorrencias aprovadas'; end if;
  bv_compensado:=bv_desc;
  cob:=cob-bv_compensado;
 end if;
 bv_salvo:=jsonb_build_object('decisao',bvd,'desconto',bv_desc,'motivo',bv_motivo,'compensar',bv_compensar,'compensado',bv_compensado);
 if p_confirmar then
  if not (b->>'entrega_confirmada')::boolean or not (b->>'coleta_confirmada')::boolean then raise exception 'Confirme a entrega e a coleta antes de finalizar'; end if;
  if coalesce(p.status_comercial,'') not in ('aprovado','enviado','finalizado') or p.status='cancelado' then raise exception 'O pedido precisa estar aprovado'; end if;
  if cre>0 then
   credito_id:=fin_cliente_registrar_credito(p_empresa,p.cliente_id,'ajuste',cre,(now() at time zone 'America/Sao_Paulo')::date,
    'Posição final do pedido #'||p.numero_pedido||': locação dos itens não entregues.');
  end if;
  if cob>0 then
   insert into fin_receber(empresa_id,origem,pedido_id,pedido_numero,cliente_id,cliente_nome,componente,descricao,vencimento,competencia,valor,observacoes,criado_por)
    values(p_empresa,'manual',p.id,p.numero_pedido,p.cliente_id,p.cliente_nome,'outro','Avarias e desaparecimentos — pedido #'||p.numero_pedido,
     (now() at time zone 'America/Sao_Paulo')::date,(now() at time zone 'America/Sao_Paulo')::date,cob,'Posição final: ocorrências confirmadas no evento.',auth.uid()) returning id into receber_id;
  end if;
 end if;
 if p_confirmar and bc.pedido_id is not null and bc.ativo and coalesce(bc.valor,0)>0 and coalesce(bc.aprovacao,'pendente')='pendente' then
  if bvd='aprovar' then
   bv_aprov:=round(bc.valor-bv_desc,2);
   insert into fin_categorias(empresa_id, nome, tipo, chave, ordem) values (p_empresa, 'Comissões de decoradores (BV)', 'saida', 'bv_decoradores', 90)
     on conflict (empresa_id, chave) where chave is not null do nothing;
   select id into bv_cat from fin_categorias where empresa_id=p_empresa and chave='bv_decoradores';
   select count(*) into bv_n from fin_bv_partes where pedido_id=p.id and ativo and valor>0;
   for pt in select x.*, ce.nome_razao nome from fin_bv_partes x join clientes_empresas ce on ce.id=x.cliente_id
              where x.pedido_id=p.id and x.ativo and x.valor>0 order by x.valor, x.cliente_id loop
    bv_i:=bv_i+1;
    bv_parte:=case when bv_i=bv_n then bv_aprov-bv_dist else round(pt.valor*bv_aprov/bc.valor,2) end;
    bv_dist:=bv_dist+bv_parte; bv_tit:=null;
    if bv_parte>0 then
     insert into fin_pagar(empresa_id, origem, origem_id, fornecedor_id, fornecedor_nome, descricao, documento, emissao, competencia, vencimento, valor, categoria_id, observacoes)
     values (p_empresa, 'bv', p.id, pt.cliente_id, pt.nome, 'BV · Pedido '||p.numero_pedido, p.numero_pedido,
       (now() at time zone 'America/Sao_Paulo')::date, p.data_evento, (now() at time zone 'America/Sao_Paulo')::date, bv_parte, bv_cat,
       pt.percentual||'% sobre a locação · aprovado na Posição final'||case when bv_desc>0 then ' (desconto de '||fin_brl_txt(bv_desc)||' no BV: '||bv_motivo||')' else '' end)
     returning id into bv_tit;
    end if;
    update fin_bv_partes set pagar_id=bv_tit, updated_at=now() where pedido_id=p.id and cliente_id=pt.cliente_id;
   end loop;
   update fin_bv_comissoes set aprovacao='aprovado', desconto=bv_desc, valor_aprovado=bv_aprov, aprovacao_motivo=nullif(bv_motivo,''),
     aprovado_por=auth.uid(), aprovado_em=now(), pagar_id=(select pagar_id from fin_bv_partes where pedido_id=p.id and cliente_id=bc.cliente_id), updated_at=now()
    where pedido_id=p.id;
  else
   update fin_bv_comissoes set aprovacao='reprovado', desconto=0, valor_aprovado=0, aprovacao_motivo=bv_motivo, aprovado_por=auth.uid(), aprovado_em=now(), updated_at=now() where pedido_id=p.id;
  end if;
  perform fin_auditar(p_empresa,'fin_bv_comissoes',p.id,'posicao_final',to_jsonb(bc),bv_salvo,'BV decidido na Posição final');
 end if;
 insert into fin_posicoes_finais(pedido_id,empresa_id,versao,status,fonte,itens,credito,cobranca,credito_id,receber_id,atualizado_por,confirmado_em,bv)
 values(p.id,p_empresa,coalesce(f.versao,0)+1,case when p_confirmar then 'confirmado' else 'rascunho' end,p_fonte,itens,cre,cob,credito_id,receber_id,auth.uid(),case when p_confirmar then now() end,bv_salvo)
 on conflict(pedido_id) do update set versao=excluded.versao,status=excluded.status,fonte=excluded.fonte,itens=excluded.itens,credito=excluded.credito,cobranca=excluded.cobranca,
  credito_id=excluded.credito_id,receber_id=excluded.receber_id,atualizado_em=now(),atualizado_por=auth.uid(),confirmado_em=excluded.confirmado_em,bv=excluded.bv;
 perform fin_auditar(p_empresa,'fin_posicoes_finais',p.id,case when p_confirmar then 'confirmar' else 'rascunho' end,to_jsonb(f),
  jsonb_build_object('itens',itens,'credito',cre,'cobranca',cob,'credito_id',credito_id,'receber_id',receber_id),'Posição final do pedido');
 return fin_posicao_final_base(p_empresa,p.id);
end $function$;

-- RPC especifica: clientes antigos preservam seu contrato; a nova tela falha antes de gravar
-- se esta migracao ainda nao estiver instalada, em vez de ignorar a compensacao.
create or replace function public.fin_posicao_final_salvar_com_bv(p_empresa uuid,p_pedido uuid,p_fonte text,p_versao integer,p_decisoes jsonb,p_confirmar boolean default false,p_bv jsonb default null)
returns jsonb language sql security definer set search_path=public as $$
 select public.fin_posicao_final_salvar(p_empresa,p_pedido,p_fonte,p_versao,p_decisoes,p_confirmar,p_bv);
$$;
revoke all on function public.fin_posicao_final_salvar_com_bv(uuid,uuid,text,integer,jsonb,boolean,jsonb) from public,anon;
grant execute on function public.fin_posicao_final_salvar_com_bv(uuid,uuid,text,integer,jsonb,boolean,jsonb) to authenticated;

revoke all on function public.fin_posicao_final_salvar_antes_fluxo(uuid,uuid,text,integer,jsonb,boolean,jsonb) from public,anon,authenticated;
