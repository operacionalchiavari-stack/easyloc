-- Central de Metas: histórico mês a mês de cada indicador (empresa toda),
-- para ver se a métrica subiu ou desceu antes de transformá-la em meta.
-- Usa a mesma fonte (metas_fatos) e a mesma regra de soma/média/percentual das metas.

create or replace function public.metas_historico(p_empresa uuid, p_meses integer default 6, p_indicadores text[] default null)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  n integer := greatest(2, least(coalesce(p_meses, 6), 12));
  ini date;
  ind record;
  serie jsonb;
  saida jsonb := '{}'::jsonb;
begin
  if not public.metas_pode(p_empresa) then
    raise exception 'Sem acesso à Central de Metas.' using errcode = '42501';
  end if;
  ini := (date_trunc('month', hoje) - make_interval(months => n - 1))::date;

  for ind in
    select chave, definicao->>'agregacao' agregacao
    from public.metas_indicadores
    where (p_indicadores is null or chave = any (p_indicadores))
  loop
    if not public.metas_pode_indicador(p_empresa, ind.chave) then continue; end if;
    begin
      with meses as (
        select (ini + make_interval(months => g))::date mes from generate_series(0, n - 1) g
      ), fatos as materialized (
        select date_trunc('month', f.dia)::date mes, f.valor, f.base
        from public.metas_fatos(p_empresa, ind.chave, ini, hoje) f
        where f.valor is not null and f.valor not in ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric) and f.base > 0
      ), por_mes as (
        select mes, count(*) amostra, sum(valor) soma, sum(base) denominador from fatos group by mes
      )
      select jsonb_agg(jsonb_build_object(
          'mes', to_char(m.mes, 'YYYY-MM'),
          'amostra', coalesce(p.amostra, 0),
          'parcial', m.mes = date_trunc('month', hoje)::date,
          'valor', case
            when p.amostra is null then case when ind.agregacao = 'soma' then 0 end
            when ind.agregacao = 'percentual' then round(100 * p.soma / nullif(p.denominador, 0), 2)
            when ind.agregacao = 'media' then round(p.soma / nullif(p.amostra, 0), 2)
            else round(p.soma, 2) end)
        order by m.mes)
      into serie
      from meses m left join por_mes p on p.mes = m.mes;
      saida := saida || jsonb_build_object(ind.chave, serie);
    exception when others then
      -- Um indicador com problema não derruba os outros
      saida := saida || jsonb_build_object(ind.chave, null);
    end;
  end loop;
  return jsonb_build_object('meses', n, 'inicio', ini, 'hoje', hoje, 'series', saida);
end $$;

revoke all on function public.metas_historico(uuid, integer, text[]) from public, anon;
grant execute on function public.metas_historico(uuid, integer, text[]) to authenticated;
