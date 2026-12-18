-- Estrutura mínima das fontes reais; sem dados de empresas.
create table public.empresas(
 id uuid primary key
);
create table public.funcionarios_acesso(
 id uuid primary key,
 empresa_id uuid,
 nome text,
 setor text,
 ativo boolean
);
create table public.rh_cadastro_opcoes(
 id uuid primary key,
 empresa_id uuid,
 nome text,
 tipo text,
 ativo boolean
);
create table public.operacao_etapas(
 id uuid primary key,
 empresa_id uuid,
 data date,
 hora time without time zone,
 nome text
);
create table public.acervo_inventarios(
 id uuid primary key,
 empresa_id uuid,
 status text,
 aprovado_em timestamp with time zone,
 nome text
);
create table public.producao_etapas(
 empresa_id uuid,
 setor text,
 concluida_em timestamp with time zone,
 id uuid primary key,
 nome text,
 responsavel uuid,
 estado text,
 quantidade_feita numeric,
 fim_previsto timestamp with time zone,
 iniciada_em timestamp with time zone
);
create table public.acervo_os(
 empresa_id uuid,
 setor text,
 concluido_em timestamp with time zone,
 id uuid primary key,
 numero bigint,
 concluido_por uuid,
 status text,
 quantidade numeric,
 prazo date,
 criado_em timestamp with time zone,
 criado_por uuid
);
create table public.separacoes_pedidos(
 empresa_id uuid,
 criado_por uuid,
 criado_em timestamp with time zone,
 id uuid primary key,
 numero_pedido text,
 status_comercial text,
 status text,
 valor_total numeric
);
create table public.comercial_contatos(
 empresa_id uuid,
 autor_id uuid,
 criado_em timestamp with time zone,
 id uuid primary key
);
create table public.comercial_retornos(
 empresa_id uuid,
 responsavel_id uuid,
 prazo date,
 id uuid primary key,
 concluido_em timestamp with time zone
);
create table public.acervo_retornos(
 empresa_id uuid,
 quantidade numeric,
 criado_em timestamp with time zone,
 id uuid primary key,
 tipo text,
 estado text
);
create table public.qualidade_inspecoes(
 empresa_id uuid,
 criado_por uuid,
 criado_em timestamp with time zone,
 id uuid primary key,
 dados jsonb
);
create table public.acervo_inventario_itens(
 empresa_id uuid,
 inventario_id uuid,
 contado_por uuid,
 contado numeric,
 item_id uuid,
 saldo_base numeric
);
create table public.capas_contagens(
 empresa_id uuid,
 usuario_id uuid,
 concluida_em timestamp with time zone,
 id uuid primary key,
 etapa text,
 danificadas integer,
 protecao_aplicada boolean
);
create table public.controle_rh_ocorrencias(
 empresa_id uuid,
 data_ocorrencia date,
 id uuid primary key,
 tipo text,
 funcionario_id uuid,
 setor text
);
create table public.operacao_apontamentos(
 empresa_id uuid,
 etapa_id uuid,
 funcionario_id uuid,
 inicio timestamp with time zone,
 id uuid primary key,
 fim timestamp with time zone
);
create table public.operacao_registros(
 empresa_id uuid,
 criado_em timestamp with time zone,
 id uuid primary key,
 tipo text
);
create table public.posvenda_contatos(
 empresa_id uuid,
 feito_por uuid,
 concluido_em timestamp with time zone,
 id uuid primary key,
 prazo date,
 atencao boolean
);
create table public.almox_recebimentos(
 empresa_id uuid,
 concluido_por uuid,
 concluido_em timestamp with time zone,
 id uuid primary key,
 numero bigint,
 valor_total numeric
);
create table public.fin_baixas(
 empresa_id uuid,
 valor numeric,
 data date,
 id uuid primary key,
 tipo text,
 estornado_em timestamp with time zone,
 juros numeric,
 desconto numeric
);
create table public.fin_receber(
 empresa_id uuid,
 aberto numeric,
 vencimento date,
 id uuid primary key,
 cancelado_em timestamp with time zone
);
create table public.fin_pagar(
 empresa_id uuid,
 aberto numeric,
 vencimento date,
 id uuid primary key,
 cancelado_em timestamp with time zone
);
create table public.operacao_casos_automaticos(
 empresa_id uuid,
 primeira_deteccao timestamp with time zone,
 id uuid primary key,
 dados jsonb
);
