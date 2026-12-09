const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createClassificacaoDB}=require('./compras-classificacao-fixture.cjs');
const emp='10000000-0000-0000-0000-000000000001', outro='10000000-0000-0000-0000-000000000002';
const cat1='40000000-0000-0000-0000-000000000001',cat2='40000000-0000-0000-0000-000000000002';
test('Compras: revisão por item, isolamento, rateio nas parcelas, DRE e correção auditada',async()=>{
 const db=await createClassificacaoDB();
 try{
  const solicitacao=(await db.query("select compras_galpao($1,'criar',$2) r",[emp,{descricao_item:'Tinta para cliente',quantidade:1,unidade:'L',motivo:'Personalizar peça',financeiro_categoria_id:cat1,financeiro_motivo:'Vinculada ao evento',finalidade:'Personalização do pedido'}])).rows[0].r;
  assert.equal(solicitacao.financeiro_categoria_id,cat1,'sugestão de compra é persistida');
  assert.equal(solicitacao.finalidade,'Personalização do pedido');
  const manut=(await db.query("select manutencao_predial_operar_base($1,'criar',$2) r",[emp,{token:'50000000-0000-0000-0000-000000000001',titulo:'Pintar galpão',local:'Galpão 2',descricao:'Parede precisa de pintura',financeiro_categoria_id:cat2,financeiro_motivo:'Manutenção da estrutura',finalidade:'Pintar parede'}])).rows[0].r;
  assert.equal(manut.classificacao_financeira.financeiro_categoria_id,cat2);
  await db.query('select compras_manutencao_sincronizar(s) from manutencao_predial_solicitacoes s where id=$1',[manut.id]);
  assert.equal((await db.query("select dados from compras_registros where dados->>'predial_id'=$1",[manut.id])).rows[0].dados.financeiro_categoria_id,cat2,'sugestão da manutenção chega à fila de Compras');
  const call=async(a,d={},e=emp)=>(await db.query('select compras_operar($1,$2,$3) r',[e,a,d])).rows[0].r;
  const seedNeed=async(nome,cat)=> (await db.query(`insert into compras_registros(empresa_id,tipo,numero,status,dados) values($1,'necessidade',(select coalesce(max(numero),0)+1 from compras_registros where tipo='necessidade'),'pendente',$2) returning id`,[emp,{origem:'solicitacao',material_id:'20000000-0000-0000-0000-000000000001',material_nome:nome,quantidade:1,quantidade_faltante:1,financeiro_categoria_id:cat,financeiro_motivo:'Finalidade informada',finalidade:nome}])).rows[0].id;
  const n1=await seedNeed('Tinta para evento',cat1),n2=await seedNeed('Tinta para galpão',cat2);
  const supplier='30000000-0000-0000-0000-000000000001';
  let q=await call('criar_cotacao',{supplier_ids:[supplier],items:[n1,n2].map((id,i)=>({nome:i?'Tinta galpão':'Tinta evento',material_id:'20000000-0000-0000-0000-000000000001',quantidade_cotada:1,need_allocations:[{purchase_request_id:id,quantidade_alocada:1}],financeiro_revisado_por:'00000000-0000-0000-0000-000000000001'}))});
  assert.equal(q.items[0].financeiro_categoria_id,cat1);assert.equal(q.items[0].financeiro_revisado_por,undefined,'cliente não pode forjar aprovação');
  q=await call('salvar_proposta',{id:q.id,supplier_id:supplier,header:{frete:100,desconto:50},items:q.items.map((x,i)=>({quotation_item_id:x.id,valor_unitario:i?400:600}))});
  const selections=q.items.map(i=>({quotation_item_id:i.id,supplier_id:supplier,quantidade:1}));
  await assert.rejects(call('gerar_pedidos',{id:q.id,selections}),/Revise o plano/);
  assert.equal((await call('listar',{tipo:'pedido'})).length,0,'pedido não emitido sem revisão');
  const review=(cats=[cat1,cat2],versao=q.updated_at,e=emp)=>db.query('select compras_classificar_itens($1,$2,$3,$4) r',[e,q.id,q.items.map((i,k)=>({id:i.id,categoria_id:cats[k],finalidade:k?'Pintura do galpão':'Personalização do evento'})),versao]);
  await assert.rejects(review([cat1,'40000000-0000-0000-0000-000000000003']),/plano de contas/);
  await assert.rejects(review(undefined,q.updated_at,outro),/permissão/);
  await db.exec("set teste.compras='nao'");await assert.rejects(review(),/permissão/);await db.exec("set teste.compras='sim'");
  const versaoAntiga=q.updated_at;
  q=(await review()).rows[0].r;
  await assert.rejects(review(undefined,versaoAntiga),/alterada/);
  const result=await call('gerar_pedidos',{id:q.id,selections});const order=result.orders[0];
  assert.equal(order.valor_total,1050);assert.equal(order.items[1].financeiro_categoria_id,cat2);
  await db.query(`insert into fin_pagar(empresa_id,origem,origem_id,valor,aberto,competencia,vencimento,fornecedor_nome,parcela,parcelas) values
   ($1,'compra',$2,525,525,'2026-11-10','2026-12-10','Fornecedor',1,2),($1,'compra',$2,525,525,'2026-11-10','2027-01-10','Fornecedor',2,2)`,[emp,order.id]);
  const titles=(await db.query('select *,updated_at::text versao from fin_pagar order by parcela')).rows;
  assert.equal(titles.length,2);assert.equal(titles[0].categoria_id,null);
  assert.deepEqual(titles[0].rateio.map(r=>Number(r.fator)),[0.6,0.4]);
  assert.equal(titles[0].rateio[0].itens[0].finalidade,'Personalização do evento');
  const dre=async()=> (await db.query("select categoria_id,previsto::float8 valor from fin_dre_centros($1,'2026-11-01','2026-11-30') order by categoria_id",[emp])).rows;
  assert.deepEqual(await dre(),[{categoria_id:cat1,valor:630},{categoria_id:cat2,valor:420}]);
  await db.query("insert into fin_baixas(empresa_id,pagar_id,valor,data) values($1,$2,100,'2026-12-10')",[emp,titles[0].id]);
  const caixa=(await db.query("select categoria_id,realizado::float8 valor from fin_dre_caixa_centros($1,'2026-12-01','2026-12-31') order by categoria_id",[emp])).rows;
  assert.deepEqual(caixa,[{categoria_id:cat1,valor:60},{categoria_id:cat2,valor:40}]);
  const lanc=(await db.query("select categoria,realizado::float8 v from fin_dre_lancamentos($1,'2026-12-01','2026-12-31','caixa') order by categoria",[emp])).rows;
  assert.equal(lanc.reduce((s,x)=>s+x.v,0),100,'detalhe não duplica o pagamento');
  const edit=data=>db.query("select fin_editar_titulo($1,'pagar',$2,$3)",[emp,titles[0].id,data]);
  await assert.rejects(edit({categoria_id:cat1}),/composição/);
  await assert.rejects(edit({rateio:[{categoria_id:cat2},{categoria_id:cat2}],rateio_versao:titles[0].versao,motivo_classificacao:''}),/motivo/);
  await edit({rateio:[{categoria_id:cat2},{categoria_id:cat2}],rateio_versao:titles[0].versao,motivo_classificacao:'Finalidade corrigida pelo responsável'});
  assert.equal((await db.query('select rateio from fin_pagar where id=$1',[titles[0].id])).rows[0].rateio.length,1);
  assert.equal((await db.query('select count(*)::int n from auditoria')).rows[0].n,1);
  assert.equal((await db.query('select sum(valor)::float8 v from fin_pagar')).rows[0].v,1050);
  assert.deepEqual(await dre(),[{categoria_id:cat1,valor:315},{categoria_id:cat2,valor:735}],'correção muda somente a classificação da parcela, preservando o total');
 }finally{await db.close();}
});

test('Assistente aceita somente categorias conhecidas e mantém finalidade',async()=>{
 const {validarClassificacao,instrucoesClassificacao}=await import('../supabase/functions/_shared/compras-classificacao.mjs');
 assert.equal(validarClassificacao({financeiro_categoria_id:'externa',motivo:'Pintar parede'},[{id:cat1}]).financeiro_categoria_id,'');
 assert.deepEqual(validarClassificacao({financeiro_categoria_id:cat1,financeiro_motivo:'Contexto',finalidade:'Evento'},[{id:cat1}]),{financeiro_categoria_id:cat1,financeiro_motivo:'Contexto',finalidade:'Evento'});
 assert.match(instrucoesClassificacao([{id:cat1,nome:'Personalização'}]),/revisão de Compras/);
});
