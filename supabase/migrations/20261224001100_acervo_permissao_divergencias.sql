-- Gestão do acervo: contagem geral e resolver divergências tinham de usar "Editar itens" (o cadastro de itens).
-- Permissão própria; quem já tinha "Editar itens" recebe a nova (ninguém perde acesso).
insert into public.permissoes_catalogo(chave,modulo,submodulo,acao,descricao,sensivel,ordem)
values ('estoque.acervo.divergencias','Estoque','Gestão do acervo','editar','Fazer a contagem geral e resolver divergências de contagem (confirmar perdas dá baixa no estoque)',false,3016)
on conflict (chave) do nothing;
insert into public.permissoes_usuario(empresa_id,usuario_id,permissao_chave,permitido,origem)
select empresa_id,usuario_id,'estoque.acervo.divergencias',permitido,'organizacao_modulos' from public.permissoes_usuario pu
 where permissao_chave='estoque.itens.editar'
   and not exists(select 1 from public.permissoes_usuario x where x.empresa_id=pu.empresa_id and x.usuario_id=pu.usuario_id and x.permissao_chave='estoque.acervo.divergencias');
insert into public.permissoes_perfil(empresa_id,perfil_id,permissao_chave,permitido)
select empresa_id,perfil_id,'estoque.acervo.divergencias',permitido from public.permissoes_perfil pp
 where permissao_chave='estoque.itens.editar'
   and not exists(select 1 from public.permissoes_perfil x where x.empresa_id=pp.empresa_id and x.perfil_id=pp.perfil_id and x.permissao_chave='estoque.acervo.divergencias');

create or replace function public.acervo_pode_divergencias(p_empresa uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select operacao_pode(p_empresa,'estoque.acervo.divergencias') or operacao_pode(p_empresa,'estoque.itens.editar')
$$;
revoke all on function public.acervo_pode_divergencias(uuid) from public, anon;
grant execute on function public.acervo_pode_divergencias(uuid) to authenticated;

do $$
declare f text; d text;
begin
  foreach f in array array['acervo_contagem_registrar','acervo_divergencia_fechar'] loop
    select pg_get_functiondef(('public.'||f)::regproc) into d;
    d := replace(d, $x$operacao_pode(p_empresa, 'estoque.itens.editar')$x$, $x$acervo_pode_divergencias(p_empresa)$x$);
    if d not like '%acervo_pode_divergencias%' then raise exception '% sem o trecho', f; end if;
    execute d;
  end loop;
  -- a tela sabe se mostra os botões
  select pg_get_functiondef('public.acervo_divergencias'::regproc) into d;
  d := replace(d, $x$'bloqueia', coalesce($x$, $x$'pode', acervo_pode_divergencias(p_empresa), 'bloqueia', coalesce($x$);
  if d not like '%''pode''%' then raise exception 'acervo_divergencias sem o trecho'; end if;
  execute d;
end $$;
