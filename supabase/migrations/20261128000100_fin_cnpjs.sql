-- Financeiro › CNPJs (28/11/2026, etapa 1): cadastro dos CNPJs da empresa com prioridade, mínimo e máximo mensal de
-- entrada e de saída, as contas de cada um (fin_contas.cnpj_id) e as regras Sim/Não que o financeiro escolhe.
-- Meta = o que entrou (ou saiu) no caixa no mês: baixas não estornadas nas contas do CNPJ, pela data da baixa.

create table if not exists public.fin_cnpjs (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  razao_social text not null check (btrim(razao_social) <> ''),
  cnpj text not null check (cnpj ~ '^[0-9]{14}$'),
  prioridade int not null default 1,
  entrada_min numeric(14,2) not null default 0 check (entrada_min >= 0),
  entrada_max numeric(14,2) check (entrada_max is null or entrada_max >= 0),
  saida_min numeric(14,2) not null default 0 check (saida_min >= 0),
  saida_max numeric(14,2) check (saida_max is null or saida_max >= 0),
  ativo boolean not null default true,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, cnpj),
  check (entrada_max is null or entrada_max >= entrada_min),
  check (saida_max is null or saida_max >= saida_min)
);
create index if not exists fin_cnpjs_empresa_idx on public.fin_cnpjs (empresa_id, prioridade);

alter table public.fin_contas add column if not exists cnpj_id uuid references public.fin_cnpjs(id) on delete set null;
create index if not exists fin_contas_cnpj_idx on public.fin_contas (cnpj_id);

-- Regras Sim/Não (uma linha por empresa; sem linha = padrões abaixo)
create table if not exists public.fin_cnpj_regras (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  pedido_inteiro boolean not null default true,       -- escolher olhando o pedido inteiro (parcela a parcela no mês)
  passar_maximo boolean not null default true,        -- parcela seguinte vai para o CNPJ do pedido mesmo passando do teto
  escolher_na_reserva boolean not null default false, -- CNPJ escolhido quando o pedido vira Reservado
  cheios_ultimo boolean not null default true,        -- todos no teto: vai para o último (não = o que passou menos)
  cartao_bruto boolean not null default true,         -- cartão conta o valor bruto (não = líquido, sem a taxa)
  updated_at timestamptz not null default now()
);

alter table public.fin_cnpjs enable row level security;
alter table public.fin_cnpj_regras enable row level security;
do $$
declare t text;
begin
  foreach t in array array['fin_cnpjs','fin_cnpj_regras'] loop
    execute format('drop policy if exists fin_ler on public.%I', t);
    execute format('drop policy if exists fin_gravar on public.%I', t);
    execute format('drop policy if exists seguranca_2fa on public.%I', t);
    execute format('create policy fin_ler on public.%I for select using (eh_membro_empresa(empresa_id) and fin_pode(empresa_id, ''financeiro.fluxo.visualizar''))', t);
    execute format('create policy fin_gravar on public.%I for all using (eh_membro_empresa(empresa_id) and fin_pode(empresa_id, ''financeiro.fluxo.editar'')) with check (eh_membro_empresa(empresa_id) and fin_pode(empresa_id, ''financeiro.fluxo.editar''))', t);
    execute format('create policy seguranca_2fa on public.%I as restrictive for all using ((select seguranca_2fa_ok())) with check ((select seguranca_2fa_ok()))', t);
  end loop;
end $$;
grant select, insert, update, delete on public.fin_cnpjs, public.fin_cnpj_regras to authenticated;

create or replace function public.fin_cnpjs_tocar() returns trigger language plpgsql as $$
begin new.updated_at := now(); if tg_table_name = 'fin_cnpjs' then new.cnpj := regexp_replace(new.cnpj, '\D', '', 'g'); end if; return new; end $$;
drop trigger if exists fin_cnpjs_tocar on public.fin_cnpjs;
create trigger fin_cnpjs_tocar before insert or update on public.fin_cnpjs for each row execute function public.fin_cnpjs_tocar();
drop trigger if exists fin_cnpj_regras_tocar on public.fin_cnpj_regras;
create trigger fin_cnpj_regras_tocar before insert or update on public.fin_cnpj_regras for each row execute function public.fin_cnpjs_tocar();

-- conta só pode ser ligada a um CNPJ da mesma empresa
create or replace function public.fin_contas_cnpj_check() returns trigger language plpgsql as $$
begin
  if new.cnpj_id is not null and not exists (select 1 from public.fin_cnpjs c where c.id = new.cnpj_id and c.empresa_id = new.empresa_id) then
    raise exception 'CNPJ de outra empresa';
  end if;
  return new;
end $$;
drop trigger if exists fin_contas_cnpj_check on public.fin_contas;
create trigger fin_contas_cnpj_check before insert or update of cnpj_id on public.fin_contas for each row execute function public.fin_contas_cnpj_check();

-- Quanto entrou / saiu no mês em cada CNPJ (pelas contas ligadas)
create or replace function public.fin_cnpjs_movimento(p_empresa uuid, p_ini date, p_fim date)
returns table (cnpj_id uuid, entrou numeric, saiu numeric)
language sql stable security definer set search_path = public as $$
  with r as (select coalesce((select cartao_bruto from public.fin_cnpj_regras where empresa_id = p_empresa), true) bruto)
  select c.id,
    coalesce(sum(case when b.tipo = 'receber' then coalesce(b.liquido, b.valor)
      + case when (select bruto from r) and lower(coalesce(b.forma,'')) like 'cart%' then coalesce(b.tarifa,0) else 0 end end), 0),
    coalesce(sum(case when b.tipo = 'pagar' then coalesce(b.liquido, b.valor) end), 0)
  from public.fin_cnpjs c
  left join public.fin_contas k on k.cnpj_id = c.id and k.empresa_id = p_empresa
  left join public.fin_baixas b on b.conta_id = k.id and b.empresa_id = p_empresa and b.estornado_em is null and b.data between p_ini and p_fim
  where c.empresa_id = p_empresa
  group by c.id;
$$;
revoke all on function public.fin_cnpjs_movimento(uuid, date, date) from public, anon, authenticated;

-- Qual CNPJ recebe (p_direcao 'entrada') ou paga ('saida') um valor no mês da data:
-- 1) o primeiro (prioridade) ainda abaixo do mínimo, se o valor couber no máximo;
-- 2) senão o primeiro em que o valor cabe no máximo (sem máximo = sempre cabe);
-- 3) todos no teto: o último (regra "cheios_ultimo") ou o que passaria menos do máximo.
-- p_extra soma reservas que ainda não viraram baixa (jsonb {cnpj_id: valor}), usado nas próximas etapas.
create or replace function public.fin_cnpj_escolher_(p_empresa uuid, p_direcao text, p_valor numeric, p_data date, p_extra jsonb default '{}'::jsonb)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare
  v_ini date := date_trunc('month', coalesce(p_data, current_date))::date;
  v_fim date := (date_trunc('month', coalesce(p_data, current_date)) + interval '1 month - 1 day')::date;
  v_ultimo boolean := coalesce((select cheios_ultimo from public.fin_cnpj_regras where empresa_id = p_empresa), true);
  v_id uuid;
begin
  with base as (
    select c.id, c.prioridade, c.razao_social,
      case when p_direcao = 'saida' then c.saida_min else c.entrada_min end mn,
      case when p_direcao = 'saida' then c.saida_max else c.entrada_max end mx,
      (case when p_direcao = 'saida' then m.saiu else m.entrou end) + coalesce((p_extra ->> c.id::text)::numeric, 0) feito
    from public.fin_cnpjs c
    join public.fin_cnpjs_movimento(p_empresa, v_ini, v_fim) m on m.cnpj_id = c.id
    where c.empresa_id = p_empresa and c.ativo
      and exists (select 1 from public.fin_contas k where k.cnpj_id = c.id and k.ativo)
  )
  select id into v_id from (
    select id, 1 etapa, prioridade, razao_social, 0::numeric passa from base where feito < mn and (mx is null or feito + p_valor <= mx)
    union all
    select id, 2, prioridade, razao_social, 0 from base where mx is null or feito + p_valor <= mx
    union all
    select id, 3, case when v_ultimo then -prioridade else 0 end, razao_social, case when v_ultimo then 0 else feito + p_valor - mx end from base
  ) x order by etapa, passa, prioridade, razao_social limit 1;
  return v_id;
end $$;
revoke all on function public.fin_cnpj_escolher_(uuid, text, numeric, date, jsonb) from public, anon, authenticated;

-- Painel da aba CNPJs
create or replace function public.fin_cnpjs_painel(p_empresa uuid, p_mes date default current_date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_ini date := date_trunc('month', coalesce(p_mes, current_date))::date;
  v_fim date := (date_trunc('month', coalesce(p_mes, current_date)) + interval '1 month - 1 day')::date;
  v_ref date := case when current_date between v_ini and v_fim then current_date else v_ini end;
begin
  if not (eh_membro_empresa(p_empresa) and fin_pode(p_empresa, 'financeiro.fluxo.visualizar')) then
    raise exception 'Sem acesso ao financeiro';
  end if;
  return jsonb_build_object(
    'inicio', v_ini, 'fim', v_fim,
    'regras', coalesce((select to_jsonb(r) - 'empresa_id' from public.fin_cnpj_regras r where r.empresa_id = p_empresa),
      jsonb_build_object('pedido_inteiro', true, 'passar_maximo', true, 'escolher_na_reserva', false, 'cheios_ultimo', true, 'cartao_bruto', true)),
    'recebendo_agora', public.fin_cnpj_escolher_(p_empresa, 'entrada', 0.01, v_ref),
    'pagando_agora', public.fin_cnpj_escolher_(p_empresa, 'saida', 0.01, v_ref),
    'cnpjs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'razao_social', c.razao_social, 'cnpj', c.cnpj, 'prioridade', c.prioridade, 'ativo', c.ativo,
        'entrada_min', c.entrada_min, 'entrada_max', c.entrada_max, 'saida_min', c.saida_min, 'saida_max', c.saida_max,
        'observacoes', c.observacoes, 'entrou', m.entrou, 'saiu', m.saiu,
        'contas', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'nome', k.nome, 'banco', k.banco, 'logo_url', k.logo_url, 'ativo', k.ativo) order by k.nome)
          from public.fin_contas k where k.cnpj_id = c.id), '[]'::jsonb)
      ) order by c.prioridade, c.razao_social)
      from public.fin_cnpjs c join public.fin_cnpjs_movimento(p_empresa, v_ini, v_fim) m on m.cnpj_id = c.id
      where c.empresa_id = p_empresa), '[]'::jsonb)
  );
end $$;
revoke all on function public.fin_cnpjs_painel(uuid, date) from public, anon;
grant execute on function public.fin_cnpjs_painel(uuid, date) to authenticated;

-- Salvar um CNPJ com a conta (uma por ora) e reordenar prioridades
create or replace function public.fin_cnpj_salvar(p_empresa uuid, p_id uuid, p_dados jsonb, p_contas uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_id; v_doc text := regexp_replace(coalesce(p_dados->>'cnpj',''), '\D', '', 'g');
begin
  if not (eh_membro_empresa(p_empresa) and fin_pode(p_empresa, 'financeiro.fluxo.editar')) then raise exception 'Sem permissão para editar o financeiro'; end if;
  if btrim(coalesce(p_dados->>'razao_social','')) = '' then raise exception 'Informe a razão social'; end if;
  if v_doc !~ '^[0-9]{14}$' then raise exception 'CNPJ inválido'; end if;
  if exists (select 1 from public.fin_cnpjs where empresa_id = p_empresa and cnpj = v_doc and id is distinct from v_id) then raise exception 'Esse CNPJ já está cadastrado'; end if;
  if v_id is null then
    insert into public.fin_cnpjs (empresa_id, razao_social, cnpj, prioridade, entrada_min, entrada_max, saida_min, saida_max, ativo, observacoes)
    values (p_empresa, btrim(p_dados->>'razao_social'), v_doc,
      coalesce((select max(prioridade) + 1 from public.fin_cnpjs where empresa_id = p_empresa), 1),
      coalesce(nullif(p_dados->>'entrada_min','')::numeric, 0), nullif(p_dados->>'entrada_max','')::numeric,
      coalesce(nullif(p_dados->>'saida_min','')::numeric, 0), nullif(p_dados->>'saida_max','')::numeric,
      coalesce((p_dados->>'ativo')::boolean, true), nullif(btrim(coalesce(p_dados->>'observacoes','')), ''))
    returning id into v_id;
  else
    update public.fin_cnpjs set razao_social = btrim(p_dados->>'razao_social'), cnpj = v_doc,
      entrada_min = coalesce(nullif(p_dados->>'entrada_min','')::numeric, 0), entrada_max = nullif(p_dados->>'entrada_max','')::numeric,
      saida_min = coalesce(nullif(p_dados->>'saida_min','')::numeric, 0), saida_max = nullif(p_dados->>'saida_max','')::numeric,
      ativo = coalesce((p_dados->>'ativo')::boolean, true), observacoes = nullif(btrim(coalesce(p_dados->>'observacoes','')), '')
    where id = v_id and empresa_id = p_empresa;
    if not found then raise exception 'CNPJ não encontrado'; end if;
  end if;
  if p_contas is not null then
    if exists (select 1 from public.fin_contas where id = any(p_contas) and (empresa_id <> p_empresa or tipo = 'caixa')) then
      raise exception 'Conta inválida para um CNPJ';
    end if;
    update public.fin_contas set cnpj_id = null where empresa_id = p_empresa and cnpj_id = v_id and not (id = any(p_contas));
    update public.fin_contas set cnpj_id = v_id where empresa_id = p_empresa and id = any(p_contas);
  end if;
  return v_id;
end $$;
revoke all on function public.fin_cnpj_salvar(uuid, uuid, jsonb, uuid[]) from public, anon;
grant execute on function public.fin_cnpj_salvar(uuid, uuid, jsonb, uuid[]) to authenticated;

create or replace function public.fin_cnpj_ordenar(p_empresa uuid, p_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (eh_membro_empresa(p_empresa) and fin_pode(p_empresa, 'financeiro.fluxo.editar')) then raise exception 'Sem permissão para editar o financeiro'; end if;
  update public.fin_cnpjs c set prioridade = x.n
  from unnest(p_ids) with ordinality x(id, n) where c.id = x.id and c.empresa_id = p_empresa;
end $$;
revoke all on function public.fin_cnpj_ordenar(uuid, uuid[]) from public, anon;
grant execute on function public.fin_cnpj_ordenar(uuid, uuid[]) to authenticated;

create or replace function public.fin_cnpj_regras_salvar(p_empresa uuid, p_regras jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (eh_membro_empresa(p_empresa) and fin_pode(p_empresa, 'financeiro.fluxo.editar')) then raise exception 'Sem permissão para editar o financeiro'; end if;
  insert into public.fin_cnpj_regras as r (empresa_id, pedido_inteiro, passar_maximo, escolher_na_reserva, cheios_ultimo, cartao_bruto)
  values (p_empresa, coalesce((p_regras->>'pedido_inteiro')::boolean, true), coalesce((p_regras->>'passar_maximo')::boolean, true),
    coalesce((p_regras->>'escolher_na_reserva')::boolean, false), coalesce((p_regras->>'cheios_ultimo')::boolean, true), coalesce((p_regras->>'cartao_bruto')::boolean, true))
  on conflict (empresa_id) do update set pedido_inteiro = excluded.pedido_inteiro, passar_maximo = excluded.passar_maximo,
    escolher_na_reserva = excluded.escolher_na_reserva, cheios_ultimo = excluded.cheios_ultimo, cartao_bruto = excluded.cartao_bruto;
end $$;
revoke all on function public.fin_cnpj_regras_salvar(uuid, jsonb) from public, anon;
grant execute on function public.fin_cnpj_regras_salvar(uuid, jsonb) to authenticated;
