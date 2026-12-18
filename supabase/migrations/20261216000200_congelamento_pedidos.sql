-- Congelamento (16/12/2026): pedido em Pré-reserva/Reservado e pedido enviado pelo decorador não mudam quando o cadastro muda.
-- 1) link do cliente (pagar.html): as linhas usam o preço gravado no pedido (observacoes.itens_comerciais), não o de hoje;
--    os dados da empresa vêm de observacoes.empresa_snapshot quando o pedido saiu do orçamento.
-- 2) pedido enviado pelo decorador: o pedido_snapshot passa a guardar locação e reposição de cada item.
-- 3) foto de hoje para o que já existe: projetos enviados ganham os preços de hoje no snapshot; pedidos fora do orçamento
--    ganham as regras de frete/montagem (observacoes.regras_logistica) e a empresa (observacoes.empresa_snapshot) de hoje.
-- A tela do pedido grava regras_logistica e empresa_snapshot a cada salvamento e, em pedido congelado, usa as gravadas.

CREATE OR REPLACE FUNCTION public.pagamento_link_pedido_base(p_pedido uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p separacoes_pedidos%rowtype; v_dados jsonb; v_lista jsonb; v_amb jsonb := '[]'::jsonb; a jsonb; v_itens jsonb; v_soltos jsonb; v_ids text[]; v_end text; v_foto text;
begin
  select * into p from separacoes_pedidos where id = p_pedido;
  if not found then return null; end if;
  v_dados := coalesce(p.observacoes->'projeto_comercial'->'dados', '{}'::jsonb);
  v_lista := case when jsonb_typeof(v_dados->'ambientes') = 'array' then v_dados->'ambientes' else '[]'::jsonb end;

  for a in select * from jsonb_array_elements(v_lista) loop
    select coalesce(jsonb_agg(jsonb_build_object(
             'item_id', l.linha->>'item_id', 'quantidade', l.linha->'quantidade', 'nome', l.linha->>'nome', 'observacao', l.linha->>'observacao',
             'personalizacao_id', l.linha->>'personalizacao_id', 'personalizacao_nome', coalesce(pz.tipo, l.linha->>'personalizacao_nome'),
             'personalizacao_valor', l.linha->'personalizacao_valor', 'personalizacao_escolhas', l.linha->'personalizacao_escolhas') order by l.ord), '[]'::jsonb) into v_itens
      from jsonb_array_elements(case when jsonb_typeof(a->'itens') = 'array' then a->'itens' else '[]'::jsonb end) with ordinality l(linha, ord)
      left join personalizacoes pz on pz.id = nullif(l.linha->>'personalizacao_id', '')::uuid;
    v_amb := v_amb || jsonb_build_object('id', a->>'id', 'nome', a->>'nome', 'notas', a->>'notas', 'itens', v_itens,
      'renders', coalesce((select jsonb_agg(jsonb_build_object('url', r->>'url', 'origem', r->>'origem', 'jogos', r->'jogos'))
                             from jsonb_array_elements(case when jsonb_typeof(a->'renders') = 'array' then a->'renders' else '[]'::jsonb end) r
                            where nullif(r->>'url', '') is not null), '[]'::jsonb));
  end loop;

  -- item do pedido fora dos ambientes: "Outros itens" (pedido antigo: "Itens do pedido")
  select coalesce(array_agg(li->>'item_id'), '{}') into v_ids
    from jsonb_array_elements(v_lista) ad, jsonb_array_elements(case when jsonb_typeof(ad->'itens') = 'array' then ad->'itens' else '[]'::jsonb end) li;
  select coalesce(jsonb_agg(jsonb_build_object('item_id', s.item_id, 'quantidade', s.qtd, 'nome', s.nome)), '[]'::jsonb) into v_soltos
    from (select si.item_id, max(si.item_nome) nome, sum(si.quantidade_solicitada) qtd from separacoes_itens si
           where si.separacao_pedido_id = p_pedido and si.item_id is not null and not (si.item_id::text = any(v_ids)) group by si.item_id) s;
  if jsonb_array_length(v_soltos) > 0 then
    v_amb := v_amb || jsonb_build_object('id', 'outros', 'nome', case when jsonb_array_length(v_amb) > 0 then 'Outros itens' else 'Itens do pedido' end, 'itens', v_soltos, 'renders', '[]'::jsonb);
  end if;

  if p.local_id is not null then
    select trim(both ', ' from coalesce(l.endereco, '') || case when nullif(l.numero_endereco, '') is not null and position(l.numero_endereco in coalesce(l.endereco, '')) = 0 then ', ' || l.numero_endereco else '' end)
      into v_end from locais_empresas l where l.id = p.local_id;
  end if;
  select c.catalogo_logo_url into v_foto from clientes_empresas c where c.empresa_id = p.empresa_id and c.nome_razao = p.cliente_nome limit 1;

  return jsonb_build_object(
    'nome', p.cliente_nome, 'numero', p.numero_pedido, 'status', p.status_comercial, 'pre_reserva_ate', p.pre_reserva_ate,
    'data_evento', p.data_evento, 'data_evento_fim', p.data_evento_fim, 'data_entrega', p.data_entrega, 'data_coleta', p.data_coleta,
    'hora_entrega', p.observacoes->>'horario_entrega', 'hora_coleta', p.observacoes->>'horario_coleta',
    'local', p.local_nome, 'endereco', nullif(v_end, ''), 'cliente_foto', case when v_foto ~* '^https?:' then v_foto end,
    'valor_total', p.valor_total, 'valores', p.observacoes->'valores',
    'ambientes', v_amb,
    'servicos', coalesce((select jsonb_agg(jsonb_build_object('nome', s->>'nome', 'quantidade', s->'quantidade', 'valor', s->'valor', 'data', s->>'data', 'hora', s->>'hora'))
                            from jsonb_array_elements(case when jsonb_typeof(v_dados->'servicos') = 'array' then v_dados->'servicos' else '[]'::jsonb end) s), '[]'::jsonb),
    'cadastro', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'produto', i.produto, 'produto_base', i.produto_base, 'descricao_total', i.descricao_total, 'foto_url', i.foto_url,
                 'referencia', i.referencia, 'codigo', i.codigo, 'categoria', i.categoria, 'largura', i.largura, 'altura', i.altura, 'profundidade', i.profundidade,
                 'valor_locacao', coalesce((select (c->>'valor_locacao')::numeric from jsonb_array_elements(case when jsonb_typeof(p.observacoes->'itens_comerciais')='array' then p.observacoes->'itens_comerciais' else '[]'::jsonb end) c where c->>'item_id'=i.id::text and c->>'valor_locacao' is not null limit 1), i.valor_locacao),
                 'valor_reposicao', coalesce((select (c->>'valor_reposicao')::numeric from jsonb_array_elements(case when jsonb_typeof(p.observacoes->'itens_comerciais')='array' then p.observacoes->'itens_comerciais' else '[]'::jsonb end) c where c->>'item_id'=i.id::text and coalesce((c->>'valor_reposicao')::numeric,0)>0 limit 1), i.valor_reposicao)))
                 from itens i where i.empresa_id = p.empresa_id and i.id::text in (
                   select x->>'item_id' from jsonb_array_elements(v_amb) am, jsonb_array_elements(am->'itens') x)), '[]'::jsonb),
    'plantas', (select l.plantas from pagamento_links l where l.pedido_id = p_pedido));
end $function$;

CREATE OR REPLACE FUNCTION public.pagamento_link_abrir(p_slug text, p_pin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v jsonb; p record; e record; v_itens jsonb;
begin
  v := pagamento_link_conferir(p_slug, p_pin);
  if v ? 'erro' then return v; end if;
  select numero_pedido, cliente_nome, data_evento, data_evento_fim, observacoes into p from separacoes_pedidos where id = (v->>'pedido_id')::uuid;
  select nome, logo_url into e from empresas where id = (v->>'empresa_id')::uuid;
  select coalesce(jsonb_agg((i || jsonb_build_object('pix', (
           select jsonb_build_object('qr_code', g.qr_code, 'qr_code_base64', g.qr_code_base64, 'expira_em', g.expires_at, 'valor', g.amount)
             from payment_gateway_payments g
            where g.receber_id = (i->>'id')::uuid and g.paid_at is null and g.cancelled_at is null
              and g.status in ('pending', 'in_process') and (g.expires_at is null or g.expires_at > now() + interval '1 minute')
            order by g.created_at desc limit 1))) - 'conta_id' order by (i->>'numero')::int), '[]'::jsonb)
    into v_itens from jsonb_array_elements(pagamento_link_itens((v->>'pedido_id')::uuid)) i;
  return jsonb_build_object('ok', true,
    'empresa', coalesce(case when jsonb_typeof(p.observacoes->'empresa_snapshot')='object' then p.observacoes->'empresa_snapshot' end, jsonb_build_object('nome', e.nome, 'logo_url', e.logo_url)),
    'pedido', jsonb_build_object('numero', p.numero_pedido, 'cliente', p.cliente_nome, 'data_evento', p.data_evento, 'data_evento_fim', p.data_evento_fim),
    'detalhe', pagamento_link_pedido((v->>'pedido_id')::uuid),
    'pagamentos', v_itens);
end $function$;

CREATE OR REPLACE FUNCTION public.projeto_enviar_pedido(p_token text DEFAULT NULL::text, p_empresa_id uuid DEFAULT NULL::uuid, p_id uuid DEFAULT NULL::uuid, p_observacao text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare c jsonb; r public.projetos; snap jsonb; total int;
begin
  c := public.projeto_ctx(p_token, p_empresa_id);
  r := public.projeto_do_chamador(c, p_id);
  select coalesce(jsonb_agg(q.amb order by q.aord), '[]'::jsonb) into snap from (
    select t.aord, jsonb_build_object('ambiente', t.a->>'nome', 'itens', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'item_id', x.i->>'item_id', 'quantidade', coalesce((x.i->>'quantidade')::int, 1),
                 'nome', trim(concat_ws(' ', nullif(it.produto_base,''), it.produto)),
                 'referencia', it.referencia, 'categoria', it.categoria,
                 'valor_locacao', it.valor_locacao, 'valor_reposicao', it.valor_reposicao) order by x.ord), '[]'::jsonb)
          from jsonb_array_elements(coalesce(t.a->'itens', '[]'::jsonb)) with ordinality as x(i, ord)
          left join public.itens it on it.id::text = x.i->>'item_id' and it.empresa_id = r.empresa_id)) as amb
    from jsonb_array_elements(r.dados->'ambientes') with ordinality as t(a, aord)
  ) q;
  select coalesce(sum(coalesce((i->>'quantidade')::int, 1)), 0) into total
    from jsonb_array_elements(r.dados->'ambientes') a, jsonb_array_elements(coalesce(a->'itens', '[]'::jsonb)) i;
  if total = 0 then raise exception 'Adicione ao menos um item ao projeto antes de enviar o pedido'; end if;
  update public.projetos set status = 'pedido_enviado', pedido_enviado_em = now(), pedido_observacao = nullif(btrim(coalesce(p_observacao,'')),''),
         pedido_snapshot = jsonb_build_object('ambientes', snap, 'total_itens', total, 'enviado_em', now()), updated_at = now()
   where id = r.id returning * into r;
  return public.projeto_resumo(r);
end; $function$;

update public.projetos pj set pedido_snapshot = jsonb_set(pj.pedido_snapshot, '{ambientes}', (
  select coalesce(jsonb_agg(jsonb_set(a, '{itens}', (
     select coalesce(jsonb_agg(x || jsonb_build_object('valor_locacao', it.valor_locacao, 'valor_reposicao', it.valor_reposicao) order by o), '[]'::jsonb)
       from jsonb_array_elements(coalesce(a->'itens','[]'::jsonb)) with ordinality t(x,o)
       left join public.itens it on it.id::text = x->>'item_id' and it.empresa_id = pj.empresa_id)) order by ao), '[]'::jsonb)
    from jsonb_array_elements(pj.pedido_snapshot->'ambientes') with ordinality s(a,ao)))
 where jsonb_typeof(pj.pedido_snapshot->'ambientes') = 'array'
   and not exists (select 1 from jsonb_array_elements(pj.pedido_snapshot->'ambientes') a, jsonb_array_elements(coalesce(a->'itens','[]'::jsonb)) x where x ? 'valor_locacao');

update public.separacoes_pedidos sp set observacoes = coalesce(sp.observacoes,'{}'::jsonb)
  || case when jsonb_typeof(sp.observacoes->'regras_logistica') = 'object' then '{}'::jsonb else jsonb_build_object('regras_logistica', jsonb_build_object(
       'caminhao', (select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'nome',c.nome,'volume_maximo',c.volume_maximo,'valor_km',c.valor_km,'ativo',c.ativo)),'[]'::jsonb) from public.categorias_caminhao c where c.empresa_id = sp.empresa_id and c.ativo),
       'montagem', (select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'combinacao',m.combinacao,'qtd_montadores',m.qtd_montadores,'ordem',m.ordem,'ativo',m.ativo) order by m.ordem),'[]'::jsonb) from public.categorias_montagem m where m.empresa_id = sp.empresa_id and m.ativo),
       'montagem_cfg', (select jsonb_build_object('montagem_minima',coalesce(ec.montagem_minima,0),'montagem_maxima',coalesce(ec.montagem_maxima,0),'diaria_montador',coalesce(ec.diaria_montador,0)) from public.empresas_configuracoes ec where ec.empresa_id = sp.empresa_id limit 1),
       'abs_frete', (select coalesce(f.absorcao_frete_percent,0) from public.empresa_financeiro f where f.empresa_id = sp.empresa_id limit 1),
       'abs_montagem', (select coalesce(f.absorcao_montagem_percent,0) from public.empresa_financeiro f where f.empresa_id = sp.empresa_id limit 1),
       'em', now(), 'origem', 'foto de 16/12/2026')) end
  || case when jsonb_typeof(sp.observacoes->'empresa_snapshot') = 'object' then '{}'::jsonb
          else jsonb_build_object('empresa_snapshot', (select jsonb_build_object('nome', coalesce(e.nome,''), 'logo_url', coalesce(e.logo_url,'')) from public.empresas e where e.id = sp.empresa_id)) end
 where coalesce(sp.status_comercial,'orcamento') <> 'orcamento';
