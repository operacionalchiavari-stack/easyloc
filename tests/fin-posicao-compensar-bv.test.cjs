const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const contexto={require:n=>n==='node:test'?{test:()=>{}}:require(n),module:{exports:{}},process,console};
vm.runInNewContext(fs.readFileSync('tests/fin-posicao-final.test.cjs','utf8'),contexto);
const {fixture,base,emp,pedido}=contexto.module.exports;
test('Posicao final: BV quita ocorrencias uma unica vez, com saldo restante, auditoria e isolamento',async t=>{
 const db=await fixture();try{
  await db.exec(`create function fin_brl_txt(numeric) returns text language sql as $$select $1::text$$;
   alter table fin_posicoes_finais add column bv jsonb;
   create table fin_bv_comissoes(pedido_id uuid primary key,ativo boolean,valor numeric,aprovacao text,desconto numeric,valor_aprovado numeric,aprovacao_motivo text,aprovado_por uuid,aprovado_em timestamptz,pagar_id uuid,cliente_id uuid,updated_at timestamptz);
   create table fin_bv_partes(pedido_id uuid,cliente_id uuid,valor numeric,percentual numeric,ativo boolean,pagar_id uuid,updated_at timestamptz);
   create function fin_posicao_final_salvar(p_empresa uuid,p_pedido uuid,p_fonte text,p_versao integer,p_decisoes jsonb,p_confirmar boolean,p_bv jsonb) returns jsonb language plpgsql as $$begin return fin_posicao_final_salvar_antes_fluxo(p_empresa,p_pedido,p_fonte,p_versao,p_decisoes,p_confirmar,p_bv);end$$;
  `);
  await db.exec(fs.readFileSync('supabase/migrations/20261129000200_posicao_final_compensar_bv.sql','utf8'));
  for(const [nome,bvValor,compensar,desconto,esperadoCob,esperadoBv] of [
   ['BV cobre toda a avaria',2000,true,1500,0,500],
   ['BV cobre parte da avaria',855.12,true,855.12,644.88,0],
   ['abatimento parcial escolhido',2000,true,100,1400,1900],
   ['contrato antigo preservado',2000,false,100,1500,1900]
  ])await t.test(nome,async()=>{
   await db.exec('begin');try{
    await db.query(`insert into fin_bv_comissoes(pedido_id,cliente_id,ativo,valor,aprovacao) select id,cliente_id,true,$2,'pendente' from separacoes_pedidos where id=$1`,[pedido,bvValor]);
    await db.query(`insert into fin_bv_partes(pedido_id,cliente_id,valor,percentual,ativo) select id,cliente_id,$2,10,true from separacoes_pedidos where id=$1`,[pedido,bvValor]);
    let b=await base(db);const decisoes=b.itens.map(x=>({chave:x.chave,decisao:x.tipo==='credito'?'credito':'cobrar'}));
    const bv={decisao:'aprovar',compensar,desconto,motivo:'Ocorrencias quitadas com BV'};
    const args=[emp,pedido,b.fonte,0,JSON.stringify(decisoes),JSON.stringify(bv)];
    await db.query('select fin_posicao_final_salvar_com_bv($1,$2,$3,$4,$5,false,$6)',args);
    assert.equal((await db.query("select count(*)::int n from fin_pagar where origem='bv'")).rows[0].n,0,'rascunho nao lanca pagamentos');
    b=await base(db);args[3]=b.salvo.versao;
    assert.equal(b.salvo.bv.compensar,compensar,'rascunho preserva a decisao de compensar');
   await db.query('select fin_posicao_final_salvar_com_bv($1,$2,$3,$4,$5,true,$6)',args);
   const salvo=(await db.query('select * from fin_posicoes_finais')).rows[0];
   assert.equal(Number(salvo.cobranca),esperadoCob);
   assert.equal(Number((await db.query("select coalesce(sum(valor),0) n from fin_receber where origem='manual'")).rows[0].n),esperadoCob);
   assert.equal(Number((await db.query("select coalesce(sum(valor),0) n from fin_pagar where origem='bv'")).rows[0].n),esperadoBv);
   assert.equal(Number(salvo.bv.compensado),compensar?desconto:0);
   await assert.rejects(db.query('select fin_posicao_final_salvar_com_bv($1,$2,$3,$4,$5,true,$6)',args),/confirmada/);
   }finally{await db.exec('rollback');}
  });
  await t.test('rejeita abatimento maior que as ocorrencias e acesso de outra empresa',async()=>{
   await db.exec('begin');try{
    await db.query(`insert into fin_bv_comissoes(pedido_id,cliente_id,ativo,valor,aprovacao) select id,cliente_id,true,2000,'pendente' from separacoes_pedidos where id=$1`,[pedido]);
    const b=await base(db),decisoes=b.itens.map(x=>({chave:x.chave,decisao:x.tipo==='credito'?'credito':'cobrar'}));
    const args=[emp,pedido,b.fonte,0,JSON.stringify(decisoes),JSON.stringify({decisao:'aprovar',compensar:true,desconto:1501,motivo:'Teste'})];
    await db.exec('savepoint invalido');
    await assert.rejects(db.query('select fin_posicao_final_salvar_com_bv($1,$2,$3,$4,$5,true,$6)',args),/abatimento/i);
    await db.exec('rollback to invalido');
    args[0]='10000000-0000-0000-0000-000000000002';
    await assert.rejects(db.query('select fin_posicao_final_salvar_com_bv($1,$2,$3,$4,$5,true,$6)',args),/permiss/i);
   }finally{await db.exec('rollback');}
  });
 }finally{await db.close();}
});
