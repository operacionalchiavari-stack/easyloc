-- Painel Logístico pedia o volume de cada pedido numa chamada (28 chamadas ao abrir). Esta devolve todos de uma vez,
-- com a mesma conta de operacao_volume_pedido: {"<pedido>": {"m3":..,"pecas":..}}.
create or replace function public.operacao_volume_pedidos(p_pedidos uuid[], p_grupo boolean default false)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(p.id, public.operacao_volume_pedido(p.id, p_grupo)), '{}'::jsonb)
    from separacoes_pedidos p
   where p.id = any(coalesce(p_pedidos, '{}'))
     and (auth.uid() is null or public.eh_membro_empresa(p.empresa_id));
$$;
revoke all on function public.operacao_volume_pedidos(uuid[], boolean) from public, anon;
grant execute on function public.operacao_volume_pedidos(uuid[], boolean) to authenticated, service_role;
