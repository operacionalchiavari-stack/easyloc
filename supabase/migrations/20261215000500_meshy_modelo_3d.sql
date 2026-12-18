-- Modelo 3D do item gerado pelo Meshy (foto -> GLB).
-- Cada pedido ao Meshy fica guardado aqui: a tela retoma a geração se a pessoa fechar e voltar,
-- e o GLB pronto é copiado para o Storage (os links do Meshy expiram em 3 dias).
-- Só a Edge Function meshy-3d grava; a equipe da empresa lê.

create table if not exists public.itens_modelos_3d_ia (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  item_id uuid not null references public.itens(id) on delete cascade,
  meshy_task_id text not null unique,
  status text not null default 'PENDING' check (status in ('PENDING','IN_PROGRESS','SUCCEEDED','FAILED','CANCELED')),
  progresso int not null default 0,
  glb_path text,
  glb_url text,
  thumbnail_url text,
  erro text,
  creditos_meshy numeric,
  uso_registrado boolean not null default false,
  criado_por uuid,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists itens_modelos_3d_ia_item on public.itens_modelos_3d_ia (item_id, criado_em desc);

alter table public.itens_modelos_3d_ia enable row level security;
revoke all on public.itens_modelos_3d_ia from public, anon, authenticated;
grant select on public.itens_modelos_3d_ia to authenticated;

drop policy if exists itens_modelos_3d_ia_ler on public.itens_modelos_3d_ia;
create policy itens_modelos_3d_ia_ler on public.itens_modelos_3d_ia
  for select to authenticated using (public.eh_membro_empresa(empresa_id));

drop policy if exists seguranca_2fa on public.itens_modelos_3d_ia;
create policy seguranca_2fa on public.itens_modelos_3d_ia as restrictive
  for all to authenticated using (public.seguranca_2fa_ok()) with check (public.seguranca_2fa_ok());

-- Preço do Meshy no uso de IA: a geração é registrada com caracteres = créditos do Meshy consumidos.
-- US$ 20 por 1.000 créditos do Meshy (plano Pro). Mudar aqui muda a conta, sem publicar nada.
insert into public.ia_precos (modelo, por_mil_caracteres, observacao)
values ('meshy', 20, 'Meshy: modelo 3D do item (caracteres = créditos do Meshy)')
on conflict (modelo) do update set por_mil_caracteres = excluded.por_mil_caracteres, observacao = excluded.observacao;
