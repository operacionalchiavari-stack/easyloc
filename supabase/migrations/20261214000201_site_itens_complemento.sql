-- Site: a variação de um móvel pode estar só na descrição complementar (ex.: Poltrona Allana com a almofada Azul, Off White,
-- Uva ou Verde, todas com a mesma Cor). site_itens passa a devolver o complemento para o site separar as cores (14/12/2026).
CREATE OR REPLACE FUNCTION public.site_itens(p_empresa_id uuid DEFAULT NULL::uuid, p_categoria text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id,
      'nome', coalesce(nullif(trim(concat_ws(' ', i.produto_base, i.produto)), ''), i.descricao_total),
      'cor', i.cor, 'complemento', nullif(trim(i.descricao_complementar),''), 'material', i.material, 'subcategoria', i.subcategoria,
      'foto', i.foto_url, 'largura', i.largura, 'altura', i.altura, 'profundidade', i.profundidade)
    order by i.ordem_exposicao_site nulls last, (coalesce(i.foto_url,'') = ''), i.produto), '[]'::jsonb)
  from itens i
  where i.empresa_id = catalogo_empresa_publica(p_empresa_id) and i.ativo and i.exibir_no_site
    and i.tipo in ('Item','Kit') and i.categoria = p_categoria;
$function$;
