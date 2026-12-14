-- A foto já cadastrada no cliente acompanha a saudação do site.
create or replace function public.site_quem(p_token text)
returns jsonb language plpgsql stable security definer set search_path=public,extensions as $$
declare s jsonb;
begin
  s := public.catalogo_validar_sessao(p_token);
  if not coalesce((s->>'valido')::boolean,false) then return null; end if;
  return (select jsonb_build_object('nome',c.nome_razao,'foto_url',c.catalogo_logo_url,
    'perfil',c.tags->>'perfil','cliente_id',c.id,'empresa_id',c.empresa_id,
    'exclusivo',c.site_exclusivo,'modulo3d',c.site_exclusivo)
    from clientes_empresas c where c.id=(s->>'cliente_id')::uuid and c.empresa_id=(s->>'empresa_id')::uuid);
end $$;
notify pgrst,'reload schema';
