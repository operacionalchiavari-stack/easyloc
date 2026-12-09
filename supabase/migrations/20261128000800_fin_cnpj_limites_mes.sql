-- Limites por mês (28/11/2026): cada CNPJ pode ter mínimo e máximo diferentes em cada mês.
-- O limite de um mês = o último mês definido até ele; sem nenhum, os valores do cadastro do CNPJ (fin_cnpjs).
begin;

create table if not exists public.fin_cnpj_limites (
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  cnpj_id uuid not null references public.fin_cnpjs(id) on delete cascade,
  mes date not null check (mes = date_trunc('month', mes)::date),
  entrada_min numeric(14,2) not null default 0 check (entrada_min >= 0),
  entrada_max numeric(14,2) check (entrada_max is null or entrada_max >= entrada_min),
  saida_min numeric(14,2) not null default 0 check (saida_min >= 0),
  saida_max numeric(14,2) check (saida_max is null or saida_max >= saida_min),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid default auth.uid(),
  primary key (cnpj_id, mes)
);
create index if not exists fin_cnpj_limites_emp_idx on public.fin_cnpj_limites (empresa_id, mes);
alter table public.fin_cnpj_limites enable row level security;
drop policy if exists fin_ler on public.fin_cnpj_limites;
drop policy if exists seguranca_2fa on public.fin_cnpj_limites;
create policy fin_ler on public.fin_cnpj_limites for select using (eh_membro_empresa(empresa_id) and fin_pode(empresa_id, 'financeiro.fluxo.visualizar'));
create policy seguranca_2fa on public.fin_cnpj_limites as restrictive for all using ((select seguranca_2fa_ok())) with check ((select seguranca_2fa_ok()));
grant select on public.fin_cnpj_limites to authenticated;

-- Limite de um CNPJ num mês
create or replace function public.fin_cnpj_lim(p_cnpj uuid, p_mes date)
returns table (entrada_min numeric, entrada_max numeric, saida_min numeric, saida_max numeric, mes_ref date)
language sql stable security definer set search_path = public as $$
  select * from (
    select l.entrada_min, l.entrada_max, l.saida_min, l.saida_max, l.mes from fin_cnpj_limites l
     where l.cnpj_id = p_cnpj and l.mes <= date_trunc('month', p_mes)::date order by l.mes desc limit 1) a
  union all
  select c.entrada_min, c.entrada_max, c.saida_min, c.saida_max, null::date from fin_cnpjs c
   where c.id = p_cnpj and not exists (select 1 from fin_cnpj_limites l where l.cnpj_id = p_cnpj and l.mes <= date_trunc('month', p_mes)::date)
$$;
revoke all on function public.fin_cnpj_lim(uuid, date) from public, anon, authenticated;

-- Salvar os limites de vários CNPJs num mês. p_itens = [{cnpj_id, entrada_min, entrada_max, saida_min, saida_max}]
-- ou {cnpj_id, remover:true} para voltar a usar o mês anterior.
create or replace function public.fin_cnpj_limites_salvar(p_empresa uuid, p_mes date, p_itens jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v jsonb; v_mes date := date_trunc('month', p_mes)::date; c fin_cnpjs%rowtype;
  emn numeric; emx numeric; smn numeric; smx numeric;
begin
  if not (eh_membro_empresa(p_empresa) and fin_pode(p_empresa, 'financeiro.fluxo.editar')) then raise exception 'Sem permissão para editar o financeiro'; end if;
  for v in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    select * into c from fin_cnpjs where id = (v->>'cnpj_id')::uuid and empresa_id = p_empresa;
    if not found then raise exception 'CNPJ não encontrado'; end if;
    if coalesce((v->>'remover')::boolean, false) then
      delete from fin_cnpj_limites where cnpj_id = c.id and mes = v_mes;
      continue;
    end if;
    emn := coalesce(nullif(v->>'entrada_min','')::numeric, 0); emx := nullif(v->>'entrada_max','')::numeric;
    smn := coalesce(nullif(v->>'saida_min','')::numeric, 0); smx := nullif(v->>'saida_max','')::numeric;
    if emn < 0 or smn < 0 then raise exception '%: o mínimo não pode ser negativo', c.razao_social; end if;
    if emx is not null and emx < emn then raise exception '%: o máximo de entrada não pode ser menor que o mínimo', c.razao_social; end if;
    if smx is not null and smx < smn then raise exception '%: o máximo de saída não pode ser menor que o mínimo', c.razao_social; end if;
    insert into fin_cnpj_limites (empresa_id, cnpj_id, mes, entrada_min, entrada_max, saida_min, saida_max)
    values (p_empresa, c.id, v_mes, emn, emx, smn, smx)
    on conflict (cnpj_id, mes) do update set entrada_min = excluded.entrada_min, entrada_max = excluded.entrada_max,
      saida_min = excluded.saida_min, saida_max = excluded.saida_max, atualizado_em = now(), atualizado_por = auth.uid();
  end loop;
end $$;
revoke all on function public.fin_cnpj_limites_salvar(uuid, date, jsonb) from public, anon;
grant execute on function public.fin_cnpj_limites_salvar(uuid, date, jsonb) to authenticated;

-- As escolhas passam a usar o limite do mês
create or replace function public.fin_cnpj_cabe_pedido(p_cnpj uuid, p_pedido uuid, p_excluir_receber uuid default null)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare m record; v_max numeric;
begin
  for m in select date_trunc('month', greatest(coalesce(programado_para, vencimento), current_date))::date mes, sum(aberto) v
             from fin_receber where pedido_id = p_pedido and origem = 'pedido' and status <> 'cancelado' and aberto > 0.005 group by 1 loop
    select l.entrada_max into v_max from fin_cnpj_lim(p_cnpj, m.mes) l;
    if v_max is not null and fin_cnpj_feito(p_cnpj, 'entrada', m.mes, p_excluir_receber) + m.v > v_max + 0.005 then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function public.fin_cnpj_cabe_pedido(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.fin_cnpj_escolher_pedido_(p_empresa uuid, p_pedido uuid, p_valor numeric, p_excluir_cnpj uuid default null, p_excluir_receber uuid default null)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_inteiro boolean := fin_cnpj_regra(p_empresa, 'pedido_inteiro'); v_ultimo_r boolean := fin_cnpj_regra(p_empresa, 'cheios_ultimo');
  v_encher boolean := fin_cnpj_regra(p_empresa, 'encher_minimos'); v_gw boolean := fin_cnpj_regra(p_empresa, 'so_com_gateway');
  c record; l record; v_feito numeric; v_cabe boolean; v_primeiro uuid; v_ultimo uuid; v_menor uuid; v_menor_val numeric;
begin
  for c in select x.* from fin_cnpjs x where x.empresa_id = p_empresa and x.ativo and x.id is distinct from p_excluir_cnpj
             and exists (select 1 from fin_contas k where k.cnpj_id = x.id and k.ativo)
             and (not v_gw or fin_cnpj_tem_gateway(x.id)) order by x.prioridade, x.razao_social loop
    select * into l from fin_cnpj_lim(c.id, current_date);
    v_feito := fin_cnpj_feito(c.id, 'entrada', current_date, p_excluir_receber);
    v_cabe := case when v_inteiro and p_pedido is not null then fin_cnpj_cabe_pedido(c.id, p_pedido, p_excluir_receber)
                   else l.entrada_max is null or v_feito + p_valor <= l.entrada_max + 0.005 end;
    if v_encher and v_cabe and v_feito < coalesce(l.entrada_min, 0) then return c.id; end if;
    if v_cabe and v_primeiro is null then v_primeiro := c.id; end if;
    v_ultimo := c.id;
    if v_menor is null or v_feito + p_valor - coalesce(l.entrada_max, 0) < v_menor_val then v_menor := c.id; v_menor_val := v_feito + p_valor - coalesce(l.entrada_max, 0); end if;
  end loop;
  return coalesce(v_primeiro, case when v_ultimo_r then v_ultimo else v_menor end);
end $$;
revoke all on function public.fin_cnpj_escolher_pedido_(uuid, uuid, numeric, uuid, uuid) from public, anon, authenticated;

create or replace function public.fin_cnpj_previsto_(p_receber uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r fin_receber%rowtype; v_proprio uuid; v_preso uuid; v_cnpj uuid; v_max numeric; v_origem uuid;
begin
  select * into r from fin_receber where id = p_receber;
  if not found or r.pedido_id is null then return null; end if;
  if not exists (select 1 from fin_cnpjs x where x.empresa_id = r.empresa_id and x.ativo and exists (select 1 from fin_contas k where k.cnpj_id = x.id and k.ativo)) then return null; end if;
  select pc.cnpj_id into v_proprio from fin_pedido_cnpj pc join fin_cnpjs x on x.id = pc.cnpj_id and x.ativo where pc.pedido_id = r.pedido_id;
  v_preso := v_proprio;
  if v_preso is null and fin_cnpj_regra(r.empresa_id, 'extra_mesmo_cnpj') then
    select pedido_origem_id into v_origem from separacoes_pedidos where id = r.pedido_id;
    if v_origem is not null then
      select pc.cnpj_id into v_preso from fin_pedido_cnpj pc join fin_cnpjs x on x.id = pc.cnpj_id and x.ativo where pc.pedido_id = v_origem;
    end if;
  end if;
  if v_preso is not null then
    select l.entrada_max into v_max from fin_cnpj_lim(v_preso, current_date) l;
    if fin_cnpj_regra(r.empresa_id, 'passar_maximo') or v_max is null
       or fin_cnpj_feito(v_preso, 'entrada', current_date, r.id) + r.aberto <= v_max + 0.005 then
      return jsonb_build_object('cnpj_id', v_preso, 'conta_id', fin_cnpj_conta(v_preso), 'preso', v_proprio is not null, 'so_esta', false);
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

do $$
declare d text;
begin
  d := pg_get_functiondef('public.fin_cnpj_escolher_(uuid,text,numeric,date,jsonb)'::regprocedure);
  d := replace(d, 'then c.saida_min else c.entrada_min end mn', 'then l.saida_min else l.entrada_min end mn');
  d := replace(d, 'then c.saida_max else c.entrada_max end mx', 'then l.saida_max else l.entrada_max end mx');
  d := replace(d, 'join public.fin_cnpjs_movimento(p_empresa, v_ini, v_fim) m on m.cnpj_id = c.id
    where', 'join public.fin_cnpjs_movimento(p_empresa, v_ini, v_fim) m on m.cnpj_id = c.id
    cross join lateral public.fin_cnpj_lim(c.id, v_ini) l
    where');
  if position('fin_cnpj_lim' in d) = 0 or position('l.saida_max' in d) = 0 then raise exception 'escolher_ não alterado'; end if;
  execute d;

  d := pg_get_functiondef('public.fin_cnpjs_painel(uuid,date)'::regprocedure);
  d := replace(d, '''entrada_min'', c.entrada_min, ''entrada_max'', c.entrada_max, ''saida_min'', c.saida_min, ''saida_max'', c.saida_max,',
                  '''entrada_min'', l.entrada_min, ''entrada_max'', l.entrada_max, ''saida_min'', l.saida_min, ''saida_max'', l.saida_max,
        ''limite_mes'', l.mes_ref, ''limite_proprio'', coalesce(l.mes_ref = v_ini, false),');
  d := replace(d, 'join public.fin_cnpjs_movimento(p_empresa, v_ini, v_fim) m on m.cnpj_id = c.id
      where', 'join public.fin_cnpjs_movimento(p_empresa, v_ini, v_fim) m on m.cnpj_id = c.id
      cross join lateral public.fin_cnpj_lim(c.id, v_ini) l
      where');
  if position('fin_cnpj_lim' in d) = 0 or position('limite_proprio' in d) = 0 then raise exception 'painel não alterado'; end if;
  execute d;
end $$;

commit;
