const { chromium } = require('playwright');
const express = require('express');
const assert = require('node:assert/strict');

(async () => {
  const app = express(); app.use(express.static(process.cwd()));
  const server = app.listen(0); await new Promise(r => server.once('listening', r));
  const base = `http://localhost:${server.address().port}/site/`;
  const principal = base + 'fotos/portal-m.webp';
  const detalhe = base + 'fotos/home-nossa-essencia.webp';
  const ambientada = base + 'fotos/como-trabalhamos-fundo.webp';
  const itens = [
    { id: 'banco-branco', produto: 'Banco Branco', categoria: 'Bancos', subcategoria: 'Floral', cor: 'Branco', largura: 1.72, altura: .87, profundidade: .46, material: 'Madeira', referencia: 'BAN001', descricao_complementar: 'Feito à mão.', foto_url: principal, itens_fotos: [
      { tipo: 'detalhe', ordem: 1, url: detalhe, titulo: 'Entalhe' },
      { tipo: 'galeria', ordem: 1, url: ambientada, titulo: 'No jardim' },
      { tipo: 'galeria', ordem: 2, url: detalhe, titulo: 'No evento' },
      { tipo: 'galeria', ordem: 3, url: base + 'privada.jpg', cliente_id: 'cliente', titulo: 'Privada' }
    ] },
    { id: 'banco-azul', produto: 'Banco Azul', categoria: 'Bancos', subcategoria: 'Floral', cor: 'Azul', largura: 1.72, altura: .87, profundidade: .46, foto_url: principal },
    { id: 'relacionado', produto: 'Banco Jardim', categoria: 'Bancos', subcategoria: 'Floral', foto_url: principal },
    { id: 'relacionado-2', produto: 'Banco Reto', categoria: 'Bancos', subcategoria: 'Floral', foto_url: principal },
    { id: 'outra-categoria', produto: 'Cadeira Jardim', categoria: 'Cadeiras', subcategoria: 'Floral', foto_url: principal },
    { id: 'outra-subcategoria', produto: 'Banco Industrial', categoria: 'Bancos', subcategoria: 'Industrial', foto_url: principal },
    { id: 'so-detalhe', produto: 'Mesa sem ambientada', categoria: 'Mesas', foto_url: principal, itens_fotos: [{ tipo: 'detalhe', url: detalhe }] },
    { id: 'nome-html', produto: '<img src=x onerror=alert(1)>', categoria: 'Mesas', foto_url: principal }
  ];
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const erros = []; page.on('pageerror', e => erros.push(e.message));
      await page.route('https://**/*', r => r.fulfill({ json: [] }));
      let falhar = false;
      await page.route('**/rest/v1/rpc/**', r => {
        if (r.request().url().endsWith('catalogo_publico_carregar')) return r.fulfill({ status: falhar ? 503 : 200, json: { itens } });
        return r.fulfill({ json: [{ id: 'banco-branco', nome: 'Banco Branco', foto: principal }] });
      });
      const abrir = async id => {
        await page.goto(base + 'item.html?id=' + encodeURIComponent(id), { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.querySelector('#item').getAttribute('aria-busy') === 'false');
      };
      await page.goto(base + 'categoria.html?c=Bancos', { waitUntil: 'domcontentloaded' });
      await page.locator('.pecas-cat a.q').click();
      await page.waitForFunction(() => document.querySelector('#item')?.getAttribute('aria-busy') === 'false');
      assert.equal(await page.locator('h1').textContent(), 'Banco Branco');
      assert.equal(await page.locator('.navegacao ol').count(), 0);
      assert.ok(await page.locator('.item-marca img').isVisible());
      assert.equal(await page.locator('[data-voltar]').getAttribute('href'), 'categoria.html?c=Bancos');
      assert.equal(await page.locator('.item-ambiente-legenda').count(), 0);
      assert.equal(await page.locator('.item-variantes a').count(), 2);
      if (width > 760) {
        const lateral = await page.locator('.item-ambiente').boundingBox();
        assert.equal(lateral.y, 0); assert.equal(lateral.height, 900);
        assert.equal(lateral.x + lateral.width, width);
      }
      assert.match(await page.locator('.item-especificacoes').textContent(), /172 cm/);
      assert.match(await page.locator('.item-especificacoes').textContent(), /Madeira/);
      assert.equal(await page.locator('[data-galeria="ambiente"] .item-foto-contador').textContent(), '1 / 2', 'foto privada não entra');
      const relacionados = await page.locator('.item-combinacoes-grupo:not([inert]) a').evaluateAll(l => l.map(a => a.getAttribute('href')));
      assert.equal(relacionados.length, 2);
      assert.ok(relacionados.every(h => /id=relacionado/.test(h)), 'sem variantes nem outras categorias/subcategorias');
      await page.locator('[data-galeria="principal"]').hover();
      await page.getByRole('button', { name: 'Próxima foto', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('[data-galeria="principal"] img').alt === 'Entalhe');
      await page.getByRole('button', { name: 'Ampliar foto da peça', exact: true }).click();
      assert.ok(await page.locator('.item-zoom').isVisible());
      await page.getByRole('button', { name: 'Aumentar zoom' }).click();
      assert.equal(await page.locator('.item-zoom img').evaluate(e => e.style.width), '150%');
      await page.keyboard.press('Escape'); assert.equal(await page.locator('.item-zoom').isVisible(), false);
      await page.locator('[data-galeria="ambiente"]').hover();
      await page.getByRole('button', { name: 'Próxima foto ambientada', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('[data-galeria="ambiente"] img').alt === 'No evento');
      await page.getByRole('button', { name: 'Pausar fotos ambientadas', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'Retomar fotos ambientadas' }).getAttribute('aria-pressed'), 'true');
      await page.locator('.item-combinacoes-pausa').click();
      assert.equal(await page.locator('.item-combinacoes-trilha').evaluate(e => getComputedStyle(e).animationPlayState), 'paused');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: `outputs/site/item-detalhes-${width}.png`, fullPage: true });
      await page.locator('.item-variantes a:not([aria-current])').click();
      await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Banco Azul');
      assert.equal(await page.locator('.item-ambiente img').count(), 0, 'sem inventar foto ambientada para item sem galeria');
      await abrir('so-detalhe'); assert.equal(await page.locator('.item-ambiente img').count(), 0);
      assert.equal(await page.locator('.item-ambiente-vazio').count(), 1);
      await abrir('nome-html'); assert.equal(await page.locator('h1 img,.navegacao ol img').count(), 0);
      await abrir('inexistente'); assert.match(await page.locator('#item').textContent(), /não está disponível/);
      falhar = true; await abrir('banco-branco'); assert.ok(await page.getByRole('alert').isVisible());
      falhar = false; await page.emulateMedia({ reducedMotion: 'reduce' }); await abrir('banco-branco');
      assert.equal(await page.locator('.item-combinacoes-trilha').evaluate(e => getComputedStyle(e).animationName), 'none');
      assert.equal(await page.getByRole('button', { name: 'Retomar fotos ambientadas' }).getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('[data-voltar]').getAttribute('aria-keyshortcuts'), 'Escape');
      await page.keyboard.press('Escape');
      await page.waitForURL(base + 'categoria.html?c=Bancos', { waitUntil: 'domcontentloaded' });
      await page.locator('.pecas-cat a.q').click();
      await page.waitForFunction(() => document.querySelector('#item')?.getAttribute('aria-busy') === 'false');
      await page.keyboard.press('Escape');
      await page.waitForURL(base + 'categoria.html?c=Bancos', { waitUntil: 'domcontentloaded' });
      assert.deepEqual(erros, []);
      console.log(`PASS ${width}: categoria, detalhes, galerias públicas, variações, sugestões, zoom e estados`);
      await page.close();
    }
  } finally { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); }
})().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
