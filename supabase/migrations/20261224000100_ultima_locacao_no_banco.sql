-- Conferência geral (24/12/2026): a Central de Pedidos gravava a "última locação" de até 200 clientes e locais a cada
-- abertura, pelo navegador de quem abria (e, para os locais, numa tabela que não existe). Agora é uma conta só no banco,
-- que grava apenas o que mudou. Mesma regra de antes: pedido não cancelado/pausado; data = evento, senão coleta, entrega,
-- ou data do pedido.
create or replace function public.cadastros_ultima_locacao_sincronizar(p_empresa uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_cli int := 0; v_loc int := 0;
begin
  if p_empresa is null or not public.eh_membro_empresa(p_empresa) then
    raise exception 'Sem acesso a esta empresa';
  end if;

  with ult as (
    select cliente_id, max(coalesce(data_evento, data_coleta, data_entrega, data_hora::date)) d
      from separacoes_pedidos
     where empresa_id = p_empresa and cliente_id is not null
       and lower(coalesce(status_comercial, '')) not in ('cancelado', 'cancelada', 'pausado')
     group by cliente_id)
  update clientes_empresas c set ultima_locacao = u.d
    from ult u
   where c.id = u.cliente_id and c.empresa_id = p_empresa and u.d is not null
     and c.ultima_locacao is distinct from u.d;
  get diagnostics v_cli = row_count;

  with ult as (
    select local_id, max(coalesce(data_evento, data_coleta, data_entrega, data_hora::date)) d
      from separacoes_pedidos
     where empresa_id = p_empresa and local_id is not null
       and lower(coalesce(status_comercial, '')) not in ('cancelado', 'cancelada', 'pausado')
     group by local_id)
  update locais_empresas l set ultima_locacao = u.d
    from ult u
   where l.id = u.local_id and l.empresa_id = p_empresa and u.d is not null
     and l.ultima_locacao is distinct from u.d;
  get diagnostics v_loc = row_count;

  return jsonb_build_object('clientes', v_cli, 'locais', v_loc);
end $$;
revoke execute on function public.cadastros_ultima_locacao_sincronizar(uuid) from public, anon;
grant execute on function public.cadastros_ultima_locacao_sincronizar(uuid) to authenticated, service_role;
