-- Serviço cotado usa o pedido de compra como fonte financeira; o atendimento confirma a execução.
begin;
-- A contratação direta de serviço também respeita o fechamento cadastrado do fornecedor.
do $$ declare d text; nome text; begin
  foreach nome in array array['fin_pagar_fechamento_trg','fornecedores_fechamento_trg'] loop
    d:=pg_get_functiondef(('public.'||nome||'()')::regprocedure);
    d:=replace(d,'origem in (''compra'',''frete'',''sublocacao'',''uber'')','origem in (''compra'',''frete'',''sublocacao'',''uber'',''manutencao_predial'')');
    d:=replace(d,'origem in (''compra'',''frete'',''uber'',''sublocacao'')','origem in (''compra'',''frete'',''uber'',''sublocacao'',''manutencao_predial'')');
    execute d;
  end loop;
end $$;

create or replace function public.compras_servico_pedidos(p_empresa uuid,p_solicitacao uuid)
returns setof public.compras_registros language sql stable security definer set search_path=public as $$
  select o.* from compras_registros o where o.empresa_id=p_empresa and o.tipo='pedido' and o.status<>'cancelado'
    and exists(select 1 from jsonb_array_elements(coalesce(o.dados->'items','[]')) i
      cross join lateral jsonb_array_elements(coalesce(i->'need_allocations',i->'allocations','[]')) a
      join compras_registros n on n.id=(a->>'purchase_request_id')::uuid and n.empresa_id=p_empresa and n.tipo='necessidade'
      where n.dados->>'predial_id'=p_solicitacao::text);
$$;
create or replace function public.compras_pedido_servicos(p_empresa uuid,p_pedido uuid)
returns setof public.manutencao_predial_solicitacoes language sql stable security definer set search_path=public as $$
  select s.* from manutencao_predial_solicitacoes s where s.empresa_id=p_empresa and exists(
    select 1 from compras_registros o cross join lateral jsonb_array_elements(coalesce(o.dados->'items','[]')) i
      cross join lateral jsonb_array_elements(coalesce(i->'need_allocations',i->'allocations','[]')) a
      join compras_registros n on n.id=(a->>'purchase_request_id')::uuid and n.empresa_id=p_empresa and n.tipo='necessidade'
    where o.id=p_pedido and o.empresa_id=p_empresa and o.tipo='pedido' and n.dados->>'predial_id'=s.id::text);
$$;

create or replace function public.compras_servico_pedido_inserir() returns trigger
language plpgsql security definer set search_path=public as $$
declare s manutencao_predial_solicitacoes;
begin
  if new.tipo<>'pedido' then return new; end if;
  for s in select * from compras_pedido_servicos(new.empresa_id,new.id) loop
    select * into s from manutencao_predial_solicitacoes where id=s.id for update;
    if exists(select 1 from fin_pagar where empresa_id=new.empresa_id and origem='manutencao_predial' and origem_id=s.id and status<>'cancelado') then
      raise exception 'Este serviço já foi contratado no atendimento. Ajuste a contratação direta antes de gerar outro pedido.';
    end if;
    if s.status in ('cancelada','concluida') or s.execucao_tipo='interna' then raise exception 'Serviço indisponível para contratação por pedido.'; end if;
    update manutencao_predial_solicitacoes set execucao_tipo='externa',fornecedor_id=nullif(new.dados->>'fornecedor_id','')::uuid where id=s.id;
  end loop;
  return new;
end $$;
drop trigger if exists compras_servico_pedido_inserir on public.compras_registros;
create trigger compras_servico_pedido_inserir after insert on public.compras_registros for each row execute function public.compras_servico_pedido_inserir();

create or replace function public.compras_servico_proteger_pagamento() returns trigger
language plpgsql security definer set search_path=public as $$
declare s manutencao_predial_solicitacoes; confirmado boolean:=true; tem boolean:=false;
begin
  if new.origem='compra' then
    for s in select * from compras_pedido_servicos(new.empresa_id,new.origem_id) loop
      select * into s from manutencao_predial_solicitacoes where id=s.id for update;
      tem:=true;
      if exists(select 1 from fin_pagar where empresa_id=new.empresa_id and origem='manutencao_predial' and origem_id=s.id and status<>'cancelado') then
        raise exception 'Este serviço já tem conta no atendimento. Não é possível cobrar também pelo pedido.';
      end if;
      confirmado:=confirmado and s.confirmado_em is not null and s.status='concluida';
    end loop;
    if tem then
      new.manutencao_confirmada:=confirmado;
      if new.pago>coalesce(case when tg_op='UPDATE' then old.pago else 0 end,0) and not confirmado then
        raise exception 'Pagamento bloqueado: confirme o serviço em Compras → Serviços.';
      end if;
    end if;
  elsif new.origem='manutencao_predial' and tg_op='INSERT' and new.status<>'cancelado' then
    perform 1 from manutencao_predial_solicitacoes where id=new.origem_id and empresa_id=new.empresa_id for update;
    if exists(select 1 from compras_servico_pedidos(new.empresa_id,new.origem_id)) then
      raise exception 'Este serviço tem pedido de compra. Registre o pagamento no pedido para não duplicar a cobrança.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists compras_servico_proteger_pagamento on public.fin_pagar;
create trigger compras_servico_proteger_pagamento before insert or update on public.fin_pagar for each row execute function public.compras_servico_proteger_pagamento();

-- Atualizações operacionais continuam no atendimento, sem criar um segundo financeiro.
do $$ begin
  if to_regprocedure('public.manutencao_predial_operar_compras_base(uuid,text,jsonb)') is null then
    alter function public.manutencao_predial_operar(uuid,text,jsonb) rename to manutencao_predial_operar_compras_base;
  end if;
end $$;
create or replace function public.manutencao_predial_operar(p_empresa uuid,p_acao text,p_dados jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public as $$
declare resultado jsonb; r manutencao_predial_solicitacoes; pedidos jsonb;
begin
  if p_acao in ('consultar','atualizar','confirmar') then
    resultado:=manutencao_predial_operar_compras_base(p_empresa,'consultar',p_dados);
    select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'numero',o.numero)),'[]') into pedidos
      from compras_servico_pedidos(p_empresa,(p_dados->>'id')::uuid) o;
    if jsonb_array_length(pedidos)>0 and p_acao='atualizar' then
      if not coalesce((resultado->>'gerenciar')::boolean,false) then raise exception 'Sem permissão para gerenciar manutenção'; end if;
      select * into r from manutencao_predial_solicitacoes where id=(p_dados->>'id')::uuid and empresa_id=p_empresa for update;
      if r.updated_at is distinct from nullif(p_dados->>'updated_at','')::timestamptz then raise exception 'Esta solicitação foi alterada. Atualize a tela.'; end if;
      if r.confirmado_em is not null then raise exception 'Serviço já confirmado.'; end if;
      if p_dados->>'status' in ('cancelada','concluida') then raise exception 'Cancele o pedido de compra ou use Confirmar serviço para concluir.'; end if;
      if p_dados->>'execucao_tipo'='interna' then raise exception 'Este serviço já tem pedido externo. Cancele o pedido antes de mudar a execução.'; end if;
      resultado:=manutencao_predial_operar_base(p_empresa,'atualizar',p_dados-'fornecedor_id'-'valor'-'parcelas'-'forma_pagamento'-'condicao_pagamento'-'execucao_tipo');
      return resultado||jsonb_build_object('compras_vinculadas',pedidos);
    end if;
    if p_acao='consultar' then return resultado||jsonb_build_object('compras_vinculadas',pedidos); end if;
  end if;
  return manutencao_predial_operar_compras_base(p_empresa,p_acao,p_dados);
end $$;
revoke all on function public.manutencao_predial_operar_compras_base(uuid,text,jsonb) from public,anon,authenticated;
revoke all on function public.manutencao_predial_operar(uuid,text,jsonb) from public,anon;
grant execute on function public.manutencao_predial_operar(uuid,text,jsonb) to authenticated;

create or replace function public.compras_servico_confirmado() returns trigger
language plpgsql security definer set search_path=public as $$
declare o compras_registros; itens jsonb;
begin
  if new.confirmado_em is not distinct from old.confirmado_em and new.status is not distinct from old.status then return new; end if;
  for o in select * from compras_servico_pedidos(new.empresa_id,new.id) loop
    update fin_pagar set manutencao_confirmada=manutencao_confirmada where empresa_id=new.empresa_id and origem='compra' and origem_id=o.id and status<>'cancelado';
    if not exists(select 1 from compras_pedido_servicos(new.empresa_id,o.id) s where s.confirmado_em is null or s.status<>'concluida') then
      select jsonb_agg(i||jsonb_build_object('quantidade_recebida',i->'quantidade')) into itens from jsonb_array_elements(o.dados->'items')i;
      update compras_registros set status='recebido',dados=dados||jsonb_build_object('items',itens,'percentual_recebido',100),updated_at=clock_timestamp() where id=o.id;
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists compras_servico_confirmado on public.manutencao_predial_solicitacoes;
create trigger compras_servico_confirmado after update of confirmado_em,status on public.manutencao_predial_solicitacoes for each row execute function public.compras_servico_confirmado();

revoke all on function public.compras_servico_pedidos(uuid,uuid),public.compras_pedido_servicos(uuid,uuid),
  public.compras_servico_pedido_inserir(),public.compras_servico_proteger_pagamento(),public.compras_servico_confirmado() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
