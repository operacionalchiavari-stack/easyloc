-- Fotos da entrada do site ajustadas no próprio lugar (15/12/2026): cada foto guarda o enquadramento escolhido pelo marketing
-- (ponto da foto que fica no centro, em %, e o zoom). site_entrada continua devolvendo só os endereços (site antigo);
-- site_entrada2 devolve também o enquadramento.
alter table public.site_entrada_fotos add column if not exists pos_x numeric not null default 50,
  add column if not exists pos_y numeric not null default 50, add column if not exists zoom numeric not null default 1;
alter table public.site_entrada_fotos drop constraint if exists site_entrada_fotos_enquadramento;
alter table public.site_entrada_fotos add constraint site_entrada_fotos_enquadramento check (pos_x between 0 and 100 and pos_y between 0 and 100 and zoom between 1 and 4);

create or replace function public.site_entrada2(p_empresa_id uuid default null, p_token text default null) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare e uuid := public.catalogo_empresa_publica(p_empresa_id); c uuid := public.site_cliente_token(p_token, e); r jsonb;
begin
  if c is not null then
    select jsonb_agg(jsonb_build_object('url',f.url,'x',f.pos_x,'y',f.pos_y,'zoom',f.zoom) order by f.ordem, f.criado_em) into r
      from site_entrada_fotos f where f.empresa_id=e and f.cliente_id=c and f.ativo;
    if r is not null then return r; end if;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('url',f.url,'x',f.pos_x,'y',f.pos_y,'zoom',f.zoom) order by f.ordem, f.criado_em)
    from site_entrada_fotos f where f.empresa_id=e and f.cliente_id is null and f.ativo),'[]'::jsonb);
end $$;
grant execute on function public.site_entrada2(uuid,text) to anon, authenticated;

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
    'estilos',(select coalesce(jsonb_object_agg(f.estilo, jsonb_build_object('url',f.url,'path',f.path)),'{}'::jsonb)
      from site_estilo_fotos f where f.empresa_id=p_empresa));
end $$;
