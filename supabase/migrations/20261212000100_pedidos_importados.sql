-- Pedidos do sistema anterior (PDF) lidos pela Helena e abastecidos só depois da conferência de uma pessoa (dez/2026).
-- Nada vira pedido sozinho: a leitura fica em pedido_importacoes e só pedido_importacao_confirmar cria o pedido,
-- gravando quem conferiu e quando.
create table if not exists public.pedido_importacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  arquivo_nome text not null,
  arquivo_path text not null,
  arquivo_hash text not null,
  status text not null default 'lendo' check (status in ('lendo','conferir','abastecido','erro','descartado')),
  leitura jsonb,                 -- o que a Helena leu no PDF (nunca muda depois da leitura)
  conferencia jsonb,             -- rascunho/resultado da conferência
  erro text,
  numero_origem text,
  pedido_id uuid references public.separacoes_pedidos(id) on delete set null,
  enviado_por uuid, enviado_por_nome text, enviado_em timestamptz not null default now(),
  lido_em timestamptz,
  conferido_por uuid, conferido_por_nome text, conferido_em timestamptz,
  descartado_por_nome text, descartado_em timestamptz, descartado_motivo text
);
create unique index if not exists pedido_importacoes_arquivo_uidx on public.pedido_importacoes(empresa_id, arquivo_hash) where status <> 'descartado';
create index if not exists pedido_importacoes_fila_idx on public.pedido_importacoes(empresa_id, status, enviado_em);

-- Código do item no sistema anterior → nosso item: aprendido em cada conferência, vale para os próximos PDFs.
create table if not exists public.pedido_importacao_codigos (
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  codigo text not null,
  item_id uuid not null references public.itens(id) on delete cascade,
  atualizado_em timestamptz not null default now(), atualizado_por uuid,
  primary key (empresa_id, codigo)
);

alter table public.pedido_importacoes enable row level security;
alter table public.pedido_importacao_codigos enable row level security;
revoke insert, update, delete on public.pedido_importacoes, public.pedido_importacao_codigos from anon, authenticated;
revoke all on public.pedido_importacoes, public.pedido_importacao_codigos from anon;
drop policy if exists pedido_importacoes_ler on public.pedido_importacoes;
create policy pedido_importacoes_ler on public.pedido_importacoes for select to authenticated using (public.operacao_pode(empresa_id,'comercial.pedidos.criar'));
drop policy if exists pedido_importacao_codigos_ler on public.pedido_importacao_codigos;
create policy pedido_importacao_codigos_ler on public.pedido_importacao_codigos for select to authenticated using (public.operacao_pode(empresa_id,'comercial.pedidos.criar'));
drop policy if exists seguranca_2fa on public.pedido_importacoes;
create policy seguranca_2fa on public.pedido_importacoes as restrictive for all to authenticated using (public.seguranca_2fa_ok()) with check (public.seguranca_2fa_ok());
drop policy if exists seguranca_2fa on public.pedido_importacao_codigos;
create policy seguranca_2fa on public.pedido_importacao_codigos as restrictive for all to authenticated using (public.seguranca_2fa_ok()) with check (public.seguranca_2fa_ok());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pedidos-importados','pedidos-importados',false,20971520,array['application/pdf']) on conflict (id) do nothing;
drop policy if exists pedidos_importados_ler on storage.objects;
create policy pedidos_importados_ler on storage.objects for select to authenticated
  using (bucket_id='pedidos-importados' and public.operacao_pode(((storage.foldername(name))[1])::uuid,'comercial.pedidos.criar'));
drop policy if exists pedidos_importados_inserir on storage.objects;
create policy pedidos_importados_inserir on storage.objects for insert to authenticated
  with check (bucket_id='pedidos-importados' and public.operacao_pode(((storage.foldername(name))[1])::uuid,'comercial.pedidos.criar'));

create or replace function public.pedido_importacao_nome(p_empresa uuid) returns text
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select nullif(btrim(f.nome),'') from funcionarios_acesso f where f.id=auth.uid() and f.empresa_id=p_empresa),
                  (select nullif(btrim(u.nome),'') from usuarios u where u.id=auth.uid()), auth.jwt()->>'email', 'Usuário')
$$;

create or replace function public.pedido_importacao_criar(p_empresa uuid, p_nome text, p_path text, p_hash text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare v uuid; x pedido_importacoes;
begin
  if not operacao_pode(p_empresa,'comercial.pedidos.criar') then raise exception 'Sem permissão para importar pedidos' using errcode='42501'; end if;
  if coalesce(p_path,'') not like p_empresa::text||'/%' or coalesce(p_hash,'')='' then raise exception 'Arquivo inválido'; end if;
  select * into x from pedido_importacoes where empresa_id=p_empresa and arquivo_hash=p_hash and status<>'descartado';
  if found then raise exception 'Este arquivo já foi enviado por % em %', coalesce(x.enviado_por_nome,'outra pessoa'), to_char(x.enviado_em at time zone 'America/Sao_Paulo','DD/MM "às" HH24:MI'); end if;
  insert into pedido_importacoes(empresa_id,arquivo_nome,arquivo_path,arquivo_hash,enviado_por,enviado_por_nome)
  values(p_empresa,left(p_nome,200),p_path,p_hash,auth.uid(),pedido_importacao_nome(p_empresa)) returning id into v;
  return v;
end $$;

create or replace function public.pedido_importacao_rascunho(p_id uuid, p_conferencia jsonb) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  update pedido_importacoes set conferencia=p_conferencia
   where id=p_id and status='conferir' and operacao_pode(empresa_id,'comercial.pedidos.criar');
  if not found then raise exception 'Este pedido não está mais aguardando conferência'; end if;
end $$;

create or replace function public.pedido_importacao_descartar(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if length(btrim(coalesce(p_motivo,'')))<3 then raise exception 'Informe o motivo'; end if;
  update pedido_importacoes set status='descartado',descartado_motivo=btrim(p_motivo),descartado_em=now(),descartado_por_nome=pedido_importacao_nome(empresa_id)
   where id=p_id and status in ('conferir','erro','lendo') and operacao_pode(empresa_id,'comercial.pedidos.criar');
  if not found then raise exception 'Este pedido não pode ser descartado'; end if;
end $$;

-- O OK da conferência: cria o pedido e registra quem conferiu, na mesma transação (se o pedido não gravar, nada muda).
create or replace function public.pedido_importacao_confirmar(p_id uuid, p_pedido jsonb, p_itens jsonb, p_codigos jsonb, p_conferencia jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare x pedido_importacoes; r jsonb; quem text;
begin
  select * into x from pedido_importacoes where id=p_id for update;
  if not found or not operacao_pode(x.empresa_id,'comercial.pedidos.criar') then raise exception 'Sem permissão para conferir este pedido' using errcode='42501'; end if;
  if x.status='abastecido' then raise exception 'Este pedido já foi conferido por % e está no sistema', x.conferido_por_nome; end if;
  if x.status<>'conferir' then raise exception 'Este pedido ainda não está pronto para conferência'; end if;
  if (p_pedido->>'empresa_id')::uuid is distinct from x.empresa_id then raise exception 'Empresa inválida'; end if;
  if exists(select 1 from separacoes_pedidos where empresa_id=x.empresa_id and numero_pedido=p_pedido->>'numero_pedido') then
    raise exception 'Já existe um pedido número % no sistema', p_pedido->>'numero_pedido'; end if;
  quem:=pedido_importacao_nome(x.empresa_id);
  r:=pedido_salvar_integrado(null, jsonb_set(p_pedido,'{observacoes,importacao}', jsonb_build_object('id',x.id,'arquivo',x.arquivo_nome,
      'numero_origem',x.numero_origem,'conferido_por',auth.uid(),'conferido_por_nome',quem,'conferido_em',now())), p_itens, null);
  insert into pedido_importacao_codigos(empresa_id,codigo,item_id,atualizado_por)
    select distinct on (c->>'codigo') x.empresa_id,c->>'codigo',i.id,auth.uid() from jsonb_array_elements(coalesce(p_codigos,'[]')) c
      join itens i on i.id=(c->>'item_id')::uuid and i.empresa_id=x.empresa_id where coalesce(c->>'codigo','')<>''
    on conflict(empresa_id,codigo) do update set item_id=excluded.item_id,atualizado_em=now(),atualizado_por=excluded.atualizado_por;
  update pedido_importacoes set status='abastecido',pedido_id=(r->>'id')::uuid,conferencia=p_conferencia,
    conferido_por=auth.uid(),conferido_por_nome=quem,conferido_em=now() where id=x.id;
  return r || jsonb_build_object('conferido_por',quem);
end $$;

revoke all on function public.pedido_importacao_nome(uuid), public.pedido_importacao_criar(uuid,text,text,text), public.pedido_importacao_rascunho(uuid,jsonb),
  public.pedido_importacao_descartar(uuid,text), public.pedido_importacao_confirmar(uuid,jsonb,jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.pedido_importacao_criar(uuid,text,text,text), public.pedido_importacao_rascunho(uuid,jsonb),
  public.pedido_importacao_descartar(uuid,text), public.pedido_importacao_confirmar(uuid,jsonb,jsonb,jsonb,jsonb) to authenticated;
