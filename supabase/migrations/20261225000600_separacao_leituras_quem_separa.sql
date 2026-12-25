-- 25/12/2026: gravar o histórico das leituras da separação (separacoes_leituras) pedia 'logistica.separacao.criar', que não existe
-- no catálogo de permissões: só o administrador conseguia. Criar vale como 'separar' (executar), como já era o editar.
CREATE OR REPLACE FUNCTION public.funcionario_tabela_permitida(p_empresa uuid, p_tabela text, p_acao text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f funcionarios_acesso; prefixo text; acao text;
begin
 -- acoes do SQL
 p_acao := case lower(coalesce(p_acao,'')) when 'select' then 'visualizar' when 'insert' then 'editar' when 'update' then 'editar' when 'delete' then 'editar' else p_acao end;
 select * into f from funcionarios_acesso where id=auth.uid();
 if f.id is null then return true; end if;
 if not f.ativo or f.empresa_id<>p_empresa then return false; end if;
 if p_tabela in ('usuarios_empresas','usuarios') then return p_acao='visualizar'; end if;
 if p_tabela in ('permissoes_usuario','permissoes_perfil','usuarios_perfis','perfis_acesso','logs_permissoes') then
  return p_acao='visualizar' or public.funcionario_pode(p_empresa,auth.uid(),'configuracoes.permissoes.editar'); end if;
 if p_tabela in ('assinaturas','configuracoes_empresa','empresas_configuracoes') and p_acao='visualizar' then return true; end if;
 -- 25/12/2026: as regras de logística (dias para liberar a separação, conferência às cegas, carregamento sem caminhão)
 -- valem para todas as telas da operação; quem é da empresa lê (não altera).
 if p_tabela='empresa_logistica_regras' and p_acao='visualizar' then return true; end if;
 -- Itens (conferência geral 24/12/2026): ver nome, foto e medidas das peças é necessário em toda a operação (conferência,
 -- entregas, ocorrências, acervo, compras). Ler vale para qualquer funcionário ativo; editar continua com o Cadastro de Itens.
 if p_tabela in ('itens','itens_fotos','kit_itens') and p_acao='visualizar' then return true; end if;
 if p_tabela='caminhoes' and p_acao='visualizar' and (public.funcionario_pode(p_empresa,auth.uid(),'logistica.cronograma.visualizar') or public.funcionario_pode(p_empresa,auth.uid(),'logistica.expedicao.visualizar')) then return true; end if;
 -- Compras (conferência geral 24/12/2026): a tela abre pela permissão de Compras; vale ela ou a do Almoxarifado (como antes)
 if p_tabela='almoxarifado_compras' and (public.funcionario_pode(p_empresa,auth.uid(),'estoque.compras.'||p_acao) or (p_acao='editar' and (public.funcionario_pode(p_empresa,auth.uid(),'estoque.compras.criar') or public.funcionario_pode(p_empresa,auth.uid(),'estoque.compras.receber')))) then return true; end if;
 prefixo := case
  when p_tabela like 'clientes%' then 'comercial.clientes'
  when p_tabela like 'locais%' then 'comercial.locais'
  when p_tabela like 'contratos%' then 'comercial.contratos'
  when p_tabela like 'pedido%' or p_tabela='servicos_adicionais' then 'comercial.pedidos'
  when p_tabela in ('itens','itens_fotos','itens_modelos_3d','kit_itens','itens_patrimonios') then 'estoque.itens'
  when p_tabela in ('itens_precos','tabelas_preco') then 'estoque.tabelas_preco'
  when p_tabela='fornecedores' then 'estoque.fornecedores'
  when p_tabela='insumos' or p_tabela like 'personalizacoes%' then 'estoque.insumos'
  when p_tabela like 'almoxarifado%' then 'estoque.almoxarifado'
  when p_tabela like 'separacoes%' then 'logistica.separacao'
  when p_tabela='cronograma_logistico' then 'logistica.cronograma'
  when p_tabela='logistica_expedicoes' then 'logistica.expedicao'
  when p_tabela in ('planejamentos_logisticos','caminhoes','categorias_caminhao','categorias_montagem','empresa_logistica_regras') then 'logistica.planejamento'
  when p_tabela like 'rh_ocorrencias%' or p_tabela like 'rh_solicit%' or p_tabela='rh_anexos' then 'rh.ocorrencias'
  when p_tabela like 'rh_colaborador%' or p_tabela='colaboradores' then 'rh.colaboradores'
  when p_tabela like 'payment_gateway%' then 'configuracoes.integracoes.gateways_pagamento'
  when p_tabela='empresa_financeiro' then 'financeiro.fluxo'
  when p_tabela like 'zapi_%' then 'configuracoes.integracoes.whatsapp'
  when p_tabela='studio_projetos' then 'ia.studio'
  when p_tabela like 'ia_%' then 'ia.lia'
  when p_tabela='catalogo_acessos' then 'comercial.catalogo'
  else 'configuracoes.empresa' end;
 -- quem faz pedidos precisa ler as regras de frete, montagem e desconto (senão o pedido saía com frete e montagem zerados)
 if p_acao='visualizar' and p_tabela in ('categorias_caminhao','categorias_montagem','empresa_financeiro') and public.funcionario_pode(p_empresa,auth.uid(),'comercial.pedidos.visualizar') then return true; end if;
 if p_acao='visualizar' and prefixo='estoque.itens' and public.funcionario_pode(p_empresa,auth.uid(),'comercial.catalogo.visualizar') then return true; end if;
 acao := case when prefixo='ia.lia' then 'usar' when p_acao='editar' and prefixo='estoque.almoxarifado' then 'movimentar'
 when p_acao in ('editar','criar') and prefixo='logistica.separacao' then 'executar' when p_acao in ('editar','criar') and prefixo='logistica.expedicao' then 'distribuir'
 when p_acao='editar' and prefixo='rh.ocorrencias' then 'criar' when p_acao='editar' and prefixo='ia.studio' then 'gerar' else p_acao end;
 return public.funcionario_pode(p_empresa,auth.uid(),prefixo||'.'||acao);
end; $function$;
