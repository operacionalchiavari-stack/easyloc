const {chromium}=require('playwright');
const express=require('express');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const modulePath='Modulos/Comercial/Catalogo/catalogo-studio3d.mjs';
(async()=>{
  const app=express();app.use(express.static(process.cwd()));
  const server=app.listen(0);await new Promise(r=>server.once('listening',r));
  const base='http://localhost:'+server.address().port;
  console.log('Verificando câmera em',base);
  let browser;
  fs.mkdirSync('outputs/site',{recursive:true});
  try{
  browser=await chromium.launch({...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{channel:'msedge'}),headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const width of [1600,1366,390]){
    console.log('Abrindo viewport',width);
    const p=await browser.newPage({viewport:{width,height:900},hasTouch:width===390});
    p.setDefaultTimeout(20000);
    const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error('Erro da página:',e.message);});
    p.on('console',m=>{if(m.type()==='error')console.error('Console:',m.text());});
    // Test-only access to actual camera and meshes; production exports stay unchanged.
    await p.route('**/catalogo-studio3d.mjs?*',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(modulePath,'utf8')+'\nexport { studio as cameraFixture };'}));
    await p.addInitScript(()=>{
      Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>4});
      Object.defineProperty(navigator,'deviceMemory',{get:()=>4});
      localStorage.setItem('chiavari_site_sessao',JSON.stringify({token:'teste',nome:'Kelly',expira:Date.now()+3600000}));
      window.supabase={createClient:(url)=>({rpc:async(n,args)=>{const r=await fetch(url+'/rest/v1/rpc/'+n,{method:'POST',body:JSON.stringify(args)});return {data:await r.json(),error:null};},auth:{getSession:async()=>({data:{session:null}})},storage:{from:()=>({getPublicUrl:path=>({data:{publicUrl:path}})})}})};
    });
    await p.route('https://**/*',r=>r.fulfill({json:[]}));
    await p.route('**/rest/v1/rpc/**',r=>{
      const name=r.request().url().split('/').pop();
      if(name==='site_quem')return r.fulfill({json:{nome:'Kelly',cliente_id:'kelly',empresa_id:'bb1260f0-99cd-4d17-ab9b-23c299b4c50b',exclusivo:true,modulo3d:true}});
      if(name==='site_acervo')return r.fulfill({json:{exclusivo:true,empresa:{nome:'Chiavari'},itens:[{id:'mesa',produto:'Mesa Elo',categoria:'Mesas',largura:1.1,altura:.4,profundidade:1.1,itens_modelos_3d:[{status:'ativo',url:base+'/site/modelos/elo.glb'}]}]}});
      if(name==='catalogo_creditos_saldo')return r.fulfill({json:{saldo:40,custos:{},historico:[]}});
      return r.fulfill({json:[]});
    });
    await p.goto(base+'/site/modulo-3d.html');
    console.log('Página carregada',width);
    await p.locator('#studioCanvasHost canvas').waitFor({timeout:60000}).catch(async e=>{console.error(await p.locator('body').innerText());throw e;});
    await p.evaluate(async()=>{window.cameraState=(await import('/Modulos/Comercial/Catalogo/catalogo-studio3d.mjs?v=20261215-comandos-diretos')).cameraFixture;});
    await p.locator('[data-studio-add="mesa"]').first().click();
    await p.waitForFunction(()=>window.cameraState.objects.length===1);
    await p.locator('[data-studio-add="mesa"]').first().click();
    await p.waitForFunction(()=>window.cameraState.objects.length===2);
    console.log('Modelos carregados',width);
    const check=async(selection=false)=>{
      const data=await p.evaluate(selection=>{
        const s=window.cameraState,{THREE}=s.three;const box=new THREE.Box3();
        (selection?[s.selected]:s.objects).forEach(o=>box.union(new THREE.Box3().setFromObject(o)));
        const center=box.getCenter(new THREE.Vector3()).project(s.camera),points=[];
        for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])points.push(new THREE.Vector3(x,y,z).project(s.camera).toArray());
        return {center:center.toArray(),points};
      },selection);
      assert.ok(Math.abs(data.center[0])<.001&&Math.abs(data.center[1])<.001,JSON.stringify(data));
      assert.ok(data.points.every(p=>Math.abs(p[0])<.8&&Math.abs(p[1])<.8&&p[2]<1));
    };
    await check();
    await p.evaluate(()=>{const s=window.cameraState;s.objects[0].position.set(3,0,-2);s.objects[1].position.set(4,0,-1);s.camera.position.set(20,5,15);s.orbit.target.set(-5,0,0);s.orbit.update();});
    await p.locator('[data-studio-camera="frame-all"]').click();await check();
    await p.locator('[data-studio-camera="frame-selection"]').click();await check(true);
    await p.locator('[data-studio-camera="top-view"]').click();
    assert.equal(await p.locator('#studioTopView').getAttribute('aria-pressed'),'true');
    await p.locator('[data-studio-camera="frame-all"]').click();await check();
    await p.locator('[data-studio-camera="perspective-view"]').click();await check();
    assert.equal(await p.locator('#studioPerspectiveView').getAttribute('aria-pressed'),'true');
    await p.setViewportSize({width:width===390?430:1100,height:800});await p.waitForTimeout(150);await check();
    if(width!==390){
      const target=await p.evaluate(()=>window.cameraState.orbit.target.toArray());
      const rect=await p.locator('#studioCanvasHost canvas').boundingBox();
      await p.mouse.move(rect.x+rect.width*.15,rect.y+rect.height*.55);await p.mouse.wheel(0,-120);await p.waitForTimeout(250);
      assert.deepEqual(await p.evaluate(()=>window.cameraState.orbit.target.toArray()),target,'zoom mantém o centro');
      const positions=await p.evaluate(()=>window.cameraState.objects.map(o=>o.position.toArray()));
      await p.mouse.down({button:'right'});await p.mouse.move(rect.x+rect.width*.25,rect.y+rect.height*.6,{steps:8});await p.mouse.up({button:'right'});
      assert.deepEqual(await p.evaluate(()=>window.cameraState.objects.map(o=>o.position.toArray())),positions,'botão direito não move os móveis');
      await p.keyboard.press('c');await check();await p.keyboard.press('f');await check(true);
    }
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const overlaps=await p.evaluate(()=>{const controls=document.querySelector('.studio-camera-controls').getBoundingClientRect(),status=document.querySelector('#studioRoomStatus').getBoundingClientRect();return controls.left<status.right && controls.right>status.left && controls.top<status.bottom && controls.bottom>status.top;});
    assert.equal(overlaps,false,'controles não cobrem o indicador da planta');
    await p.locator('[data-studio-camera="perspective-view"]').click();
    await p.screenshot({path:`outputs/site/3d-camera-${width}.png`,fullPage:true});
    assert.deepEqual(errors,[]);console.log(`OK ${width}px: centralizar, seleção, superior, restaurar, resize e navegação.`);
    await p.close();
  }}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
