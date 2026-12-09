-- Desfaz Scripts/teste-posicao-final-9.sql (volta as confirmações do pedido 9 como estavam).
begin;
update logistica_confirmacoes l set itens=b.itens from teste_pf9_backup b where b.id=l.id;
drop table teste_pf9_backup;
commit;
