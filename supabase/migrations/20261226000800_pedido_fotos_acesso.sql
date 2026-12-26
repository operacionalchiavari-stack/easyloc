-- Fotos da rua (visão da rua do Google) tiradas no Painel Logístico e anexadas ao pedido de entrega e coleta.
create table if not exists public.pedido_fotos_acesso (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  pedido_id uuid not null references public.separacoes_pedidos(id) on delete cascade,
  url text not null,
  path text,
  etapa text not null default 'ambas' check (etapa in ('ambas','entrega','coleta')),
  legenda text,
  heading numeric, pitch numeric, lat numeric, lng numeric,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
create index if not exists pedido_fotos_acesso_pedido on public.pedido_fotos_acesso(pedido_id);
alter table public.pedido_fotos_acesso enable row level security;
drop policy if exists pfa_ler on public.pedido_fotos_acesso;
create policy pfa_ler on public.pedido_fotos_acesso for select to authenticated
  using (public.eh_membro_empresa(empresa_id));
drop policy if exists pfa_gravar on public.pedido_fotos_acesso;
create policy pfa_gravar on public.pedido_fotos_acesso for insert to authenticated
  with check (public.eh_membro_empresa(empresa_id) and (public.operacao_pode(empresa_id,'logistica.planejamento.editar') or public.operacao_pode(empresa_id,'logistica.expedicao.carregamento')));
drop policy if exists pfa_alterar on public.pedido_fotos_acesso;
create policy pfa_alterar on public.pedido_fotos_acesso for update to authenticated
  using (public.eh_membro_empresa(empresa_id) and (public.operacao_pode(empresa_id,'logistica.planejamento.editar') or public.operacao_pode(empresa_id,'logistica.expedicao.carregamento')));
drop policy if exists pfa_apagar on public.pedido_fotos_acesso;
create policy pfa_apagar on public.pedido_fotos_acesso for delete to authenticated
  using (public.eh_membro_empresa(empresa_id) and (public.operacao_pode(empresa_id,'logistica.planejamento.editar') or public.operacao_pode(empresa_id,'logistica.expedicao.carregamento')));
drop policy if exists seguranca_2fa on public.pedido_fotos_acesso;
create policy seguranca_2fa on public.pedido_fotos_acesso as restrictive for all to authenticated using (public.seguranca_2fa_ok()) with check (public.seguranca_2fa_ok());
revoke all on public.pedido_fotos_acesso from anon;
