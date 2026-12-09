-- Área de importação de itens (09/12/2026): o arquivo vira um RASCUNHO salvo no banco. A equipe confere e completa
-- numa tabela parecida com o Excel e só depois importa as linhas prontas para `itens`. Nada aqui mexe em `itens`;
-- quem grava os itens continua sendo a tela (mesma rotina do Importar Itens).
-- Acesso: quem tem a permissão de importar itens (estoque.importacao.executar).

create table if not exists public.itens_importacao_lotes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  nome text not null,
  arquivo text,
  colunas_preco jsonb not null default '[]'::jsonb,   -- [{chave:'p0', nomeTabela, ano}]
  status text not null default 'rascunho' check (status in ('rascunho','importado','arquivado')),
  criado_por uuid default auth.uid(),
  criado_por_nome text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  importado_em timestamptz,
  importado_por uuid,
  resultado jsonb
);
create index if not exists itens_importacao_lotes_empresa on public.itens_importacao_lotes(empresa_id, criado_em desc);

create table if not exists public.itens_importacao_linhas (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.itens_importacao_lotes(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  ordem integer not null,
  linha_origem integer,
  dados jsonb not null default '{}'::jsonb,            -- {referencia, produto, ..., p0, p1}
  situacao text not null default 'pendente' check (situacao in ('pendente','importada','erro_gravacao')),
  erro text,
  item_id uuid,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);
create index if not exists itens_importacao_linhas_lote on public.itens_importacao_linhas(lote_id, ordem);

-- A linha sempre fica na mesma empresa do rascunho.
create or replace function public.itens_importacao_linha_empresa() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select empresa_id into new.empresa_id from itens_importacao_lotes where id = new.lote_id;
  if new.empresa_id is null then raise exception 'Rascunho de importação não encontrado'; end if;
  new.atualizado_em := now();
  if tg_op = 'UPDATE' then new.atualizado_por := coalesce(auth.uid(), old.atualizado_por); end if;
  return new;
end $$;
drop trigger if exists itens_importacao_linha_empresa on public.itens_importacao_linhas;
create trigger itens_importacao_linha_empresa before insert or update on public.itens_importacao_linhas
  for each row execute function public.itens_importacao_linha_empresa();

-- Editar uma linha marca o rascunho como alterado (para a lista mostrar o mais recente em cima).
create or replace function public.itens_importacao_lote_tocar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update itens_importacao_lotes set atualizado_em = now() where id = new.lote_id and atualizado_em < now() - interval '5 seconds';
  return null;
end $$;
drop trigger if exists itens_importacao_lote_tocar on public.itens_importacao_linhas;
create trigger itens_importacao_lote_tocar after update on public.itens_importacao_linhas
  for each row execute function public.itens_importacao_lote_tocar();

do $$ declare t text; begin
  foreach t in array array['itens_importacao_lotes','itens_importacao_linhas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists acesso on public.%I', t);
    execute format('create policy acesso on public.%I for all using (eh_membro_empresa(empresa_id) and operacao_pode(empresa_id, %L)) with check (eh_membro_empresa(empresa_id) and operacao_pode(empresa_id, %L))', t, 'estoque.importacao.executar', 'estoque.importacao.executar');
    execute format('drop policy if exists seguranca_2fa on public.%I', t);
    execute format('create policy seguranca_2fa on public.%I as restrictive for all using ((select seguranca_2fa_ok())) with check ((select seguranca_2fa_ok()))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
