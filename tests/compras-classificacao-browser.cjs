const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1100,height:850}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<link rel="stylesheet" href="about:blank"><style>dialog{max-width:90vw;width:700px;border:1px solid #ddd;border-radius:8px}label{display:grid}fieldset{margin:12px 0}footer{display:flex;gap:12px;padding:12px}</style>');
  await page.addStyleTag({content:fs.readFileSync('Modulos/Estoque/Compras/compras.css','utf8')});
  await page.addScriptTag({content:`window.__CONTEXT={empresa_id:'e1'};window.AcervoComprasAuth={ready:Promise.resolve()};window.__calls=[];
    window.supabaseClient={rpc:async(n,a)=>{window.__calls.push({n,a});
    if(n==='compras_classificacao_contexto')return{data:{categorias:[{id:'c1',codigo:'2.1',nome:'Personalização'},{id:'c2',codigo:'4.1',nome:'Manutenção'}]}};
    if(window.__stale){window.__stale=false;return{error:{message:'A compra foi alterada. Reabra a revisão.'}};}
    return{data:{id:a.p_id,items:a.p_itens}};}};
    window.doc={id:'q1',updated_at:'2026-11-29T10:00:00Z',items:[{id:'i1',nome:'Tinta <img src=x onerror=alert(1)>',financeiro_categoria_id:'c1',financeiro_motivo:'Uso no pedido',finalidade:'Pintar peça do evento'},{id:'i2',nome:'Reparo no galpão',financeiro_categoria_id:'c2',finalidade:'Manutenção interna'}]};`});
  await page.addScriptTag({path:path.resolve('Modulos/Estoque/Compras/compras-classificacao.js')});
  await page.evaluate(()=>{window.__result=undefined;ComprasClassificacao.revisar(doc,['i1','i2']).then(r=>window.__result=r);});
  await page.waitForSelector('dialog[open]');
  assert.equal(await page.inputValue('[name=categoria-0]'),'c1');
  assert.equal(await page.locator('fieldset img').count(),0,'descrições são texto, sem executar HTML');
  await page.selectOption('[name=categoria-0]','c2');
  await page.fill('[name=finalidade-0]','Pintar parede do galpão');
  await page.evaluate(()=>window.__stale=true);
  await page.getByRole('button',{name:'Confirmar classificação',exact:true}).click();
  await page.waitForSelector('[data-erro]:not(:empty)');
  assert.match(await page.textContent('[data-erro]'),/alterada/);
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.querySelector('dialog').getBoundingClientRect().right<=innerWidth),'cabe no celular');
  fs.mkdirSync('.tmp',{recursive:true});
  await page.screenshot({path:'.tmp/compras-classificacao-mobile.png'});
  await page.getByRole('button',{name:'Confirmar classificação',exact:true}).click();
  await page.waitForFunction(()=>window.__result?.id==='q1');
  const call=await page.evaluate(()=>window.__calls.filter(c=>c.n==='compras_classificar_itens').at(-1));
  assert.equal(call.a.p_itens[0].categoria_id,'c2');assert.equal(call.a.p_itens[0].finalidade,'Pintar parede do galpão');
  assert.equal(call.a.p_versao,'2026-11-29T10:00:00Z');
  await page.evaluate(()=>{window.__result=undefined;ComprasClassificacao.revisar(doc,['i1']).then(r=>window.__result=r);});
  await page.getByRole('button',{name:'Voltar',exact:true}).click();
  await page.waitForFunction(()=>window.__result===null);
  const composicoes=await page.evaluate(()=>{
    ComprasClassificacao.definirDados({categorias:[{id:'c1',codigo:'2.1',nome:'Personalização'},{id:'c2',codigo:'4.1',nome:'Manutenção'}],
      necessidades:[{id:'n1',financeiro_categoria_id:'c1'}],pedidos:[{id:'pc1',items:[{id:'p1',nome:'Tecido',financeiro_categoria_id:'c1'},{id:'p2',nome:'Reparo',financeiro_categoria_id:'c2'}]}],
      divergencias:[{id:'dr1',order_id:'pc1',order_item_id:'p2'}]});
    return {cotacao:ComprasClassificacao.html({items:[{nome:'Tecido',need_allocations:[{purchase_request_id:'n1'}]}]}),
      pedido:ComprasClassificacao.html({pedido_id:'pc1'}),credito:ComprasClassificacao.html({pedido_id:'pc1',rnc_id:'dr1'},{origem:true}),
      pendente:ComprasClassificacao.html({financeiro_categoria_id:'inexistente'})};
  });
  assert.match(composicoes.cotacao,/Personalização/);
  assert.match(composicoes.pedido,/Personalização[\s\S]*Manutenção/);
  assert.match(composicoes.credito,/Manutenção[\s\S]*compra de origem/);
  assert.doesNotMatch(composicoes.credito,/Personalização/,'crédito acompanha o item da divergência');
  assert.match(composicoes.pendente,/Categoria indisponível/);
  assert.deepEqual(errors,[]);
  console.log('OK - sugestão editável, finalidade, concorrência, cancelamento, texto seguro e tela móvel');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
