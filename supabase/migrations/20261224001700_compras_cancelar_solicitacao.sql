-- Conferência geral (24/12/2026): uma solicitação de compra repetida ou errada não tinha como ser cancelada.
-- compras_galpao ganha a ação 'cancelar' (motivo obrigatório): quem pediu, enquanto Compras ainda não cotou;
-- ou Compras, enquanto não há cotação/compra.
do $$
declare def text; antes text := $q$ elsif p_acao<>'criar' then raise exception 'Operação inválida';end if;$q$;
begin
  def := pg_get_functiondef('public.compras_galpao(uuid,text,jsonb)'::regprocedure);
  if position(antes in def) = 0 then raise exception 'trecho de compras_galpao não encontrado'; end if;
  def := replace(def, antes, $q$ elsif p_acao='cancelar' then
  select * into r from compras_registros where id=nullif(p_dados->>'id','')::uuid and empresa_id=p_empresa and tipo='necessidade' for update;
  if r.id is null then raise exception 'Solicitação não encontrada';end if;
  if length(trim(coalesce(p_dados->>'motivo','')))<5 then raise exception 'Escreva o motivo do cancelamento';end if;
  if r.status='cancelada' then raise exception 'A solicitação já está cancelada';end if;
  if r.dados->>'origem' is distinct from 'solicitacao' then raise exception 'Só solicitações de compra podem ser canceladas aqui';end if;
  if not (pode_compras and funcionario_tabela_permitida(p_empresa,'almoxarifado_compras','update'))
     and not (r.criado_por=auth.uid() and r.status in ('pendente','aguardando_vinculo','aguardando_aprovacao')) then
    raise exception 'Sem permissão para cancelar esta solicitação' using errcode='42501';end if;
  if r.status in ('em_cotacao','cotada','comprada','aguardando_recebimento','recebida_parcial','atendida')
     or coalesce((r.dados->>'quantidade_comprada')::numeric,0)>0 then
    raise exception 'Esta solicitação já está em cotação ou compra. Cancele a cotação ou o pedido de compra antes.';end if;
  update compras_registros set status='cancelada', updated_at=now(),
    dados=dados||jsonb_build_object('cancelamento',jsonb_build_object('motivo',left(trim(p_dados->>'motivo'),500),'por',auth.uid(),'por_nome',almox_nome_usuario(p_empresa),'em',now()))
   where id=r.id returning * into r;
  insert into compras_auditoria(empresa_id,acao,registro_id) values(p_empresa,'solicitacao_cancelada',r.id);
  return compras_json(r);
 $q$ || antes);
  execute def;
end $$;
