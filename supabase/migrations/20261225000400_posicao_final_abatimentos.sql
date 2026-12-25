-- 25/12/2026: descontos e abatimentos do pedido (BV descontado, crédito / saldo do cliente) para a Posição final,
-- conferindo a permissão do Financeiro (quem é só do Financeiro não lê o pedido direto).
create or replace function public.fin_pedido_abatimentos(p_empresa uuid, p_pedido uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare bv numeric := 0; cr numeric := 0; r record;
begin
  if not public.fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão'; end if;
  for r in select observacoes->'pagamento_config' c from separacoes_pedidos
            where empresa_id = p_empresa and (id = p_pedido or pedido_origem_id = p_pedido) loop
    bv := bv + public.fin_num_br(r.c->'descontoBvPedido') + public.fin_num_br(r.c->'descontoBV') + public.fin_num_br(r.c->'abatidoBV');
    cr := cr + public.fin_num_br(r.c->'creditoCliente');
  end loop;
  return jsonb_build_object('bv', round(bv, 2), 'credito', round(cr, 2), 'total', round(bv + cr, 2));
end $$;
grant execute on function public.fin_pedido_abatimentos(uuid, uuid) to authenticated;
revoke execute on function public.fin_pedido_abatimentos(uuid, uuid) from anon;
