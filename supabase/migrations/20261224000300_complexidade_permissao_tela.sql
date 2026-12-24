-- Conferência geral (24/12/2026): o Painel de Complexidade abre pela permissão "geral.complexidade.visualizar"
-- (permissões por módulo, 11/12/2026), mas os dados só vinham para quem tinha a antiga (estoque.insumos.visualizar):
-- a tela abria vazia. Vale qualquer uma das duas.
create or replace function public.complexidade_contextos_tela(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not public.eh_membro_empresa(p_empresa) then raise exception 'Sem acesso'; end if;
  if not (public.operacao_pode(p_empresa, 'geral.complexidade.visualizar')
          or public.operacao_pode(p_empresa, 'estoque.insumos.visualizar')) then
    raise exception 'Sem permissão para ver a complexidade';
  end if;
  return public.complexidade_contextos(p_empresa);
end $$;
revoke all on function public.complexidade_contextos_tela(uuid) from public, anon;
grant execute on function public.complexidade_contextos_tela(uuid) to authenticated;
