-- Etapa realizada (27/12/2026). O cronograma passa a saber o que ACONTECEU, não só o que estava planejado.
-- Quando a operação conclui uma etapa (separação, carregamento, entrega, coleta, descarregamento, triagem da volta),
-- a etapa guarda quando foi feita. Se foi em outro dia, a etapa vai para o dia real (o planejado continua em
-- data_sugerida), o Comercial e a Logística são avisados e o histórico do pedido registra. Se foi ANTES do dia
-- marcado, o que estava reservado para aquele dia (vagas de free, Uber e frete ainda sem check-in) é cancelado e
-- quem estava escalado é avisado de que não precisa ir.

alter table public.operacao_etapas
  add column if not exists realizada_em timestamptz,
  add column if not exists realizada_por text,
  add column if not exists realizada_origem text,
  add column if not exists fora_dia_motivo text,
  add column if not exists fora_dia_motivo_por text;

create or replace function public.operacao_etapa_realizar_(p_pedido uuid, p_tipo text, p_quando timestamptz, p_origem text, p_avisar boolean default true)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  et operacao_etapas; p separacoes_pedidos; dia date; hora_real time; hoje date; autor text; texto text; corpo text;
  cli text; url text; pes record;
begin
  if p_pedido is null or p_quando is null then return; end if;
  select * into p from separacoes_pedidos where id = p_pedido;
  if not found then return; end if;
  dia := (p_quando at time zone 'America/Sao_Paulo')::date;
  hora_real := date_trunc('minute', (p_quando at time zone 'America/Sao_Paulo'))::time;
  hoje := (now() at time zone 'America/Sao_Paulo')::date;
  begin select autor into autor from comercial_hist_autor(p.empresa_id); exception when others then autor := null; end;
  for et in select * from operacao_etapas where pedido_id = p_pedido and tipo = p_tipo and servico_ref is null and realizada_em is null loop
    perform set_config('acervo.sincronizando_pedido', '1', true);
    update operacao_etapas set realizada_em = p_quando, realizada_por = autor, realizada_origem = p_origem,
      data = dia, hora = case when dia = et.data then hora else hora_real end, updated_at = now()
     where id = et.id;
    perform set_config('acervo.sincronizando_pedido', '', true);
    if not p_avisar or dia = et.data then continue; end if;
    -- separar antes do dia é o normal: não avisa
    if p_tipo = 'triagem_ida' and dia < et.data then continue; end if;
    cli := coalesce(nullif(p.cliente_nome, ''), 'cliente');
    texto := et.nome || ' feito em ' || to_char(dia, 'DD/MM') || ', mas estava marcado para ' || to_char(et.data, 'DD/MM')
      || case when et.fora_dia_motivo is not null then '. Motivo: ' || et.fora_dia_motivo else '' end;
    begin
      perform comercial_hist_gravar(p.empresa_id, p.id, 'operacao', null, texto,
        jsonb_build_object('etapa', p_tipo, 'planejado', et.data, 'realizado', dia, 'motivo', et.fora_dia_motivo, 'origem', p_origem));
    exception when others then raise warning 'historico fora do dia: %', sqlerrm; end;
    corpo := 'Pedido ' || coalesce(p.numero_pedido, '') || ' · ' || cli || ': ' || texto;
    url := 'Modulos/Logistica/PainelLogistico/painel-logistico.html?dia=' || to_char(et.data, 'YYYY-MM-DD');
    perform app_notif_grupo(p.empresa_id, 'comercial.pedidos.visualizar', 'etapa_fora_dia', et.nome || ' fora do dia marcado', corpo, url, 'fora_dia:' || et.id);
    perform app_notif_grupo(p.empresa_id, 'logistica.planejamento.visualizar', 'etapa_fora_dia', et.nome || ' fora do dia marcado', corpo, url, 'fora_dia:' || et.id);
    -- feita antes do dia marcado: libera o que estava reservado para aquele dia
    if dia < et.data and et.data >= hoje then
      update free_vagas set status = 'CANCELADA', atualizado_em = now() where etapa_id = et.id and status = 'ABERTA';
      update uber_vagas set status = 'cancelada', updated_at = now()
       where etapa_id = et.id and status = 'aberta'
         and not exists (select 1 from uber_corridas c where c.vaga_id = uber_vagas.id and c.checkin_em is not null);
      update frete_anuncios set status = 'cancelado', cancelado_em = now(), updated_at = now()
       where pedido_id = p.id and et.id = any(etapas) and status in ('aberto', 'aceito') and checkin_em is null;
      for pes in select distinct funcionario_id from operacao_etapa_pessoas where etapa_id = et.id and funcionario_id is not null loop
        perform app_notif_enviar(p.empresa_id, pes.funcionario_id, 'escala_saida', 'Não precisa ir: ' || et.nome || ' já foi feita',
          'Pedido ' || coalesce(p.numero_pedido, '') || ' · ' || cli || ': estava marcada para ' || to_char(et.data, 'DD/MM')
          || ' e foi feita em ' || to_char(dia, 'DD/MM') || '.', null, 'dispensa:' || et.id || ':' || pes.funcionario_id);
      end loop;
      perform app_push_disparar();
    end if;
  end loop;
exception when others then
  perform set_config('acervo.sincronizando_pedido', '', true);
  raise warning 'operacao_etapa_realizar_(%,%): %', p_pedido, p_tipo, sqlerrm;
end $$;

-- volta atrás quando a conclusão é desfeita (ex.: reabrir a conferência)
create or replace function public.operacao_etapa_desfazer_(p_pedido uuid, p_tipo text, p_origem text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform set_config('acervo.sincronizando_pedido', '1', true);
  update operacao_etapas set realizada_em = null, realizada_por = null, realizada_origem = null,
    data = coalesce(data_sugerida, data), hora = coalesce(hora_sugerida, hora), updated_at = now()
   where pedido_id = p_pedido and tipo = p_tipo and servico_ref is null and realizada_em is not null and realizada_origem = p_origem;
  perform set_config('acervo.sincronizando_pedido', '', true);
exception when others then
  perform set_config('acervo.sincronizando_pedido', '', true);
  raise warning 'operacao_etapa_desfazer_: %', sqlerrm;
end $$;

create or replace function public.operacao_etapa_realizada_pedido()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare k text; tp text; novo text; velho text;
begin
  foreach k in array array['carregamento', 'descarregamento', 'retorno'] loop
    tp := case k when 'retorno' then 'triagem_volta' else k end;
    novo := new.operacao->k->>'concluido_em';
    velho := old.operacao->k->>'concluido_em';
    if novo is not null and velho is null then
      perform operacao_etapa_realizar_(new.id, tp, novo::timestamptz, k);
    elsif novo is null and velho is not null then
      perform operacao_etapa_desfazer_(new.id, tp, k);
    end if;
  end loop;
  if new.status in ('separado', 'separado_com_divergencia') and coalesce(old.status, '') not in ('separado', 'separado_com_divergencia') then
    perform operacao_etapa_realizar_(new.id, 'triagem_ida', now(), 'separacao');
  elsif coalesce(old.status, '') in ('separado', 'separado_com_divergencia') and new.status not in ('separado', 'separado_com_divergencia')
        and new.operacao->'carregamento'->>'concluido_em' is null then
    perform operacao_etapa_desfazer_(new.id, 'triagem_ida', 'separacao');
  end if;
  return null;
exception when others then raise warning 'operacao_etapa_realizada_pedido: %', sqlerrm; return null;
end $$;

drop trigger if exists zz_etapa_realizada on public.separacoes_pedidos;
create trigger zz_etapa_realizada after update of operacao, status on public.separacoes_pedidos
  for each row execute function public.operacao_etapa_realizada_pedido();

create or replace function public.operacao_etapa_realizada_confirmacao()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.etapa = 'entrega' then perform operacao_etapa_realizar_(new.pedido_id, 'montagem', new.criado_em, 'entrega');
  elsif new.etapa = 'coleta' then perform operacao_etapa_realizar_(new.pedido_id, 'desmontagem', new.criado_em, 'coleta');
  end if;
  return null;
exception when others then raise warning 'operacao_etapa_realizada_confirmacao: %', sqlerrm; return null;
end $$;

drop trigger if exists zz_etapa_realizada on public.logistica_confirmacoes;
create trigger zz_etapa_realizada after insert on public.logistica_confirmacoes
  for each row execute function public.operacao_etapa_realizada_confirmacao();

-- O que a tela precisa saber antes de concluir: a etapa estava marcada para quando? (para perguntar se for outro dia)
create or replace function public.operacao_etapa_agenda(p_pedido uuid, p_tipo text)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare emp uuid; r jsonb;
begin
  select empresa_id into emp from separacoes_pedidos where id = p_pedido;
  if emp is null or auth.uid() is null or not eh_membro_empresa(emp) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select jsonb_build_object('nome', nome, 'data', data, 'hora', hora, 'planejada', coalesce(data_sugerida, data), 'realizada_em', realizada_em,
      'hoje', (now() at time zone 'America/Sao_Paulo')::date)
    into r from operacao_etapas where pedido_id = p_pedido and tipo = p_tipo and servico_ref is null order by origem = 'pedido' desc, created_at limit 1;
  return r;
end $$;

create or replace function public.operacao_etapa_motivo_fora_dia(p_pedido uuid, p_tipo text, p_motivo text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare emp uuid; quem text;
begin
  select empresa_id into emp from separacoes_pedidos where id = p_pedido;
  if emp is null or auth.uid() is null or not eh_membro_empresa(emp) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escreva o motivo.'; end if;
  begin select autor into quem from comercial_hist_autor(emp); exception when others then quem := null; end;
  update operacao_etapas set fora_dia_motivo = left(btrim(p_motivo), 500), fora_dia_motivo_por = quem
   where pedido_id = p_pedido and tipo = p_tipo and servico_ref is null;
end $$;

revoke all on function public.operacao_etapa_realizar_(uuid, text, timestamptz, text, boolean) from public, anon, authenticated;
revoke all on function public.operacao_etapa_desfazer_(uuid, text, text) from public, anon, authenticated;
revoke all on function public.operacao_etapa_agenda(uuid, text) from public, anon;
revoke all on function public.operacao_etapa_motivo_fora_dia(uuid, text, text) from public, anon;
grant execute on function public.operacao_etapa_agenda(uuid, text) to authenticated;
grant execute on function public.operacao_etapa_motivo_fora_dia(uuid, text, text) to authenticated;

-- A sincronização com o pedido não mexe mais na data de uma etapa já realizada (o planejado continua em data_sugerida)
do $$ declare d text; begin
  d := pg_get_functiondef('public.operacao_sincronizar_pedido(uuid)'::regprocedure);
  d := replace(d, 'data = e.data, hora = e.hora,', 'data = case when atual.realizada_em is null then e.data else data end, hora = case when atual.realizada_em is null then e.hora else hora end,');
  d := replace(d, 'and v.servico_ref is null and d.servico_ref is null', 'and v.servico_ref is null and d.servico_ref is null and v.realizada_em is null');
  if position('atual.realizada_em' in d) = 0 or position('v.realizada_em' in d) = 0 then raise exception 'operacao_sincronizar_pedido não foi alterada'; end if;
  execute d;
end $$;

-- Novo tipo de aviso no celular
do $$ declare d text; begin
  d := pg_get_functiondef('public.app_notif_catalogo()'::regprocedure);
  if position('etapa_fora_dia' in d) = 0 then
    d := replace(d, '  (''teste'',', '  (''etapa_fora_dia'',      ''Operação'',   7, ''Etapa feita fora do dia'',           ''Quando uma separação, carregamento, entrega, coleta ou conferência acontece em dia diferente do cronograma.'', true, null),' || chr(10) || '  (''teste'',');
    if position('etapa_fora_dia' in d) = 0 then raise exception 'catálogo não alterado'; end if;
    execute d;
  end if;
end $$;

-- Confirmar datas (Comercial): pedidos que já entraram na operação não pedem mais confirmação
create or replace function public.comercial_confirmar_datas_lista(p_empresa uuid)
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not eh_membro_empresa(p_empresa) or not seguranca_2fa_ok()
     or not operacao_pode(p_empresa, 'comercial.pedidos.visualizar') then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return jsonb_build_object('dias', comercial_confirmar_datas_dias(p_empresa),
    'confirmados', coalesce((select jsonb_agg(jsonb_build_object('pedido_id', pedido_id, 'entrega', data_entrega, 'evento', data_evento,
        'coleta', data_coleta, 'observacao', observacao, 'por', confirmado_por_nome, 'em', confirmado_em))
      from comercial_confirmacoes_datas where empresa_id = p_empresa), '[]'::jsonb),
    'em_operacao', coalesce((select jsonb_agg(distinct oe.pedido_id) from operacao_etapas oe
      where oe.empresa_id = p_empresa and oe.realizada_em is not null and oe.tipo <> 'triagem_ida'), '[]'::jsonb)
      || coalesce((select jsonb_agg(p.id) from separacoes_pedidos p where p.empresa_id = p_empresa
           and (p.operacao->'carregamento' ? 'iniciado_em' or p.operacao->'carregamento' ? 'concluido_em')), '[]'::jsonb));
end $$;

-- O que já aconteceu antes desta regra: marca como realizado, sem avisos nem cancelamentos
do $$ declare r record; begin
  for r in select p.id, k, (p.operacao->k->>'concluido_em')::timestamptz q
             from separacoes_pedidos p, unnest(array['carregamento','descarregamento','retorno']) k
            where p.operacao->k ? 'concluido_em' loop
    perform operacao_etapa_realizar_(r.id, case r.k when 'retorno' then 'triagem_volta' else r.k end, r.q, r.k, false);
  end loop;
  for r in select distinct on (pedido_id, etapa) pedido_id, etapa, criado_em from logistica_confirmacoes
            where etapa in ('entrega','coleta') order by pedido_id, etapa, criado_em loop
    perform operacao_etapa_realizar_(r.pedido_id, case r.etapa when 'entrega' then 'montagem' else 'desmontagem' end, r.criado_em, r.etapa, false);
  end loop;
end $$;
