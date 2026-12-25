-- 25/12/2026: o "% pago" da Central considera os descontos e abatimentos dados no pedido (BV descontado,
-- crédito / saldo do cliente). As contas a receber já nascem com o abatimento; o valor do pedido, não.
create or replace function public.fin_num_br(p jsonb)
returns numeric language sql immutable as $$
  select case
    when p is null or jsonb_typeof(p) = 'null' then 0
    when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric
    else coalesce(nullif(regexp_replace(
           case when (p #>> '{}') like '%,%' then replace(replace(p #>> '{}', '.', ''), ',', '.') else p #>> '{}' end,
           '[^0-9.\-]', '', 'g'), '')::numeric, 0)
  end
$$;

create or replace function public.pedido_abatido(p_obs jsonb)
returns numeric language sql immutable as $$
  select round(greatest(0,
      public.fin_num_br(p_obs->'pagamento_config'->'descontoBvPedido')
    + public.fin_num_br(p_obs->'pagamento_config'->'descontoBV')
    + public.fin_num_br(p_obs->'pagamento_config'->'abatidoBV')
    + public.fin_num_br(p_obs->'pagamento_config'->'creditoCliente')), 2)
$$;

drop function if exists public.pedidos_recebimentos(uuid, uuid[]);
create function public.pedidos_recebimentos(p_empresa uuid, p_pedidos uuid[])
 returns table(pedido_id uuid, devido numeric, recebido numeric, proximo date, titulos integer, abatido numeric)
 language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not public.eh_membro_empresa(p_empresa) or not (public.operacao_pode(p_empresa, 'comercial.pedidos.visualizar') or public.operacao_pode(p_empresa, 'financeiro.fluxo.visualizar')) then
    raise exception 'Sem permissão';
  end if;
  return query
    select r.pedido_id, sum(r.valor)::numeric, sum(greatest(r.valor - coalesce(r.aberto, 0), 0))::numeric,
           min(r.vencimento) filter (where coalesce(r.aberto, 0) > 0.004)::date, count(*)::int,
           max(public.pedido_abatido(p.observacoes))::numeric
      from fin_receber r
      left join separacoes_pedidos p on p.id = r.pedido_id
     where r.empresa_id = p_empresa and r.pedido_id = any(p_pedidos) and coalesce(r.status, '') <> 'cancelado'
     group by r.pedido_id;
end $function$;
grant execute on function public.pedidos_recebimentos(uuid, uuid[]) to authenticated;
revoke execute on function public.pedidos_recebimentos(uuid, uuid[]) from anon;
