const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const contexto={require:n=>n==='node:test'?{test:()=>{}}:require(n),module:{exports:{}},process,console};
vm.runInNewContext(fs.readFileSync('tests/fin-posicao-final.test.cjs','utf8'),contexto);
const {fixture,base,emp,pedido}=contexto.module.exports;

test('BV abate saldo original e ocorrencias: Sim/Nao, valores parciais e rascunho',async t=>{
 const db=await fixture();try{
  await db.exec(`create function fin_brl_txt(numeric) returns text language sql as $$select $1::text$$;
   alter table fin_posicoes_finais add column bv jsonb;
   create table fin_bv_comissoes(pedido_id uuid primary key,empresa_id uuid,ativo boolean,valor numeric,aprovacao text,desconto numeric,valor_aprovado numeric,aprovacao_motivo text,aprovado_por uuid,aprovado_em timestamptz,pagar_id uuid,cliente_id uuid,updated_at timestamptz);
   create table fin_bv_partes(pedido_id uuid,cliente_id uuid,valor numeric,percentual numeric,ativo boolean,pagar_id uuid,updated_at timestamptz);
   create function fin_posicao_final_salvar(p_empresa uuid,p_pedido uuid,p_fonte text,p_versao integer,p_decisoes jsonb,p_confirmar boolean,p_bv jsonb) returns jsonb language plpgsql as $$begin return fin_posicao_final_salvar_antes_fluxo(p_empresa,p_pedido,p_fonte,p_versao,p_decisoes,p_confirmar,p_bv);end$$;
   update fin_receber set valor=238.70;
  `);
  for(const f of ['20261129000200_posicao_final_compensar_bv.sql','20261024001000_compensacoes_resultados.sql','20261129000300_posicao_final_bv_saldos.sql','20261129000400_posicao_final_bv_protegido.sql','20261129000500_posicao_final_bv_data_pagamento.sql']){let sql=fs.readFileSync('supabase/migrations/'+f,'utf8');if(f==='20261024001000_compensacoes_resultados.sql')sql=sql.split('alter function fin_conta_cliente_extrato')[0];await db.exec(sql);}
  for(const [usar,bvValor,esperadoPedido,esperadoOcorrencias,esperadoBv] of [[true,855.12,238.70,616.42,0],[true,2000,238.70,1500,261.30],[false,2000,0,0,2000]])await t.test('Usar='+usar+' BV='+bvValor,async()=>{
   await db.exec('begin');try{
    await db.query(`insert into fin_bv_comissoes(pedido_id,empresa_id,cliente_id,ativo,valor,aprovacao) select id,empresa_id,cliente_id,true,$2,'pendente' from separacoes_pedidos where id=$1`,[pedido,bvValor]);
    await db.query(`insert into fin_bv_partes(pedido_id,cliente_id,valor,percentual,ativo) select id,cliente_id,$2,10,true from separacoes_pedidos where id=$1`,[pedido,bvValor]);
    let b=await base(db);const decisoes=b.itens.map(x=>({chave:x.chave,decisao:x.tipo==='credito'?'credito':'cobrar'}));
    const args=[emp,pedido,b.fonte,0,JSON.stringify(decisoes),JSON.stringify({decisao:'aprovar',utilizar_saldos:usar,data_pagamento:esperadoBv>0?'2026-12-10':null})];
    await db.query('select fin_posicao_final_salvar_abater_saldos($1,$2,$3,$4,$5,false,$6)',args);
    b=await base(db);args[3]=b.salvo.versao;assert.equal(b.salvo.bv.utilizar_saldos,usar);assert.equal(b.salvo.bv.data_pagamento,esperadoBv>0?'2026-12-10':null);
    assert.equal((await db.query('select count(*)::int n from fin_compensacoes')).rows[0].n,0);
    await db.query('select fin_posicao_final_salvar_abater_saldos($1,$2,$3,$4,$5,true,$6)',args);
    b=await base(db);const c=b.salvo.bv.composicao_saldos;
    assert.equal(Number(c.abaterPedido),esperadoPedido);assert.equal(Number(c.abaterOcorrencias),esperadoOcorrencias);assert.equal(Number(c.bv),esperadoBv);assert.equal(Number(c.saldoDecorador),esperadoBv);
    if(esperadoBv>0)assert.equal((await db.query("select vencimento::text d from fin_pagar where origem='bv' and aberto>0")).rows[0].d,'2026-12-10');assert.equal(c.utilizarSaldos,usar);
    assert.equal(Number((await db.query("select sum(aberto) n from fin_pagar where origem='bv'")).rows[0].n),esperadoBv);
    assert.equal(Number((await db.query("select aberto from fin_receber where origem='pedido'")).rows[0].aberto),Math.round((238.70-esperadoPedido)*100)/100);
    assert.equal(Number((await db.query("select aberto from fin_receber where origem='manual'")).rows[0].aberto),Math.round((1500-esperadoOcorrencias)*100)/100);
    assert.equal(Math.round(Number(c.saldo)*100),Math.round((238.70+1500-200-esperadoPedido-esperadoOcorrencias)*100));
    await assert.rejects(db.query('select fin_posicao_final_salvar_abater_saldos($1,$2,$3,$4,$5,true,$6)',args),/confirmada|decidido/);
   }finally{await db.exec('rollback');}
  });
  await t.test('exige opcao, respeita permissoes e nao utiliza BV de outro cliente',async()=>{
   await db.exec('begin');try{
    const outroCliente='20000000-0000-0000-0000-000000000002';
    await db.query('insert into clientes_empresas(id,empresa_id,nome_razao) values($1,$2,$3)',[outroCliente,emp,'Outro recebedor']);
    await db.query(`insert into fin_bv_comissoes(pedido_id,empresa_id,cliente_id,ativo,valor,aprovacao) select id,empresa_id,cliente_id,true,2000,'pendente' from separacoes_pedidos where id=$1`,[pedido]);
    await db.query('insert into fin_bv_partes(pedido_id,cliente_id,valor,percentual,ativo) values($1,$2,2000,10,true)',[pedido,outroCliente]);
    const b=await base(db),decisoes=b.itens.map(x=>({chave:x.chave,decisao:x.tipo==='credito'?'credito':'cobrar'}));
    const args=[emp,pedido,b.fonte,0,JSON.stringify(decisoes),JSON.stringify({decisao:'aprovar',utilizar_saldos:null})];
    await db.exec('savepoint opcao');
    await assert.rejects(db.query('select fin_posicao_final_salvar_abater_saldos($1,$2,$3,$4,$5,true,$6)',args),/Decida/);
    await db.exec('rollback to opcao');
    await db.exec("set test.negar='sim';savepoint permissao");
    await assert.rejects(db.query('select fin_posicao_final_salvar_abater_saldos($1,$2,$3,$4,$5,true,$6)',args),/permissao/);
    await db.exec("rollback to permissao;set test.negar=''");
    args[5]=JSON.stringify({decisao:'aprovar',utilizar_saldos:false});
    await db.exec('savepoint data_ausente');
    await assert.rejects(db.query('select fin_posicao_final_salvar_abater_saldos($1,$2,$3,$4,$5,true,$6)',args),/data de pagamento/);
    await db.exec('rollback to data_ausente');
    assert.equal((await db.query('select count(*)::int n from fin_posicoes_finais')).rows[0].n,0);
    assert.equal((await db.query("select count(*)::int n from fin_pagar where origem='bv'")).rows[0].n,0);
    args[5]=JSON.stringify({decisao:'aprovar',utilizar_saldos:true,data_pagamento:'2026-02-30'});
    await db.exec('savepoint data_invalida');
    await assert.rejects(db.query('select fin_posicao_final_salvar_abater_saldos($1,$2,$3,$4,$5,true,$6)',args),/date|range|Data/);
    await db.exec('rollback to data_invalida');
    args[5]=JSON.stringify({decisao:'aprovar',utilizar_saldos:true,data_pagamento:'2026-12-10'});
    await db.query('select fin_posicao_final_salvar_abater_saldos($1,$2,$3,$4,$5,true,$6)',args);
    assert.equal((await db.query('select count(*)::int n from fin_compensacoes')).rows[0].n,0);
    assert.equal(Number((await db.query("select sum(aberto) n from fin_pagar where origem='bv'")).rows[0].n),2000);
   }finally{await db.exec('rollback');}
  });
 }finally{await db.close();}
});
