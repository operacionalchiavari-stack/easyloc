-- Comercial › Contas a receber: alterar a data de recebimento de uma parcela (28/11/2026).
-- Até N dias de diferença do vencimento original (Parâmetros › Comercial, padrão 15) o Comercial altera direto;
-- passou disso, vira um pedido que o Financeiro aprova ou recusa (Financeiro › A receber).
-- A data combinada vai para fin_receber.programado_para (igual ao "Alterar data" do Financeiro), com auditoria.

create table if not exists public.comercial_reagendamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  receber_id uuid not null references public.fin_receber(id) on delete cascade,
  data_anterior date,
  vencimento date not null,
  data_nova date not null,
  dias int not null,
  motivo text not null,
  status text not null default 'pendente' check (status in ('pendente','aprovado','recusado','cancelado')),
  solicitado_por uuid default auth.uid(),
  solicitado_nome text,
  solicitado_em timestamptz not null default now(),
  decidido_por uuid,
  decidido_nome text,
  decidido_em timestamptz,
  decisao_motivo text
);
create unique index if not exists comercial_reagendamentos_um_pendente on public.comercial_reagendamentos(receber_id) where status = 'pendente';
create index if not exists comercial_reagendamentos_empresa on public.comercial_reagendamentos(empresa_id, status);
alter table public.comercial_reagendamentos enable row level security;
drop policy if exists comercial_reagendamentos_ler on public.comercial_reagendamentos;
create policy comercial_reagendamentos_ler on public.comercial_reagendamentos for select to authenticated
  using (eh_membro_empresa(empresa_id) and (operacao_pode(empresa_id, 'comercial.pedidos.visualizar') or operacao_pode(empresa_id, 'financeiro.fluxo.visualizar')));
drop policy if exists seguranca_2fa on public.comercial_reagendamentos;
create policy seguranca_2fa on public.comercial_reagendamentos as restrictive for all to authenticated using (seguranca_2fa_ok());

create or replace function public.comercial_reagendar_dias(p_empresa uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select (config->>'dias_reagendar_recebimento')::int from comercial_prod_config where empresa_id = p_empresa), 15)
$$;

create or replace function public.comercial_reagendar_dias_salvar(p_empresa uuid, p_dias int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not eh_membro_empresa(p_empresa) or not seguranca_2fa_ok()
     or not operacao_pode(p_empresa, 'configuracoes.empresa.editar') then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_dias is null or p_dias < 0 or p_dias > 365 then raise exception 'Dias: de 0 a 365'; end if;
  insert into comercial_prod_config(empresa_id) values (p_empresa) on conflict do nothing;
  update comercial_prod_config set config = config || jsonb_build_object('dias_reagendar_recebimento', p_dias) where empresa_id = p_empresa;
end $$;

create or replace function public.comercial_reagendar_nome() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select nome from funcionarios_acesso where id = auth.uid()), (select nome from usuarios where id = auth.uid()),
                  (select email from auth.users where id = auth.uid()), 'Usuário')
$$;

-- aplica a nova data (sem conferir permissão: só as funções abaixo chamam)
create or replace function public.comercial_reagendar_aplicar_(p_empresa uuid, p_receber uuid, p_data date, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare anterior jsonb; novo jsonb;
begin
  select to_jsonb(r) into anterior from fin_receber r where id = p_receber and empresa_id = p_empresa for update;
  update fin_receber set programado_para = case when p_data = vencimento then null else p_data end, updated_at = now()
   where id = p_receber and empresa_id = p_empresa;
  select to_jsonb(r) into novo from fin_receber r where id = p_receber;
  perform fin_auditar(p_empresa, 'fin_receber', p_receber, 'reagendamento', anterior, novo, p_motivo);
end $$;

create or replace function public.comercial_reagendar_recebimento(p_empresa uuid, p_receber uuid, p_data date, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t fin_receber; lim int; dif int; hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_id uuid;
begin
  if auth.uid() is null or not seguranca_2fa_ok() or not eh_membro_empresa(p_empresa)
     or not operacao_pode(p_empresa, 'comercial.pedidos.editar') then
    raise exception 'Sem permissão para alterar a data' using errcode = '42501';
  end if;
  if p_data is null then raise exception 'Informe a nova data'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo ou o combinado com o cliente'; end if;
  select * into t from fin_receber where id = p_receber and empresa_id = p_empresa;
  if t.id is null then raise exception 'Parcela não encontrada'; end if;
  if t.status in ('recebido','cancelado') or coalesce(t.aberto, 0) <= 0 then raise exception 'Esta parcela não tem valor em aberto'; end if;
  if p_data < hoje then raise exception 'A nova data não pode ser no passado'; end if;
  if p_data = coalesce(t.programado_para, t.vencimento) then raise exception 'A parcela já está com esta data'; end if;
  lim := comercial_reagendar_dias(p_empresa);
  dif := abs(p_data - t.vencimento);
  -- um pedido novo substitui o que estava aguardando
  update comercial_reagendamentos set status = 'cancelado', decidido_em = now(), decidido_por = auth.uid(),
         decidido_nome = comercial_reagendar_nome(), decisao_motivo = 'Substituído por outro pedido de alteração'
   where receber_id = p_receber and status = 'pendente';
  if dif <= lim then
    perform comercial_reagendar_aplicar_(p_empresa, p_receber, p_data, 'Comercial: ' || trim(p_motivo));
    insert into comercial_reagendamentos(empresa_id, receber_id, data_anterior, vencimento, data_nova, dias, motivo, status,
           solicitado_nome, decidido_por, decidido_nome, decidido_em, decisao_motivo)
    values (p_empresa, p_receber, coalesce(t.programado_para, t.vencimento), t.vencimento, p_data, dif, trim(p_motivo), 'aprovado',
           comercial_reagendar_nome(), auth.uid(), comercial_reagendar_nome(), now(), 'Dentro do limite de ' || lim || ' dias');
    return jsonb_build_object('aplicado', true, 'dias', dif, 'limite', lim);
  end if;
  insert into comercial_reagendamentos(empresa_id, receber_id, data_anterior, vencimento, data_nova, dias, motivo, solicitado_nome)
  values (p_empresa, p_receber, coalesce(t.programado_para, t.vencimento), t.vencimento, p_data, dif, trim(p_motivo), comercial_reagendar_nome())
  returning id into v_id;
  return jsonb_build_object('aplicado', false, 'pendente', true, 'id', v_id, 'dias', dif, 'limite', lim);
end $$;

create or replace function public.comercial_reagendar_cancelar(p_empresa uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not seguranca_2fa_ok() or not eh_membro_empresa(p_empresa)
     or not operacao_pode(p_empresa, 'comercial.pedidos.editar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  update comercial_reagendamentos set status = 'cancelado', decidido_em = now(), decidido_por = auth.uid(),
         decidido_nome = comercial_reagendar_nome(), decisao_motivo = 'Pedido retirado pelo Comercial'
   where id = p_id and empresa_id = p_empresa and status = 'pendente';
  if not found then raise exception 'Este pedido de alteração já foi decidido'; end if;
end $$;

create or replace function public.fin_reagendamento_decidir(p_empresa uuid, p_id uuid, p_aprovar boolean, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare r comercial_reagendamentos; t fin_receber;
begin
  if not eh_membro_empresa(p_empresa) or not fin_pode(p_empresa, 'financeiro.contas_receber.editar') then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into r from comercial_reagendamentos where id = p_id and empresa_id = p_empresa for update;
  if r.id is null or r.status <> 'pendente' then raise exception 'Este pedido de alteração já foi decidido'; end if;
  if not p_aprovar and length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo da recusa'; end if;
  if p_aprovar then
    select * into t from fin_receber where id = r.receber_id;
    if t.status in ('recebido','cancelado') or coalesce(t.aberto, 0) <= 0 then raise exception 'Esta parcela não tem mais valor em aberto'; end if;
    perform comercial_reagendar_aplicar_(p_empresa, r.receber_id, r.data_nova,
      'Aprovado pelo Financeiro (pedido do Comercial: ' || r.motivo || ')' || coalesce(' · ' || nullif(trim(p_motivo), ''), ''));
  end if;
  update comercial_reagendamentos set status = case when p_aprovar then 'aprovado' else 'recusado' end,
         decidido_por = auth.uid(), decidido_nome = comercial_reagendar_nome(), decidido_em = now(), decisao_motivo = nullif(trim(coalesce(p_motivo, '')), '')
   where id = p_id;
end $$;

-- a lista do Comercial passa a trazer a data combinada, o pedido aguardando e o limite
do $$
declare f text;
begin
  f := pg_get_functiondef('public.comercial_contas_receber'::regproc);
  f := replace(f, 't.vencimento, t.valor, t.recebido, t.aberto,',
    't.vencimento, t.programado_para, comercial_reagendar_dias(p_empresa) reagendar_limite,
           (select jsonb_build_object(''id'', g.id, ''data_nova'', g.data_nova, ''motivo'', g.motivo, ''solicitado_nome'', g.solicitado_nome, ''solicitado_em'', g.solicitado_em)
              from comercial_reagendamentos g where g.receber_id = t.id and g.status = ''pendente'') reagendar_pendente,
           (select jsonb_build_object(''status'', g.status, ''data_nova'', g.data_nova, ''decidido_nome'', g.decidido_nome, ''decidido_em'', g.decidido_em, ''decisao_motivo'', g.decisao_motivo)
              from comercial_reagendamentos g where g.receber_id = t.id and g.status in (''aprovado'',''recusado'') order by g.decidido_em desc limit 1) reagendar_ultimo,
           t.valor, t.recebido, t.aberto,');
  if f not like '%reagendar_limite%' then raise exception 'comercial_contas_receber: trecho não encontrado'; end if;
  execute f;
end $$;

revoke all on function public.comercial_reagendar_dias(uuid), public.comercial_reagendar_nome(), public.comercial_reagendar_aplicar_(uuid, uuid, date, text) from public, anon, authenticated;
revoke all on function public.comercial_reagendar_dias_salvar(uuid, int), public.comercial_reagendar_recebimento(uuid, uuid, date, text),
  public.comercial_reagendar_cancelar(uuid, uuid), public.fin_reagendamento_decidir(uuid, uuid, boolean, text) from public, anon;
grant execute on function public.comercial_reagendar_dias_salvar(uuid, int), public.comercial_reagendar_recebimento(uuid, uuid, date, text),
  public.comercial_reagendar_cancelar(uuid, uuid), public.fin_reagendamento_decidir(uuid, uuid, boolean, text) to authenticated;
grant select on public.comercial_reagendamentos to authenticated;
notify pgrst, 'reload schema';

-- a tela de Parâmetros lê o limite
grant execute on function public.comercial_reagendar_dias(uuid) to authenticated;
