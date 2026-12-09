-- Aba CNPJs › Regras (28/11/2026): mais 4 regras Sim/Não. O padrão de cada uma mantém o jeito que já funcionava,
-- menos "só CNPJ com gateway", que passa a valer (CNPJ sem gateway não consegue receber PIX pelo link).
begin;

alter table public.fin_cnpj_regras
  add column if not exists encher_minimos boolean not null default true,   -- primeiro levar todos ao mínimo (não = seguir a prioridade até o máximo de cada um)
  add column if not exists contar_qr boolean not null default true,        -- QR em aberto conta no mês do CNPJ
  add column if not exists extra_mesmo_cnpj boolean not null default true, -- pedido extra vai para o CNPJ do pedido principal
  add column if not exists so_com_gateway boolean not null default true;   -- só escolher CNPJ cuja conta tem gateway conectado

create or replace function public.fin_cnpj_regra(p_empresa uuid, p_regra text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (to_jsonb(r) ->> p_regra)::boolean from public.fin_cnpj_regras r where r.empresa_id = p_empresa),
                  p_regra not in ('escolher_na_reserva'));
$$;
revoke all on function public.fin_cnpj_regra(uuid, text) from public, anon, authenticated;

-- O CNPJ tem uma conta ativa com gateway conectado?
create or replace function public.fin_cnpj_tem_gateway(p_cnpj uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from fin_contas k where k.cnpj_id = p_cnpj and k.ativo and fin_conta_conexao(k.id) is not null);
$$;
revoke all on function public.fin_cnpj_tem_gateway(uuid) from public, anon, authenticated;

create or replace function public.fin_cnpj_feito(p_cnpj uuid, p_direcao text, p_data date, p_excluir_receber uuid default null)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare c fin_cnpjs%rowtype; v_ini date := date_trunc('month', p_data)::date; v_fim date := (date_trunc('month', p_data) + interval '1 month - 1 day')::date; v numeric;
begin
  select * into c from fin_cnpjs where id = p_cnpj;
  select case when p_direcao = 'saida' then m.saiu else m.entrou end into v from fin_cnpjs_movimento(c.empresa_id, v_ini, v_fim) m where m.cnpj_id = p_cnpj;
  if p_direcao = 'entrada' and current_date between v_ini and v_fim and fin_cnpj_regra(c.empresa_id, 'contar_qr') then
    v := coalesce(v, 0) + fin_cnpj_reservado(p_cnpj, p_excluir_receber);
  end if;
  return coalesce(v, 0);
end $$;
revoke all on function public.fin_cnpj_feito(uuid, text, date, uuid) from public, anon, authenticated;

create or replace function public.fin_cnpj_escolher_pedido_(p_empresa uuid, p_pedido uuid, p_valor numeric, p_excluir_cnpj uuid default null, p_excluir_receber uuid default null)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_inteiro boolean := fin_cnpj_regra(p_empresa, 'pedido_inteiro'); v_ultimo_r boolean := fin_cnpj_regra(p_empresa, 'cheios_ultimo');
  v_encher boolean := fin_cnpj_regra(p_empresa, 'encher_minimos'); v_gw boolean := fin_cnpj_regra(p_empresa, 'so_com_gateway');
  c record; v_feito numeric; v_cabe boolean; v_primeiro uuid; v_ultimo uuid; v_menor uuid; v_menor_val numeric;
begin
  for c in select x.* from fin_cnpjs x where x.empresa_id = p_empresa and x.ativo and x.id is distinct from p_excluir_cnpj
             and exists (select 1 from fin_contas k where k.cnpj_id = x.id and k.ativo)
             and (not v_gw or fin_cnpj_tem_gateway(x.id)) order by x.prioridade, x.razao_social loop
    v_feito := fin_cnpj_feito(c.id, 'entrada', current_date, p_excluir_receber);
    v_cabe := case when v_inteiro and p_pedido is not null then fin_cnpj_cabe_pedido(c.id, p_pedido, p_excluir_receber)
                   else c.entrada_max is null or v_feito + p_valor <= c.entrada_max + 0.005 end;
    if v_encher and v_cabe and v_feito < c.entrada_min then return c.id; end if;
    if v_cabe and v_primeiro is null then v_primeiro := c.id; end if;
    v_ultimo := c.id;
    if v_menor is null or v_feito + p_valor - coalesce(c.entrada_max, 0) < v_menor_val then v_menor := c.id; v_menor_val := v_feito + p_valor - coalesce(c.entrada_max, 0); end if;
  end loop;
  return coalesce(v_primeiro, case when v_ultimo_r then v_ultimo else v_menor end);
end $$;
revoke all on function public.fin_cnpj_escolher_pedido_(uuid, uuid, numeric, uuid, uuid) from public, anon, authenticated;

-- Pedido extra (regra): sem CNPJ próprio, usa o do pedido principal (e grava ao gerar o pagamento)
create or replace function public.fin_cnpj_previsto_(p_receber uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r fin_receber%rowtype; v_proprio uuid; v_preso uuid; v_cnpj uuid; c fin_cnpjs%rowtype; v_origem uuid;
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
    select * into c from fin_cnpjs where id = v_preso;
    if fin_cnpj_regra(r.empresa_id, 'passar_maximo') or c.entrada_max is null
       or fin_cnpj_feito(v_preso, 'entrada', current_date, r.id) + r.aberto <= c.entrada_max + 0.005 then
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
  -- escolha genérica (painel de outro mês, saídas): "encher os mínimos" e "só com gateway" (só para entrada)
  d := pg_get_functiondef('public.fin_cnpj_escolher_(uuid,text,numeric,date,jsonb)'::regprocedure);
  d := replace(d, 'and exists (select 1 from public.fin_contas k where k.cnpj_id = c.id and k.ativo)',
                  'and exists (select 1 from public.fin_contas k where k.cnpj_id = c.id and k.ativo)
      and (p_direcao = ''saida'' or not public.fin_cnpj_regra(p_empresa, ''so_com_gateway'') or public.fin_cnpj_tem_gateway(c.id))');
  d := replace(d, 'from base where feito < mn and', 'from base where public.fin_cnpj_regra(p_empresa, ''encher_minimos'') and feito < mn and');
  if position('encher_minimos' in d) = 0 or position('so_com_gateway' in d) = 0 then raise exception 'escolher_ não alterado'; end if;
  execute d;

  d := pg_get_functiondef('public.fin_cnpjs_painel(uuid,date)'::regprocedure);
  d := replace(d, '''cheios_ultimo'', true, ''cartao_bruto'', true)', '''cheios_ultimo'', true, ''cartao_bruto'', true, ''encher_minimos'', true, ''contar_qr'', true, ''extra_mesmo_cnpj'', true, ''so_com_gateway'', true)');
  if position('so_com_gateway' in d) = 0 then raise exception 'painel não alterado'; end if;
  execute d;
end $$;

create or replace function public.fin_cnpj_regras_salvar(p_empresa uuid, p_regras jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (eh_membro_empresa(p_empresa) and fin_pode(p_empresa, 'financeiro.fluxo.editar')) then raise exception 'Sem permissão para editar o financeiro'; end if;
  insert into public.fin_cnpj_regras as r (empresa_id, pedido_inteiro, passar_maximo, escolher_na_reserva, cheios_ultimo, cartao_bruto,
    encher_minimos, contar_qr, extra_mesmo_cnpj, so_com_gateway)
  values (p_empresa, coalesce((p_regras->>'pedido_inteiro')::boolean, true), coalesce((p_regras->>'passar_maximo')::boolean, true),
    coalesce((p_regras->>'escolher_na_reserva')::boolean, false), coalesce((p_regras->>'cheios_ultimo')::boolean, true), coalesce((p_regras->>'cartao_bruto')::boolean, true),
    coalesce((p_regras->>'encher_minimos')::boolean, true), coalesce((p_regras->>'contar_qr')::boolean, true),
    coalesce((p_regras->>'extra_mesmo_cnpj')::boolean, true), coalesce((p_regras->>'so_com_gateway')::boolean, true))
  on conflict (empresa_id) do update set pedido_inteiro = excluded.pedido_inteiro, passar_maximo = excluded.passar_maximo,
    escolher_na_reserva = excluded.escolher_na_reserva, cheios_ultimo = excluded.cheios_ultimo, cartao_bruto = excluded.cartao_bruto,
    encher_minimos = excluded.encher_minimos, contar_qr = excluded.contar_qr, extra_mesmo_cnpj = excluded.extra_mesmo_cnpj,
    so_com_gateway = excluded.so_com_gateway, updated_at = now();
end $$;
revoke all on function public.fin_cnpj_regras_salvar(uuid, jsonb) from public, anon;
grant execute on function public.fin_cnpj_regras_salvar(uuid, jsonb) to authenticated;

commit;
