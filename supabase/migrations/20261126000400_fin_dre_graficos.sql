-- Painel da DRE para o diretor financeiro (26/11/2026), no lugar de "De onde vem a diferença".
-- Contas a receber que importam para o período: as que tiveram recebimento no período OU têm competência no período.
-- Para cada uma: quanto foi recebido antes, durante e depois do período, e quanto ainda está em aberto.
create or replace function public.fin_dre_graficos(p_empresa uuid, p_ini date, p_fim date)
returns table(id uuid, pedido_id uuid, pedido_numero text, quem text, competencia date, vencimento date, pago_em date,
  descricao text, documento text, parcela int, parcelas int, categoria text, centro text, conta text, status text,
  valor_titulo numeric, rec_antes numeric, rec_periodo numeric, rec_depois numeric, aberto numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
  with bx as (
    select b.receber_id rid,
           coalesce(sum(b.valor) filter (where b.data < p_ini), 0) antes,
           coalesce(sum(b.valor) filter (where b.data between p_ini and p_fim), 0) dentro,
           coalesce(sum(b.valor) filter (where b.data > p_fim), 0) depois,
           max(b.data) filter (where b.data between p_ini and p_fim) d_dentro,
           max(b.data) d_ult
      from fin_baixas b
     where b.empresa_id = p_empresa and b.estornado_em is null and b.receber_id is not null
     group by 1)
  select r.id, r.pedido_id, r.pedido_numero::text, r.cliente_nome::text, r.competencia, r.vencimento,
         coalesce(bx.d_dentro, bx.d_ult),
         r.descricao::text, r.documento::text, r.parcela::int, r.parcelas::int,
         coalesce(nullif(trim(coalesce(c.codigo, '') || ' ' || coalesce(c.nome, '')), ''), 'Sem categoria'),
         coalesce(cc.nome, 'Sem centro de custo'), k.nome::text, r.status::text,
         r.valor, coalesce(bx.antes, 0), coalesce(bx.dentro, 0), coalesce(bx.depois, 0),
         greatest(r.valor - coalesce(bx.antes, 0) - coalesce(bx.dentro, 0) - coalesce(bx.depois, 0), 0)
    from fin_receber r
    left join bx on bx.rid = r.id
    left join fin_categorias c on c.id = r.categoria_id
    left join fin_centros_custo cc on cc.id = coalesce(r.centro_custo_id, c.centro_custo_id)
    left join fin_contas k on k.id = r.conta_id
   where r.empresa_id = p_empresa and r.status <> 'cancelado'
     and (coalesce(bx.dentro, 0) <> 0 or r.competencia between p_ini and p_fim)
   order by r.competencia, r.pedido_numero;
end $$;

revoke all on function public.fin_dre_graficos(uuid, date, date) from public, anon;
grant execute on function public.fin_dre_graficos(uuid, date, date) to authenticated;
