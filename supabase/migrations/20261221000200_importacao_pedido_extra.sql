-- Importação de pedidos (21/12/2026): um PDF pode ser marcado como pedido extra de um pedido que já está no sistema com o
-- mesmo número (ex.: 1845 e 1845/2). Nesse caso o número repetido é aceito e o pedido_salvar_integrado cria o extra
-- (numera 1845/2, 1845/3… e copia cliente, local, evento e coleta do principal).
create or replace function public.pedido_importacao_confirmar_sem_personalizacoes(p_id uuid, p_pedido jsonb, p_itens jsonb, p_codigos jsonb, p_conferencia jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare x pedido_importacoes; r jsonb; quem text; principal separacoes_pedidos;
begin
  select * into x from pedido_importacoes where id=p_id for update;
  if not found or not operacao_pode(x.empresa_id,'comercial.pedidos.criar') then raise exception 'Sem permissão para conferir este pedido' using errcode='42501'; end if;
  if x.status='abastecido' then raise exception 'Este pedido já foi conferido por % e está no sistema', x.conferido_por_nome; end if;
  if x.status<>'conferir' then raise exception 'Este pedido ainda não está pronto para conferência'; end if;
  if (p_pedido->>'empresa_id')::uuid is distinct from x.empresa_id then raise exception 'Empresa inválida'; end if;
  if coalesce(p_pedido->>'pedido_origem_id','')<>'' then
    select * into principal from separacoes_pedidos where id=(p_pedido->>'pedido_origem_id')::uuid and empresa_id=x.empresa_id;
    if not found then raise exception 'O pedido principal não foi encontrado'; end if;
    if principal.pedido_origem_id is not null then raise exception 'O pedido % já é um pedido extra', principal.numero_pedido; end if;
    if principal.numero_pedido is distinct from p_pedido->>'numero_pedido' then
      raise exception 'O pedido extra precisa ter o mesmo número do principal (%)', principal.numero_pedido; end if;
  elsif exists(select 1 from separacoes_pedidos where empresa_id=x.empresa_id and numero_pedido=p_pedido->>'numero_pedido') then
    raise exception 'Já existe um pedido número % no sistema', p_pedido->>'numero_pedido'; end if;
  quem:=pedido_importacao_nome(x.empresa_id);
  r:=pedido_salvar_integrado(null, jsonb_set(p_pedido,'{observacoes,importacao}', jsonb_build_object('id',x.id,'arquivo',x.arquivo_nome,
      'numero_origem',x.numero_origem,'conferido_por',auth.uid(),'conferido_por_nome',quem,'conferido_em',now())), p_itens, null);
  insert into pedido_importacao_codigos(empresa_id,codigo,item_id,atualizado_por)
    select distinct on (c->>'codigo') x.empresa_id,c->>'codigo',i.id,auth.uid() from jsonb_array_elements(coalesce(p_codigos,'[]')) c
      join itens i on i.id=(c->>'item_id')::uuid and i.empresa_id=x.empresa_id where coalesce(c->>'codigo','')<>''
    on conflict(empresa_id,codigo) do update set item_id=excluded.item_id,atualizado_em=now(),atualizado_por=excluded.atualizado_por;
  update pedido_importacoes set status='abastecido',pedido_id=(r->>'id')::uuid,conferencia=p_conferencia,
    conferido_por=auth.uid(),conferido_por_nome=quem,conferido_em=now() where id=x.id;
  return r || jsonb_build_object('conferido_por',quem);
end $$;
