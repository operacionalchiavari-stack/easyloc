-- A vitrine do login e o catálogo do visitante escolhem a empresa sozinhos quando só uma empresa tem catálogo.
-- A empresa de demonstração (Acervo Demonstração) também tem móveis, e isso deixava a vitrine vazia:
-- ela não entra mais nessa escolha automática (continua acessível com ?empresa=<id>).
create or replace function public.catalogo_empresa_publica(p_empresa_id uuid default null)
 returns uuid
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce(
    (select e.id from public.empresas e where e.id = p_empresa_id
       and (exists (select 1 from public.catalogo_acessos a where a.empresa_id = e.id and a.ativo)
            or exists (select 1 from public.itens i where i.empresa_id = e.id and i.ativo and i.exibir_no_site))),
    case when p_empresa_id is null then coalesce(
      (select case when count(distinct empresa_id) = 1 then min(empresa_id::text)::uuid end from public.catalogo_acessos
        where ativo and empresa_id <> '1844507d-b5d7-4693-bfef-f27df2a3c0f4'::uuid),
      (select case when count(distinct empresa_id) = 1 then min(empresa_id::text)::uuid end from public.itens
        where ativo and exibir_no_site and empresa_id <> '1844507d-b5d7-4693-bfef-f27df2a3c0f4'::uuid))
    end);
$function$;
