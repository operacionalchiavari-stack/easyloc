-- Arquivo privado da análise; pedido e evidência são gravados juntos só após a revisão da equipe.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('pedido-helena','pedido-helena',false,15728640,array['image/png','image/jpeg','image/webp']) on conflict(id) do nothing;

create or replace function public.helena_pedido_arquivo_pode(p_path text,p_gravar boolean default false)
returns boolean language plpgsql stable security definer set search_path=public as $$
declare e uuid; partes text[]:=string_to_array(p_path,'/');
begin
  if auth.uid() is null or not coalesce(seguranca_2fa_ok(),false) or array_length(partes,1)<>3 then return false;end if;
  begin e:=partes[1]::uuid;exception when invalid_text_representation then return false;end;
  if e is null or not eh_membro_empresa(e) or not coalesce(funcionario_pode(e,auth.uid(),'comercial.pedidos.visualizar'),false) then return false;end if;
  if p_gravar then return partes[2]=auth.uid()::text and coalesce(funcionario_pode(e,auth.uid(),'comercial.pedidos.editar'),false)
    and not exists(select 1 from comercial_historico h where h.empresa_id=e and h.detalhe->'imagens' @> jsonb_build_array(jsonb_build_object('path',p_path,'bucket','pedido-helena')));end if;
  return partes[2]=auth.uid()::text or exists(select 1 from comercial_historico h where h.empresa_id=e
    and h.detalhe->'imagens' @> jsonb_build_array(jsonb_build_object('path',p_path,'bucket','pedido-helena')));
end $$;
revoke all on function public.helena_pedido_arquivo_pode(text,boolean) from public,anon;
grant execute on function public.helena_pedido_arquivo_pode(text,boolean) to authenticated;
create policy helena_pedido_ler on storage.objects for select to authenticated using(bucket_id='pedido-helena' and public.helena_pedido_arquivo_pode(name));
create policy helena_pedido_inserir on storage.objects for insert to authenticated with check(bucket_id='pedido-helena' and public.helena_pedido_arquivo_pode(name,true));
create policy helena_pedido_limpar on storage.objects for delete to authenticated using(bucket_id='pedido-helena' and public.helena_pedido_arquivo_pode(name,true));

create or replace function public.pedido_salvar_revisao_helena(p_id uuid,p_pedido jsonb,p_itens jsonb,p_revisao bigint,p_evidencia jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare e uuid:=(p_pedido->>'empresa_id')::uuid; registro uuid:=(p_evidencia->>'id')::uuid;
  salvo jsonb; h comercial_historico; img jsonb; imagens jsonb:='[]'; a record; pedido separacoes_pedidos;prefixo text;
begin
  if e is null or auth.uid() is null or not coalesce(seguranca_2fa_ok(),false) or not eh_membro_empresa(e)
    or not coalesce(funcionario_pode(e,auth.uid(),'comercial.pedidos.editar'),false)
    or not coalesce(funcionario_pode(e,auth.uid(),'comercial.pedidos.visualizar'),false) then raise exception 'Sem permissão para salvar esta revisão' using errcode='42501';end if;
  if registro is null then raise exception 'Revisão sem identificador';end if;
  perform pg_advisory_xact_lock(hashtextextended(registro::text,0));
  select * into h from comercial_historico where id=registro;
  if found then
    if h.empresa_id<>e or h.autor_id is distinct from auth.uid() or h.detalhe->>'origem' is distinct from 'helena_revisao' or (p_id is not null and h.pedido_id<>p_id) then raise exception 'Revisão inválida';end if;
    return h.detalhe->'resultado';
  end if;
  if jsonb_typeof(p_evidencia->'imagens') is distinct from 'array' then raise exception 'Anexe a imagem da solicitação';end if;
  if jsonb_array_length(p_evidencia->'imagens') not between 1 and 4 then raise exception 'Anexe de 1 a 4 imagens';end if;
  if coalesce(length(p_evidencia->>'resumo'),0) not between 1 and 6000 then raise exception 'Resumo da revisão inválido';end if;
  prefixo:=e::text||'/'||auth.uid()::text||'/';
  for img in select value from jsonb_array_elements(p_evidencia->'imagens') loop
    if img->>'bucket' is distinct from 'pedido-helena' or left(coalesce(img->>'path',''),length(prefixo))<>prefixo
      or position('/' in substring(img->>'path' from length(prefixo)+1))>0
      or coalesce(length(img->>'nome'),0) not between 1 and 255 then raise exception 'Imagem da revisão inválida';end if;
    if not exists(select 1 from storage.objects o where o.bucket_id='pedido-helena' and o.name=img->>'path'
      and o.metadata->>'mimetype' in ('image/png','image/jpeg','image/webp') and (o.metadata->>'size')::bigint between 1 and 15728640) then raise exception 'Imagem não enviada';end if;
    imagens:=imagens||jsonb_build_array(jsonb_build_object('bucket','pedido-helena','path',img->>'path','nome',img->>'nome'));
  end loop;
  salvo:=public.pedido_salvar_integrado(p_id,p_pedido,p_itens,p_revisao);
  if salvo->>'id' is null then raise exception 'O pedido não foi salvo';end if;
  select * into pedido from separacoes_pedidos where id=(salvo->>'id')::uuid and empresa_id=e;
  if not found then raise exception 'Pedido não encontrado';end if;
  select * into a from comercial_hist_autor(e);
  insert into comercial_historico(id,empresa_id,pedido_id,pedido_numero,cliente_nome,autor,autor_id,autor_tipo,tipo,descricao,detalhe)
  values(registro,e,pedido.id,pedido.numero_pedido,pedido.cliente_nome,a.autor,a.autor_id,a.autor_tipo,'conversa',
    'Solicitação por imagem · Helena · Revisada e salva',jsonb_build_object('origem','helena_revisao','imagens',imagens,'texto',p_evidencia->>'resumo','resultado',salvo));
  return salvo;
end $$;
revoke all on function public.pedido_salvar_revisao_helena(uuid,jsonb,jsonb,bigint,jsonb) from public,anon;
grant execute on function public.pedido_salvar_revisao_helena(uuid,jsonb,jsonb,bigint,jsonb) to authenticated;
