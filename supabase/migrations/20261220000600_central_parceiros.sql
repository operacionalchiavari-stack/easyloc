-- Central do parceiro de sublocação (19/12/2026).
-- O parceiro (fornecedor marcado como terceirização) entra com o login e a senha do Cadastro de Fornecedores (os mesmos
-- campos do acesso da transportadora) numa página própria e:
--  - vê os pedidos com os itens dele (sem o nome do cliente): orçamento, pré-reserva, reservado, cancelado;
--  - confirma cada reserva (Confirmo / Não tenho, com motivo);
--  - cuida do estoque dele: põe peças em manutenção, volta da manutenção, dá baixa, dá entrada;
--  - registra avarias do material dele com foto (vão para nossa aprovação; aceita vira conta a pagar);
--  - vê o que devemos a ele (contas a pagar) e envia a cobrança do período.

alter table public.app_sessoes drop constraint if exists app_sessoes_tipo_check;
alter table public.app_sessoes add constraint app_sessoes_tipo_check
  check (tipo in ('montador','free','transportadora','motorista','freteiro','parceiro'));

alter table public.terceirizacao_itens add column if not exists qtd_manutencao integer not null default 0 check (qtd_manutencao >= 0);
alter table public.fornecedores add column if not exists parceiro_chave uuid not null default gen_random_uuid();

create table if not exists public.parceiro_estoque_mov(
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  fornecedor_id uuid not null references public.fornecedores(id) on delete cascade,
  item_id uuid not null references public.terceirizacao_itens(id) on delete cascade,
  tipo text not null check (tipo in ('manutencao','volta','baixa','entrada')),
  quantidade integer not null check (quantidade > 0),
  motivo text check (motivo is null or length(motivo) <= 600),
  por_nome text,
  criado_em timestamptz not null default now());
create index if not exists parceiro_estoque_mov_forn on public.parceiro_estoque_mov(fornecedor_id, criado_em desc);

create table if not exists public.parceiro_reservas(
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  fornecedor_id uuid not null references public.fornecedores(id) on delete cascade,
  pedido_id uuid not null references public.separacoes_pedidos(id) on delete cascade,
  item_id uuid not null references public.terceirizacao_itens(id) on delete cascade,
  quantidade integer not null default 0,
  situacao text not null default 'aguardando' check (situacao in ('aguardando','confirmado','recusado')),
  motivo text check (motivo is null or length(motivo) <= 600),
  respondido_em timestamptz,
  atualizado_em timestamptz not null default now(),
  unique (pedido_id, item_id));
create index if not exists parceiro_reservas_forn on public.parceiro_reservas(fornecedor_id);

create table if not exists public.parceiro_avarias(
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  fornecedor_id uuid not null references public.fornecedores(id) on delete cascade,
  pedido_id uuid references public.separacoes_pedidos(id) on delete set null,
  item_id uuid references public.terceirizacao_itens(id) on delete set null,
  item_nome text,
  quantidade integer not null default 1 check (quantidade > 0),
  descricao text not null check (length(btrim(descricao)) between 3 and 2000),
  valor numeric(12,2) not null default 0 check (valor >= 0),
  fotos jsonb not null default '[]'::jsonb,
  situacao text not null default 'aguardando' check (situacao in ('aguardando','aceita','contestada')),
  valor_aceito numeric(12,2),
  resposta text,
  respondido_por uuid,
  respondido_por_nome text,
  respondido_em timestamptz,
  pagar_id uuid,
  criado_em timestamptz not null default now());
create index if not exists parceiro_avarias_forn on public.parceiro_avarias(fornecedor_id, criado_em desc);

create table if not exists public.parceiro_cobrancas(
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  fornecedor_id uuid not null references public.fornecedores(id) on delete cascade,
  referencia text not null check (length(btrim(referencia)) between 2 and 120),
  valor numeric(12,2) not null check (valor > 0),
  arquivo_path text,
  arquivo_nome text,
  observacao text check (observacao is null or length(observacao) <= 2000),
  situacao text not null default 'enviada' check (situacao in ('enviada','recebida','recusada')),
  resposta text,
  respondido_por_nome text,
  respondido_em timestamptz,
  criado_em timestamptz not null default now());
create index if not exists parceiro_cobrancas_forn on public.parceiro_cobrancas(fornecedor_id, criado_em desc);

-- Leitura pela equipe (quem vê pedidos ou o financeiro); gravação só pelas funções abaixo.
do $$ declare t text; begin
  foreach t in array array['parceiro_estoque_mov','parceiro_reservas','parceiro_avarias','parceiro_cobrancas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_ler', t);
    execute format('create policy %I on public.%I for select to authenticated using (eh_membro_empresa(empresa_id) and (operacao_pode(empresa_id, ''comercial.pedidos.visualizar'') or operacao_pode(empresa_id, ''financeiro.fluxo.visualizar'')))', t || '_ler', t);
    begin execute format('drop policy if exists seguranca_2fa on public.%I', t);
      execute format('create policy seguranca_2fa on public.%I as restrictive for all to authenticated using (seguranca_2fa_ok()) with check (seguranca_2fa_ok())', t);
    exception when undefined_function then null; end;
  end loop;
end $$;

-- Linhas de sublocação de cada pedido (um item pode estar em mais de um ambiente: soma).
create or replace function public.parceiro_linhas_pedidos(p_empresa uuid, p_fornecedor uuid)
returns table(pedido_id uuid, item_id uuid, quantidade integer)
language sql stable security definer set search_path to 'public' as $$
  select p.id, nullif(t->>'terceirizado_id','')::uuid, sum(greatest(coalesce((t->>'quantidade')::numeric,0),0))::int
    from separacoes_pedidos p
    cross join lateral jsonb_array_elements(case when jsonb_typeof(p.observacoes->'projeto_comercial'->'dados'->'terceirizados') = 'array'
      then p.observacoes->'projeto_comercial'->'dados'->'terceirizados' else '[]'::jsonb end) t
   where p.empresa_id = p_empresa and nullif(t->>'fornecedor_id','')::uuid = p_fornecedor
     and nullif(t->>'terceirizado_id','') is not null
     and exists (select 1 from terceirizacao_itens i where i.id = nullif(t->>'terceirizado_id','')::uuid and i.fornecedor_id = p_fornecedor)
   group by 1, 2;
$$;

-- Mantém parceiro_reservas igual aos pedidos em pré-reserva/reservado. Mudou a quantidade de uma reserva já respondida:
-- volta a "aguardando" (o parceiro confirma de novo).
create or replace function public.parceiro_reservas_sync(p_empresa uuid, p_fornecedor uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  with atual as (
    select l.pedido_id, l.item_id, l.quantidade from parceiro_linhas_pedidos(p_empresa, p_fornecedor) l
      join separacoes_pedidos p on p.id = l.pedido_id
     where p.status_comercial in ('pre_reserva','aprovado','enviado','finalizado') and l.quantidade > 0)
  insert into parceiro_reservas(empresa_id, fornecedor_id, pedido_id, item_id, quantidade)
  select p_empresa, p_fornecedor, a.pedido_id, a.item_id, a.quantidade from atual a
  on conflict (pedido_id, item_id) do update
    set quantidade = excluded.quantidade, atualizado_em = now(),
        situacao = case when parceiro_reservas.quantidade <> excluded.quantidade then 'aguardando' else parceiro_reservas.situacao end,
        respondido_em = case when parceiro_reservas.quantidade <> excluded.quantidade then null else parceiro_reservas.respondido_em end
    where parceiro_reservas.quantidade <> excluded.quantidade;
  delete from parceiro_reservas r where r.fornecedor_id = p_fornecedor and r.empresa_id = p_empresa
    and not exists (select 1 from parceiro_linhas_pedidos(p_empresa, p_fornecedor) l join separacoes_pedidos p on p.id = l.pedido_id
                     where l.pedido_id = r.pedido_id and l.item_id = r.item_id and l.quantidade > 0
                       and p.status_comercial in ('pre_reserva','aprovado','enviado','finalizado'));
end $$;

-- Itens que faltam: para cada pedido reservado/pré-reserva ainda não coletado, a soma do item em todos os pedidos que
-- cruzam o período dele passa do que o parceiro tem disponível (quantidade − manutenção).
create or replace function public.sublocacao_conflitos_(p_empresa uuid, p_fornecedor uuid)
returns table(pedido_id uuid, item_id uuid, precisa integer, disponivel integer)
language sql stable security definer set search_path to 'public' as $$
  with res as (
    select l.pedido_id, l.item_id, l.quantidade, coalesce(p.data_entrega, p.data_evento) ini,
           coalesce(p.data_coleta, p.data_evento_fim, p.data_evento) fim
      from parceiro_linhas_pedidos(p_empresa, p_fornecedor) l join separacoes_pedidos p on p.id = l.pedido_id
     where p.status_comercial in ('pre_reserva','aprovado','enviado','finalizado') and l.quantidade > 0
       and coalesce(p.data_coleta, p.data_evento_fim, p.data_evento) >= current_date)
  select a.pedido_id, a.item_id, sum(b.quantidade)::int, max(greatest(i.quantidade - i.qtd_manutencao, 0))::int
    from res a join res b on b.item_id = a.item_id and b.ini <= a.fim and b.fim >= a.ini
    join terceirizacao_itens i on i.id = a.item_id
   group by a.pedido_id, a.item_id
  having sum(b.quantidade) > max(greatest(i.quantidade - i.qtd_manutencao, 0));
$$;

create or replace function public.parceiro_sessao_(p_token text) returns app_sessoes
language plpgsql security definer set search_path to 'public' as $$
declare s app_sessoes;
begin
  s := app_sessao(p_token, 'parceiro');
  if not exists (select 1 from fornecedores where id = s.fornecedor_id and portal_ativo and terceirizacao) then
    raise exception 'SESSAO_EXPIRADA: Acesso desativado. Fale com a equipe.'; end if;
  return s;
end $$;

create or replace function public.parceiro_login(p_login text, p_senha text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare f fornecedores; t text; h text;
begin
  select * into f from fornecedores where lower(portal_login) = lower(btrim(coalesce(p_login, ''))) for update;
  if f.id is null then perform pg_sleep(0.4); return jsonb_build_object('erro', 'Login ou senha incorretos.'); end if;
  if f.portal_bloqueado_ate > now() then return jsonb_build_object('erro', 'Muitas tentativas. Tente de novo em alguns minutos.'); end if;
  select senha_hash into h from fornecedores_portal_senha where fornecedor_id = f.id;
  if not f.portal_ativo or h is null or h <> extensions.crypt(coalesce(p_senha, ''), h) then
    update fornecedores set portal_tentativas = case when portal_tentativas + 1 >= 5 then 0 else portal_tentativas + 1 end,
           portal_bloqueado_ate = case when portal_tentativas + 1 >= 5 then now() + interval '15 minutes' else portal_bloqueado_ate end
     where id = f.id;
    return jsonb_build_object('erro', 'Login ou senha incorretos.');
  end if;
  if not f.terceirizacao then return jsonb_build_object('erro', 'Este acesso não é de um parceiro de sublocação.'); end if;
  t := app_novo_token();
  insert into app_sessoes (token_hash, tipo, empresa_id, fornecedor_id, nome, perfil, expira_em)
  values (app_hash(t), 'parceiro', f.empresa_id, f.id, coalesce(nullif(f.nome_fantasia,''), f.nome_razao_social), 'PARCEIRO', now() + interval '30 days');
  update fornecedores set portal_tentativas = 0, portal_bloqueado_ate = null, portal_ultimo_acesso = now() where id = f.id;
  return jsonb_build_object('token', t, 'nome', coalesce(nullif(f.nome_fantasia,''), f.nome_razao_social));
end $$;

create or replace function public.parceiro_sair(p_token text) returns void
language sql security definer set search_path to 'public' as $$
  delete from app_sessoes where token_hash = app_hash(p_token) and tipo = 'parceiro';
$$;

-- Tudo o que a central mostra. Nunca devolve o nome do cliente.
create or replace function public.parceiro_painel(p_token text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare s app_sessoes; f fornecedores; e empresas; conf jsonb;
begin
  s := parceiro_sessao_(p_token);
  select * into f from fornecedores where id = s.fornecedor_id;
  select * into e from empresas where id = s.empresa_id;
  perform parceiro_reservas_sync(s.empresa_id, s.fornecedor_id);
  conf := coalesce((select jsonb_object_agg(c.pedido_id || ':' || c.item_id, jsonb_build_object('precisa', c.precisa, 'disponivel', c.disponivel))
                      from sublocacao_conflitos_(s.empresa_id, s.fornecedor_id) c), '{}'::jsonb);
  return jsonb_build_object(
    'parceiro', jsonb_build_object('id', f.id, 'nome', coalesce(nullif(f.nome_fantasia,''), f.nome_razao_social), 'foto', f.foto_url, 'chave', f.parceiro_chave),
    'empresa', jsonb_build_object('id', e.id, 'nome', coalesce(nullif(e.nome,''), e.razao_social), 'logo', e.logo_url),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'nome', coalesce(nullif(i.nome_fornecedor,''), i.produto), 'nosso_nome', i.produto,
        'codigo', i.codigo, 'foto', i.foto_url, 'largura', i.largura, 'altura', i.altura, 'profundidade', i.profundidade,
        'quantidade', i.quantidade, 'manutencao', i.qtd_manutencao, 'disponivel', greatest(i.quantidade - i.qtd_manutencao, 0), 'ativo', i.ativo)
        order by coalesce(nullif(i.nome_fornecedor,''), i.produto))
      from terceirizacao_itens i where i.fornecedor_id = f.id and i.empresa_id = s.empresa_id), '[]'::jsonb),
    'pedidos', coalesce((select jsonb_agg(x order by x->>'ordem') from (
      select jsonb_build_object('id', p.id, 'numero', p.numero_pedido, 'situacao', p.status_comercial, 'pre_reserva_ate', p.pre_reserva_ate,
        'tipo_evento', p.tipo_evento, 'local', p.local_nome, 'endereco', le.endereco, 'numero_endereco', le.numero_endereco,
        'entrega', p.data_entrega, 'hora_entrega', p.observacoes->>'horario_entrega', 'evento', p.data_evento, 'evento_fim', p.data_evento_fim,
        'coleta', p.data_coleta, 'hora_coleta', p.observacoes->>'horario_coleta',
        'ordem', coalesce(p.data_entrega, p.data_evento)::text || p.numero_pedido,
        'itens', (select jsonb_agg(jsonb_build_object('item_id', l.item_id, 'quantidade', l.quantidade,
            'nome', coalesce(nullif(i.nome_fornecedor,''), i.produto), 'foto', i.foto_url,
            'reserva_id', r.id, 'resposta', r.situacao, 'motivo', r.motivo, 'respondido_em', r.respondido_em,
            'falta', conf->(p.id || ':' || l.item_id))
            order by coalesce(nullif(i.nome_fornecedor,''), i.produto))
          from parceiro_linhas_pedidos(s.empresa_id, f.id) l join terceirizacao_itens i on i.id = l.item_id
          left join parceiro_reservas r on r.pedido_id = l.pedido_id and r.item_id = l.item_id
         where l.pedido_id = p.id and l.quantidade > 0)) x
        from separacoes_pedidos p left join locais_empresas le on le.id = p.local_id
       where p.empresa_id = s.empresa_id and p.id in (select pedido_id from parceiro_linhas_pedidos(s.empresa_id, f.id) where quantidade > 0)
         and coalesce(p.data_coleta, p.data_evento_fim, p.data_evento, current_date) >= current_date - 120) q), '[]'::jsonb),
    'estoque', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'item', coalesce(nullif(i.nome_fornecedor,''), i.produto), 'tipo', m.tipo,
        'quantidade', m.quantidade, 'motivo', m.motivo, 'por', m.por_nome, 'em', m.criado_em) order by m.criado_em desc)
      from (select * from parceiro_estoque_mov where fornecedor_id = f.id order by criado_em desc limit 150) m
      join terceirizacao_itens i on i.id = m.item_id), '[]'::jsonb),
    'avarias', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'pedido', p.numero_pedido, 'item', a.item_nome, 'quantidade', a.quantidade,
        'descricao', a.descricao, 'valor', a.valor, 'fotos', a.fotos, 'situacao', a.situacao, 'valor_aceito', a.valor_aceito,
        'resposta', a.resposta, 'respondido_em', a.respondido_em, 'em', a.criado_em) order by a.criado_em desc)
      from parceiro_avarias a left join separacoes_pedidos p on p.id = a.pedido_id where a.fornecedor_id = f.id), '[]'::jsonb),
    'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'documento', g.documento,
        'descricao', case when g.origem = 'sublocacao' and g.documento like 'Pedido %' then 'Sublocação · ' || g.documento else coalesce(g.descricao, g.documento) end,
        'origem', g.origem, 'valor', g.valor, 'pago', g.pago, 'aberto', g.aberto, 'vencimento', coalesce(g.programado_para, g.vencimento),
        'status', g.status, 'aguardando_fechamento', g.aguardando_fechamento,
        'fechamento', (select ff.referencia from fin_fechamentos ff where ff.id = g.fechamento_id),
        'pago_em', (select max(b.data) from fin_baixas b where b.pagar_id = g.id and b.estornado_em is null)) order by coalesce(g.programado_para, g.vencimento) desc)
      from fin_pagar g where g.fornecedor_id = f.id and g.empresa_id = s.empresa_id and g.status <> 'cancelado'), '[]'::jsonb),
    'cobrancas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'referencia', c.referencia, 'valor', c.valor, 'arquivo_nome', c.arquivo_nome,
        'arquivo_path', c.arquivo_path, 'observacao', c.observacao, 'situacao', c.situacao, 'resposta', c.resposta, 'em', c.criado_em,
        'respondido_em', c.respondido_em) order by c.criado_em desc)
      from parceiro_cobrancas c where c.fornecedor_id = f.id), '[]'::jsonb));
end $$;

create or replace function public.parceiro_reserva_responder(p_token text, p_reserva uuid, p_resposta text, p_motivo text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare s app_sessoes := parceiro_sessao_(p_token);
begin
  if p_resposta not in ('confirmado','recusado') then raise exception 'Responda Confirmo ou Não tenho.'; end if;
  if p_resposta = 'recusado' and length(btrim(coalesce(p_motivo,''))) < 3 then raise exception 'Conte o motivo (ex.: não tenho essa quantidade na data).'; end if;
  update parceiro_reservas set situacao = p_resposta, motivo = case when p_resposta = 'recusado' then btrim(p_motivo) end,
         respondido_em = now(), atualizado_em = now()
   where id = p_reserva and fornecedor_id = s.fornecedor_id;
  if not found then raise exception 'Reserva não encontrada.'; end if;
end $$;

create or replace function public.parceiro_estoque(p_token text, p_item uuid, p_tipo text, p_quantidade integer, p_motivo text, p_por text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare s app_sessoes := parceiro_sessao_(p_token); i terceirizacao_itens;
begin
  select * into i from terceirizacao_itens where id = p_item and fornecedor_id = s.fornecedor_id for update;
  if i.id is null then raise exception 'Item não encontrado.'; end if;
  if coalesce(p_quantidade,0) <= 0 then raise exception 'Informe a quantidade.'; end if;
  if p_tipo in ('manutencao','baixa') and length(btrim(coalesce(p_motivo,''))) < 3 then raise exception 'Conte o motivo.'; end if;
  if p_tipo = 'manutencao' then
    if p_quantidade > i.quantidade - i.qtd_manutencao then raise exception 'Você tem % disponível(is) deste item.', i.quantidade - i.qtd_manutencao; end if;
    update terceirizacao_itens set qtd_manutencao = qtd_manutencao + p_quantidade, atualizado_em = now() where id = i.id;
  elsif p_tipo = 'volta' then
    if p_quantidade > i.qtd_manutencao then raise exception 'Só há % em manutenção.', i.qtd_manutencao; end if;
    update terceirizacao_itens set qtd_manutencao = qtd_manutencao - p_quantidade, atualizado_em = now() where id = i.id;
  elsif p_tipo = 'baixa' then
    if p_quantidade > i.quantidade - i.qtd_manutencao then raise exception 'Você tem % disponível(is) deste item.', i.quantidade - i.qtd_manutencao; end if;
    update terceirizacao_itens set quantidade = quantidade - p_quantidade, atualizado_em = now() where id = i.id;
  elsif p_tipo = 'entrada' then
    update terceirizacao_itens set quantidade = quantidade + p_quantidade, atualizado_em = now() where id = i.id;
  else raise exception 'Movimento inválido.'; end if;
  insert into parceiro_estoque_mov(empresa_id, fornecedor_id, item_id, tipo, quantidade, motivo, por_nome)
  values (s.empresa_id, s.fornecedor_id, i.id, p_tipo, p_quantidade, nullif(btrim(coalesce(p_motivo,'')),''), coalesce(nullif(btrim(coalesce(p_por,'')),''), s.nome));
  select * into i from terceirizacao_itens where id = p_item;
  return jsonb_build_object('quantidade', i.quantidade, 'manutencao', i.qtd_manutencao, 'disponivel', greatest(i.quantidade - i.qtd_manutencao, 0));
end $$;

create or replace function public.parceiro_avaria(p_token text, p_pedido uuid, p_item uuid, p_quantidade integer, p_descricao text, p_valor numeric, p_fotos jsonb) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare s app_sessoes := parceiro_sessao_(p_token); v uuid; n text; chave text;
begin
  select coalesce(nullif(nome_fornecedor,''), produto) into n from terceirizacao_itens where id = p_item and fornecedor_id = s.fornecedor_id;
  if n is null then raise exception 'Escolha o item.'; end if;
  if p_pedido is not null and not exists (select 1 from parceiro_linhas_pedidos(s.empresa_id, s.fornecedor_id) l where l.pedido_id = p_pedido) then
    raise exception 'Este pedido não tem itens seus.'; end if;
  if jsonb_typeof(p_fotos) <> 'array' or jsonb_array_length(p_fotos) = 0 then raise exception 'Envie pelo menos uma foto da avaria.'; end if;
  select parceiro_chave::text into chave from fornecedores where id = s.fornecedor_id;
  if exists (select 1 from jsonb_array_elements_text(p_fotos) x where x not like s.empresa_id || '/' || chave || '/%') then raise exception 'Foto inválida.'; end if;
  insert into parceiro_avarias(empresa_id, fornecedor_id, pedido_id, item_id, item_nome, quantidade, descricao, valor, fotos)
  values (s.empresa_id, s.fornecedor_id, p_pedido, p_item, n, greatest(coalesce(p_quantidade,1),1), btrim(p_descricao), greatest(coalesce(p_valor,0),0), p_fotos)
  returning id into v;
  return v;
end $$;

create or replace function public.parceiro_cobranca(p_token text, p_referencia text, p_valor numeric, p_path text, p_nome text, p_obs text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare s app_sessoes := parceiro_sessao_(p_token); v uuid; chave text;
begin
  select parceiro_chave::text into chave from fornecedores where id = s.fornecedor_id;
  if coalesce(p_valor,0) <= 0 then raise exception 'Informe o valor da cobrança.'; end if;
  if p_path is null or p_path not like s.empresa_id || '/' || chave || '/%' then raise exception 'Anexe o arquivo da cobrança (nota ou boleto).'; end if;
  insert into parceiro_cobrancas(empresa_id, fornecedor_id, referencia, valor, arquivo_path, arquivo_nome, observacao)
  values (s.empresa_id, s.fornecedor_id, btrim(p_referencia), p_valor, p_path, nullif(btrim(coalesce(p_nome,'')),''), nullif(btrim(coalesce(p_obs,'')),''))
  returning id into v;
  return v;
end $$;

-- ===== Lado da equipe =====
create or replace function public.sublocacao_central(p_empresa uuid, p_fornecedor uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare f fornecedores;
begin
  if not eh_membro_empresa(p_empresa) or not (operacao_pode(p_empresa, 'comercial.pedidos.visualizar') or operacao_pode(p_empresa, 'financeiro.fluxo.visualizar')) then
    raise exception 'Sem permissão.'; end if;
  select * into f from fornecedores where id = p_fornecedor and empresa_id = p_empresa;
  if f.id is null then raise exception 'Parceiro não encontrado.'; end if;
  perform parceiro_reservas_sync(p_empresa, p_fornecedor);
  return jsonb_build_object(
    'acesso', jsonb_build_object('login', f.portal_login, 'ativo', f.portal_ativo, 'ultimo_acesso', f.portal_ultimo_acesso),
    'reservas', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'pedido_id', p.id, 'numero', p.numero_pedido, 'cliente', p.cliente_nome,
        'local', p.local_nome, 'situacao_pedido', p.status_comercial, 'entrega', p.data_entrega, 'evento', p.data_evento, 'coleta', p.data_coleta,
        'item', coalesce(nullif(i.nome_fornecedor,''), i.produto), 'nosso_nome', i.produto, 'foto', i.foto_url, 'quantidade', r.quantidade,
        'situacao', r.situacao, 'motivo', r.motivo, 'respondido_em', r.respondido_em,
        'falta', (select jsonb_build_object('precisa', c.precisa, 'disponivel', c.disponivel) from sublocacao_conflitos_(p_empresa, p_fornecedor) c
                   where c.pedido_id = p.id and c.item_id = i.id))
        order by coalesce(p.data_entrega, p.data_evento), p.numero_pedido)
      from parceiro_reservas r join separacoes_pedidos p on p.id = r.pedido_id join terceirizacao_itens i on i.id = r.item_id
     where r.fornecedor_id = p_fornecedor and coalesce(p.data_coleta, p.data_evento_fim, p.data_evento) >= current_date - 30), '[]'::jsonb),
    'estoque', coalesce((select jsonb_agg(jsonb_build_object('item', coalesce(nullif(i.nome_fornecedor,''), i.produto), 'tipo', m.tipo, 'quantidade', m.quantidade,
        'motivo', m.motivo, 'por', m.por_nome, 'em', m.criado_em) order by m.criado_em desc)
      from (select * from parceiro_estoque_mov where fornecedor_id = p_fornecedor order by criado_em desc limit 150) m join terceirizacao_itens i on i.id = m.item_id), '[]'::jsonb),
    'avarias', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'pedido', p.numero_pedido, 'pedido_id', a.pedido_id, 'cliente', p.cliente_nome,
        'item', a.item_nome, 'quantidade', a.quantidade, 'descricao', a.descricao, 'valor', a.valor, 'fotos', a.fotos, 'situacao', a.situacao,
        'valor_aceito', a.valor_aceito, 'resposta', a.resposta, 'respondido_por', a.respondido_por_nome, 'respondido_em', a.respondido_em, 'em', a.criado_em)
        order by (a.situacao = 'aguardando') desc, a.criado_em desc)
      from parceiro_avarias a left join separacoes_pedidos p on p.id = a.pedido_id where a.fornecedor_id = p_fornecedor), '[]'::jsonb),
    'cobrancas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'referencia', c.referencia, 'valor', c.valor, 'arquivo_path', c.arquivo_path,
        'arquivo_nome', c.arquivo_nome, 'observacao', c.observacao, 'situacao', c.situacao, 'resposta', c.resposta, 'respondido_por', c.respondido_por_nome,
        'respondido_em', c.respondido_em, 'em', c.criado_em) order by (c.situacao = 'enviada') desc, c.criado_em desc)
      from parceiro_cobrancas c where c.fornecedor_id = p_fornecedor), '[]'::jsonb));
end $$;

-- Contagens para as bolinhas da tela de Sublocações (por parceiro).
create or replace function public.sublocacao_pendencias(p_empresa uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare f record; res jsonb := '{}'::jsonb;
begin
  if not eh_membro_empresa(p_empresa) or not operacao_pode(p_empresa, 'comercial.pedidos.visualizar') then return '{}'::jsonb; end if;
  for f in select id from fornecedores where empresa_id = p_empresa and terceirizacao loop
    perform parceiro_reservas_sync(p_empresa, f.id);
    res := res || jsonb_build_object(f.id::text, jsonb_build_object(
      'recusadas', (select count(*) from parceiro_reservas r join separacoes_pedidos p on p.id = r.pedido_id where r.fornecedor_id = f.id and r.situacao = 'recusado'
                      and coalesce(p.data_coleta, p.data_evento_fim, p.data_evento) >= current_date),
      'aguardando', (select count(*) from parceiro_reservas r join separacoes_pedidos p on p.id = r.pedido_id where r.fornecedor_id = f.id and r.situacao = 'aguardando'
                      and coalesce(p.data_coleta, p.data_evento_fim, p.data_evento) >= current_date),
      'faltas', (select count(*) from sublocacao_conflitos_(p_empresa, f.id)),
      'avarias', (select count(*) from parceiro_avarias where fornecedor_id = f.id and situacao = 'aguardando'),
      'cobrancas', (select count(*) from parceiro_cobrancas where fornecedor_id = f.id and situacao = 'enviada')));
  end loop;
  return res;
end $$;

-- Resposta do parceiro e falta, por item sublocado de um pedido (para a Lista Completa do pedido).
create or replace function public.sublocacao_respostas_pedido(p_empresa uuid, p_pedido uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare f uuid; res jsonb := '{}'::jsonb;
begin
  if not eh_membro_empresa(p_empresa) or not operacao_pode(p_empresa, 'comercial.pedidos.visualizar') then return '{}'::jsonb; end if;
  for f in select distinct nullif(t->>'fornecedor_id','')::uuid from separacoes_pedidos p
     cross join lateral jsonb_array_elements(case when jsonb_typeof(p.observacoes->'projeto_comercial'->'dados'->'terceirizados') = 'array'
       then p.observacoes->'projeto_comercial'->'dados'->'terceirizados' else '[]'::jsonb end) t
    where p.id = p_pedido and p.empresa_id = p_empresa and nullif(t->>'fornecedor_id','') is not null loop
    perform parceiro_reservas_sync(p_empresa, f);
  end loop;
  select coalesce(jsonb_object_agg(r.item_id::text, jsonb_build_object('situacao', r.situacao, 'motivo', r.motivo, 'respondido_em', r.respondido_em)), '{}'::jsonb)
    into res from parceiro_reservas r where r.pedido_id = p_pedido;
  return res;
end $$;

create or replace function public.sublocacao_avaria_decidir(p_empresa uuid, p_avaria uuid, p_aceitar boolean, p_valor numeric, p_resposta text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare a parceiro_avarias; f fornecedores; v_pagar uuid; v_nome text;
begin
  if not eh_membro_empresa(p_empresa) or not operacao_pode(p_empresa, 'comercial.pedidos.editar') then raise exception 'Sem permissão para decidir avarias.'; end if;
  select * into a from parceiro_avarias where id = p_avaria and empresa_id = p_empresa for update;
  if a.id is null then raise exception 'Avaria não encontrada.'; end if;
  if a.situacao <> 'aguardando' then raise exception 'Esta avaria já foi decidida.'; end if;
  if not p_aceitar and length(btrim(coalesce(p_resposta,''))) < 5 then raise exception 'Explique por que a avaria foi contestada.'; end if;
  select * into f from fornecedores where id = a.fornecedor_id;
  v_nome := coalesce((select nome from funcionarios_acesso where id = auth.uid()), (select nome from usuarios where id = auth.uid()), 'Equipe');
  if p_aceitar and coalesce(p_valor, a.valor) > 0 then
    insert into fin_pagar(empresa_id, origem, origem_id, fornecedor_id, fornecedor_nome, documento, descricao, emissao, competencia, vencimento, valor,
                          categoria_id, observacoes, criado_por)
    values (p_empresa, 'avaria_parceiro', a.id, f.id, coalesce(nullif(f.nome_fantasia,''), f.nome_razao_social),
            'Avaria' || coalesce(' · Pedido ' || (select numero_pedido from separacoes_pedidos where id = a.pedido_id), ''),
            'Avaria · ' || a.item_nome || ' (' || a.quantidade || ')', current_date, current_date, current_date + 30, coalesce(p_valor, a.valor),
            fin_categoria(p_empresa, 'sublocacao'), 'Avaria registrada pelo parceiro e aceita por ' || v_nome || coalesce(': ' || nullif(btrim(p_resposta),''), ''), auth.uid())
    returning id into v_pagar;
    if a.pedido_id is not null then
      insert into fin_custos_evento(empresa_id, pedido_id, categoria, descricao, valor, pagar_id, criado_por)
      values (p_empresa, a.pedido_id, 'terceiros', 'Avaria de sublocação · ' || a.item_nome, coalesce(p_valor, a.valor), v_pagar, auth.uid());
    end if;
  end if;
  update parceiro_avarias set situacao = case when p_aceitar then 'aceita' else 'contestada' end,
         valor_aceito = case when p_aceitar then coalesce(p_valor, a.valor) end, resposta = nullif(btrim(coalesce(p_resposta,'')),''),
         respondido_por = auth.uid(), respondido_por_nome = v_nome, respondido_em = now(), pagar_id = v_pagar
   where id = a.id;
end $$;

create or replace function public.sublocacao_cobranca_decidir(p_empresa uuid, p_cobranca uuid, p_situacao text, p_resposta text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_nome text;
begin
  if not eh_membro_empresa(p_empresa) or not (operacao_pode(p_empresa, 'comercial.pedidos.editar') or operacao_pode(p_empresa, 'financeiro.contas_pagar.editar')) then
    raise exception 'Sem permissão.'; end if;
  if p_situacao not in ('recebida','recusada') then raise exception 'Situação inválida.'; end if;
  if p_situacao = 'recusada' and length(btrim(coalesce(p_resposta,''))) < 5 then raise exception 'Explique por que a cobrança foi recusada.'; end if;
  v_nome := coalesce((select nome from funcionarios_acesso where id = auth.uid()), (select nome from usuarios where id = auth.uid()), 'Equipe');
  update parceiro_cobrancas set situacao = p_situacao, resposta = nullif(btrim(coalesce(p_resposta,'')),''), respondido_por_nome = v_nome, respondido_em = now()
   where id = p_cobranca and empresa_id = p_empresa;
  if not found then raise exception 'Cobrança não encontrada.'; end if;
end $$;

-- Arquivos do parceiro (fotos de avaria, cobranças): bucket privado, pasta <empresa>/<chave do parceiro>/.
insert into storage.buckets(id, name, public, file_size_limit)
values ('parceiros', 'parceiros', false, 20971520) on conflict (id) do update set public = false, file_size_limit = 20971520;

create or replace function public.parceiro_storage_pode(p_name text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from fornecedores f where f.terceirizacao and f.portal_ativo
     and f.empresa_id::text = split_part(p_name, '/', 1) and f.parceiro_chave::text = split_part(p_name, '/', 2));
$$;
grant execute on function public.parceiro_storage_pode(text) to anon, authenticated;

drop policy if exists parceiros_arquivos_parceiro_ler on storage.objects;
drop policy if exists parceiros_arquivos_parceiro_enviar on storage.objects;
drop policy if exists parceiros_arquivos_equipe_ler on storage.objects;
create policy parceiros_arquivos_parceiro_ler on storage.objects for select to anon, authenticated
  using (bucket_id = 'parceiros' and public.parceiro_storage_pode(name));
create policy parceiros_arquivos_parceiro_enviar on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'parceiros' and public.parceiro_storage_pode(name));
create policy parceiros_arquivos_equipe_ler on storage.objects for select to authenticated
  using (bucket_id = 'parceiros' and public.eh_membro_empresa(nullif(split_part(name, '/', 1), '')::uuid));

revoke all on function public.parceiro_linhas_pedidos(uuid,uuid), public.parceiro_reservas_sync(uuid,uuid), public.sublocacao_conflitos_(uuid,uuid),
  public.parceiro_sessao_(text) from public, anon, authenticated;
grant execute on function public.parceiro_login(text,text), public.parceiro_sair(text), public.parceiro_painel(text),
  public.parceiro_reserva_responder(text,uuid,text,text), public.parceiro_estoque(text,uuid,text,integer,text,text),
  public.parceiro_avaria(text,uuid,uuid,integer,text,numeric,jsonb), public.parceiro_cobranca(text,text,numeric,text,text,text) to anon, authenticated;
revoke all on function public.sublocacao_central(uuid,uuid), public.sublocacao_pendencias(uuid), public.sublocacao_respostas_pedido(uuid,uuid),
  public.sublocacao_avaria_decidir(uuid,uuid,boolean,numeric,text), public.sublocacao_cobranca_decidir(uuid,uuid,text,text) from public, anon;
grant execute on function public.sublocacao_central(uuid,uuid), public.sublocacao_pendencias(uuid), public.sublocacao_respostas_pedido(uuid,uuid),
  public.sublocacao_avaria_decidir(uuid,uuid,boolean,numeric,text), public.sublocacao_cobranca_decidir(uuid,uuid,text,text) to authenticated;
