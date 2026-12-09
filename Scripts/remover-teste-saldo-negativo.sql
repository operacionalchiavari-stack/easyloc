-- Apaga a simulação de saldo negativo (Scripts/teste-saldo-negativo.sql).
begin;
set local session_replication_role = replica;
delete from fin_receber where observacoes = 'TESTE-SALDO-NEGATIVO-20261128';
delete from fin_pagar where observacoes = 'TESTE-SALDO-NEGATIVO-20261128';
commit;
