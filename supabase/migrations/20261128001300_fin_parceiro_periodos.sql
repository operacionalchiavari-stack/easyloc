-- (2026-11-28) Período de fechamento do parceiro, como o ciclo do cartão de crédito.
-- * O cadastro do fornecedor diz o período (semanal, quinzenal ou mensal) e o dia em que ele TERMINA. Ex.: semanal terminando
--   na segunda = de terça a segunda; um frete feito na terça já cai no período seguinte.
-- * O que é cobrado pelo parceiro (fretes conferidos, corridas de Uber conferidas, compras, sublocações) entra no período da data
--   do serviço (competência). As contas de frete e Uber vencem no último dia do período (é assim que aparecem no fluxo de caixa)
--   até o Financeiro programar o pagamento no fechamento daquele período.
-- * Um fechamento por parceiro E por período (fin_fechamentos.periodo_ini/periodo_fim).
-- * O freteiro segue o período do cadastro dele (o parâmetro geral "Período do relatório de fretes" vira só o padrão).
-- * Uber: um período para todos os motoristas (empresa_logistica_regras.uber.periodo). Cada motorista vira um parceiro
--   (fornecedor criado sozinho) e cada corrida conferida vira conta do período, sem o "Fechar e enviar" manual.

-- ------------------------------------------------------------------ cadastro
alter table public.fornecedores drop constraint if exists fornecedores_fechamento_periodo_check;
alter table public.fornecedores add constraint fornecedores_fechamento_periodo_check check (fechamento_periodo in ('mensal','quinzenal','semanal'));

alter table public.fin_fechamentos
  add column if not exists periodo_ini date,
  add column if not exists periodo_fim date;
create index if not exists fin_fechamentos_periodo_idx on public.fin_fechamentos(fornecedor_id, periodo_ini);

alter table public.uber_motoristas add column if not exists fornecedor_id uuid references public.fornecedores(id) on delete set null;
alter table public.uber_corridas add column if not exists pagar_id uuid references public.fin_pagar(id) on delete set null;

-- ------------------------------------------------------------------ cálculo do período (dia = dia em que o período termina)
create or replace function public.fin_periodo_calc(p_tipo text, p_dia int, p_data date)
 returns table(ini date, fim date) language plpgsql immutable set search_path to 'public'
as $function$
declare dia int; ultimo int; f date;
begin
  if p_data is null then return; end if;
  if p_tipo = 'quinzenal' then
    if extract(day from p_data) <= 15 then ini := date_trunc('month', p_data)::date; fim := ini + 14;
    else ini := date_trunc('month', p_data)::date + 15; fim := (date_trunc('month', p_data) + interval '1 month - 1 day')::date; end if;
  elsif p_tipo = 'semanal' then
    dia := least(greatest(coalesce(p_dia, 7), 1), 7);
    fim := p_data + ((dia - extract(isodow from p_data)::int + 7) % 7);
    ini := fim - 6;
  else
    dia := least(greatest(coalesce(p_dia, 31), 1), 31);
    ultimo := extract(day from (date_trunc('month', p_data) + interval '1 month - 1 day'))::int;
    f := date_trunc('month', p_data)::date + (least(dia, ultimo) - 1);
    if p_data > f then
      ultimo := extract(day from (date_trunc('month', p_data) + interval '2 month - 1 day'))::int;
      f := (date_trunc('month', p_data) + interval '1 month')::date + (least(dia, ultimo) - 1);
    end if;
    fim := f;
    ultimo := extract(day from (date_trunc('month', f) - interval '1 day'))::int;
    ini := ((date_trunc('month', f) - interval '1 month')::date + (least(dia, ultimo) - 1)) + 1;
  end if;
  return next;
end $function$;

-- o período geral de fretes passa a usar o mesmo cálculo
create or replace function public.frete_periodo(p_empresa uuid, p_data date)
 returns table(ini date, fim date) language plpgsql stable security definer set search_path to 'public'
as $function$
declare cfg jsonb;
begin
  select frete_periodo into cfg from empresa_logistica_regras where empresa_id = p_empresa;
  return query select * from fin_periodo_calc(coalesce(cfg->>'tipo', 'semanal'), coalesce(nullif(cfg->>'dia', '')::int, 5), p_data);
end $function$;

-- período do parceiro (sem fechamento no cadastro: o mês da data)
create or replace function public.fin_parceiro_periodo(p_fornecedor uuid, p_data date)
 returns table(ini date, fim date) language plpgsql stable security definer set search_path to 'public'
as $function$
declare s fornecedores;
begin
  select * into s from fornecedores where id = p_fornecedor;
  if s.id is null or not coalesce(s.fechamento_mensal, false) then
    return query select * from fin_periodo_calc('mensal', 31, p_data);
  elsif s.fechamento_periodo = 'semanal' then
    return query select * from fin_periodo_calc('semanal', s.fechamento_dia_semana, p_data);
  elsif s.fechamento_periodo = 'quinzenal' then
    return query select * from fin_periodo_calc('quinzenal', null, p_data);
  else
    return query select * from fin_periodo_calc('mensal', s.fechamento_dia, p_data);
  end if;
end $function$;
revoke all on function public.fin_parceiro_periodo(uuid, date) from public, anon;
grant execute on function public.fin_parceiro_periodo(uuid, date) to authenticated;

-- ------------------------------------------------------------------ freteiro segue o período do cadastro dele
create or replace function public.frete_periodo_de(f frete_freteiros, p_data date)
 returns table(ini date, fim date) language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if f.fornecedor_id is not null and exists (select 1 from fornecedores s where s.id = f.fornecedor_id and s.fechamento_mensal) then
    return query select * from fin_parceiro_periodo(f.fornecedor_id, p_data);
  else
    return query select * from frete_periodo(f.empresa_id, p_data);
  end if;
end $function$;
revoke all on function public.frete_periodo_de(frete_freteiros, date) from public, anon, authenticated;

create or replace function public.frete_periodo_aberto(f frete_freteiros)
 returns table(ini date, fim date) language plpgsql stable security definer set search_path to 'public'
as $function$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date; a date; b date; pa date; pb date;
begin
  select p.ini, p.fim into a, b from frete_periodo_de(f, hoje) p;
  select p.ini, p.fim into pa, pb from frete_periodo_de(f, a - 1) p;
  if not exists (select 1 from frete_relatorios r where r.freteiro_id = f.id and r.periodo_ini = pa)
     and (exists (select 1 from frete_lancamentos l where l.freteiro_id = f.id and l.situacao = 'rascunho' and l.data between pa and pb)
          or exists (select 1 from frete_anuncios x where x.freteiro_id = f.id and x.status = 'aceito' and x.data between pa and pb)) then
    ini := pa; fim := pb;
  elsif exists (select 1 from frete_relatorios r where r.freteiro_id = f.id and r.periodo_ini = a) then
    select p.ini, p.fim into ini, fim from frete_periodo_de(f, b + 1) p;
  else
    ini := a; fim := b;
  end if;
  return next;
end $function$;

-- o "tipo" que o app mostra também vem do cadastro
do $$ declare d text; begin
  d := pg_get_functiondef('public.frete_lanc_app(text)'::regprocedure);
  if position('fechamento_periodo' in d) = 0 then
    d := replace(d, 'select frete_periodo into cfg from empresa_logistica_regras where empresa_id = f.empresa_id;',
      'select coalesce((select jsonb_build_object(''tipo'', s.fechamento_periodo) from fornecedores s where s.id = f.fornecedor_id and s.fechamento_mensal), frete_periodo) into cfg from empresa_logistica_regras where empresa_id = f.empresa_id;');
    if position('fechamento_periodo' in d) = 0 then raise exception 'frete_lanc_app: trecho não encontrado'; end if;
    execute d;
  end if;
end $$;

-- o parâmetro geral só vale para quem ainda não tem período no cadastro
create or replace function public.frete_fornecedor_fechamento(p_empresa uuid, p_fornecedor uuid)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare cfg jsonb; v_tipo text; v_dia int;
begin
  if p_fornecedor is null then return; end if;
  if exists (select 1 from fornecedores where id = p_fornecedor and empresa_id = p_empresa and fechamento_mensal and fechamento_periodo is not null) then return; end if;
  select frete_periodo into cfg from empresa_logistica_regras where empresa_id = p_empresa;
  v_tipo := coalesce(cfg->>'tipo', 'semanal'); v_dia := coalesce(nullif(cfg->>'dia', '')::int, 5);
  update fornecedores set fechamento_mensal = true, fechamento_periodo = v_tipo,
         fechamento_dia_semana = case when v_tipo = 'semanal' then least(greatest(v_dia,1),7) end,
         fechamento_dia = case when v_tipo = 'mensal' then least(greatest(v_dia,1),31) when v_tipo = 'quinzenal' then 15 end
   where id = p_fornecedor and empresa_id = p_empresa;
end $function$;

-- ------------------------------------------------------------------ contas do parceiro: entram no período e vencem no fim dele
create or replace function public.fin_pagar_fechamento_trg()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if new.fechamento_id is null and new.cartao_id is null and new.fornecedor_id is not null and new.origem in ('compra','frete','sublocacao','uber')
     and exists (select 1 from public.fornecedores s where s.id = new.fornecedor_id and s.fechamento_mensal) then
    new.aguardando_fechamento := true;
  end if;
  -- frete e Uber: vence no último dia do período (até o Financeiro programar o pagamento no fechamento)
  if new.aguardando_fechamento and new.fechamento_id is null and new.origem in ('frete','uber') then
    new.vencimento := coalesce((select p.fim from public.fin_parceiro_periodo(new.fornecedor_id, coalesce(new.competencia, new.emissao, current_date)) p), new.vencimento);
  end if;
  return new;
end $function$;

create or replace function public.fornecedores_fechamento_trg()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if new.fechamento_mensal is distinct from old.fechamento_mensal then
    update public.fin_pagar set aguardando_fechamento = new.fechamento_mensal
     where fornecedor_id = new.id and empresa_id = new.empresa_id and origem in ('compra','frete','sublocacao','uber') and fechamento_id is null and cartao_id is null
       and coalesce(pago, 0) = 0 and status not in ('pago','cancelado');
  end if;
  -- mudou o período: as contas de frete/Uber ainda à espera passam a vencer no fim do período novo
  if new.fechamento_mensal and (new.fechamento_mensal is distinct from old.fechamento_mensal or new.fechamento_periodo is distinct from old.fechamento_periodo
      or new.fechamento_dia is distinct from old.fechamento_dia or new.fechamento_dia_semana is distinct from old.fechamento_dia_semana) then
    update public.fin_pagar a set vencimento = (select p.fim from public.fin_parceiro_periodo(new.id, coalesce(a.competencia, a.emissao, current_date)) p)
     where a.fornecedor_id = new.id and a.empresa_id = new.empresa_id and a.origem in ('frete','uber') and a.aguardando_fechamento and a.fechamento_id is null
       and coalesce(a.pago, 0) = 0 and a.status not in ('pago','cancelado');
  end if;
  return new;
end $function$;
drop trigger if exists trg_fornecedores_fechamento on public.fornecedores;
create trigger trg_fornecedores_fechamento after update of fechamento_mensal, fechamento_periodo, fechamento_dia, fechamento_dia_semana on public.fornecedores
  for each row execute function public.fornecedores_fechamento_trg();

-- contas de frete que já estão esperando: vencimento = fim do período
update public.fin_pagar a set vencimento = (select p.fim from public.fin_parceiro_periodo(a.fornecedor_id, coalesce(a.competencia, a.emissao, current_date)) p)
 where a.origem in ('frete','uber') and a.aguardando_fechamento and a.fechamento_id is null
   and exists (select 1 from public.fornecedores s where s.id = a.fornecedor_id and s.fechamento_mensal)
   and coalesce(a.pago, 0) = 0 and a.status not in ('pago','cancelado');

-- ------------------------------------------------------------------ um fechamento por parceiro e período
drop function if exists public.fin_fechamento_criar(uuid, uuid, text);
create or replace function public.fin_fechamento_criar(p_empresa uuid, p_fornecedor uuid, p_referencia text, p_ini date default null, p_fim date default null)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare v_id uuid;
begin
  if not fin_pode(p_empresa, 'financeiro.contas_pagar.editar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if not exists (select 1 from fornecedores where id = p_fornecedor and empresa_id = p_empresa) then raise exception 'Parceiro não encontrado.'; end if;
  select id into v_id from fin_fechamentos where fornecedor_id = p_fornecedor and empresa_id = p_empresa and status = 'em_conferencia'
     and periodo_ini is not distinct from p_ini order by created_at limit 1;
  if v_id is not null then return v_id; end if; -- um fechamento em conferência por parceiro e período
  if p_ini is not null and exists (select 1 from fin_fechamentos where fornecedor_id = p_fornecedor and empresa_id = p_empresa and status = 'unificado' and periodo_ini = p_ini) then
    raise exception 'O pagamento deste período já foi programado. Desfaça a unificação para mudar.';
  end if;
  insert into fin_fechamentos(empresa_id, fornecedor_id, referencia, periodo_ini, periodo_fim)
  values (p_empresa, p_fornecedor, coalesce(nullif(trim(p_referencia), ''),
            case when p_ini is not null then to_char(p_ini, 'DD/MM') || ' a ' || to_char(p_fim, 'DD/MM/YYYY') else to_char(current_date, 'MM/YYYY') end), p_ini, p_fim)
  returning id into v_id;
  return v_id;
end $function$;
revoke all on function public.fin_fechamento_criar(uuid, uuid, text, date, date) from public, anon;
grant execute on function public.fin_fechamento_criar(uuid, uuid, text, date, date) to authenticated;

drop function if exists public.fin_fechamento_preparar(uuid, uuid, text);
create or replace function public.fin_fechamento_preparar(p_empresa uuid, p_fornecedor uuid, p_referencia text, p_ini date default null, p_fim date default null)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare fech uuid; titulo record; ordem int;
begin
  if auth.uid() is null or not coalesce(eh_membro_empresa(p_empresa),false) or not coalesce(seguranca_2fa_ok(),false)
    or not coalesce(fin_pode(p_empresa,'financeiro.contas_pagar.editar'),false) then raise exception 'Sem permissão' using errcode='42501';end if;
  perform pg_advisory_xact_lock(hashtextextended('cobranca_frete:'||p_empresa||':'||p_fornecedor,0));
  fech := fin_fechamento_criar(p_empresa, p_fornecedor, p_referencia, p_ini, p_fim);
  select coalesce(max(l.ordem),0) into ordem from fin_fechamento_linhas l where l.fechamento_id=fech;
  for titulo in select a.* from fin_pagar a where a.empresa_id=p_empresa and a.fornecedor_id=p_fornecedor
    and a.aguardando_fechamento and a.fechamento_id is null and a.status<>'cancelado' and coalesce(a.pago,0)=0 and not a.fechamento_copia
    and (p_ini is null or coalesce(a.competencia, a.emissao, a.vencimento) between p_ini and p_fim)
    and not exists(select 1 from fin_fechamento_linhas l join fin_fechamentos f on f.id=l.fechamento_id where l.titulo_id=a.id and f.status<>'cancelado') for update loop
    update fin_pagar set origem=origem where id=titulo.id;
    ordem:=ordem+1;
    insert into fin_fechamento_linhas(empresa_id,fechamento_id,ordem,data,documento,descricao,valor,titulo_id,situacao)
      values(p_empresa,fech,ordem,coalesce(titulo.competencia,titulo.emissao,titulo.vencimento),titulo.documento,titulo.descricao,titulo.valor,titulo.id,'conferida');
  end loop;
  return fech;
end $function$;
revoke all on function public.fin_fechamento_preparar(uuid, uuid, text, date, date) from public, anon;
grant execute on function public.fin_fechamento_preparar(uuid, uuid, text, date, date) to authenticated;

-- relatório de fretes conferido: vai para o fechamento do período do parceiro
do $$ declare d text; begin
  d := pg_get_functiondef('public.frete_relatorio_finalizar_conferido(uuid)'::regprocedure);
  if position('periodo_ini' in replace(d, 'r.periodo_ini', '')) = 0 then
    d := replace(d, 'select id into v_fech from fin_fechamentos where fornecedor_id = forn.id and empresa_id = r.empresa_id and status = ''em_conferencia'' limit 1;',
      'select id into v_fech from fin_fechamentos where fornecedor_id = forn.id and empresa_id = r.empresa_id and status = ''em_conferencia''
     and periodo_ini = (select pp.ini from fin_parceiro_periodo(forn.id, r.periodo_fim) pp) limit 1;');
    d := replace(d, 'insert into fin_fechamentos (empresa_id, fornecedor_id, referencia, arquivo_nome, valor_cobrado, observacoes)
    values (r.empresa_id, forn.id, ref,',
      'insert into fin_fechamentos (empresa_id, fornecedor_id, periodo_ini, periodo_fim, referencia, arquivo_nome, valor_cobrado, observacoes)
    values (r.empresa_id, forn.id, (select pp.ini from fin_parceiro_periodo(forn.id, r.periodo_fim) pp), (select pp.fim from fin_parceiro_periodo(forn.id, r.periodo_fim) pp),
            (select to_char(pp.ini, ''DD/MM'') || '' a '' || to_char(pp.fim, ''DD/MM/YYYY'') from fin_parceiro_periodo(forn.id, r.periodo_fim) pp),');
    if position('fin_parceiro_periodo(forn.id' in d) = 0 or position('periodo_ini, periodo_fim, referencia' in d) = 0 then
      raise exception 'frete_relatorio_finalizar_conferido: trecho não encontrado';
    end if;
    execute d;
  end if;
end $$;

-- fechamentos antigos em conferência: ganham o período das contas que já têm
update public.fin_fechamentos f set
    periodo_ini = (select pp.ini from public.fin_parceiro_periodo(f.fornecedor_id, (select max(l.data) from public.fin_fechamento_linhas l where l.fechamento_id = f.id)) pp),
    periodo_fim = (select pp.fim from public.fin_parceiro_periodo(f.fornecedor_id, (select max(l.data) from public.fin_fechamento_linhas l where l.fechamento_id = f.id)) pp)
 where f.periodo_ini is null and f.status = 'em_conferencia'
   and exists (select 1 from public.fin_fechamento_linhas l where l.fechamento_id = f.id and l.data is not null);

-- ------------------------------------------------------------------ períodos de cada parceiro (faixa no formato do cartão)
create or replace function public.fin_parceiro_periodos(p_empresa uuid, p_fornecedor uuid)
 returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_ini date; v_fim date;
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select p.ini, p.fim into v_ini, v_fim from fin_parceiro_periodo(p_fornecedor, hoje) p;
  return coalesce((select jsonb_agg(x order by x->>'ini') from (
    select jsonb_build_object('ini', per.ini, 'fim', per.fim,
      'estado', case when per.fim < hoje then 'fechado' when per.ini <= hoje then 'atual' else 'futuro' end,
      'total', coalesce(sum(a.valor) filter (where a.id is not null), 0),
      'qtd', count(a.id) filter (where not coalesce(a.fechamento_copia, false)),
      'aguardando', coalesce(sum(a.valor) filter (where a.aguardando_fechamento), 0),
      'aberto', coalesce(sum(a.aberto) filter (where a.id is not null), 0),
      'pago', coalesce(sum(a.pago) filter (where a.id is not null), 0),
      'fechamento_id', (select f.id from fin_fechamentos f where f.fornecedor_id = p_fornecedor and f.empresa_id = p_empresa and f.status <> 'cancelado' and f.periodo_ini = per.ini order by f.status desc, f.created_at desc limit 1),
      'fechamento_status', (select f.status from fin_fechamentos f where f.fornecedor_id = p_fornecedor and f.empresa_id = p_empresa and f.status <> 'cancelado' and f.periodo_ini = per.ini order by f.status desc, f.created_at desc limit 1),
      'vencimentos', (select jsonb_agg(distinct q.vencimento) from fin_fechamento_parcelas q join fin_fechamentos f on f.id = q.fechamento_id
                        where f.fornecedor_id = p_fornecedor and f.status = 'unificado' and f.periodo_ini = per.ini)) x
    from (
      select distinct pp.ini, pp.fim
        from fin_pagar a, lateral fin_parceiro_periodo(p_fornecedor, coalesce(a.competencia, a.emissao, a.vencimento)) pp
       where a.empresa_id = p_empresa and a.fornecedor_id = p_fornecedor and a.status <> 'cancelado' and (a.aguardando_fechamento or a.fechamento_id is not null)
         and coalesce(a.competencia, a.emissao, a.vencimento) >= hoje - 400
      union select f.periodo_ini, f.periodo_fim from fin_fechamentos f where f.fornecedor_id = p_fornecedor and f.empresa_id = p_empresa and f.status <> 'cancelado' and f.periodo_ini is not null
      union select v_ini, v_fim) per
    left join fin_pagar a on a.empresa_id = p_empresa and a.fornecedor_id = p_fornecedor and a.status <> 'cancelado' and (a.aguardando_fechamento or a.fechamento_id is not null)
         and coalesce(a.competencia, a.emissao, a.vencimento) between per.ini and per.fim
    group by per.ini, per.fim) z), '[]'::jsonb);
end $function$;
revoke all on function public.fin_parceiro_periodos(uuid, uuid) from public, anon;
grant execute on function public.fin_parceiro_periodos(uuid, uuid) to authenticated;

-- a lista de parceiros mostra também o tipo Uber / Freteiro e o período escrito
create or replace function public.fin_fechamento_fornecedores(p_empresa uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  perform fin_sublocacoes_sincronizar(p_empresa);
  return coalesce((select jsonb_agg(x order by x->>'nome') from (
    select jsonb_build_object('id', s.id, 'nome', coalesce(nullif(s.nome_fantasia, ''), s.nome_razao_social), 'documento', s.documento, 'fechamento_dia', s.fechamento_dia, 'logo_url', s.foto_url,
      'periodo', coalesce(s.fechamento_periodo, 'mensal'), 'dia_semana', s.fechamento_dia_semana,
      'periodo_atual', (select jsonb_build_object('ini', p.ini, 'fim', p.fim) from fin_parceiro_periodo(s.id, (now() at time zone 'America/Sao_Paulo')::date) p),
      'tipo', case when s.terceirizacao then 'Sublocação' when exists (select 1 from uber_motoristas m where m.fornecedor_id = s.id) then 'Uber'
                   when exists (select 1 from frete_freteiros fr where fr.fornecedor_id = s.id) then 'Freteiro'
                   when exists (select 1 from caminhoes k where k.fornecedor_id = s.id) then 'Transporte' else 'Fornecedor' end,
      'forma_padrao', s.forma_pagamento_padrao, 'condicao_padrao', s.condicao_pagamento_padrao,
      'aguardando_valor', (select coalesce(sum(a.valor), 0) from fin_pagar a where a.fornecedor_id = s.id and a.empresa_id = p_empresa and a.aguardando_fechamento and a.status <> 'cancelado'),
      'aguardando_pedidos', (select count(distinct case when a.origem = 'compra' then a.origem_id else a.id end) from fin_pagar a where a.fornecedor_id = s.id and a.empresa_id = p_empresa and a.aguardando_fechamento and a.status <> 'cancelado'),
      'fechamentos', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'referencia', f.referencia, 'status', f.status, 'created_at', f.created_at, 'nf_numero', f.nf_numero,
          'periodo_ini', f.periodo_ini, 'periodo_fim', f.periodo_fim,
          'total', (select coalesce(sum(p.valor), 0) from fin_fechamento_parcelas p where p.fechamento_id = f.id),
          'aberto', (select coalesce(sum(a.aberto), 0) from fin_pagar a where a.fechamento_id = f.id and a.status <> 'cancelado' and f.status = 'unificado'))
          order by f.created_at desc) from fin_fechamentos f where f.fornecedor_id = s.id and f.empresa_id = p_empresa and f.status <> 'cancelado'), '[]'::jsonb)) x
      from fornecedores s where s.empresa_id = p_empresa and (s.fechamento_mensal or exists (select 1 from fin_fechamentos f where f.fornecedor_id = s.id and f.status <> 'cancelado'))) z), '[]'::jsonb);
end $function$;

-- ------------------------------------------------------------------ Uber: período único, motorista = parceiro, corrida conferida = conta
create or replace function public.uber_periodo_ler(p_empresa uuid)
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  select coalesce((select uber->'periodo' from empresa_logistica_regras where empresa_id = p_empresa), jsonb_build_object('tipo','semanal','dia',1));
$function$;
revoke all on function public.uber_periodo_ler(uuid) from public, anon;
grant execute on function public.uber_periodo_ler(uuid) to authenticated;

create or replace function public.uber_motorista_fornecedor(p_motorista uuid)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare m uber_motoristas; forn uuid; cfg jsonb; v_tipo text; v_dia int;
begin
  select * into m from uber_motoristas where id = p_motorista;
  if m.id is null then return null; end if;
  forn := m.fornecedor_id;
  if forn is null or not exists (select 1 from fornecedores where id = forn) then
    insert into fornecedores (empresa_id, nome_razao_social, nome_fantasia, documento, tipo, categoria, status, telefone, observacoes)
    values (m.empresa_id, m.nome, m.nome, '', 'servicos', 'Motorista (Uber)', 'ativo', m.telefone, 'Cadastrado pelo App do Motorista. Pix: ' || coalesce(m.chave_pix, ''))
    returning id into forn;
    update uber_motoristas set fornecedor_id = forn where id = m.id;
  end if;
  cfg := uber_periodo_ler(m.empresa_id);
  v_tipo := coalesce(cfg->>'tipo', 'semanal'); v_dia := coalesce(nullif(cfg->>'dia', '')::int, 1);
  update fornecedores set fechamento_mensal = true, fechamento_periodo = v_tipo,
         fechamento_dia_semana = case when v_tipo = 'semanal' then least(greatest(v_dia,1),7) end,
         fechamento_dia = case when v_tipo = 'mensal' then least(greatest(v_dia,1),31) when v_tipo = 'quinzenal' then 15 end,
         forma_pagamento_padrao = coalesce(forma_pagamento_padrao, 'pix')
   where id = forn and (not fechamento_mensal or fechamento_periodo is distinct from v_tipo
     or (v_tipo = 'semanal' and fechamento_dia_semana is distinct from v_dia) or (v_tipo = 'mensal' and fechamento_dia is distinct from v_dia));
  return forn;
end $function$;
revoke all on function public.uber_motorista_fornecedor(uuid) from public, anon, authenticated;

create or replace function public.uber_periodo_salvar(p_empresa uuid, p_tipo text, p_dia int)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare r record;
begin
  if not operacao_pode(p_empresa, 'configuracoes.empresa.editar') then raise exception 'Sem permissão.'; end if;
  if p_tipo not in ('semanal','quinzenal','mensal') then raise exception 'Período inválido.'; end if;
  if p_tipo = 'semanal' and (p_dia is null or p_dia not between 1 and 7) then raise exception 'Escolha o dia da semana.'; end if;
  if p_tipo = 'mensal' and (p_dia is null or p_dia not between 1 and 31) then raise exception 'Escolha o dia do mês.'; end if;
  insert into empresa_logistica_regras (empresa_id, uber) values (p_empresa, jsonb_build_object('periodo', jsonb_build_object('tipo', p_tipo, 'dia', p_dia)))
  on conflict (empresa_id) do update set uber = coalesce(empresa_logistica_regras.uber, '{}'::jsonb) || jsonb_build_object('periodo', jsonb_build_object('tipo', p_tipo, 'dia', p_dia));
  for r in select id from uber_motoristas where empresa_id = p_empresa and fornecedor_id is not null loop perform uber_motorista_fornecedor(r.id); end loop;
  return jsonb_build_object('tipo', p_tipo, 'dia', p_dia);
end $function$;
revoke all on function public.uber_periodo_salvar(uuid, text, int) from public, anon;
grant execute on function public.uber_periodo_salvar(uuid, text, int) to authenticated;

-- corrida conferida vira (ou atualiza) a conta do período do motorista
create or replace function public.uber_corrida_financeiro(p_corrida uuid)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare c uber_corridas; v uber_vagas; m uber_motoristas; forn uuid; a fin_pagar; ped record; v_desc text; v_user uuid; v_id uuid;
begin
  select * into c from uber_corridas where id = p_corrida;
  if c.id is null or c.conferido_em is null or c.fechamento_id is not null then return null; end if;
  select * into v from uber_vagas where id = c.vaga_id;
  select * into m from uber_motoristas where id = c.motorista_id;
  select p.id, p.numero_pedido, p.cliente_nome into ped from separacoes_pedidos p where p.id = v.pedido_id;
  v_user := coalesce(auth.uid(), (select user_id from usuarios_empresas where empresa_id = c.empresa_id order by created_at limit 1));
  if c.pagar_id is not null then
    select * into a from fin_pagar where id = c.pagar_id;
    if a.id is not null and a.status <> 'cancelado' then
      if a.fechamento_id is not null or coalesce(a.pago, 0) > 0 then
        raise exception 'Esta corrida já entrou no fechamento do período (Financeiro › Fechamentos de parceiros). Desfaça lá para mudar o valor.';
      end if;
      if coalesce(c.valor_final, 0) <= 0 then
        update fin_pagar set status = 'cancelado', cancelado_em = now(), cancelado_por = auth.uid(), cancelamento_motivo = 'Corrida conferida com valor zero' where id = a.id;
        update fin_custos_evento set cancelado_em = now(), cancelamento_motivo = 'Corrida conferida com valor zero' where pagar_id = a.id and cancelado_em is null;
        update uber_corridas set pagar_id = null where id = c.id;
        return null;
      end if;
      update fin_pagar set valor = c.valor_final, observacoes = concat_ws(E'\n', 'Corrida conferida por ' || coalesce(c.conferido_por, 'Logística') || '.', 'PIX: ' || coalesce(m.chave_pix, '-'), c.obs_logistica), updated_at = now()
       where id = a.id and abs(valor - c.valor_final) > 0.005;
      update fin_custos_evento set valor = c.valor_final where pagar_id = a.id and cancelado_em is null and abs(valor - c.valor_final) > 0.005;
      return a.id;
    end if;
  end if;
  if coalesce(c.valor_final, 0) <= 0 then return null; end if;
  forn := uber_motorista_fornecedor(m.id);
  perform fin_semear(c.empresa_id);
  v_desc := 'Uber ' || to_char(v.data, 'DD/MM') || ' · ' || m.nome || coalesce(' · Pedido ' || ped.numero_pedido, case when v.solicitacao_interna then ' · Solicitação interna' end, '');
  insert into fin_pagar (empresa_id, origem, origem_id, grupo, fornecedor_id, fornecedor_nome, documento, descricao, emissao, competencia, vencimento, valor, parcela, parcelas,
                         forma, categoria_id, observacoes, criado_por)
  values (c.empresa_id, 'uber', c.id, gen_random_uuid(), forn, m.nome, 'UB-' || to_char(v.data, 'DDMM'), v_desc, current_date, v.data, v.data, c.valor_final, 1, 1,
          'pix', fin_categoria(c.empresa_id, 'uber'),
          concat_ws(E'\n', 'Corrida conferida por ' || coalesce(c.conferido_por, 'Logística') || '.', 'PIX: ' || coalesce(m.chave_pix, '-'), c.obs_logistica), v_user)
  returning id into v_id;
  update uber_corridas set pagar_id = v_id where id = c.id;
  if ped.id is not null and v_user is not null then
    insert into fin_custos_evento (empresa_id, pedido_id, categoria, descricao, valor, pagar_id, criado_por)
    values (c.empresa_id, ped.id, 'uber', v_desc, c.valor_final, v_id, v_user);
    delete from fin_resultados_revisados where pedido_id = ped.id;
  end if;
  return v_id;
end $function$;
revoke all on function public.uber_corrida_financeiro(uuid) from public, anon, authenticated;

create or replace function public.uber_conferir(p_empresa uuid, p_corrida uuid, p_valor numeric, p_obs text)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare c uber_corridas;
begin
  if not operacao_pode(p_empresa, 'logistica.planejamento.editar') then raise exception 'Sem permissão.'; end if;
  select * into c from uber_corridas where id = p_corrida and empresa_id = p_empresa for update;
  if c.id is null then raise exception 'Corrida não encontrada.'; end if;
  if c.status <> 'concluida' then raise exception 'A corrida só pode ser conferida depois do check-out.'; end if;
  if c.fechamento_id is not null then raise exception 'Esta corrida já foi fechada.'; end if;
  if p_valor is null or p_valor < 0 then raise exception 'Valor inválido.'; end if;
  update uber_corridas set valor_final = round(p_valor, 2), obs_logistica = nullif(btrim(coalesce(p_obs, '')), ''),
         conferido_em = now(), conferido_por = logistica_nome_usuario(p_empresa) where id = c.id;
  perform uber_corrida_financeiro(c.id);
end $function$;

-- o fechamento manual antigo não pega corrida que já está no fechamento do período
do $$ declare d text; begin
  d := pg_get_functiondef('public.uber_fechar(uuid,uuid[],date,text)'::regprocedure);
  if position('pagar_id is not null' in d) = 0 then
    d := replace(d, 'if total <= 0 then raise exception ''O total precisa ser maior que zero.''; end if;',
      'if total <= 0 then raise exception ''O total precisa ser maior que zero.''; end if;
  if exists (select 1 from uber_corridas where id = any(p_corridas) and pagar_id is not null) then
    raise exception ''Corridas conferidas já entram sozinhas no fechamento do período (Financeiro › Fechamentos de parceiros).'';
  end if;');
    if position('pagar_id is not null' in d) = 0 then raise exception 'uber_fechar: trecho não encontrado'; end if;
    execute d;
  end if;
end $$;

-- o Controle de Uber mostra a conta e o período
do $$ declare d text; begin
  d := pg_get_functiondef('public.uber_controle(uuid,date,date)'::regprocedure);
  if position('''pagar_id''' in d) = 0 then
    d := replace(d, '''fechamento_id'', c.fechamento_id,',
      '''fechamento_id'', c.fechamento_id, ''pagar_id'', c.pagar_id,
         ''pagar_venc'', (select fp.vencimento from fin_pagar fp where fp.id = c.pagar_id), ''pagar_status'', (select case when fp.fechamento_id is not null then ''programado'' else fp.status end from fin_pagar fp where fp.id = c.pagar_id),');
    if position('''pagar_id''' in d) = 0 then raise exception 'uber_controle: trecho não encontrado'; end if;
    execute d;
  end if;
end $$;
