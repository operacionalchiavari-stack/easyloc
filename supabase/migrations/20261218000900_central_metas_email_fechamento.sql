-- E-mail automático do fechamento do mês da Central de Metas (18/12/2026).
-- Parâmetros › E-mails › "Fechamento do mês (Central de Metas)": liga/desliga e os e-mails que recebem.
-- Ao gravar um fechamento (central_fechamentos), o banco chama a Edge Function central-metas-email, que manda o resumo
-- pela conexão de e-mail da empresa. O registro do envio fica em fin_relatorios_envios (tipo metas_fechamento,
-- referência = id do fechamento), que impede mandar o mesmo fechamento duas vezes.

create table if not exists public.central_email_config (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  ativo boolean not null default false,
  emails text[] not null default '{}',
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid
);
alter table public.central_email_config enable row level security;
revoke all on public.central_email_config from anon, authenticated;

create or replace function public.central_email_pode(p_empresa uuid, p_editar boolean) returns boolean
language sql stable security definer set search_path=public as $$
  select coalesce(operacao_pode(p_empresa, 'configuracoes.empresa.editar'), false)
      or coalesce(operacao_pode(p_empresa, case when p_editar then 'rh.colaboradores.editar' else 'rh.colaboradores.visualizar' end), false);
$$;
revoke all on function public.central_email_pode(uuid, boolean) from public, anon;

create or replace function public.central_email_config_ler(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare c central_email_config; u record;
begin
  if not central_email_pode(p_empresa, false) then raise exception 'Sem acesso' using errcode='42501'; end if;
  select * into c from central_email_config where empresa_id=p_empresa;
  select e.referencia, e.status, e.erro, e.criado_em, e.para into u from fin_relatorios_envios e
   where e.empresa_id=p_empresa and e.tipo='metas_fechamento' order by e.criado_em desc limit 1;
  return jsonb_build_object('ativo', coalesce(c.ativo,false), 'emails', to_jsonb(coalesce(c.emails,'{}'::text[])),
    'pode_editar', central_email_pode(p_empresa, true),
    'ultimo', case when u.referencia is null then null else jsonb_build_object('fechamento', u.referencia, 'status', u.status, 'erro', u.erro, 'em', u.criado_em, 'para', to_jsonb(u.para)) end);
end $$;

create or replace function public.central_email_config_salvar(p_empresa uuid, p_ativo boolean, p_emails text[]) returns void
language plpgsql security definer set search_path=public as $$
declare e text; lista text[] := '{}';
begin
  if not central_email_pode(p_empresa, true) then raise exception 'Sem permissão para mudar este e-mail' using errcode='42501'; end if;
  foreach e in array coalesce(p_emails,'{}'::text[]) loop
    e := lower(btrim(e));
    if e = '' then continue; end if;
    if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail inválido: %', e; end if;
    if not e = any(lista) then lista := lista || e; end if;
  end loop;
  if p_ativo and cardinality(lista) = 0 then raise exception 'Coloque pelo menos um e-mail para ligar o envio.'; end if;
  insert into central_email_config(empresa_id, ativo, emails, atualizado_em, atualizado_por)
  values (p_empresa, coalesce(p_ativo,false), lista, now(), auth.uid())
  on conflict (empresa_id) do update set ativo=excluded.ativo, emails=excluded.emails, atualizado_em=now(), atualizado_por=auth.uid();
end $$;
revoke all on function public.central_email_config_ler(uuid), public.central_email_config_salvar(uuid, boolean, text[]) from public, anon;
grant execute on function public.central_email_config_ler(uuid), public.central_email_config_salvar(uuid, boolean, text[]) to authenticated;

-- No fechamento: chama a função de e-mail (só se estiver ligado e com e-mails). Nunca impede gravar o fechamento.
create or replace function public.central_email_fechamento_trg() returns trigger
language plpgsql security definer set search_path=public as $$
declare c app_push_config; cfg central_email_config;
begin
  select * into cfg from central_email_config where empresa_id=new.empresa_id;
  if not coalesce(cfg.ativo,false) or cardinality(cfg.emails) = 0 then return new; end if;
  select * into c from app_push_config where id = 1;
  if c.url is null then return new; end if;
  perform net.http_post(url := replace(c.url, '/app-push', '/central-metas-email'),
    body := jsonb_build_object('action','fechamento','empresa_id',new.empresa_id,'fechamento_id',new.id),
    headers := jsonb_build_object('Content-Type','application/json','x-app-push-segredo',c.segredo));
  return new;
exception when others then raise warning 'central_email_fechamento: %', sqlerrm; return new;
end $$;
drop trigger if exists central_email_fechamento on public.central_fechamentos;
create trigger central_email_fechamento after insert on public.central_fechamentos
  for each row execute function public.central_email_fechamento_trg();
