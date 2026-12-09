-- Simulação de saldo negativo no fluxo de caixa (28/11/2026). Marca: documento 'TESTE-NEGATIVO'.
-- Duas contas a pagar grandes (30/11 e 15/12) deixam o saldo previsto negativo nesses dias, e duas contas a receber
-- (02/12 e 18/12) trazem o saldo de volta. Nada é pago: só muda o previsto (calendário, Agenda do dia, Resumo, Gráfico).
-- Apagar: npx supabase db query --linked -f Scripts/remover-teste-saldo-negativo.sql
begin;
set local session_replication_role = replica;
do $$
declare
  emp uuid := 'bb1260f0-99cd-4d17-ab9b-23c299b4c50b';
  cat_p uuid := (select id from fin_categorias where empresa_id = 'bb1260f0-99cd-4d17-ab9b-23c299b4c50b' and chave = 'almoxarifado' limit 1);
  cat_r uuid := (select id from fin_categorias where empresa_id = 'bb1260f0-99cd-4d17-ab9b-23c299b4c50b' and chave = 'locacao' limit 1);
begin
  insert into fin_pagar (empresa_id, origem, fornecedor_nome, documento, descricao, emissao, competencia, vencimento, valor, pago, categoria_id, status, observacoes) values
   (emp, 'manual', 'Simulação · Fornecedor', 'TESTE-NEGATIVO', 'Simulação de saldo negativo · compra grande', current_date, '2026-11-30', '2026-11-30', 120000, 0, cat_p, 'pendente', 'TESTE-SALDO-NEGATIVO-20261128'),
   (emp, 'manual', 'Simulação · Fornecedor', 'TESTE-NEGATIVO', 'Simulação de saldo negativo · reforma do galpão', current_date, '2026-12-15', '2026-12-15', 145000, 0, cat_p, 'pendente', 'TESTE-SALDO-NEGATIVO-20261128');
  insert into fin_receber (empresa_id, origem, componente, cliente_nome, documento, descricao, emissao, competencia, vencimento, valor, recebido, categoria_id, status, observacoes) values
   (emp, 'manual', 'outro', 'Simulação · Cliente', 'TESTE-NEGATIVO', 'Simulação de saldo negativo · recebimento', current_date, '2026-12-02', '2026-12-02', 130000, 0, cat_r, 'aberto', 'TESTE-SALDO-NEGATIVO-20261128'),
   (emp, 'manual', 'outro', 'Simulação · Cliente', 'TESTE-NEGATIVO', 'Simulação de saldo negativo · recebimento', current_date, '2026-12-18', '2026-12-18', 150000, 0, cat_r, 'aberto', 'TESTE-SALDO-NEGATIVO-20261128');
end $$;
commit;
