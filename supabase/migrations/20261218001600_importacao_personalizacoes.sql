begin;

-- Cadastros trazidos do BestLOC não substituem fichas técnicas nem preços já cadastrados.
alter table public.personalizacoes add column importada_bestloc boolean not null default false;
create unique index personalizacoes_bestloc_unica on public.personalizacoes
  (empresa_id,vinculo_id,lower(btrim(tipo)),preco_manual) where importada_bestloc;

alter function public.pedido_importacao_confirmar(uuid,jsonb,jsonb,jsonb,jsonb)
  rename to pedido_importacao_confirmar_sem_personalizacoes;
revoke all on function public.pedido_importacao_confirmar_sem_personalizacoes(uuid,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;

create function public.pedido_importacao_confirmar(p_id uuid,p_pedido jsonb,p_itens jsonb,p_codigos jsonb,p_conferencia jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare x pedido_importacoes; a jsonb; i jsonb; ambientes jsonb:='[]'; linhas jsonb; nome text; valor numeric; pers uuid; item_nome text;
begin
  select * into x from pedido_importacoes where id=p_id for update;
  if not found or not operacao_pode(x.empresa_id,'comercial.pedidos.criar') then raise exception 'Sem permissão para conferir este pedido' using errcode='42501'; end if;
  if x.status<>'conferir' then raise exception 'Este pedido não está mais disponível para conferência'; end if;
  if (p_pedido->>'empresa_id')::uuid is distinct from x.empresa_id then raise exception 'Empresa inválida'; end if;
  for a in select value from jsonb_array_elements(coalesce(p_pedido#>'{observacoes,projeto_comercial,dados,ambientes}','[]')) loop
    linhas:='[]';
    for i in select value from jsonb_array_elements(coalesce(a->'itens','[]')) loop
      if i->>'personalizacao_importada'='true' then
        nome:=btrim(i->>'personalizacao_nome'); valor:=coalesce((i->>'personalizacao_valor')::numeric,0);
        if coalesce(nome,'')='' or length(nome)>300 or valor<0 or valor::text in ('NaN','Infinity','-Infinity') then raise exception 'Revise a personalização importada'; end if;
        select coalesce(descricao_total,produto) into item_nome from itens where id=(i->>'item_id')::uuid and empresa_id=x.empresa_id;
        if not found then raise exception 'Item da personalização não pertence à empresa'; end if;
        insert into personalizacoes(empresa_id,tipo,alvo,vinculo_id,vinculo_nome,descricao_cliente,observacoes,preco_manual_ativo,preco_manual,status,importada_bestloc)
          values(x.empresa_id,nome,'ITEM',(i->>'item_id')::uuid,item_nome,nome,'Importada do sistema anterior. Revisar materiais e etapas antes da produção.',true,valor,'ATIVO',true)
          on conflict(empresa_id,vinculo_id,lower(btrim(tipo)),preco_manual) where importada_bestloc
          do update set importada_bestloc=true
          returning id into pers;
        i:=i||jsonb_build_object('personalizacao_id',pers,'personalizacao_valor',valor);
      end if;
      linhas:=linhas||jsonb_build_array(i);
    end loop;
    ambientes:=ambientes||jsonb_build_array(a||jsonb_build_object('itens',linhas));
  end loop;
  p_pedido:=jsonb_set(p_pedido,'{observacoes,projeto_comercial,dados,ambientes}',ambientes);
  -- Cadastro, vínculo, pedido e auditoria são gravados na mesma transação.
  return pedido_importacao_confirmar_sem_personalizacoes(p_id,p_pedido,p_itens,p_codigos,p_conferencia);
end $$;
revoke all on function public.pedido_importacao_confirmar(uuid,jsonb,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.pedido_importacao_confirmar(uuid,jsonb,jsonb,jsonb,jsonb) to authenticated;
-- Entrada versionada: se a tela chegar antes desta migração, falha sem criar um pedido sem os vínculos.
create function public.pedido_importacao_confirmar_personalizacoes(p_id uuid,p_pedido jsonb,p_itens jsonb,p_codigos jsonb,p_conferencia jsonb) returns jsonb
language sql security invoker set search_path=public,pg_temp as $$
  select public.pedido_importacao_confirmar(p_id,p_pedido,p_itens,p_codigos,p_conferencia);
$$;
revoke all on function public.pedido_importacao_confirmar_personalizacoes(uuid,jsonb,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.pedido_importacao_confirmar_personalizacoes(uuid,jsonb,jsonb,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
