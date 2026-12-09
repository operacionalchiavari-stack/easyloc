const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const BASE='http://compras.teste/Modulos/Estoque/Compras/';
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});try{
  const page=await browser.newPage({viewport:{width:1366,height:1000}}),erros=[];page.on('pageerror',e=>erros.push(e.message));
  await page.addInitScript(()=>{
   window.__CONTEXT={empresa_id:'empresa'};window.aguardarContexto=async()=>__CONTEXT;window.AcervoComprasAuth={ready:Promise.resolve()};window.lucide={createIcons(){}};window.alerta=()=>{};
   const servico={id:'s1',numero:1,titulo:'Pintura do galpão',local:'Galpão 2',descricao:'Pintar as paredes internas',solicitante_nome:'Marcos',gerenciar:true,status:'execucao',execucao_tipo:'externa',fornecedor_id:'f1',prioridade:'normal',updated_at:'2026-11-29T12:00:00Z',parcelas:[],compras_vinculadas:[{id:'o1',numero:1}]};
   window.supabaseClient={rpc:async(n,a)=>({data:n==='manutencao_predial_operar'?(a.p_acao==='listar'?{itens:[servico]}:servico):[],error:null}),from(){const q={select(){return q;},eq(){return q;},in(){return q;},then(f){return Promise.resolve({data:[]}).then(f);}};return q;}};
   const rnc={id:'r1',numero:1,numero_nfe:'42',fornecedor_id:'f1',fornecedor:'Fornecedor A',material_nome:'Tecido de linho',material_unidade:'m',quantidade_bloqueada:2,quantidade:2,descricao:'Tecido manchado',status:'aberta',recebimento_concluido:true,criado_em:'2026-11-29T12:00:00Z'};
   window.AcervoComprasAPI={listSuppliers:async()=>[{id:'f1',nome:'Fornecedor A',trade_name:'Fornecedor A'}],getPcpParameters:async()=>({}),listSupplierQualityIndex:async()=>[],listPurchaseNeeds:async()=>[],listQuotationRequests:async()=>[],listPurchaseOrdersV2:async()=>[],listNeedsInOpenQuotation:async()=>new Map(),listPurchaseCompositionQuotes:async()=>[],supplierOccurrenceConfig:async()=>({ocorrencias:[]}),listReceivingRncs:async()=>[rnc],receivingRncHistory:async()=>[]};
  });
  await page.route('**/*',r=>{const u=r.request().url();if(!u.startsWith('http://compras.teste/'))return r.abort();const pathname=decodeURIComponent(new URL(u).pathname);if(/\.(?:js|mjs)$/.test(pathname)&&!/(?:compras|compras-navegacao|compras-listas|compras-pagamento|compras-fotos|compras-detalhes|compras-rnc)\.js$|compras-predial\.mjs$/.test(pathname))return r.fulfill({body:'',contentType:'text/javascript'});const f=path.join(process.cwd(),pathname);if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({body:fs.readFileSync(f),contentType:{'.css':'text/css','.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.woff2':'font/woff2'}[path.extname(f)]||'application/octet-stream'});});
  for(const [arquivo,alvo,tab] of [['servico.html?servico=s1','servicoConteudo','needs-servicos'],['divergencia.html?rnc=r1','divergenciaConteudo','rnc']]){
   await page.goto(BASE+arquivo);await page.locator('#'+alvo).waitFor({state:'visible'});
   assert.equal(await page.locator('#'+alvo+' > form > header h2').evaluate(e=>getComputedStyle(e).fontSize),'18px');
   assert.equal(await page.locator('#'+alvo+' label').first().evaluate(e=>getComputedStyle(e).fontSize),'12px');
   assert.equal(await page.locator('dialog[open]').count(),0);assert.equal(await page.locator('.compras-main').isVisible(),false);
   await page.reload();await page.locator('#'+alvo).waitFor({state:'visible'});
   for(const width of [1366,390]){await page.setViewportSize({width,height:1000});assert.ok(await page.locator('#'+alvo).evaluate(e=>e.scrollWidth<=e.clientWidth+1),arquivo+' cabe em '+width);fs.mkdirSync('.tmp',{recursive:true});await page.screenshot({path:'.tmp/compras-pagina-'+alvo+'-'+width+'.png',fullPage:true});}
   await page.locator('#'+alvo+' > form > header button').first().click();await page.waitForURL('**/compras.html?tab='+tab);
  }
  await page.goto(BASE+'pedido-compra.html');await page.locator('[data-pagina-estado][role=alert]').waitFor();assert.match(await page.locator('[data-pagina-estado]').innerText(),/não informado/);
  assert.deepEqual(erros,[]);console.log('OK: serviço e divergência em HTML, acesso direto, recarregar, Voltar, celular e pedido sem identificador.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
