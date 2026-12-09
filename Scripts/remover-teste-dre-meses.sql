-- Apaga os dados de teste da DRE mês a mês (Scripts/teste-dre-meses.sql).
begin;
set local session_replication_role = replica;
delete from fin_baixas where observacoes = 'TESTE-DRE-20261127';
delete from fin_receber where observacoes = 'TESTE-DRE-20261127';
delete from fin_pagar where observacoes = 'TESTE-DRE-20261127';
commit;
