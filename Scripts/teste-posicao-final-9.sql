-- Divergências de exemplo no pedido 9 para ver a Posição final (29/11/2026). Desfazer: Scripts/remover-teste-posicao-final-9.sql
begin;
create table if not exists teste_pf9_backup as
  select id, itens from logistica_confirmacoes where pedido_id='4e4f054f-3e4f-49c8-856a-418749d22373';
alter table teste_pf9_backup enable row level security;
-- coleta: 2 cadeiras Argus danificadas e 1 almofada Haus não coletada
update logistica_confirmacoes l set itens=(
  select jsonb_agg(case
    when x->>'item_id'='d5074734-b973-4815-a2b1-42927e6d4f85' then x||'{"danificado":2,"observacao":"Assento de palhinha rasgado"}'::jsonb
    when x->>'item_id'='3a09ef40-1b81-4398-a98b-edf521a9686e' then x||'{"coletado":3,"nao_coletado":1,"observacao":"Não estava no local na coleta"}'::jsonb
    else x end order by o) from jsonb_array_elements(l.itens) with ordinality t(x,o))
 where id='993e322a-3eee-4be4-987c-1f2f6109dcb0';
-- entrega: base da mesa Elô entregue 1 de 2
update logistica_confirmacoes l set itens=(
  select jsonb_agg(case when x->>'item_id'='ec81772b-6995-4ea5-aaf1-e1a80085c554'
    then x||'{"entregue":1,"observacao":"Cliente pediu só uma na montagem"}'::jsonb else x end order by o)
  from jsonb_array_elements(l.itens) with ordinality t(x,o))
 where id='16cd8c40-45c3-4a13-8d32-7dedc14846e5';
commit;
