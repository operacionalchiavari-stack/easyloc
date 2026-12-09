-- 26/11/2026: devolve também categoria_id e centro_id, para a coluna Diferença abrir os lançamentos de cada linha.
drop function if exists public.fin_dre_diferenca(uuid, date, date);
-- Diferença entre a DRE de caixa e a DRE por competência (26/11/2026).
-- As duas contam só o que foi recebido/pago (baixas); muda a data. A diferença vem de baixas e competências em meses
-- diferentes. Uma linha por conta, no grupo que explica a diferença:
--   ent_adiantado : entrada recebida no período, com competência DEPOIS do período (sinal de evento futuro)  (+)
--   ent_anterior  : entrada recebida no período, com competência ANTES do período                            (+)
--   ent_fora      : entrada com competência no período, recebida FORA do período (antes ou depois)           (−)
--   sai_outra     : saída paga no período, com competência fora do período                                     (−)
--   sai_fora      : saída com competência no período, paga fora do período                                     (+)
-- Caixa − Competência = ent_adiantado + ent_anterior − ent_fora − sai_outra + sai_fora.
create or replace function public.fin_dre_diferenca(p_empresa uuid, p_ini date, p_fim date)
returns table(grupo text, id uuid, categoria_id uuid, centro_id uuid, tipo text, competencia date, vencimento date, pago_em date, pedido_numero text, quem text,
  descricao text, documento text, parcela int, parcelas int, categoria text, centro text, conta text,
  valor_titulo numeric, valor numeric, status text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
  with tit as (
    select r.id, 'entrada'::text tp, r.competencia comp, r.vencimento venc, r.pedido_numero::text pn, r.cliente_nome::text qm,
           r.descricao::text ds, r.documento::text dc, r.parcela::int pa, r.parcelas::int ps, r.categoria_id cat, r.centro_custo_id cc,
           r.conta_id ct, r.valor vl, r.status::text st
      from fin_receber r where r.empresa_id = p_empresa and r.status <> 'cancelado'
    union all
    select g.id, 'saida', g.competencia, g.vencimento, null, g.fornecedor_nome::text, g.descricao::text, g.documento::text,
           g.parcela::int, g.parcelas::int, g.categoria_id, g.centro_custo_id, g.conta_id, g.valor, g.status::text
      from fin_pagar g where g.empresa_id = p_empresa and g.status <> 'cancelado'),
  bx as (
    select coalesce(b.receber_id, b.pagar_id) tid,
           sum(b.valor) filter (where b.data between p_ini and p_fim) dentro,
           sum(b.valor) filter (where b.data not between p_ini and p_fim) fora,
           max(b.data) filter (where b.data between p_ini and p_fim) d_dentro,
           max(b.data) filter (where b.data not between p_ini and p_fim) d_fora
      from fin_baixas b where b.empresa_id = p_empresa and b.estornado_em is null
     group by 1),
  u as (
    select t.*, c.nome catn, c.codigo catc, coalesce(t.cc, c.centro_custo_id) cc2,
           case
             when t.tp = 'entrada' and t.comp > p_fim and coalesce(bx.dentro, 0) <> 0 then 'ent_adiantado'
             when t.tp = 'entrada' and t.comp < p_ini and coalesce(bx.dentro, 0) <> 0 then 'ent_anterior'
             when t.tp = 'entrada' and t.comp between p_ini and p_fim and coalesce(bx.fora, 0) <> 0 then 'ent_fora'
             when t.tp = 'saida' and t.comp not between p_ini and p_fim and coalesce(bx.dentro, 0) <> 0 then 'sai_outra'
             when t.tp = 'saida' and t.comp between p_ini and p_fim and coalesce(bx.fora, 0) <> 0 then 'sai_fora'
           end gr,
           case when t.comp between p_ini and p_fim then bx.fora else bx.dentro end v,
           case when t.comp between p_ini and p_fim then bx.d_fora else bx.d_dentro end d
      from tit t join bx on bx.tid = t.id left join fin_categorias c on c.id = t.cat)
  select u.gr, u.id, u.cat, u.cc2, u.tp, u.comp, u.venc, u.d, u.pn, u.qm, u.ds, u.dc, u.pa, u.ps,
         coalesce(nullif(trim(coalesce(u.catc, '') || ' ' || coalesce(u.catn, '')), ''), 'Sem categoria'),
         coalesce(cc.nome, 'Sem centro de custo'), k.nome::text, u.vl, u.v, u.st
    from u left join fin_centros_custo cc on cc.id = u.cc2 left join fin_contas k on k.id = u.ct
   where u.gr is not null
   order by u.gr, u.comp, u.qm;
end $$;

revoke all on function public.fin_dre_diferenca(uuid, date, date) from public, anon;
grant execute on function public.fin_dre_diferenca(uuid, date, date) to authenticated;
