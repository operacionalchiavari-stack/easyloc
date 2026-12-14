-- Site: foto ambientada de cada estilo (14/12/2026). A seção de estilos da Home tem duas colunas: os móveis do estilo e,
-- ao lado, uma foto mostrando aqueles móveis num ambiente. A equipe escolhe uma foto por estilo em Parâmetros › Catálogo.
-- O estilo é o texto de itens.estilo (comparado sem acento e maiúscula); "Personalizáveis" tem a chave 'personalizaveis'.
create table if not exists public.site_estilo_fotos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  estilo text not null,
  url text not null,
  path text,
  criado_em timestamptz not null default now(),
  unique (empresa_id, estilo)
);
alter table public.site_estilo_fotos enable row level security;
drop policy if exists site_estilo_ler on public.site_estilo_fotos;
create policy site_estilo_ler on public.site_estilo_fotos for select to authenticated using (public.eh_membro_empresa(empresa_id));
drop policy if exists site_estilo_gravar on public.site_estilo_fotos;
create policy site_estilo_gravar on public.site_estilo_fotos for all to authenticated
  using (public.eh_membro_empresa(empresa_id) and public.operacao_pode(empresa_id, 'configuracoes.empresa.editar'))
  with check (public.eh_membro_empresa(empresa_id) and public.operacao_pode(empresa_id, 'configuracoes.empresa.editar'));
drop policy if exists seguranca_2fa on public.site_estilo_fotos;
create policy seguranca_2fa on public.site_estilo_fotos as restrictive for all to authenticated using (public.seguranca_2fa_ok()) with check (public.seguranca_2fa_ok());

create or replace function public.site_estilos_fotos(p_empresa_id uuid default null)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(f.estilo, f.url), '{}'::jsonb)
  from site_estilo_fotos f where f.empresa_id = catalogo_empresa_publica(p_empresa_id);
$$;
revoke all on function public.site_estilos_fotos(uuid) from public;
grant execute on function public.site_estilos_fotos(uuid) to anon, authenticated;
