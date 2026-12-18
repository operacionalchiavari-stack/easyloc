-- Site: a categoria precisa saber quais peças são personalizáveis (botão "Personalizar" nos cartões, 15/12/2026).
-- customizavel = marcado no cadastro do item; personalizavel = tem personalização ativa cadastrada (cartela).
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
      'foto', i.foto_url, 'largura', i.largura, 'altura', i.altura, 'profundidade', i.profundidade,
      'customizavel', coalesce(i.customizavel, false),
      'personalizavel', exists(select 1 from public.personalizacoes p
        where p.empresa_id = i.empresa_id and p.vinculo_id::text = i.id::text and p.alvo = 'ITEM' and p.status = 'ATIVO'))
    order by i.ordem_exposicao_site nulls last, (coalesce(i.foto_url,'') = ''), i.produto), '[]'::jsonb)
  from itens i
  where i.empresa_id = catalogo_empresa_publica(p_empresa_id) and i.ativo and i.exibir_no_site
    and i.tipo in ('Item','Kit') and i.categoria = p_categoria;
$function$;
