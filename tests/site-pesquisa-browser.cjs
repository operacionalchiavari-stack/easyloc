const express = require('express');
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const app = express(); app.use(express.static(process.cwd()));
  const server = app.listen(0); await new Promise(r => server.once('listening', r));
  const base = `http://localhost:${server.address().port}/site/`;
  const itens = [
    { id: 'sofa', produto: 'Sofá Ilha', categoria: 'Estofados', referencia: 'S012', cor: 'Verde', foto_url: base + 'fotos/portal-m.webp' },
    { id: 'estante', produto: 'Estante Cacau', categoria: 'Armários e Estantes', referencia: 'EST001', foto_url: base + 'fotos/portal-m.webp' },
    { id: 'sem-foto', produto: 'Estante Sem Foto', categoria: 'Armários e Estantes' },
    { id: 'nome-html', produto: '<img src=x onerror=alert(1)>', categoria: 'Objetos', foto_url: base + 'fotos/portal-m.webp' }
  ];
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const erros = []; page.on('pageerror', e => erros.push(e.message));
      let falhar = false, pedidos = 0;
      await page.route('https://**/*', r => r.fulfill({ json: [] }));
      await page.route('**/rest/v1/rpc/**', r => {
        if (r.request().url().endsWith('catalogo_publico_carregar')) { pedidos++; return r.fulfill({ status: falhar ? 503 : 200, json: { itens } }); }
        return r.fulfill({ json: [] });
      });
      await page.goto(base + 'categoria.html?c=Arm%C3%A1rios%20e%20Estantes', { waitUntil: 'domcontentloaded' });
      const campo = page.getByRole('searchbox', { name: 'Pesquisar móveis' });
      await campo.waitFor(); assert.equal(pedidos, 0, 'carrega acervo somente ao pesquisar');
      const pos = await page.locator('.catalogo-pesquisa').boundingBox(), menu = await page.locator('.topo').boundingBox();
      assert.ok(pos.y >= menu.y + menu.height, 'campo fora do menu');
      await campo.fill('sofa');
      await page.locator('.catalogo-pesquisa-lista a').waitFor();
      assert.equal(await page.locator('.catalogo-pesquisa-lista strong').textContent(), 'Sofá Ilha', 'busca sem acentos em outras categorias');
      await campo.fill('EST001');
      await page.waitForFunction(() => document.querySelector('.catalogo-pesquisa-lista strong')?.textContent === 'Estante Cacau');
      assert.equal(pedidos, 1, 'reutiliza os dados durante a página');
      await campo.fill('inexistente');
      await page.waitForFunction(() => document.querySelector('.catalogo-pesquisa-resultados p')?.textContent.includes('Nenhuma peça'));
      assert.equal(await page.locator('.catalogo-pesquisa-lista a').count(), 0);
      await campo.fill('armarios');
      await page.locator('.catalogo-pesquisa-lista a').waitFor();
      assert.equal(await page.locator('.catalogo-pesquisa-lista a').count(), 1, 'somente peças com foto');
      await page.locator('.catalogo-pesquisa-lista a').focus(); await page.keyboard.press('Escape');
      assert.equal(await page.locator('#pesquisaResultados').isVisible(), false, 'Esc fecha sem reabrir ao focar o campo');
      await campo.fill('onerror'); await page.locator('.catalogo-pesquisa-lista a').waitFor();
      assert.equal(await page.locator('.catalogo-pesquisa-lista strong img').count(), 0);
      await campo.fill('estante'); await page.locator('.catalogo-pesquisa-lista a').waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: `outputs/site/pesquisa-${width}.png` });
      await page.locator('.catalogo-pesquisa-lista a').click();
      await page.waitForURL(base + 'item.html?id=estante&c=Arm%C3%A1rios%20e%20Estantes', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.querySelector('#item')?.getAttribute('aria-busy') === 'false');
      assert.equal(await page.locator('.catalogo-pesquisa').count(), 0, 'não entra no modo de tela cheia');
      assert.equal(await page.locator('h1').textContent(), 'Estante Cacau');
      falhar = true;
      await page.goto(base + 'catalogo.html', { waitUntil: 'domcontentloaded' });
      await campo.fill('sofa');
      await page.waitForFunction(() => document.querySelector('.catalogo-pesquisa-resultados p')?.textContent.includes('Não foi possível'));
      falhar = false; await page.getByRole('button', { name: 'Pesquisar', exact: true }).click();
      await page.locator('.catalogo-pesquisa-lista a').waitFor();
      await campo.fill(''); assert.equal(await page.locator('#pesquisaResultados').isVisible(), false);
      assert.deepEqual(erros, []);
      console.log(`PASS ${width}: busca global, acentos, referência, resultados, Esc, erros e item`);
      await page.close();
    }
  } finally { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); }
})().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
