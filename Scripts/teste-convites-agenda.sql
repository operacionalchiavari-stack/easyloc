-- Exemplos de convite e tarefa para o login demo@acervo.com.br (19/12/2026). Apagar: Scripts/remover-teste-convites-agenda.sql
do $$
declare emp uuid := '1844507d-b5d7-4693-bfef-f27df2a3c0f4'; eu uuid; a record; b record; r1 uuid; r2 uuid; g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid();
begin
 select id into eu from auth.users where email='demo@acervo.com.br';
 select id, nome into a from funcionarios_acesso where empresa_id=emp and ativo and nome ilike 'Camila%' limit 1;
 select id, nome into b from funcionarios_acesso where empresa_id=emp and ativo and nome ilike 'Bruno%' limit 1;
 insert into reunioes(empresa_id,titulo,pauta,inicio,duracao_min,local,visibilidade,organizador_id,organizador_nome)
 values (emp,'Alinhamento da triagem de janeiro','[TESTE-CONVITES-AGENDA] Escala da equipe e pedidos da primeira semana.','2026-12-21 10:00-03','60','Sala de reunião do galpão','participantes',a.id,a.nome) returning id into r1;
 insert into reunioes(empresa_id,titulo,pauta,inicio,duracao_min,local,visibilidade,organizador_id,organizador_nome)
 values (emp,'Visita técnica · Quinta das Araucárias','[TESTE-CONVITES-AGENDA] Conferir acesso do caminhão e o ponto da montagem.','2026-12-23 14:30-03','90','Quinta das Araucárias','participantes',b.id,b.nome) returning id into r2;
 insert into reuniao_participantes(reuniao_id,empresa_id,funcionario_id,nome,resposta,respondido_em) values
  (r1,emp,a.id,a.nome,'confirmado',now()),(r1,emp,eu,'Demonstração','pendente',null),(r1,emp,b.id,b.nome,'confirmado',now()),
  (r2,emp,b.id,b.nome,'confirmado',now()),(r2,emp,eu,'Demonstração','pendente',null);
 insert into reuniao_tarefas(reuniao_id,empresa_id,descricao,responsavel_id,responsavel_nome,prazo,prazo_hora,observacao,origem,criado_por,criado_por_nome,grupo_id) values
  (null,emp,'Revisar a lista de toalhas do pedido 48',eu,'Demonstração','2026-12-22','16:00','[TESTE-CONVITES-AGENDA] Conferir se as cores batem com o pedido.','agenda',a.id,a.nome,g1),
  (null,emp,'Enviar o orçamento da sublocação de tendas',eu,'Demonstração','2026-12-18',null,'[TESTE-CONVITES-AGENDA] O cliente pediu até sexta.','agenda',b.id,b.nome,g2);
end $$;
