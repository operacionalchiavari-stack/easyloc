const { chromium } = require('playwright');
const express = require('express');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const app = express(); app.use(express.static(process.cwd()));
  const server = app.listen(0); await new Promise(r => server.once('listening', r));
  const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  fs.mkdirSync('outputs/site', { recursive: true });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width === 390 });
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.route('https://**/*', r => r.fulfill({ json: [] }));
      await page.goto(`http://localhost:${server.address().port}/site/index.html`, { waitUntil: 'domcontentloaded' });
      await page.locator('.estudio').scrollIntoViewIfNeeded();
      await page.waitForFunction(() => window.__estudio?.pecas.length === 5 && document.querySelector('.estudio').classList.contains('com-gesto'), null, { timeout: 60000 });
      assert.equal(await page.locator('.estudio .frase p').count(), 0);
      assert.equal(await page.locator('[data-piso=madeira]').getAttribute('aria-pressed'), 'true', 'madeira vem selecionada');
      assert.equal(await page.locator('[data-piso=branco]').getAttribute('aria-pressed'), 'false');
      assert.equal(await page.locator('.gesto-estudio').evaluate(e => getComputedStyle(e).pointerEvents), 'none', 'indicação não bloqueia os móveis');
      assert.equal(await page.locator('.gesto-mao').evaluate(e => getComputedStyle(e).animationName), 'estudio-arrastar');
      await page.waitForTimeout(1200);
      await page.locator('.estudio').screenshot({ path: `outputs/site/estudio-madeira-gesto-${width}.png` });
      if (width === 1440) {
        await page.locator('.estudio canvas').focus();
        await page.keyboard.press('Escape');
      } else {
        await page.locator('[data-piso=branco]').tap();
        assert.equal(await page.locator('[data-piso=branco]').getAttribute('aria-pressed'), 'true');
        await page.locator('[data-piso=madeira]').tap();
      }
      assert.equal(await page.locator('.estudio.com-gesto').count(), 0, 'indicação some na primeira interação');
      await page.evaluate(() => window.__estudio.escolher(0));
      await page.locator('[data-a=trocar]').click();
      await page.waitForFunction(() => document.querySelector('.ajuste b').textContent.includes('Orka'));
      assert.equal(await page.locator('[data-piso=madeira]').getAttribute('aria-pressed'), 'true');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      console.log(`OK ${width}px: piso madeira, gesto animado, dispensa ao interagir e troca de móvel`);
      await page.close();
    }
  } finally {
    await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r));
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
