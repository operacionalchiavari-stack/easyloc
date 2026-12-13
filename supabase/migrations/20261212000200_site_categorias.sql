-- Site (12/12/2026): capas das categorias na Home do site. Leitura pública: só nome, foto e quantidade de peças;
-- nenhum preço, medida ou estoque. Empresa = mesma regra do catálogo do visitante.
create or replace function public.site_categorias(p_empresa_id uuid default null)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  with i as (
    select it.* from itens it
    where it.empresa_id = catalogo_empresa_publica(p_empresa_id) and it.ativo and it.exibir_no_site
      and it.tipo in ('Item','Kit') and coalesce(it.categoria,'') <> ''
  )
  select coalesce(jsonb_agg(jsonb_build_object('categoria', c.categoria, 'foto', c.foto) order by c.ordem nulls last, c.categoria), '[]'::jsonb)
  from (
    select i.categoria,
      (array_agg(i.foto_url order by i.capa_categoria desc, i.ordem_exposicao_site nulls last, i.produto) filter (where coalesce(i.foto_url,'') <> ''))[1] foto,
      (select o.ordem from catalogo_categorias_ordem o where o.empresa_id = min(i.empresa_id::text)::uuid and o.categoria = i.categoria limit 1) ordem
    from i group by i.categoria
  ) c;
$$;
revoke all on function public.site_categorias(uuid) from public;
grant execute on function public.site_categorias(uuid) to anon, authenticated;
