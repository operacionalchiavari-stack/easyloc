-- Fotos ambientadas do item editadas pelo marketing no próprio site (15/12/2026). Mesmo lugar do cadastro do item
-- (itens_fotos, slots galeria_01..03, gerais ou de um decorador), mas por funções que conferem "Editar o site"
-- (o marketing pode não ter permissão de editar itens).
create or replace function public.site_item_fotos(p_empresa uuid, p_item uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.site_pode_editar(p_empresa) then raise exception 'Sem permissão para editar o site'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'slot',f.slot,'tipo',f.tipo,'url',f.url,'path',f.path,'cliente_id',f.cliente_id,'ordem',f.ordem,'titulo',f.titulo) order by f.ordem)
    from itens_fotos f where f.empresa_id=p_empresa and f.item_id=p_item), '[]'::jsonb);
end $$;

-- Grava as fotos ambientadas de um item (gerais ou de um decorador) na ordem dada: lista [{url,path,mime,tamanho}], até 3.
-- Devolve os caminhos dos arquivos que saíram (para apagar do Storage).
create or replace function public.site_item_ambientadas_salvar(p_empresa uuid, p_item uuid, p_cliente uuid, p_fotos jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare antigos text[]; novos text[]; f jsonb; n int := 0;
begin
  if not public.site_pode_editar(p_empresa) then raise exception 'Sem permissão para editar o site'; end if;
  if not exists (select 1 from itens where id=p_item and empresa_id=p_empresa) then raise exception 'Item não encontrado'; end if;
  if p_cliente is not null and not exists (select 1 from clientes_empresas where id=p_cliente and empresa_id=p_empresa) then raise exception 'Decorador não encontrado'; end if;
  if jsonb_array_length(coalesce(p_fotos,'[]'::jsonb)) > 3 then raise exception 'No máximo 3 fotos ambientadas por item'; end if;
  select array_agg(path) into antigos from itens_fotos where item_id=p_item and tipo='galeria' and cliente_id is not distinct from p_cliente;
  delete from itens_fotos where item_id=p_item and tipo='galeria' and cliente_id is not distinct from p_cliente;
  for f in select * from jsonb_array_elements(coalesce(p_fotos,'[]'::jsonb)) loop
    n := n + 1;
    insert into itens_fotos(empresa_id,item_id,slot,tipo,titulo,url,path,mime_type,tamanho_bytes,ordem,cliente_id)
    values (p_empresa,p_item,'galeria_0'||n,'galeria','Ambientada '||n,f->>'url',f->>'path',coalesce(f->>'mime','image/jpeg'),nullif(f->>'tamanho','')::bigint,n,p_cliente);
    novos := array_append(novos, f->>'path');
  end loop;
  return coalesce((select jsonb_agg(a) from unnest(antigos) a where a is not null and not (a = any(coalesce(novos,'{}')))), '[]'::jsonb);
end $$;
revoke all on function public.site_item_fotos(uuid,uuid) from public, anon;
revoke all on function public.site_item_ambientadas_salvar(uuid,uuid,uuid,jsonb) from public, anon;
grant execute on function public.site_item_fotos(uuid,uuid) to authenticated;
grant execute on function public.site_item_ambientadas_salvar(uuid,uuid,uuid,jsonb) to authenticated;
