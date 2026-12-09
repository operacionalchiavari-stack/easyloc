-- DRE em dois regimes (25/11/2026): Caixa (pelo dia em que o dinheiro entrou/saiu) e Competência
-- (pelo mês em que a conta foi gerada). E a competência passa a ser obrigatória em toda conta a
-- receber e a pagar, preenchida sozinha quando ninguém informa:
--   conta de pedido = data do evento; o resto = data de emissão (quando a conta/compra foi gerada).

-- 1. Competência sempre preenchida -------------------------------------------------------------
create or replace function public.fin_competencia_padrao()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.competencia is null then
    if tg_table_name = 'fin_receber' then
      -- new.pedido_id só existe em fin_receber: lido por to_jsonb para a mesma função servir às duas tabelas
      select p.data_evento into new.competencia from separacoes_pedidos p where p.id = (to_jsonb(new)->>'pedido_id')::uuid;
    end if;
    new.competencia := coalesce(new.competencia, new.emissao, new.created_at::date, current_date);
  end if;
  return new;
end $$;

drop trigger if exists fin_competencia_padrao on public.fin_receber;
create trigger fin_competencia_padrao before insert or update on public.fin_receber
  for each row execute function public.fin_competencia_padrao();
drop trigger if exists fin_competencia_padrao on public.fin_pagar;
create trigger fin_competencia_padrao before insert or update on public.fin_pagar
  for each row execute function public.fin_competencia_padrao();

update public.fin_receber r set competencia = coalesce(p.data_evento, r.emissao, r.created_at::date)
  from public.separacoes_pedidos p where r.competencia is null and p.id = r.pedido_id;
update public.fin_receber set competencia = coalesce(emissao, created_at::date) where competencia is null;
update public.fin_pagar set competencia = coalesce(emissao, created_at::date) where competencia is null;

alter table public.fin_receber alter column competencia set not null;
alter table public.fin_pagar alter column competencia set not null;

-- 2. DRE de caixa -------------------------------------------------------------------------------
-- Mesmo formato de fin_dre_centros. Realizado = baixas (não estornadas) com data no período.
-- Previsto = contas que vencem no período (data combinada, senão o vencimento), pelo valor.
create or replace function public.fin_dre_caixa_centros(p_empresa uuid, p_ini date, p_fim date)
returns table(centro_id uuid, centro text, tipo text, categoria_id uuid, codigo text, categoria text, previsto numeric, realizado numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
  with t as (
    select r.centro_custo_id cc, r.categoria_id cat, 'entrada'::text tp, r.valor prev, 0::numeric real
      from fin_receber r
     where r.empresa_id = p_empresa and r.status <> 'cancelado'
       and coalesce(r.programado_para, r.vencimento) between p_ini and p_fim
    union all
    select g.centro_custo_id, g.categoria_id, 'saida', g.valor, 0
      from fin_pagar g
     where g.empresa_id = p_empresa and g.status <> 'cancelado'
       and coalesce(g.programado_para, g.vencimento) between p_ini and p_fim
    union all
    select r.centro_custo_id, r.categoria_id, 'entrada', 0, b.valor
      from fin_baixas b join fin_receber r on r.id = b.receber_id
     where b.empresa_id = p_empresa and b.estornado_em is null and b.data between p_ini and p_fim
    union all
    select g.centro_custo_id, g.categoria_id, 'saida', 0, b.valor
      from fin_baixas b join fin_pagar g on g.id = b.pagar_id
     where b.empresa_id = p_empresa and b.estornado_em is null and b.data between p_ini and p_fim),
  u as (select coalesce(t.cc, c.centro_custo_id) cc2, t.* from t left join fin_categorias c on c.id = t.cat)
  select u.cc2, coalesce(cc.nome, 'Sem centro de custo'), u.tp, u.cat, c.codigo, coalesce(c.nome, 'Sem categoria'),
         sum(u.prev)::numeric, sum(u.real)::numeric
    from u left join fin_centros_custo cc on cc.id = u.cc2 left join fin_categorias c on c.id = u.cat
   group by u.cc2, cc.nome, u.tp, u.cat, c.codigo, c.nome
   order by cc.nome nulls last, u.tp, c.codigo nulls last;
end $$;

revoke all on function public.fin_dre_caixa_centros(uuid, date, date) from public, anon;
grant execute on function public.fin_dre_caixa_centros(uuid, date, date) to authenticated;
revoke all on function public.fin_competencia_padrao() from public, anon, authenticated;
