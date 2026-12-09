-- Data de pagamento do BV: salva no rascunho e programa o vencimento dos titulos com saldo.
-- Separa a divida do cliente final da comissao do decorador. Nao altera lancamentos existentes.
-- Opcao explicita para utilizar BV na quitacao dos titulos do pedido e das ocorrencias.
-- Mantem o valor bruto do BV e registra compensacoes auditaveis, sem movimento bancario ficticio.
create or replace function public.fin_posicao_final_salvar_abater_saldos(p_empresa uuid,p_pedido uuid,p_fonte text,p_versao integer,p_decisoes jsonb,p_confirmar boolean default false,p_bv jsonb default null)
returns jsonb language plpgsql security definer set search_path=public as $function$
declare
 resultado jsonb; decisao text; usar boolean; bv_salvo jsonb; ids uuid[]; ocorrencia_id uuid;
 aberto numeric:=0; ocorrencias numeric:=0; credito numeric:=0; bv_total numeric:=0;
 abatido numeric:=0; abatido_pedido numeric:=0; abatido_ocorrencias numeric:=0;
 disponivel numeric; aplicar numeric; pt record; titulo record; anterior fin_bv_comissoes%rowtype;
 por_pessoa jsonb:='{}'; composicao jsonb; comp_id uuid; data_bv date;
begin
 if not eh_membro_empresa(p_empresa) or not fin_pode(p_empresa,'financeiro.contas_receber.editar') or not fin_pode(p_empresa,'financeiro.contas_pagar.editar') then
  raise exception 'Sem permissao para salvar a posicao final' using errcode='42501';
 end if;
 if p_bv ? 'utilizar_saldos' and jsonb_typeof(p_bv->'utilizar_saldos') not in ('boolean','null') then raise exception 'Opcao de abatimento invalida'; end if;
 if p_bv->>'data_pagamento' is not null then
  if jsonb_typeof(p_bv->'data_pagamento')<>'string' or (p_bv->>'data_pagamento') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Data de pagamento do BV invalida'; end if;
  data_bv:=(p_bv->>'data_pagamento')::date;
 end if;
 usar:=(p_bv->>'utilizar_saldos')::boolean;
 decisao:=p_bv->>'decisao';
 if p_confirmar and decisao='aprovar' and usar is null then raise exception 'Decida se o BV deve abater os saldos em aberto'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_empresa::text,0));
 select * into anterior from fin_bv_comissoes where pedido_id=p_pedido and empresa_id=p_empresa for update;
 if usar and decisao='aprovar' and anterior.aprovacao is distinct from 'pendente' then raise exception 'O BV ja foi decidido. Abra o pedido novamente'; end if;
 resultado:=public.fin_posicao_final_salvar(p_empresa,p_pedido,p_fonte,p_versao,p_decisoes,p_confirmar,
  (coalesce(p_bv,'{}')-'utilizar_saldos')||jsonb_build_object('desconto',0,'compensar',false));
 bv_salvo:=coalesce(resultado->'salvo'->'bv','{}')||jsonb_build_object('utilizar_saldos',usar,'data_pagamento',data_bv);
 if p_confirmar then
  select array_agg((t->>'id')::uuid) into ids from jsonb_array_elements(resultado->'titulos') t;
  ocorrencia_id:=nullif(resultado->'salvo'->>'receber_id','')::uuid;
  select coalesce(sum(r.aberto),0) into aberto from fin_receber r where r.empresa_id=p_empresa and r.id=any(ids) and r.status<>'cancelado' and r.id is distinct from ocorrencia_id;
  ocorrencias:=coalesce((resultado->'salvo'->>'cobranca')::numeric,0);
  credito:=coalesce((resultado->'salvo'->>'credito')::numeric,0);
  select coalesce(sum(case when aprovacao='aprovado' then coalesce(valor_aprovado,valor) else 0 end),0) into bv_total from fin_bv_comissoes where pedido_id=p_pedido and empresa_id=p_empresa and ativo;
  if usar and decisao='aprovar' then
   for pt in select fp.id,fp.fornecedor_id,fp.aberto from fin_bv_partes bp join fin_pagar fp on fp.id=bp.pagar_id
    where bp.pedido_id=p_pedido and bp.ativo and fp.empresa_id=p_empresa and fp.origem='bv' and fp.origem_id=p_pedido and fp.status<>'cancelado' and fp.aberto>0 order by fp.id for update of fp
   loop
    disponivel:=pt.aberto;
    for titulo in select r.id,r.aberto from fin_receber r where r.empresa_id=p_empresa and r.id=any(ids) and r.cliente_id=pt.fornecedor_id and r.cliente_id is not null and r.status<>'cancelado' and r.aberto>0
     order by (r.id=ocorrencia_id) nulls first,r.vencimento,r.id for update
    loop
     exit when disponivel<=0;
     aplicar:=least(disponivel,titulo.aberto);
     comp_id:=gen_random_uuid();
     insert into fin_compensacoes(id,empresa_id,credito_id,receber_id,valor,criado_por,motivo)
      values(comp_id,p_empresa,pt.id,titulo.id,aplicar,auth.uid(),'BV utilizado para abater saldos do pedido');
     update fin_pagar set compensado=compensado+aplicar where id=pt.id;
     update fin_receber set compensado=compensado+aplicar where id=titulo.id;
     perform fin_auditar(p_empresa,'fin_compensacoes',comp_id,'compensar',null,jsonb_build_object('credito',pt.id,'receber',titulo.id,'valor',aplicar),'BV utilizado para abater saldos do pedido');
     disponivel:=disponivel-aplicar;abatido:=abatido+aplicar;
     if titulo.id=ocorrencia_id then abatido_ocorrencias:=abatido_ocorrencias+aplicar;else abatido_pedido:=abatido_pedido+aplicar;end if;
     por_pessoa:=jsonb_set(por_pessoa,array[pt.fornecedor_id::text],to_jsonb(coalesce((por_pessoa->>pt.fornecedor_id::text)::numeric,0)+aplicar));
    end loop;
   end loop;
  end if;
  if bv_total-abatido>0 then
   if data_bv is null then raise exception 'Informe a data de pagamento do BV'; end if;
   update fin_pagar fp set vencimento=data_bv from fin_bv_partes bp
    where bp.pedido_id=p_pedido and bp.ativo and bp.pagar_id=fp.id and fp.empresa_id=p_empresa and fp.origem='bv' and fp.origem_id=p_pedido and fp.status<>'cancelado' and fp.aberto>0;
   perform fin_auditar(p_empresa,'fin_posicoes_finais',p_pedido,'programar_bv',null,jsonb_build_object('data_pagamento',data_bv,'valor',bv_total-abatido),'Data de pagamento do BV definida no fechamento');
  end if;
  composicao:=jsonb_build_object('aberto',aberto,'cobrancasOriginais',ocorrencias,'abatimento',abatido,'cobrancas',ocorrencias-abatido_ocorrencias,
   'creditos',credito,'bv',bv_total-abatido,'desconto',0,'saldo',aberto+ocorrencias-credito-abatido,'saldoDecorador',bv_total-abatido,'dataPagamento',data_bv,'utilizarSaldos',usar,'pendentes',false,'porPessoa',por_pessoa,'abaterPedido',abatido_pedido,'abaterOcorrencias',abatido_ocorrencias);
  bv_salvo:=bv_salvo||jsonb_build_object('composicao_saldos',composicao);
 end if;
 update fin_posicoes_finais set bv=bv_salvo where empresa_id=p_empresa and pedido_id=p_pedido;
 return public.fin_posicao_final_base(p_empresa,p_pedido);
end $function$;
revoke all on function public.fin_posicao_final_salvar_abater_saldos(uuid,uuid,text,integer,jsonb,boolean,jsonb) from public,anon;
grant execute on function public.fin_posicao_final_salvar_abater_saldos(uuid,uuid,text,integer,jsonb,boolean,jsonb) to authenticated;
