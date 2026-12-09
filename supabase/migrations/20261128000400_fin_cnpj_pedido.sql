-- Recebimento por CNPJ, etapa 3 (28/11/2026): o link de pagamento escolhe o CNPJ que recebe e o pedido fica preso nele.
-- * fin_pedido_cnpj: qual CNPJ ficou com cada pedido (escolhido no primeiro pagamento ou, pela regra, quando vira Reservado).
-- * A meta do mês conta também a conta do gateway que recebe pelo CNPJ e o QR em aberto (reserva enquanto vale).
-- * Regras Sim/Não da aba CNPJs (fin_cnpj_regras) passam a valer aqui.

create table if not exists public.fin_pedido_cnpj (
  pedido_id uuid primary key references public.separacoes_pedidos(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  cnpj_id uuid not null references public.fin_cnpjs(id) on delete cascade,
  origem text not null default 'pagamento' check (origem in ('pagamento','reserva','manual')),
  escolhido_em timestamptz not null default now()
);
create index if not exists fin_pedido_cnpj_cnpj_idx on public.fin_pedido_cnpj (cnpj_id);
alter table public.fin_pedido_cnpj enable row level security;
drop policy if exists fin_ler on public.fin_pedido_cnpj;
drop policy if exists seguranca_2fa on public.fin_pedido_cnpj;
create policy fin_ler on public.fin_pedido_cnpj for select using (eh_membro_empresa(empresa_id) and fin_pode(empresa_id, 'financeiro.fluxo.visualizar'));
create policy seguranca_2fa on public.fin_pedido_cnpj as restrictive for all using ((select seguranca_2fa_ok())) with check ((select seguranca_2fa_ok()));
grant select on public.fin_pedido_cnpj to authenticated;

-- Contas de um CNPJ: as ligadas a ele + a conta do gateway que recebe por elas
create or replace function public.fin_cnpj_contas(p_cnpj uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select k.id from fin_contas k where k.cnpj_id = p_cnpj
  union
  select g.recebe_conta_id from payment_gateway_connections g join fin_contas k on k.id = g.conta_id
   where k.cnpj_id = p_cnpj and g.recebe_conta_id is not null;
$$;
revoke all on function public.fin_cnpj_contas(uuid) from public, anon, authenticated;

create or replace function public.fin_cnpjs_movimento(p_empresa uuid, p_ini date, p_fim date)
returns table (cnpj_id uuid, entrou numeric, saiu numeric)
language sql stable security definer set search_path = public as $$
  with r as (select coalesce((select cartao_bruto from public.fin_cnpj_regras where empresa_id = p_empresa), true) bruto)
  select c.id,
    coalesce((select sum(coalesce(b.liquido, b.valor) + case when (select bruto from r) and lower(coalesce(b.forma,'')) like 'cart%' then coalesce(b.tarifa,0) else 0 end)
      from fin_baixas b where b.empresa_id = p_empresa and b.tipo = 'receber' and b.estornado_em is null and b.data between p_ini and p_fim
       and b.conta_id in (select fin_cnpj_contas(c.id))), 0),
    coalesce((select sum(coalesce(b.liquido, b.valor))
      from fin_baixas b where b.empresa_id = p_empresa and b.tipo = 'pagar' and b.estornado_em is null and b.data between p_ini and p_fim
       and b.conta_id in (select fin_cnpj_contas(c.id))), 0)
  from public.fin_cnpjs c where c.empresa_id = p_empresa;
$$;
revoke all on function public.fin_cnpjs_movimento(uuid, date, date) from public, anon, authenticated;

-- QR em aberto (ainda valendo) reserva o valor no CNPJ da conta do gateway
create or replace function public.fin_cnpj_reservado(p_cnpj uuid, p_excluir_receber uuid default null)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(pg.amount), 0) from payment_gateway_payments pg join payment_gateway_connections g on g.id = pg.gateway_connection_id
   join fin_contas k on k.id = g.conta_id
   where k.cnpj_id = p_cnpj and pg.receber_id is not null and pg.cancelled_at is null and pg.paid_at is null
     and pg.status in ('pending','in_process') and coalesce(pg.expires_at, now() + interval '1 minute') > now()
     and (p_excluir_receber is null or pg.receber_id <> p_excluir_receber);
$$;
revoke all on function public.fin_cnpj_reservado(uuid, uuid) from public, anon, authenticated;

-- Quanto já entrou (ou saiu) no mês em um CNPJ; no mês atual entram também as reservas dos QRs em aberto
create or replace function public.fin_cnpj_feito(p_cnpj uuid, p_direcao text, p_data date, p_excluir_receber uuid default null)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare c fin_cnpjs%rowtype; v_ini date := date_trunc('month', p_data)::date; v_fim date := (date_trunc('month', p_data) + interval '1 month - 1 day')::date; v numeric;
begin
  select * into c from fin_cnpjs where id = p_cnpj;
  select case when p_direcao = 'saida' then m.saiu else m.entrou end into v from fin_cnpjs_movimento(c.empresa_id, v_ini, v_fim) m where m.cnpj_id = p_cnpj;
  if p_direcao = 'entrada' and current_date between v_ini and v_fim then v := coalesce(v, 0) + fin_cnpj_reservado(p_cnpj, p_excluir_receber); end if;
  return coalesce(v, 0);
end $$;
revoke all on function public.fin_cnpj_feito(uuid, text, date, uuid) from public, anon, authenticated;

-- Os pagamentos em aberto do pedido cabem no máximo do CNPJ, cada um no mês em que vence (vencido = mês atual)?
create or replace function public.fin_cnpj_cabe_pedido(p_cnpj uuid, p_pedido uuid, p_excluir_receber uuid default null)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare c fin_cnpjs%rowtype; m record;
begin
  select * into c from fin_cnpjs where id = p_cnpj;
  if c.entrada_max is null then return true; end if;
  for m in select date_trunc('month', greatest(coalesce(programado_para, vencimento), current_date))::date mes, sum(aberto) v
             from fin_receber where pedido_id = p_pedido and origem = 'pedido' and status <> 'cancelado' and aberto > 0.005 group by 1 loop
    if fin_cnpj_feito(p_cnpj, 'entrada', m.mes, p_excluir_receber) + m.v > c.entrada_max + 0.005 then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function public.fin_cnpj_cabe_pedido(uuid, uuid, uuid) from public, anon, authenticated;

-- Escolhe o CNPJ que recebe: 1º o primeiro (prioridade) abaixo do mínimo em que cabe; 2º o primeiro em que cabe;
-- 3º todos no teto: o último da prioridade (regra) ou o que passaria menos do máximo.
-- "Cabe" = pelo pedido inteiro (regra pedido_inteiro, cada parcela no seu mês) ou só pelo valor que está sendo pago.
create or replace function public.fin_cnpj_escolher_pedido_(p_empresa uuid, p_pedido uuid, p_valor numeric, p_excluir_cnpj uuid default null, p_excluir_receber uuid default null)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare rg fin_cnpj_regras%rowtype; c record; v_feito numeric; v_cabe boolean; v_primeiro uuid; v_ultimo uuid; v_menor uuid; v_menor_val numeric;
begin
  select * into rg from fin_cnpj_regras where empresa_id = p_empresa;
  rg.pedido_inteiro := coalesce(rg.pedido_inteiro, true); rg.cheios_ultimo := coalesce(rg.cheios_ultimo, true);
  for c in select x.* from fin_cnpjs x where x.empresa_id = p_empresa and x.ativo and x.id is distinct from p_excluir_cnpj
             and exists (select 1 from fin_contas k where k.cnpj_id = x.id and k.ativo) order by x.prioridade, x.razao_social loop
    v_feito := fin_cnpj_feito(c.id, 'entrada', current_date, p_excluir_receber);
    v_cabe := case when rg.pedido_inteiro and p_pedido is not null then fin_cnpj_cabe_pedido(c.id, p_pedido, p_excluir_receber)
                   else c.entrada_max is null or v_feito + p_valor <= c.entrada_max + 0.005 end;
    if v_cabe and v_feito < c.entrada_min then return c.id; end if;
    if v_cabe and v_primeiro is null then v_primeiro := c.id; end if;
    v_ultimo := c.id;
    if v_menor is null or v_feito + p_valor - coalesce(c.entrada_max, 0) < v_menor_val then v_menor := c.id; v_menor_val := v_feito + p_valor - coalesce(c.entrada_max, 0); end if;
  end loop;
  return coalesce(v_primeiro, case when rg.cheios_ultimo then v_ultimo else v_menor end);
end $$;
revoke all on function public.fin_cnpj_escolher_pedido_(uuid, uuid, numeric, uuid, uuid) from public, anon, authenticated;

-- Conta do CNPJ que recebe (a que tem gateway conectado primeiro)
create or replace function public.fin_cnpj_conta(p_cnpj uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select k.id from fin_contas k where k.cnpj_id = p_cnpj and k.ativo
   order by exists (select 1 from payment_gateway_connections g where g.conta_id = k.id and g.status = 'conectado') desc, k.nome limit 1;
$$;
revoke all on function public.fin_cnpj_conta(uuid) from public, anon, authenticated;

-- Qual CNPJ recebe este pagamento (sem gravar nada). {cnpj_id, conta_id, preso (já era do pedido), so_esta (só esta parcela foi para outro)}
create or replace function public.fin_cnpj_previsto_(p_receber uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r fin_receber%rowtype; rg fin_cnpj_regras%rowtype; v_preso uuid; v_cnpj uuid; c fin_cnpjs%rowtype;
begin
  select * into r from fin_receber where id = p_receber;
  if not found or r.pedido_id is null then return null; end if;
  if not exists (select 1 from fin_cnpjs x where x.empresa_id = r.empresa_id and x.ativo and exists (select 1 from fin_contas k where k.cnpj_id = x.id and k.ativo)) then return null; end if;
  select * into rg from fin_cnpj_regras where empresa_id = r.empresa_id;
  select pc.cnpj_id into v_preso from fin_pedido_cnpj pc join fin_cnpjs x on x.id = pc.cnpj_id and x.ativo where pc.pedido_id = r.pedido_id;
  if v_preso is not null then
    select * into c from fin_cnpjs where id = v_preso;
    if coalesce(rg.passar_maximo, true) or c.entrada_max is null
       or fin_cnpj_feito(v_preso, 'entrada', current_date, r.id) + r.aberto <= c.entrada_max + 0.005 then
      return jsonb_build_object('cnpj_id', v_preso, 'conta_id', fin_cnpj_conta(v_preso), 'preso', true, 'so_esta', false);
    end if;
    v_cnpj := fin_cnpj_escolher_pedido_(r.empresa_id, null, r.aberto, v_preso, r.id);
    if v_cnpj is null then v_cnpj := v_preso; end if;
    return jsonb_build_object('cnpj_id', v_cnpj, 'conta_id', fin_cnpj_conta(v_cnpj), 'preso', true, 'so_esta', v_cnpj <> v_preso);
  end if;
  v_cnpj := fin_cnpj_escolher_pedido_(r.empresa_id, r.pedido_id, r.aberto, null, r.id);
  if v_cnpj is null then return null; end if;
  return jsonb_build_object('cnpj_id', v_cnpj, 'conta_id', fin_cnpj_conta(v_cnpj), 'preso', false, 'so_esta', false);
end $$;
revoke all on function public.fin_cnpj_previsto_(uuid) from public, anon, authenticated;

-- Gera o pagamento: prende o pedido no CNPJ (se ainda não estava) e põe a conta do CNPJ na conta a receber
create or replace function public.fin_cnpj_aplicar_(p_receber uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare r fin_receber%rowtype; v jsonb;
begin
  select * into r from fin_receber where id = p_receber for update;
  if not found or r.pedido_id is null then return r.conta_id; end if;
  perform 1 from separacoes_pedidos where id = r.pedido_id for update;
  v := fin_cnpj_previsto_(p_receber);
  if v is null or v->>'conta_id' is null then return r.conta_id; end if;
  if not coalesce((v->>'preso')::boolean, false) then
    insert into fin_pedido_cnpj (pedido_id, empresa_id, cnpj_id, origem) values (r.pedido_id, r.empresa_id, (v->>'cnpj_id')::uuid, 'pagamento')
    on conflict (pedido_id) do nothing;
  end if;
  if r.recebido <= 0.005 and r.conta_id is distinct from (v->>'conta_id')::uuid then
    update fin_receber set conta_id = (v->>'conta_id')::uuid where id = r.id;
  end if;
  return (v->>'conta_id')::uuid;
end $$;
revoke all on function public.fin_cnpj_aplicar_(uuid) from public, anon, authenticated;

-- Link: pagamento a gerar já vai para a conta do CNPJ escolhido. QR em aberto mantém a conta/gateway dele.
create or replace function public.pagamento_link_preparar(p_slug text, p_pin text, p_receber uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; r record; g record; n int; v_pend uuid;
begin
  v := pagamento_link_conferir(p_slug, p_pin);
  if v ? 'erro' then return v; end if;
  select x.* into r from fin_receber x where x.id = p_receber and x.pedido_id = (v->>'pedido_id')::uuid and x.origem = 'pedido' and x.status <> 'cancelado';
  if not found then return jsonb_build_object('erro', 'Pagamento não encontrado.'); end if;
  select (i->>'numero')::int into n from jsonb_array_elements(pagamento_link_itens(r.pedido_id)) i where i->>'id' = r.id::text;
  select pg.gateway_connection_id into v_pend from payment_gateway_payments pg
   where pg.receber_id = r.id and pg.cancelled_at is null and pg.paid_at is null and pg.status in ('pending','in_process')
     and coalesce(pg.expires_at, now() + interval '1 minute') > now() + interval '1 minute' order by pg.created_at desc limit 1;
  if v_pend is not null then
    select * into g from payment_gateway_connections where id = v_pend;
  elsif r.aberto > 0.005 and r.status <> 'recebido' then
    perform fin_cnpj_aplicar_(r.id);
    select x.* into r from fin_receber x where x.id = p_receber;
    select * into g from payment_gateway_connections where empresa_id = r.empresa_id and conta_id = r.conta_id and status = 'conectado' limit 1;
  else
    select * into g from payment_gateway_connections where empresa_id = r.empresa_id and conta_id = r.conta_id and status = 'conectado' limit 1;
  end if;
  return jsonb_build_object('ok', true, 'empresa_id', r.empresa_id, 'pedido_id', r.pedido_id,
    'pedido_numero', (select numero_pedido from separacoes_pedidos where id = r.pedido_id),
    'receber_id', r.id, 'numero', n, 'aberto', r.aberto, 'vencimento', r.vencimento, 'pago', r.aberto <= 0.005 or r.status = 'recebido',
    'connection_id', g.id, 'gateway', g.gateway);
end $$;

-- "pagavel" olha a conta que vai receber de verdade (a do CNPJ previsto, ou a do QR em aberto)
create or replace function public.pagamento_link_itens(p_pedido uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'numero', r.n, 'vencimento', r.vencimento, 'valor', r.valor, 'aberto', r.aberto,
           'componente', r.componente, 'parcela', r.parcela, 'parcelas', r.parcelas,
           'situacao', case when r.status = 'recebido' or r.aberto <= 0.005 then 'pago'
                            when r.vencimento < current_date then 'vencido'
                            when r.recebido > 0 then 'parcial' else 'aberto' end,
           'pagavel', exists (select 1 from payment_gateway_connections g where g.empresa_id = r.empresa_id and g.status = 'conectado'
                               and g.conta_id = coalesce(case when r.aberto > 0.005 then (fin_cnpj_previsto_(r.id)->>'conta_id')::uuid end, r.conta_id)),
           'conta_id', r.conta_id) order by r.n), '[]'::jsonb)
    from (select x.*, row_number() over (order by x.vencimento, case x.componente when 'locacao' then 1 when 'frete' then 2 when 'montagem' then 3 else 4 end, x.parcela) n
            from fin_receber x where x.pedido_id = p_pedido and x.origem = 'pedido' and x.status <> 'cancelado') r
$$;

-- Regra "escolher o CNPJ quando o pedido vira Reservado": a sincronização das contas a receber prende o pedido
create or replace function public.fin_cnpj_na_reserva_(p_pedido uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare p separacoes_pedidos%rowtype; v_cnpj uuid; v_total numeric;
begin
  select * into p from separacoes_pedidos where id = p_pedido;
  if not found or coalesce(p.status_comercial,'') not in ('aprovado','finalizado','enviado') then return null; end if;
  select cnpj_id into v_cnpj from fin_pedido_cnpj where pedido_id = p_pedido;
  if v_cnpj is not null then return v_cnpj; end if;
  if not coalesce((select escolher_na_reserva from fin_cnpj_regras where empresa_id = p.empresa_id), false) then return null; end if;
  select coalesce(sum(aberto), 0) into v_total from fin_receber where pedido_id = p_pedido and origem = 'pedido' and status <> 'cancelado';
  v_cnpj := fin_cnpj_escolher_pedido_(p.empresa_id, p_pedido, v_total);
  if v_cnpj is not null then
    insert into fin_pedido_cnpj (pedido_id, empresa_id, cnpj_id, origem) values (p_pedido, p.empresa_id, v_cnpj, 'reserva') on conflict (pedido_id) do nothing;
    update fin_receber set conta_id = fin_cnpj_conta(v_cnpj)
     where pedido_id = p_pedido and origem = 'pedido' and status <> 'cancelado' and recebido = 0 and not conta_manual and fin_cnpj_conta(v_cnpj) is not null;
  end if;
  return v_cnpj;
end $$;
revoke all on function public.fin_cnpj_na_reserva_(uuid) from public, anon, authenticated;

-- CNPJ de cada pedido (Financeiro e Comercial)
create or replace function public.fin_pedidos_cnpj(p_empresa uuid, p_pedidos uuid[])
returns table (pedido_id uuid, cnpj_id uuid, razao_social text, cnpj text, origem text, escolhido_em timestamptz)
language sql stable security definer set search_path = public as $$
  select pc.pedido_id, c.id, c.razao_social, c.cnpj, pc.origem, pc.escolhido_em
    from fin_pedido_cnpj pc join fin_cnpjs c on c.id = pc.cnpj_id
   where pc.empresa_id = p_empresa and pc.pedido_id = any(p_pedidos)
     and eh_membro_empresa(p_empresa) and (fin_pode(p_empresa, 'financeiro.fluxo.visualizar') or funcionario_pode(p_empresa, auth.uid(), 'comercial.pedidos.visualizar'));
$$;
revoke all on function public.fin_pedidos_cnpj(uuid, uuid[]) from public, anon;
grant execute on function public.fin_pedidos_cnpj(uuid, uuid[]) to authenticated;

-- Sincronização das contas a receber: conta do CNPJ do pedido e a regra de escolher na reserva
create or replace function public.fin_sincronizar_pedido(p_pedido uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  p separacoes_pedidos%rowtype; cfg fin_config%rowtype;
  v_parc jsonb; v_n int; v_i int; v_pv numeric; v_venc date; v_forma text; v_receb numeric; v_baixa_em date;
  v_partes jsonb := '[]'; v_comp text; v_pos jsonb := '{}'; v_qtd_uni int := 0; v_uni int := 0;
  v_alvos text[] := '{}'; v_x jsonb; v_id uuid; v_conta uuid; v_cat uuid; v_count int := 0; v_rateio jsonb;
  v_ja numeric; v_dif numeric; v_aberto numeric; v_conta_b uuid; v_nparc int; v_preso_conta uuid;
begin
  select * into p from separacoes_pedidos where id = p_pedido;
  if not found then return 0; end if;
  perform fin_semear(p.empresa_id);
  select * into cfg from fin_config where empresa_id = p.empresa_id;

  if coalesce(p.status_comercial,'') not in ('aprovado','finalizado','enviado') then
    update fin_receber set status = 'cancelado', cancelado_em = now(), cancelamento_motivo = 'Pedido ' || coalesce(p.status_comercial, '') || ' (cancelado automaticamente)'
     where pedido_id = p.id and origem = 'pedido' and status in ('aberto') and recebido = 0;
    return 0;
  end if;
  if coalesce(p.valor_total, 0) <= 0 then return 0; end if;
  v_rateio := fin_pedido_rateio(p);
  -- pedido já preso a um CNPJ (etapa 3): as parcelas do pedido vão para a conta dele
  select fin_cnpj_conta(pc.cnpj_id) into v_preso_conta from fin_pedido_cnpj pc join fin_cnpjs x on x.id = pc.cnpj_id and x.ativo where pc.pedido_id = p.id;

  v_parc := p.observacoes->'parcelas_financeiras';
  if v_parc is null or jsonb_typeof(v_parc) <> 'array' or jsonb_array_length(v_parc) = 0 then
    v_parc := jsonb_build_array(jsonb_build_object('numero', 1, 'valor', p.valor_total, 'vencimento', coalesce(p.data_evento, current_date)));
  end if;
  v_n := jsonb_array_length(v_parc);
  for v_i in 0 .. v_n - 1 loop
    if coalesce(nullif(v_parc->v_i->>'valor','')::numeric, 0) > 0 and coalesce(v_parc->v_i->>'componente','') not in ('locacao','frete','montagem') then v_qtd_uni := v_qtd_uni + 1; end if;
  end loop;

  for v_i in 0 .. v_n - 1 loop
    v_pv := coalesce(nullif(v_parc->v_i->>'valor','')::numeric, 0);
    if v_pv <= 0 then continue; end if;
    v_venc := coalesce(nullif(left(v_parc->v_i->>'vencimento', 10), '')::date, p.data_evento, current_date);
    v_forma := nullif(v_parc->v_i->>'metodo', '');
    v_receb := greatest(coalesce(nullif(v_parc->v_i->>'valor_recebido','')::numeric, 0), coalesce(nullif(v_parc->v_i->>'recebido','')::numeric, 0), coalesce(nullif(v_parc->v_i->>'baixado','')::numeric, 0));
    -- parcela antiga de uma divisão: o recebimento dela já está no Financeiro (nunca dá baixa de novo por aqui)
    if v_parc->v_i->>'componente' in ('locacao','frete','montagem') then v_receb := 0; end if;
    v_baixa_em := coalesce(nullif(left(v_parc->v_i->>'baixado_em', 10), '')::date, current_date);
    v_comp := v_parc->v_i->>'componente';
    if v_comp in ('locacao','frete','montagem') then
      v_pos := jsonb_set(v_pos, array[v_comp], to_jsonb(coalesce((v_pos->>v_comp)::int, 0) + 1));
      v_partes := v_partes || jsonb_build_object('comp', v_comp, 'parcela', coalesce(nullif(v_parc->v_i->>'fin_parcela','')::int, (v_pos->>v_comp)::int),
        'parcelas', null, 'valor', v_pv, 'venc', v_venc, 'forma', v_forma, 'receb', v_receb, 'baixa_em', v_baixa_em);
    else
      v_uni := v_uni + 1;
      v_partes := v_partes || jsonb_build_object('comp', 'pedido', 'parcela', v_uni, 'parcelas', v_qtd_uni,
        'valor', v_pv, 'venc', v_venc, 'forma', v_forma, 'receb', v_receb, 'baixa_em', v_baixa_em);
    end if;
  end loop;

  for v_x in select * from jsonb_array_elements(v_partes) loop
    v_comp := v_x->>'comp';
    v_alvos := v_alvos || ((v_x->>'parcela') || ':' || v_comp);
    v_conta := case v_comp when 'frete' then cfg.conta_frete when 'montagem' then cfg.conta_montagem when 'pedido' then coalesce(v_preso_conta, cfg.conta_locacao) else cfg.conta_locacao end;
    v_cat := fin_categoria(p.empresa_id, case when v_comp = 'pedido' then 'locacao' else v_comp end);
    v_nparc := nullif(v_x->>'parcelas', '')::int;
    select id into v_id from fin_receber where pedido_id = p.id and origem = 'pedido' and parcela = (v_x->>'parcela')::int and componente = v_comp and status <> 'cancelado';
    if v_id is null then
      insert into fin_receber(empresa_id, origem, grupo, pedido_id, pedido_numero, componente, cliente_id, cliente_nome, documento, descricao, emissao, competencia, vencimento, valor, parcela, parcelas, forma, conta_id, categoria_id, rateio, observacoes)
      values (p.empresa_id, 'pedido', p.id, p.id, p.numero_pedido, v_comp, p.cliente_id, p.cliente_nome, p.numero_pedido,
              case v_comp when 'locacao' then 'Locação' when 'frete' then 'Frete' when 'montagem' then 'Montagem' else 'Pedido' end || ' · ' || coalesce(p.tipo_evento, 'Evento'),
              current_date, coalesce(p.data_evento, (v_x->>'venc')::date), (v_x->>'venc')::date, (v_x->>'valor')::numeric, (v_x->>'parcela')::int, coalesce(v_nparc, 1), v_x->>'forma', v_conta, v_cat,
              case when v_comp = 'pedido' then v_rateio end, 'Gerado pelo pedido')
      returning id into v_id;
      v_count := v_count + 1;
    else
      update fin_receber set valor = case when recebido = 0 then (v_x->>'valor')::numeric else valor end,
             vencimento = case when recebido = 0 then (v_x->>'venc')::date else vencimento end,
             parcelas = coalesce(v_nparc, parcelas), pedido_numero = p.numero_pedido, cliente_id = p.cliente_id, cliente_nome = p.cliente_nome,
             forma = coalesce(v_x->>'forma', forma), competencia = coalesce(p.data_evento, competencia),
             rateio = case when v_comp = 'pedido' then v_rateio else rateio end,
             conta_id = case when conta_manual or recebido > 0 then conta_id else coalesce(v_conta, conta_id) end
       where id = v_id;
    end if;

    v_receb := coalesce((v_x->>'receb')::numeric, 0);
    if v_receb > 0 then
      select coalesce(sum(b.valor), 0) into v_ja from fin_baixas b where b.receber_id = v_id and b.origem = 'gateway' and b.estornado_em is null;
      v_dif := round(v_receb - v_ja, 2);
      select aberto, coalesce(cfg.conta_gateway, conta_id) into v_aberto, v_conta_b from fin_receber where id = v_id;
      v_dif := least(v_dif, coalesce(v_aberto, 0));
      if v_dif > 0.005 and v_conta_b is not null then
        perform fin_baixar_(p.empresa_id, 'receber', v_id, (v_x->>'baixa_em')::date, v_dif, 0, 0, 0, 0, v_conta_b, 'PIX', 'PIX recebido pelo gateway', 'gateway', null);
      end if;
    end if;
  end loop;

  update fin_receber set status = 'cancelado', cancelado_em = now(), cancelamento_motivo = 'Parcela do pedido alterada'
   where pedido_id = p.id and origem = 'pedido' and status <> 'cancelado' and recebido = 0
     and not ((parcela::text || ':' || componente) = any (v_alvos));
  perform fin_cnpj_na_reserva_(p.id);
  return v_count;
end $$;

-- Painel: "Recebendo agora" pela regra nova (com reservas dos QRs em aberto) + reservado e pedidos presos de cada CNPJ
create or replace function public.fin_cnpjs_painel(p_empresa uuid, p_mes date default current_date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_ini date := date_trunc('month', coalesce(p_mes, current_date))::date;
  v_fim date := (date_trunc('month', coalesce(p_mes, current_date)) + interval '1 month - 1 day')::date;
  v_ref date := case when current_date between v_ini and v_fim then current_date else v_ini end;
  v_atual boolean := current_date between v_ini and v_fim;
begin
  if not (eh_membro_empresa(p_empresa) and fin_pode(p_empresa, 'financeiro.fluxo.visualizar')) then
    raise exception 'Sem acesso ao financeiro';
  end if;
  return jsonb_build_object(
    'inicio', v_ini, 'fim', v_fim, 'mes_atual', v_atual,
    'regras', coalesce((select to_jsonb(r) - 'empresa_id' from public.fin_cnpj_regras r where r.empresa_id = p_empresa),
      jsonb_build_object('pedido_inteiro', true, 'passar_maximo', true, 'escolher_na_reserva', false, 'cheios_ultimo', true, 'cartao_bruto', true)),
    'recebendo_agora', case when v_atual then public.fin_cnpj_escolher_pedido_(p_empresa, null, 0.01) else public.fin_cnpj_escolher_(p_empresa, 'entrada', 0.01, v_ref) end,
    'pagando_agora', public.fin_cnpj_escolher_(p_empresa, 'saida', 0.01, v_ref),
    'cnpjs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'razao_social', c.razao_social, 'cnpj', c.cnpj, 'prioridade', c.prioridade, 'ativo', c.ativo,
        'entrada_min', c.entrada_min, 'entrada_max', c.entrada_max, 'saida_min', c.saida_min, 'saida_max', c.saida_max,
        'observacoes', c.observacoes, 'entrou', m.entrou, 'saiu', m.saiu,
        'reservado', case when v_atual then public.fin_cnpj_reservado(c.id) else 0 end,
        'pedidos', (select count(*) from public.fin_pedido_cnpj pc where pc.cnpj_id = c.id),
        'a_receber', (select coalesce(sum(r.aberto), 0) from public.fin_pedido_cnpj pc join public.fin_receber r on r.pedido_id = pc.pedido_id and r.origem = 'pedido' and r.status <> 'cancelado' where pc.cnpj_id = c.id),
        'contas', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'nome', k.nome, 'banco', k.banco, 'logo_url', k.logo_url, 'ativo', k.ativo,
            'gateway', exists (select 1 from public.payment_gateway_connections g where g.conta_id = k.id and g.status = 'conectado')) order by k.nome)
          from public.fin_contas k where k.cnpj_id = c.id), '[]'::jsonb)
      ) order by c.prioridade, c.razao_social)
      from public.fin_cnpjs c join public.fin_cnpjs_movimento(p_empresa, v_ini, v_fim) m on m.cnpj_id = c.id
      where c.empresa_id = p_empresa), '[]'::jsonb)
  );
end $$;
