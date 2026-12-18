const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1600,height:900},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const base='http://localhost:5599/';
  const styles=[...fs.readFileSync('dashboard.html','utf8').matchAll(/<link\b[^>]*>/g)].map(m=>m[0]).filter(s=>/stylesheet/.test(s)).join('\n');
  await page.route('**/*',r=>{
   const u=r.request().url();
   if(u===base)return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">'+styles+'<style>#portalInicio{display:block!important;position:relative!important;inset:auto!important;margin:0!important}</style></head><body class="portal-shell"><main id="portalInicio"></main></body></html>'});
   if(u.startsWith(base)){const f=path.join(process.cwd(),decodeURIComponent(new URL(u).pathname));if(fs.existsSync(f)&&fs.statSync(f).isFile())return r.fulfill({body:fs.readFileSync(f),contentType:{'.css':'text/css','.js':'application/javascript'}[path.extname(f)]||'application/octet-stream'});}
   return r.abort();
  });
  await page.goto(base);
  await page.evaluate(()=>{window.__CONTEXT={empresa_id:'e1'};window.supabaseClient={rpc:async()=>({data:null})};});
  const source=fs.readFileSync('js/ui/portalMural.js','utf8').replace('window.portalMural = { mostrar: mostrar };','window.portalMural = { mostrar: mostrar, numerosTeste:buscarNumeros, montarTeste:function(m){estado.mural=m;montarMural();} };');
  await page.addScriptTag({content:source});
  const dados={mes:'2026-12',eventos:12,metas:{atingidas:3,total:8},elogios:18,carregamentos:{sem_erros:10,total:12}};
  await page.evaluate(async n=>{window.supabaseClient.rpc=async nome=>({data:nome==='portal_numeros_mes'?n:null});portalMural.montarTeste({numeros:await portalMural.numerosTeste()});},dados);
  await page.locator('.hero-anterior').click();
  await page.waitForFunction(()=>document.querySelector('[data-numero="elogios"] b')?.textContent==='18');
  assert.equal(await page.locator('.hero-numeros-indicadores>[data-numero]').count(),4);
  assert.match(await page.locator('[data-numero="metas"]').innerText(), /3\s*de 8\s*Metas alcançadas/);
  assert.match(await page.locator('[data-numero="carregamentos"]').innerText(), /10\s*de 12\s*Carregamentos sem erros/);
  fs.mkdirSync('outputs',{recursive:true});
  await page.locator('.hero').screenshot({path:'outputs/portal-numeros-conquistas-desktop.png'});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.ok(await page.locator('.hero-numeros-indicadores').evaluate(e=>{const r=e.getBoundingClientRect(),h=e.closest('.hero').getBoundingClientRect();return r.top>=h.top&&r.bottom<=h.bottom;}));
  assert.ok(await page.locator('.hero').evaluate(e=>e.querySelector('.hero-saudacao').getBoundingClientRect().bottom<e.querySelector('.hero-numeros-texto').getBoundingClientRect().top), 'data e números não se sobrepõem no celular');
  await page.locator('.hero').screenshot({path:'outputs/portal-numeros-conquistas-mobile.png'});
  await page.evaluate(()=>portalMural.montarTeste({numeros:{mes:'2026-12',eventos:0,metas:null,elogios:null,carregamentos:null}}));
  assert.equal(await page.locator('[data-numero="carregamentos"] b').textContent(),'—');
  assert.equal(await page.locator('[data-numero="metas"] b[data-contar]').count(),0);
  assert.deepEqual(errors,[]);
  console.log('OK: quatro conquistas, totais de contexto, dados indisponíveis, contagem animada e layout no computador e celular.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
