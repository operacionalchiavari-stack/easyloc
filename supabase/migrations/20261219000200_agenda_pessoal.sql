-- Compromissos individuais, restritos ao proprietário mesmo entre administradores.
create table if not exists public.agenda_pessoal (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  titulo text not null check (length(btrim(titulo)) between 1 and 180),
  data date not null,
  hora time,
  local text not null default '' check (length(local) <= 300),
  descricao text not null default '' check (length(descricao) <= 4000),
  criado_em timestamptz not null default now()
);
create index if not exists agenda_pessoal_usuario_data on public.agenda_pessoal(empresa_id, usuario_id, data);
alter table public.agenda_pessoal enable row level security;
revoke all on public.agenda_pessoal from anon;
grant select, insert, update, delete on public.agenda_pessoal to authenticated;
create policy agenda_pessoal_proprietario on public.agenda_pessoal for all to authenticated
using (usuario_id = auth.uid() and public.eh_membro_empresa(empresa_id))
with check (usuario_id = auth.uid() and public.eh_membro_empresa(empresa_id));
