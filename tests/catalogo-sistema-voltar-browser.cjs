// Dez/2026: catálogo aberto pelo menu do sistema (dentro do dashboard): a pesquisa não vem marcada ao entrar e há
// o botão "Voltar" à esquerda da pesquisa (some no Portal). Digitar fora de um campo continua levando à pesquisa.
const { chromium } = require('playwright'); const express = require('express'); const assert = require('node:assert/strict');
const { installMock } = require('./mock-projetos.cjs');
(async () => {
  const app = express();
  app.get('/host.html', (req, res) => res.type('html').send(`<!doctype html><html><body style="margin:0">
<iframe id="cat" src="/Modulos/Comercial/Catalogo/catalogo.html" style="width:100vw;height:100vh;border:0"></iframe></body></html>`));
  app.use(express.static(process.cwd()));
  const server = app.listen(0, '127.0.0.1'); await new Promise((r) => server.on('listening', r));
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await context.route('https://**/*', (r) => r.fulfill({ body: '', contentType: 'text/javascript' }));
    await context.addInitScript(() => { sessionStorage.setItem('login_ok', '1'); try { localStorage.clear(); } catch {} });
    await context.addInitScript(installMock, { staff: true });
    await page.goto('http://127.0.0.1:' + server.address().port + '/host.html');
    const cat = page.frameLocator('#cat');
    const frame = () => page.frames().find((f) => f.url().includes('catalogo.html'));
    await cat.locator('[data-gateway-tile="catalogo"]').click();
    await cat.locator('.catalog-home-grid').waitFor();
    await page.waitForTimeout(400);
    assert.notEqual(await frame().evaluate(() => document.activeElement?.id), 'catalogSearch', 'pesquisa não vem marcada');
    const voltar = cat.locator('#catalogGlobalBack');
    await voltar.waitFor();
    const pos = await frame().evaluate(() => { const v = document.getElementById('catalogGlobalBack').getBoundingClientRect(), b = document.querySelector('.catalog-search').getBoundingClientRect(); return { dx: b.left - v.right, dy: Math.abs((v.top + v.height / 2) - (b.top + b.height / 2)) }; });
    assert.ok(pos.dx >= 0 && pos.dx < 20 && pos.dy < 4, 'Voltar à esquerda da pesquisa, na mesma linha ' + JSON.stringify(pos));
    if (process.env.FOTO) await page.screenshot({ path: process.env.FOTO, clip: { x: 0, y: 0, width: 1440, height: 260 } });
    console.log('ok 1 - pesquisa sem marcar e Voltar ao lado dela');
    await cat.locator('.catalog-home-card').first().click();
    await cat.locator('.catalog-grid-card').first().waitFor();
    assert.notEqual(await frame().evaluate(() => document.activeElement?.id), 'catalogSearch');
    await voltar.click();
    await cat.locator('.catalog-home-grid').waitFor();
    console.log('ok 2 - Voltar leva da categoria para as categorias');
    await page.mouse.click(700, 600);
    await page.keyboard.type('sof');
    assert.equal(await frame().evaluate(() => document.getElementById('catalogSearch').value), 'sof', 'digitar vai para a pesquisa');
    await cat.locator('#catalogSearch').fill('');
    console.log('ok 3 - digitar fora de um campo continua indo para a pesquisa');
    await voltar.click(); await cat.locator('.catalog-gateway').waitFor();
    assert.equal(await voltar.isVisible(), false, 'no Portal o Voltar some');
    console.log('ok 4 - no Portal o Voltar some');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
