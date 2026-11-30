const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:900}}),erros=[];
  page.on('pageerror',e=>erros.push(e.message));
  await page.addInitScript(()=>{
   window.__CONTEXT={empresa_id:'empresa-teste'};window.aguardarContexto=async()=>__CONTEXT;
   window.__falhar=true;window.__chamadas=[];
   window.supabaseClient={rpc:async(n,a)=>{
    __chamadas.push({n,a});
    if(__falhar)return {data:null,error:{message:'Falha simulada de conexao'}};
    return {data:[{id:'c1',nome:'Ana Teste',documento:'12345678901',telefone:'21999990000',criado_em:'2026-11-01',pedidos:[
     {id:'p1',numero:'1',decorador:'Decorador Teste',local:'Local Teste',status:'aprovado',valor:100,data_evento:'2026-12-01'},
     {id:'p2',numero:'2',status:'cancelado',valor:300,data_evento:'2026-12-02'}
    ]}],error:null};
   }};
  });
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());if(u.origin!=='http://clientes.teste')return r.abort();
   if(/\.(?:js|mjs)$/.test(u.pathname)&&!u.pathname.endsWith('/clientes-finais.js'))return r.fulfill({body:'',contentType:'text/javascript'});
   const f=path.join(process.cwd(),decodeURIComponent(u.pathname));if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});
   return r.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(f)]||'application/octet-stream'});
  });
  await page.goto('http://clientes.teste/Modulos/Comercial/ClientesFinais/clientes-finais.html');
  await page.locator('[role=alert]').waitFor();assert.match(await page.locator('#cfiConta').innerText(),/indispon/);
  assert.doesNotMatch(await page.locator('#cfiLista').innerText(),/Nenhum cliente final/);
  await page.locator('#cfiBusca').fill('Ana');assert.ok(await page.locator('[data-cfi-tentar]').isVisible(),'pesquisa preserva a falha');
  await page.evaluate(()=>__falhar=false);await page.locator('[data-cfi-tentar]').click();
  await page.locator('[data-id=c1]').waitFor();assert.equal(await page.locator('#cfiConta').innerText(),'1 cliente final');
  assert.equal(await page.locator('[role=alert]').count(),0);assert.match(await page.locator('.cfi-numeros').innerText(),/100,00/);
  assert.match(await page.locator('a.cfi-abrir').first().getAttribute('href'),/pedido=p1/);
  await page.locator('#cfiBusca').fill('inexistente');assert.match(await page.locator('#cfiLista').innerText(),/Nenhum cliente final com essa pesquisa/);
  assert.deepEqual(await page.evaluate(()=>__chamadas.map(c=>c.a.p_empresa)),['empresa-teste','empresa-teste']);
  assert.deepEqual(erros,[]);console.log('OK: falha visivel, pesquisa, tentar novamente, cliente final e pedidos sem somar cancelados; dados simulados.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
