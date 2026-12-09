const {test}=require('node:test'),assert=require('node:assert/strict');
const {createFechamentoDB}=require('./compras-fechamento-fixture.cjs');
const datas=require('../Modulos/Estoque/Compras/compras-pagamento.js');
const emp='10000000-0000-0000-0000-000000000001',forn='30000000-0000-0000-0000-000000000001';
const cat1='40000000-0000-0000-0000-000000000001',cat2='40000000-0000-0000-0000-000000000002';
let numero=700;
async function pedido(db,{valor=1000.01,data='2026-11-18'}={}){
 return (await db.query(`insert into compras_registros(empresa_id,tipo,numero,status,dados) values($1,'pedido',$2,'aguardando_recebimento',$3) returning id`,[emp,numero++,{fornecedor_id:forn,fornecedor_nome:'Fornecedor A',data_compra:data,valor_total:valor,items:[{id:'i1',nome:'Madeira',quantidade:1,valor_unitario:valor,valor_total:valor}],registro_direto:false}])).rows[0].id;
}
const pagar=(db,id,valor=1000.01,comp='2026-11-18')=>db.query('select compras_pedido_pagamento($1,$2,$3,$4,$5,null,null,$6)',[emp,id,'boleto',[{vencimento:'2026-12-18',valor}],valor,comp]);
const titulos=async(db,id)=>(await db.query('select *,competencia::text comp,vencimento::text venc from fin_pagar where origem_id=$1 and status<>\'cancelado\' order by fechamento_copia,id',[id])).rows;
const preparar=async db=>(await db.query("select fin_fechamento_preparar($1,$2,'Novembro','2026-11-01','2026-11-30') id",[emp,forn])).rows[0].id;
const unificar=(db,id,parcelas)=>db.query("select fin_fechamento_unificar($1,$2,$3,'pix') r",[emp,id,parcelas.map((valor,i)=>({vencimento:i?'2027-01-10':'2026-12-10',valor}))]);
test('Datas de fechamento de Compras acompanham ciclo mensal, semanal e quinzenal',()=>{
 assert.equal(datas.fimPeriodo({fechamento_dia:30},'2026-11-30'),'2026-11-30');
 assert.equal(datas.fimPeriodo({fechamento_dia:30},'2026-12-31'),'2027-01-30');
 assert.equal(datas.fimPeriodo({fechamento_dia:31},'2028-02-20'),'2028-02-29');
 assert.equal(datas.fimPeriodo({},'2026-02-20'),'2026-02-28');
 assert.equal(datas.fimPeriodo({fechamento_periodo:'semanal',fechamento_dia_semana:5},'2026-11-28'),'2026-12-04');
 assert.equal(datas.fimPeriodo({fechamento_periodo:'quinzenal'},'2026-11-15'),'2026-11-15');
 assert.equal(datas.fimPeriodo({fechamento_periodo:'quinzenal'},'2026-11-16'),'2026-11-30');
 const antigo={fornecedor_id:forn,fornecedor:{id:forn,fechamento_mensal:false}};
 assert.equal(datas.contexto(antigo,[{id:forn,fechamento_mensal:true}]).mensal,true,'cadastro atual prevalece sobre foto antiga do pedido');
 assert.equal(datas.contexto(antigo,[{id:forn,fechamento_mensal:true}],'cartao').mensal,false);
});
test('Compra mensal: competência explícita, previsão pelo ciclo e proteção ao refazer/cancelar',async()=>{
 const db=await createFechamentoDB();try{
  await db.exec(`update fornecedores set fechamento_mensal=true,fechamento_dia=30 where id='${forn}'`);
  const id=await pedido(db,{data:'2026-10-25'});await pagar(db,id,1000.01,'2026-11-18');
  let [t]=await titulos(db,id);assert.equal(t.comp,'2026-11-18');assert.equal(t.venc,'2026-11-30');assert.equal(t.aguardando_fechamento,true);
  await db.query('update fornecedores set fechamento_dia=20 where id=$1',[forn]);assert.equal((await titulos(db,id))[0].venc,'2026-11-20');
  await db.query('update fornecedores set fechamento_dia=30 where id=$1',[forn]);
  const f=await preparar(db);assert.ok(f);
  await assert.rejects(pagar(db,id,1000.01,'2026-12-18'),/fechamento/);
  assert.equal((await titulos(db,id))[0].id,t.id,'não recria conta ligada à conferência');
  assert.equal((await db.query("select dados->>'competencia' c from compras_registros where id=$1",[id])).rows[0].c,'2026-11-18','falha reverte alteração da competência');
  await assert.rejects(db.query("select compras_operar($1,'cancelar_pedido',$2)",[emp,{id,motivo:'Cancelamento solicitado'}]),/fechamento/);
  await db.query('delete from fin_fechamento_linhas where fechamento_id=$1',[f]);
  await db.query("select compras_operar($1,'cancelar_pedido',$2)",[emp,{id,motivo:'Fornecedor sem estoque'}]);
  assert.equal((await titulos(db,id)).length,0,'cancelamento de pedido por cotação também cancela o financeiro');
  const pago=await pedido(db,{valor:100});await pagar(db,pago,100);
  await db.query('update fin_pagar set pago=1 where origem_id=$1',[pago]);
  await assert.rejects(db.query("select compras_operar($1,'cancelar_pedido',$2)",[emp,{id:pago,motivo:'Teste'}]),/pagamento/);
  const dataPassada=await pedido(db,{valor:10,data:'2026-10-29'});await pagar(db,dataPassada,10,null);
  assert.equal((await titulos(db,dataPassada))[0].comp,'2026-10-29','sem competência explícita usa a data da compra');
  await assert.rejects(db.query('select compras_pedido_pagamento($1,$2,$3,$4,$5)', ['10000000-0000-0000-0000-000000000002',dataPassada,'pix',[{valor:10,vencimento:'2026-12-10'}],10]),/permissão/);
 }finally{await db.close();}
});
test('Fechamento mantém rateio corrigido, saldo líquido, centavos, origem e dados ao desfazer',async()=>{
 const db=await createFechamentoDB();try{
  await db.exec(`update fornecedores set fechamento_mensal=true,fechamento_dia=30 where id='${forn}'`);
  const a=await pedido(db),b=await pedido(db,{valor:.01});await pagar(db,a);await pagar(db,b,.01);
  const [t]=await titulos(db,a);
  const rateio=[{categoria_id:cat2,categoria_nome:'Manutenção',fator:1,itens:[{id:'i1',nome:'Madeira',valor_base:1000.01}]}];
  await db.query('update fin_pagar set rateio=$1,categoria_id=$2,compensado=10,programado_para=\'2026-12-20\',documento=\'NF original\' where id=$3',[JSON.stringify(rateio),cat2,t.id]);
  const f=await preparar(db);
  assert.equal(Number((await db.query('select sum(valor) v from fin_fechamento_linhas where fechamento_id=$1',[f])).rows[0].v),990.02);
  await unificar(db,f,[495.01,495.01]);
  const rows=await titulos(db,a);assert.equal(rows.length,2);
  for(const x of rows)assert.deepEqual(x.rateio,rateio,'cópias preservam a correção financeira');
  assert.ok(rows.every(x=>x.comp==='2026-11-18'));
  assert.equal(rows.reduce((s,x)=>s+Math.round(Number(x.valor)*100),0),100001);
  assert.equal(rows.reduce((s,x)=>s+Math.round(Number(x.compensado)*100),0),1000,'crédito aplicado uma única vez');
  const porParcela=(await db.query('select sum(aberto)::float8 v from fin_pagar where fechamento_id=$1 group by fechamento_parcela_id order by v',[f])).rows;
  assert.deepEqual(porParcela.map(x=>x.v),[495.01,495.01]);
  await assert.rejects(pagar(db,a),/fechamento|crédito/);
  await db.query('update fin_pagar set pago=.01 where id=$1',[rows[0].id]);
  await assert.rejects(db.query('select fin_fechamento_desfazer($1,$2)',[emp,f]),/pagamento/);
  await db.query('update fin_pagar set pago=0 where id=$1',[rows[0].id]);
  await db.query('select fin_fechamento_desfazer($1,$2)',[emp,f]);
  const [restaurado]=await titulos(db,a);assert.equal((await titulos(db,a)).length,1);assert.equal(Number(restaurado.valor),1000.01);assert.equal(restaurado.documento,'NF original');assert.equal(restaurado.forma,'boleto');assert.equal(restaurado.aguardando_fechamento,true);assert.equal(restaurado.venc,'2026-11-30');
  assert.match(restaurado.programado_para.toISOString(),/^2026-12-20/);
 }finally{await db.close();}
});
test('Créditos não cruzam fornecedores e não desaparecem ao refazer um pedido',async()=>{
 const db=await createFechamentoDB();try{
  const a=await pedido(db,{valor:100});await pagar(db,a,100);const [t]=await titulos(db,a);
  const credito=(await db.query(`insert into compras_creditos(empresa_id,fornecedor_id,fornecedor_nome,descricao,valor,saldo) values($1,$2,'Outro fornecedor','Devolução',10,10) returning id`,[emp,'30000000-0000-0000-0000-000000000099'])).rows[0].id;
  await assert.rejects(db.query('select compras_credito_usar($1,$2,10,$3,null)',[emp,credito,t.id]),/mesmo fornecedor/);
  assert.equal(Number((await db.query('select saldo from compras_creditos where id=$1',[credito])).rows[0].saldo),10);
  await db.query('update compras_creditos set fornecedor_id=$1 where id=$2',[forn,credito]);
  await db.query('select compras_credito_usar($1,$2,10,$3,null)',[emp,credito,t.id]);
  assert.equal(Number((await titulos(db,a))[0].aberto),90);
  await assert.rejects(pagar(db,a,100),/crédito/);
  await assert.rejects(db.query("select compras_operar($1,'cancelar_pedido',$2)",[emp,{id:a,motivo:'Cancelamento'}]),/crédito/);
 }finally{await db.close();}
});
test('Unificação recusa saldo alterado, conta de outro período e títulos de outro fornecedor',async()=>{
 const db=await createFechamentoDB();try{
  await db.exec(`update fornecedores set fechamento_mensal=true,fechamento_dia=30 where id='${forn}'`);
  const id=await pedido(db,{valor:100});await pagar(db,id,100);const [t]=await titulos(db,id),f=await preparar(db);
  await db.query('update fin_pagar set compensado=10 where id=$1',[t.id]);
  await assert.rejects(unificar(db,f,[90]),/saldo.*mudou/);
  await db.query('update fin_fechamento_linhas set valor=90 where fechamento_id=$1',[f]);
  await db.query("update fin_pagar set competencia='2026-12-01' where id=$1",[t.id]);
  await assert.rejects(unificar(db,f,[90]),/período/);
  await db.query("update fin_pagar set competencia='2026-11-18',fornecedor_id='30000000-0000-0000-0000-000000000099' where id=$1",[t.id]);
  await assert.rejects(unificar(db,f,[90]),/indisponível|fornecedor/);
  assert.equal(Number((await db.query('select count(*) n from fin_fechamento_parcelas where fechamento_id=$1',[f])).rows[0].n),0,'nenhuma tentativa deixa parcelas parciais');
  await assert.rejects(db.query("select compras_pedido_pagamento($1,$2,'boleto',$3,100)",[emp,id,[{vencimento:'2026-12-18',valor:99.99}]]),/soma/);
 }finally{await db.close();}
});
test('Distribuição fecha cada parcela e cada compra, inclusive com parcelas de um centavo',async()=>{
 const db=await createFechamentoDB();try{
  await db.exec(`update fornecedores set fechamento_mensal=true,fechamento_dia=30 where id='${forn}'`);
  for(const valores of [[.01,.01,.01],[1.01,.02,.01],[7.03,2.02,.01],[.01,.02,10.99]]){
   const ids=[];for(const valor of valores){const id=await pedido(db,{valor});ids.push(id);await pagar(db,id,valor);}
   const total=Math.round(valores.reduce((s,x)=>s+x,0)*100),parcelas=[.01,Number(((total-1)/100).toFixed(2))];
   const f=(await db.query("insert into fin_fechamentos(empresa_id,fornecedor_id,referencia,periodo_ini,periodo_fim) values($1,$2,'Centavos','2026-11-01','2026-11-30') returning id",[emp,forn])).rows[0].id;
   await db.query("insert into fin_fechamento_linhas(empresa_id,fechamento_id,titulo_id,valor,situacao) select empresa_id,$1,id,aberto,'conferida' from fin_pagar where origem_id=any($2::uuid[]) and status<>'cancelado'",[f,ids]);
   await unificar(db,f,parcelas);
   const porParcela=(await db.query('select q.numero,sum(a.aberto)::float8 v from fin_fechamento_parcelas q join fin_pagar a on a.fechamento_parcela_id=q.id where q.fechamento_id=$1 group by q.numero order by q.numero',[f])).rows;
   assert.deepEqual(porParcela.map(x=>x.v),parcelas);
   for(let i=0;i<ids.length;i++){const rows=await titulos(db,ids[i]);assert.equal(rows.reduce((s,x)=>s+Math.round(Number(x.valor)*100),0),Math.round(valores[i]*100),'custo da compra preservado');}
  }
 }finally{await db.close();}
});
