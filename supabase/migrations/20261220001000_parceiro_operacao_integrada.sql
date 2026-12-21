-- Operação compartilhada com o parceiro. Registros não expõem clientes nem preço de venda.
begin;
create table public.parceiro_portal_usuarios (
  id uuid primary key default gen_random_uuid(), empresa_id uuid not null references empresas(id),
  fornecedor_id uuid not null references fornecedores(id), nome text not null, login text not null,
  senha_hash text not null, perfil text not null check(perfil in ('operacao','estoque','financeiro')),
  ativo boolean not null default true, tentativas int not null default 0, bloqueado_ate timestamptz,
  criado_em timestamptz not null default now(), unique(login));
create unique index parceiro_portal_login on public.parceiro_portal_usuarios(lower(login));
alter table public.app_sessoes add column parceiro_usuario_id uuid references public.parceiro_portal_usuarios(id);
create table public.parceiro_portal_registros (
  id uuid primary key default gen_random_uuid(), empresa_id uuid not null references empresas(id),
  fornecedor_id uuid not null references fornecedores(id), tipo text not null,
  reserva_id uuid references parceiro_reservas(id), item_id uuid references terceirizacao_itens(id),
  titulo_id uuid references fin_pagar(id), parent_id uuid references public.parceiro_portal_registros(id),
  dados jsonb not null default '{}', situacao text not null default 'enviada',
  autor text not null, lado text not null default 'parceiro' check(lado in ('parceiro','equipe','sistema')),
  resposta text, respondido_por text, respondido_em timestamptz, criado_em timestamptz not null default now());
create index parceiro_portal_registros_forn on public.parceiro_portal_registros(fornecedor_id,criado_em desc);
create index parceiro_portal_registros_res on public.parceiro_portal_registros(reserva_id,tipo);
alter table public.parceiro_reservas add column referencia text generated always as ('RV-' || upper(left(id::text,8))) stored,
  add column quantidade_confirmada integer, add column cancelada boolean not null default false,
  add column snapshot jsonb, add column custo_acordado numeric(14,2), add column prazo_confirmacao timestamptz,
  add column alteracao_vista_em timestamptz;
alter table public.parceiro_reservas drop constraint parceiro_reservas_situacao_check;
alter table public.parceiro_reservas add constraint parceiro_reservas_situacao_check check(situacao in ('aguardando','confirmado','recusado','parcial'));

do $$ declare t text; begin
  foreach t in array array['parceiro_portal_usuarios','parceiro_portal_registros'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
  end loop;
end $$;

-- Acesso secundário herda fornecedor/empresa e é verificado em cada chamada.
create or replace function public.parceiro_sessao_(p_token text) returns app_sessoes
language plpgsql security definer set search_path=public as $$
declare s app_sessoes;
begin
  s:=app_sessao(p_token,'parceiro');
  if not exists(select 1 from fornecedores where id=s.fornecedor_id and empresa_id=s.empresa_id and portal_ativo and terceirizacao)
    or (s.parceiro_usuario_id is not null and not exists(select 1 from parceiro_portal_usuarios where id=s.parceiro_usuario_id and ativo and fornecedor_id=s.fornecedor_id))
    then raise exception 'SESSAO_EXPIRADA: Acesso desativado.'; end if;
  return s;
end $$;
create function public.parceiro_portal_permitir_(p_token text,p_area text) returns app_sessoes
language plpgsql security definer set search_path=public as $$
declare s app_sessoes:=parceiro_sessao_(p_token); perfil text;
begin
  if s.parceiro_usuario_id is null then return s; end if;
  select u.perfil into perfil from parceiro_portal_usuarios u where u.id=s.parceiro_usuario_id;
  if p_area='leitura' or p_area=perfil or (p_area='mensagem') then return s; end if;
  raise exception 'Seu acesso não permite esta ação.';
end $$;
alter function public.parceiro_login(text,text) rename to parceiro_login_base_v3;
create function public.parceiro_login(p_login text,p_senha text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare u parceiro_portal_usuarios; t text;
begin
  select * into u from parceiro_portal_usuarios where lower(login)=lower(btrim(p_login)) for update;
  if u.id is null then return parceiro_login_base_v3(p_login,p_senha); end if;
  if u.bloqueado_ate>now() or not u.ativo then return jsonb_build_object('erro','Acesso indisponível. Fale com o responsável.'); end if;
  if u.senha_hash<>extensions.crypt(coalesce(p_senha,''),u.senha_hash) then
    update parceiro_portal_usuarios set tentativas=case when tentativas>=4 then 0 else tentativas+1 end,
      bloqueado_ate=case when tentativas>=4 then now()+interval '15 minutes' end where id=u.id;
    return jsonb_build_object('erro','Login ou senha incorretos.');
  end if;
  if not exists(select 1 from fornecedores where id=u.fornecedor_id and portal_ativo and terceirizacao) then return jsonb_build_object('erro','Acesso desativado.'); end if;
  t:=app_novo_token();
  insert into app_sessoes(token_hash,tipo,empresa_id,fornecedor_id,nome,perfil,expira_em,parceiro_usuario_id)
    values(app_hash(t),'parceiro',u.empresa_id,u.fornecedor_id,u.nome,u.perfil,now()+interval '30 days',u.id);
  update parceiro_portal_usuarios set tentativas=0,bloqueado_ate=null where id=u.id;
  return jsonb_build_object('token',t,'nome',u.nome);
end $$;
create function public.parceiro_portal_usuario(p_token text,p_dados jsonb) returns void
language plpgsql security definer set search_path=public as $$
declare s app_sessoes:=parceiro_portal_permitir_(p_token,'administrador'); v uuid:=nullif(p_dados->>'id','')::uuid; perfil text:=p_dados->>'perfil';
begin
  if s.parceiro_usuario_id is not null then raise exception 'Somente o responsável administra acessos.'; end if;
  if v is not null then
    update parceiro_portal_usuarios set ativo=coalesce((p_dados->>'ativo')::boolean,false) where id=v and fornecedor_id=s.fornecedor_id;
    if not found then raise exception 'Acesso não encontrado.'; end if;
    delete from app_sessoes where parceiro_usuario_id=v; return;
  end if;
  if perfil not in ('operacao','estoque','financeiro') or length(btrim(p_dados->>'nome'))<2 or length(btrim(p_dados->>'login'))<3 or length(p_dados->>'senha')<10 then raise exception 'Informe nome, login, perfil e senha com pelo menos 10 caracteres.'; end if;
  if exists(select 1 from fornecedores where lower(portal_login)=lower(btrim(p_dados->>'login'))) then raise exception 'Login já utilizado.'; end if;
  insert into parceiro_portal_usuarios(empresa_id,fornecedor_id,nome,login,perfil,senha_hash)
    values(s.empresa_id,s.fornecedor_id,btrim(p_dados->>'nome'),lower(btrim(p_dados->>'login')),perfil,extensions.crypt(p_dados->>'senha',extensions.gen_salt('bf')));
end $$;

-- Mantém cancelamentos e detecta alterações, preservando o aceite anterior no histórico.
create or replace function public.parceiro_reservas_sync(p_empresa uuid,p_fornecedor uuid) returns void
language plpgsql security definer set search_path=public as $$
declare x record; r parceiro_reservas; snap jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_fornecedor::text,17));
  for x in select l.*,p.data_entrega,p.data_evento,p.data_coleta,p.status_comercial,
    (select round(sum(coalesce((t->>'custo')::numeric,0)*coalesce((t->>'quantidade')::numeric,0))/nullif(sum(coalesce((t->>'quantidade')::numeric,0)),0),2)
      from jsonb_array_elements(coalesce(p.observacoes->'projeto_comercial'->'dados'->'terceirizados','[]')) t
      where t->>'terceirizado_id'=l.item_id::text and t->>'fornecedor_id'=p_fornecedor::text) custo
    from parceiro_linhas_pedidos(p_empresa,p_fornecedor) l join separacoes_pedidos p on p.id=l.pedido_id
    where p.status_comercial in ('pre_reserva','aprovado','enviado','finalizado') and l.quantidade>0 loop
    snap:=jsonb_build_object('quantidade',x.quantidade,'entrega',x.data_entrega,'evento',x.data_evento,'coleta',x.data_coleta,'custo',x.custo);
    select * into r from parceiro_reservas where pedido_id=x.pedido_id and item_id=x.item_id for update;
    if r.id is null then
      insert into parceiro_reservas(empresa_id,fornecedor_id,pedido_id,item_id,quantidade,snapshot,prazo_confirmacao)
        values(p_empresa,p_fornecedor,x.pedido_id,x.item_id,x.quantidade,snap,now()+interval '24 hours');
    elsif r.snapshot is null then
      update parceiro_reservas set snapshot=snap,custo_acordado=case when situacao='confirmado' then x.custo end,
        quantidade_confirmada=case when situacao='confirmado' then quantidade else 0 end where id=r.id;
    elsif r.snapshot<>snap or r.cancelada then
      insert into parceiro_portal_registros(empresa_id,fornecedor_id,tipo,reserva_id,item_id,dados,autor,lado,situacao)
        values(p_empresa,p_fornecedor,'alteracao',r.id,r.item_id,jsonb_build_object('antes',r.snapshot,'depois',snap,'referencia',r.referencia),'Sistema','sistema','nova');
      update parceiro_reservas set quantidade=x.quantidade,snapshot=snap,cancelada=false,situacao='aguardando',quantidade_confirmada=0,
        respondido_em=null,prazo_confirmacao=now()+interval '24 hours',alteracao_vista_em=null,atualizado_em=now() where id=r.id;
    end if;
  end loop;
  for r in select * from parceiro_reservas a where a.empresa_id=p_empresa and a.fornecedor_id=p_fornecedor and not a.cancelada
    and not exists(select 1 from parceiro_linhas_pedidos(p_empresa,p_fornecedor) l join separacoes_pedidos p on p.id=l.pedido_id
      where l.pedido_id=a.pedido_id and l.item_id=a.item_id and l.quantidade>0 and p.status_comercial in ('pre_reserva','aprovado','enviado','finalizado')) loop
    update parceiro_reservas set cancelada=true,alteracao_vista_em=null,atualizado_em=now() where id=r.id;
    insert into parceiro_portal_registros(empresa_id,fornecedor_id,tipo,reserva_id,item_id,dados,autor,lado,situacao)
      values(p_empresa,p_fornecedor,'cancelamento',r.id,r.item_id,jsonb_build_object('referencia',r.referencia,'antes',r.snapshot),'Sistema','sistema','nova');
  end loop;
end $$;
create function public.parceiro_reserva_quantidade(p_token text,p_reserva uuid,p_quantidade integer,p_motivo text default null) returns void
language plpgsql security definer set search_path=public as $$
declare s app_sessoes:=parceiro_portal_permitir_(p_token,'operacao'); r parceiro_reservas; sit text;
begin
  perform parceiro_reservas_sync(s.empresa_id,s.fornecedor_id);
  select * into r from parceiro_reservas where id=p_reserva and fornecedor_id=s.fornecedor_id for update;
  if r.id is null or r.cancelada then raise exception 'Reserva indisponível.'; end if;
  if p_quantidade is null or p_quantidade<0 or p_quantidade>r.quantidade then raise exception 'Informe uma quantidade entre 0 e %.',r.quantidade; end if;
  if p_quantidade<r.quantidade and length(btrim(coalesce(p_motivo,'')))<3 then raise exception 'Informe o motivo da diferença.'; end if;
  sit:=case when p_quantidade=r.quantidade then 'confirmado' when p_quantidade=0 then 'recusado' else 'parcial' end;
  update parceiro_reservas set quantidade_confirmada=p_quantidade,situacao=sit,motivo=p_motivo,respondido_em=now(),alteracao_vista_em=now(),
    custo_acordado=(snapshot->>'custo')::numeric,atualizado_em=now() where id=r.id;
  insert into parceiro_portal_registros(empresa_id,fornecedor_id,tipo,reserva_id,item_id,dados,autor,situacao)
    values(s.empresa_id,s.fornecedor_id,'confirmacao',r.id,r.item_id,jsonb_build_object('quantidade',p_quantidade,'solicitada',r.quantidade,'motivo',p_motivo,'referencia',r.referencia,'custo',r.snapshot->'custo'),s.nome,sit);
end $$;
create or replace function public.parceiro_reserva_responder(p_token text,p_reserva uuid,p_resposta text,p_motivo text) returns void
language plpgsql security definer set search_path=public as $$
declare q integer;
begin
  if p_resposta not in ('confirmado','recusado') then raise exception 'Resposta inválida.'; end if;
  select quantidade into q from parceiro_reservas where id=p_reserva;
  perform parceiro_reserva_quantidade(p_token,p_reserva,case when p_resposta='confirmado' then q else 0 end,p_motivo);
end $$;

-- Histórico paginado por item, sem o antigo limite compartilhado de 150 movimentos.
create function public.parceiro_historico_item(p_token text,p_item uuid,p_manutencao boolean default false,p_offset int default 0) returns jsonb
language plpgsql security definer set search_path=public as $$
declare s app_sessoes:=parceiro_sessao_(p_token);
begin
  if not exists(select 1 from terceirizacao_itens where id=p_item and fornecedor_id=s.fornecedor_id) then raise exception 'Item não encontrado.'; end if;
  return jsonb_build_object('registros',(select coalesce(jsonb_agg(to_jsonb(m) order by m.criado_em desc),'[]') from
    (select id,tipo,quantidade,motivo,por_nome,criado_em from parceiro_estoque_mov where item_id=p_item and fornecedor_id=s.fornecedor_id
      and (tipo in ('manutencao','volta'))=p_manutencao order by criado_em desc,id limit 50 offset greatest(p_offset,0)) m),
    'total',(select count(*) from parceiro_estoque_mov where item_id=p_item and fornecedor_id=s.fornecedor_id and (tipo in ('manutencao','volta'))=p_manutencao));
end $$;

-- Disponibilidade calculada dia a dia: compromissos em dias diferentes não se somam.
create function public.parceiro_disponibilidade(p_token text,p_inicio date,p_fim date) returns jsonb
language plpgsql security definer set search_path=public as $$
declare s app_sessoes:=parceiro_sessao_(p_token);
begin
  if p_inicio is null or p_fim is null or p_fim<p_inicio or p_fim-p_inicio>366 then raise exception 'Informe um período de até 366 dias.'; end if;
  perform parceiro_reservas_sync(s.empresa_id,s.fornecedor_id);
  return (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'nome',coalesce(nullif(i.nome_fornecedor,''),i.produto),'total',i.quantidade,
    'manutencao',i.qtd_manutencao,'comprometido',a.pico,'livre',greatest(i.quantidade-i.qtd_manutencao-a.pico,0)) order by i.produto),'[]')
    from terceirizacao_itens i cross join lateral (
      select coalesce(max(coalesce((select sum(r.quantidade) from parceiro_reservas r where r.item_id=i.id and not r.cancelada
          and d::date between coalesce((r.snapshot->>'entrega')::date,(r.snapshot->>'evento')::date) and coalesce((r.snapshot->>'coleta')::date,(r.snapshot->>'evento')::date,(r.snapshot->>'entrega')::date)),0)
        +coalesce((select sum((b.dados->>'quantidade')::int) from parceiro_portal_registros b where b.item_id=i.id and b.tipo='bloqueio' and b.situacao='ativo'
          and d::date between (b.dados->>'inicio')::date and (b.dados->>'fim')::date),0)),0) pico
      from generate_series(p_inicio::timestamp,p_fim::timestamp,interval '1 day') d) a
    where i.fornecedor_id=s.fornecedor_id and i.empresa_id=s.empresa_id and i.ativo);
end $$;
create function public.parceiro_manutencao_retornar(p_token text,p_item uuid,p_quantidade int,p_motivo text default null) returns void
language plpgsql security definer set search_path=public as $$
declare s app_sessoes:=parceiro_portal_permitir_(p_token,'estoque'); r record; saldo int:=p_quantidade; q int;
begin
  perform parceiro_estoque(p_token,p_item,'volta',p_quantidade,p_motivo,s.nome);
  for r in select * from parceiro_portal_registros where fornecedor_id=s.fornecedor_id and item_id=p_item and tipo='manutencao' and situacao<>'concluida' order by criado_em,id for update loop
    q:=least(saldo,(r.dados->>'quantidade')::int-coalesce((r.dados->>'retornada')::int,0));
    if q>0 then
      update parceiro_portal_registros set dados=dados||jsonb_build_object('retornada',coalesce((dados->>'retornada')::int,0)+q),
        situacao=case when coalesce((dados->>'retornada')::int,0)+q>=(dados->>'quantidade')::int then 'concluida' else situacao end,
        respondido_por=s.nome,respondido_em=now() where id=r.id;
      saldo:=saldo-q;
    end if;
    exit when saldo<=0;
  end loop;
end $$;

-- Solicitações e conferências têm autoria e ficam visíveis para ambos os lados.
create or replace function public.sublocacao_conflitos_(p_empresa uuid,p_fornecedor uuid)
returns table(pedido_id uuid,item_id uuid,precisa integer,disponivel integer)
language sql stable security definer set search_path=public as $$
  with res as (
    select l.pedido_id,l.item_id,l.quantidade,coalesce(p.data_entrega,p.data_evento) ini,
      coalesce(p.data_coleta,p.data_evento_fim,p.data_evento,p.data_entrega) fim
    from parceiro_linhas_pedidos(p_empresa,p_fornecedor) l join separacoes_pedidos p on p.id=l.pedido_id
    where p.empresa_id=p_empresa and p.status_comercial in ('pre_reserva','aprovado','enviado','finalizado')
      and coalesce(p.data_coleta,p.data_evento_fim,p.data_evento,p.data_entrega)>=current_date),
  blocks as (select item_id,(dados->>'inicio')::date ini,(dados->>'fim')::date fim,(dados->>'quantidade')::int quantidade
    from parceiro_portal_registros where fornecedor_id=p_fornecedor and empresa_id=p_empresa and tipo='bloqueio' and situacao='ativo')
  select a.pedido_id,a.item_id,peak.q::int,greatest(i.quantidade-i.qtd_manutencao,0)::int
    from res a join terceirizacao_itens i on i.id=a.item_id cross join lateral (
      select max(coalesce((select sum(b.quantidade) from res b where b.item_id=a.item_id and dia between b.ini and b.fim),0)
        +coalesce((select sum(b.quantidade) from blocks b where b.item_id=a.item_id and dia between b.ini and b.fim),0)) q
      from (select a.ini dia union select b.ini from res b where b.item_id=a.item_id and b.ini between a.ini and a.fim
        union select b.ini from blocks b where b.item_id=a.item_id and b.ini between a.ini and a.fim) datas) peak
    where peak.q>greatest(i.quantidade-i.qtd_manutencao,0);
$$;

create function public.parceiro_portal_registrar(p_token text,p_tipo text,p_dados jsonb) returns uuid
language plpgsql security definer set search_path=public as $$
#variable_conflict use_column
declare s app_sessoes; v uuid; r parceiro_reservas; item uuid:=nullif(p_dados->>'item_id','')::uuid;
  reserva uuid:=nullif(p_dados->>'reserva_id','')::uuid; titulo uuid:=nullif(p_dados->>'titulo_id','')::uuid;
  pai uuid:=nullif(p_dados->>'parent_id','')::uuid; q int; ini date; fim date; dados jsonb; a jsonb; linhas jsonb; total numeric;
begin
  if p_tipo not in ('bloqueio','retirada','devolucao','ocorrencia','mensagem','substituicao','catalogo','manutencao','fechamento','divergencia','visto','encerrar') then raise exception 'Ação inválida.'; end if;
  s:=parceiro_portal_permitir_(p_token,case when p_tipo in ('fechamento','divergencia') then 'financeiro' when p_tipo in ('catalogo','bloqueio','manutencao','encerrar') then 'estoque' when p_tipo in ('mensagem','visto') then 'mensagem' else 'operacao' end);
  perform pg_advisory_xact_lock(hashtextextended(s.fornecedor_id::text,17));
  if item is not null and not exists(select 1 from terceirizacao_itens where id=item and fornecedor_id=s.fornecedor_id and empresa_id=s.empresa_id) then raise exception 'Item inválido.'; end if;
  if reserva is not null then
    select * into r from parceiro_reservas where id=reserva and fornecedor_id=s.fornecedor_id for update;
    if r.id is null then raise exception 'Reserva inválida.'; end if; item:=r.item_id;
  end if;
  if titulo is not null and not exists(select 1 from fin_pagar where id=titulo and fornecedor_id=s.fornecedor_id and empresa_id=s.empresa_id and status<>'cancelado') then raise exception 'Lançamento inválido.'; end if;
  if pai is not null and not exists(select 1 from parceiro_portal_registros where id=pai and fornecedor_id=s.fornecedor_id) then raise exception 'Registro inválido.'; end if;
  if jsonb_typeof(p_dados) is distinct from 'object' or length(p_dados::text)>50000 then raise exception 'Registro inválido.'; end if;
  if jsonb_typeof(coalesce(p_dados->'fotos','[]')) is distinct from 'array' or jsonb_array_length(coalesce(p_dados->'fotos','[]'))>8 then raise exception 'Envie até 8 fotos.'; end if;
  if length(coalesce(p_dados->>'descricao',''))>2000 then raise exception 'Texto muito longo.'; end if;
  if exists(select 1 from jsonb_array_elements_text(coalesce(p_dados->'fotos','[]')) x where x not like s.empresa_id||'/'||(select parceiro_chave from fornecedores where id=s.fornecedor_id)||'/%') then raise exception 'Arquivo inválido.'; end if;
  dados:=jsonb_build_object('descricao',left(btrim(p_dados->>'descricao'),2000),'fotos',coalesce(p_dados->'fotos','[]'));
  if pai is not null and exists(select 1 from parceiro_portal_registros where id=pai and (tipo in ('fechamento','divergencia','comprovante') or dados->>'financeiro'='true')) then
    perform parceiro_portal_permitir_(p_token,'financeiro');
    dados:=dados||jsonb_build_object('financeiro',true);
  end if;
  if p_tipo='visto' then
    update parceiro_portal_registros set situacao='vista',respondido_em=now(),respondido_por=s.nome where id=pai and fornecedor_id=s.fornecedor_id and tipo in ('alteracao','cancelamento'); return pai;
  elsif p_tipo='encerrar' then
    update parceiro_portal_registros set situacao='encerrado',respondido_em=now(),respondido_por=s.nome where id=pai and fornecedor_id=s.fornecedor_id and tipo='bloqueio' and situacao='ativo';
    if not found then raise exception 'Bloqueio não encontrado.'; end if; return pai;
  elsif p_tipo='bloqueio' then
    q:=(p_dados->>'quantidade')::int; ini:=(p_dados->>'inicio')::date; fim:=(p_dados->>'fim')::date;
    if item is null or q is null or q<=0 or ini is null or fim is null or fim<ini or fim-ini>366 then raise exception 'Revise o item, quantidade e período.'; end if;
    select x into a from jsonb_array_elements(parceiro_disponibilidade(p_token,ini,fim)) x where x->>'id'=item::text;
    if q>coalesce((a->>'livre')::int,0) then raise exception 'Só há % disponíveis no período.',coalesce(a->>'livre','0'); end if;
    dados:=dados||jsonb_build_object('quantidade',q,'inicio',ini,'fim',fim);
  elsif p_tipo in ('retirada','devolucao') then
    q:=(p_dados->>'quantidade')::int;
    if reserva is null or r.cancelada or q is null or q<=0 then raise exception 'Informe reserva ativa e quantidade.'; end if;
    if p_tipo='retirada' then
      select coalesce(sum((dados->>'quantidade')::int),0) into total from parceiro_portal_registros where reserva_id=reserva and tipo='retirada' and lado='parceiro' and situacao<>'recusada';
      if q+total>coalesce(r.quantidade_confirmada,0) then raise exception 'A retirada ultrapassa a quantidade confirmada.'; end if;
    else
      select coalesce(sum(case when tipo='retirada' then (dados->>'quantidade')::int else -(dados->>'quantidade')::int end),0) into total from parceiro_portal_registros where reserva_id=reserva and tipo in ('retirada','devolucao') and lado='parceiro' and situacao<>'recusada';
      if q>total then raise exception 'A devolução ultrapassa o saldo retirado (%).',total; end if;
    end if;
    dados:=dados||jsonb_build_object('quantidade',q,'referencia',r.referencia);
  elsif p_tipo='substituicao' then
    item:=nullif(p_dados->>'substituto_id','')::uuid;
    if reserva is null or item is null or not exists(select 1 from terceirizacao_itens where id=item and fornecedor_id=s.fornecedor_id and ativo) then raise exception 'Escolha a reserva e uma peça sua.'; end if;
    if coalesce((p_dados->>'quantidade')::int,0)<=0 or coalesce((p_dados->>'valor')::numeric,-1)<0 then raise exception 'Revise quantidade e valor.'; end if;
    dados:=dados||jsonb_build_object('quantidade',(p_dados->>'quantidade')::int,'valor',(p_dados->>'valor')::numeric,'referencia',r.referencia);
  elsif p_tipo='manutencao' then
    if item is null or nullif(p_dados->>'previsao','') is null or (p_dados->>'previsao')::date<current_date then raise exception 'Revise o item e previsão de retorno.'; end if;
    perform parceiro_estoque(p_token,item,'manutencao',(p_dados->>'quantidade')::int,p_dados->>'descricao',s.nome);
    dados:=dados||jsonb_build_object('quantidade',(p_dados->>'quantidade')::int,'previsao',(p_dados->>'previsao')::date);
  elsif p_tipo='catalogo' then
    if length(btrim(coalesce(p_dados->>'nome','')))<2 then raise exception 'Informe o nome.'; end if;
    if coalesce(nullif(p_dados->>'valor','')::numeric,0)<0 or p_dados->>'valor' in ('NaN','Infinity','-Infinity') then raise exception 'Valor inválido.'; end if;
    if exists(select 1 from unnest(array['largura','altura','profundidade']) k where nullif(p_dados->>k,'')::numeric<0 or p_dados->>k in ('NaN','Infinity','-Infinity')) then raise exception 'Medidas inválidas.'; end if;
      dados:=dados||jsonb_build_object('nome',p_dados->>'nome','valor',nullif(p_dados->>'valor','')::numeric,
      'largura',nullif(p_dados->>'largura','')::numeric,'altura',nullif(p_dados->>'altura','')::numeric,'profundidade',nullif(p_dados->>'profundidade','')::numeric);
  elsif p_tipo='fechamento' then
    ini:=(p_dados->>'inicio')::date; fim:=(p_dados->>'fim')::date;
    if ini is null or fim is null or fim<ini or fim-ini>366 then raise exception 'Período inválido.'; end if;
    if exists(select 1 from parceiro_portal_registros where fornecedor_id=s.fornecedor_id and tipo='fechamento' and situacao not in ('recusada','cancelada') and (dados->>'inicio')::date<=fim and (dados->>'fim')::date>=ini) then raise exception 'Já existe uma solicitação para este período.'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('titulo_id',g.id,'valor',g.valor,'itens',g.itens_fechamento)),'[]'),coalesce(sum(g.valor),0) into linhas,total
      from (select (x->>'id')::uuid id,(x->>'valor')::numeric valor,x->'itens_fechamento' itens_fechamento from jsonb_array_elements(parceiro_painel_base_v3(p_token)->'pagamentos') x
        join fin_pagar fp on fp.id=(x->>'id')::uuid where fp.aguardando_fechamento and fp.competencia between ini and fim and fp.status<>'cancelado') g;
    if total<=0 then raise exception 'Nenhum valor aguardando fechamento neste período.'; end if;
    dados:=dados||jsonb_build_object('inicio',ini,'fim',fim,'total',total,'linhas',linhas);
    if nullif(p_dados->>'arquivo_path','') is not null then
      if p_dados->>'arquivo_path' not like s.empresa_id||'/'||(select parceiro_chave from fornecedores where id=s.fornecedor_id)||'/%' then raise exception 'Documento inválido.'; end if;
      dados:=dados||jsonb_build_object('arquivo_path',p_dados->>'arquivo_path','arquivo_nome',p_dados->>'arquivo_nome');
    end if;
  elsif p_tipo in ('ocorrencia','mensagem','divergencia') then
    if length(btrim(coalesce(p_dados->>'descricao','')))<3 then raise exception 'Descreva o registro.'; end if;
    if p_tipo='divergencia' and titulo is null and pai is null then raise exception 'Escolha o fechamento ou lançamento.'; end if;
    if p_tipo='ocorrencia' then
      if p_dados->>'categoria' not in ('falta','troca','atraso','avaria') then raise exception 'Escolha o tipo de ocorrência.'; end if;
      dados:=dados||jsonb_build_object('categoria',p_dados->>'categoria','quantidade',nullif(p_dados->>'quantidade','')::int);
    end if;
  end if;
  insert into parceiro_portal_registros(empresa_id,fornecedor_id,tipo,reserva_id,item_id,titulo_id,parent_id,dados,autor,situacao)
    values(s.empresa_id,s.fornecedor_id,p_tipo,reserva,item,titulo,pai,dados,s.nome,case when p_tipo='bloqueio' then 'ativo' else 'enviada' end) returning id into v;
  return v;
end $$;

-- A equipe acompanha as solicitações dentro de Sublocações.
create function public.sublocacao_portal_listar(p_empresa uuid,p_fornecedor uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
begin
  if eh_membro_empresa(p_empresa) is not true or (operacao_pode(p_empresa,'comercial.pedidos.visualizar') or fin_pode(p_empresa,'financeiro.contas_pagar.visualizar')) is not true then raise exception 'Sem permissão.'; end if;
  return jsonb_build_object('pode_comercial',operacao_pode(p_empresa,'comercial.pedidos.editar'),'pode_financeiro',fin_pode(p_empresa,'financeiro.contas_pagar.editar'),
    'registros',(select coalesce(jsonb_agg(to_jsonb(r) order by r.criado_em desc),'[]') from parceiro_portal_registros r where r.empresa_id=p_empresa and r.fornecedor_id=p_fornecedor),
    'reservas',(select coalesce(jsonb_agg(to_jsonb(r)),'[]') from parceiro_reservas r where r.empresa_id=p_empresa and r.fornecedor_id=p_fornecedor),
    'itens',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'nome',coalesce(nullif(nome_fornecedor,''),produto))),'[]') from terceirizacao_itens where empresa_id=p_empresa and fornecedor_id=p_fornecedor),
    'chave',(select parceiro_chave from fornecedores where id=p_fornecedor and empresa_id=p_empresa),
    'pagamentos',case when fin_pode(p_empresa,'financeiro.contas_pagar.editar') then (select coalesce(jsonb_agg(jsonb_build_object('id',id,'valor',valor,'competencia',competencia)),'[]') from fin_pagar where empresa_id=p_empresa and fornecedor_id=p_fornecedor and status<>'cancelado') else '[]'::jsonb end);
end $$;
create function public.sublocacao_portal_comprovante(p_empresa uuid,p_fornecedor uuid,p_titulo uuid,p_path text,p_nome text) returns void
language plpgsql security definer set search_path=public as $$
declare chave uuid; nome text:=coalesce(auth.jwt()->>'email','Equipe');
begin
  if fin_pode(p_empresa,'financeiro.contas_pagar.editar') is not true then raise exception 'Sem permissão.'; end if;
  select parceiro_chave into chave from fornecedores where id=p_fornecedor and empresa_id=p_empresa;
  if chave is null or p_path is null or p_path not like p_empresa||'/'||chave||'/%'
    or not exists(select 1 from fin_pagar where id=p_titulo and empresa_id=p_empresa and fornecedor_id=p_fornecedor and status<>'cancelado') then raise exception 'Documento ou pagamento inválido.'; end if;
  insert into parceiro_portal_registros(empresa_id,fornecedor_id,tipo,titulo_id,dados,autor,lado,situacao)
    values(p_empresa,p_fornecedor,'comprovante',p_titulo,jsonb_build_object('arquivo_path',p_path,'arquivo_nome',p_nome),nome,'equipe','disponivel');
end $$;
create function public.sublocacao_reserva_prazo(p_empresa uuid,p_reserva uuid,p_prazo timestamptz) returns void
language plpgsql security definer set search_path=public as $$
begin
  if eh_membro_empresa(p_empresa) is not true or operacao_pode(p_empresa,'comercial.pedidos.editar') is not true then raise exception 'Sem permissão.'; end if;
  if p_prazo is null or p_prazo<now() then raise exception 'Informe um prazo futuro.'; end if;
  update parceiro_reservas set prazo_confirmacao=p_prazo where id=p_reserva and empresa_id=p_empresa and not cancelada;
  if not found then raise exception 'Reserva não encontrada.'; end if;
end $$;
create function public.parceiro_pagamento_detalhe(p_token text,p_titulo uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare s app_sessoes:=parceiro_portal_permitir_(p_token,'financeiro');
begin
  if not exists(select 1 from fin_pagar where id=p_titulo and empresa_id=s.empresa_id and fornecedor_id=s.fornecedor_id) then raise exception 'Pagamento não encontrado.'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('data',data,'valor',valor,'forma',forma) order by data desc),'[]') from fin_baixas where pagar_id=p_titulo and empresa_id=s.empresa_id and estornado_em is null);
end $$;

-- As telas internas também reconhecem confirmação parcial e não contam reservas canceladas.
do $$ declare n text; d text; begin
  foreach n in array array['sublocacao_central','sublocacao_respostas_pedido','sublocacao_pendencias'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=n;
    if d is null then continue; end if;
    d:=replace(d,'''situacao'', r.situacao, ''motivo''','''situacao'', r.situacao, ''quantidade_confirmada'', r.quantidade_confirmada, ''prazo_confirmacao'', r.prazo_confirmacao, ''motivo''');
    d:=replace(d,'r.situacao = ''recusado''','r.situacao in (''recusado'',''parcial'') and not r.cancelada');
    d:=replace(d,'r.situacao = ''aguardando''','r.situacao = ''aguardando'' and not r.cancelada');
    if n='sublocacao_pendencias' then d:=replace(d,'''cobrancas'',','''operacao'', (select count(*) from parceiro_portal_registros where fornecedor_id=f.id and lado=''parceiro'' and situacao=''enviada'' and tipo in (''mensagem'',''fechamento'',''divergencia'',''ocorrencia'',''substituicao'',''catalogo'',''retirada'',''devolucao'')), ''cobrancas'','); end if;
    execute d;
  end loop;
end $$;
create function public.sublocacao_portal_decidir(p_empresa uuid,p_id uuid,p_acao text,p_resposta text default null,p_quantidade int default null,p_foto jsonb default '{}') returns void
language plpgsql security definer set search_path=public as $$
declare r parceiro_portal_registros; nome text:=coalesce(nullif(auth.jwt()->'user_metadata'->>'nome',''),auth.jwt()->>'email','Equipe'); v uuid; l jsonb;
begin
  select * into r from parceiro_portal_registros where id=p_id and empresa_id=p_empresa for update;
  if r.id is null or eh_membro_empresa(p_empresa) is not true then raise exception 'Registro não encontrado.'; end if;
  if (r.tipo in ('fechamento','divergencia') and fin_pode(p_empresa,'financeiro.contas_pagar.editar') is not true) or
     (r.tipo not in ('fechamento','divergencia') and operacao_pode(p_empresa,'comercial.pedidos.editar') is not true) then raise exception 'Sem permissão para esta ação.'; end if;
  if p_acao not in ('aprovada','recusada','respondida','conferida') then raise exception 'Ação inválida.'; end if;
  if length(btrim(coalesce(p_resposta,'')))<3 then raise exception 'Registre uma resposta ao parceiro.'; end if;
  if p_acao='conferida' then
    if r.tipo not in ('retirada','devolucao') or p_quantidade is null or p_quantidade<0 then raise exception 'Informe a quantidade conferida.'; end if;
    insert into parceiro_portal_registros(empresa_id,fornecedor_id,tipo,reserva_id,item_id,parent_id,dados,autor,lado,situacao)
      values(r.empresa_id,r.fornecedor_id,r.tipo,r.reserva_id,r.item_id,r.id,jsonb_build_object('quantidade',p_quantidade,'descricao',p_resposta),nome,'equipe',case when p_quantidade=(r.dados->>'quantidade')::int then 'conferida' else 'divergente' end);
  elsif p_acao='aprovada' and r.tipo='fechamento' then
    if r.situacao not in ('enviada','respondida') then raise exception 'Solicitação já analisada.'; end if;
    -- Cria conferência financeira; somente o fluxo existente pode unificar e liberar para pagar.
    v:=fin_fechamento_criar(p_empresa,r.fornecedor_id,'Central · '||(r.dados->>'inicio')||' a '||(r.dados->>'fim'),(r.dados->>'inicio')::date,(r.dados->>'fim')::date);
    update fin_fechamentos set valor_cobrado=(r.dados->>'total')::numeric where id=v;
    for l in select x from jsonb_array_elements(r.dados->'linhas') x loop
      if not exists(select 1 from fin_pagar where id=(l->>'titulo_id')::uuid and fornecedor_id=r.fornecedor_id and aguardando_fechamento and status<>'cancelado' and valor=(l->>'valor')::numeric) then raise exception 'Os valores mudaram. Solicite nova conferência ao parceiro.'; end if;
      if not exists(select 1 from fin_fechamento_linhas where fechamento_id=v and titulo_id=(l->>'titulo_id')::uuid) then
        insert into fin_fechamento_linhas(empresa_id,fechamento_id,data,descricao,valor,titulo_id,situacao)
          values(p_empresa,v,(r.dados->>'fim')::date,'Itens conferidos na central do parceiro',(l->>'valor')::numeric,(l->>'titulo_id')::uuid,'pendente');
      end if;
    end loop;
    update parceiro_portal_registros set dados=dados||jsonb_build_object('fechamento_id',v) where id=r.id;
  elsif p_acao='aprovada' and r.tipo='catalogo' then
    if r.situacao not in ('enviada','respondida') then raise exception 'Solicitação já analisada.'; end if;
    if nullif(p_foto->>'path','') is not null then
      if p_foto->>'path' not like p_empresa||'/%' or p_foto->>'url' not like 'https://%/storage/v1/object/public/itens/'||(p_foto->>'path')
        or not exists(select 1 from storage.objects where bucket_id='itens' and name=p_foto->>'path') then raise exception 'Foto aprovada inválida.'; end if;
    end if;
    if r.item_id is null then
      insert into terceirizacao_itens(empresa_id,fornecedor_id,produto,nome_fornecedor,custo,largura,altura,profundidade,foto_url,foto_path,quantidade)
        values(r.empresa_id,r.fornecedor_id,r.dados->>'nome',r.dados->>'nome',coalesce((r.dados->>'valor')::numeric,0),
          (r.dados->>'largura')::numeric,(r.dados->>'altura')::numeric,(r.dados->>'profundidade')::numeric,p_foto->>'url',p_foto->>'path',0)
        returning id into v;
      update parceiro_portal_registros set item_id=v where id=r.id;
    else
      update terceirizacao_itens set nome_fornecedor=r.dados->>'nome', custo=coalesce((r.dados->>'valor')::numeric,custo),
        largura=coalesce((r.dados->>'largura')::numeric,largura),altura=coalesce((r.dados->>'altura')::numeric,altura),
        profundidade=coalesce((r.dados->>'profundidade')::numeric,profundidade),foto_url=coalesce(p_foto->>'url',foto_url),
        foto_path=coalesce(p_foto->>'path',foto_path),atualizado_em=now() where id=r.item_id;
    end if;
  end if;
  update parceiro_portal_registros set situacao=case when p_acao='respondida' and situacao in ('aprovada','recusada','conferida') then situacao else p_acao end,
    resposta=p_resposta,respondido_por=nome,respondido_em=now() where id=r.id;
  insert into parceiro_portal_registros(empresa_id,fornecedor_id,tipo,reserva_id,item_id,parent_id,dados,autor,lado,situacao)
    values(r.empresa_id,r.fornecedor_id,'mensagem',r.reserva_id,r.item_id,r.id,jsonb_build_object('descricao',p_resposta,'decisao',p_acao,'financeiro',r.tipo in ('fechamento','divergencia','comprovante') or r.dados->>'financeiro'='true'),nome,'equipe','respondida');
end $$;

-- Guarda de escrita para funções já usadas pela central.
do $$ declare n text; d text; begin
  foreach n in array array['parceiro_estoque','parceiro_avaria','parceiro_cobranca'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=n;
    d:=replace(d,'s app_sessoes := parceiro_sessao_(p_token)',format('s app_sessoes := parceiro_portal_permitir_(p_token, %L)',case when n='parceiro_estoque' then 'estoque' when n='parceiro_cobranca' then 'financeiro' else 'operacao' end));
    if n='parceiro_estoque' then d:=replace(d,'coalesce(nullif(btrim(coalesce(p_por,'''')),''''), s.nome)','s.nome'); end if;
    execute d;
  end loop;
end $$;

alter function public.parceiro_painel(text) rename to parceiro_painel_base_v3;
create function public.parceiro_painel(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare s app_sessoes:=parceiro_sessao_(p_token); d jsonb; perfil text; r jsonb;
begin
  d:=parceiro_painel_base_v3(p_token);
  perfil:=case when s.parceiro_usuario_id is null then 'administrador' else s.perfil end;
  -- Retira referências internas das telas do parceiro.
  d:=jsonb_set(d,'{pedidos}',(select coalesce(jsonb_agg(x-'numero'),'[]') from jsonb_array_elements(d->'pedidos') x));
  d:=jsonb_set(d,'{avarias}',(select coalesce(jsonb_agg((x-'pedido')||jsonb_build_object('referencia',(select r.referencia from parceiro_avarias a join parceiro_reservas r on r.pedido_id=a.pedido_id and r.item_id=a.item_id where a.id=(x->>'id')::uuid limit 1))),'[]') from jsonb_array_elements(d->'avarias') x));
  d:=jsonb_set(d,'{pagamentos}',(select coalesce(jsonb_agg((x-'documento'-'descricao')||jsonb_build_object('competencia',(select competencia from fin_pagar where id=(x->>'id')::uuid),'descricao',case when x->>'origem'='sublocacao' then 'Locação de itens' when x->>'origem'='avaria_parceiro' then 'Avaria' else 'Pagamento' end)),'[]') from jsonb_array_elements(d->'pagamentos') x));
  if perfil not in ('administrador','financeiro') then d:=d-'pagamentos'-'cobrancas'; end if;
  if perfil not in ('administrador','financeiro','estoque') then
    d:=jsonb_set(d,'{itens}',(select coalesce(jsonb_agg(x-'custo'),'[]') from jsonb_array_elements(d->'itens') x));
  end if;
  return d||jsonb_build_object('perfil',perfil,'autor',s.nome,
    'reservas_portal',(select coalesce(jsonb_agg(to_jsonb(a)-'pedido_id' order by a.atualizado_em desc),'[]') from parceiro_reservas a where a.fornecedor_id=s.fornecedor_id and a.empresa_id=s.empresa_id),
    'registros_portal',(select coalesce(jsonb_agg(to_jsonb(a) order by a.criado_em desc),'[]') from parceiro_portal_registros a where a.fornecedor_id=s.fornecedor_id and a.empresa_id=s.empresa_id
      and (perfil in ('administrador','financeiro') or (a.tipo not in ('fechamento','divergencia','comprovante') and coalesce(a.dados->>'financeiro','false')<>'true'))),
    'usuarios_portal',case when perfil='administrador' then (select coalesce(jsonb_agg(jsonb_build_object('id',id,'nome',nome,'login',login,'perfil',u.perfil,'ativo',ativo)),'[]') from parceiro_portal_usuarios u where u.fornecedor_id=s.fornecedor_id) else '[]'::jsonb end,
    'fechamentos_portal',case when perfil in ('administrador','financeiro') then (select coalesce(jsonb_agg(jsonb_build_object('id',ff.id,'referencia',ff.referencia,'status',ff.status,'inicio',ff.periodo_ini,'fim',ff.periodo_fim,
      'nf_numero',ff.nf_numero,'nf_nome',ff.nf_arquivo_nome,'nf_url',ff.nf_arquivo_url,
      'total',(select coalesce(sum(g.valor),0) from fin_pagar g where g.fechamento_id=ff.id and g.status<>'cancelado'),
      'aberto',(select coalesce(sum(g.aberto),0) from fin_pagar g where g.fechamento_id=ff.id and g.status<>'cancelado'),
      'parcelas',(select coalesce(jsonb_agg(jsonb_build_object('numero',p.numero,'vencimento',p.vencimento,'valor',p.valor) order by p.numero),'[]') from fin_fechamento_parcelas p where p.fechamento_id=ff.id)) order by ff.created_at desc),'[]') from fin_fechamentos ff where ff.fornecedor_id=s.fornecedor_id and ff.empresa_id=s.empresa_id and ff.status<>'cancelado') else '[]'::jsonb end);
end $$;

-- Não deixa disponíveis as versões internas nem auxiliares para chamadas diretas.
revoke all on function public.parceiro_login_base_v3(text,text), public.parceiro_painel_base_v3(text), public.parceiro_portal_permitir_(text,text) from public,anon,authenticated;
do $$ declare f record; begin
  for f in select p.oid::regprocedure assinatura from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in
    ('parceiro_portal_usuario','parceiro_reserva_quantidade','parceiro_historico_item','parceiro_disponibilidade','parceiro_portal_registrar','parceiro_painel','parceiro_login','parceiro_pagamento_detalhe','parceiro_manutencao_retornar') loop
    execute format('revoke all on function %s from public',f.assinatura);
    execute format('grant execute on function %s to anon,authenticated',f.assinatura);
  end loop;
  for f in select p.oid::regprocedure assinatura from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('sublocacao_portal_listar','sublocacao_portal_decidir','sublocacao_portal_comprovante','sublocacao_reserva_prazo') loop
    execute format('revoke all on function %s from public,anon',f.assinatura);
    execute format('grant execute on function %s to authenticated',f.assinatura);
  end loop;
end $$;
commit;
