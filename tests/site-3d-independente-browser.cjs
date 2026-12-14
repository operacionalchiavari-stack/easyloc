const {chromium}=require('playwright'),express=require('express'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
  const app=express();app.use(express.static(process.cwd()));const server=app.listen(0);await new Promise(r=>server.once('listening',r));
  const base='http://localhost:'+server.address().port,empresa='bb1260f0-99cd-4d17-ab9b-23c299b4c50b';
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  fs.mkdirSync('outputs/site',{recursive:true});
  try{for(const width of [1600,1366,390]){
    const p=await browser.newPage({viewport:{width,height:900}}),errors=[],requests=[];let balance=40,invokes=0;
    p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>requests.push(r.url()));
    await p.addInitScript(()=>{
      localStorage.setItem('chiavari_site_sessao',JSON.stringify({token:'teste',nome:'Kelly',expira:Date.now()+3600000}));
      sessionStorage.setItem('login_ok','1'); // A sessão da equipe não deve esconder os créditos da conta do site.
      window.supabase={createClient:(url,key)=>({
        rpc:async(n,args)=>{const r=await fetch(url+'/rest/v1/rpc/'+n,{method:'POST',body:JSON.stringify(args)});return {data:await r.json(),error:null};},
        auth:{getSession:async()=>({data:{session:null}})},
        storage:{from:()=>({getPublicUrl:path=>({data:{publicUrl:path}})})},
      })};
    });
    await p.route('https://**/*',r=>r.fulfill({json:[]}));
    await p.route('**/rest/v1/rpc/**',route=>{
      const name=route.request().url().split('/').pop();
      if(name==='site_quem')return route.fulfill({json:{nome:'Kelly',foto_url:base+'/site/fotos/home-nossa-essencia.webp',cliente_id:'kelly',empresa_id:empresa,exclusivo:true,modulo3d:true}});
      if(name==='site_acervo')return route.fulfill({json:{exclusivo:true,empresa:{nome:'Chiavari'},decorador:{nome:'Kelly'},itens:[{id:'mesa',produto:'Mesa Elo',categoria:'Mesas',foto_url:base+'/site/modelos/elo.webp',largura:1.1,altura:.4,profundidade:1.1,itens_modelos_3d:[{status:'ativo',url:base+'/site/modelos/elo.glb'}]}]}});
      if(name==='catalogo_creditos_saldo')return route.fulfill({json:{saldo:balance,custos:{render:3,tecido:2,planta:4,layout:5},historico:[]}});
      return route.fulfill({json:[]});
    });
    await p.route('**/functions/v1/studio-ai-engine',r=>{invokes++;const body=r.request().postDataJSON();assert.equal(body.expected_cost,3);balance-=3;return r.fulfill({json:{ok:true}});});
    await p.goto(base+'/site/modulo-3d.html');
    await p.locator('#studioCanvasHost canvas').waitFor({timeout:60000});
    await p.locator('[data-studio-add="mesa"]').first().click();
    await p.waitForFunction(()=>document.querySelector('#studioCanvasHost canvas')&&document.getElementById('studioSelectedLabel').textContent.includes('Mesa Elo')).catch(async e=>{await p.screenshot({path:'outputs/site/3d-diagnostico.png',fullPage:true});console.log(await p.locator('#studioSelectedLabel').textContent(),await p.locator('#studioNotificacoes').textContent(),errors);throw e;});
    assert.equal(await p.locator('#modulo3dConteudo iframe,.catalog-header,.catalog-top-chrome,.catalog-assistente').count(),0);
    assert.equal(requests.some(url=>/\/Catalogo\/catalogo\.(html|mjs)/.test(url)),false);
    await p.waitForFunction(()=>document.querySelector('#siteCreditos #catalogCreditBalance')?.textContent==='40');
    const header=await p.evaluate(()=>({credit:document.getElementById('catalogCreditBalance').getBoundingClientRect().right,photo:document.querySelector('#contas .perfil-foto').getBoundingClientRect().left}));
    assert.ok(header.photo-header.credit<=20&&header.photo>=header.credit);
    await p.click('#catalogCreditBalance');assert.match(await p.locator('.catalog-credit-dialog').textContent(),/40/);await p.locator('.catalog-credit-dialog [value=cancel]').last().click();
    await p.evaluate(()=>{window.resultado=null;window.CatalogCredits.invoke('studio-ai-engine',{body:{catalog_token:'teste',scene:{}}}).then(r=>window.resultado=r);});
    await p.locator('.catalog-credit-dialog [value=confirm]').click();
    await p.waitForFunction(()=>document.querySelector('#siteCreditos #catalogCreditBalance')?.textContent==='37');assert.equal(invokes,1);
    await p.click('#studioFormatsTab');await p.locator('#studioFormatsBrowseDialog[open]').waitFor();await p.keyboard.press('Escape');
    if(width===1600){await p.click('#studioAddProjectButton');await p.locator('dialog.cpj-modal[open]').waitFor();await p.keyboard.press('Escape');}
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.screenshot({path:'outputs/site/3d-independente-'+width+'.png',fullPage:true});
    assert.deepEqual(errors,[]);console.log('OK '+width+'px: 3D independente, modelo inserido, formatos e creditos ao lado da foto.');
    await p.locator('[data-sair]').click();await p.waitForURL('**/site/entrar.html?volta=modulo-3d.html');await p.close();
  }}finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
