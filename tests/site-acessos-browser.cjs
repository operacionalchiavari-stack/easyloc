const { chromium } = require('playwright');
const express = require('express');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const app = express(); app.use(express.static(process.cwd()));
  const server = app.listen(0); await new Promise(r => server.once('listening',r));
  const base = `http://localhost:${server.address().port}`;
  const empresa = 'bb1260f0-99cd-4d17-ab9b-23c299b4c50b';
  const browser = await chromium.launch({ channel:'msedge',headless:true });
  fs.mkdirSync('outputs/site',{recursive:true});
  try {
    for (const width of [1600,1366,390]) for (const tipo of ['visitante','comum','exclusivo']) {
      const page = await browser.newPage({viewport:{width,height:900}}), erros = [], glbs = [];
      page.on('pageerror',e => erros.push(e.message));
      page.on('request',r => { if (/\.glb/.test(r.url())) glbs.push(r.url()); });
      if (tipo !== 'visitante') await page.addInitScript(tipo => localStorage.setItem('chiavari_site_sessao',JSON.stringify({token:tipo,nome:'Cliente Teste',expira:Date.now()+3600000})),tipo);
      await page.addInitScript(()=>{window.supabase={createClient:(url)=>({auth:{getSession:async()=>({data:{session:null}})},rpc:async(n,args)=>{const r=await fetch(url+'/rest/v1/rpc/'+n,{method:'POST',body:JSON.stringify(args)});return {data:await r.json(),error:null};}})};});
      await page.route('https://**/*',r => r.fulfill({json:[]}));
      await page.route('**/rest/v1/rpc/**',async route => {
        const fn = route.request().url().split('/').pop();
        if (fn === 'site_quem') return route.fulfill({json:{nome:'Cliente Teste',foto_url:base+'/site/fotos/home-nossa-essencia.webp',cliente_id:'a',empresa_id:empresa,exclusivo:tipo==='exclusivo',modulo3d:tipo==='exclusivo'}});
        if (fn === 'projeto_listar') return route.fulfill({json:[{id:'pedido',noivos:'Evento de teste',data_evento:'2027-01-20',local_evento:'Jardim',itens:12,pedido_enviado_em:'2026-12-14T12:00:00Z'},{id:'rascunho',noivos:'Rascunho sem envio'}]});
        if (fn === 'catalogo_creditos_saldo') return route.fulfill({json:{saldo:20,custos:{tecido:1,render:2,planta:3,layout:4},historico:[]}});
        if (fn === 'site_inspiracoes') return route.fulfill({json:{pastas:[{id:'raiz',nome:'Casamentos',pai_id:null},{id:'sub',nome:'Ao ar livre',pai_id:'raiz'}],fotos:[
          {id:'f1',pasta_id:'sub',titulo:'Compartilhada',url:base+'/site/fotos/portal-m.webp'},
          ...(tipo==='exclusivo'?[{id:'f2',pasta_id:'sub',titulo:'Minha inspiração',url:base+'/site/fotos/home-nossa-essencia.webp',cliente_id:'a'},
            {id:'f3',pasta_id:'sub',titulo:'Outro cliente',url:base+'/indevida.jpg',cliente_id:'b'}]:[])
        ]}});
        if (fn === 'site_acervo') return route.fulfill({json:{exclusivo:tipo==='exclusivo',cliente_id:tipo==='exclusivo'?'a':null,itens:[{id:'peca',produto:'Cadeira Jardim',categoria:'Cadeiras',foto_url:base+'/site/fotos/portal-m.webp',itens_fotos:[
          {tipo:'galeria',url:base+'/site/fotos/como-trabalhamos-fundo.webp',titulo:'Pública'},
          ...(tipo==='exclusivo'?[{tipo:'galeria',cliente_id:'a',url:base+'/site/fotos/home-nossa-essencia.webp',titulo:'Minha foto'},
          {tipo:'galeria',cliente_id:'b',url:base+'/indevida.jpg',titulo:'Outra foto'}]:[])
        ]}]}});
        return route.fulfill({json:[]});
      });
      await page.goto(base+'/site/inspire-se.html');
      await page.waitForFunction(() => document.getElementById('inspiracoesConteudo').getAttribute('aria-busy') === 'false');
      assert.equal(await page.locator('[data-acesso-3d]').getAttribute('hidden') === null,tipo==='exclusivo');
      assert.equal(await page.locator('#menu a[href="inspire-se.html"]').textContent(),'Inspire-se');
      assert.equal(await page.locator('#menu a[href="lista.html"]').textContent(),'Meus pedidos');
      assert.equal(await page.locator('#contas a[href="lista.html"]').count(),0);
      if(tipo!=='visitante') {
        assert.equal(await page.locator('#contas .perfil-foto').getAttribute('alt'),'Foto de Cliente Teste');
        assert.equal(await page.locator('#contas .perfil-foto').evaluate(e=>e.getBoundingClientRect().width),width<700?44:56);
        if(width>=1280) assert.ok(await page.evaluate(()=>{const a=[...document.querySelectorAll('#menu a')].filter(e=>!e.hidden),contas=document.querySelector('#contas').getBoundingClientRect();return a.at(-1).getBoundingClientRect().right<=contas.left-8;}),'menu separado do perfil');
      }
      await page.locator('.inspiracoes-pasta').click(); await page.locator('.inspiracoes-pasta').click();
      assert.equal(await page.locator('.inspiracoes-foto').count(),tipo==='exclusivo'?2:1);
      assert.equal(await page.getByText('Outro cliente',{exact:true}).count(),0);
      await page.locator('.inspiracoes-foto').first().click(); assert.equal(await page.locator('dialog').isVisible(),true);
      if (tipo==='exclusivo') { await page.click('[data-foto-proxima]'); assert.match(await page.locator('figcaption').textContent(),/Minha inspiração/); }
      await page.keyboard.press('Escape'); assert.equal(await page.locator('dialog').isVisible(),false);
      await page.locator('#inspiracoesCaminho a').first().click(); assert.equal(await page.locator('.inspiracoes-pasta').count(),1);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (width===1366 && tipo==='exclusivo') await page.screenshot({path:'outputs/site/inspire-se.png',fullPage:true});
      if(tipo!=='visitante') {
        await page.goto(base+'/site/lista.html');
        await page.locator('.cpj-ped-linha').first().waitFor();
        assert.equal(await page.locator('#catalogProjetos').getAttribute('aria-label'),'Meus pedidos');
        assert.equal(await page.locator('.cpj-ped-linha').count(),2);
        assert.match(await page.locator('.cpj-ped-tabela').textContent(),/Evento de teste/);
        assert.match(await page.locator('.cpj-ped-tabela').textContent(),/Rascunho sem envio/);
        if(width===1366&&tipo==='exclusivo') await page.screenshot({path:'outputs/site/meus-pedidos.png',fullPage:true});
      }
      await page.goto(base+'/site/item.html?id=peca');
      await page.waitForFunction(() => document.getElementById('item').getAttribute('aria-busy')==='false');
      assert.equal(await page.locator('img[src*="indevida"]').count(),0);
      if (tipo==='exclusivo') {
        await page.locator('.item-ambiente .item-ampliar').click(); await page.keyboard.press('Escape');
        await page.locator('[data-sair]').evaluate(el => el.click());
        assert.equal(await page.locator('[data-acesso-3d]').isVisible(),false);
        assert.equal(await page.locator('.item-ambiente img[src*="home-nossa"]').count(),0);
      }
      if (tipo!=='exclusivo') {
        await page.goto(base+'/site/modulo-3d.html');
        await page.waitForFunction(() => !document.getElementById('modulo3dConteudo').textContent.includes('Verificando'));
        assert.equal(await page.locator('#modulo3dConteudo iframe').count(),0);
        await page.goto(base+'/site/index.html');
        assert.equal(await page.locator('.estudio').isVisible(),false);
        assert.equal(glbs.length,0);
      } else {
        await page.route('**/catalogo-studio3d.mjs*',r=>r.fulfill({contentType:'text/javascript',body:'export const cenaEditor={};export function initCatalogStudio3D(){document.getElementById("catalogStudio").dataset.pronto="true";}'}));
        await page.route('**/catalogo-projetos.mjs*',r=>r.fulfill({contentType:'text/javascript',body:'export function initCatalogProjetos(){};export function openCatalogProjetos(){};export function closeCatalogProjetos(){};'}));
        await page.addInitScript(()=>{window.supabase={createClient:()=>({})};});
        await page.goto(base+'/site/modulo-3d.html');
        await page.locator('#catalogStudio[data-pronto=true]').waitFor();
        assert.equal(await page.locator('#modulo3dConteudo iframe').count(),0);
        assert.equal(await page.locator('#siteCreditos #catalogCreditBalance').count(),1);
        await page.locator('[data-sair]').click(); await page.waitForURL('**/site/entrar.html?volta=modulo-3d.html');
      }
      assert.deepEqual(erros,[]); console.log(`OK ${width}px: ${tipo}, Inspire-se, fotos e 3D`); await page.close();
    }
    const page = await browser.newPage();
    await page.route('https://**/*',r=>r.fulfill({json:[]}));
    await page.goto(base+'/Modulos/Comercial/Catalogo/catalogo.html?ir=biblioteca');
    await page.waitForURL('**/site/inspire-se.html'); console.log('OK: link antigo abre o Inspire-se do site');
    await page.close();
  } finally { await browser.close(); await new Promise(r=>server.close(r)); }
})().catch(e=>{console.error(e);process.exitCode=1;});
