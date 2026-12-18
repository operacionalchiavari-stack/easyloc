-- Relatórios do Financeiro por e-mail para a diretoria (17/12/2026).
-- Parâmetros › Financeiro › "Relatórios por e-mail": resumo diário, resumo semanal, fechamento do mês e alertas, cada um
-- com liga/desliga, lista de e-mails (vários), horário e as partes que entram. O envio usa a conexão de e-mail da empresa
-- (Gestão › Integrações › E-mail) e é feito pela Edge Function financeiro-relatorios, chamada a cada 15 minutos.
-- Os números vêm das mesmas funções das telas do Financeiro (fin_fluxo, fin_dre_centros…). Como o envio não tem usuário
-- logado, fin_pode passa a aceitar a marca acervo.relatorio_financeiro, que só fin_relatorio_dados (executável apenas pelo
-- servidor) liga, dentro da própria transação.

create table if not exists public.fin_relatorios_config(
 empresa_id uuid primary key references public.empresas(id) on delete cascade,
 config jsonb not null default '{}'::jsonb,
 atualizado_em timestamptz not null default now(),
 atualizado_por uuid);
alter table public.fin_relatorios_config enable row level security;  -- só pelas funções

create table if not exists public.fin_relatorios_envios(
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.empresas(id) on delete cascade,
 tipo text not null,                 -- diario | semanal | mensal | alertas | teste
 referencia text not null,           -- dia, semana, mês ou alerta (não repete)
 para jsonb,
 assunto text,
 status text not null default 'enviando' check (status in ('enviando','enviado','erro')),
 erro text,
 criado_por uuid,
 criado_em timestamptz not null default now(),
 unique (empresa_id, tipo, referencia));
alter table public.fin_relatorios_envios enable row level security;
drop policy if exists ler on public.fin_relatorios_envios;
create policy ler on public.fin_relatorios_envios for select using (eh_membro_empresa(empresa_id) and operacao_pode(empresa_id,'financeiro.fluxo.visualizar'));
drop policy if exists seguranca_2fa on public.fin_relatorios_envios;
create policy seguranca_2fa on public.fin_relatorios_envios as restrictive for all using ((select seguranca_2fa_ok())) with check ((select seguranca_2fa_ok()));

create or replace function public.fin_relatorios_padrao() returns jsonb language sql immutable as $$
 select jsonb_build_object(
  'diario', jsonb_build_object('ativo', false, 'emails', '[]'::jsonb, 'hora', '07:00',
    'secoes', jsonb_build_object('saldos', true, 'ontem', true, 'hoje', true, 'vencidos', true, 'proximos', true, 'previstos', true, 'aprovacao', true)),
  'semanal', jsonb_build_object('ativo', false, 'emails', '[]'::jsonb, 'dia_semana', 1, 'hora', '07:00',
    'secoes', jsonb_build_object('saldos', true, 'semana_passada', true, 'proxima_semana', true, 'eventos', true, 'inadimplencia', true, 'pagar_vencidos', true, 'menor_saldo', true)),
  'mensal', jsonb_build_object('ativo', false, 'emails', '[]'::jsonb, 'dia', 1, 'hora', '08:00',
    'secoes', jsonb_build_object('dre', true, 'comparacao', true, 'despesas', true, 'eventos', true, 'cnpjs', true, 'posicao', true)),
  'alertas', jsonb_build_object('ativo', false, 'emails', '[]'::jsonb,
    'saldo_negativo', jsonb_build_object('ativo', true, 'dias', 15),
    'saldo_minimo', jsonb_build_object('ativo', true),
    'pagar_grande', jsonb_build_object('ativo', true, 'valor', 5000, 'dias', 3),
    'recebimento_grande', jsonb_build_object('ativo', true, 'valor', 5000),
    'cancelado_grande', jsonb_build_object('ativo', true, 'valor', 5000),
    'atraso', jsonb_build_object('ativo', true, 'dias', 7, 'valor', 1000))) $$;

-- junta o padrão com o salvo (o que não foi salvo fica com o padrão)
create or replace function public.fin_relatorios_mesclar(p_salvo jsonb) returns jsonb language plpgsql immutable as $$
declare pad jsonb := fin_relatorios_padrao(); k text; s text; out jsonb := '{}'::jsonb; r jsonb; v jsonb;
begin
 for k in select jsonb_object_keys(pad) loop
  r := pad->k;
  for s in select jsonb_object_keys(pad->k) loop
   v := p_salvo->k->s;
   if v is null then continue; end if;
   if jsonb_typeof(pad->k->s) = 'object' and jsonb_typeof(v) = 'object' then r := jsonb_set(r, array[s], (pad->k->s) || v);
   else r := jsonb_set(r, array[s], v); end if;
  end loop;
  out := out || jsonb_build_object(k, r);
 end loop;
 return out;
end $$;

create or replace function public.fin_relatorios_config_ler(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare c jsonb;
begin
 if not (eh_membro_empresa(p_empresa) and (operacao_pode(p_empresa,'financeiro.fluxo.visualizar') or operacao_pode(p_empresa,'configuracoes.empresa.editar'))) then
  raise exception 'Sem acesso aos relatórios do Financeiro' using errcode='42501'; end if;
 select config into c from fin_relatorios_config where empresa_id = p_empresa;
 return jsonb_build_object('config', fin_relatorios_mesclar(coalesce(c, '{}'::jsonb)),
  'ultimos', coalesce((select jsonb_object_agg(tipo, jsonb_build_object('em', em, 'status', st, 'erro', er)) from (
     select distinct on (tipo) tipo, criado_em em, status st, erro er from fin_relatorios_envios where empresa_id = p_empresa order by tipo, criado_em desc) u), '{}'::jsonb),
  'pode_editar', operacao_pode(p_empresa,'configuracoes.empresa.editar') or operacao_pode(p_empresa,'financeiro.fluxo.editar'));
end $$;
grant execute on function public.fin_relatorios_config_ler(uuid) to authenticated;

create or replace function public.fin_relatorios_config_salvar(p_empresa uuid, p_config jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare limpo jsonb; k text; e text; lista jsonb;
begin
 if not (eh_membro_empresa(p_empresa) and (operacao_pode(p_empresa,'configuracoes.empresa.editar') or operacao_pode(p_empresa,'financeiro.fluxo.editar'))) then
  raise exception 'Sem permissão para alterar os relatórios do Financeiro' using errcode='42501'; end if;
 limpo := fin_relatorios_mesclar(coalesce(p_config, '{}'::jsonb));
 for k in select jsonb_object_keys(limpo) loop
  lista := '[]'::jsonb;
  for e in select lower(btrim(x)) from jsonb_array_elements_text(coalesce(limpo->k->'emails','[]'::jsonb)) x loop
   if e = '' then continue; end if;
   if e !~ '^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$' then raise exception 'E-mail inválido: %', e; end if;
   if not lista ? e then lista := lista || to_jsonb(e); end if;
  end loop;
  if jsonb_array_length(lista) > 20 then raise exception 'No máximo 20 e-mails por relatório'; end if;
  if (limpo->k->>'ativo')::boolean and jsonb_array_length(lista) = 0 then
   raise exception 'Informe pelo menos um e-mail para o relatório "%"', case k when 'diario' then 'Resumo diário' when 'semanal' then 'Resumo semanal' when 'mensal' then 'Fechamento do mês' else 'Alertas' end; end if;
  limpo := jsonb_set(limpo, array[k,'emails'], lista);
  if limpo->k ? 'hora' and coalesce(limpo->k->>'hora','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Horário inválido'; end if;
 end loop;
 insert into fin_relatorios_config(empresa_id, config, atualizado_em, atualizado_por) values (p_empresa, limpo, now(), auth.uid())
 on conflict (empresa_id) do update set config = excluded.config, atualizado_em = now(), atualizado_por = auth.uid();
 return limpo;
end $$;
grant execute on function public.fin_relatorios_config_salvar(uuid, jsonb) to authenticated;

-- fin_pode: aceita o servidor montando um relatório (marca ligada só dentro de fin_relatorio_dados).
create or replace function public.fin_pode(p_empresa uuid, p_chave text) returns boolean
language sql stable security definer set search_path to 'public' as $function$
 select (auth.uid() is not null and (public.funcionario_pode(p_empresa, auth.uid(), p_chave)
   or (p_chave = 'financeiro.fluxo.visualizar' and current_setting('acervo.posvenda_documento', true) = 'sim')))
  or (p_chave = 'financeiro.fluxo.visualizar' and current_setting('acervo.relatorio_financeiro', true) = 'sim');
$function$;

-- Dados de um relatório (só o servidor executa).
create or replace function public.fin_relatorio_dados(p_empresa uuid, p_tipo text, p_ref date, p_opcoes jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare out jsonb := jsonb_build_object('tipo', p_tipo, 'ref', p_ref);
 v_ini date; v_fim date; a_ini date; a_fim date; o jsonb := coalesce(p_opcoes, '{}'::jsonb);
begin
 perform set_config('acervo.relatorio_financeiro', 'sim', true);
 out := out || jsonb_build_object('empresa', (select jsonb_build_object('nome', coalesce(nullif(e.nome,''), e.razao_social), 'logo_url', e.logo_url) from empresas e where e.id = p_empresa));

 -- saldos das contas (todos os relatórios)
 out := out || jsonb_build_object('saldos', coalesce((select jsonb_agg(jsonb_build_object('nome', c.nome, 'tipo', c.tipo, 'saldo', round(s.saldo,2), 'minimo', c.saldo_minimo) order by s.saldo desc)
   from fin_saldos(p_empresa) s join fin_contas c on c.id = s.conta_id where c.ativo), '[]'::jsonb));

 if p_tipo = 'diario' then
  out := out || jsonb_build_object(
   'ontem', jsonb_build_object(
     'entrou', (select coalesce(sum(b.valor + b.juros + b.multa - b.desconto),0) from fin_baixas b where b.empresa_id = p_empresa and b.tipo='receber' and b.estornado_em is null and b.data = p_ref - 1),
     'saiu', (select coalesce(sum(b.valor + b.juros + b.multa - b.desconto),0) from fin_baixas b where b.empresa_id = p_empresa and b.tipo='pagar' and b.estornado_em is null and b.data = p_ref - 1),
     'recebimentos', coalesce((select jsonb_agg(x order by (x->>'valor')::numeric desc) from (select jsonb_build_object('quem', coalesce(r.cliente_nome,'—'), 'pedido', r.pedido_numero, 'valor', b.valor + b.juros + b.multa - b.desconto) x
        from fin_baixas b join fin_receber r on r.id = b.receber_id where b.empresa_id = p_empresa and b.tipo='receber' and b.estornado_em is null and b.data = p_ref - 1 order by b.valor desc limit 15) q), '[]'::jsonb),
     'pagamentos', coalesce((select jsonb_agg(x order by (x->>'valor')::numeric desc) from (select jsonb_build_object('quem', coalesce(t.fornecedor_nome,'—'), 'descricao', t.descricao, 'valor', b.valor + b.juros + b.multa - b.desconto) x
        from fin_baixas b join fin_pagar t on t.id = b.pagar_id where b.empresa_id = p_empresa and b.tipo='pagar' and b.estornado_em is null and b.data = p_ref - 1 order by b.valor desc limit 15) q), '[]'::jsonb)),
   'hoje_receber', coalesce((select jsonb_agg(jsonb_build_object('quem', coalesce(r.cliente_nome,'—'), 'pedido', r.pedido_numero, 'valor', r.aberto) order by r.aberto desc)
      from fin_receber r where r.empresa_id = p_empresa and r.status in ('aberto','parcial') and r.aberto > 0 and coalesce(r.programado_para, r.vencimento) = p_ref), '[]'::jsonb),
   'hoje_pagar', coalesce((select jsonb_agg(jsonb_build_object('quem', coalesce(t.fornecedor_nome,'—'), 'descricao', t.descricao, 'valor', t.aberto) order by t.aberto desc)
      from fin_pagar t where t.empresa_id = p_empresa and t.status not in ('pago','cancelado') and t.aberto > 0 and coalesce(t.programado_para, t.vencimento) = p_ref), '[]'::jsonb),
   'previstos', (select jsonb_build_object('valor', coalesce(sum(valor),0), 'qtd', count(*)) from fin_recebimentos_previstos_base(p_empresa) where dia between p_ref and p_ref + 6),
   'aprovacao', (select jsonb_build_object('qtd', count(*), 'valor', coalesce(sum(aberto),0)) from fin_pagar where empresa_id = p_empresa and aprovacao = 'pendente' and status not in ('pago','cancelado')));
 end if;

 if p_tipo in ('diario','semanal','mensal') then
  out := out || jsonb_build_object(
   'vencidos', jsonb_build_object(
     'receber', (select jsonb_build_object('qtd', count(*), 'valor', coalesce(sum(aberto),0)) from fin_receber where empresa_id = p_empresa and status in ('aberto','parcial') and aberto > 0 and coalesce(programado_para, vencimento) < p_ref),
     'pagar', (select jsonb_build_object('qtd', count(*), 'valor', coalesce(sum(aberto),0)) from fin_pagar where empresa_id = p_empresa and status not in ('pago','cancelado') and aberto > 0 and coalesce(programado_para, vencimento) < p_ref),
     'receber_lista', coalesce((select jsonb_agg(x) from (select jsonb_build_object('quem', coalesce(cliente_nome,'—'), 'pedido', pedido_numero, 'vencimento', coalesce(programado_para, vencimento), 'dias', p_ref - coalesce(programado_para, vencimento), 'valor', aberto) x
        from fin_receber where empresa_id = p_empresa and status in ('aberto','parcial') and aberto > 0 and coalesce(programado_para, vencimento) < p_ref order by aberto desc limit 10) q), '[]'::jsonb),
     'pagar_lista', coalesce((select jsonb_agg(x) from (select jsonb_build_object('quem', coalesce(fornecedor_nome,'—'), 'descricao', descricao, 'vencimento', coalesce(programado_para, vencimento), 'dias', p_ref - coalesce(programado_para, vencimento), 'valor', aberto) x
        from fin_pagar where empresa_id = p_empresa and status not in ('pago','cancelado') and aberto > 0 and coalesce(programado_para, vencimento) < p_ref order by aberto desc limit 10) q), '[]'::jsonb)),
   'aberto', jsonb_build_object(
     'receber', (select coalesce(sum(aberto),0) from fin_receber where empresa_id = p_empresa and status in ('aberto','parcial')),
     'pagar', (select coalesce(sum(aberto),0) from fin_pagar where empresa_id = p_empresa and status not in ('pago','cancelado'))),
   'fluxo', coalesce((select jsonb_agg(jsonb_build_object('dia', f.dia, 'entrada', f.previsto_entrada, 'saida', f.previsto_saida, 'saldo', f.saldo_previsto) order by f.dia)
      from fin_fluxo(p_empresa, p_ref, p_ref + case when p_tipo = 'diario' then 6 else 29 end) f), '[]'::jsonb));
 end if;

 if p_tipo = 'semanal' then
  v_ini := p_ref - 7; v_fim := p_ref - 1;
  out := out || jsonb_build_object('semana', jsonb_build_object('ini', v_ini, 'fim', v_fim,
     'entrou', (select coalesce(sum(valor + juros + multa - desconto),0) from fin_baixas where empresa_id = p_empresa and tipo='receber' and estornado_em is null and data between v_ini and v_fim),
     'saiu', (select coalesce(sum(valor + juros + multa - desconto),0) from fin_baixas where empresa_id = p_empresa and tipo='pagar' and estornado_em is null and data between v_ini and v_fim)),
   'eventos_passados', (select jsonb_build_object('qtd', count(*), 'valor', coalesce(sum(valor_total),0)) from separacoes_pedidos where empresa_id = p_empresa and status_comercial in ('aprovado','finalizado','enviado') and status <> 'cancelado' and data_evento between v_ini and v_fim),
   'eventos_proximos', coalesce((select jsonb_agg(jsonb_build_object('numero', numero_pedido, 'cliente', cliente_nome, 'data', data_evento, 'local', local_nome, 'valor', valor_total) order by data_evento)
      from separacoes_pedidos where empresa_id = p_empresa and status_comercial in ('aprovado','finalizado','enviado') and status <> 'cancelado' and data_evento between p_ref and p_ref + 6), '[]'::jsonb),
   'fechados', (select jsonb_build_object('qtd', count(distinct h.pedido_id), 'valor', coalesce(sum(distinct p.valor_total),0)) from comercial_historico h join separacoes_pedidos p on p.id = h.pedido_id
      where h.empresa_id = p_empresa and h.criado_em >= v_ini and h.criado_em < p_ref and h.descricao ilike '%→ Reservado%'));
 end if;

 if p_tipo = 'mensal' then
  v_ini := date_trunc('month', p_ref - 1)::date; v_fim := (date_trunc('month', p_ref - 1) + interval '1 month - 1 day')::date;
  a_ini := (v_ini - interval '1 month')::date; a_fim := v_ini - 1;
  out := out || jsonb_build_object('mes', jsonb_build_object('ini', v_ini, 'fim', v_fim),
   'dre', jsonb_build_object(
     'competencia', (select jsonb_build_object('entrada', coalesce(sum(previsto) filter (where tipo='entrada'),0), 'saida', coalesce(sum(previsto) filter (where tipo='saida'),0)) from fin_dre_centros(p_empresa, v_ini, v_fim)),
     'caixa', (select jsonb_build_object('entrada', coalesce(sum(realizado) filter (where tipo='entrada'),0), 'saida', coalesce(sum(realizado) filter (where tipo='saida'),0)) from fin_dre_caixa_centros(p_empresa, v_ini, v_fim)),
     'competencia_ant', (select jsonb_build_object('entrada', coalesce(sum(previsto) filter (where tipo='entrada'),0), 'saida', coalesce(sum(previsto) filter (where tipo='saida'),0)) from fin_dre_centros(p_empresa, a_ini, a_fim)),
     'caixa_ant', (select jsonb_build_object('entrada', coalesce(sum(realizado) filter (where tipo='entrada'),0), 'saida', coalesce(sum(realizado) filter (where tipo='saida'),0)) from fin_dre_caixa_centros(p_empresa, a_ini, a_fim)),
     'despesas', coalesce((select jsonb_agg(x) from (select jsonb_build_object('categoria', coalesce(categoria,'Sem categoria'), 'valor', sum(previsto)) x
        from fin_dre_centros(p_empresa, v_ini, v_fim) where tipo='saida' group by categoria having sum(previsto) > 0 order by sum(previsto) desc limit 10) q), '[]'::jsonb),
     'receitas', coalesce((select jsonb_agg(x) from (select jsonb_build_object('categoria', coalesce(categoria,'Sem categoria'), 'valor', sum(previsto)) x
        from fin_dre_centros(p_empresa, v_ini, v_fim) where tipo='entrada' group by categoria having sum(previsto) > 0 order by sum(previsto) desc limit 8) q), '[]'::jsonb)),
   'eventos', (select jsonb_build_object('qtd', count(*), 'receita', coalesce(sum(receita),0), 'custos', coalesce(sum(custos),0), 'revisados', count(*) filter (where revisados),
        'lista', coalesce(jsonb_agg(jsonb_build_object('numero', numero_pedido, 'cliente', cliente_nome, 'data', data_evento, 'receita', receita, 'custos', custos, 'sobra', receita - custos) order by receita - custos desc), '[]'::jsonb))
      from (select p.numero_pedido, p.cliente_nome, p.data_evento,
              coalesce(p.valor_total,0) - coalesce(f.credito,0) + coalesce(f.cobranca,0) receita,
              coalesce((select sum(c.valor) from fin_custos_evento c where c.pedido_id = p.id and c.cancelado_em is null),0) custos,
              exists(select 1 from fin_resultados_revisados rr where rr.pedido_id = p.id) revisados
            from separacoes_pedidos p left join fin_posicoes_finais f on f.pedido_id = p.id and f.status = 'confirmado'
            where p.empresa_id = p_empresa and p.status_comercial in ('aprovado','enviado','finalizado') and p.status <> 'cancelado' and p.data_evento between v_ini and v_fim) e),
   'cnpjs', coalesce((select jsonb_agg(jsonb_build_object('nome', c.razao_social, 'cnpj', c.cnpj, 'entrou', m.entrou, 'saiu', m.saiu, 'entrada_min', l.entrada_min, 'entrada_max', l.entrada_max) order by c.prioridade)
      from fin_cnpjs c join fin_cnpjs_movimento(p_empresa, v_ini, v_fim) m on m.cnpj_id = c.id cross join lateral fin_cnpj_lim(c.id, v_ini) l where c.empresa_id = p_empresa and c.ativo), '[]'::jsonb));
 end if;

 if p_tipo = 'alertas' then
  out := out || jsonb_build_object(
   'saldo_negativo', (select jsonb_build_object('dia', f.dia, 'saldo', f.saldo_previsto) from fin_fluxo(p_empresa, p_ref, p_ref + greatest(1, least(90, coalesce((o->>'dias_saldo')::int, 15)))) f where f.saldo_previsto < 0 order by f.dia limit 1),
   'pagar_grande', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'quem', coalesce(fornecedor_nome,'—'), 'descricao', descricao, 'vencimento', coalesce(programado_para, vencimento), 'valor', aberto))
      from fin_pagar where empresa_id = p_empresa and status not in ('pago','cancelado') and aberto >= coalesce((o->>'valor_pagar')::numeric, 5000)
       and coalesce(programado_para, vencimento) between p_ref and p_ref + coalesce((o->>'dias_pagar')::int, 3)), '[]'::jsonb),
   'recebimento_grande', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'quem', coalesce(r.cliente_nome,'—'), 'pedido', r.pedido_numero, 'data', b.data, 'valor', b.valor + b.juros + b.multa - b.desconto))
      from fin_baixas b join fin_receber r on r.id = b.receber_id where b.empresa_id = p_empresa and b.tipo='receber' and b.estornado_em is null and b.created_at > now() - interval '2 days'
       and b.valor + b.juros + b.multa - b.desconto >= coalesce((o->>'valor_receb')::numeric, 5000)), '[]'::jsonb),
   'cancelado_grande', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'numero', numero_pedido, 'cliente', cliente_nome, 'valor', valor_total, 'motivo', observacoes->'cancelamento'->>'motivo'))
      from separacoes_pedidos where empresa_id = p_empresa and status_comercial = 'cancelado' and coalesce(valor_total,0) >= coalesce((o->>'valor_cancel')::numeric, 5000)
       and coalesce(nullif(observacoes->'cancelamento'->>'data','')::timestamptz, atualizado_em) > now() - interval '2 days'), '[]'::jsonb),
   'atraso', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'quem', coalesce(cliente_nome,'—'), 'pedido', pedido_numero, 'vencimento', coalesce(programado_para, vencimento), 'dias', p_ref - coalesce(programado_para, vencimento), 'valor', aberto))
      from fin_receber where empresa_id = p_empresa and status in ('aberto','parcial') and aberto >= coalesce((o->>'valor_atraso')::numeric, 1000)
       and p_ref - coalesce(programado_para, vencimento) >= coalesce((o->>'dias_atraso')::int, 7)), '[]'::jsonb),
   'saldo_minimo', coalesce((select jsonb_agg(jsonb_build_object('conta', c.nome, 'saldo', round(s.saldo,2), 'minimo', c.saldo_minimo))
      from fin_saldos(p_empresa) s join fin_contas c on c.id = s.conta_id where c.ativo and coalesce(c.saldo_minimo,0) > 0 and s.saldo < c.saldo_minimo), '[]'::jsonb));
 end if;
 return out;
end $$;
revoke all on function public.fin_relatorio_dados(uuid, text, date, jsonb) from public, anon, authenticated;
grant execute on function public.fin_relatorio_dados(uuid, text, date, jsonb) to service_role;

-- Rotina: a cada 15 minutos chama a Edge Function (mesmo segredo do app-push).
create or replace function public.fin_relatorios_disparar() returns void
language plpgsql security definer set search_path=public as $$
declare c app_push_config;
begin
 select * into c from app_push_config where id = 1;
 if c.url is null then return; end if;
 perform net.http_post(url := replace(c.url, '/app-push', '/financeiro-relatorios'), body := jsonb_build_object('action', 'rotina'),
   headers := jsonb_build_object('Content-Type', 'application/json', 'x-app-push-segredo', c.segredo));
exception when others then raise warning 'fin_relatorios_disparar: %', sqlerrm;
end $$;
revoke all on function public.fin_relatorios_disparar() from public, anon, authenticated;

select cron.unschedule('fin-relatorios-email') where exists (select 1 from cron.job where jobname = 'fin-relatorios-email');
select cron.schedule('fin-relatorios-email', '*/15 * * * *',
 $c$select public.fin_relatorios_disparar() where exists (select 1 from public.fin_relatorios_config where config::text like '%"ativo": true%')$c$);
