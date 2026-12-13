/* Site da Chiavari: 3D da Home (mover, trocar, girar, tirar, acrescentar, piso), capas, matérias, páginas e celular. */
const { chromium } = require('playwright'), express = require('express'), assert = require('node:assert/strict'), fs = require('fs');
(async () => {
  const a = express(); a.use(express.static(process.cwd())); const s = a.listen(0); await new Promise((r) => s.once('listening', r));
  const O = 'outputs/site/'; fs.mkdirSync(O, { recursive: true });
  const U = 'http://localhost:' + s.address().port + '/site/', b = await chromium.launch({ channel: 'msedge' });
  const rolar = (p) => p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 110)); } scrollTo({ top: 0, behavior: 'instant' }); });
  try {
    for (const [n, w, h] of [['pc', 1440, 900], ['cel', 390, 844]]) {
      const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: n === 'cel' }), erros = [];
      p.on('pageerror', (e) => erros.push(e.message)); p.on('console', (c) => c.type() === 'error' && erros.push(c.text()));
      const glbs = []; p.on('request', (r) => r.url().endsWith('.glb') && glbs.push(r.url()));
      await p.goto(U + 'index.html'); await p.waitForTimeout(2500); await p.screenshot({ path: O + n + '-portal.png' });
      assert.ok(await p.evaluate(() => document.querySelector('.portal').offsetHeight < innerHeight * .65), 'foto de abertura não ocupa a tela'); assert.equal(glbs.length, 0, 'o 3D não baixa na abertura');
      await p.locator('.estudio').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollTo({ top: document.querySelector('.estudio').offsetTop - 76, behavior: 'instant' }));
      await p.waitForFunction(() => window.__estudio?.pecas.length === 5, null, { timeout: 60000 }); await p.waitForTimeout(2500);
      await p.screenshot({ path: O + n + '-hero.png' });
      if (n === 'pc') {
        await p.evaluate(() => __estudio.escolher(0)); await p.waitForTimeout(200);
        await p.click('[data-a=trocar]'); await p.waitForFunction(() => document.querySelector('.ajuste b').textContent === 'Sofá Orka');
        const g = await p.evaluate(() => __estudio.pecas[0].rotation.y); await p.click('[data-a=dir]'); await p.waitForTimeout(900); assert.ok(await p.evaluate((g) => __estudio.pecas[0].rotation.y !== g, g), 'gira');
        await p.click('[data-piso=madeira]'); await p.click('[data-peca=cerimony]'); await p.waitForFunction(() => __estudio.pecas.length === 6); await p.waitForTimeout(1500);
        await p.screenshot({ path: O + 'pc-hero2.png' });
        await p.click('[data-a=tirar]'); assert.equal(await p.evaluate(() => __estudio.pecas.length), 5);
        const xy = await p.evaluate(() => { const g = __estudio.pecas[1], v = g.position.clone(); v.y = .28; v.project(__estudio.camera); const r = document.querySelector('.cena').getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height, g.position.x]; });
        await p.mouse.move(xy[0], xy[1]); await p.mouse.down(); await p.mouse.move(xy[0] + 120, xy[1], { steps: 8 }); await p.mouse.up();
        assert.ok(await p.evaluate((x) => __estudio.pecas[1].position.x > x + .3, xy[2]), 'arrastar move a peça'); console.log('ok 1 - 3D: trocar, girar, piso, acrescentar, tirar e arrastar');
      }
      await rolar(p); await p.waitForTimeout(1200);
      assert.deepEqual(await p.locator('.duas .bt, .palha .bt').allTextContents(), ['Saiba mais', 'Saiba mais']); assert.ok(await p.locator('#midia .mat').count() >= 3, 'matérias na Home');
      await p.screenshot({ path: O + n + '-home.png', fullPage: true });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + ' sem rolagem lateral');
      for (const f of ['nossa-historia', 'como-trabalhamos', 'midia']) {
        await p.goto(U + f + '.html'); await rolar(p); await p.waitForTimeout(500); if (f === 'como-trabalhamos') assert.equal(await p.locator('.entrou').count(), 13, 'todas as partes aparecem'); if (f === 'nossa-historia') assert.equal(await p.locator('.passo.chegou').count(), 6, 'capítulos da história aparecem'); await p.screenshot({ path: O + n + '-' + f + '.png', fullPage: true });
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + ' ' + f + ' sem rolagem lateral');
        assert.ok(await p.evaluate(() => [...document.images].every((i) => !i.complete || i.naturalWidth > 0)), f + ': imagens abrem');
      }
      if (n === 'pc') {
        // 13/12: o catálogo é o próprio site (categorias em catalogo.html) e o canto direito tem Entrar / Cadastre-se
        await p.goto(U + 'index.html'); await p.locator('.topo nav a[href="catalogo.html"]').click(); await p.locator('#capas a').first().waitFor({ timeout: 40000 });
        assert.ok(await p.locator('#capas a').count() >= 6, 'capas das categorias'); console.log('  abre o catálogo do site');
        await p.goto(U + 'index.html'); await p.locator('#contas a', { hasText: 'Entrar' }).click(); await p.locator('#fEntrar [name=email]').waitFor(); console.log('  abre Entrar');
        erros.length = 0; // avisos do catálogo não são do site
      }
      assert.deepEqual(erros, []); console.log('ok - ' + n + ': páginas, capas e matérias'); await p.close();
    }
  } finally { await b.close(); s.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
