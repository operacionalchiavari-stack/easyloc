-- Desfaz Scripts/teste-sublocacoes-fechamento.sql: tira os itens sublocados simulados dos pedidos e apaga as contas
-- a pagar e custos de evento gerados por eles (se já entraram num fechamento, desfaça a unificação antes).
begin;
set local session_replication_role = replica;
update separacoes_pedidos p set observacoes = jsonb_set(p.observacoes, '{projeto_comercial,dados,terceirizados}',
  coalesce((select jsonb_agg(t) from jsonb_array_elements(p.observacoes->'projeto_comercial'->'dados'->'terceirizados') t where t->>'simulacao' is distinct from 'TESTE-SUBLOC-20261128'), '[]'::jsonb))
 where p.observacoes->'projeto_comercial'->'dados'->'terceirizados' @> '[{"simulacao":"TESTE-SUBLOC-20261128"}]';
delete from fin_custos_evento where pagar_id in (select id from fin_pagar where origem = 'sublocacao' and fornecedor_id in (select id from fornecedores where observacoes = 'TESTE-TERCEIRIZACOES'));
delete from fin_fechamento_linhas where titulo_id in (select id from fin_pagar where origem = 'sublocacao' and fornecedor_id in (select id from fornecedores where observacoes = 'TESTE-TERCEIRIZACOES'));
delete from fin_fechamento_itens where titulo_id in (select id from fin_pagar where origem = 'sublocacao' and fornecedor_id in (select id from fornecedores where observacoes = 'TESTE-TERCEIRIZACOES'));
delete from fin_pagar where origem = 'sublocacao' and fornecedor_id in (select id from fornecedores where observacoes = 'TESTE-TERCEIRIZACOES');
commit;
