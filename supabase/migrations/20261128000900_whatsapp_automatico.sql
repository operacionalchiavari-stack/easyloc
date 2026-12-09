-- WhatsApp do sistema (28/11/2026): mensagens automáticas pela Z-API, configuradas em Gestão › Integrações › WhatsApp.
-- Tudo nasce DESLIGADO (chave geral e cada mensagem). Fila própria (wpp_fila) que respeita horário/dias permitidos,
-- quem pediu para não receber ("SAIR") e um limite por dia; o envio é feito pela Edge Function zapi-integration
-- (ação processar-fila, chamada pelo banco com o mesmo segredo do app-push). Pedidos de teste/demonstração nunca recebem.
begin;

create table if not exists public.wpp_config (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  ativo boolean not null default false,
  hora_inicio time not null default '08:00',
  hora_fim time not null default '20:00',
  dias int[] not null default '{1,2,3,4,5,6}',        -- isodow: 1 = segunda … 7 = domingo
  limite_dia int not null default 300 check (limite_dia between 1 and 5000),
  site_url text not null default 'https://easyloc-zeta.vercel.app/',
  mensagens jsonb not null default '{}'::jsonb,         -- {tipo: {ativo, texto, hora, dias}}
  destinatarios jsonb not null default '{}'::jsonb,     -- {tipo: [funcionario_id]} (avisos internos)
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table if not exists public.wpp_optout (
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  telefone text not null,
  criado_em timestamptz not null default now(),
  origem text not null default 'resposta',
  primary key (empresa_id, telefone)
);

create table if not exists public.wpp_fila (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  tipo text not null,
  telefone text not null,
  texto text not null,
  chave text not null,
  referencia jsonb not null default '{}'::jsonb,
  enviar_apos timestamptz not null default now(),
  enviado_em timestamptz,
  tentativas int not null default 0,
  erro text,
  zapi_mensagem_id uuid,
  cancelado_em timestamptz,
  criado_em timestamptz not null default now(),
  unique (empresa_id, chave)
);
create index if not exists wpp_fila_pend_idx on public.wpp_fila (enviar_apos) where enviado_em is null and cancelado_em is null;

create table if not exists public.wpp_rotinas_feitas (
  empresa_id uuid not null, tipo text not null, dia date not null, primary key (empresa_id, tipo, dia)
);

do $$
declare t text;
begin
  foreach t in array array['wpp_config','wpp_optout','wpp_fila','wpp_rotinas_feitas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists wpp_ler on public.%I', t);
    execute format('drop policy if exists seguranca_2fa on public.%I', t);
    execute format('create policy seguranca_2fa on public.%I as restrictive for all using ((select seguranca_2fa_ok())) with check ((select seguranca_2fa_ok()))', t);
  end loop;
end $$;
create policy wpp_ler on public.wpp_config for select using (eh_membro_empresa(empresa_id) and operacao_pode(empresa_id, 'configuracoes.integracoes.whatsapp.visualizar'));
create policy wpp_ler on public.wpp_optout for select using (eh_membro_empresa(empresa_id) and operacao_pode(empresa_id, 'configuracoes.integracoes.whatsapp.visualizar'));
create policy wpp_ler on public.wpp_fila for select using (eh_membro_empresa(empresa_id) and operacao_pode(empresa_id, 'configuracoes.integracoes.whatsapp.visualizar'));
grant select on public.wpp_config, public.wpp_optout, public.wpp_fila to authenticated;

-- ----------------------------------------------------------------------------------------------------------------
-- Catálogo das mensagens (a tela e o banco leem daqui). param: 'hora' (rotina diária), 'dias' (antes/depois), 'destinatarios'
create or replace function public.wpp_catalogo()
returns jsonb language sql immutable as $$
select jsonb_build_array(
  -- Cliente / decorador
  jsonb_build_object('tipo','orcamento_enviado','grupo','cliente','rotulo','Orçamento ou pré-reserva pronto','quando','Quando o pedido é salvo como orçamento ou pré-reserva.',
    'texto','Olá, {cliente}! O pedido *{pedido}* ({data_evento}) está como {situacao}. Veja os itens, valores e pagamentos aqui: {link}'),
  jsonb_build_object('tipo','pre_reserva_vencendo','grupo','cliente','rotulo','Pré-reserva vencendo','quando','Dias antes da validade da pré-reserva, no horário escolhido.','dias',2,'hora','09:00',
    'texto','Olá, {cliente}! Sua pré-reserva do pedido *{pedido}* ({data_evento}) vence em {validade}. Quer confirmar? Responda esta mensagem que a nossa equipe te ajuda.'),
  jsonb_build_object('tipo','pedido_reservado','grupo','cliente','rotulo','Pedido reservado','quando','Quando o pedido passa para Reservado.',
    'texto','Pedido *{pedido}* reservado! ✅' || chr(10) || 'Evento: {data_evento} · {local}' || chr(10) || 'Entrega: {data_entrega} {hora_entrega}' || chr(10) || 'Coleta: {data_coleta} {hora_coleta}' || chr(10) || 'Pedido e pagamentos: {link}'),
  jsonb_build_object('tipo','pagamento_lembrete','grupo','cliente','rotulo','Lembrete de pagamento','quando','Dias antes do vencimento (0 = no dia), no horário escolhido.','dias','3,0','hora','09:00',
    'texto','Olá, {cliente}! O pagamento de *{valor}* do pedido *{pedido}* vence {vencimento}. Pague pelo PIX aqui: {link}'),
  jsonb_build_object('tipo','pagamento_recebido','grupo','cliente','rotulo','Pagamento recebido','quando','Quando um pagamento do pedido é registrado.',
    'texto','Recebemos *{valor}* do pedido *{pedido}*. Obrigado! {falta_texto}'),
  jsonb_build_object('tipo','pagamento_atrasado','grupo','cliente','rotulo','Pagamento atrasado','quando','Dias depois do vencimento, no horário escolhido.','dias','1,5','hora','09:00',
    'texto','Olá, {cliente}! Não identificamos o pagamento de *{valor}* do pedido *{pedido}*, que venceu em {vencimento}. Se já pagou, desconsidere. PIX: {link}'),
  jsonb_build_object('tipo','confirmar_datas','grupo','cliente','rotulo','Confirmar datas da entrega e da coleta','quando','Quando faltam até X dias para a entrega e as datas ainda não foram confirmadas.','dias',10,'hora','09:00',
    'texto','Olá, {cliente}! Vamos confirmar o pedido *{pedido}*:' || chr(10) || 'Entrega: {data_entrega} {hora_entrega}' || chr(10) || 'Coleta: {data_coleta} {hora_coleta}' || chr(10) || 'Local: {local}' || chr(10) || 'Está tudo certo? Responda esta mensagem.'),
  jsonb_build_object('tipo','vespera_entrega','grupo','cliente','rotulo','Véspera da entrega','quando','No dia anterior à entrega, no horário escolhido.','hora','18:00',
    'texto','Olá, {cliente}! Amanhã ({data_entrega}) a nossa equipe estará em {local} {hora_entrega_texto} para a entrega do pedido *{pedido}*.'),
  jsonb_build_object('tipo','equipe_a_caminho','grupo','cliente','rotulo','Equipe a caminho','quando','Quando o carregamento do pedido é concluído no galpão.',
    'texto','Nossa equipe acabou de carregar o pedido *{pedido}* e está a caminho de {local}. 🚚'),
  jsonb_build_object('tipo','entrega_concluida','grupo','cliente','rotulo','Entrega concluída','quando','Quando a entrega é confirmada pela logística.',
    'texto','Entrega do pedido *{pedido}* concluída em {local}. Bom evento! ✨'),
  jsonb_build_object('tipo','coleta_concluida','grupo','cliente','rotulo','Coleta concluída','quando','Quando a coleta é confirmada pela logística.',
    'texto','Coleta do pedido *{pedido}* concluída. Obrigado pela parceria, {cliente}!'),
  jsonb_build_object('tipo','pos_venda','grupo','cliente','rotulo','Pós-venda','quando','Dias depois da coleta, no horário escolhido.','dias',1,'hora','10:00',
    'texto','Olá, {cliente}! Como foi o evento do pedido *{pedido}*? De 1 a 5, que nota você dá para o nosso atendimento? Sua opinião nos ajuda muito.'),
  -- Equipe interna
  jsonb_build_object('tipo','escala_equipe','grupo','equipe','rotulo','Você foi escalado','quando','Quando a pessoa é colocada numa etapa (montagem, desmontagem, triagem…).',
    'texto','Olá, {nome}! Você foi escalado em *{etapa}* do pedido {pedido}, {data} {hora_texto}.' || chr(10) || '{local}{responsavel_texto}'),
  jsonb_build_object('tipo','vespera_equipe','grupo','equipe','rotulo','Lembrete da véspera (equipe)','quando','No dia anterior à etapa, no horário escolhido.','hora','18:00',
    'texto','Lembrete, {nome}: amanhã ({data}) você está escalado em *{etapa}* do pedido {pedido} {hora_texto}. {local}'),
  jsonb_build_object('tipo','resumo_dia','grupo','equipe','rotulo','Resumo do dia','quando','Todo dia no horário escolhido, para as pessoas escolhidas.','hora','07:00','destinatarios',true,
    'texto','Bom dia! Resumo de hoje ({data}):' || chr(10) || '{resumo}'),
  jsonb_build_object('tipo','novo_pedido_reservado','grupo','equipe','rotulo','Novo pedido reservado','quando','Quando um pedido passa para Reservado, para as pessoas escolhidas.','destinatarios',true,
    'texto','Novo pedido reservado: *{pedido}* · {cliente} · evento {data_evento} · {local}'),
  jsonb_build_object('tipo','problema_separacao','grupo','equipe','rotulo','Problema na separação','quando','Quando a Triagem reporta um problema num item, para as pessoas escolhidas.','destinatarios',true,
    'texto','⚠️ Problema na separação do pedido *{pedido}* ({cliente}): {item} — {motivo}.'),
  jsonb_build_object('tipo','contas_pagar_dia','grupo','equipe','rotulo','Contas a pagar do dia','quando','Todo dia no horário escolhido, para as pessoas escolhidas.','hora','08:00','destinatarios',true,
    'texto','Contas a pagar hoje ({data}): {quantidade} conta(s), total {valor}.'),
  -- Prestadores
  jsonb_build_object('tipo','vaga_free','grupo','prestador','rotulo','Vaga nova para freelancer','quando','Quando uma vaga é publicada no App do Freelancer (vai para os escolhidos da vaga; sem escolhidos, para todos os aprovados).',
    'texto','Olá, {nome}! Vaga nova: *{etapa}* em {data} {hora_texto} · {local} · {valor}. Veja no App do Freelancer.'),
  jsonb_build_object('tipo','frete_disponivel','grupo','prestador','rotulo','Frete novo disponível','quando','Quando um frete é anunciado no App do Freteiro (para os freteiros aprovados).',
    'texto','Olá, {nome}! Frete novo: {direcao} em {data} {hora_texto} · {local} · {valor}. Veja no App do Freteiro.'),
  jsonb_build_object('tipo','vespera_prestador','grupo','prestador','rotulo','Lembrete da véspera (freelancer e freteiro)','quando','No dia anterior ao trabalho confirmado, no horário escolhido.','hora','18:00',
    'texto','Lembrete, {nome}: amanhã ({data}) você tem {trabalho} {hora_texto}. {local}'),
  jsonb_build_object('tipo','divergencia_frete','grupo','prestador','rotulo','Divergência no relatório de fretes','quando','Quando um frete do relatório enviado não bate com o sistema.',
    'texto','Olá, {nome}! O frete de {data} ({valor}) do seu relatório ficou com divergência: {motivo}. Explique pelo App do Freteiro, em Relatórios enviados.'),
  jsonb_build_object('tipo','pagamento_prestador','grupo','prestador','rotulo','Pagamento feito','quando','Quando o pagamento ao freelancer, freteiro ou motorista é registrado.',
    'texto','Olá, {nome}! Fizemos o pagamento de *{valor}* ({documento}). Obrigado!')
);
$$;

-- ----------------------------------------------------------------------------------------------------------------
-- Auxiliares
create or replace function public.wpp_fone(p text)
returns text language sql immutable as $$
  select case when d is null or length(d) < 10 then null when length(d) <= 11 then '55' || d else d end
  from (select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '') d) x;
$$;

create or replace function public.wpp_data(p date)
returns text language sql immutable as $$
  select case when p is null then '' else
    (array['domingo','segunda','terça','quarta','quinta','sexta','sábado'])[extract(dow from p)::int + 1] || ', ' || to_char(p, 'DD/MM') end;
$$;

create or replace function public.wpp_brl(v numeric)
returns text language sql immutable as $$
  select 'R$ ' || replace(replace(replace(to_char(coalesce(v, 0), 'FM999G999G990D00'), ',', '#'), '.', ','), '#', '.');
$$;

create or replace function public.wpp_pedido_teste(p separacoes_pedidos)
returns boolean language sql stable as $$
  select coalesce(p.observacoes ?| array['teste_cronograma','teste_ia','demo_lote','demo_diretoria','teste_rh'], false)
      or coalesce(p.cliente_nome, '') ilike 'TESTE%';
$$;

-- Próximo horário permitido (dias e janela de horário da empresa), no fuso de São Paulo
create or replace function public.wpp_proximo_horario(c wpp_config, p_ts timestamptz)
returns timestamptz language plpgsql stable as $$
declare l timestamp := p_ts at time zone 'America/Sao_Paulo'; d date; i int;
begin
  for i in 0..8 loop
    d := l::date + i;
    if extract(isodow from d)::int = any(c.dias) then
      if i = 0 and l::time between c.hora_inicio and c.hora_fim then return p_ts; end if;
      if i > 0 or l::time < c.hora_inicio then return (d + c.hora_inicio) at time zone 'America/Sao_Paulo'; end if;
    end if;
  end loop;
  return p_ts;
end $$;

create or replace function public.wpp_msg(p_empresa uuid, p_tipo text)
returns jsonb language sql stable security definer set search_path = public as $$
  select (select x from jsonb_array_elements(wpp_catalogo()) x where x->>'tipo' = p_tipo)
         || coalesce((select mensagens->p_tipo from wpp_config where empresa_id = p_empresa), '{}'::jsonb);
$$;

create or replace function public.wpp_ativa(p_empresa uuid, p_tipo text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select ativo and coalesce((mensagens->p_tipo->>'ativo')::boolean, false) from wpp_config where empresa_id = p_empresa), false);
$$;

-- Coloca uma mensagem na fila (se a mensagem estiver ligada, o número for válido e não tiver pedido para sair)
create or replace function public.wpp_enfileirar(p_empresa uuid, p_tipo text, p_fone text, p_vars jsonb, p_chave text, p_ref jsonb default '{}'::jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare c wpp_config; m jsonb; f text := wpp_fone(p_fone); t text; k text; v text; n int;
begin
  select * into c from wpp_config where empresa_id = p_empresa;
  if not found or not c.ativo then return false; end if;
  m := wpp_msg(p_empresa, p_tipo);
  if m is null or not coalesce((m->>'ativo')::boolean, false) or f is null then return false; end if;
  if exists (select 1 from wpp_optout where empresa_id = p_empresa and telefone = f) then return false; end if;
  t := coalesce(nullif(btrim(m->>'texto'), ''), (select x->>'texto' from jsonb_array_elements(wpp_catalogo()) x where x->>'tipo' = p_tipo));
  for k, v in select key, value from jsonb_each_text(coalesce(p_vars, '{}'::jsonb) || jsonb_build_object('empresa', coalesce((select nome from empresas where id = p_empresa), ''))) loop
    t := replace(t, '{' || k || '}', coalesce(v, ''));
  end loop;
  t := btrim(regexp_replace(regexp_replace(t, '\{[a-z_]+\}', '', 'g'), '[ \t]+(\n|$)', '\1', 'g'));
  insert into wpp_fila (empresa_id, tipo, telefone, texto, chave, referencia, enviar_apos)
  values (p_empresa, p_tipo, f, t, p_chave, coalesce(p_ref, '{}'::jsonb), wpp_proximo_horario(c, now()))
  on conflict (empresa_id, chave) do nothing;
  get diagnostics n = row_count;
  if n > 0 then perform wpp_disparar(); end if;
  return n > 0;
exception when others then
  raise warning 'wpp_enfileirar %: %', p_tipo, sqlerrm;
  return false;
end $$;

-- Chama a Edge Function para enviar o que já pode sair
create or replace function public.wpp_disparar()
returns void language plpgsql security definer set search_path = public as $$
declare c app_push_config;
begin
  select * into c from app_push_config where id = 1;
  if c.url is null then return; end if;
  perform net.http_post(url := replace(c.url, '/app-push', '/zapi-integration'), body := jsonb_build_object('action', 'processar-fila'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-app-push-segredo', c.segredo));
exception when others then raise warning 'wpp_disparar: %', sqlerrm;
end $$;

-- Link do pedido (o mesmo do botão "Link do pedido", com o código já no endereço)
create or replace function public.wpp_link_pedido(p_pedido uuid)
returns text language plpgsql security definer set search_path = public as $$
declare l pagamento_links; u text;
begin
  insert into pagamento_links(pedido_id, empresa_id, pin)
  select id, empresa_id, pagamento_link_pin() from separacoes_pedidos where id = p_pedido
  on conflict (pedido_id) do nothing;
  select * into l from pagamento_links where pedido_id = p_pedido;
  select site_url into u from wpp_config c join separacoes_pedidos p on p.empresa_id = c.empresa_id where p.id = p_pedido;
  u := coalesce(nullif(btrim(u), ''), 'https://easyloc-zeta.vercel.app/');
  if right(u, 1) <> '/' then u := u || '/'; end if;
  return u || 'Modulos/Financeiro/pagar.html?p=' || l.slug || '#c=' || l.pin;
end $$;

create or replace function public.wpp_fone_pedido(p separacoes_pedidos)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(wpp_fone(p.contato_cliente), wpp_fone((select telefone from clientes_empresas where id = p.cliente_id)));
$$;

create or replace function public.wpp_vars_pedido(p separacoes_pedidos)
returns jsonb language plpgsql security definer set search_path = public as $$
declare he text := nullif(btrim(coalesce(p.observacoes->>'horario_entrega', '')), ''); hc text := nullif(btrim(coalesce(p.observacoes->>'horario_coleta', '')), '');
begin
  return jsonb_build_object(
    'cliente', split_part(btrim(coalesce(p.cliente_nome, '')), ' ', 1), 'cliente_completo', coalesce(p.cliente_nome, ''),
    'pedido', coalesce(p.numero_pedido, ''), 'local', coalesce(p.local_nome, ''),
    'data_evento', wpp_data(p.data_evento), 'data_entrega', wpp_data(p.data_entrega), 'data_coleta', wpp_data(p.data_coleta),
    'hora_entrega', coalesce('às ' || he, ''), 'hora_coleta', coalesce('às ' || hc, ''),
    'hora_entrega_texto', coalesce('a partir das ' || he, ''),
    'situacao', case p.status_comercial when 'pre_reserva' then 'pré-reserva' || coalesce(' até ' || wpp_data(p.pre_reserva_ate), '') else 'orçamento' end,
    'validade', wpp_data(p.pre_reserva_ate),
    'link', wpp_link_pedido(p.id));
end $$;

create or replace function public.wpp_fone_funcionario(p_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select wpp_fone(telefone) from funcionarios_acesso where id = p_id and ativo and not coalesce((dados_rh->>'teste_rh')::boolean, false);
$$;

-- Avisos internos: para as pessoas escolhidas na tela
create or replace function public.wpp_interno(p_empresa uuid, p_tipo text, p_vars jsonb, p_chave text)
returns void language plpgsql security definer set search_path = public as $$
declare d uuid; f funcionarios_acesso;
begin
  if not wpp_ativa(p_empresa, p_tipo) then return; end if;
  for d in select (jsonb_array_elements_text(coalesce((select destinatarios->p_tipo from wpp_config where empresa_id = p_empresa), '[]'::jsonb)))::uuid loop
    select * into f from funcionarios_acesso where id = d and empresa_id = p_empresa and ativo;
    if found then
      perform wpp_enfileirar(p_empresa, p_tipo, f.telefone, p_vars || jsonb_build_object('nome', split_part(btrim(f.nome), ' ', 1)), p_chave || ':' || d::text, jsonb_build_object('funcionario_id', d));
    end if;
  end loop;
end $$;

-- ----------------------------------------------------------------------------------------------------------------
-- Gatilhos (cada um só trabalha se a mensagem estiver ligada)
create or replace function public.wpp_gatilho_pedido()
returns trigger language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if new.pedido_origem_id is not null and new.status_comercial not in ('aprovado') then return new; end if;
  if wpp_pedido_teste(new) then return new; end if;
  if new.status_comercial in ('orcamento','pre_reserva') and (tg_op = 'INSERT' or old.status_comercial is distinct from new.status_comercial)
     and wpp_ativa(new.empresa_id, 'orcamento_enviado') then
    perform wpp_enfileirar(new.empresa_id, 'orcamento_enviado', wpp_fone_pedido(new), wpp_vars_pedido(new), 'orc:' || new.id || ':' || new.status_comercial, jsonb_build_object('pedido_id', new.id));
  end if;
  if new.status_comercial = 'aprovado' and (tg_op = 'INSERT' or old.status_comercial is distinct from 'aprovado') then
    if wpp_ativa(new.empresa_id, 'pedido_reservado') and new.pedido_origem_id is null then
      perform wpp_enfileirar(new.empresa_id, 'pedido_reservado', wpp_fone_pedido(new), wpp_vars_pedido(new), 'res:' || new.id, jsonb_build_object('pedido_id', new.id));
    end if;
    if wpp_ativa(new.empresa_id, 'novo_pedido_reservado') then
      v := jsonb_build_object('pedido', coalesce(new.numero_pedido, ''), 'cliente', coalesce(new.cliente_nome, ''), 'data_evento', wpp_data(new.data_evento), 'local', coalesce(new.local_nome, ''));
      perform wpp_interno(new.empresa_id, 'novo_pedido_reservado', v, 'resint:' || new.id);
    end if;
  end if;
  if tg_op = 'UPDATE' and new.operacao->'carregamento'->>'concluido_em' is not null and old.operacao->'carregamento'->>'concluido_em' is null
     and wpp_ativa(new.empresa_id, 'equipe_a_caminho') then
    perform wpp_enfileirar(new.empresa_id, 'equipe_a_caminho', wpp_fone_pedido(new), wpp_vars_pedido(new), 'cam:' || new.id, jsonb_build_object('pedido_id', new.id));
  end if;
  return new;
exception when others then raise warning 'wpp_gatilho_pedido: %', sqlerrm; return new;
end $$;
drop trigger if exists wpp_pedido on public.separacoes_pedidos;
create trigger wpp_pedido after insert or update of status_comercial, operacao on public.separacoes_pedidos
  for each row execute function public.wpp_gatilho_pedido();

create or replace function public.wpp_gatilho_baixa()
returns trigger language plpgsql security definer set search_path = public as $$
declare r fin_receber; p separacoes_pedidos; pg fin_pagar; falta numeric; f text; nome text;
begin
  if new.estornado_em is not null then return new; end if;
  if new.tipo = 'receber' and wpp_ativa(new.empresa_id, 'pagamento_recebido') then
    select * into r from fin_receber where id = new.receber_id;
    if r.pedido_id is null then return new; end if;
    select * into p from separacoes_pedidos where id = r.pedido_id;
    if wpp_pedido_teste(p) then return new; end if;
    select coalesce(sum(aberto), 0) into falta from fin_receber where pedido_id = p.id and status <> 'cancelado';
    perform wpp_enfileirar(new.empresa_id, 'pagamento_recebido', wpp_fone_pedido(p),
      wpp_vars_pedido(p) || jsonb_build_object('valor', wpp_brl(new.valor), 'falta_texto', case when falta > 0.005 then 'Falta ' || wpp_brl(falta) || '.' else 'Pedido quitado! ✅' end),
      'pag:' || new.id, jsonb_build_object('pedido_id', p.id));
  elsif new.tipo = 'pagar' and wpp_ativa(new.empresa_id, 'pagamento_prestador') then
    select * into pg from fin_pagar where id = new.pagar_id;
    if pg.origem not in ('free','frete','uber') then return new; end if;
    if pg.origem = 'free' then
      select fc.telefone, fc.nome into f, nome from logistica_fechamentos lf join free_cadastros fc on fc.id = lf.free_id where lf.pagar_id = pg.id limit 1;
    elsif pg.origem = 'uber' then
      select m.telefone, m.nome into f, nome from logistica_fechamentos lf join uber_motoristas m on m.id = lf.motorista_id where lf.pagar_id = pg.id limit 1;
    else
      select fr.telefone, fr.nome into f, nome from frete_freteiros fr where fr.fornecedor_id = pg.fornecedor_id and fr.status = 'aprovado' limit 1;
    end if;
    if f is not null then
      perform wpp_enfileirar(new.empresa_id, 'pagamento_prestador', f, jsonb_build_object('nome', split_part(btrim(coalesce(nome, '')), ' ', 1), 'valor', wpp_brl(new.valor), 'documento', coalesce(pg.documento, '')),
        'pgp:' || new.id, jsonb_build_object('pagar_id', pg.id));
    end if;
  end if;
  return new;
exception when others then raise warning 'wpp_gatilho_baixa: %', sqlerrm; return new;
end $$;
drop trigger if exists wpp_baixa on public.fin_baixas;
create trigger wpp_baixa after insert on public.fin_baixas for each row execute function public.wpp_gatilho_baixa();

create or replace function public.wpp_gatilho_confirmacao()
returns trigger language plpgsql security definer set search_path = public as $$
declare p separacoes_pedidos; t text := case new.etapa when 'entrega' then 'entrega_concluida' when 'coleta' then 'coleta_concluida' end;
begin
  if t is null or not wpp_ativa(new.empresa_id, t) then return new; end if;
  select * into p from separacoes_pedidos where id = new.pedido_id;
  if wpp_pedido_teste(p) then return new; end if;
  perform wpp_enfileirar(new.empresa_id, t, wpp_fone_pedido(p), wpp_vars_pedido(p), t || ':' || p.id, jsonb_build_object('pedido_id', p.id));
  return new;
exception when others then raise warning 'wpp_gatilho_confirmacao: %', sqlerrm; return new;
end $$;
drop trigger if exists wpp_confirmacao on public.logistica_confirmacoes;
create trigger wpp_confirmacao after insert on public.logistica_confirmacoes for each row execute function public.wpp_gatilho_confirmacao();

create or replace function public.wpp_vars_etapa(e operacao_etapas)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p separacoes_pedidos; resp text;
begin
  select * into p from separacoes_pedidos where id = e.pedido_id;
  select nome into resp from operacao_etapa_pessoas where etapa_id = e.id and papel = 'responsavel' limit 1;
  return jsonb_build_object('etapa', initcap(coalesce(e.nome, e.tipo)), 'pedido', coalesce(p.numero_pedido, ''), 'data', wpp_data(e.data),
    'hora_texto', coalesce('às ' || to_char(e.hora, 'HH24:MI'), ''),
    'local', coalesce(nullif(concat_ws(' – ', nullif(p.cliente_nome, ''), nullif(p.local_nome, '')), ''), ''),
    'responsavel_texto', coalesce(chr(10) || 'Responsável: ' || resp, ''));
end $$;

create or replace function public.wpp_gatilho_escala()
returns trigger language plpgsql security definer set search_path = public as $$
declare e operacao_etapas; p separacoes_pedidos; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if new.funcionario_id is null or not wpp_ativa(new.empresa_id, 'escala_equipe') then return new; end if;
  select * into e from operacao_etapas where id = new.etapa_id;
  if e.id is null or e.data is null or e.data < hoje then return new; end if;
  select * into p from separacoes_pedidos where id = e.pedido_id;
  if p.id is not null and wpp_pedido_teste(p) then return new; end if;
  perform wpp_enfileirar(new.empresa_id, 'escala_equipe', wpp_fone_funcionario(new.funcionario_id),
    wpp_vars_etapa(e) || jsonb_build_object('nome', split_part(btrim(coalesce(new.nome, '')), ' ', 1)),
    'esc:' || e.id || ':' || new.funcionario_id, jsonb_build_object('etapa_id', e.id));
  return new;
exception when others then raise warning 'wpp_gatilho_escala: %', sqlerrm; return new;
end $$;
drop trigger if exists wpp_escala on public.operacao_etapa_pessoas;
create trigger wpp_escala after insert on public.operacao_etapa_pessoas for each row execute function public.wpp_gatilho_escala();

create or replace function public.wpp_gatilho_ocorrencia()
returns trigger language plpgsql security definer set search_path = public as $$
declare p separacoes_pedidos; it text;
begin
  if not wpp_ativa(new.empresa_id, 'problema_separacao') then return new; end if;
  select * into p from separacoes_pedidos where id = new.pedido_id;
  if p.id is not null and wpp_pedido_teste(p) then return new; end if;
  select coalesce(nullif(descricao_total, ''), produto) into it from itens where id = new.item_id;
  perform wpp_interno(new.empresa_id, 'problema_separacao', jsonb_build_object('pedido', coalesce(p.numero_pedido, ''), 'cliente', coalesce(p.cliente_nome, ''),
    'item', coalesce(it, 'item'), 'motivo', coalesce(nullif(new.motivo_nome, ''), new.observacao, 'sem motivo')), 'sep:' || new.id);
  return new;
exception when others then raise warning 'wpp_gatilho_ocorrencia: %', sqlerrm; return new;
end $$;
drop trigger if exists wpp_ocorrencia on public.separacao_ocorrencias;
create trigger wpp_ocorrencia after insert on public.separacao_ocorrencias for each row execute function public.wpp_gatilho_ocorrencia();

create or replace function public.wpp_gatilho_vaga()
returns trigger language plpgsql security definer set search_path = public as $$
declare e operacao_etapas; v jsonb; f free_cadastros;
begin
  if new.status <> 'ABERTA' or not wpp_ativa(new.empresa_id, 'vaga_free') then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'ABERTA' then return new; end if;
  select * into e from operacao_etapas where id = new.etapa_id;
  v := wpp_vars_etapa(e) || jsonb_build_object('valor', case when new.valor > 0 then wpp_brl(new.valor) else '' end,
         'hora_texto', coalesce('às ' || nullif(new.horario, ''), coalesce('às ' || to_char(e.hora, 'HH24:MI'), '')));
  for f in select * from free_cadastros where empresa_id = new.empresa_id and status = 'aprovado'
             and (coalesce(cardinality(new.preferidos), 0) = 0 or id = any(new.preferidos)) loop
    perform wpp_enfileirar(new.empresa_id, 'vaga_free', f.telefone, v || jsonb_build_object('nome', split_part(btrim(f.nome), ' ', 1)),
      'vaga:' || new.id || ':' || f.id, jsonb_build_object('vaga_id', new.id));
  end loop;
  return new;
exception when others then raise warning 'wpp_gatilho_vaga: %', sqlerrm; return new;
end $$;
drop trigger if exists wpp_vaga on public.free_vagas;
create trigger wpp_vaga after insert or update of status on public.free_vagas for each row execute function public.wpp_gatilho_vaga();

create or replace function public.wpp_gatilho_frete()
returns trigger language plpgsql security definer set search_path = public as $$
declare p separacoes_pedidos; f frete_freteiros; v jsonb;
begin
  if new.status <> 'aberto' or not wpp_ativa(new.empresa_id, 'frete_disponivel') then return new; end if;
  select * into p from separacoes_pedidos where id = new.pedido_id;
  if p.id is not null and wpp_pedido_teste(p) then return new; end if;
  v := jsonb_build_object('direcao', case new.direcao when 'coleta' then 'coleta' else 'entrega' end, 'data', wpp_data(new.data),
    'hora_texto', coalesce('às ' || to_char(new.hora, 'HH24:MI'), ''), 'local', coalesce(p.local_nome, new.destino, ''),
    'valor', case when new.valor > 0 then wpp_brl(new.valor) else '' end);
  for f in select * from frete_freteiros where empresa_id = new.empresa_id and status = 'aprovado'
             and (new.m3 is null or capacidade_m3 is null or capacidade_m3 >= new.m3) loop
    perform wpp_enfileirar(new.empresa_id, 'frete_disponivel', f.telefone, v || jsonb_build_object('nome', split_part(btrim(f.nome), ' ', 1)),
      'frete:' || new.id || ':' || f.id, jsonb_build_object('anuncio_id', new.id));
  end loop;
  return new;
exception when others then raise warning 'wpp_gatilho_frete: %', sqlerrm; return new;
end $$;
drop trigger if exists wpp_frete on public.frete_anuncios;
create trigger wpp_frete after insert on public.frete_anuncios for each row execute function public.wpp_gatilho_frete();

create or replace function public.wpp_gatilho_div_frete()
returns trigger language plpgsql security definer set search_path = public as $$
declare f frete_freteiros;
begin
  if new.situacao <> 'divergente' or old.situacao = 'divergente' or not wpp_ativa(new.empresa_id, 'divergencia_frete') then return new; end if;
  select * into f from frete_freteiros where id = new.freteiro_id;
  perform wpp_enfileirar(new.empresa_id, 'divergencia_frete', f.telefone, jsonb_build_object('nome', split_part(btrim(coalesce(f.nome, '')), ' ', 1),
    'data', wpp_data(new.data), 'valor', wpp_brl(new.valor), 'motivo', coalesce(nullif(new.divergencia, ''), 'valor diferente do sistema')),
    'divf:' || new.id, jsonb_build_object('lancamento_id', new.id));
  return new;
exception when others then raise warning 'wpp_gatilho_div_frete: %', sqlerrm; return new;
end $$;
drop trigger if exists wpp_div_frete on public.frete_lancamentos;
create trigger wpp_div_frete after update of situacao on public.frete_lancamentos for each row execute function public.wpp_gatilho_div_frete();

-- ----------------------------------------------------------------------------------------------------------------
-- Rotinas diárias (cada uma roda uma vez por dia, a partir do horário escolhido)
create or replace function public.wpp_dias(m jsonb, padrao text)
returns int[] language sql immutable as $$
  select coalesce(array_agg(x::int) filter (where x ~ '^\d+$'), '{}') from unnest(string_to_array(regexp_replace(coalesce(m->>'dias', padrao), '\s', '', 'g'), ',')) x;
$$;

create or replace function public.wpp_rotina()
returns void language plpgsql security definer set search_path = public as $$
declare c wpp_config; agora timestamp := now() at time zone 'America/Sao_Paulo'; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  t jsonb; tipo text; m jsonb; n int; d int; p separacoes_pedidos; r record; e operacao_etapas; pe operacao_etapa_pessoas; v jsonb; txt text; vn numeric;
begin
  for c in select * from wpp_config where ativo loop
    for t in select x from jsonb_array_elements(wpp_catalogo()) x where x ? 'hora' loop
      tipo := t->>'tipo';
      m := wpp_msg(c.empresa_id, tipo);
      continue when not coalesce((m->>'ativo')::boolean, false);
      continue when agora::time < coalesce(nullif(m->>'hora', '')::time, '09:00');
      insert into wpp_rotinas_feitas values (c.empresa_id, tipo, hoje) on conflict do nothing;
      get diagnostics n = row_count;
      continue when n = 0;
      begin
        if tipo = 'pre_reserva_vencendo' then
          for p in select * from separacoes_pedidos where empresa_id = c.empresa_id and status_comercial = 'pre_reserva'
                     and pre_reserva_ate = hoje + coalesce((m->>'dias')::int, 2) loop
            continue when wpp_pedido_teste(p);
            perform wpp_enfileirar(c.empresa_id, tipo, wpp_fone_pedido(p), wpp_vars_pedido(p), 'prv:' || p.id || ':' || p.pre_reserva_ate, jsonb_build_object('pedido_id', p.id));
          end loop;
        elsif tipo in ('pagamento_lembrete', 'pagamento_atrasado') then
          foreach d in array wpp_dias(m, case tipo when 'pagamento_lembrete' then '3,0' else '1,5' end) loop
            for r in select f.id, f.aberto, coalesce(f.programado_para, f.vencimento) venc, f.pedido_id from fin_receber f
                      where f.empresa_id = c.empresa_id and f.origem = 'pedido' and f.status <> 'cancelado' and f.aberto > 0.005
                        and coalesce(f.programado_para, f.vencimento) = case tipo when 'pagamento_lembrete' then hoje + d else hoje - d end loop
              select * into p from separacoes_pedidos where id = r.pedido_id;
              continue when p.id is null or wpp_pedido_teste(p) or p.status_comercial = 'cancelado';
              perform wpp_enfileirar(c.empresa_id, tipo, wpp_fone_pedido(p),
                wpp_vars_pedido(p) || jsonb_build_object('valor', wpp_brl(r.aberto), 'vencimento', case when r.venc = hoje then 'hoje' else wpp_data(r.venc) end),
                left(tipo, 4) || ':' || r.id || ':' || d, jsonb_build_object('pedido_id', p.id, 'receber_id', r.id));
            end loop;
          end loop;
        elsif tipo = 'confirmar_datas' then
          for p in select * from separacoes_pedidos where empresa_id = c.empresa_id and status_comercial = 'aprovado' and pedido_origem_id is null
                     and data_entrega between hoje and hoje + coalesce((m->>'dias')::int, 10) loop
            continue when wpp_pedido_teste(p) or pedido_datas_confirmadas(c.empresa_id, p.id);
            perform wpp_enfileirar(c.empresa_id, tipo, wpp_fone_pedido(p), wpp_vars_pedido(p), 'conf:' || p.id || ':' || p.data_entrega || ':' || p.data_coleta, jsonb_build_object('pedido_id', p.id));
          end loop;
        elsif tipo = 'vespera_entrega' then
          for p in select * from separacoes_pedidos where empresa_id = c.empresa_id and status_comercial in ('aprovado','finalizado','enviado') and data_entrega = hoje + 1 loop
            continue when wpp_pedido_teste(p);
            perform wpp_enfileirar(c.empresa_id, tipo, wpp_fone_pedido(p), wpp_vars_pedido(p), 'vesp:' || p.id || ':' || p.data_entrega, jsonb_build_object('pedido_id', p.id));
          end loop;
        elsif tipo = 'pos_venda' then
          for p in select * from separacoes_pedidos where empresa_id = c.empresa_id and status_comercial in ('aprovado','finalizado','enviado') and pedido_origem_id is null
                     and data_coleta = hoje - coalesce((m->>'dias')::int, 1) loop
            continue when wpp_pedido_teste(p);
            perform wpp_enfileirar(c.empresa_id, tipo, wpp_fone_pedido(p), wpp_vars_pedido(p), 'pos:' || p.id, jsonb_build_object('pedido_id', p.id));
          end loop;
        elsif tipo = 'vespera_equipe' then
          for e in select * from operacao_etapas where empresa_id = c.empresa_id and data = hoje + 1 loop
            select * into p from separacoes_pedidos where id = e.pedido_id;
            continue when p.id is not null and (wpp_pedido_teste(p) or p.status_comercial = 'cancelado');
            v := wpp_vars_etapa(e);
            for pe in select * from operacao_etapa_pessoas where etapa_id = e.id and funcionario_id is not null loop
              perform wpp_enfileirar(c.empresa_id, tipo, wpp_fone_funcionario(pe.funcionario_id), v || jsonb_build_object('nome', split_part(btrim(coalesce(pe.nome, '')), ' ', 1)),
                'vesq:' || e.id || ':' || pe.funcionario_id || ':' || e.data, jsonb_build_object('etapa_id', e.id));
            end loop;
          end loop;
        elsif tipo = 'vespera_prestador' then
          for r in select i.free_id, fc.telefone, fc.nome free_nome, e2.id, e2.nome etapa_nome, e2.tipo, e2.data, e2.hora, e2.pedido_id from free_inscricoes i join free_vagas fv on fv.id = i.vaga_id
                     join operacao_etapas e2 on e2.id = fv.etapa_id join free_cadastros fc on fc.id = i.free_id
                    where i.empresa_id = c.empresa_id and i.status = 'CONFIRMADO' and e2.data = hoje + 1 loop
            perform wpp_enfileirar(c.empresa_id, tipo, r.telefone, jsonb_build_object('nome', split_part(btrim(r.free_nome), ' ', 1), 'data', wpp_data(r.data),
              'trabalho', 'a ' || initcap(coalesce(r.etapa_nome, r.tipo)) || ' do pedido ' || coalesce((select numero_pedido from separacoes_pedidos where id = r.pedido_id), ''),
              'hora_texto', coalesce('às ' || to_char(r.hora, 'HH24:MI'), ''), 'local', coalesce((select local_nome from separacoes_pedidos where id = r.pedido_id), '')),
              'vesf:' || r.id || ':' || r.free_id, jsonb_build_object('etapa_id', r.id));
          end loop;
          for r in select a.id, a.data, a.hora, a.direcao, a.pedido_id, f.telefone, f.nome from frete_anuncios a join frete_freteiros f on f.id = a.freteiro_id
                    where a.empresa_id = c.empresa_id and a.status = 'aceito' and a.data = hoje + 1 loop
            perform wpp_enfileirar(c.empresa_id, tipo, r.telefone, jsonb_build_object('nome', split_part(btrim(r.nome), ' ', 1), 'data', wpp_data(r.data),
              'trabalho', 'o frete de ' || case r.direcao when 'coleta' then 'coleta' else 'entrega' end || ' do pedido ' || coalesce((select numero_pedido from separacoes_pedidos where id = r.pedido_id), ''),
              'hora_texto', coalesce('às ' || to_char(r.hora, 'HH24:MI'), ''), 'local', coalesce((select local_nome from separacoes_pedidos where id = r.pedido_id), '')),
              'vesfr:' || r.id, jsonb_build_object('anuncio_id', r.id));
          end loop;
        elsif tipo = 'resumo_dia' then
          select string_agg('• ' || initcap(x.tipo) || ': ' || x.n, chr(10) order by x.tipo) into txt
            from (select e3.tipo, count(*) n from operacao_etapas e3 left join separacoes_pedidos p3 on p3.id = e3.pedido_id
                   where e3.empresa_id = c.empresa_id and e3.data = hoje and (p3.id is null or not wpp_pedido_teste(p3)) group by 1) x;
          perform wpp_interno(c.empresa_id, tipo, jsonb_build_object('data', wpp_data(hoje), 'resumo', coalesce(txt, 'Nada no cronograma para hoje.')), 'resumo:' || hoje);
        elsif tipo = 'contas_pagar_dia' then
          select count(*), coalesce(sum(aberto), 0) into n, vn from (select aberto from fin_pagar where empresa_id = c.empresa_id and status not in ('pago','cancelado')
                   and aberto > 0.005 and coalesce(programado_para, vencimento) = hoje) x;
          if n > 0 then
            perform wpp_interno(c.empresa_id, tipo, jsonb_build_object('data', wpp_data(hoje), 'quantidade', n::text, 'valor', wpp_brl(vn)), 'pagar:' || hoje);
          end if;
        end if;
      exception when others then raise warning 'wpp_rotina %: %', tipo, sqlerrm;
      end;
    end loop;
  end loop;
  perform wpp_disparar() where exists (select 1 from wpp_fila where enviado_em is null and cancelado_em is null and enviar_apos <= now() and tentativas < 5);
end $$;

-- ----------------------------------------------------------------------------------------------------------------
-- Tela
create or replace function public.wpp_painel(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (eh_membro_empresa(p_empresa) and operacao_pode(p_empresa, 'configuracoes.integracoes.whatsapp.visualizar')) then raise exception 'Sem acesso'; end if;
  return jsonb_build_object(
    'config', coalesce((select to_jsonb(c) - 'empresa_id' from wpp_config c where empresa_id = p_empresa), jsonb_build_object('ativo', false, 'hora_inicio', '08:00', 'hora_fim', '20:00', 'dias', '[1,2,3,4,5,6]'::jsonb, 'limite_dia', 300, 'site_url', 'https://easyloc-zeta.vercel.app/', 'mensagens', '{}'::jsonb, 'destinatarios', '{}'::jsonb)),
    'catalogo', wpp_catalogo(),
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'setor', setor, 'tem_fone', wpp_fone(telefone) is not null) order by nome)
       from funcionarios_acesso where empresa_id = p_empresa and ativo and not coalesce((dados_rh->>'teste_rh')::boolean, false)), '[]'::jsonb),
    'fila', jsonb_build_object(
      'aguardando', (select count(*) from wpp_fila where empresa_id = p_empresa and enviado_em is null and cancelado_em is null and tentativas < 5),
      'hoje', (select count(*) from wpp_fila where empresa_id = p_empresa and enviado_em >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),
      'falhas', (select count(*) from wpp_fila where empresa_id = p_empresa and enviado_em is null and tentativas >= 5)),
    'proximas', coalesce((select jsonb_agg(x order by x->>'enviar_apos') from (select jsonb_build_object('id', id, 'tipo', tipo, 'telefone', telefone, 'texto', texto,
        'enviar_apos', enviar_apos, 'tentativas', tentativas, 'erro', erro) x from wpp_fila where empresa_id = p_empresa and enviado_em is null and cancelado_em is null
        order by enviar_apos limit 50) y), '[]'::jsonb),
    'optout', coalesce((select jsonb_agg(jsonb_build_object('telefone', telefone, 'criado_em', criado_em) order by criado_em desc) from wpp_optout where empresa_id = p_empresa), '[]'::jsonb));
end $$;

create or replace function public.wpp_config_salvar(p_empresa uuid, p_config jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare m jsonb := '{}'::jsonb; k text; v jsonb; tipos text[] := array(select x->>'tipo' from jsonb_array_elements(wpp_catalogo()) x);
begin
  if not (eh_membro_empresa(p_empresa) and operacao_pode(p_empresa, 'configuracoes.integracoes.whatsapp.editar')) then raise exception 'Sem permissão para alterar o WhatsApp'; end if;
  for k, v in select key, value from jsonb_each(coalesce(p_config->'mensagens', '{}'::jsonb)) loop
    continue when not k = any(tipos);
    if v->>'hora' is not null and v->>'hora' !~ '^\d{2}:\d{2}$' then raise exception 'Horário inválido em %', k; end if;
    m := m || jsonb_build_object(k, jsonb_strip_nulls(jsonb_build_object('ativo', coalesce((v->>'ativo')::boolean, false), 'texto', left(nullif(btrim(v->>'texto'), ''), 1500),
      'hora', v->>'hora', 'dias', nullif(btrim(v->>'dias'), ''))));
  end loop;
  insert into wpp_config as c (empresa_id, ativo, hora_inicio, hora_fim, dias, limite_dia, site_url, mensagens, destinatarios, updated_at, updated_by)
  values (p_empresa, coalesce((p_config->>'ativo')::boolean, false), coalesce(nullif(p_config->>'hora_inicio', '')::time, '08:00'), coalesce(nullif(p_config->>'hora_fim', '')::time, '20:00'),
    coalesce((select array_agg(x::int) from jsonb_array_elements_text(case when jsonb_typeof(p_config->'dias') = 'array' then p_config->'dias' else '[]'::jsonb end) x where x ~ '^[1-7]$'), '{1,2,3,4,5,6}'),
    greatest(1, least(5000, coalesce((p_config->>'limite_dia')::int, 300))), coalesce(nullif(btrim(p_config->>'site_url'), ''), 'https://easyloc-zeta.vercel.app/'),
    m, coalesce(p_config->'destinatarios', '{}'::jsonb), now(), auth.uid())
  on conflict (empresa_id) do update set ativo = excluded.ativo, hora_inicio = excluded.hora_inicio, hora_fim = excluded.hora_fim, dias = excluded.dias,
    limite_dia = excluded.limite_dia, site_url = excluded.site_url, mensagens = excluded.mensagens, destinatarios = excluded.destinatarios,
    updated_at = now(), updated_by = auth.uid();
  if (select hora_inicio >= hora_fim from wpp_config where empresa_id = p_empresa) then raise exception 'O horário de início precisa ser antes do fim'; end if;
end $$;

-- Ações na fila: cancelar uma, tirar/colocar um número na lista de "não receber"
create or replace function public.wpp_fila_acao(p_empresa uuid, p_acao text, p_id uuid default null, p_telefone text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (eh_membro_empresa(p_empresa) and operacao_pode(p_empresa, 'configuracoes.integracoes.whatsapp.editar')) then raise exception 'Sem permissão'; end if;
  if p_acao = 'cancelar' then update wpp_fila set cancelado_em = now() where id = p_id and empresa_id = p_empresa and enviado_em is null;
  elsif p_acao = 'reenviar' then update wpp_fila set tentativas = 0, erro = null, enviar_apos = now() where id = p_id and empresa_id = p_empresa and enviado_em is null; perform wpp_disparar();
  elsif p_acao = 'optout_remover' then delete from wpp_optout where empresa_id = p_empresa and telefone = wpp_fone(p_telefone);
  elsif p_acao = 'optout_incluir' then
    if wpp_fone(p_telefone) is null then raise exception 'Número inválido'; end if;
    insert into wpp_optout (empresa_id, telefone, origem) values (p_empresa, wpp_fone(p_telefone), 'manual') on conflict do nothing;
  else raise exception 'Ação inválida'; end if;
end $$;

-- Usada pela Edge Function: pega as mensagens que já podem sair (respeitando o limite do dia)
create or replace function public.wpp_fila_pegar(p_limite int default 40)
returns setof wpp_fila language plpgsql security definer set search_path = public as $$
begin
  return query
  with lim as (
    select c.empresa_id, greatest(0, c.limite_dia - (select count(*) from wpp_fila f where f.empresa_id = c.empresa_id
              and f.enviado_em >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')) sobra
    from wpp_config c where c.ativo
  ), cand as (
    select f.*, row_number() over (partition by f.empresa_id order by f.enviar_apos) rn from wpp_fila f join lim on lim.empresa_id = f.empresa_id
     where f.enviado_em is null and f.cancelado_em is null and f.tentativas < 5 and f.enviar_apos <= now()
  )
  select f.* from wpp_fila f join cand on cand.id = f.id join lim on lim.empresa_id = f.empresa_id
   where cand.rn <= lim.sobra order by f.enviar_apos limit p_limite for update of f skip locked;
end $$;

create or replace function public.wpp_optout_registrar(p_empresa uuid, p_telefone text)
returns void language sql security definer set search_path = public as $$
  insert into wpp_optout (empresa_id, telefone) select p_empresa, wpp_fone(p_telefone) where wpp_fone(p_telefone) is not null on conflict do nothing;
  update wpp_fila set cancelado_em = now() where empresa_id = p_empresa and telefone = wpp_fone(p_telefone) and enviado_em is null and cancelado_em is null;
$$;

do $$
declare f text;
begin
  foreach f in array array['wpp_enfileirar(uuid,text,text,jsonb,text,jsonb)','wpp_disparar()','wpp_link_pedido(uuid)','wpp_rotina()','wpp_fila_pegar(int)',
    'wpp_optout_registrar(uuid,text)','wpp_interno(uuid,text,jsonb,text)','wpp_msg(uuid,text)','wpp_ativa(uuid,text)','wpp_vars_pedido(separacoes_pedidos)',
    'wpp_fone_pedido(separacoes_pedidos)','wpp_fone_funcionario(uuid)','wpp_vars_etapa(operacao_etapas)','wpp_proximo_horario(wpp_config,timestamptz)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.wpp_painel(uuid), public.wpp_config_salvar(uuid, jsonb), public.wpp_fila_acao(uuid, text, uuid, text) to authenticated;

do $$ begin
  perform cron.unschedule('wpp-rotina') where exists (select 1 from cron.job where jobname = 'wpp-rotina');
  perform cron.schedule('wpp-rotina', '*/10 * * * *', 'select public.wpp_rotina() where exists (select 1 from public.wpp_config where ativo)');
end $$;

commit;
