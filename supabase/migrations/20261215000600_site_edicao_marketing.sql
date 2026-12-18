-- O catálogo deixa de ser tela própria e o site vira a vitrine (15/12/2026). O marketing edita direto no site:
-- fotos da entrada (gerais ou de um decorador), capa de cada categoria (geral ou de um decorador), foto de cada estilo,
-- Inspire-se (pastas e fotos, gerais ou de um decorador) e a ordem das categorias e dos itens.

-- Permissão própria, copiada de quem já editava as fotos do site em Parâmetros.
insert into public.permissoes_catalogo(chave,modulo,submodulo,acao,descricao,sensivel,ordem)
values ('geral.site.editar','Geral','Site','editar','Editar o site: fotos, capas, Inspire-se e ordem do acervo',false,1080)
on conflict (chave) do nothing;
insert into public.permissoes_usuario(empresa_id,usuario_id,permissao_chave,permitido,origem)
select empresa_id,usuario_id,'geral.site.editar',permitido,'site_marketing' from public.permissoes_usuario pu
where permissao_chave='configuracoes.empresa.editar' and not exists(select 1 from public.permissoes_usuario x where x.empresa_id=pu.empresa_id and x.usuario_id=pu.usuario_id and x.permissao_chave='geral.site.editar');
insert into public.permissoes_perfil(empresa_id,perfil_id,permissao_chave,permitido)
select empresa_id,perfil_id,'geral.site.editar',permitido from public.permissoes_perfil pp
where permissao_chave='configuracoes.empresa.editar' and not exists(select 1 from public.permissoes_perfil x where x.empresa_id=pp.empresa_id and x.perfil_id=pp.perfil_id and x.permissao_chave='geral.site.editar');

create or replace function public.site_pode_editar(p_empresa uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select auth.uid() is not null and public.eh_membro_empresa(p_empresa)
    and (public.operacao_pode(p_empresa,'geral.site.editar') or public.operacao_pode(p_empresa,'configuracoes.empresa.editar'));
$$;
revoke all on function public.site_pode_editar(uuid) from public, anon;
grant execute on function public.site_pode_editar(uuid) to authenticated;

-- Fotos da entrada de um decorador: quando ele entra no site, vê as dele (sem nenhuma, as gerais).
alter table public.site_entrada_fotos add column if not exists cliente_id uuid references public.clientes_empresas(id) on delete cascade;

-- Capa da categoria escolhida pelo marketing (geral ou de um decorador). Sem capa escolhida, fica a foto automática.
create table if not exists public.site_categoria_capas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  categoria text not null,
  cliente_id uuid references public.clientes_empresas(id) on delete cascade,
  url text not null, path text,
  criado_em timestamptz not null default now()
);
create unique index if not exists site_categoria_capas_unica on public.site_categoria_capas(empresa_id, categoria, coalesce(cliente_id,'00000000-0000-0000-0000-000000000000'::uuid));
alter table public.site_categoria_capas enable row level security;
drop policy if exists site_categoria_capas_ler on public.site_categoria_capas;
create policy site_categoria_capas_ler on public.site_categoria_capas for select using (public.eh_membro_empresa(empresa_id));
drop policy if exists site_categoria_capas_gravar on public.site_categoria_capas;
create policy site_categoria_capas_gravar on public.site_categoria_capas for all using (public.site_pode_editar(empresa_id)) with check (public.site_pode_editar(empresa_id));
drop policy if exists seguranca_2fa on public.site_categoria_capas;
create policy seguranca_2fa on public.site_categoria_capas as restrictive for all using ((select public.seguranca_2fa_ok())) with check ((select public.seguranca_2fa_ok()));

-- Quem grava a entrada e os estilos: quem edita o site (ou, como antes, quem edita os dados da empresa).
drop policy if exists site_entrada_gravar on public.site_entrada_fotos;
create policy site_entrada_gravar on public.site_entrada_fotos for all using (public.site_pode_editar(empresa_id)) with check (public.site_pode_editar(empresa_id));
drop policy if exists site_estilo_gravar on public.site_estilo_fotos;
create policy site_estilo_gravar on public.site_estilo_fotos for all using (public.site_pode_editar(empresa_id)) with check (public.site_pode_editar(empresa_id));

-- Cliente da sessão do site (decorador logado); null sem token ou com token inválido.
create or replace function public.site_cliente_token(p_token text, p_empresa uuid) returns uuid
language plpgsql stable security definer set search_path to 'public','extensions' as $$
declare s jsonb;
begin
  if coalesce(p_token,'') = '' then return null; end if;
  s := public.catalogo_validar_sessao(p_token);
  if not coalesce((s->>'valido')::boolean,false) or (s->>'empresa_id')::uuid is distinct from p_empresa then return null; end if;
  return (s->>'cliente_id')::uuid;
end $$;
revoke all on function public.site_cliente_token(text,uuid) from public, anon, authenticated;

drop function if exists public.site_entrada(uuid);
create or replace function public.site_entrada(p_empresa_id uuid default null, p_token text default null) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare e uuid := public.catalogo_empresa_publica(p_empresa_id); c uuid := public.site_cliente_token(p_token, e); r jsonb;
begin
  if c is not null then
    select jsonb_agg(f.url order by f.ordem, f.criado_em) into r from site_entrada_fotos f where f.empresa_id=e and f.cliente_id=c and f.ativo;
    if r is not null then return r; end if;
  end if;
  return coalesce((select jsonb_agg(f.url order by f.ordem, f.criado_em) from site_entrada_fotos f where f.empresa_id=e and f.cliente_id is null and f.ativo),'[]'::jsonb);
end $$;
grant execute on function public.site_entrada(uuid,text) to anon, authenticated;

drop function if exists public.site_categorias(uuid);
create or replace function public.site_categorias(p_empresa_id uuid default null, p_token text default null) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with e as (select public.catalogo_empresa_publica(p_empresa_id) id),
  c as (select public.site_cliente_token(p_token,(select id from e)) id),
  i as (
    select it.* from itens it
    where it.empresa_id = (select id from e) and it.ativo and it.exibir_no_site
      and it.tipo in ('Item','Kit') and coalesce(it.categoria,'') <> ''
  )
  select coalesce(jsonb_agg(jsonb_build_object('categoria', x.categoria, 'foto', coalesce(x.capa_cliente, x.capa_geral, x.foto),
    'capa_escolhida', x.capa_cliente is not null or x.capa_geral is not null) order by x.ordem nulls last, x.categoria), '[]'::jsonb)
  from (
    select i.categoria,
      (array_agg(i.foto_url order by i.capa_categoria desc, i.ordem_exposicao_site nulls last, i.produto) filter (where coalesce(i.foto_url,'') <> ''))[1] foto,
      (select k.url from site_categoria_capas k where k.empresa_id=(select id from e) and k.categoria=i.categoria and k.cliente_id=(select id from c)) capa_cliente,
      (select k.url from site_categoria_capas k where k.empresa_id=(select id from e) and k.categoria=i.categoria and k.cliente_id is null) capa_geral,
      (select o.ordem from catalogo_categorias_ordem o where o.empresa_id = (select id from e) and o.categoria = i.categoria limit 1) ordem
    from i group by i.categoria
  ) x;
$$;
grant execute on function public.site_categorias(uuid,text) to anon, authenticated;

-- Dados do modo de edição: decoradores (para editar o que cada um vê) e a ordem atual.
create or replace function public.site_editor(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.site_pode_editar(p_empresa) then return jsonb_build_object('pode',false); end if;
  return jsonb_build_object('pode',true,
    'clientes',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'nome',c.nome_razao,'foto',c.catalogo_logo_url,
      'exclusivo',coalesce(c.site_exclusivo,false)) order by coalesce(c.site_exclusivo,false) desc, c.nome_razao),'[]'::jsonb)
      from clientes_empresas c where c.empresa_id=p_empresa),
    'entrada',(select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'url',f.url,'path',f.path,'ordem',f.ordem,'cliente_id',f.cliente_id) order by f.ordem,f.criado_em),'[]'::jsonb)
      from site_entrada_fotos f where f.empresa_id=p_empresa),
    'capas',(select coalesce(jsonb_agg(jsonb_build_object('id',k.id,'categoria',k.categoria,'cliente_id',k.cliente_id,'url',k.url,'path',k.path)),'[]'::jsonb)
      from site_categoria_capas k where k.empresa_id=p_empresa),
    'estilos',(select coalesce(jsonb_object_agg(f.estilo, jsonb_build_object('url',f.url,'path',f.path)),'{}'::jsonb)
      from site_estilo_fotos f where f.empresa_id=p_empresa));
end $$;
revoke all on function public.site_editor(uuid) from public, anon;
grant execute on function public.site_editor(uuid) to authenticated;
