-- O site substitui a entrada pública do catálogo. Conta e acesso exclusivo são independentes.
begin;
alter table public.clientes_empresas add column if not exists site_exclusivo boolean not null default false;
comment on column public.clientes_empresas.site_exclusivo is 'Liberação pela equipe: módulo 3D e fotos vinculadas ao cliente no site.';

create or replace function public.catalogo_validar_sessao(p_token text)
returns jsonb language sql stable security definer set search_path=public,extensions as $$
  select coalesce((select jsonb_build_object('valido',true,'cliente_id',a.cliente_id,'empresa_id',a.empresa_id,
    'site_exclusivo',c.site_exclusivo)
    from catalogo_sessoes s join catalogo_acessos a on a.id=s.acesso_id
    join clientes_empresas c on c.id=a.cliente_id and c.empresa_id=a.empresa_id
    where s.token_hash=encode(digest(coalesce(p_token,''),'sha256'),'hex') and s.expires_at>now() and a.ativo),
    '{"valido":false}'::jsonb);
$$;

create or replace function public.site_quem(p_token text)
returns jsonb language plpgsql stable security definer set search_path=public,extensions as $$
declare s jsonb;
begin
  s := public.catalogo_validar_sessao(p_token);
  if not coalesce((s->>'valido')::boolean,false) then return null; end if;
  return (select jsonb_build_object('nome',c.nome_razao,'perfil',c.tags->>'perfil','cliente_id',c.id,
    'empresa_id',c.empresa_id,'exclusivo',c.site_exclusivo,'modulo3d',c.site_exclusivo)
    from clientes_empresas c where c.id=(s->>'cliente_id')::uuid and c.empresa_id=(s->>'empresa_id')::uuid);
end $$;

create or replace function public.site_exigir_exclusivo(p_token text)
returns jsonb language plpgsql stable security definer set search_path=public,extensions as $$
declare s jsonb;
begin
  s := public.catalogo_validar_sessao(p_token);
  if not coalesce((s->>'valido')::boolean,false) then raise exception 'Sessão do site expirada'; end if;
  if not coalesce((s->>'site_exclusivo')::boolean,false) then raise exception 'O módulo 3D precisa ser liberado pela nossa equipe'; end if;
  return s;
end $$;

create or replace function public.site_acervo(p_token text default null,p_empresa_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path=public,extensions as $$
declare s jsonb; e uuid; c uuid; exclusivo boolean := false; itens jsonb; publico text := 'visitante';
begin
  if p_token is not null then
    s := public.catalogo_validar_sessao(p_token);
    if not coalesce((s->>'valido')::boolean,false) then raise exception 'Sessão do site expirada'; end if;
    e := (s->>'empresa_id')::uuid; c := (s->>'cliente_id')::uuid;
    exclusivo := coalesce((s->>'site_exclusivo')::boolean,false); publico := 'decorador';
    if p_empresa_id is not null and e<>p_empresa_id then raise exception 'Conta de outro site'; end if;
  else
    e := public.catalogo_empresa_publica(p_empresa_id);
  end if;
  if e is null then raise exception 'Site indisponível'; end if;
  itens := public.catalogo_acervo(e);
  if exclusivo then itens := public.catalogo_fotos_decorador(itens,e,c); end if;
  if not exclusivo then
    select coalesce(jsonb_agg(item - 'itens_modelos_3d' order by pos),'[]'::jsonb) into itens
    from jsonb_array_elements(itens) with ordinality t(item,pos);
  end if;
  return jsonb_build_object('empresa_id',e,'cliente_id',c,'exclusivo',exclusivo,
    'empresa',(select jsonb_build_object('nome',nome,'logo_url',logo_url) from empresas where id=e),
    'decorador',(select jsonb_build_object('id',id,'nome',nome_razao,'logo_url',catalogo_logo_url,
      'cor_primaria',catalogo_cor_primaria,'cor_secundaria',catalogo_cor_secundaria) from clientes_empresas where id=c),
    'exibir',public.catalogo_exibir(e,publico,c),'itens',public.catalogo_aplicar_regras(itens,e,publico,c));
end $$;

create or replace function public.catalogo_carregar(p_token text)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
begin return public.site_acervo(p_token,null); end $$;

create or replace function public.catalogo_publico_carregar(p_empresa_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path=public,extensions as $$
begin return public.site_acervo(null,p_empresa_id); end $$;

create or replace function public.site_inspiracoes(p_token text default null,p_empresa_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path=public,extensions as $$
declare s jsonb; e uuid; c uuid; exclusivo boolean := false; fotos jsonb;
begin
  if p_token is not null then
    s := public.catalogo_validar_sessao(p_token);
    if not coalesce((s->>'valido')::boolean,false) then raise exception 'Sessão do site expirada'; end if;
    e := (s->>'empresa_id')::uuid; c := (s->>'cliente_id')::uuid;
    exclusivo := coalesce((s->>'site_exclusivo')::boolean,false);
    if p_empresa_id is not null and e<>p_empresa_id then raise exception 'Conta de outro site'; end if;
  else e := public.catalogo_empresa_publica(p_empresa_id); end if;
  if e is null then raise exception 'Site indisponível'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'categoria',f.categoria,'pasta_id',f.pasta_id,
    'titulo',f.titulo,'url',f.url,'ordem',coalesce(p.ordem,f.ordem),'cliente_id',f.cliente_id)
    order by f.pasta_id,coalesce(p.ordem,f.ordem) nulls last,f.criado_em,f.id),'[]'::jsonb) into fotos
  from biblioteca_fotos f left join biblioteca_preferencias p on p.foto_id=f.id and p.cliente_id=c
  where f.empresa_id=e and (f.cliente_id is null or (exclusivo and f.cliente_id=c)) and not coalesce(p.removida,false);
  return jsonb_build_object('fotos',fotos,'pastas',public.biblioteca_pastas_acervo(e));
end $$;

create or replace function public.biblioteca_carregar(p_token text)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
begin
  if p_token is null then raise exception 'Sessão do site expirada'; end if;
  return public.site_inspiracoes(p_token,null);
end $$;

-- Os endpoints existentes do editor continuam atendendo a equipe, mas exigem liberação para contas do site.
do $guard$
declare fn record; definicao text;
begin
  for fn in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('lounge_formatos_listar','lounge_formato_salvar','lounge_formato_excluir','lounge_formato_favoritar')
      and 'p_token'=any(p.proargnames)
  loop
    definicao := pg_get_functiondef(fn.oid);
    if position('site_exigir_exclusivo' in definicao)=0 then
      execute regexp_replace(definicao,'\m[Bb][Ee][Gg][Ii][Nn]\M',
        E'begin\n  if p_token is not null then perform public.site_exigir_exclusivo(p_token); end if;');
    end if;
  end loop;
end $guard$;

revoke all on function public.site_acervo(text,uuid),public.site_inspiracoes(text,uuid),public.site_exigir_exclusivo(text),public.site_quem(text) from public;
grant execute on function public.site_acervo(text,uuid),public.site_inspiracoes(text,uuid),public.site_exigir_exclusivo(text),public.site_quem(text) to anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
