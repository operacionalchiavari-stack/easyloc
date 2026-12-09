-- Coluna DRE do extrato dos bancos: conta a receber do pedido mostra as partes (locação, frete, montagem) pela proporção.
CREATE OR REPLACE FUNCTION public.fin_extrato_dre(p_extrato uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$;
  select coalesce(jsonb_agg(distinct jsonb_build_object(
           'codigo', c.codigo, 'categoria', c.nome, 'centro', cc.nome,
           'competencia', coalesce(t.competencia, t.vencimento))), '[]'::jsonb)
    from fin_baixas b
    cross join lateral (
      select r.categoria_id, r.centro_custo_id, r.competencia, r.vencimento from fin_receber_dre r where r.id = b.receber_id
      union all
      select g.categoria_id, g.centro_custo_id, g.competencia, g.vencimento from fin_pagar g where g.id = b.pagar_id) t
    left join fin_categorias c on c.id = t.categoria_id
    left join fin_centros_custo cc on cc.id = coalesce(t.centro_custo_id, c.centro_custo_id)
   where b.extrato_id = p_extrato and b.estornado_em is null
$function$;

