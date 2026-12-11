// Menu do topo (dez/2026): abre passando o mouse, não some no caminho até o item e só fecha com clique fora / Esc.
const { chromium } = require('playwright'); const assert = require('assert'); const fs = require('fs'); const path = require('path');
const js = fs.readFileSync(path.join(__dirname, '..', 'js', 'ui', 'portalNav.js'), 'utf8');
const cat = (id, nome, x) => `<div class="flyout flyout-categoria" id="${id}" style="position:absolute;left:${x}px;top:0"><button class="menu-item" type="button" style="width:120px;height:60px" onclick="portalAlternarFlyout('${id}')">${nome}</button>
  <div class="flyout-painel" role="menu"><a href="#" class="sub-item" style="display:block;height:40px">Item ${nome}</a>
  <div class="flyout" id="${id}-sub"><button class="sub-item sub-flyout" type="button" style="width:200px;height:40px" onclick="portalAlternarFlyout('${id}-sub')">Sub ${nome}</button><div class="flyout-painel"><a href="#" class="sub-item" style="display:block;height:40px">Dentro ${nome}</a></div></div></div></div>`;
const html = `<!doctype html><html><head><style>body{margin:0}#sidebar{position:fixed;top:0;left:0;right:0;height:60px;background:#333}
.flyout-painel{display:none;position:fixed;width:220px;background:#eee}.flyout.aberto>.flyout-painel{display:block}.flyout-painel .flyout-painel{position:absolute}
iframe{position:fixed;top:400px;left:0;width:600px;height:200px}</style></head><body>
<aside id="sidebar">${cat('fa', 'A', 100)}${cat('fb', 'B', 230)}${cat('fc', 'C', 360)}</aside><iframe srcdoc="<p style='height:180px'>sistema</p>"></iframe>
<script>${js}</script></body></html>`;
(async () => {
  const b = await chromium.launch({ channel: 'msedge' }); const p = await b.newPage({ viewport: { width: 1400, height: 800 } });
  const erros = []; p.on('pageerror', (e) => erros.push(e.message));
  await p.setContent(html);
  const aberto = (id) => p.evaluate((i) => document.getElementById(i).classList.contains('aberto'), id);
  await p.mouse.move(160, 30); await p.waitForTimeout(250);
  assert.ok(await aberto('fa'), 'passar o mouse abre'); console.log('ok 1 - passar o mouse abre a categoria');
  await p.mouse.move(700, 300); await p.waitForTimeout(500);
  assert.ok(await aberto('fa'), 'sair do menu não fecha na hora');
  await p.mouse.move(160, 30); await p.waitForTimeout(1000); assert.ok(await aberto('fa'), 'voltar antes do tempo cancela');
  await p.mouse.move(700, 300); await p.waitForTimeout(1500);
  assert.ok(!(await aberto('fa')), 'some sozinho depois de um tempinho'); console.log('ok 2 - fora do menu some sozinho em ~1 s; voltar antes cancela');
  await p.mouse.move(700, 350); await p.mouse.move(160, 30); await p.waitForTimeout(250);
  // caminho em diagonal: passa por B rapidamente e entra no painel de A
  await p.mouse.move(160, 30); await p.waitForTimeout(150);
  await p.mouse.move(280, 30, { steps: 3 }); await p.mouse.move(150, 80, { steps: 4 }); await p.waitForTimeout(500);
  assert.ok(await aberto('fa') && !(await aberto('fb')), 'passar rápido por outra categoria não troca'); console.log('ok 3 - passar por outra categoria a caminho do painel não troca');
  await p.mouse.move(290, 30); await p.waitForTimeout(450);
  assert.ok(await aberto('fb') && !(await aberto('fa')), 'parar em outra categoria troca'); console.log('ok 4 - parar em outra categoria troca');
  // subgrupo abre pelo mouse e fica
  const sb = await p.locator('#fb-sub > button').boundingBox();
  await p.mouse.move(sb.x + 20, sb.y + 20); await p.waitForTimeout(250);
  assert.ok(await aberto('fb-sub'), 'subgrupo abre'); const dent = await p.locator('#fb-sub .flyout-painel a').boundingBox();
  await p.mouse.move(dent.x + 10, dent.y + 10, { steps: 4 }); await p.waitForTimeout(1500);
  assert.ok(await aberto('fb-sub') && await aberto('fb'), 'subgrupo continua'); console.log('ok 5 - subgrupo abre pelo mouse e continua aberto com o mouse nele');
  // passar o mouse e clicar logo em seguida: continua aberto
  await p.mouse.move(420, 30); await p.waitForTimeout(450); await p.mouse.click(420, 30); await p.waitForTimeout(100);
  assert.ok(await aberto('fc'), 'clique logo depois de abrir não fecha'); console.log('ok 6 - clique logo depois de abrir pelo mouse confirma');
  await p.mouse.click(900, 300); await p.waitForTimeout(100);
  assert.ok(!(await aberto('fc')), 'clique fora fecha'); console.log('ok 7 - clique fora fecha');
  await p.mouse.move(160, 30); await p.waitForTimeout(250); await p.mouse.click(200, 500); await p.waitForTimeout(200);
  assert.ok(!(await aberto('fa')), 'clique no sistema (iframe) fecha'); console.log('ok 8 - clique no sistema embaixo fecha');
  await p.mouse.click(900, 300); await p.mouse.move(160, 30); await p.waitForTimeout(250); await p.keyboard.press('Escape'); assert.ok(!(await aberto('fa'))); console.log('ok 9 - Esc fecha');
  await p.mouse.move(700, 300); await p.mouse.move(160, 30); await p.waitForTimeout(250); const it = await p.locator('#fa > .flyout-painel > a').boundingBox();
  await p.mouse.move(it.x + 10, it.y + 10, { steps: 5 }); await p.mouse.click(it.x + 10, it.y + 10); await p.waitForTimeout(100);
  assert.ok(!(await aberto('fa')), 'escolher item fecha'); console.log('ok 10 - escolher um item fecha');
  assert.deepEqual(erros, []); await b.close(); console.log('OK - menu pelo mouse');
})().catch((e) => { console.error(e); process.exit(1); });
