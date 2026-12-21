begin;
alter table public.parceiro_reservas add column quantidade_avariada integer not null default 0 check(quantidade_avariada>=0);
update public.parceiro_reservas r set quantidade_avariada=least(r.quantidade,
  (select coalesce(sum(a.quantidade),0) from parceiro_avarias a where a.pedido_id=r.pedido_id and a.item_id=r.item_id and a.fornecedor_id=r.fornecedor_id and a.empresa_id=r.empresa_id and a.situacao<>'contestada'));
do $$
declare original text; updated text;
begin
  select pg_get_functiondef('public.parceiro_reserva_logistica_atualizar(text,uuid,text,integer,integer)'::regprocedure) into original;
  updated:=replace(original,$old$('separacao','retirada','devolucao')$old$,$new$('separacao','retirada','devolucao','avaria')$new$);
  updated:=replace(updated,$old$when 'retirada' then saida else volta end$old$,$new$when 'retirada' then saida when 'avaria' then r.quantidade_avariada else volta end$new$);
  updated:=replace(updated,$old$  else
    if p_tipo='retirada'$old$,$new$  elsif p_tipo='avaria' then
    update parceiro_reservas set quantidade_avariada=p_quantidade,atualizado_em=now() where id=r.id;
    r.quantidade_avariada:=p_quantidade;
    if p_quantidade<>anterior then
      insert into parceiro_portal_registros(empresa_id,fornecedor_id,tipo,reserva_id,item_id,dados,autor,situacao)
        values(s.empresa_id,s.fornecedor_id,'avaria_quantidade',r.id,r.item_id,jsonb_build_object('quantidade',p_quantidade,'anterior',anterior,'descricao','Quantidade avariada na reserva'),s.nome,'conferida');
    end if;
  else
    if p_tipo='retirada'$new$);
  updated:=replace(updated,$old$'pendente',saida-volta)$old$,$new$'pendente',saida-volta,'avaria',r.quantidade_avariada)$new$);
  if updated=original or position('elsif p_tipo=''avaria''' in updated)=0 then raise exception 'Não foi possível atualizar o campo de avaria.'; end if;
  execute updated;
  select pg_get_functiondef('public.parceiro_historico_completo(text,uuid,integer,text)'::regprocedure) into original;
  updated:=replace(original,$old$r.tipo in ('catalogo','substituicao','ocorrencia')$old$,$new$r.tipo in ('catalogo','substituicao','ocorrencia','avaria_quantidade')$new$);
  updated:=replace(updated,$old$p_grupo='avarias' and dados->>'tipo'='avaria'$old$,$new$p_grupo='avarias' and dados->>'tipo' in ('avaria','avaria_quantidade')$new$);
  if updated=original then raise exception 'Não foi possível atualizar o histórico de avarias.'; end if;
  execute updated;
end $$;
commit;
