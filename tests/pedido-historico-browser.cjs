const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),BASE='http://acervo.teste/';
const fonte=fs.readFileSync(path.join(__dirname,'pedido-abrir-projeto-catalogo-browser.cjs'),'utf8').replace(/\r\n/g,'\n');
const marcador='const mockSupabase = ';
let mock=vm.runInNewContext(fonte.slice(fonte.indexOf(marcador)+marcador.length,fonte.indexOf('\n\n(async () =>')).replace(/;\s*$/,''));
mock=mock.replace('rpc: (nome, args) => {',`rpc: (nome, args) => {
 if(nome==='pedido_precos_evento')return Promise.resolve({data:{tabela_id:'t1',nome:'Tabela',precos:{i1:300,i2:200}}});
 if(nome==='comercial_historico')return Promise.resolve({data:JSON.parse(localStorage.getItem('historico-pedido')||'[]')});
 if(nome==='pedido_conversa_arquivar'){
  const linhas=JSON.parse(localStorage.getItem('historico-pedido')||'[]');
  linhas.push({id:args.p_id,tipo:'conversa',descricao:args.p_titulo,detalhe:{texto:args.p_texto,imagens:args.p_imagens},autor:'Ana',quando:'2026-12-15T14:00:00Z'});
  localStorage.setItem('historico-pedido',JSON.stringify(linhas));window.__ultimoRegistro=args;return Promise.resolve({data:args.p_id});
 }
`);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
mock+=`\nconst original=window.supabase.createClient;window.supabase.createClient=(...args)=>{const c=original(...args),from=c.storage.from;c.storage.from=(...a)=>({...from(...a),createSignedUrls:async paths=>({data:paths.map(path=>({path,signedUrl:'https://fixture/print.png'}))})});return c;};`;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',args:['--unsafely-treat-insecure-origin-as-secure=http://acervo.teste']});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:900},permissions:['clipboard-read','clipboard-write']});
  const page=await context.newPage(),erros=[];
  page.on('pageerror',e=>{if(!/lucide/.test(e.message))erros.push(e.message);});
  await page.addInitScript(()=>{if(location.origin!=='http://acervo.teste')return;sessionStorage.setItem('login_ok','1');sessionStorage.setItem('empresa_id','e1');if(!crypto.randomUUID)crypto.randomUUID=()=> 'teste-'+Date.now();});
  await page.route('**/*',r=>{
   const u=r.request().url();
   if(u.includes('supabase-js'))return r.fulfill({body:mock,contentType:'text/javascript'});
   if(u.startsWith('https://fixture/'))return r.fulfill({body:png,contentType:'image/png'});
   if(!u.startsWith(BASE))return r.abort();
   const file=path.join(root,decodeURIComponent(new URL(u).pathname));
   if(!fs.existsSync(file))return r.fulfill({status:404,body:''});
   return r.fulfill({body:fs.readFileSync(file),contentType:{'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream'});
  });
  await page.goto(BASE+'Modulos/Comercial/Pedidos/pedido.html?projeto=pj1&modo=editar');
  await page.locator('[data-etapa="historico"]').waitFor();
  await page.locator('[data-etapa="historico"]').click();
  assert.match(await page.textContent('.pedido-etapa-historico'),/Salve o pedido/);
  assert.equal(await page.locator('.hc-colar-print').count(),0);
  await page.locator('.ct-voltar').click();
  assert.equal(await page.locator('.entrada-formulario').isVisible(),true);
  await page.evaluate(()=>window.__PEDIDO_ATUAL_ID='pedido-123');
  await page.locator('[data-etapa="historico"]').click();
  await page.locator('.hc-colar-print').waitFor();
  assert.equal(await page.locator('[name="titulo"]').count(),0,'sem título para preencher');
  await page.getByLabel('Observação (opcional)',{exact:true}).fill('O decorador pediu entrega na portaria lateral.');
  await page.getByRole('button',{name:'Salvar registro',exact:true}).click();
  await page.getByRole('heading',{name:'O decorador pediu entrega na portaria lateral.',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__ultimoRegistro.p_titulo),'O decorador pediu entrega na portaria lateral.');
  assert.match(await page.textContent('.pedido-historico-lista'),/portaria lateral/);
  assert.equal(await page.evaluate(()=>window.__ultimoRegistro.p_pedido),'pedido-123');
  // Clipboard real: clique na área e Ctrl+V, sem escolher arquivo nem preencher título.
  await page.evaluate(async()=>{
   const c=document.createElement('canvas');c.width=400;c.height=600;const ctx=c.getContext('2d');ctx.fillStyle='#e9f4ed';ctx.fillRect(0,0,400,600);ctx.fillStyle='#1f2020';ctx.font='18px sans-serif';ctx.fillText('Conversa com o decorador',20,40);ctx.fillText('Orçamento aprovado.',20,90);
   const blob=await new Promise(r=>c.toBlob(r,'image/png'));await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
  });
  await page.locator('.hc-colar-print').click();await page.keyboard.press('Control+v');
  await page.locator('.hc-previas img').waitFor();
  await page.keyboard.press('Control+v');await page.locator('.hc-previas img').nth(1).waitFor();
  await page.getByRole('button',{name:'Remover imagem 2',exact:true}).click();
  assert.equal(await page.locator('.hc-previas img').count(),1);
  await page.getByRole('button',{name:'Salvar registro',exact:true}).click();
  await page.locator('.pedido-historico-lista .hc-prints img').waitFor();
  assert.equal(await page.evaluate(()=>window.__ultimoRegistro.p_titulo),'Conversa com o decorador','print sem texto recebe título automático');
  await page.getByRole('button',{name:'Ampliar print-1.png',exact:true}).click();
  assert.equal(await page.locator('.hc-imagem-dialog').isVisible(),true);
  await page.getByRole('button',{name:'Fechar imagem',exact:true}).click();
  assert.equal(await page.locator('.hc-dia ol .hc-ponto').count(),2);
  assert.equal(await page.locator('.hc-pedidos').count(),0,'sem coluna de pedidos');
  await page.click('[data-hist-busca]');await page.fill('[data-hist-busca]','portaria');assert.equal(await page.locator('.pedido-historico-registro').count(),1);
  await page.fill('[data-hist-busca]','');
  await page.fill('[data-hist-de]','2026-12-16');assert.equal(await page.locator('.pedido-historico-registro').count(),0);
  await page.fill('[data-hist-de]','');
  const colunas=await page.evaluate(()=>{const h=document.querySelector('.pedido-historico-lista').getBoundingClientRect(),c=document.querySelector('.pedido-historico-compositor').getBoundingClientRect();return {ladoALado:h.right<=c.left,topos:Math.abs(h.top-c.top)<2};});
  assert.deepEqual(colunas,{ladoALado:true,topos:true},'histórico à esquerda e caixa de registro à direita');
  if(process.env.SHOT)await page.screenshot({path:process.env.SHOT,fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=390));
  await page.locator('.ct-voltar').click();
  assert.equal(await page.locator('.pedido-etapa-historico').isVisible(),false);
  await page.locator('[data-etapa="historico"]').click();
  assert.equal(await page.locator('.pedido-historico-registro').count(),2);
  assert.deepEqual(erros,[]);
  console.log('OK: linha do tempo sem coluna de pedidos, Ctrl+V real, colagens acumuladas, remoção, texto, filtros, ampliação e celular.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
