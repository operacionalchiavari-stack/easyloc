-- Conferência geral (24/12/2026): várias telas liam a tabela funcionarios_acesso direto pelo navegador (nome e foto de
-- quem registrou, lista do Controle RH, responsáveis do pós-venda, quem negociou o BV...). Essa tabela é fechada para o
-- navegador (CPF, salário, PIN), então todas recebiam "sem permissão" e ficavam sem nomes/fotos.
-- Visão só com o que é público dentro da empresa, para qualquer pessoa da própria empresa.
create or replace view public.funcionarios_publico as
select f.id, f.empresa_id, f.nome, f.setor, f.cargo, f.ativo, f.foto_url, f.equipe_operacional, f.lider_operacao
  from public.funcionarios_acesso f
 where public.eh_membro_empresa(f.empresa_id);

revoke all on public.funcionarios_publico from public, anon;
grant select on public.funcionarios_publico to authenticated, service_role;
comment on view public.funcionarios_publico is 'Nome, setor, cargo, foto e situação dos funcionários da empresa de quem consulta (sem dados sensíveis).';
