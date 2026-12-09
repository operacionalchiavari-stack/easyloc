// Dez/2026: fotos/vídeo de acesso do local (editor e galeria), valor mínimo por distância (Parâmetros e aviso no pedido)
// e a mídia no Cadastro de Locais. Uso: node tests/local-midia-minimo-km-browser.cjs
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('node:assert/strict');
const base = 'http://localhost:5599/';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');

function mock(banco) {
  window.__CONTEXT = { empresa_id: 'e1' };
  window.aguardarContexto = async () => window.__CONTEXT;
  window.lucide = { createIcons() {} };
  window.__banco = banco; window.__gravados = []; window.__removidos = [];
  window.confirmarGlobal = async (t) => { window.__confirmou = t; return window.__respostaConfirmar ?? false; };
  window.supabaseClient = {
    from(t) {
      let linhas = (window.__banco[t] || []).slice(), single = false;
      const q = {
        select() { return q; }, eq(k, v) { linhas = linhas.filter(l => l[k] === undefined || String(l[k]) === String(v)); return q; },
        order() { return q; }, range(a, b) { linhas = linhas.slice(a, b + 1); return q; }, limit() { return q; }, in() { return q; },
        ilike() { return q; }, or() { return q; }, gte() { return q; }, lte() { return q; }, neq() { return q; }, is() { return q; }, not() { return q; },
        single() { single = true; return q; }, maybeSingle() { single = true; return q; },
        update(row) { window.__gravados.push({ t, row, op: 'update' }); return q; }, insert(row) { window.__gravados.push({ t, row, op: 'insert' }); return q; },
        then(o, f) { return Promise.resolve({ data: single ? linhas[0] || null : linhas, error: null }).then(o, f); }
      };
      return q;
    },
    auth: { async getSession() { return { data: { session: { user: { id: 'u1' } } } }; }, async getUser() { return { data: { user: { id: 'u1' } } }; } },
    async rpc(nome, args) { window.__gravados.push({ t: 'rpc:' + nome, row: args }); return { data: (window.__banco.rpc || {})[nome] ?? null, error: null }; },
    storage: { from(b) { return {
      async upload(p, f, o) { window.__gravados.push({ t: 'upload:' + b, row: { path: p, type: f.type } }); return { data: { path: p }, error: null }; },
      getPublicUrl(p) { return { data: { publicUrl: 'https://fixture/' + b + '/' + p } }; },
      async remove(ps) { window.__removidos.push(...ps); return { error: null }; }
    }; } }
  };
}

async function abrir(b, pagina, banco, html) {
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.addInitScript(mock, banco);
  await p.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith('https://fixture/')) return r.fulfill({ contentType: u.endsWith('.mp4') ? 'video/mp4' : 'image/png', body: PNG });
    if (!u.startsWith(base)) return r.fulfill({ body: '', contentType: 'text/javascript' });
    if (html && new URL(u).pathname === '/__teste.html') return r.fulfill({ body: html, contentType: 'text/html' });
    const f = path.join(process.cwd(), decodeURIComponent(new URL(u).pathname));
    if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    if (/(supabase|context|google|permissions|doisFatores)\.js/.test(u)) return r.fulfill({ body: '', contentType: 'text/javascript' });
    r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : f.endsWith('.css') ? 'text/css' : 'text/javascript' });
  });
  await p.goto(base + pagina);
  return { p, errs };
}

(async () => {
  const b = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    // ---------- Parâmetros: valor mínimo por distância ----------
    const htmlParam = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/Modulos/Configuracoes/Parametros/parametros.css"><div id="host"></div><script src="/Modulos/Configuracoes/Parametros/parametros-minimo-km.js"></script><script>carregarParametrosMinimoKm(document.getElementById("host"),"e1")</script>';
    let { p, errs } = await abrir(b, '__teste.html', { rpc: { comercial_minimo_km: { ativo: false, base: 'locacao', faixas: [] } } }, htmlParam);
    await p.waitForSelector('.pmk-tab tbody tr');
    assert.equal(await p.locator('.pmk-tab tbody tr').count(), 4, 'começa com 4 faixas sugeridas');
    assert.deepEqual(await p.locator('.pmk-nome').allTextContents(), ['Até 20 km', 'De 20 a 50 km', 'De 50 a 100 km', 'Acima de 100 km']);
    const valores = ['1.500,00', '3000', '5000', '9000'];
    for (let i = 0; i < 4; i++) await p.locator('.pmk-tab [name=valor]').nth(i).fill(valores[i]);
    await p.check('[name=ativo]');
    await p.click('[data-salvar]');
    await p.waitForFunction(() => /Salvo/.test(document.querySelector('.pr-card-status').textContent));
    const salvo = await p.evaluate(() => window.__gravados.find(g => g.t === 'rpc:comercial_minimo_km_salvar').row.p_config);
    assert.equal(salvo.ativo, true); assert.equal(salvo.base, 'locacao');
    assert.deepEqual(salvo.faixas, [{ ate_km: 20, valor: 1500 }, { ate_km: 50, valor: 3000 }, { ate_km: 100, valor: 5000 }, { ate_km: null, valor: 9000 }]);
    await p.click('[data-add]'); await p.click('[data-salvar]');
    assert.match(await p.textContent('.pr-card-status'), /Salvo/, 'faixa vazia é ignorada');
    await p.locator('.pmk-tab [name=ate]').last().fill(''); await p.locator('.pmk-tab [name=ate]').nth(2).fill(''); await p.locator('.pmk-tab [name=ate]').nth(2).dispatchEvent('change');
    await p.click('[data-salvar]');
    assert.match(await p.textContent('.pr-card-status'), /Só uma faixa/, 'duas faixas sem limite são recusadas');
    assert.deepEqual(errs, []); await p.close();
    console.log('ok 1 - Parâmetros: faixas de valor mínimo por distância, ordenadas e validadas');

    // ---------- Pedido: aviso e confirmação ----------
    const htmlPed = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/Modulos/Comercial/Pedidos/pedido.css"><div class="pedido-screen"><section class="finance-card"><strong id="resumoTotalGeral">R$ 3.400,00</strong></section></div><script>window.kmPedido=35;window.__PEDIDO_VALORES={locacao:3000};</script><script src="/js/pedido/pedido.minimo-km.js"></script>';
    ({ p, errs } = await abrir(b, '__teste.html', { rpc: { comercial_minimo_km: { ativo: true, base: 'locacao', faixas: [{ ate_km: 20, valor: 2000 }, { ate_km: 50, valor: 5000 }, { ate_km: null, valor: 9000 }] } } }, htmlPed));
    await p.waitForSelector('#pedidoMinimoKm.abaixo');
    const aviso = await p.textContent('#pedidoMinimoKm');
    assert.match(aviso, /Abaixo do mínimo/); assert.match(aviso, /de 20 km a 50 km/); assert.match(aviso, /Faltam R\$\s*2\.000,00/);
    assert.equal(await p.evaluate(() => window.__pedidoMinimoKm.conferirAoSalvar('orcamento')), true, 'orçamento não pergunta');
    assert.equal(await p.evaluate(() => window.__pedidoMinimoKm.conferirAoSalvar('aprovado')), false, 'reservar abaixo do mínimo pede confirmação');
    assert.match(await p.evaluate(() => window.__confirmou), /Salvar mesmo assim/);
    assert.equal(await p.evaluate(() => { window.__respostaConfirmar = true; return window.__pedidoMinimoKm.conferirAoSalvar('pre_reserva'); }), true, 'confirmando, salva');
    await p.evaluate(() => { window.__PEDIDO_VALORES.locacao = 6000; window.__pedidoMinimoKm.pintar(); });
    assert.match(await p.textContent('#pedidoMinimoKm'), /Valor mínimo atingido/);
    await p.evaluate(() => { window.kmPedido = 120; window.__PEDIDO_VALORES.locacao = 6000; window.__pedidoMinimoKm.pintar(); });
    assert.match(await p.textContent('#pedidoMinimoKm'), /acima de 50 km.*Faltam R\$\s*3\.000,00/s, 'última faixa sem limite');
    assert.deepEqual(errs, []); await p.close();
    console.log('ok 2 - pedido: aviso no resumo pela faixa da distância e confirmação ao reservar abaixo do mínimo');

    // ---------- Editor e galeria de mídia ----------
    const htmlMid = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/styles/local-midia.css"><div id="ed"></div><div id="ler"></div><script src="/js/ui/local-midia.js"></script><script>window.ed=EasyLocLocalMidia.editor(document.getElementById("ed"),{sb:supabaseClient,empresaId:"e1",valor:{entrada:[{url:"https://fixture/locais-midia/e1/antiga.jpg",path:"e1/antiga.jpg",tipo:"foto"}]}})</script>';
    ({ p, errs } = await abrir(b, '__teste.html', {}, htmlMid));
    await p.waitForSelector('.lm-editor');
    assert.equal(await p.locator('.lm-ed-grupo').count(), 2);
    assert.match(await p.textContent('.lm-ed-grupo[data-grupo="trajeto"]'), /Caminho do caminhão até o evento/);
    await p.setInputFiles('[data-lm-arquivo="trajeto"]', { name: 'caminho.mp4', mimeType: 'video/mp4', buffer: PNG });
    await p.waitForSelector('.lm-ed-grupo[data-grupo="trajeto"] .lm-item.is-video');
    await p.setInputFiles('[data-lm-arquivo="entrada"]', { name: 'portao.png', mimeType: 'image/png', buffer: PNG });
    await p.waitForFunction(() => document.querySelectorAll('.lm-ed-grupo[data-grupo="entrada"] .lm-item').length === 2);
    await p.setInputFiles('[data-lm-arquivo="entrada"]', { name: 'texto.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
    assert.match(await p.textContent('.lm-ed-status'), /não é foto nem vídeo/);
    const ups = await p.evaluate(() => window.__gravados.filter(g => g.t === 'upload:locais-midia').map(g => g.row));
    assert.equal(ups.length, 2); assert.ok(ups.every(u => u.path.startsWith('e1/')), 'na pasta da empresa');
    // remover: a antiga só sai do Storage ao salvar; a nova (ainda não salva) sai na hora
    await p.click('[data-lm-remover="entrada:0"]');
    assert.deepEqual(await p.evaluate(() => window.__removidos), []);
    assert.deepEqual(await p.evaluate(() => window.ed.pendentesRemover()), ['e1/antiga.jpg']);
    const v = await p.evaluate(() => window.ed.valor());
    assert.equal(v.entrada.length, 1); assert.equal(v.trajeto.length, 1); assert.equal(v.trajeto[0].tipo, 'video');
    await p.evaluate(() => window.ed.salvo());
    await p.waitForFunction(() => window.__removidos.includes('e1/antiga.jpg'));
    // galeria de leitura com o visualizador
    await p.evaluate((m) => { document.getElementById('ler').innerHTML = EasyLocLocalMidia.html(m, { titulo: 'Acesso ao local' }); }, v);
    assert.match(await p.textContent('#ler'), /Entrada do local.*Caminho do caminhão/s);
    await p.click('#ler [data-lm-abrir="trajeto:0"]');
    await p.waitForSelector('.lm-visor[open] video');
    await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.lm-visor').open);
    assert.equal(await p.evaluate(() => EasyLocLocalMidia.html({}, {})), '', 'sem mídia, nada');
    assert.deepEqual(errs, []); await p.close();
    console.log('ok 3 - editor envia foto e vídeo para a pasta da empresa, remove e abre o visualizador');

    // ---------- Cadastro de Locais ----------
    const local = { id: 'l1', empresa_id: 'e1', nome_razao: 'Villa Teste', endereco: 'Rua A, 10 - Centro, Petrópolis - RJ', status: 'Ativo', tags: {}, latitude: -22.5, longitude: -43.2,
      midia_acesso: { entrada: [{ url: 'https://fixture/locais-midia/e1/a.jpg', path: 'e1/a.jpg', tipo: 'foto' }], trajeto: [{ url: 'https://fixture/locais-midia/e1/b.mp4', path: 'e1/b.mp4', tipo: 'video' }] } };
    ({ p, errs } = await abrir(b, 'Modulos/Comercial/CadastroLocais/cadastro-locais.html', { locais_empresas: [local], usuarios_empresas: [{ user_id: 'u1', empresa_id: 'e1' }] }));
    await p.waitForFunction(() => typeof window.Locais_abrirDetalhesPorIdOuNome === 'function');
    await p.waitForSelector('#locaisTable tr');
    const topo = await p.evaluate(() => { const h = document.querySelector('.header-list h2').getBoundingClientRect(), s = document.getElementById('locaisSearchInput').getBoundingClientRect(), t = document.querySelector('.el-table-card').getBoundingClientRect(); return { mesmaLinha: Math.abs((s.top + s.bottom) / 2 - (h.top + h.bottom) / 2) < 20 && s.right < window.innerWidth / 2 - 100, filtros: getComputedStyle(document.querySelector('.locais-filters')).display, tabelaDepois: t.top - s.bottom }; });
    if (process.env.SP) await p.screenshot({ path: process.env.SP + '/lista.png' });
    assert.ok(topo.mesmaLinha, 'pesquisa na linha do título, à esquerda'); assert.equal(topo.filtros, 'none', 'sem a barra de filtros'); assert.ok(topo.tabelaDepois < 60, 'tabela logo abaixo do título');
    await p.click('#locaisSearchInput'); await p.fill('#locaisSearchInput', 'nada disso'); await p.waitForFunction(() => !document.querySelector('#locaisTable').textContent.includes('Villa Teste')); await p.fill('#locaisSearchInput', 'villa'); await p.waitForFunction(() => document.querySelector('#locaisTable').textContent.includes('Villa Teste'));
    await p.evaluate(() => window.Locais_abrirDetalhesPorIdOuNome({ id: 'l1' }));
    await p.waitForSelector('#locaisMidiaAcesso .lm-leitura');
    assert.equal(await p.locator('#locaisMidiaAcesso .lm-item').count(), 2, 'visualização mostra a galeria');
    assert.equal(await p.locator('#locaisMidiaAcesso .lm-add').count(), 0, 'sem enviar enquanto só visualiza');
    await p.evaluate(() => window.Locais_enableEdit());
    await p.waitForSelector('#locaisMidiaAcesso .lm-editor');
    assert.equal(await p.locator('#locaisMidiaAcesso .lm-add').count(), 2, 'editando, dá para enviar nos dois grupos');
    if (process.env.SP) { await p.locator('.local-acesso-card').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.SP + '/acesso.png', fullPage: true }); }
    const ordem = await p.evaluate(() => { const c = document.querySelector('.local-acesso-card').getBoundingClientRect(), m = document.querySelector('.local-map-card').getBoundingClientRect(), n = document.querySelector('.local-field-name').getBoundingClientRect(); return c.top > m.bottom - 1 && c.top > n.bottom; });
    assert.ok(ordem, 'acesso ao local no fim do cadastro, depois do mapa');
    assert.deepEqual(errs.filter(e => !/google|maps|lucide|crypto/i.test(e)), []); await p.close();
    console.log('ok 4 - Cadastro de Locais: galeria na visualização e editor ao editar');
    // ---------- Pedido: mídia dentro dos cartões de observações de entrega e de coleta ----------
    const htmlObs = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/Modulos/Comercial/Pedidos/pedido.css"><link rel="stylesheet" href="/styles/local-midia.css"><div class="pedido-screen"><div class="pedido-observacoes-evento">' +
      '<label class="pedido-observacao-card" for="observacoesEntrega"><span>Observações de entrega</span><textarea id="observacoesEntrega"></textarea><div class="pedido-obs-midia" data-midia-local hidden></div></label>' +
      '<label class="pedido-observacao-card" for="observacoesColeta"><span>Observações de coleta</span><textarea id="observacoesColeta"></textarea><div class="pedido-obs-midia" data-midia-local hidden></div></label></div></div>' +
      '<script src="/js/ui/local-midia.js"></script><script>document.querySelectorAll("[data-midia-local]").forEach((h)=>EasyLocLocalMidia.montar(h,{entrada:[{url:"https://fixture/locais-midia/e1/a.jpg",tipo:"foto"}],trajeto:[{url:"https://fixture/locais-midia/e1/b.mp4",tipo:"video"}]},{titulo:"Acesso ao local"}))</script>';
    ({ p, errs } = await abrir(b, '__teste.html', {}, htmlObs));
    await p.waitForSelector('#observacoesEntrega ~ .pedido-obs-midia .lm-item');
    assert.equal(await p.locator('.pedido-observacao-card .lm-leitura').count(), 2, 'nos dois cartões');
    await p.locator('label[for="observacoesColeta"] [data-lm-abrir="trajeto:0"]').click();
    await p.waitForSelector('.lm-visor[open] video');
    assert.equal(await p.evaluate(() => document.activeElement?.id || ''), '', 'não joga o cursor para o texto');
    await p.keyboard.press('Escape');
    await p.evaluate(() => document.querySelectorAll('[data-midia-local]').forEach((h) => EasyLocLocalMidia.montar(h, {})));
    assert.equal(await p.locator('[data-midia-local]:not([hidden])').count(), 0, 'local sem mídia: nada aparece');
    assert.deepEqual(errs, []); await p.close();
    console.log('ok 5 - pedido: fotos e vídeos do local dentro dos cartões de entrega e de coleta');
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
