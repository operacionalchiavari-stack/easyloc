-- 3 CNPJs fictícios para ver a aba Financeiro › CNPJs (28/11/2026). Apagar: Scripts/remover-teste-cnpjs.sql
insert into fin_cnpjs (id, empresa_id, razao_social, cnpj, prioridade, entrada_min, entrada_max, saida_min, saida_max, observacoes) values
 ('7e570000-0000-4000-8000-000000000c01', 'bb1260f0-99cd-4d17-ab9b-23c299b4c50b', 'Chiavari Locações Ltda',   '12345678000195', 1, 80000, 150000, 20000, 60000, 'TESTE-CNPJS-20261128'),
 ('7e570000-0000-4000-8000-000000000c02', 'bb1260f0-99cd-4d17-ab9b-23c299b4c50b', 'Chiavari Serviços ME',     '23456789000195', 2, 30000,  60000,  5000, 20000, 'TESTE-CNPJS-20261128'),
 ('7e570000-0000-4000-8000-000000000c03', 'bb1260f0-99cd-4d17-ab9b-23c299b4c50b', 'Chiavari Eventos Eireli',  '34567891000184', 3,     0,   null,     0,  null, 'TESTE-CNPJS-20261128')
on conflict (id) do nothing;
update fin_contas set cnpj_id = '7e570000-0000-4000-8000-000000000c01' where id = '971d56de-cd5a-44dd-89b9-fdab49631e6a';
update fin_contas set cnpj_id = '7e570000-0000-4000-8000-000000000c02' where id = 'bac13940-7962-4a09-858c-420c59fcb11c';
update fin_contas set cnpj_id = '7e570000-0000-4000-8000-000000000c03' where id = 'ca316a3b-5e70-409b-b563-6763be7a8d1e';
