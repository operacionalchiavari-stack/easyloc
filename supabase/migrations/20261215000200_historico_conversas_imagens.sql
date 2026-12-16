-- Prints originais de conversas no histórico do pedido. Bucket privado, sem sobrescrita.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pedido-conversas','pedido-conversas',false,15728640,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create or replace function public.pedido_conversa_arquivo_pode(p_path text, p_gravar boolean default false)
returns boolean language plpgsql stable security definer set search_path=public as $$
declare partes text[] := string_to_array(p_path,'/'); e uuid; p uuid;
begin
  if auth.uid() is null or not coalesce(public.seguranca_2fa_ok(),false) or array_length(partes,1) <> 5 then return false; end if;
  select empresa_id, id into e,p from public.separacoes_pedidos
    where empresa_id::text=partes[1] and id::text=partes[2];
  if e is null and not p_gravar then
    select empresa_id,pedido_id into e,p from public.comercial_historico
      where empresa_id::text=partes[1] and pedido_id::text=partes[2] and tipo='conversa'
        and detalhe->'imagens' @> jsonb_build_array(jsonb_build_object('path',p_path)) limit 1;
  end if;
  if e is null or not public.eh_membro_empresa(e)
    or not coalesce(public.funcionario_pode(e,auth.uid(),'comercial.pedidos.visualizar'),false) then return false; end if;
  if p_gravar then
    return partes[3]=auth.uid()::text
      and coalesce(public.funcionario_pode(e,auth.uid(),'comercial.pedidos.editar'),false)
      and not exists (select 1 from public.comercial_historico h where h.empresa_id=e and h.tipo='conversa'
        and h.detalhe->'imagens' @> jsonb_build_array(jsonb_build_object('path',p_path)));
  end if;
  return true;
end $$;
revoke all on function public.pedido_conversa_arquivo_pode(text,boolean) from public,anon;
grant execute on function public.pedido_conversa_arquivo_pode(text,boolean) to authenticated;

create policy pedido_conversas_ler on storage.objects for select to authenticated
using (bucket_id='pedido-conversas' and public.pedido_conversa_arquivo_pode(name));
create policy pedido_conversas_inserir on storage.objects for insert to authenticated
with check (bucket_id='pedido-conversas' and public.pedido_conversa_arquivo_pode(name,true));
create policy pedido_conversas_limpar on storage.objects for delete to authenticated
using (bucket_id='pedido-conversas' and public.pedido_conversa_arquivo_pode(name,true));

create or replace function public.pedido_conversa_arquivar(p_empresa uuid,p_pedido uuid,p_id uuid,p_titulo text,p_imagens jsonb,p_texto text default '')
returns uuid language plpgsql security definer set search_path=public as $$
declare pedido record; a record; img jsonb; prefixo text; imagens jsonb := '[]'::jsonb; obj record;
begin
  if auth.uid() is null or not coalesce(public.seguranca_2fa_ok(),false)
    or not public.eh_membro_empresa(p_empresa)
    or not coalesce(public.funcionario_pode(p_empresa,auth.uid(),'comercial.pedidos.visualizar'),false)
    or not coalesce(public.funcionario_pode(p_empresa,auth.uid(),'comercial.pedidos.editar'),false) then
    raise exception 'Sem permissão para arquivar conversas deste pedido' using errcode='42501';
  end if;
  select * into pedido from public.separacoes_pedidos where id=p_pedido and empresa_id=p_empresa;
  if not found then raise exception 'Pedido não encontrado'; end if;
  if p_id is null or coalesce(length(btrim(p_titulo)),0) not between 1 and 200 then raise exception 'Informe um título de até 200 caracteres'; end if;
  if jsonb_typeof(p_imagens) is distinct from 'array' then raise exception 'Envie de 1 a 20 imagens'; end if;
  if jsonb_array_length(p_imagens) > 20 then raise exception 'Envie até 20 imagens'; end if;
  if length(coalesce(p_texto,'')) > 6000 then raise exception 'Escreva até 6000 caracteres'; end if;
  if jsonb_array_length(p_imagens)=0 and coalesce(btrim(p_texto),'')='' then raise exception 'Escreva as informações ou adicione uma imagem'; end if;
  -- A mesma tentativa pode ser repetida após perda de conexão, sem duplicar o arquivo.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  if exists(select 1 from public.comercial_historico where id=p_id) then
    if exists(select 1 from public.comercial_historico where id=p_id and empresa_id=p_empresa and pedido_id=p_pedido
      and autor_id=auth.uid() and tipo='conversa') then return p_id; end if;
    raise exception 'Identificador de arquivo inválido';
  end if;
  prefixo := p_empresa::text||'/'||p_pedido::text||'/'||auth.uid()::text||'/'||p_id::text||'/';
  for img in select value from jsonb_array_elements(p_imagens) loop
    if left(coalesce(img->>'path',''),length(prefixo)) <> prefixo
      or position('/' in substring(img->>'path' from length(prefixo)+1)) > 0
      or coalesce(length(img->>'nome'),0) not between 1 and 255 then raise exception 'Imagem inválida'; end if;
    select * into obj from storage.objects where bucket_id='pedido-conversas' and name=img->>'path';
    if not found or coalesce(obj.metadata->>'mimetype','') not in ('image/jpeg','image/png','image/webp')
      or coalesce((obj.metadata->>'size')::bigint,0) not between 1 and 15728640 then raise exception 'Imagem não enviada ou formato inválido'; end if;
    if imagens @> jsonb_build_array(jsonb_build_object('path',img->>'path')) then raise exception 'Imagem repetida'; end if;
    imagens := imagens || jsonb_build_array(jsonb_build_object('path',img->>'path','nome',img->>'nome'));
  end loop;
  select * into a from public.comercial_hist_autor(p_empresa);
  insert into public.comercial_historico(id,empresa_id,pedido_id,pedido_numero,cliente_nome,autor,autor_id,autor_tipo,tipo,descricao,detalhe)
  values(p_id,p_empresa,p_pedido,pedido.numero_pedido,pedido.cliente_nome,a.autor,a.autor_id,a.autor_tipo,'conversa',
    btrim(p_titulo),jsonb_build_object('imagens',imagens,'texto',btrim(coalesce(p_texto,''))));
  return p_id;
end $$;
revoke all on function public.pedido_conversa_arquivar(uuid,uuid,uuid,text,jsonb,text) from public,anon;
grant execute on function public.pedido_conversa_arquivar(uuid,uuid,uuid,text,jsonb,text) to authenticated;

create or replace function public.comercial_historico(p_empresa_id uuid, p_pedido uuid default null, p_projeto uuid default null,
  p_tipo text default null, p_autor text default null, p_de date default null, p_ate date default null, p_busca text default null,
  p_limite int default 500)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare busca text := nullif(lower(btrim(coalesce(p_busca, ''))), '');
begin
  if auth.uid() is null or not public.eh_membro_empresa(p_empresa_id) or not public.funcionario_pode(p_empresa_id, auth.uid(), 'comercial.pedidos.visualizar') then
    raise exception 'Sem permissão para ver o histórico do comercial';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.quando desc) from (
    select * from (
      select h.id, 'pedido' origem, h.pedido_id, null::uuid projeto_id, h.pedido_numero, h.cliente_nome, null::text projeto_nome,
             h.atualizado_em quando, h.criado_em inicio, h.autor, h.autor_tipo, h.tipo, h.descricao, h.detalhe
        from public.comercial_historico h where h.empresa_id = p_empresa_id
      union all
      select h.id, 'catalogo', (select sp.id from public.separacoes_pedidos sp where sp.empresa_id = p.empresa_id and sp.observacoes->>'projeto_catalogo_id' = p.id::text limit 1),
             p.id, null, coalesce(c.nome_razao, 'Equipe'), p.noivos, h.atualizado_em, h.criado_em, h.autor, h.autor_tipo, 'catalogo', h.descricao, '{}'::jsonb
        from public.projetos_historico h join public.projetos p on p.id = h.projeto_id left join public.clientes_empresas c on c.id = p.cliente_id
       where h.empresa_id = p_empresa_id
    ) t
    where (p_pedido is null or t.pedido_id = p_pedido)
      and (p_projeto is null or t.projeto_id = p_projeto)
      and (p_tipo is null or t.tipo = p_tipo)
      and (p_autor is null or t.autor = p_autor)
      and (p_de is null or t.quando >= p_de::timestamp at time zone 'America/Sao_Paulo')
      and (p_ate is null or t.quando < (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo')
      and (busca is null or lower(concat_ws(' ', t.pedido_numero, t.cliente_nome, t.projeto_nome, t.descricao, t.autor)) like '%' || busca || '%')
    order by t.quando desc
    limit greatest(1, least(coalesce(p_limite, 500), 5000))
  ) x), '[]'::jsonb);
end $$;
