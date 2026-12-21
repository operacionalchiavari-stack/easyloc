-- Um pedido só pode ser aberto por uma pessoa de cada vez (21/12/2026).
-- Vale para a conferência da Importação de pedidos (recurso 'importacao') e para os pedidos abertos pela
-- Central de Pedidos (recurso 'pedido'; projeto do catálogo aberto na tela do pedido = 'projeto').
-- A trava vale enquanto a tela manda sinal (a cada 30 s; sem sinal há 2 min = liberada) e enquanto a pessoa
-- mexe (30 min sem mexer = liberada). Ninguém toma o pedido de quem está com ele.
begin;

create table if not exists public.edicao_travas (
  recurso text not null check (recurso in ('importacao','pedido','projeto')),
  registro_id uuid not null,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  usuario_id uuid not null,
  nome text not null default '',
  aberto_em timestamptz not null default now(),
  visto_em timestamptz not null default now(),
  mexido_em timestamptz not null default now(),
  primary key (recurso, registro_id)
);
create index if not exists edicao_travas_empresa on public.edicao_travas (empresa_id, recurso);

alter table public.edicao_travas enable row level security;
drop policy if exists edicao_travas_ler on public.edicao_travas;
create policy edicao_travas_ler on public.edicao_travas for select to authenticated using (public.eh_membro_empresa(empresa_id));
drop policy if exists seguranca_2fa on public.edicao_travas;
create policy seguranca_2fa on public.edicao_travas as restrictive for all to authenticated using ((select seguranca_2fa_ok()));
revoke insert, update, delete on public.edicao_travas from anon, authenticated;

create or replace function public.edicao_trava_ativa(t public.edicao_travas) returns boolean
language sql stable set search_path=public as $$
  select t.visto_em > now() - interval '2 minutes' and t.mexido_em > now() - interval '30 minutes';
$$;

create or replace function public.edicao_trava_nome(p_empresa uuid, p_usuario uuid) returns text
language sql stable security definer set search_path=public as $$
  select coalesce(
    (select nullif(btrim(f.nome),'') from funcionarios_acesso f where f.id=p_usuario and f.empresa_id=p_empresa limit 1),
    (select nullif(btrim(u.nome),'') from usuarios u where u.id=p_usuario limit 1),
    (select split_part(a.email,'@',1) from auth.users a where a.id=p_usuario),
    'Outra pessoa');
$$;
revoke all on function public.edicao_trava_nome(uuid,uuid) from public, anon, authenticated;

-- Pega ou renova a trava. p_mexeu = a pessoa mexeu desde o último sinal.
create or replace function public.edicao_trava_pegar(p_empresa uuid, p_recurso text, p_registro uuid, p_mexeu boolean default true)
returns jsonb language plpgsql security definer set search_path=public as $$
declare t edicao_travas; eu uuid := auth.uid();
begin
  if eu is null or not eh_membro_empresa(p_empresa) then raise exception 'Sem acesso' using errcode='42501'; end if;
  if p_recurso not in ('importacao','pedido','projeto') then raise exception 'Tipo inválido'; end if;
  select * into t from edicao_travas where recurso=p_recurso and registro_id=p_registro for update;
  if found and t.usuario_id<>eu and edicao_trava_ativa(t) then
    return jsonb_build_object('ok',false,'dono',jsonb_build_object('usuario_id',t.usuario_id,'nome',t.nome,'desde',t.aberto_em,'mexido_em',t.mexido_em));
  end if;
  if found and t.usuario_id=eu and edicao_trava_ativa(t) then
    update edicao_travas set visto_em=now(), mexido_em=case when p_mexeu then now() else mexido_em end
     where recurso=p_recurso and registro_id=p_registro;
  else
    insert into edicao_travas(recurso,registro_id,empresa_id,usuario_id,nome,aberto_em,visto_em,mexido_em)
    values (p_recurso,p_registro,p_empresa,eu,edicao_trava_nome(p_empresa,eu),now(),now(),now())
    on conflict (recurso,registro_id) do update set empresa_id=excluded.empresa_id, usuario_id=excluded.usuario_id,
      nome=excluded.nome, aberto_em=excluded.aberto_em, visto_em=excluded.visto_em, mexido_em=excluded.mexido_em;
  end if;
  return jsonb_build_object('ok',true);
end $$;

create or replace function public.edicao_trava_soltar(p_empresa uuid, p_recurso text, p_registro uuid)
returns void language sql security definer set search_path=public as $$
  delete from edicao_travas where recurso=p_recurso and registro_id=p_registro and usuario_id=auth.uid() and empresa_id=p_empresa;
$$;

-- Quem está com cada registro agora (para mostrar nas listas).
create or replace function public.edicao_travas_ativas(p_empresa uuid, p_recurso text)
returns table(registro_id uuid, usuario_id uuid, nome text, desde timestamptz)
language sql stable security definer set search_path=public as $$
  select t.registro_id, t.usuario_id, t.nome, t.aberto_em from edicao_travas t
   where eh_membro_empresa(p_empresa) and t.empresa_id=p_empresa and t.recurso=p_recurso and edicao_trava_ativa(t);
$$;

revoke all on function public.edicao_trava_pegar(uuid,text,uuid,boolean), public.edicao_trava_soltar(uuid,text,uuid), public.edicao_travas_ativas(uuid,text) from public, anon;
grant execute on function public.edicao_trava_pegar(uuid,text,uuid,boolean), public.edicao_trava_soltar(uuid,text,uuid), public.edicao_travas_ativas(uuid,text) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='edicao_travas') then
    alter publication supabase_realtime add table public.edicao_travas;
  end if;
end $$;
alter table public.edicao_travas replica identity full;
notify pgrst,'reload schema';
commit;
