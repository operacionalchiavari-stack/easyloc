-- 11/12/2026: implantação dos itens e kits da Chiavari.
-- (1) Setores de estoque editáveis em Parâmetros, por empresa (antes eram 6 opções fixas no cadastro do item).
-- (2) itens.customizavel: o item aparece como customizável no catálogo, mesmo sem a personalização cadastrada.
-- (3) kit_sublocados: peça de uma empresa parceira (Comercial › Sublocações) dentro de um kit nosso. Fica fora de
--     kit_itens de propósito: não entra na conta de disponibilidade, na separação nem nas conferências.
-- (4) kit_almox_materiais: material do Almoxarifado ligado ao kit (parafuso, lona...). Também fora da composição:
--     não bloqueia o kit por falta de material; serve para o Almoxarifado separar quando o kit é alugado.

create table if not exists public.estoque_setores (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 2 and 60),
  ativo boolean not null default true,
  ordem integer not null default 0,
  criado_em timestamptz not null default now()
);
create unique index if not exists estoque_setores_nome on public.estoque_setores (empresa_id, lower(trim(nome)));

alter table public.itens add column if not exists customizavel boolean not null default false;

create table if not exists public.kit_sublocados (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  kit_id uuid not null references public.itens(id) on delete cascade,
  terceirizado_id uuid not null references public.terceirizacao_itens(id) on delete cascade,
  quantidade numeric not null default 1 check (quantidade > 0),
  criado_em timestamptz not null default now(),
  unique (kit_id, terceirizado_id)
);
create table if not exists public.kit_almox_materiais (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  kit_id uuid not null references public.itens(id) on delete cascade,
  material_id uuid not null references public.warehouse_materials(id) on delete cascade,
  quantidade numeric not null default 1 check (quantidade > 0),
  criado_em timestamptz not null default now(),
  unique (kit_id, material_id)
);

do $$ declare t text; begin
  foreach t in array array['estoque_setores','kit_sublocados','kit_almox_materiais'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists ler on public.%I', t);
    execute format('create policy ler on public.%I for select to authenticated using (public.eh_membro_empresa(empresa_id))', t);
    execute format('drop policy if exists seguranca_2fa on public.%I', t);
    execute format('create policy seguranca_2fa on public.%I as restrictive for all to authenticated using ((select public.seguranca_2fa_ok())) with check ((select public.seguranca_2fa_ok()))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
drop policy if exists gravar on public.estoque_setores;
create policy gravar on public.estoque_setores for all to authenticated
  using (public.eh_membro_empresa(empresa_id) and public.operacao_pode(empresa_id, 'configuracoes.empresa.editar'))
  with check (public.eh_membro_empresa(empresa_id) and public.operacao_pode(empresa_id, 'configuracoes.empresa.editar'));
drop policy if exists gravar on public.kit_sublocados;
create policy gravar on public.kit_sublocados for all to authenticated
  using (public.eh_membro_empresa(empresa_id) and public.operacao_pode(empresa_id, 'estoque.itens.editar'))
  with check (public.eh_membro_empresa(empresa_id) and public.operacao_pode(empresa_id, 'estoque.itens.editar'));
drop policy if exists gravar on public.kit_almox_materiais;
create policy gravar on public.kit_almox_materiais for all to authenticated
  using (public.eh_membro_empresa(empresa_id) and public.operacao_pode(empresa_id, 'estoque.itens.editar'))
  with check (public.eh_membro_empresa(empresa_id) and public.operacao_pode(empresa_id, 'estoque.itens.editar'));

-- Setores que já estão nos itens viram opções da empresa; a Chiavari ganha os combinados com o usuário.
insert into public.estoque_setores (empresa_id, nome, ordem)
select distinct on (i.empresa_id, lower(trim(i.setor_estoque))) i.empresa_id, trim(i.setor_estoque), 50
from public.itens i where coalesce(trim(i.setor_estoque),'') not in ('','Kits') on conflict do nothing;
insert into public.estoque_setores (empresa_id, nome, ordem)
select 'bb1260f0-99cd-4d17-ab9b-23c299b4c50b', n, o from (values ('Setor 01',1),('Setor 02',2),('Setor 03',3),('Setor 04',4),('Vidros',5),('Futtons',6)) v(n,o)
where exists (select 1 from public.empresas where id='bb1260f0-99cd-4d17-ab9b-23c299b4c50b')
on conflict do nothing;
-- Empresa nova (e as que ainda não têm nenhum) começa com as opções antigas do cadastro.
insert into public.estoque_setores (empresa_id, nome, ordem)
select e.id, n, o from public.empresas e cross join (values ('Almoxarifado',1),('Estoque Geral',2),('Decoração',3),('Louças',4),('Iluminação',5),('Móveis',6)) v(n,o)
where not exists (select 1 from public.estoque_setores s where s.empresa_id=e.id) on conflict do nothing;

-- Catálogo: customizavel e as peças de parceiros/materiais ficam disponíveis para as telas.
