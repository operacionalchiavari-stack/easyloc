-- Central de Pedidos em blocos: lista básica de TODOS os pedidos da empresa (pesquisar, contar, ordenar), conferindo a
-- permissão uma vez só. Pela tabela, as regras de acesso rodam linha a linha (~3 ms cada). Mesma regra de funcionario_acesso_select.
create or replace function public.central_pedidos_indice(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not seguranca_2fa_ok() or not eh_membro_empresa(p_empresa)
     or not (funcionario_tabela_permitida(p_empresa, 'separacoes_pedidos', 'visualizar') or operacao_pode_ler_pedidos(p_empresa)) then
    raise exception 'Você não tem permissão para ver os pedidos.' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.data_hora desc nulls first, x.id), '[]'::jsonb) from (
    select id, numero_pedido, pedido_origem_id, cliente_id, cliente_nome, contato_cliente, tipo_evento, local_id, local_nome,
           data_hora, criado_em, data_evento, data_evento_fim, data_entrega, data_coleta, valor_total, status, status_comercial,
           pre_reserva_ate, encerrado_operacional_em, observacoes->>'equipe_nome' as equipe_nome,
           observacoes->>'projeto_catalogo_id' as projeto_catalogo_id
      from separacoes_pedidos where empresa_id = p_empresa) x);
end $$;
revoke all on function public.central_pedidos_indice(uuid) from public, anon;
grant execute on function public.central_pedidos_indice(uuid) to authenticated;
