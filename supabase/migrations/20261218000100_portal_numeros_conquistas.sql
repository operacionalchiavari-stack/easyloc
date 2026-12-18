-- Conquistas do mês no Início. Apenas totais agregados da empresa da sessão.
create or replace function public.portal_numeros_mes(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = public,pg_temp as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  ini date := date_trunc('month', hoje)::date;
  fim date := (date_trunc('month', hoje) + interval '1 month')::date;
  metas jsonb := null;
  planos jsonb;
  cargas jsonb;
  elogios bigint;
begin
  if p_empresa is null or not public.eh_membro_empresa(p_empresa) then
    raise exception 'Sem acesso.' using errcode = '42501';
  end if;

  -- Mantém as permissões e a mesma apuração usada na Central de Metas.
  if public.metas_pode(p_empresa) then
    planos := public.metas_contexto(p_empresa)->'metas';
    select jsonb_build_object('atingidas', count(*) filter (where m->'resultado'->>'atingida' = 'true'), 'total', count(*))
      into metas from jsonb_array_elements(coalesce(planos, '[]'::jsonb)) m
      where m->>'status' in ('ativa','encerrada')
        and (m->>'inicio')::date < fim and (m->>'fim')::date >= ini;
  end if;

  -- Elogios explícitos registrados no resultado do Pós-venda, sem inferir elogio de ausência de reclamação.
  select count(*) into elogios from (
    select distinct c.id, btrim(e #>> '{}') elogio
      from posvenda_conversas c
      cross join lateral jsonb_array_elements(case when jsonb_typeof(c.resultado->'elogios') = 'array' then c.resultado->'elogios' else '[]'::jsonb end) e
      where c.empresa_id = p_empresa and c.status in ('concluida','encerrada')
        and c.encerrada_em >= (ini::timestamp at time zone 'America/Sao_Paulo')
        and c.encerrada_em < (fim::timestamp at time zone 'America/Sao_Paulo')
        and jsonb_typeof(e) = 'string' and nullif(btrim(e #>> '{}'), '') is not null
        and exists (select 1 from posvenda_contato_pedidos cp
          join separacoes_pedidos p on p.id = cp.pedido_id and p.empresa_id = p_empresa
          where cp.contato_id = c.contato_id
            and coalesce(p.observacoes->>'teste_cronograma','') <> 'true'
            and coalesce(p.observacoes->>'teste_ia','') <> 'true')
  ) q;

  -- Um carregamento só é considerado sem erros com conferência explícita, sem faltas e sem ocorrências.
  with concluidos as (
    select p.id, p.operacao->'carregamento' carga
      from separacoes_pedidos p
      where p.empresa_id = p_empresa and p.pedido_origem_id is null
        and p.status_comercial in ('aprovado','enviado','finalizado')
        and coalesce(p.observacoes->>'teste_cronograma','') <> 'true'
        and coalesce(p.observacoes->>'teste_ia','') <> 'true'
        and nullif(p.operacao->'carregamento'->>'concluido_em','')::timestamptz >= (ini::timestamp at time zone 'America/Sao_Paulo')
        and nullif(p.operacao->'carregamento'->>'concluido_em','')::timestamptz < (fim::timestamp at time zone 'America/Sao_Paulo')
  )
  select jsonb_build_object('total',count(*), 'sem_erros',count(*) filter (
    where jsonb_typeof(c.carga->'faltando') = 'array' and c.carga->'faltando' = '[]'::jsonb
      and not exists (select 1 from operacao_casos_automaticos o
        where o.empresa_id = p_empresa and o.dados->>'pedido_id' = c.id::text
          and o.dados->>'etapa' = 'carregamento'
          and coalesce(o.dados->>'status','') not in ('cancelada','em_revisao'))
  )) into cargas from concluidos c;

  return jsonb_build_object('mes', to_char(ini,'YYYY-MM'), 'metas',metas,'elogios',elogios,'carregamentos',cargas,'eventos',(
    select count(*) from separacoes_pedidos p
      where p.empresa_id = p_empresa and p.status_comercial in ('aprovado','finalizado','enviado')
        and p.pedido_origem_id is null and p.data_evento >= ini and p.data_evento < fim
        and coalesce(p.observacoes->>'teste_cronograma','') <> 'true'
        and coalesce(p.observacoes->>'teste_ia','') <> 'true'));
end $$;
revoke all on function public.portal_numeros_mes(uuid) from public, anon;
grant execute on function public.portal_numeros_mes(uuid) to authenticated;
notify pgrst, 'reload schema';
