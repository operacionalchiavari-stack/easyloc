begin;
create function public.parceiro_reserva_logistica_atualizar(p_token text,p_reserva uuid,p_tipo text,p_quantidade integer,p_anterior integer) returns jsonb
language plpgsql security definer set search_path=public as $$
declare s app_sessoes:=parceiro_portal_permitir_(p_token,'operacao'); r parceiro_reservas; saida integer; volta integer; anterior integer;
begin
  if p_tipo is null or p_tipo not in ('separacao','retirada','devolucao') then raise exception 'Campo inválido.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(s.fornecedor_id::text,17));
  select * into r from parceiro_reservas where id=p_reserva and fornecedor_id=s.fornecedor_id and empresa_id=s.empresa_id for update;
  if r.id is null or r.cancelada then raise exception 'Reserva indisponível.'; end if;
  if p_quantidade is null or p_quantidade<0 or p_quantidade>r.quantidade then raise exception 'Informe uma quantidade entre 0 e %.',r.quantidade; end if;
  select coalesce(sum((dados->>'quantidade')::integer) filter(where tipo='retirada'),0),coalesce(sum((dados->>'quantidade')::integer) filter(where tipo='devolucao'),0)
    into saida,volta from parceiro_portal_registros where reserva_id=r.id and lado='parceiro' and situacao<>'recusada' and tipo in ('retirada','devolucao');
  anterior:=case p_tipo when 'separacao' then r.quantidade_separada when 'retirada' then saida else volta end;
  if p_anterior is distinct from anterior then raise exception 'A quantidade foi alterada em outro acesso. Atualize a página.'; end if;
  if p_tipo='separacao' then
    perform parceiro_reserva_separar(p_token,p_reserva,p_quantidade);r.quantidade_separada:=p_quantidade;
  else
    if p_tipo='retirada' then saida:=p_quantidade; else volta:=p_quantidade; end if;
    if volta>saida then raise exception 'A quantidade devolvida não pode ultrapassar a retirada.'; end if;
    if p_quantidade<>anterior then
      insert into parceiro_portal_registros(empresa_id,fornecedor_id,tipo,reserva_id,item_id,dados,autor,situacao)
        values(s.empresa_id,s.fornecedor_id,p_tipo,r.id,r.item_id,jsonb_build_object('quantidade',p_quantidade-anterior,'anterior',anterior,'total',p_quantidade,'descricao','Quantidade atualizada na reserva'),s.nome,'enviada');
    end if;
  end if;
  return jsonb_build_object('separado',r.quantidade_separada,'retirado',saida,'devolvido',volta,'pendente',saida-volta);
end $$;
revoke all on function public.parceiro_reserva_logistica_atualizar(text,uuid,text,integer,integer) from public;
grant execute on function public.parceiro_reserva_logistica_atualizar(text,uuid,text,integer,integer) to anon,authenticated;
commit;
