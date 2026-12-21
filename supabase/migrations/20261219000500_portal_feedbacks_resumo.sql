-- Início › Feedback dos decoradores em números: o que elogiam e o que precisa melhorar.
-- Janela de 90 dias (sem nenhuma avaliação nela: 365), comparada com a janela anterior do mesmo tamanho.
-- Só totais: nenhum dado de contato sai daqui.
create or replace function public.portal_feedbacks_resumo(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare v_dias int := 90; v jsonb;
begin
  if p_empresa is null or not public.eh_membro_empresa(p_empresa) then
    raise exception 'Sem acesso.' using errcode = '42501';
  end if;
  if not exists (select 1 from posvenda_contatos c where c.empresa_id = p_empresa and c.status = 'concluido'
                   and c.concluido_em > now() - interval '90 days' and c.concluido_em <= now()) then v_dias := 365; end if;

  with opcoes as (
    -- 1ª opção que não é ruim = a melhor; as outras que não são ruins = "mais ou menos" ("Bom", "Ótimo"… contam como boas).
    select q->>'id' pid, q->>'texto' ptexto, q->>'tipo' tipo, o.v->>'texto' opcao,
           row_number() over (partition by q->>'id' order by coalesce((o.v->>'ruim')::boolean, false), o.n) = 1 melhor
    from jsonb_array_elements((posvenda_padrao() || coalesce((select config from posvenda_config where empresa_id = p_empresa), '{}'::jsonb))->'perguntas') q
    cross join lateral jsonb_array_elements(case when jsonb_typeof(q->'opcoes') = 'array' then q->'opcoes' else '[]'::jsonb end) with ordinality o(v, n)
  ), contatos as (
    select c.*, c.concluido_em > now() - make_interval(days => v_dias) atual
    from posvenda_contatos c
    where c.empresa_id = p_empresa and c.status = 'concluido'
      and c.concluido_em > now() - make_interval(days => v_dias * 2) and c.concluido_em <= now()
      and exists (select 1 from posvenda_contato_pedidos cp join separacoes_pedidos p on p.id = cp.pedido_id and p.empresa_id = p_empresa
                   where cp.contato_id = c.id and coalesce(p.observacoes->>'teste_cronograma', '') <> 'true'
                     and coalesce(p.observacoes->>'teste_ia', '') <> 'true')
  ), marcas as (
    select c.id, c.atual, coalesce(r->>'id', r->>'pergunta') pid, r->>'pergunta' pergunta, a.v resposta,
      case when coalesce((r->>'ruim')::boolean, false) then 'ruim'
           when op.tipo = 'multipla' then 'elogio'
           when a.v ~* 'n[ãa]o se aplica' then null
           when op.melhor or a.v ~* '^(muito )?(bom|boa|bons|boas|[óo]tim[oa]s?|excelentes?)$' then 'bom' when op.opcao is not null then 'medio' end nivel
    from contatos c
    cross join lateral jsonb_array_elements(case when jsonb_typeof(c.respostas) = 'array' then c.respostas else '[]'::jsonb end) r
    cross join lateral jsonb_array_elements_text(case when jsonb_typeof(r->'respostas') = 'array' then r->'respostas' else '[]'::jsonb end) a(v)
    left join opcoes op on (op.pid = r->>'id' or op.ptexto = r->>'pergunta') and op.opcao = a.v
    where nullif(btrim(a.v), '') is not null and coalesce(r->>'pergunta', '') !~* 'retorn'
  ), areas as (
    select pid, max(pergunta) pergunta,
      count(distinct id) filter (where atual) total,
      count(distinct id) filter (where atual and nivel = 'bom') bom,
      count(distinct id) filter (where atual and nivel = 'medio') medio,
      count(distinct id) filter (where atual and nivel = 'ruim') ruim,
      count(distinct id) filter (where not atual) total_ant,
      count(distinct id) filter (where not atual and nivel in ('medio', 'ruim')) melhorar_ant
    from marcas where nivel in ('bom', 'medio', 'ruim') group by pid
  )
  select jsonb_build_object(
    'dias', v_dias,
    'total', (select count(*) from contatos where atual),
    'sem_reclamacao', (select count(*) from contatos where atual and not coalesce(atencao, false)),
    'total_anterior', (select count(*) from contatos where not atual),
    'sem_reclamacao_anterior', (select count(*) from contatos where not atual and not coalesce(atencao, false)),
    'aguardando_retorno', (select count(*) from posvenda_contatos c where c.empresa_id = p_empresa and c.status = 'concluido' and c.atencao and c.tratativa_concluida_em is null),
    'elogios', coalesce((select jsonb_agg(jsonb_build_object('texto', resposta, 'n', n) order by n desc, resposta)
      from (select resposta, count(distinct id) n from marcas where atual and nivel = 'elogio' group by resposta) e), '[]'::jsonb),
    'areas', coalesce((select jsonb_agg(jsonb_build_object('pergunta', a.pergunta, 'total', a.total, 'bom', a.bom, 'medio', a.medio, 'ruim', a.ruim,
        'total_anterior', a.total_ant, 'melhorar_anterior', a.melhorar_ant,
        'motivo', (select m.resposta from marcas m where m.atual and m.pid = a.pid and m.nivel in ('medio', 'ruim')
                    group by m.resposta order by count(*) desc, m.resposta limit 1))
      order by (a.medio + a.ruim)::numeric / a.total desc, a.ruim desc, a.pergunta) from areas a where a.total > 0), '[]'::jsonb)
  ) into v;
  return v;
end $$;
revoke all on function public.portal_feedbacks_resumo(uuid) from public, anon;
grant execute on function public.portal_feedbacks_resumo(uuid) to authenticated;
