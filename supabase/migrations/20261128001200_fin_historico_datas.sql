-- Fluxo de caixa › Agenda do dia › aba Histórico (28/11/2026): contas a receber e a pagar que estavam num dia e tiveram a
-- data alterada (ou que foram trazidas para ele), com quem mudou, quando e o motivo. Inclui os pedidos do Comercial que
-- ainda esperam o Financeiro ou foram recusados. Fontes: fin_auditoria (acao 'reagendamento') e comercial_reagendamentos.
create or replace function public.fin_historico_datas(p_empresa uuid, p_ini date, p_fim date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not eh_membro_empresa(p_empresa) or not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  with alt as (
    select case when a.entidade = 'fin_pagar' then 'pagar' else 'receber' end tipo, a.entidade_id titulo_id,
           coalesce(nullif(a.antes->>'programado_para', ''), a.antes->>'vencimento')::date de,
           coalesce(nullif(a.depois->>'programado_para', ''), a.depois->>'vencimento')::date para,
           a.created_at quando, a.usuario_id quem_id, null::text quem_nome, a.descricao motivo, 'alterada'::text situacao
      from fin_auditoria a
     where a.empresa_id = p_empresa and a.acao = 'reagendamento' and a.entidade in ('fin_receber', 'fin_pagar')
    union all
    select 'receber', g.receber_id, coalesce(g.data_anterior, g.vencimento), g.data_nova,
           coalesce(g.decidido_em, g.solicitado_em), coalesce(g.decidido_por, g.solicitado_por),
           case when g.status = 'recusado' then g.decidido_nome else g.solicitado_nome end,
           case when g.status = 'recusado' then 'Comercial: ' || g.motivo || coalesce(' · Recusa: ' || g.decisao_motivo, '') else 'Comercial: ' || g.motivo end,
           case when g.status = 'pendente' then 'aguardando' else 'recusada' end
      from comercial_reagendamentos g
     where g.empresa_id = p_empresa and g.status in ('pendente', 'recusado')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'tipo', x.tipo, 'titulo_id', x.titulo_id, 'de', x.de, 'para', x.para, 'quando', x.quando, 'motivo', x.motivo, 'situacao', x.situacao,
           'quem', coalesce(x.quem_nome, (select nome from funcionarios_acesso where id = x.quem_id), (select nome from usuarios where id = x.quem_id), 'Sistema'),
           'nome', coalesce(case when x.tipo = 'receber' then
                      (select coalesce('Pedido ' || coalesce(p.numero_pedido, t.pedido_numero) || ' · ', '') || coalesce(nullif(p.cliente_nome, ''), t.cliente_nome, t.descricao)
                         from fin_receber t left join separacoes_pedidos p on p.id = t.pedido_id where t.id = x.titulo_id)
                    else (select coalesce(t.fornecedor_nome, t.descricao) from fin_pagar t where t.id = x.titulo_id) end, 'Conta'),
           'valor', case when x.tipo = 'receber' then (select valor from fin_receber where id = x.titulo_id) else (select valor from fin_pagar where id = x.titulo_id) end
         ) order by x.quando desc), '[]'::jsonb) into r
    from alt x
   where (x.de between p_ini and p_fim) or (x.para between p_ini and p_fim);
  return r;
end $$;
revoke all on function public.fin_historico_datas(uuid, date, date) from public, anon;
grant execute on function public.fin_historico_datas(uuid, date, date) to authenticated;
notify pgrst, 'reload schema';
