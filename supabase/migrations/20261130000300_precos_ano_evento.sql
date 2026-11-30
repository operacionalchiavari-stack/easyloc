-- A tabela anual pertence ao ano do evento, inclusive quando já está arquivada
-- ou quando o evento é do próximo ano. A tabela ativa é só o padrão sem evento.
create or replace function public.pedido_precos_evento(p_empresa_id uuid, p_data_evento date)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare tabela public.tabelas_preco; precos jsonb; valores boolean;
begin
  if auth.uid() is null or not eh_membro_empresa(p_empresa_id) or not (
    funcionario_pode(p_empresa_id,auth.uid(),'comercial.pedidos.visualizar') or
    funcionario_pode(p_empresa_id,auth.uid(),'comercial.pedidos.criar')) then
    raise exception 'Sem permissão para consultar os preços do pedido' using errcode='42501';
  end if;
  if p_data_evento is null then raise exception 'Informe a data do evento para consultar os preços'; end if;
  select * into tabela from public.tabelas_preco t
    where t.empresa_id=p_empresa_id and t.ano_referencia=extract(year from p_data_evento)::int
      and (t.vigencia_inicio is null or t.vigencia_inicio<=p_data_evento)
      and (t.vigencia_fim is null or t.vigencia_fim>=p_data_evento)
    order by t.ativa desc,t.updated_at desc,t.id limit 1;
  if tabela.id is null then
    raise exception 'Cadastre a tabela de preços de % para este evento. A tabela de outro ano não será aplicada.',extract(year from p_data_evento)::int;
  end if;
  valores:=funcionario_pode(p_empresa_id,auth.uid(),'comercial.pedidos.valores');
  if valores then
    select coalesce(jsonb_object_agg(ip.item_id::text,ip.valor_locacao),'{}'::jsonb) into precos
      from public.itens_precos ip join public.itens i on i.id=ip.item_id and i.empresa_id=p_empresa_id
      where ip.empresa_id=p_empresa_id and ip.tabela_preco_id=tabela.id;
  else precos:='{}'::jsonb; end if;
  return jsonb_build_object('tabela_id',tabela.id,'nome',tabela.nome,'ano',tabela.ano_referencia,'valores',valores,'precos',precos);
end $$;
revoke all on function public.pedido_precos_evento(uuid,date) from public,anon;
grant execute on function public.pedido_precos_evento(uuid,date) to authenticated;
