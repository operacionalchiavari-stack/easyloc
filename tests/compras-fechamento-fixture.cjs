const fs=require('node:fs'),{createClassificacaoDB}=require('./compras-classificacao-fixture.cjs');
const read=f=>fs.readFileSync('supabase/migrations/'+f,'utf8');
function func(file,name){const s=read(file),start=s.toLowerCase().indexOf('create or replace function public.'+name+'(');if(start<0)throw Error(name);const tail=s.slice(start),tag=tail.match(/as (\$[a-z_]*\$)/i)[1];return tail.slice(0,tail.indexOf(tag+';',tail.indexOf(tag)+tag.length)+tag.length+1);}
async function createFechamentoDB({corrigir=true,servicos=false}={}){
 const db=await createClassificacaoDB();
 try{
  await db.exec(`create function operacao_pode(uuid,text) returns boolean language sql as $$select eh_membro_empresa($1)$$;
   create function almox_nome_func(uuid) returns text language sql as $$select 'Compras'$$;
   create function fin_semear(uuid) returns void language sql as $$select$$;
   create function fin_categoria(uuid,text) returns uuid language sql as $$select '40000000-0000-0000-0000-000000000001'::uuid$$;
   alter table fornecedores add fechamento_mensal boolean default false,add fechamento_periodo text default 'mensal',add fechamento_dia int,add fechamento_dia_semana int;
   alter table fin_pagar add compensado numeric default 0,add criado_por uuid,add cancelado_em timestamptz,add cancelado_por uuid,add cancelamento_motivo text,
    add requer_aprovacao boolean default false,add aprovacao text default 'aprovada',add cartao_id uuid;
   create table fin_cartoes(id uuid primary key,empresa_id uuid,nome text,final text,ativo boolean default true);
   create table almox_recebimentos(id uuid primary key,pedido_id uuid,empresa_id uuid,status text,numero_nf text);
   create function teste_saldo() returns trigger language plpgsql as $$begin new.aberto:=greatest(new.valor-coalesce(new.pago,0)-coalesce(new.compensado,0),0);return new;end$$;
   create trigger z_saldo before insert or update on fin_pagar for each row execute function teste_saldo();`);
  const fechamento='20261114000600_fin_fechamento_parceiros.sql',s=read(fechamento);
  await db.exec(s.slice(s.indexOf('create table if not exists public.fin_fechamentos ('),s.indexOf('do $$ declare t text;')));
  for(const name of ['fin_fech_titulos_','fin_fech_compra_valor','fin_fechamento_unificar','fin_fechamento_desfazer'])await db.exec(func(fechamento,name));
  await db.exec('alter table fin_fechamentos add periodo_ini date,add periodo_fim date');
  const periodos='20261128001300_fin_parceiro_periodos.sql';
  for(const name of ['fin_periodo_calc','fin_parceiro_periodo','fin_pagar_fechamento_trg','fornecedores_fechamento_trg','fin_fechamento_criar','fin_fechamento_preparar'])await db.exec(func(periodos,name));
  await db.exec(read('20261128001600_sublocacao_vence_fim_periodo.sql'));
  await db.exec('create trigger trg_fin_pagar_fechamento before insert on fin_pagar for each row execute function fin_pagar_fechamento_trg();create trigger trg_fornecedores_fechamento after update of fechamento_mensal,fechamento_periodo,fechamento_dia,fechamento_dia_semana on fornecedores for each row execute function fornecedores_fechamento_trg()');
  await db.exec(func('20261114000500_fin_cartoes_credito.sql','compras_pagamento_aplicar'));
  await db.exec(func('20261114000500_fin_cartoes_credito.sql','compras_pedido_pagamento'));
  await db.exec(s.slice(s.indexOf('-- pedido de compra já unificado'),s.indexOf('-- ------------------------------------------------------------------ sublocação')));
  const creditos=read('20261116100900_compras_creditos_fornecedor.sql');
  await db.exec(creditos.slice(creditos.indexOf('create table public.compras_creditos'),creditos.indexOf('alter table public.compras_creditos enable')));
  await db.exec(func('20261116100900_compras_creditos_fornecedor.sql','compras_credito_usar'));
  await db.exec(func('20261116100900_compras_creditos_fornecedor.sql','compras_creditos_lista'));
  await db.exec(func('20261023003500_compras_pagamento_previsao.sql','compras_cancelar_titulos'));
  await db.exec('create trigger compras_cancelar_titulos before update of status on compras_registros for each row execute function compras_cancelar_titulos()');
  if(corrigir){await db.exec(read('20261129001100_compras_revisao_fechamento.sql'));await db.exec(read('20261129001100_compras_revisao_fechamento.sql'));}
  if(servicos){
   await db.exec(`alter table manutencao_predial_solicitacoes add fornecedor_id uuid,add valor numeric default 0,add forma_pagamento text,add condicao_pagamento text,add parcelas jsonb default '[]',add confirmado_em timestamptz,add confirmado_por uuid;
    alter table fin_pagar add manutencao_confirmada boolean;`);
   const legado=read('20261023003900_manutencao_contratacao_pagamento.sql');
   await db.exec(legado.slice(legado.indexOf('create function public.manutencao_predial_operar('),legado.indexOf('revoke all on function manutencao_predial_operar(')));
   await db.exec(read('20261129001200_compras_servicos_fluxo_unico.sql'));
   await db.exec(read('20261129001200_compras_servicos_fluxo_unico.sql'));
  }
  return db;
 }catch(e){await db.close();throw e;}
}
module.exports={createFechamentoDB};
