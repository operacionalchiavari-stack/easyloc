-- Site (13/12/2026):
-- 1) Fotos da entrada do site (várias, em sequência), cadastradas pelo sistema (Parâmetros › Catálogo e site).
-- 2) Peças de uma categoria para o site (só nome, foto e medidas: nada de preço nem estoque).
-- 3) Cadastro pelo site: decorador(a) ou cliente final cria a própria conta (cliente + acesso), e já entra.

create table if not exists public.site_entrada_fotos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  url text not null,
  path text,
  ordem int not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create index if not exists site_entrada_fotos_empresa on public.site_entrada_fotos(empresa_id, ordem);
alter table public.site_entrada_fotos enable row level security;
drop policy if exists site_entrada_ler on public.site_entrada_fotos;
create policy site_entrada_ler on public.site_entrada_fotos for select to authenticated using (public.eh_membro_empresa(empresa_id));
drop policy if exists site_entrada_gravar on public.site_entrada_fotos;
create policy site_entrada_gravar on public.site_entrada_fotos for all to authenticated
  using (public.eh_membro_empresa(empresa_id) and public.operacao_pode(empresa_id, 'configuracoes.empresa.editar'))
  with check (public.eh_membro_empresa(empresa_id) and public.operacao_pode(empresa_id, 'configuracoes.empresa.editar'));
drop policy if exists seguranca_2fa on public.site_entrada_fotos;
create policy seguranca_2fa on public.site_entrada_fotos as restrictive for all to authenticated using (public.seguranca_2fa_ok()) with check (public.seguranca_2fa_ok());

create or replace function public.site_entrada(p_empresa_id uuid default null)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(f.url order by f.ordem, f.criado_em), '[]'::jsonb)
  from site_entrada_fotos f where f.empresa_id = catalogo_empresa_publica(p_empresa_id) and f.ativo;
$$;
revoke all on function public.site_entrada(uuid) from public;
grant execute on function public.site_entrada(uuid) to anon, authenticated;

create or replace function public.site_itens(p_empresa_id uuid default null, p_categoria text default null)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id,
      'nome', coalesce(nullif(trim(concat_ws(' ', i.produto_base, i.produto)), ''), i.descricao_total),
      'cor', i.cor, 'material', i.material, 'subcategoria', i.subcategoria,
      'foto', i.foto_url, 'largura', i.largura, 'altura', i.altura, 'profundidade', i.profundidade)
    order by i.ordem_exposicao_site nulls last, (coalesce(i.foto_url,'') = ''), i.produto), '[]'::jsonb)
  from itens i
  where i.empresa_id = catalogo_empresa_publica(p_empresa_id) and i.ativo and i.exibir_no_site
    and i.tipo in ('Item','Kit') and i.categoria = p_categoria;
$$;
revoke all on function public.site_itens(uuid, text) from public;
grant execute on function public.site_itens(uuid, text) to anon, authenticated;

-- Cadastro pelo site. Cria o cliente (tag "Origem: Site" e o perfil escolhido) e o acesso do catálogo, e devolve a sessão.
create or replace function public.site_cadastrar(p_empresa_id uuid, p_perfil text, p_nome text, p_email text, p_telefone text, p_senha text)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare v_empresa uuid := public.catalogo_empresa_publica(p_empresa_id); v_email text := lower(trim(coalesce(p_email,'')));
  v_tel text := regexp_replace(coalesce(p_telefone,''), '\D', '', 'g'); v_cliente uuid; v_acesso uuid; v_token text;
begin
  if v_empresa is null then raise exception 'Site indisponível'; end if;
  if p_perfil not in ('decorador','cliente_final') then raise exception 'Escolha se você é decorador(a) ou cliente final'; end if;
  if length(trim(coalesce(p_nome,''))) < 5 or position(' ' in trim(p_nome)) = 0 then raise exception 'Informe o nome completo'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Informe um e-mail válido'; end if;
  if length(v_tel) not between 10 and 11 then raise exception 'Informe o telefone com DDD'; end if;
  if length(coalesce(p_senha,'')) < 6 then raise exception 'A senha precisa ter pelo menos 6 caracteres'; end if;
  if exists (select 1 from catalogo_acessos a where a.empresa_id = v_empresa and a.email = v_email) then
    raise exception 'Já existe uma conta com este e-mail. Use "Entrar".';
  end if;
  -- limite simples contra abuso: no máximo 20 contas novas por hora no site
  if (select count(*) from clientes_empresas c where c.empresa_id = v_empresa and c.tags->>'origem' = 'Site' and c.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Muitos cadastros agora. Tente de novo em alguns minutos.';
  end if;
  insert into clientes_empresas(empresa_id, nome_razao, email, telefone, status, tags)
  values (v_empresa, trim(p_nome), v_email, v_tel, 'Ativo',
          jsonb_build_object('origem', 'Site', 'perfil', case p_perfil when 'decorador' then 'Decorador(a)' else 'Cliente final' end))
  returning id into v_cliente;
  insert into catalogo_acessos(empresa_id, cliente_id, email, senha_hash, ativo, senha_definida)
  values (v_empresa, v_cliente, v_email, crypt(p_senha, gen_salt('bf')), true, true) returning id into v_acesso;
  v_token := gen_random_uuid()::text || gen_random_uuid()::text;
  insert into catalogo_sessoes(acesso_id, token_hash, expires_at) values (v_acesso, encode(digest(v_token,'sha256'),'hex'), now() + interval '12 hours');
  return jsonb_build_object('token', v_token, 'cliente_id', v_cliente, 'empresa_id', v_empresa, 'nome', trim(p_nome));
end $$;
revoke all on function public.site_cadastrar(uuid, text, text, text, text, text) from public;
grant execute on function public.site_cadastrar(uuid, text, text, text, text, text) to anon, authenticated;

-- Nome de quem está logado (para o "Olá, …" do site).
create or replace function public.site_quem(p_token text)
returns jsonb language plpgsql stable security definer set search_path to 'public', 'extensions' as $$
declare v jsonb;
begin
  select jsonb_build_object('nome', c.nome_razao, 'perfil', c.tags->>'perfil') into v
  from catalogo_sessoes s join catalogo_acessos a on a.id = s.acesso_id join clientes_empresas c on c.id = a.cliente_id
  where s.token_hash = encode(digest(coalesce(p_token,''),'sha256'),'hex') and s.expires_at > now() and a.ativo;
  return v;
end $$;
revoke all on function public.site_quem(text) from public;
grant execute on function public.site_quem(text) to anon, authenticated;
