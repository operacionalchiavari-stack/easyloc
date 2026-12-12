// Dez/2026: no pedido comercial, clicar (ou Enter) num item com mais de uma cor pergunta a cor e depois a quantidade.
const { chromium } = require('playwright'); const express = require('express'); const assert = require('node:assert/strict');
const { installMock } = require('./mock-projetos.cjs');
const CORES = [['c1','Castanho Claro'],['c2','Castanho Escuro'],['c3','Verde Musgo'],['c4','Preto'],['c5','Vinho']].map(([id, cor]) => ({ id, tipo: 'Item', produto: 'Poltrona Águines', categoria: 'Poltronas', material: 'Madeira', cor, descricao_complementar: 'Almofada Verde', largura: .67, altura: .95, profundidade: .57, foto_url: 'https://fixture/' + id + '.png', itens_fotos: [] }))
  .concat([{ id: 'u1', tipo: 'Item', produto: 'Poltrona Única', categoria: 'Poltronas', material: 'Madeira', cor: 'Cinza', largura: .6, altura: .9, profundidade: .5, foto_url: 'https://fixture/u1.png', itens_fotos: [] }]);
(async () => {
  const app = express();
  app.get('/host-pedido.html', (req, res) => res.type('html').send(`<!doctype html><html><body style="margin:0">
<input id="dataEntrega" value="2026-11-10"><input id="dataEvento" value="2026-11-11"><input id="dataColeta" value="2026-11-12">
<script>
  window.__pedidoClienteAtual = { nome: 'Lis', foto: '' }; window.__PEDIDO_ATUAL_ID = 'ped-1';
  const projeto = { id: 'ped-1', noivos: 'Lis', data_evento: '2026-11-11', local_evento: 'Vale', status: 'rascunho',
    dados: { ambientes: [{ id: 'a1', nome: 'Lounge', itens: [{ item_id: '1', quantidade: 2 }], renders: [], notas: '' }, { id: 'a2', nome: 'Bar', itens: [{ item_id: '1', quantidade: 1 }], renders: [], notas: '' }], plantas: [] } };
  window.__sincronizados = [];
  window.pedidoProjetoCatalogo = () => structuredClone(projeto);
  window.pedidoMetadadosCatalogo = () => ({ noivos: 'Lis', data_evento: '2026-11-11', data_evento_fim: null, local_evento: 'Vale' });
  window.pedidoSincronizarProjetoCatalogo = async (p) => { window.__sincronizados.push(structuredClone(p)); };
  window.__pedidoIrPara = () => {}; window.__pedidoSincronizarEtapa = () => {}; window.__salvarPedidoOperacional = async () => {};
</script>
<iframe id="cat" src="/Modulos/Comercial/Catalogo/catalogo.html?comercial=pedido" style="width:100vw;height:90vh;border:0"></iframe></body></html>`));
  app.use(express.static(process.cwd()));
  const server = app.listen(0, '127.0.0.1'); await new Promise((r) => server.on('listening', r));
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await context.route('https://**/*', (r) => r.fulfill({ body: '', contentType: 'text/javascript' }));
    await context.route('https://fixture/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#c9a874"/></svg>' }));
    await context.addInitScript(() => { sessionStorage.setItem('login_ok', '1'); try { localStorage.clear(); } catch {} });
    await context.addInitScript(installMock, { staff: true, extras: CORES });
    await context.addInitScript(() => {
      const orig = window.supabaseClient.rpc.bind(window.supabaseClient);
      window.supabaseClient.rpc = (nome, args) => nome === 'pedido_catalogo_estoque' ? Promise.resolve({ data: { c1: [6, 6], c2: [4, 1], c3: [5, 0] }, error: null }) : orig(nome, args);
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/host-pedido.html');
    await page.waitForFunction(() => typeof document.getElementById('cat').contentWindow.abrirProjetoComercialPedido === 'function', null, { timeout: 20000 });
    const frame = () => page.frames().find((f) => f.url().includes('catalogo.html'));
    const cat = page.frameLocator('#cat');
    await cat.locator('[data-home-category="poltronas"]').click();
    const card = cat.locator('.catalog-grid-card').filter({ hasText: 'Águines' });
    const cor = cat.locator('.catalog-cor-pop'), qtd = cat.locator('.cpj-qty-pop:not(.catalog-cor-pop) input');
    const qtde = (id) => page.evaluate((i) => (window.__sincronizados.at(-1)?.dados?.ambientes || []).flatMap((a) => a.itens).filter((x) => x.item_id === i).reduce((t, x) => t + x.quantidade, 0), id);
    await card.locator('.catalog-grid-card-name').click();
    await cor.waitFor();
    assert.equal(await cor.locator('[data-cor]').count(), 5);
    await cor.locator('[data-cor="c2"] small').filter({ hasText: '1 disponível' }).waitFor();
    assert.equal(await cor.locator('[data-cor="c3"] small').innerText(), 'Esgotado');
    const m = await frame().evaluate(() => { const p = document.querySelector('.catalog-cor-pop').getBoundingClientRect(), i = document.querySelector('.catalog-cor-pop img').getBoundingClientRect(), f = document.querySelector('.catalog-grid-card-photo > img').getBoundingClientRect(); return { dx: p.left + p.width / 2 - innerWidth / 2, dy: p.top + p.height / 2 - innerHeight / 2, foto: i.width, card: f.width }; });
    assert.ok(Math.abs(m.dx) < 3 && Math.abs(m.dy) < 3 && Math.abs(m.foto - m.card) < 3, 'centralizada e foto do tamanho do card ' + JSON.stringify(m));
    assert.ok(!(await cor.innerText()).includes('Almofada'), 'sem a descrição complementar');
    if (process.env.FOTO) await page.screenshot({ path: process.env.FOTO });
    const escolhida = await cor.locator('[data-cor]').nth(1).getAttribute('data-cor');
    await cor.locator('[data-cor]').nth(1).click();
    await qtd.waitFor(); assert.equal(await cor.count(), 0);
    if (await cat.locator('dialog[open]').count()) throw Error('pediu destino');
    await page.keyboard.type('3'); await page.keyboard.press('Enter');
    await qtd.waitFor({ state: 'detached' }); await page.waitForTimeout(1200);
    assert.equal(await qtde(escolhida), 3); assert.equal(await card.getAttribute('data-grid-item'), escolhida);
    console.log('ok 1 - clique: cor, quantidade, entrou a cor escolhida');
    // teclado: o cursor voltou para o card; Enter abre na cor atual, → anda, Enter escolhe, digita, Enter
    await page.keyboard.press('Enter'); await cor.waitFor();
    const proxima = await cor.locator('[data-cor]').nth(2).getAttribute('data-cor');
    await page.keyboard.press('ArrowRight');
    assert.equal(await frame().evaluate(() => document.activeElement.dataset.cor), proxima);
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Tab');
    assert.ok(await frame().evaluate(() => Boolean(document.activeElement.closest('.catalog-cor-pop'))), 'Tab fica na janela');
    await cor.locator(`[data-cor="${proxima}"]`).focus(); await page.keyboard.press('Enter');
    await qtd.waitFor(); await page.keyboard.type('2'); await page.keyboard.press('Enter'); await page.waitForTimeout(1200);
    assert.equal(await qtde(proxima), 2); assert.equal(await qtde(escolhida), 3);
    console.log('ok 2 - só com o teclado');
    await page.keyboard.press('Enter'); await cor.waitFor(); await page.keyboard.press('Escape');
    assert.equal(await cor.count(), 0); assert.ok(await frame().evaluate(() => document.activeElement.classList.contains('catalog-grid-card')));
    await cat.locator('.catalog-grid-card').filter({ hasText: 'Única' }).locator('.catalog-grid-card-name').click();
    await qtd.waitFor(); assert.equal(await cor.count(), 0);
    console.log('ok 3 - Esc volta para o card; item de uma cor vai direto para a quantidade');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
