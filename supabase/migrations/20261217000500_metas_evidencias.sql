-- Central de Metas: registros de uma meta com o máximo de detalhes (pedido, cliente, item, pessoa, fotos).
-- Usado ao abrir uma linha em "Cumprimento por meta" e no Histórico.

create or replace function public.metas_evidencias(p_empresa uuid, p_id uuid, p_limite integer default 300)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  p public.metas_planos;
  tabela text;
  saida jsonb;
  lim integer := greatest(1, least(coalesce(p_limite, 300), 1000));
begin
  select * into p from public.metas_planos where empresa_id = p_empresa and id = p_id;
  if not found or not public.metas_pode_indicador(p_empresa, p.indicador) then
    raise exception 'Meta não encontrada ou sem acesso.' using errcode = '42501';
  end if;
  select t into tabela from (values
    ('pedidos_criados','separacoes_pedidos'),
    ('carteira_confirmada','separacoes_pedidos'),
    ('valor_carteira','separacoes_pedidos'),
    ('ticket_carteira','separacoes_pedidos'),
    ('conversao_carteira','separacoes_pedidos'),
    ('cancelados_carteira','separacoes_pedidos'),
    ('contatos_comerciais','comercial_contatos'),
    ('retornos_concluidos','comercial_retornos'),
    ('retornos_no_prazo','comercial_retornos'),
    ('retornos_atrasados','comercial_retornos'),
    ('etapas_produzidas','producao_etapas'),
    ('pecas_produzidas','producao_etapas'),
    ('producao_no_prazo','producao_etapas'),
    ('tempo_producao','producao_etapas'),
    ('producao_pendente_atrasada','producao_etapas'),
    ('os_concluidas','acervo_os'),
    ('pecas_os','acervo_os'),
    ('os_no_prazo','acervo_os'),
    ('tempo_os','acervo_os'),
    ('os_abertas','acervo_os'),
    ('os_atrasadas','acervo_os'),
    ('avarias_acervo','acervo_retornos'),
    ('faltas_acervo','acervo_retornos'),
    ('baixas_acervo','acervo_retornos'),
    ('inspecoes','qualidade_inspecoes'),
    ('aprovacao_qualidade','qualidade_inspecoes'),
    ('reprovacoes_qualidade','qualidade_inspecoes'),
    ('itens_contados','acervo_inventario_itens'),
    ('assertividade_inventario','acervo_inventario_itens'),
    ('divergencia_inventario','acervo_inventario_itens'),
    ('conferencias_protecao','capas_contagens'),
    ('protecao_danificada','capas_contagens'),
    ('protecao_aplicada','capas_contagens'),
    ('ocorrencias_rh','controle_rh_ocorrencias'),
    ('atrasos_rh','controle_rh_ocorrencias'),
    ('faltas_rh','controle_rh_ocorrencias'),
    ('advertencias_rh','controle_rh_ocorrencias'),
    ('sem_uniforme_rh','controle_rh_ocorrencias'),
    ('sem_epi_rh','controle_rh_ocorrencias'),
    ('uso_celular_rh','controle_rh_ocorrencias'),
    ('ausencia_jornada_rh','controle_rh_ocorrencias'),
    ('reconhecimentos_rh','controle_rh_ocorrencias'),
    ('apontamentos_iniciados','operacao_apontamentos'),
    ('inicio_pontual','operacao_apontamentos'),
    ('horas_apontadas','operacao_apontamentos'),
    ('registros_campo','operacao_registros'),
    ('contatos_posvenda','posvenda_contatos'),
    ('posvenda_no_prazo','posvenda_contatos'),
    ('posvenda_atencao','posvenda_contatos'),
    ('recebimentos_compras','almox_recebimentos'),
    ('valor_compras_recebidas','almox_recebimentos'),
    ('valor_recebido','fin_baixas'),
    ('valor_pago','fin_baixas'),
    ('juros_pagos','fin_baixas'),
    ('descontos_concedidos','fin_baixas'),
    ('saldo_receber_vencido','fin_receber'),
    ('titulos_receber_vencidos','fin_receber'),
    ('saldo_pagar_vencido','fin_pagar'),
    ('titulos_pagar_vencidos','fin_pagar'),
    ('ocorrencias_operacionais','operacao_casos_automaticos'),
    ('op_atraso_inicio','operacao_casos_automaticos'),
    ('op_carregamento_incompleto','operacao_casos_automaticos'),
    ('op_entrega_incompleta','operacao_casos_automaticos'),
    ('op_coleta_incompleta','operacao_casos_automaticos'),
    ('op_confirmacao_entrega_atrasada','operacao_casos_automaticos'),
    ('op_confirmacao_coleta_atrasada','operacao_casos_automaticos'),
    ('op_retorno_pendente','operacao_casos_automaticos'),
    ('op_equipe_sem_escala','operacao_casos_automaticos'),
    ('op_equipe_incompleta','operacao_casos_automaticos'),
    ('op_caminhao_sem_escala','operacao_casos_automaticos'),
    ('op_checklist_incompleto','operacao_casos_automaticos'),
    ('op_evidencia_ausente','operacao_casos_automaticos'),
    ('op_posicionamento_incorreto','operacao_casos_automaticos'),
    ('op_uniforme_reprovado','operacao_casos_automaticos'),
    ('op_chegada_fora_area','operacao_casos_automaticos'),
    ('op_checkin_ausente','operacao_casos_automaticos'),
    ('op_checkin_atrasado','operacao_casos_automaticos'),
    ('op_checkout_ausente','operacao_casos_automaticos'),
    ('op_avaria_entrega','operacao_casos_automaticos'),
    ('op_divergencia_entrega','operacao_casos_automaticos'),
    ('op_divergencia_desmontagem_retorno','operacao_casos_automaticos'),
    ('op_protecao_insuficiente','operacao_casos_automaticos'),
    ('op_sem_protecao','operacao_casos_automaticos'),
    ('op_saida_sem_registro','operacao_casos_automaticos'),
    ('op_envio_reprovado','operacao_casos_automaticos'),
    ('op_revisao_sem_registro','operacao_casos_automaticos'),
    ('op_troca_solicitada','operacao_casos_automaticos'),
    ('op_alerta_motorista','operacao_casos_automaticos'),
    ('op_feedback_operacional_negativo','operacao_casos_automaticos'),
    ('op_perda','operacao_casos_automaticos'),
    ('op_divergencia_inventario','operacao_casos_automaticos'),
    ('op_estoque_material_negativo','operacao_casos_automaticos')
  ) v(k, t) where k = p.indicador;

  create temp table if not exists _mev(referencia text, dia date, pessoa_id uuid, setor text, valor numeric, descricao text) on commit drop;
  truncate _mev;
  if p.status = 'encerrada' then
    -- Meta fechada: os registros guardados no fechamento
    insert into _mev(referencia, dia, valor, descricao)
    select e->>'referencia', (e->>'dia')::date, nullif(e->>'valor','')::numeric, e->>'descricao'
    from public.metas_resultados r, jsonb_array_elements(coalesce(r.resultado->'evidencias','[]')) e
    where r.plano_id = p.id;
  else
    insert into _mev
    select f.referencia, f.dia, f.pessoa_id, f.setor, f.valor, f.descricao
    from public.metas_fatos(p_empresa, p.indicador, p.inicio, p.fim) f
    where (p.escopo <> 'pessoa' or f.pessoa_id = p.pessoa_id)
      and (p.escopo <> 'setor' or lower(btrim(f.setor)) = lower(btrim(p.setor)))
    order by f.dia desc, f.referencia
    limit lim;
  end if;

  with base as (
    select e.*, case when e.referencia ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then e.referencia::uuid end rid
    from _mev e
  ), fonte as (
    select b.*, x.*
    from base b
    left join lateral (
      select
        case tabela
          when 'acervo_retornos' then (select ar.pedido_id from acervo_retornos ar where ar.id = b.rid)
          when 'acervo_os' then (select ar.pedido_id from acervo_os o join acervo_retornos ar on ar.id = o.retorno_id where o.id = b.rid)
          when 'separacoes_pedidos' then b.rid
          when 'producao_etapas' then (select pi.pedido_id from producao_etapas pe join producao_itens pi on pi.id = pe.producao_item_id where pe.id = b.rid)
          when 'fin_baixas' then (select fr.pedido_id from fin_baixas fb join fin_receber fr on fr.id = fb.receber_id where fb.id = b.rid)
          when 'fin_receber' then (select fr.pedido_id from fin_receber fr where fr.id = b.rid)
          when 'operacao_apontamentos' then (select oe.pedido_id from operacao_apontamentos a join operacao_etapas oe on oe.id = a.etapa_id where a.id = b.rid)
          when 'operacao_registros' then (select oe.pedido_id from operacao_registros r join operacao_etapas oe on oe.id = r.etapa_id where r.id = b.rid)
          when 'comercial_retornos' then (select cr.pedido_id from comercial_retornos cr where cr.id = b.rid)
          when 'comercial_contatos' then (select cc.pedido_id from comercial_contatos cc where cc.id = b.rid)
          when 'capas_contagens' then (select cc.pedido_id from capas_contagens cc where cc.id = b.rid)
          when 'operacao_casos_automaticos' then (select case when c.dados->>'pedido_id' ~* '^[0-9a-f-]{36}$' then (c.dados->>'pedido_id')::uuid end from operacao_casos_automaticos c where c.id = b.rid)
        end pedido_id,
        case tabela
          when 'acervo_retornos' then (select ar.item_id from acervo_retornos ar where ar.id = b.rid)
          when 'acervo_os' then (select o.item_id from acervo_os o where o.id = b.rid)
          when 'acervo_inventario_itens' then case when split_part(b.referencia, ':', 2) ~* '^[0-9a-f-]{36}$' then split_part(b.referencia, ':', 2)::uuid end
          when 'producao_etapas' then (select case when pi.origem->>'item_id' ~* '^[0-9a-f-]{36}$' then (pi.origem->>'item_id')::uuid end from producao_etapas pe join producao_itens pi on pi.id = pe.producao_item_id where pe.id = b.rid)
          when 'qualidade_inspecoes' then (select q.item_id from qualidade_inspecoes q where q.id = b.rid)
          when 'capas_contagens' then (select cc.item_id from capas_contagens cc where cc.id = b.rid)
          when 'operacao_casos_automaticos' then (select case when c.dados->>'item_id' ~* '^[0-9a-f-]{36}$' then (c.dados->>'item_id')::uuid end from operacao_casos_automaticos c where c.id = b.rid)
        end item_id,
        case tabela
          when 'acervo_retornos' then (select jsonb_build_object('origem','Retorno do acervo','pessoa', ar.atualizado_por, 'fotos', coalesce(ar.evidencias,'[]'),
              'campos', jsonb_build_array(jsonb_build_array('Tipo', ar.tipo), jsonb_build_array('Quantidade', ar.quantidade), jsonb_build_array('Situação', ar.estado),
                jsonb_build_array('Origem', ar.origem), jsonb_build_array('O.S.', ar.os_numero), jsonb_build_array('Motivo', ar.motivo), jsonb_build_array('Custo', ar.custo)))
            from acervo_retornos ar where ar.id = b.rid)
          when 'acervo_os' then (select jsonb_build_object('origem','Ordem de serviço','pessoa', o.concluido_por, 'pessoa_nome', o.solicitante_nome, 'setor', o.setor,
              'fotos', coalesce((select ar.evidencias from acervo_retornos ar where ar.id = o.retorno_id),'[]'),
              'campos', jsonb_build_array(jsonb_build_array('O.S.', o.numero), jsonb_build_array('Setor', o.setor), jsonb_build_array('Quantidade', o.quantidade),
                jsonb_build_array('Situação', o.status), jsonb_build_array('Prazo', o.prazo), jsonb_build_array('Aberta em', o.criado_em), jsonb_build_array('Concluída em', o.concluido_em),
                jsonb_build_array('Pediu', o.solicitante_nome)))
            from acervo_os o where o.id = b.rid)
          when 'acervo_inventario_itens' then (select jsonb_build_object('origem','Inventário','pessoa', ii.contado_por,
              'campos', jsonb_build_array(jsonb_build_array('Saldo no sistema', ii.saldo_base), jsonb_build_array('Contado', ii.contado),
                jsonb_build_array('Diferença', ii.contado - ii.saldo_base), jsonb_build_array('Motivo', ii.motivo), jsonb_build_array('Contado em', ii.contado_em)))
            from acervo_inventario_itens ii where ii.inventario_id::text = split_part(b.referencia, ':', 1) and ii.item_id::text = split_part(b.referencia, ':', 2))
          when 'separacoes_pedidos' then (select jsonb_build_object('origem','Pedido','pessoa', sp.criado_por,
              'campos', jsonb_build_array(jsonb_build_array('Situação', sp.status_comercial), jsonb_build_array('Tipo do evento', sp.tipo_evento),
                jsonb_build_array('Valor total', sp.valor_total), jsonb_build_array('Entrega', sp.data_entrega), jsonb_build_array('Coleta', sp.data_coleta),
                jsonb_build_array('Criado em', sp.criado_em)))
            from separacoes_pedidos sp where sp.id = b.rid)
          when 'producao_etapas' then (select jsonb_build_object('origem','Produção','setor', pe.setor, 'pessoa_nome', pe.responsavel::text,
              'fotos', case when pi.origem->>'personalizacao_foto' is not null then jsonb_build_array(jsonb_build_object('url', pi.origem->>'personalizacao_foto')) else '[]' end,
              'campos', jsonb_build_array(jsonb_build_array('Etapa', pe.nome), jsonb_build_array('Setor', pe.setor), jsonb_build_array('Situação', pe.estado),
                jsonb_build_array('Horas previstas', pe.horas), jsonb_build_array('Fim previsto', pe.fim_previsto), jsonb_build_array('Concluída em', pe.concluida_em),
                jsonb_build_array('Quantidade feita', pe.quantidade_feita), jsonb_build_array('Motivo', pe.motivo)))
            from producao_etapas pe join producao_itens pi on pi.id = pe.producao_item_id where pe.id = b.rid)
          when 'fin_baixas' then (select jsonb_build_object('origem', case when fb.tipo = 'pagar' then 'Pagamento' else 'Recebimento' end, 'pessoa', fb.criado_por,
              'contraparte', coalesce(fr.cliente_nome, fp.fornecedor_nome),
              'campos', jsonb_build_array(jsonb_build_array('Data', fb.data), jsonb_build_array('Valor', fb.valor), jsonb_build_array('Juros', fb.juros),
                jsonb_build_array('Multa', fb.multa), jsonb_build_array('Desconto', fb.desconto), jsonb_build_array('Tarifa', fb.tarifa),
                jsonb_build_array('Líquido', fb.liquido), jsonb_build_array('Forma', fb.forma), jsonb_build_array('Conta', (select c.nome from fin_contas c where c.id = fb.conta_id)),
                jsonb_build_array('Documento', coalesce(fr.documento, fp.documento)), jsonb_build_array('Estornado em', fb.estornado_em)))
            from fin_baixas fb left join fin_receber fr on fr.id = fb.receber_id left join fin_pagar fp on fp.id = fb.pagar_id where fb.id = b.rid)
          when 'fin_receber' then (select jsonb_build_object('origem','Conta a receber','contraparte', fr.cliente_nome,
              'campos', jsonb_build_array(jsonb_build_array('Parcela', fr.parcela||'/'||fr.parcelas), jsonb_build_array('Vencimento', fr.vencimento),
                jsonb_build_array('Valor', fr.valor), jsonb_build_array('Recebido', fr.recebido), jsonb_build_array('Em aberto', fr.aberto),
                jsonb_build_array('Situação', fr.status), jsonb_build_array('Forma', fr.forma)))
            from fin_receber fr where fr.id = b.rid)
          when 'fin_pagar' then (select jsonb_build_object('origem','Conta a pagar','contraparte', fp.fornecedor_nome,
              'campos', jsonb_build_array(jsonb_build_array('Descrição', fp.descricao), jsonb_build_array('Documento', fp.documento), jsonb_build_array('Vencimento', fp.vencimento),
                jsonb_build_array('Valor', fp.valor), jsonb_build_array('Pago', fp.pago), jsonb_build_array('Em aberto', fp.aberto),
                jsonb_build_array('Situação', fp.status), jsonb_build_array('Origem', fp.origem), jsonb_build_array('Forma', fp.forma)))
            from fin_pagar fp where fp.id = b.rid)
          when 'qualidade_inspecoes' then (select jsonb_build_object('origem','Inspeção de qualidade','pessoa', q.criado_por,
              'fotos', coalesce(q.dados->'fotos','[]'),
              'campos', jsonb_build_array(jsonb_build_array('Resultado', coalesce(q.dados->>'resultado', q.dados->>'status')),
                jsonb_build_array('Observação', coalesce(q.dados->>'observacao', q.dados->>'obs')), jsonb_build_array('Inspecionado em', q.criado_em)))
            from qualidade_inspecoes q where q.id = b.rid)
          when 'posvenda_contatos' then (select jsonb_build_object('origem','Pós-venda','pessoa_nome', pv.feito_por_nome, 'contraparte', pv.cliente_nome,
              'cliente_id', pv.cliente_id,
              'campos', jsonb_build_array(jsonb_build_array('Situação', pv.status), jsonb_build_array('Telefone', pv.telefone), jsonb_build_array('Tentativas', pv.tentativas),
                jsonb_build_array('Precisa de atenção', case when pv.atencao then 'Sim' else 'Não' end), jsonb_build_array('Motivo', pv.motivo),
                jsonb_build_array('Observação', pv.observacao), jsonb_build_array('Concluída em', pv.concluido_em)))
            from posvenda_contatos pv where pv.id = b.rid)
          when 'operacao_apontamentos' then (select jsonb_build_object('origem','Apontamento da equipe','pessoa', a.funcionario_id, 'pessoa_nome', a.nome,
              'campos', jsonb_build_array(jsonb_build_array('Etapa', oe.tipo), jsonb_build_array('Início', a.inicio), jsonb_build_array('Fim', a.fim),
                jsonb_build_array('Duração', case when a.fim is not null then to_char(a.fim - a.inicio, 'HH24"h"MI') end), jsonb_build_array('Situação', a.status)))
            from operacao_apontamentos a left join operacao_etapas oe on oe.id = a.etapa_id where a.id = b.rid)
          when 'operacao_registros' then (select jsonb_build_object('origem','Registro de campo','pessoa_nome', r.autor::text,
              'fotos', coalesce(r.dados->'fotos', case when r.dados->>'foto' is not null then jsonb_build_array(jsonb_build_object('url', r.dados->>'foto')) else '[]' end),
              'campos', jsonb_build_array(jsonb_build_array('Etapa', oe.tipo), jsonb_build_array('Tipo de registro', r.tipo), jsonb_build_array('Registrado em', r.criado_em),
                jsonb_build_array('Observação', coalesce(r.dados->>'observacao', r.dados->>'obs'))))
            from operacao_registros r left join operacao_etapas oe on oe.id = r.etapa_id where r.id = b.rid)
          when 'comercial_retornos' then (select jsonb_build_object('origem','Retorno comercial','pessoa', coalesce(cr.executor_id, cr.responsavel_id),
              'campos', jsonb_build_array(jsonb_build_array('Prazo', cr.prazo), jsonb_build_array('Prazo original', cr.prazo_original), jsonb_build_array('Revisões', cr.revisoes),
                jsonb_build_array('Concluído em', cr.concluido_em), jsonb_build_array('Encerramento', cr.encerramento)))
            from comercial_retornos cr where cr.id = b.rid)
          when 'comercial_contatos' then (select jsonb_build_object('origem','Contato comercial','pessoa', cc.autor_id,
              'campos', jsonb_build_array(jsonb_build_array('Tipo', cc.tipo), jsonb_build_array('Situação', cc.situacao), jsonb_build_array('Canal', cc.canal),
                jsonb_build_array('Motivo', cc.motivo), jsonb_build_array('Observação', cc.observacao)))
            from comercial_contatos cc where cc.id = b.rid)
          when 'capas_contagens' then (select jsonb_build_object('origem','Material de proteção','pessoa', cc.usuario_id,
              'campos', jsonb_build_array(jsonb_build_array('Etapa', cc.etapa), jsonb_build_array('Esperado', cc.esperado), jsonb_build_array('Contado', cc.quantidade),
                jsonb_build_array('Danificadas', cc.danificadas), jsonb_build_array('Observação', cc.observacao), jsonb_build_array('Contado em', cc.contado_em)))
            from capas_contagens cc where cc.id = b.rid)
          when 'almox_recebimentos' then (select jsonb_build_object('origem','Recebimento de compra','pessoa_nome', coalesce(ar.concluido_por_nome, ar.criado_por_nome),
              'contraparte', ar.fornecedor_nome,
              'campos', jsonb_build_array(jsonb_build_array('Recebimento', ar.numero), jsonb_build_array('Nota fiscal', ar.numero_nf), jsonb_build_array('Valor', ar.valor_total),
                jsonb_build_array('Situação', ar.status), jsonb_build_array('Concluído em', ar.concluido_em), jsonb_build_array('Observação', ar.observacao)))
            from almox_recebimentos ar where ar.id = b.rid)
          when 'controle_rh_ocorrencias' then (select jsonb_build_object('origem','Ocorrência de RH','pessoa', o.funcionario_id, 'pessoa_nome', o.funcionario_nome, 'setor', o.setor,
              'campos', jsonb_build_array(jsonb_build_array('Tipo', o.tipo), jsonb_build_array('Data', o.data_ocorrencia), jsonb_build_array('Hora', o.hora_ocorrencia),
                jsonb_build_array('Observação', o.observacao), jsonb_build_array('Responsável', o.responsavel), jsonb_build_array('Registrado por', o.registrado_por)))
            from controle_rh_ocorrencias o where o.id = b.rid)
          when 'operacao_casos_automaticos' then (select jsonb_build_object('origem','Ocorrência operacional',
              'fotos', coalesce(c.dados->'fotos', c.dados->'evidencias', '[]'),
              'campos', jsonb_build_array(jsonb_build_array('Tipo', c.dados->>'tipo'), jsonb_build_array('Situação', c.dados->>'status'),
                jsonb_build_array('Etapa', c.dados->>'etapa'), jsonb_build_array('Decisão', c.dados->>'decisao'), jsonb_build_array('Motivo', c.dados->>'motivo'),
                jsonb_build_array('Observação', c.dados->>'observacao'), jsonb_build_array('Detectada em', c.primeira_deteccao)))
            from operacao_casos_automaticos c where c.id = b.rid)
        end info
    ) x on true
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'referencia', f.referencia, 'dia', f.dia, 'valor', f.valor, 'descricao', f.descricao,
      'origem', f.info->>'origem',
      'contraparte', f.info->>'contraparte',
      'setor', coalesce(f.info->>'setor', f.setor, fa.setor),
      'campos', f.info->'campos',
      'fotos', f.info->'fotos',
      'pedido', case when sp.id is not null then jsonb_build_object('id', sp.id, 'numero', sp.numero_pedido, 'cliente', sp.cliente_nome,
          'cliente_foto', ce.catalogo_logo_url, 'local', sp.local_nome, 'evento', sp.data_evento, 'tipo', sp.tipo_evento) end,
      'item', case when it.id is not null then jsonb_build_object('id', it.id, 'nome', coalesce(it.descricao_total, it.produto), 'codigo', it.codigo, 'foto', it.foto_url) end,
      'pessoa', case when coalesce(pf.id, fa.id) is not null or f.info->>'pessoa_nome' is not null then jsonb_build_object(
          'id', coalesce(pf.id, fa.id), 'nome', coalesce(pf.nome, fa.nome, nullif(f.info->>'pessoa_nome','')), 'foto', coalesce(pf.foto_url, fa.foto_url)) end
    )) order by f.dia desc, f.referencia), '[]')
  into saida
  from fonte f
  left join separacoes_pedidos sp on sp.id = f.pedido_id and sp.empresa_id = p_empresa
  left join clientes_empresas ce on ce.id = sp.cliente_id
  left join itens it on it.id = f.item_id and it.empresa_id = p_empresa
  left join funcionarios_acesso fa on fa.id = f.pessoa_id and fa.empresa_id = p_empresa
  left join funcionarios_acesso pf on pf.id = case when f.info->>'pessoa' ~* '^[0-9a-f-]{36}$' then (f.info->>'pessoa')::uuid end and pf.empresa_id = p_empresa;

  return jsonb_build_object('tabela', tabela, 'registros', saida, 'limite', lim);
end $$;

revoke all on function public.metas_evidencias(uuid, uuid, integer) from public, anon;
grant execute on function public.metas_evidencias(uuid, uuid, integer) to authenticated;
