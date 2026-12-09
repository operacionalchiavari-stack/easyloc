-- 26/11/2026: na Competência a baixa conta em qualquer data (o dinheiro já passou pela conciliação), e a data
-- "recebido/pago em" é a da última baixa. A tela só mostra o realizado.
-- Provas da DRE (25/11/2026): ao clicar numa linha da DRE (Caixa ou Competência), os lançamentos que formam a soma.
-- p_tipo 'entrada'|'saida'|null (todos); p_categoria / p_centro: uuid em texto, '-' = sem categoria/centro, null = todos.
-- Centro = o do título, senão o da categoria (mesma regra da DRE).
create or replace function public.fin_dre_lancamentos(p_empresa uuid, p_ini date, p_fim date, p_regime text,
  p_tipo text default null, p_categoria text default null, p_centro text default null)
returns table(id uuid, tipo text, competencia date, vencimento date, pago_em date, pedido_numero text, quem text,
  descricao text, documento text, parcela int, parcelas int, categoria text, centro text, conta text,
  valor_titulo numeric, previsto numeric, realizado numeric, status text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
  with tit as (
    select r.id, 'entrada'::text tp, r.competencia comp, r.vencimento venc, coalesce(r.programado_para, r.vencimento) prog,
           r.pedido_numero::text pn, r.cliente_nome::text qm, r.descricao::text ds, r.documento::text dc, r.parcela::int pa, r.parcelas::int ps,
           r.categoria_id cat, r.centro_custo_id cc, r.conta_id ct, r.valor vl, r.recebido qt, r.status::text st
      from fin_receber r where r.empresa_id = p_empresa and r.status <> 'cancelado'
    union all
    select g.id, 'saida', g.competencia, g.vencimento, coalesce(g.programado_para, g.vencimento),
           null, g.fornecedor_nome::text, g.descricao::text, g.documento::text, g.parcela::int, g.parcelas::int,
           g.categoria_id, g.centro_custo_id, g.conta_id, g.valor, g.pago, g.status::text
      from fin_pagar g where g.empresa_id = p_empresa and g.status <> 'cancelado'),
  bx as (
    select coalesce(b.receber_id, b.pagar_id) tid, sum(b.valor) v, max(b.data) d
      from fin_baixas b
     where b.empresa_id = p_empresa and b.estornado_em is null and (p_regime = 'competencia' or b.data between p_ini and p_fim)
     group by 1),
  u as (
    select t.*, coalesce(t.cc, c.centro_custo_id) cc2, c.nome catn, c.codigo catc,
           case when p_regime = 'competencia' then case when t.comp between p_ini and p_fim then t.vl else 0 end
                else case when t.prog between p_ini and p_fim then t.vl else 0 end end prev,
           coalesce(bx.v, 0) real,
           bx.d pago
      from tit t left join fin_categorias c on c.id = t.cat left join bx on bx.tid = t.id
     where case when p_regime = 'competencia' then t.comp between p_ini and p_fim
                else (t.prog between p_ini and p_fim or bx.tid is not null) end)
  select u.id, u.tp, u.comp, u.venc, u.pago, u.pn, u.qm, u.ds, u.dc, u.pa, u.ps,
         coalesce(nullif(trim(coalesce(u.catc, '') || ' ' || coalesce(u.catn, '')), ''), 'Sem categoria'),
         coalesce(cc.nome, 'Sem centro de custo'), k.nome::text, u.vl, u.prev, u.real, u.st
    from u left join fin_centros_custo cc on cc.id = u.cc2 left join fin_contas k on k.id = u.ct
   where (p_tipo is null or u.tp = p_tipo)
     and (p_categoria is null or coalesce(u.cat::text, '-') = p_categoria)
     and (p_centro is null or coalesce(u.cc2::text, '-') = p_centro)
   order by coalesce(case when p_regime = 'competencia' then u.comp else coalesce(u.pago, u.prog) end, u.venc), u.qm;
end $$;

revoke all on function public.fin_dre_lancamentos(uuid, date, date, text, text, text, text) from public, anon;
grant execute on function public.fin_dre_lancamentos(uuid, date, date, text, text, text, text) to authenticated;
