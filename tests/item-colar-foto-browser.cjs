/* Colar foto (Ctrl+V e botão) nas páginas do item e do kit, com a área de transferência real do Edge. */
const { chromium } = require('playwright');
const express = require('express');
const fs = require('fs');
const assert = require('node:assert/strict');
(async () => {
  const dir = 'Modulos/Estoque/CadastroItens/';
  const app = express();
  app.get('/' + dir + 'teste-:f', (q, r) => r.send(fs.readFileSync(dir + q.params.f, 'utf8')
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace('</body>', `<script>window.__CONTEXT={empresa_id:'e'};window.__avisos=[];window.alerta=t=>__avisos.push(t);window.supabaseClient={storage:{from:()=>({})}};</script>
<script type="module">import './itens.foto.mjs';import './itens.colar-foto.mjs';window.__pronto=1;</script></body>`)));
  app.get('/fora', (q, r) => r.send(`<body style="margin:0"><iframe src="/${dir}teste-${q.query.f}" allow="microphone; fullscreen; clipboard-write" style="border:0;width:100vw;height:100vh"></iframe>`));
  app.use(express.static(process.cwd()));
  const server = app.listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  const base = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    const page = await ctx.newPage(); const erros = []; page.on('pageerror', e => erros.push(e.message));
    const abrir = async (f) => { await page.goto(base + '/fora?f=' + f); const q = page.frames().find(x => x.url().includes('teste-')); await q.waitForFunction(() => window.__pronto); return q; };
    const copiar = (q, cor) => q.evaluate(async (cor) => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const x = c.getContext('2d'); x.fillStyle = cor; x.fillRect(0, 0, 600, 400); const b = await new Promise(r => c.toBlob(r)); await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); }, cor);
    const n = (q, s) => q.evaluate(s => document.querySelector(s).files.length, s);

    let q = await abrir('item-detalhes.html');
    await q.click('#itemDetailTitle'); await copiar(q, '#a33'); await page.keyboard.press('Control+V');
    await q.waitForFunction(() => document.querySelector('#itensFotoInput').files.length === 1 && document.querySelector('#itensFotoPreview').src.startsWith('blob:'));
    console.log('ok 1 Ctrl+V vai para a foto principal');
    await page.screenshot({ path: 'outputs/colar-foto.png' });

    await q.evaluate(() => { const g = document.querySelector('[data-item-photo-input="detalhe_02"]').closest('[data-item-panel], .item-tab-panel, [role=tabpanel]'); g.hidden = false; g.classList.add('active', 'is-active'); g.style.display = 'block'; });
    const det = q.locator('[data-item-photo-preview="detalhe_02"]'); await det.scrollIntoViewIfNeeded(); await det.hover(); await page.keyboard.press('Control+V');
    await q.waitForFunction(() => document.querySelector('[data-item-photo-input="detalhe_02"]').files.length === 1);
    assert.equal(await n(q, '[data-item-photo-input="detalhe_01"]'), 0);
    console.log('ok 2 Ctrl+V vai para o quadro embaixo do mouse');
    await q.locator('.item-photo-card', { has: q.locator('[data-item-photo-input="detalhe_01"]') }).getByText('Colar').click();
    await q.waitForFunction(() => document.querySelector('[data-item-photo-input="detalhe_01"]').files.length === 1);
    console.log('ok 3 botão Colar');

    await q.evaluate(() => { document.querySelector('#itensFotoInput').value = ''; const i = document.createElement('input'); i.id = 'txt'; document.body.prepend(i); i.focus(); });
    await page.mouse.move(2, 2);
    await q.evaluate(() => navigator.clipboard.writeText('SOFA')); await page.keyboard.press('Control+V');
    assert.equal(await q.inputValue('#txt'), 'SOFA'); assert.equal(await n(q, '#itensFotoInput'), 0);
    await q.evaluate(() => document.querySelector('#txt').blur());
    await q.locator('.item-photo-card-primary').getByText('Colar').click(); await q.waitForFunction(() => __avisos.length === 1);
    console.log('ok 4 texto continua indo para o campo; sem foto copiada, avisa');

    q = await abrir('cadastro-itens.html');
    await q.evaluate(() => document.querySelector('#kitsModal').classList.remove('hidden'));
    await q.locator('#kitsModal').click({ position: { x: 5, y: 5 } }); await copiar(q, '#3a3'); await page.mouse.move(2, 2); await page.keyboard.press('Control+V');
    await q.waitForFunction(() => document.querySelector('#kitFotoInput').files.length === 1); assert.equal(await n(q, '#itensFotoInput'), 0);
    console.log('ok 5 Montar kit');
    await page.screenshot({ path: 'outputs/colar-foto-kit.png' });
    assert.deepEqual(erros, []);
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
