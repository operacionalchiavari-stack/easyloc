const {chromium}=require('playwright');
const express=require('express'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
  const app=express();app.use(express.static(process.cwd()));const server=app.listen(0);await new Promise(r=>server.once('listening',r));
  const base='http://localhost:'+server.address().port,empresa='bb1260f0-99cd-4d17-ab9b-23c299b4c50b';
  let browser;
  fs.mkdirSync('outputs/site',{recursive:true});
  try{
    browser=await chromium.launch({...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{channel:'msedge'}),headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    for(const width of [1600,390]){
      const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390});page.setDefaultTimeout(30000);
      const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
      await page.route('**/catalogo-studio3d.mjs?*',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync('Modulos/Comercial/Catalogo/catalogo-studio3d.mjs','utf8')+'\nexport {studio as testStudio};'}));
      const pauseDrawing=()=>page.evaluate(async()=>{const {testStudio}=await import('/Modulos/Comercial/Catalogo/catalogo-studio3d.mjs?v=20261215-comandos-diretos');cancelAnimationFrame(testStudio.raf);});
      await page.addInitScript(()=>{
        Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>4});Object.defineProperty(navigator,'deviceMemory',{get:()=>4});
        localStorage.setItem('chiavari_site_sessao',JSON.stringify({token:'teste',nome:'Kelly',expira:Date.now()+3600000}));
        window.supabase={createClient:url=>({rpc:async(n,args)=>{const r=await fetch(url+'/rest/v1/rpc/'+n,{method:'POST',body:JSON.stringify(args)});return {data:await r.json(),error:null};},auth:{getSession:async()=>({data:{session:null}})},storage:{from:()=>({getPublicUrl:path=>({data:{publicUrl:path}})})}})};
      });
      await page.route('https://**/*',r=>r.fulfill({json:[]}));
      await page.route('**/rest/v1/rpc/**',r=>{
        const name=r.request().url().split('/').pop();
        if(name==='site_quem')return r.fulfill({json:{nome:'Kelly',foto_url:base+'/site/fotos/home-nossa-essencia.webp',cliente_id:'kelly',empresa_id:empresa,exclusivo:true,modulo3d:true}});
        if(name==='site_acervo')return r.fulfill({json:{exclusivo:true,empresa:{nome:'Chiavari'},itens:[{id:'mesa',produto:'Mesa Elo',categoria:'Mesas',foto_url:base+'/site/modelos/elo.webp',largura:1.1,altura:.4,profundidade:1.1,itens_modelos_3d:[{status:'ativo',url:base+'/site/modelos/elo.glb'}]}]}});
        if(name==='catalogo_creditos_saldo')return r.fulfill({json:{saldo:40,custos:{render:3,tecido:2,planta:4,layout:5},historico:[]}});
        return r.fulfill({json:[]});
      });
      let finish,requests=0;
      await page.route('**/functions/v1/studio-ai-engine',async r=>{
        requests++;await new Promise(resolve=>finish=resolve);
        await r.fulfill({json:{providerStatus:'ok',images:[{url:base+'/site/modelos/elo.webp'}],catalogReferences:{used:1,total:1}}});
      });
      await page.clock.install();
      await page.goto(base+'/site/modulo-3d.html',{waitUntil:'domcontentloaded',timeout:60000});await page.locator('#studioCanvasHost canvas').waitFor({timeout:60000});
      await pauseDrawing();
      console.log('Interface carregada',width);
      assert.equal(await page.locator('body>.topo').isVisible(),false);
      assert.equal(await page.locator('#catalogStudio .studio-library .modulo3d-cabecalho').count(),1);
      assert.equal(await page.locator('#catalogStudio .studio-library #studioToolbar').count(),0);
      assert.equal(await page.locator('.modulo3d-barra-cena #studioToolbar').count(),1);
      assert.equal(await page.locator('.modulo3d-barra-cena #studioRoomStatus').count(),1);
      assert.equal(await page.locator('.modulo3d-barra-cena #contas').count(),1);
      assert.equal(await page.locator('.studio-library #contas').count(),0);
      assert.equal(await page.locator('.modulo3d-cabecalho .modulo3d-voltar').getAttribute('href'),'catalogo.html');
      assert.match(await page.locator('#catalogCreditBalance').textContent(),/40/);
      assert.notEqual(await page.locator('#catalogCreditBalance').evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)','saldo continua legível no painel claro');
      const compact=await page.evaluate(()=>{
        const header=document.querySelector('.modulo3d-cabecalho').getBoundingClientRect(),logo=document.querySelector('.modulo3d-marca').getBoundingClientRect();
        return {center:Math.abs((logo.left+logo.width/2)-(header.left+header.width/2)),height:header.height,tabs:document.querySelector('.studio-library-tabs').getBoundingClientRect().bottom};
      });
      assert.ok(compact.center<1,'logo centralizada no painel');assert.ok(compact.height<=56);assert.ok(compact.tabs<250,'controles ocupam menos de 250px de altura');
      assert.equal(await page.locator('.studio-tool-menu-plan').count(),0);
      assert.equal(await page.locator('#studioFloorPlan>[data-studio-menu]').count(),2);
      assert.equal(await page.locator('.studio-tool-menu-view').count(),0);
      assert.equal(await page.locator('#studioToolbar .studio-camera-controls button').count(),4);
      assert.equal(await page.locator('#studioRenderButton').textContent(),'Renderizar');
      assert.doesNotMatch(await page.locator('#studioRoomStatus').textContent(),/Tudo dentro da planta/);
      await page.screenshot({path:`outputs/site/3d-painel-compacto-${width}.png`,fullPage:true,animations:'disabled',timeout:60000});
      if(width>700){
        const alignment=await page.evaluate(()=>{
          const elements=[document.getElementById('studioRoomStatus'),...document.querySelectorAll('#studioFloorPlan [data-studio-menu-trigger],.studio-camera-controls button'),document.getElementById('studioAddProjectButton'),document.getElementById('studioRenderButton'),document.getElementById('contas')];
          return elements.map(el=>{const r=el.getBoundingClientRect();return r.top+r.height/2;});
        });
        assert.ok(Math.max(...alignment)-Math.min(...alignment)<1,'todos os comandos na mesma linha do status do espaço');
        const account=await page.locator('#contas').boundingBox();assert.ok(Math.abs(account.x+account.width-(width-12))<1,'conta alinhada ao canto direito');
        const rect=await page.evaluate(()=>{const canvas=document.getElementById('studioCanvasHost').getBoundingClientRect(),panel=document.querySelector('.studio-library').getBoundingClientRect(),header=document.querySelector('.modulo3d-cabecalho').getBoundingClientRect();return {top:canvas.top,left:canvas.left,right:panel.right,headerRight:header.right,height:canvas.height,viewport:innerHeight};});
        assert.equal(rect.top,0);assert.ok(Math.abs(rect.left-rect.right)<2);assert.ok(rect.headerRight<=rect.left);assert.equal(rect.height,rect.viewport);
      }
      await page.locator('.modulo3d-recolher').click();
      assert.equal(await page.locator('#studioRenderButton').isVisible(),true,'comandos continuam acessíveis com o painel recolhido');
      assert.equal(await page.locator('#contas').isVisible(),true,'conta continua acessível com o painel recolhido');
      assert.equal(await page.locator('.studio-library').isVisible(),false);
      assert.equal(await page.locator('.studio-library').evaluate(el=>el.inert),true);
      let fullCanvas=await page.locator('#studioCanvasHost').boundingBox();assert.equal(fullCanvas.x,0);assert.equal(Math.round(fullCanvas.width),width);
      if(width>700){
        await page.locator('.modulo3d-alca').hover();
        assert.equal(await page.locator('.studio-library').isVisible(),true);
        fullCanvas=await page.locator('#studioCanvasHost').boundingBox();assert.equal(Math.round(fullCanvas.width),width,'painel sobreposto não desloca a câmera');
        await page.mouse.move(width-5,850);await page.clock.runFor(300);
        assert.equal(await page.locator('.studio-library').isVisible(),false,'recolhe após sair com o mouse');
        await page.locator('.modulo3d-alca').focus();await page.keyboard.press('Enter');
      }else await page.locator('.modulo3d-alca').tap();
      assert.equal(await page.locator('.studio-library').isVisible(),true);
      await page.locator('#studioLibrarySearch').focus();await page.mouse.move(width-5,850);await page.clock.runFor(300);
      assert.equal(await page.locator('.studio-library').isVisible(),true,'não esconde durante digitação');
      await page.keyboard.press('Escape');assert.equal(await page.locator('.studio-library').isVisible(),false);
      await page.locator('.modulo3d-alca').click();await page.locator('.modulo3d-recolher').click();
      assert.equal(await page.locator('#catalogStudio').evaluate(el=>el.classList.contains('modulo3d-auto')),false,'permite fixar o painel novamente');
      await page.locator('.studio-tool-menu-space [data-studio-menu-trigger]').click();
      await page.locator('.studio-tool-menu-space [data-studio-menu-panel]').waitFor();
      if(width>700){
        const menu=await page.locator('.studio-tool-menu-space [data-studio-menu-panel]').boundingBox(),canvas=await page.locator('#studioCanvasHost').boundingBox();
        assert.ok(menu.x>=canvas.x && menu.x+menu.width<=width,'menu permanece dentro da área 3D');
      }
      await page.getByText('Medidas e planta importada',{exact:true}).click();assert.equal(await page.locator('#studioRuler').isVisible(),true);
      assert.equal(await page.locator('#studioPlanInput').count(),1,'importação preservada sem duplicar controles');
      await page.keyboard.press('Escape');
      await page.locator('[data-studio-add="mesa"]').first().click();
      await page.waitForFunction(()=>document.getElementById('studioSelectedLabel').textContent.includes('Mesa Elo'));
      for(const action of ['frame-all','frame-selection','top-view','perspective-view']) await page.locator(`[data-studio-camera="${action}"]`).click();
      assert.equal(await page.locator('#studioPerspectiveView').getAttribute('aria-pressed'),'true');
      assert.doesNotMatch(await page.locator('#studioRoomStatus').textContent(),/Tudo dentro da planta/,'status permanece compacto após editar e trocar a vista');
      const checkContext=async selector=>{
        const layout=await page.evaluate(selector=>{
          const panel=document.querySelector(selector).getBoundingClientRect();
          const bottom=Math.max(...['studioRoomStatus','studioToolbar','contas'].map(id=>document.getElementById(id).getBoundingClientRect().bottom));
          return {top:panel.top,bottom,left:panel.left,right:panel.right,width:innerWidth};
        },selector);
        assert.ok(layout.top>=layout.bottom+7,'painel contextual fica abaixo de todos os botões, inclusive quando quebram linha');
        assert.ok(layout.left>=0 && layout.right<=layout.width,'ajustes permanecem dentro da tela');
      };
      await page.locator('#studioEnvironmentInput').setInputFiles('site/modelos/elo.webp');
      await page.locator('#studioEnvironmentControls:not(.hidden)').waitFor();
      await checkContext('#studioEnvironmentControls');
      await page.locator('#studioEnvironmentControls [data-wall-fit=contain]').click();
      assert.equal(await page.locator('#studioEnvironmentControls [data-wall-fit=contain]').evaluate(el=>el.classList.contains('active')),true,'ajustes da parede continuam funcionando');
      await page.screenshot({path:`outputs/site/3d-ajustes-parede-${width}.png`,fullPage:true,animations:'disabled',timeout:60000});
      await page.locator('#studioEnvironmentControls [data-wall-action=remove]').click();
      assert.equal(await page.locator('.modulo3d-contexto-cena').isVisible(),false,'não reserva espaço quando não há ajustes abertos');
      await page.locator('.studio-tool-menu-space [data-studio-menu-trigger]').click();
      await page.locator('#studioRuler').click();await page.locator('#studioRulerStatus:not(.hidden)').waitFor();
      await checkContext('#studioRulerStatus');
      await page.locator('.studio-tool-menu-space [data-studio-menu-trigger]').click();await page.locator('#studioRuler').click();
      await page.locator('#studioRenderButton').click();await page.locator('.studio-render-confirm').click();
      await page.locator('.catalog-credit-dialog [value=confirm]').waitFor();
      assert.equal(await page.locator('.site-render-percent').textContent(),'1%');assert.equal(requests,0,'IA aguarda confirmação dos créditos');
      await page.locator('.catalog-credit-dialog [value=confirm]').click();
      await page.waitForFunction(()=>document.querySelector('.site-render-card progress')?.value>=8);assert.equal(requests,1);
      await page.clock.fastForward(90000);
      const before=await page.locator('.site-render-card progress').getAttribute('value');assert.ok(Number(before)>8&&Number(before)<100);
      assert.match(await page.locator('.site-render-estimate').textContent(),/estimado/);
      await page.screenshot({path:`outputs/site/3d-progresso-${width}.png`,fullPage:true,animations:'disabled',timeout:60000});
      finish();await page.locator('.site-render-card.is-ready').waitFor();
      await page.waitForFunction(()=>document.getElementById('studioRenderButton').textContent==='Renderizar');
      await page.waitForFunction(()=>document.querySelector('.site-render-preview img')?.naturalWidth>0);
      assert.equal(await page.locator('.site-render-percent').textContent(),'100%');
      await page.clock.fastForward(120000);assert.equal(await page.locator('.site-render-card.is-ready').count(),1);
      await page.screenshot({path:`outputs/site/3d-foto-pronta-${width}.png`,fullPage:true,animations:'disabled',timeout:60000});
      await page.reload({waitUntil:'domcontentloaded',timeout:60000});await page.locator('.site-render-card.is-ready').waitFor({timeout:60000});
      assert.equal(await page.locator('.site-render-preview img').getAttribute('src'),base+'/site/modelos/elo.webp');
      await page.locator('.site-render-preview button').click();await page.locator('.site-render-viewer[open]').waitFor();await page.locator('.site-render-viewer button').click();
      await page.route('**/site/modelos/elo.webp',r=>r.fulfill({status:503,body:'falha de download'}));
      await page.locator('.site-render-download').click();await page.locator('.site-render-error:not([hidden])').waitFor();
      assert.equal(await page.locator('.site-render-card.is-ready').count(),1,'falha de download mantém a foto');
      await page.unroute('**/site/modelos/elo.webp');
      const download=page.waitForEvent('download');await page.locator('.site-render-download').click();await download;
      await page.locator('.site-render-card').waitFor({state:'detached'});
      await page.reload({waitUntil:'domcontentloaded',timeout:60000});await page.locator('#studioCanvasHost canvas').waitFor({timeout:60000});assert.equal(await page.locator('.site-render-card').count(),0);
      await page.evaluate(async image=>{const {criarRenderNotificacao}=await import('/site/render-notificacao.js?v=20261215-persistente');await criarRenderNotificacao({owner:'outra-conta',title:'Outra conta'}).complete({title:'Outra conta',image});},base+'/site/modelos/elo.webp');
      await page.reload({waitUntil:'domcontentloaded',timeout:60000});await page.locator('#studioCanvasHost canvas').waitFor({timeout:60000});assert.equal(await page.locator('.site-render-card').count(),0,'não restaura imagens de outra conta');
      await page.evaluate(async image=>{const {notify}=await import('/site/projetos-contexto.js?v=20261215-painel-render');notify({kind:'render',title:'Renderização pronta',image});},base+'/site/modelos/elo.webp');
      await page.locator('.site-render-card.is-ready').waitFor();await page.locator('.site-render-cancel').click();
      await page.reload({waitUntil:'domcontentloaded',timeout:60000});await page.locator('#studioCanvasHost canvas').waitFor({timeout:60000});assert.equal(await page.locator('.site-render-card').count(),0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
      console.log(`OK ${width}px: painel lateral, 3D até o topo, progresso, foto persistente, reload, falha de download, baixar e cancelar.`);
      await page.close();
    }
  }finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
