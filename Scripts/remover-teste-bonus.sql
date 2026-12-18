-- Apaga os pedidos e personalizações de teste do Bônus (lote TESTE-BONUS-20261217, empresa Acervo Demonstração).
-- Uso: npx supabase db query --linked -f Scripts/remover-teste-bonus.sql
begin;
create temp table _tb on commit drop as
  select id from separacoes_pedidos
   where empresa_id='1844507d-b5d7-4693-bfef-f27df2a3c0f4' and observacoes->>'teste_bonus'='TESTE-BONUS-20261217';

-- Produção (as ordens nascidas das personalizações)
delete from producao_materiais where etapa_id in (select e.id from producao_etapas e join producao_itens i on i.id=e.producao_item_id where i.pedido_id in (select id from _tb));
delete from producao_pacotes where etapa_id in (select e.id from producao_etapas e join producao_itens i on i.id=e.producao_item_id where i.pedido_id in (select id from _tb));
delete from producao_etapas where producao_item_id in (select id from producao_itens where pedido_id in (select id from _tb));
delete from producao_itens where pedido_id in (select id from _tb);

-- Contas a receber geradas pelo pedido
delete from fin_compensacoes where receber_id in (select id from fin_receber where pedido_id in (select id from _tb));
delete from fin_posicoes_finais where pedido_id in (select id from _tb);
delete from fin_receber where pedido_id in (select id from _tb);

-- Tudo o mais que aponta para o pedido sem apagar junto
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tab, a.attname as col
      from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
     where c.contype='f' and c.confrelid='public.separacoes_pedidos'::regclass and c.confdeltype in ('a','r')
       and c.conrelid<>'public.separacoes_pedidos'::regclass
  loop
    execute format('delete from %s where %I in (select id from _tb)', r.tab, r.col);
  end loop;
end $$;

delete from comercial_historico where pedido_id in (select id from _tb);
delete from separacoes_pedidos where id in (select id from _tb);
delete from personalizacoes where empresa_id='1844507d-b5d7-4693-bfef-f27df2a3c0f4' and observacoes='TESTE-BONUS-20261217';
commit;
