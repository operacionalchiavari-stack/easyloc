-- DRE com os descontos separados (27/11/2026).
-- As contas a receber continuam com o valor líquido (já com o desconto). A DRE mostra a receita bruta e, logo abaixo,
-- os descontos concedidos como linhas próprias, para analisar o quanto se dá de desconto sem misturar com custos.
-- Para cada pedido e divisão (locação, frete, montagem):
--   desconto comercial = observacoes.pagamento_config.descontosAreas (locação soma também a customização);
--                        pedido antigo sem a divisão por área: descontoComercial na área escolhida (padrão locação)
--   desconto automático = observacoes.valores.frete_desconto / montagem_desconto (Parâmetros › Financeiro)
-- O desconto é repartido entre as contas a receber da divisão na proporção do valor de cada uma:
--   competência = parte do valor da conta; caixa = parte de cada recebimento do período.
create or replace function public.fin_dre_descontos(p_empresa uuid, p_ini date, p_fim date)
returns table(regime text, natureza text, receber_id uuid, pedido_numero text, cliente text, componente text,
              categoria_id uuid, categoria text, codigo text, centro_id uuid, centro text,
              competencia date, vencimento date, data date, valor_titulo numeric, valor numeric)
language plpgsql stable security definer set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
  with rec as (
    select r.*, p.observacoes ob
      from fin_receber r join separacoes_pedidos p on p.id = r.pedido_id
     where r.empresa_id = p_empresa and r.status <> 'cancelado' and r.componente in ('locacao','frete','montagem')),
  liq as (select q.pedido_id, q.componente, sum(q.valor) total from rec q group by 1, 2),
  dsc as (
    select distinct on (r.pedido_id, r.componente) r.pedido_id, r.componente,
      greatest(0, case
        when jsonb_typeof(r.ob->'pagamento_config'->'descontosAreas') = 'object' then
          case r.componente when 'locacao' then coalesce((r.ob->'pagamento_config'->'descontosAreas'->>'locacao')::numeric, 0)
                                                + coalesce((r.ob->'pagamento_config'->'descontosAreas'->>'customizacao')::numeric, 0)
               else coalesce((r.ob->'pagamento_config'->'descontosAreas'->>r.componente)::numeric, 0) end
        when coalesce(nullif(r.ob->'pagamento_config'->>'descontoComercialArea', ''), 'locacao') in (r.componente, case when r.componente = 'locacao' then 'customizacao' end)
          then coalesce((r.ob->'pagamento_config'->>'descontoComercial')::numeric, 0)
        else 0 end) comercial,
      greatest(0, case r.componente when 'frete' then coalesce((r.ob->'valores'->>'frete_desconto')::numeric, 0)
                                     when 'montagem' then coalesce((r.ob->'valores'->>'montagem_desconto')::numeric, 0) else 0 end) automatico
      from rec r),
  base as (
    select r.id, r.pedido_numero, r.cliente_nome, r.componente, r.categoria_id, coalesce(r.centro_custo_id, c.centro_custo_id) cc,
           c.nome cat_nome, c.codigo, r.competencia, r.vencimento, r.valor, l.total, d.comercial, d.automatico
      from rec r join liq l on l.pedido_id = r.pedido_id and l.componente = r.componente
      join dsc d on d.pedido_id = r.pedido_id and d.componente = r.componente
      left join fin_categorias c on c.id = r.categoria_id
     where l.total > 0 and (d.comercial > 0 or d.automatico > 0)),
  mov as (
    select 'competencia'::text reg, b.*, null::date dt, b.valor parte
      from base b where coalesce(b.competencia, b.vencimento) between p_ini and p_fim
    union all
    select 'caixa', b.*, x.data, x.valor
      from base b join fin_baixas x on x.receber_id = b.id
     where x.empresa_id = p_empresa and x.estornado_em is null and x.data between p_ini and p_fim),
  nat as (
    select m.*, 'comercial'::text nt, m.comercial dv from mov m where m.comercial > 0
    union all
    select m.*, 'automatico', m.automatico from mov m where m.automatico > 0)
  select n.reg, n.nt, n.id, n.pedido_numero, n.cliente_nome, n.componente, n.categoria_id, coalesce(n.cat_nome, 'Sem categoria'), n.codigo,
         n.cc, coalesce(cc.nome, 'Sem centro de custo'), n.competencia, n.vencimento, n.dt, n.valor,
         round(n.dv * n.parte / n.total, 2)
    from nat n left join fin_centros_custo cc on cc.id = n.cc
   where round(n.dv * n.parte / n.total, 2) <> 0;
end $function$;
revoke all on function public.fin_dre_descontos(uuid, date, date) from public, anon;
grant execute on function public.fin_dre_descontos(uuid, date, date) to authenticated;
