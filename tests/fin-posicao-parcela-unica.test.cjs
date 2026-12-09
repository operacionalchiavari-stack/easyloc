const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const contexto={require:n=>n==='node:test'?{test:()=>{}}:require(n),module:{exports:{}},process,console};
vm.runInNewContext(fs.readFileSync('tests/fin-posicao-final.test.cjs','utf8'),contexto);
const {fixture,base,emp,pedido}=contexto.module.exports;

test('Parcela unica da posicao final: vencimento, creditos, BV, pagamentos e sincronizacao',async t=>{
 const db=await fixture();try{
  await db.exec(`create function fin_brl_txt(numeric) returns text language sql as $$select $1::text$$;
   alter table fin_posicoes_finais add column bv jsonb;
   create table fin_bv_comissoes(pedido_id uuid primary key,empresa_id uuid,ativo boolean,valor numeric,aprovacao text,desconto numeric,valor_aprovado numeric,aprovacao_motivo text,aprovado_por uuid,aprovado_em timestamptz,pagar_id uuid,cliente_id uuid,updated_at timestamptz);
   create table fin_bv_partes(pedido_id uuid,cliente_id uuid,valor numeric,percentual numeric,ativo boolean,pagar_id uuid,updated_at timestamptz);
   create function fin_posicao_final_salvar(p_empresa uuid,p_pedido uuid,p_fonte text,p_versao integer,p_decisoes jsonb,p_confirmar boolean,p_bv jsonb) returns jsonb language plpgsql as $$begin return fin_posicao_final_salvar_antes_fluxo(p_empresa,p_pedido,p_fonte,p_versao,p_decisoes,p_confirmar,p_bv);end$$;
   update fin_receber set valor=238.70;
  `);
  for(const f of ['20261129000200_posicao_final_compensar_bv.sql','20261024001000_compensacoes_resultados.sql','20261129000300_posicao_final_bv_saldos.sql','20261129000400_posicao_final_bv_protegido.sql','20261129000500_posicao_final_bv_data_pagamento.sql']){let sql=fs.readFileSync('supabase/migrations/'+f,'utf8');if(f==='20261024001000_compensacoes_resultados.sql')sql=sql.split('alter function fin_conta_cliente_extrato')[0];await db.exec(sql);}

  await db.exec('alter table fin_receber add column rateio jsonb');
  const oidAntes=(await db.query("select 'public.fin_sincronizar_pedido(uuid)'::regprocedure::oid id")).rows[0].id;
  await db.exec(fs.readFileSync('supabase/migrations/20261129000600_posicao_final_parcela_unica.sql','utf8'));
  assert.equal((await db.query("select 'public.fin_sincronizar_pedido(uuid)'::regprocedure::oid id")).rows[0].id,oidAntes,'dependencias da sincronizacao preservadas');
  for(const [nome,bvValor,usar,pagoAntes,esperado] of [
   ['sem BV, com credito',0,false,false,1538.70],
   ['exemplo do usuario sem credito',855.12,false,false,3358.70],
   ['saldo parcialmente recebido preserva a baixa',0,false,true,1538.70],
   ['BV protegido fica separado',855.12,false,false,1538.70],
   ['BV e credito abatem antes de unificar',855.12,true,false,683.58],
   ['saldo totalmente quitado dispensa parcela e vencimento',2000,true,false,0]
  ])await t.test(nome,async()=>{
   await db.exec('begin');try{
    if(bvValor){
     await db.query(`insert into fin_bv_comissoes(pedido_id,empresa_id,cliente_id,ativo,valor,aprovacao) select id,empresa_id,cliente_id,true,$2,'pendente' from separacoes_pedidos where id=$1`,[pedido,bvValor]);
     await db.query(`insert into fin_bv_partes(pedido_id,cliente_id,valor,percentual,ativo) select id,cliente_id,$2,10,true from separacoes_pedidos where id=$1`,[pedido,bvValor]);
    }
    if(pagoAntes){
     await db.exec(`update fin_receber set valor=338.70`);
     await db.query(`insert into fin_contas(empresa_id,nome) values($1,'Conta teste')`,[emp]);
     await db.query(`select fin_baixar($1,'receber',(select id from fin_receber limit 1),'2026-11-29',100,0,0,0,0,(select id from fin_contas limit 1),'PIX','Recebimento anterior')`,[emp]);
    }
    const baixasAntes=(await db.query('select count(*)::int n from fin_baixas')).rows[0].n;
    const semCredito=nome==='exemplo do usuario sem credito';
    if(semCredito)await db.exec(`update separacoes_pedidos set observacoes=jsonb_set(observacoes,'{itens_comerciais,0,valor_reposicao}','1040');update fin_receber set valor=238.70 where origem='pedido'`);
    let b=await base(db);const decisoes=b.itens.map(x=>({chave:x.chave,decisao:x.tipo==='credito'?(semCredito?'sem_credito':'credito'):'cobrar',justificativa:x.tipo==='credito'&&semCredito?'Sem credito neste fechamento':''}));
    const bv=bvValor?{decisao:'aprovar',utilizar_saldos:usar,data_pagamento:'2026-12-10'}:null;
    const args=[emp,pedido,b.fonte,0,JSON.stringify(decisoes),bv?JSON.stringify(bv):null,esperado>0?'2026-12-15':null];
    await db.query('select fin_posicao_final_salvar_unificada($1,$2,$3,$4,$5,false,$6,$7)',args);
    b=await base(db);args[3]=b.salvo.versao;assert.equal(b.salvo.bv.vencimento_receber,args[6]);
    assert.equal((await db.query("select count(*)::int n from fin_receber where descricao like 'Posicao final%'")).rows[0].n,0);
    if(esperado>0){
     await db.exec('savepoint vencimento');
     await assert.rejects(db.query('select fin_posicao_final_salvar_unificada($1,$2,$3,$4,$5,true,$6,$7)',[...args.slice(0,6),null]),/vencimento/);
     await db.exec('rollback to vencimento');
     assert.equal((await db.query("select count(*)::int n from fin_receber where origem='manual'")).rows[0].n,0,'erro nao deixa ocorrencia parcial gravada');
    }
    await db.query('select fin_posicao_final_salvar_unificada($1,$2,$3,$4,$5,true,$6,$7)',args);
    b=await base(db);const u=b.salvo.bv.unificacao;
    assert.equal(Number(u.valor),esperado);
    const abertas=(await db.query("select id,aberto::float8 aberto,vencimento::text vencimento,rateio from fin_receber where status<>'cancelado' and aberto>0")).rows;
    assert.equal(abertas.length,esperado>0?1:0);
    if(esperado>0){assert.equal(abertas[0].aberto,esperado);assert.equal(abertas[0].vencimento,'2026-12-15');assert.equal(abertas[0].id,u.titulo_id);assert.ok(Math.abs(abertas[0].rateio.reduce((v,p)=>v+Number(p.fator),0)-1)<1e-10);}
    assert.equal((await db.query('select count(*)::int n from fin_baixas')).rows[0].n,baixasAntes,'unificacao nao cria entrada bancaria');
    if(pagoAntes){assert.equal(Number((await db.query('select sum(valor) n from fin_baixas where estornado_em is null')).rows[0].n),100);}
    const quantidade=(await db.query('select count(*)::int n from fin_receber')).rows[0].n;
    assert.equal((await db.query('select fin_sincronizar_pedido($1) n',[pedido])).rows[0].n,0);
    assert.equal((await db.query('select count(*)::int n from fin_receber')).rows[0].n,quantidade,'sincronizacao nao recria parcelas antigas');
    await assert.rejects(db.query('select fin_posicao_final_salvar_unificada($1,$2,$3,$4,$5,true,$6,$7)',args),/confirmada|decidido/);
   }finally{await db.exec('rollback');}
  });
 }finally{await db.close();}
});
