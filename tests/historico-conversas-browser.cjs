const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),BASE='http://localhost:5599/';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  window.__calls=[];window.__uploadCount=0;window.__failed=false;
  const pedido={id:'evt',pedido_id:'p1',pedido_numero:'123',cliente_nome:'Cliente',tipo:'pedido',descricao:'Criou o pedido',quando:'2026-12-15T14:00:00Z',inicio:'2026-12-15T14:00:00Z',autor:'Ana',autor_tipo:'equipe'};
  const outro={...pedido,id:'evt2',pedido_id:'p2',pedido_numero:'456'};
  window.aguardarContexto=async()=>({empresa_id:'empresa'});window.alerta=()=>{};
  window.supabaseClient={
   auth:{getUser:async()=>({data:{user:{id:'ana'}}})},
   from:()=>{const q={select:()=>q,in:()=>q,eq:()=>q,then:ok=>Promise.resolve({data:[]}).then(ok)};return q;},
   rpc:async(nome,args)=>{
    window.__calls.push({nome,args});
    if(nome==='pedido_conversa_arquivar'){
     localStorage.setItem('historico-teste',JSON.stringify({...pedido,id:args.p_id,tipo:'conversa',descricao:args.p_titulo,detalhe:{imagens:args.p_imagens}}));return {data:args.p_id};
    }
    const saved=JSON.parse(localStorage.getItem('historico-teste')||'null');
    return {data:[...(saved?[saved]:[]),pedido,outro].filter(h=>!args.p_pedido||args.p_pedido===h.pedido_id)};
   },
   storage:{from:()=>({
    upload:async(p,file,opts)=>{window.__uploadCount++;if(window.__uploadCount===2&&!window.__failed){window.__failed=true;return {error:{message:'Falha temporária'}};}return {data:{path:p}};},
    remove:async()=>({data:[]}),download:async()=>({data:new Blob(['original'])}),
    createSignedUrls:async(paths)=>({data:paths.map(path=>({path,signedUrl:'https://fixture/print.png'}))})
   })}
  };
 });
 await page.route('**/*',route=>{
  const u=route.request().url();
  if(u==='https://fixture/print.png')return route.fulfill({body:png,contentType:'image/png'});
  if(!u.startsWith(BASE))return route.abort();
  const f=path.join(root,decodeURIComponent(new URL(u).pathname));
  if(f.endsWith('.js')&&!f.endsWith('historico.js')&&!f.endsWith('historico-conversas.js'))return route.fulfill({body:'',contentType:'text/javascript'});
  if(!fs.existsSync(f))return route.fulfill({status:404,body:''});
  return route.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(f)]||'application/octet-stream'});
 });
 await page.goto(BASE+'Modulos/Comercial/Historico/historico.html');
 await page.locator('[data-hc-ped="p:p1"]').first().click();
 await page.locator('[data-hc-arquivar]').waitFor();
 assert.equal(await page.inputValue('#hcDe'),'','selecionar pedido mostra histórico inteiro');
 assert.equal(await page.locator('#hcListaPedidos [data-hc-ped="p:p2"]').count(),1,'outros pedidos continuam disponíveis');
 await page.click('[data-hc-arquivar]');
 await page.fill('[name="titulo"]','Aprovação do orçamento');
 await page.setInputFiles('[name="imagens"]',[{name:'01.png',mimeType:'image/png',buffer:png},{name:'02.png',mimeType:'image/png',buffer:png}]);
 await page.locator('.hc-previas li').nth(1).waitFor();
 await page.locator('[type="submit"]').click();
 await page.waitForFunction(()=>document.querySelector('[data-status]')?.textContent.includes('Falha temporária'));
 await page.locator('[type="submit"]').click();
 await page.locator('.hc-prints img').nth(1).waitFor();
 assert.equal(await page.evaluate(()=>window.__uploadCount),3,'repetição aproveita primeira imagem');
 assert.match(await page.textContent('#hcLista'),/Conversa arquivada/);
 await page.getByRole('button',{name:'Ampliar 01.png',exact:true}).click();
 assert.equal(await page.locator('.hc-imagem-dialog img').count(),1);
 await page.getByRole('button',{name:'Fechar imagem',exact:true}).click();
 await page.reload();await page.locator('.hc-prints img').nth(1).waitFor();
 await page.locator('#hcListaPedidos [data-hc-ped="p:p1"]').click();await page.locator('[data-hc-arquivar]').waitFor();
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=390),'celular sem rolagem lateral');
 await page.click('[data-hc-arquivar]');
 await page.setInputFiles('[name="imagens"]',{name:'errado.txt',mimeType:'text/plain',buffer:Buffer.from('x')});
 await page.waitForFunction(()=>document.querySelector('[data-status]')?.textContent.includes('PNG'));
 assert.equal(await page.evaluate(()=>document.querySelector('[name="imagens"]').checkValidity()),false);
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 assert.deepEqual(errors,[]);
 console.log('OK: envio múltiplo, repetição após falha, histórico persistido, ampliação, validação e celular.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
