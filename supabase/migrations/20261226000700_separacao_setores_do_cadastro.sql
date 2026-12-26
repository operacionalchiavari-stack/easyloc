-- Setores da separação vêm do cadastro de setores do estoque (estoque_setores). Sem cadastro, a lista antiga.
-- Também entram os setores já gravados nos itens que não estão no cadastro, e "Sem setor".
begin;
create or replace function public.separacao_setores_lista(p_empresa uuid)
 returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select jsonb_agg(s order by o, ord, s) from (
    select s, min(o) o, min(ord) ord from (
      select btrim(nome) s, 1 o, coalesce(ordem,0) ord from public.estoque_setores where empresa_id=p_empresa and coalesce(ativo,true) and nullif(btrim(nome),'') is not null
      union all
      select unnest(array['Almoxarifado','Estoque Geral','Decoração','Louças','Iluminação','Móveis']), 1, 0
        where not exists(select 1 from public.estoque_setores where empresa_id=p_empresa and coalesce(ativo,true))
      union all select distinct btrim(setor_estoque), 2, 0 from public.itens where empresa_id=p_empresa and nullif(btrim(setor_estoque),'') is not null
      union all select 'Sem setor', 3, 0
    ) x group by s
  ) y where public.eh_membro_empresa(p_empresa)
$function$;
commit;
