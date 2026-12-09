-- "Próximos meses" do painel da DRE (26/11/2026): para cada mês seguinte, a receita dos eventos do mês (competência),
-- quanto dela já entrou antes do mês começar, quanto ainda vai entrar, e as contas a pagar que vencem no mês
-- (contas lançadas em aberto + previsão das contas fixas). Serve para achar o "mês de atenção".
create or replace function public.fin_dre_proximos_meses(p_empresa uuid, p_inicio date, p_meses int default 6)
returns table(mes date, receita numeric, ja_entrou numeric, a_entrar numeric, a_pagar numeric, fixas numeric, eventos int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_ini date := date_trunc('month', p_inicio)::date;
  v_fim date := (date_trunc('month', p_inicio) + make_interval(months => greatest(1, least(coalesce(p_meses, 6), 24))) - interval '1 day')::date;
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
  with meses as (
    select generate_series(v_ini, v_fim, interval '1 month')::date m),
  rec as (
    select date_trunc('month', r.competencia)::date m, r.valor, r.pedido_id,
           coalesce((select sum(b.valor) from fin_baixas b where b.receber_id = r.id and b.estornado_em is null
                      and b.data < date_trunc('month', r.competencia)::date), 0) antes,
           coalesce((select sum(b.valor) from fin_baixas b where b.receber_id = r.id and b.estornado_em is null), 0) tudo
      from fin_receber r
     where r.empresa_id = p_empresa and r.status <> 'cancelado' and r.competencia between v_ini and v_fim),
  pag as (
    select date_trunc('month', coalesce(g.programado_para, g.vencimento))::date m, greatest(g.valor - coalesce(g.pago, 0), 0) aberto
      from fin_pagar g
     where g.empresa_id = p_empresa and g.status not in ('cancelado', 'pago') and coalesce(g.aprovacao, '') <> 'reprovada'
       and coalesce(g.programado_para, g.vencimento) between v_ini and v_fim),
  fx as (
    select date_trunc('month', f.dia)::date m, f.valor from fin_contas_fixas_previstas(p_empresa, v_ini, v_fim) f)
  select mm.m,
         coalesce((select sum(valor) from rec where rec.m = mm.m), 0),
         coalesce((select sum(antes) from rec where rec.m = mm.m), 0),
         coalesce((select sum(greatest(valor - tudo, 0)) from rec where rec.m = mm.m), 0),
         coalesce((select sum(aberto) from pag where pag.m = mm.m), 0),
         coalesce((select sum(valor) from fx where fx.m = mm.m), 0),
         coalesce((select count(distinct pedido_id) from rec where rec.m = mm.m), 0)::int
    from meses mm order by mm.m;
end $$;

revoke all on function public.fin_dre_proximos_meses(uuid, date, int) from public, anon;
grant execute on function public.fin_dre_proximos_meses(uuid, date, int) to authenticated;
