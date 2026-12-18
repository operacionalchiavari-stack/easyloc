-- Modo edição do site, 2ª parte (15/12/2026): enquadramento da foto de cada estilo, os 6 móveis de cada estilo escolhidos
-- pelo marketing, os móveis da prévia 3D da Início e as matérias de Mídia (somadas às do arquivo midia.json).

alter table public.site_estilo_fotos add column if not exists pos_x numeric not null default 50,
  add column if not exists pos_y numeric not null default 50, add column if not exists zoom numeric not null default 1;

create or replace function public.site_estilos_fotos2(p_empresa_id uuid default null) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(f.estilo, jsonb_build_object('url',f.url,'x',f.pos_x,'y',f.pos_y,'zoom',f.zoom)), '{}'::jsonb)
  from site_estilo_fotos f where f.empresa_id = catalogo_empresa_publica(p_empresa_id);
$$;
grant execute on function public.site_estilos_fotos2(uuid) to anon, authenticated;

-- Móvel escolhido para cada lugar (0 a 5) de um estilo. Lugar sem escolha: o site completa sozinho.
create table if not exists public.site_estilo_pecas (
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  estilo text not null, posicao int not null check (posicao between 0 and 11),
  item_id uuid not null references public.itens(id) on delete cascade,
  primary key (empresa_id, estilo, posicao)
);
-- Móveis da prévia 3D da Início: cada lugar (gomus, orka, haus, elo, carvalho, cerimony) pode virar outro móvel com 3D.
create table if not exists public.site_estudio_pecas (
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  chave text not null, item_id uuid not null references public.itens(id) on delete cascade,
  primary key (empresa_id, chave)
);
-- Matérias de Mídia cadastradas pelo marketing. Linha "oculta" com origem_url = esconde uma matéria do midia.json.
create table if not exists public.site_midias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  titulo text, veiculo text, data date, url text, foto_url text, foto_path text,
  oculta boolean not null default false, origem_url text,
  criado_em timestamptz not null default now()
);
do $$ declare t text; begin
  foreach t in array array['site_estilo_pecas','site_estudio_pecas','site_midias'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_ler', t);
    execute format('create policy %I on public.%I for select using (public.eh_membro_empresa(empresa_id))', t||'_ler', t);
    execute format('drop policy if exists %I on public.%I', t||'_gravar', t);
    execute format('create policy %I on public.%I for all using (public.site_pode_editar(empresa_id)) with check (public.site_pode_editar(empresa_id))', t||'_gravar', t);
    execute format('drop policy if exists seguranca_2fa on public.%I', t);
    execute format('create policy seguranca_2fa on public.%I as restrictive for all using ((select public.seguranca_2fa_ok())) with check ((select public.seguranca_2fa_ok()))', t);
  end loop;
end $$;

create or replace function public.site_estilos_pecas(p_empresa_id uuid default null) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(x.estilo, x.l), '{}'::jsonb) from (
    select p.estilo, jsonb_object_agg(p.posicao::text, p.item_id) l from site_estilo_pecas p
    join itens i on i.id = p.item_id and i.ativo and i.exibir_no_site
    where p.empresa_id = catalogo_empresa_publica(p_empresa_id) group by p.estilo) x;
$$;
grant execute on function public.site_estilos_pecas(uuid) to anon, authenticated;

create or replace function public.site_estudio(p_empresa_id uuid default null) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(p.chave, jsonb_build_object('item_id',i.id,
    'nome',coalesce(nullif(trim(concat_ws(' ',i.produto_base,i.produto)),''),i.descricao_total),
    'glb',m.url,'foto',i.foto_url,'largura',i.largura)), '{}'::jsonb)
  from site_estudio_pecas p join itens i on i.id = p.item_id and i.ativo
  join itens_modelos_3d m on m.item_id = i.id
  where p.empresa_id = catalogo_empresa_publica(p_empresa_id) and coalesce(m.url,'') <> '';
$$;
grant execute on function public.site_estudio(uuid) to anon, authenticated;

create or replace function public.site_midias(p_empresa_id uuid default null) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'titulo',m.titulo,'veiculo',m.veiculo,'data',m.data,'url',m.url,
    'foto',m.foto_url,'oculta',m.oculta,'origem_url',m.origem_url) order by m.data desc nulls last, m.criado_em desc), '[]'::jsonb)
  from site_midias m where m.empresa_id = catalogo_empresa_publica(p_empresa_id);
$$;
grant execute on function public.site_midias(uuid) to anon, authenticated;

create or replace function public.site_editor(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.site_pode_editar(p_empresa) then return jsonb_build_object('pode',false); end if;
  return jsonb_build_object('pode',true,
    'clientes',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'nome',c.nome_razao,'foto',c.catalogo_logo_url,
      'exclusivo',coalesce(c.site_exclusivo,false)) order by coalesce(c.site_exclusivo,false) desc, c.nome_razao),'[]'::jsonb)
      from clientes_empresas c where c.empresa_id=p_empresa),
    'entrada',(select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'url',f.url,'path',f.path,'ordem',f.ordem,'cliente_id',f.cliente_id,
      'x',f.pos_x,'y',f.pos_y,'zoom',f.zoom) order by f.ordem,f.criado_em),'[]'::jsonb)
      from site_entrada_fotos f where f.empresa_id=p_empresa),
    'capas',(select coalesce(jsonb_agg(jsonb_build_object('id',k.id,'categoria',k.categoria,'cliente_id',k.cliente_id,'url',k.url,'path',k.path)),'[]'::jsonb)
      from site_categoria_capas k where k.empresa_id=p_empresa),
    'estilos',(select coalesce(jsonb_object_agg(f.estilo, jsonb_build_object('url',f.url,'path',f.path,'x',f.pos_x,'y',f.pos_y,'zoom',f.zoom)),'{}'::jsonb)
      from site_estilo_fotos f where f.empresa_id=p_empresa),
    'midias',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'titulo',m.titulo,'veiculo',m.veiculo,'data',m.data,'url',m.url,
      'foto',m.foto_url,'foto_path',m.foto_path,'oculta',m.oculta,'origem_url',m.origem_url)),'[]'::jsonb)
      from site_midias m where m.empresa_id=p_empresa));
end $$;
