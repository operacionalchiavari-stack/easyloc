-- 26/12/2026: materiais do Almoxarifado ligados aos itens (produto de limpeza, tinta, ferramenta…) aparecem na
-- conferência e na lista impressa do carregamento, como "Materiais para a montagem". Só leitura.
create or replace function public.pedido_materiais_montagem(p_pedido uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare e uuid;
begin
  select empresa_id into e from separacoes_pedidos where id = p_pedido;
  if e is null then return '[]'::jsonb; end if;
  if not (public.eh_membro_empresa(e) and (public.operacao_pode_expedir(e)
     or public.funcionario_tabela_permitida(e, 'separacoes_pedidos', 'visualizar')
     or public.funcionario_pode(e, auth.uid(), 'estoque.almoxarifado.visualizar'))) then
    raise exception 'Sem acesso a este pedido.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('material_id', w.id, 'codigo', w.codigo, 'nome', w.nome, 'unidade', w.unidade,
             'foto_url', w.foto_url, 'volta', w.volta_evento, 'necessario', coalesce(n.necessario, 0),
             'separado', coalesce(m.separado, 0)) order by w.nome)
      from public.almox_evento_necessidade(e) n
      join warehouse_materials w on w.id = n.material_id
      left join pedido_almox_materiais m on m.pedido_id = n.pedido_id and m.material_id = n.material_id
     where n.pedido_id = p_pedido), '[]'::jsonb);
end $$;
revoke all on function public.pedido_materiais_montagem(uuid) from public, anon;
grant execute on function public.pedido_materiais_montagem(uuid) to authenticated, service_role;
