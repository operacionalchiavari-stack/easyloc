const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createDB}=require('./compras-fluxo-db.cjs');
const emp='10000000-0000-0000-0000-000000000001', outro='10000000-0000-0000-0000-000000000002';
const cat1='40000000-0000-0000-0000-000000000001',cat2='40000000-0000-0000-0000-000000000002';
const read=f=>fs.readFileSync('supabase/migrations/'+f,'utf8');
function func(file,name){const s=read(file);const start=s.toLowerCase().indexOf('create or replace function public.'+name+'(');assert.ok(start>=0,name);const tail=s.slice(start);const tag=tail.match(/as (\$[a-z_]*\$)/i)[1];return tail.slice(0,tail.indexOf(tag+';',tail.indexOf(tag)+tag.length)+tag.length+1);}

async function createClassificacaoDB(){
 const db=await createDB();
 try{
  await db.exec(`create function seguranca_2fa_ok() returns boolean language sql as $$select true$$;
   create view warehouse_materials as select i.*,estoque_atual quantidade_disponivel,'ativo'::text status from insumos i;
   create function funcionario_pode(uuid,uuid,text) returns boolean language sql as $$select true$$;
   create or replace function funcionario_tabela_permitida(uuid,text,text) returns boolean language sql as $$select coalesce(current_setting('teste.compras',true),'sim')<>'nao'$$;
   create function fin_pode(uuid,text) returns boolean language sql as $$select eh_membro_empresa($1) and coalesce(current_setting('teste.financeiro',true),'sim')<>'nao'$$;
   create table fin_categorias(id uuid primary key,empresa_id uuid,codigo text,nome text,chave text,tipo text,ativo boolean default true,pai_id uuid,centro_custo_id uuid);
   create table fin_centros_custo(id uuid primary key,nome text);
   create table fin_contas(id uuid primary key,nome text);
   create table fin_pagar(id uuid primary key default gen_random_uuid(),empresa_id uuid,origem text,origem_id uuid,grupo uuid,
    fornecedor_id uuid,fornecedor_nome text,documento text,descricao text,emissao date,competencia date,vencimento date,
    valor numeric,pago numeric default 0,aberto numeric,parcela int,parcelas int,forma text,conta_id uuid,categoria_id uuid,
    centro_custo_id uuid,status text default 'pendente',observacoes text,created_at timestamptz default now(),updated_at timestamptz default now(),programado_para date,codigo_barras text);
   create table fin_receber(like fin_pagar including defaults);
   alter table fin_receber add cliente_nome text,add pedido_numero text,add recebido numeric default 0,add conta_manual boolean default false;
   create view fin_receber_dre as select r.*,1::numeric fator from fin_receber r;
   create table fin_baixas(id uuid default gen_random_uuid(),empresa_id uuid,receber_id uuid,pagar_id uuid,valor numeric,data date,estornado_em timestamptz,extrato_id uuid);
   create table manutencao_predial_solicitacoes(id uuid primary key default gen_random_uuid(),empresa_id uuid,numero bigint,token uuid,titulo text,local text,descricao text,categoria text,prioridade text,status text default 'aberta',necessario_ate date,programada_para date,responsavel text,retorno text,criado_por uuid,solicitante_nome text,created_at timestamptz default now(),updated_at timestamptz default now(),execucao_tipo text,evidencias jsonb default '[]');
   create table manutencao_predial_historico(id uuid default gen_random_uuid(),solicitacao_id uuid,empresa_id uuid,usuario_id uuid,usuario_nome text,acao text,detalhes jsonb default '{}',created_at timestamptz default now());
   create table auditoria(dados jsonb);
   create function fin_auditar(uuid,text,uuid,text,jsonb,jsonb,text) returns void language sql as $$insert into auditoria values($6)$$;
   create function almox_nome_usuario(uuid) returns text language sql as $$select 'Compras'::text$$;
   insert into fin_categorias(id,empresa_id,codigo,nome,tipo) values('${cat1}','${emp}','2.1','Personalização','saida'),('${cat2}','${emp}','4.1','Manutenção','saida'),('40000000-0000-0000-0000-000000000003','${outro}','2.1','Externa','saida');
   `);
  await db.exec(func('20261023003700_solicitacoes_manutencao_predial.sql','manutencao_predial_operar').replace('public.manutencao_predial_operar(', 'public.manutencao_predial_operar_base('));
  await db.exec(func('20261116101000_compras_servicos_manutencao.sql','compras_manutencao_sincronizar'));
  await db.exec(func('20261116101500_compras_solicitacao_sem_vinculo.sql','compras_operar'));
  await db.exec(func('20261116101500_compras_solicitacao_sem_vinculo.sql','compras_galpao'));
  await db.exec(func('20261018000100_financeiro.sql','fin_editar_titulo'));
  for(const name of ['fin_dre','fin_dre_centros','fin_dre_caixa_centros','fin_dre_lancamentos'])await db.exec(func('20261128000200_fin_parcelas_unificadas.sql',name));
  await db.exec(func('20261128000300_fin_extrato_dre_rateio.sql','fin_extrato_dre'));
  const migration=read('20261129001000_compras_classificacao_financeira.sql');
  await db.exec(migration);
  await db.exec(migration);
  return db;
 }catch(error){await db.close();throw error;}
}
module.exports={createClassificacaoDB};
