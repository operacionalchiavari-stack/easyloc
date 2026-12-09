-- Parcela unica da posicao final, com vencimento escolhido e historico das fontes preservado.
create or replace function public.fin_posicao_final_salvar_unificada(p_empresa uuid,p_pedido uuid,p_fonte text,p_versao integer,p_decisoes jsonb,p_confirmar boolean default false,p_bv jsonb default null,p_vencimento date default null)
returns jsonb language plpgsql security definer set search_path=public as $function$
declare
 b jsonb; resultado jsonb; ids uuid[]; pedidos uuid[]; fontes jsonb:='[]'; alterados jsonb:='[]';
 p separacoes_pedidos%rowtype; r fin_receber%rowtype; modelo fin_receber%rowtype;
 credito_id uuid; credito_restante numeric:=0; aplicar numeric; total numeric:=0; novo_id uuid;
 rateio_novo jsonb; meta jsonb; motivo text; comp_id uuid;
begin
 if not eh_membro_empresa(p_empresa) or not fin_pode(p_empresa,'financeiro.contas_receber.editar') or not fin_pode(p_empresa,'financeiro.contas_pagar.editar') then
  raise exception 'Sem permissao para salvar a posicao final' using errcode='42501';
 end if;
 if p_bv is not null and jsonb_typeof(p_bv) not in ('object','null') then raise exception 'BV invalido'; end if;
 p_bv:=nullif(p_bv,'null'::jsonb);
 perform pg_advisory_xact_lock(hashtextextended(p_empresa::text,0));
 b:=public.fin_posicao_final_base(p_empresa,p_pedido);
 select array_agg((t->>'id')::uuid) into ids from jsonb_array_elements(b->'titulos') t;
 perform 1 from fin_receber where empresa_id=p_empresa and id=any(ids) order by id for update;
 resultado:=public.fin_posicao_final_salvar_abater_saldos(p_empresa,p_pedido,p_fonte,p_versao,p_decisoes,p_confirmar,p_bv);
 if not p_confirmar then
  update fin_posicoes_finais set bv=coalesce(bv,'{}')||jsonb_build_object('vencimento_receber',p_vencimento) where empresa_id=p_empresa and pedido_id=p_pedido;
  return public.fin_posicao_final_base(p_empresa,p_pedido);
 end if;
 select * into strict p from separacoes_pedidos where empresa_id=p_empresa and id=p_pedido for update;
 select array_agg((t->>'id')::uuid) into ids from jsonb_array_elements(resultado->'titulos') t;
 select array_agg(distinct v) into pedidos from (select p_pedido v union all select (x->>'id')::uuid from jsonb_array_elements(coalesce(resultado->'pedido'->'extras','[]')) x) g;
 credito_id:=nullif(resultado->'salvo'->>'credito_id','')::uuid;
 select coalesce(aberto,0) into credito_restante from fin_pagar where empresa_id=p_empresa and id=credito_id and status<>'cancelado' for update;
 credito_restante:=coalesce(credito_restante,0);
 -- Aplica somente o credito aprovado neste fechamento, sem consumir creditos de outros pedidos.
 for r in select * from fin_receber where empresa_id=p_empresa and id=any(ids) and status<>'cancelado' and aberto>0 order by (id=nullif(resultado->'salvo'->>'receber_id','')::uuid) nulls first,vencimento,id for update
 loop
  exit when credito_restante<=0;
  aplicar:=least(credito_restante,r.aberto);
  comp_id:=public.fin_credito_compensar(p_empresa,gen_random_uuid(),credito_id,r.id,aplicar,'Credito aprovado aplicado na posicao final do pedido');
  credito_restante:=credito_restante-aplicar;
 end loop;
 select coalesce(sum(aberto),0) into total from fin_receber where empresa_id=p_empresa and id=any(ids) and status<>'cancelado';
 if total>0 and p_vencimento is null then raise exception 'Informe o vencimento da parcela unificada'; end if;
 select * into modelo from fin_receber where empresa_id=p_empresa and id=any(ids) and conta_id is not null order by (pedido_id=p_pedido) desc,(origem='pedido') desc,created_at,id limit 1;
 -- Rateio da nova parcela mantem a classificacao das fontes para a DRE.
 if total>0 then
  with partes as (
   select coalesce(x->>'componente',fr.componente) componente,coalesce(nullif(x->>'categoria_id','')::uuid,fr.categoria_id) categoria,
    sum(fr.aberto*coalesce((x->>'fator')::numeric,1)) valor
   from fin_receber fr cross join lateral jsonb_array_elements(case when jsonb_typeof(fr.rateio)='array' and jsonb_array_length(fr.rateio)>0 then fr.rateio else '[{"fator":1}]'::jsonb end) x
   where fr.empresa_id=p_empresa and fr.id=any(ids) and fr.status<>'cancelado' and fr.aberto>0 group by 1,2
  ) select jsonb_agg(jsonb_build_object('componente',componente,'categoria_id',categoria,'fator',valor/total) order by componente,categoria) into rateio_novo from partes;
  insert into fin_receber(empresa_id,origem,grupo,pedido_id,pedido_numero,componente,cliente_id,cliente_nome,documento,descricao,emissao,competencia,vencimento,valor,parcela,parcelas,conta_id,conta_manual,categoria_id,centro_custo_id,rateio,observacoes,criado_por)
   values(p_empresa,'manual',p.id,p.id,p.numero_pedido,'outro',p.cliente_id,p.cliente_nome,p.numero_pedido,
    'Posicao final - Pedido '||p.numero_pedido||' - saldo e ocorrencias',(now() at time zone 'America/Sao_Paulo')::date,coalesce(p.data_evento,p_vencimento),p_vencimento,total,1,1,modelo.conta_id,coalesce(modelo.conta_manual,false),modelo.categoria_id,modelo.centro_custo_id,rateio_novo,'Parcela unica: saldo do pedido e ocorrencias, apos creditos e abatimentos aprovados.',auth.uid()) returning id into novo_id;
 end if;
 motivo:='Saldo transferido para a parcela unica da posicao final'||coalesce(' ('||novo_id::text||')','');
 for r in select * from fin_receber where empresa_id=p_empresa and id=any(ids) and status<>'cancelado' and aberto>0 order by id for update
 loop
  if r.cliente_id is distinct from p.cliente_id then raise exception 'Nao e possivel unificar dividas de clientes diferentes'; end if;
  fontes:=fontes||jsonb_build_array(to_jsonb(r));
  if r.recebido+r.compensado>0 then
   update fin_receber set valor=r.recebido+r.compensado,status='recebido',observacoes=concat_ws(E'\n',observacoes,motivo) where id=r.id;
  else
   update fin_receber set status='cancelado',cancelado_em=now(),cancelado_por=auth.uid(),cancelamento_motivo=motivo where id=r.id;
  end if;
  alterados:=alterados||jsonb_build_array(jsonb_build_object('titulo',r.id,'saldo_transferido',r.aberto));
  perform fin_auditar(p_empresa,'fin_receber',r.id,'unificar_saldo',to_jsonb(r),jsonb_build_object('parcela_unificada',novo_id,'saldo_transferido',r.aberto),motivo);
 end loop;
 meta:=jsonb_build_object('realizada',true,'titulo_id',novo_id,'valor',total,'vencimento',p_vencimento,'pedidos',to_jsonb(pedidos),'fontes',fontes,'transferencias',alterados);
 update fin_posicoes_finais set bv=coalesce(bv,'{}')||jsonb_build_object('vencimento_receber',p_vencimento,'unificacao',meta) where empresa_id=p_empresa and pedido_id=p_pedido;
 perform fin_auditar(p_empresa,'fin_posicoes_finais',p_pedido,'unificar_receber',null,meta,'Saldo do pedido e ocorrencias reunidos em uma unica parcela');
 return public.fin_posicao_final_base(p_empresa,p_pedido);
end $function$;
revoke all on function public.fin_posicao_final_salvar_unificada(uuid,uuid,text,integer,jsonb,boolean,jsonb,date) from public,anon;
grant execute on function public.fin_posicao_final_salvar_unificada(uuid,uuid,text,integer,jsonb,boolean,jsonb,date) to authenticated;

-- A sincronizacao do pedido nao pode recriar as parcelas ja substituidas pelo fechamento.
do $copy$
declare fonte text; copia text;
begin
 if to_regprocedure('public.fin_sincronizar_pedido_antes_posicao_unificada(uuid)') is not null then raise exception 'A copia da sincronizacao ja existe'; end if;
 select pg_get_functiondef('public.fin_sincronizar_pedido(uuid)'::regprocedure) into fonte;
 copia:=replace(fonte,'CREATE OR REPLACE FUNCTION public.fin_sincronizar_pedido(', 'CREATE OR REPLACE FUNCTION public.fin_sincronizar_pedido_antes_posicao_unificada(');
 if copia=fonte then raise exception 'Definicao da sincronizacao inesperada'; end if;
 execute copia;
end $copy$;
revoke all on function public.fin_sincronizar_pedido_antes_posicao_unificada(uuid) from public,anon,authenticated;
create or replace function public.fin_sincronizar_pedido(p_pedido uuid) returns integer language plpgsql security definer set search_path=public as $function$
begin
 if exists(select 1 from fin_posicoes_finais where status='confirmado' and bv->'unificacao'->>'realizada'='true' and bv->'unificacao'->'pedidos' ? p_pedido::text) then return 0; end if;
 return public.fin_sincronizar_pedido_antes_posicao_unificada(p_pedido);
end $function$;
revoke all on function public.fin_sincronizar_pedido(uuid) from public,anon,authenticated;
