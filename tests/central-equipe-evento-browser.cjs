// Dez/2026: "Equipe e veículos do evento" — documento que o Comercial gera para o cliente a partir da escala.
// Uso: node tests/central-equipe-evento-browser.cjs  (SP=<pasta> salva a foto da janela)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('node:assert/strict');
const base = 'http://localhost:5599/';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');
const CAM = { codigo: 'G', placa: 'HBZ7I14', modelo: 'Mercedes 1620', foto_url: 'https://fixture/cam.png', terceirizado: false };
const ETAPAS = [
  { id: 'e1', tipo: 'carregamento', nome: 'Carregamento', data: '2026-12-12', hora: '08:00', servico: false, caminhoes: [CAM], pessoas: [{ nome: 'Galpão Silva', papel: 'equipe', funcao: 'Carregador', funcionario_id: 'f9' }] },
  { id: 'e2', tipo: 'montagem', nome: 'Montagem', data: '2026-12-12', hora: '13:00', servico: false,
    caminhoes: [CAM, { codigo: 'FR1', placa: 'ABC1D23', modelo: 'VW Delivery', foto_url: 'https://fixture/quebrada.png', terceirizado: true, empresa: 'Fretes Serra' }],
    pessoas: [{ nome: 'Bruno Lima', papel: 'equipe', funcao: 'Montador', funcionario_id: 'f2', foto_path: 'e1/f2/foto.jpg' },
      { nome: 'Eduardo Nunes (Responsavel Teste)', papel: 'responsavel', funcao: 'Responsável de equipe', funcionario_id: 'f1', foto_path: 'e1/f1/foto.jpg' },
      { nome: 'Kauã Free', papel: 'equipe', funcao: 'Freelancer', free: true, foto_url: 'https://fixture/free.png' },
      { nome: 'Sem Foto', papel: 'equipe', funcao: 'Montador', funcionario_id: 'f3' },
      ...['Ana Paula Souza','Carlos Mendes','Diego Ramos','Fabio Teixeira','Gustavo Lima','Helena Costa'].map((n, i) => ({ nome: n, papel: 'equipe', funcao: 'Montador', funcionario_id: 'x' + i }))] },
  { id: 'e3', tipo: 'desmontagem', nome: 'Desmontagem', data: '2026-12-14', hora: '09:00', servico: false, caminhoes: [CAM], pessoas: [{ nome: 'Bruno Lima', papel: 'responsavel', funcao: 'Montador', funcionario_id: 'f2', foto_path: 'e1/f2/foto.jpg' }] },
  { id: 'e4', tipo: 'montagem', nome: 'Montagem Extra (1x)', data: '2026-12-13', hora: '10:00', servico: true, caminhoes: [], pessoas: [] }
];
const PEDIDO = { numero: '30', cliente_nome: 'Lis Decor', cliente_foto: 'https://fixture/lis.png', local_nome: 'Vale dos Desejos', endereco: 'Estrada do Passatempo, 976 - Areal - RJ', data_evento: '2026-12-13', data_entrega: '2026-12-12', horario_entrega: '13:00', data_coleta: '2026-12-14', horario_coleta: '09:00' };

function mock(dados) {
  window.alerta = (m) => { window.__alerta = m; };
  window.supabaseClient = {
    from() { const q = { select() { return q; }, eq() { return q; }, maybeSingle() { return Promise.resolve({ data: { nome: 'Chiavari', logo_url: 'https://fixture/logo.png' }, error: null }); } }; return q; },
    async rpc(nome, args) { window.__rpc = { nome, args }; return { data: dados, error: null }; },
    storage: { from(b) { return {
      async createSignedUrls(ps) { return { data: ps.map((p) => ({ path: p, signedUrl: p.includes('f2') ? 'https://fixture/assinada-' + p.split('/')[1] + '.png' : null })), error: null }; },
      getPublicUrl(p) { return { data: { publicUrl: 'https://fixture/avatar/' + p } }; }
    }; } }
  };
}

(async () => {
  const b = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(mock, { pedido: PEDIDO, etapas: ETAPAS });
    await ctx.route('**/*', (r) => {
      const u = r.request().url();
      if (u.startsWith('https://fixture/')) return /quebrada|avatar\/e1\/f3/.test(u) ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ contentType: 'image/png', body: PNG });
      if (!u.startsWith(base)) return r.fulfill({ body: '', contentType: 'text/css' });
      if (new URL(u).pathname === '/__t.html') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/styles/global.css"><link rel="stylesheet" href="/Modulos/Comercial/Catalogo/catalogo-projetos.css"><link rel="stylesheet" href="/Modulos/Comercial/Pedidos/equipe-evento.css"><body class="el-page"><script type="module">import { abrirEquipeEvento } from "/Modulos/Comercial/Pedidos/equipe-evento.mjs"; window.__abrir = () => abrirEquipeEvento({ sb: supabaseClient, empresaId: "e1", pedidoId: "p1" });</script></body>' });
      const f = path.join(process.cwd(), decodeURIComponent(new URL(u).pathname));
      if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
      r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.css') ? 'text/css' : f.endsWith('.html') ? 'text/html' : 'text/javascript' });
    });
    await p.goto(base + '__t.html');
    await p.waitForFunction(() => typeof window.__abrir === 'function');
    await p.evaluate(() => window.__abrir());
    await p.waitForSelector('.eqv-dialog .eqv-secao');
    assert.deepEqual(await p.evaluate(() => window.__rpc), { nome: 'pedido_equipe_evento', args: { p_empresa: 'e1', p_pedido: 'p1' } });
    const titulos = await p.locator('.eqv-secao-cab h3').allTextContents();
    assert.deepEqual(titulos, ['Entrega e montagem', 'Coleta e desmontagem', 'Montagem Extra (1x)']);
    const entrega = p.locator('.eqv-secao').first();
    const nomes = await entrega.locator('.eqv-pessoa strong').allTextContents();
    assert.equal(nomes[0], 'Eduardo Nunes', 'responsável primeiro e sem o "(Responsavel Teste)"');
    assert.ok(!nomes.includes('Galpão Silva'), 'quem fica no galpão (carregamento) não entra quando há montagem');
    assert.equal(nomes.length, 10);
    assert.match(await entrega.locator('.eqv-pessoa.is-resp small').textContent(), /Responsável/);
    assert.equal(await entrega.locator('.eqv-pessoa', { hasText: 'Bruno Lima' }).locator('img').getAttribute('src'), 'https://fixture/assinada-f2.png', 'foto do cadastro (link assinado)');
    assert.equal(await entrega.locator('.eqv-pessoa', { hasText: 'Eduardo Nunes' }).locator('img').getAttribute('src'), 'https://fixture/avatar/e1/f1.jpg', 'sem foto do cadastro, usa a da conta');
    assert.equal(await entrega.locator('.eqv-pessoa', { hasText: 'Kauã Free' }).locator('img').getAttribute('src'), 'https://fixture/free.png');
    assert.equal(await entrega.locator('.eqv-pessoa', { hasText: 'Sem Foto' }).locator('img').count(), 0, 'sem foto nenhuma: iniciais');
    assert.equal(await entrega.locator('.eqv-pessoa', { hasText: 'Sem Foto' }).locator('i').textContent(), 'SF');
    assert.deepEqual(await entrega.locator('.eqv-placa').allTextContents(), ['HBZ-7I14', 'ABC-1D23'], 'caminhões do carregamento e da montagem, sem repetir');
    assert.match(await entrega.locator('.eqv-caminhao', { hasText: 'ABC-1D23' }).textContent(), /Terceirizado · Fretes Serra/);
    assert.equal(await entrega.locator('.eqv-caminhao', { hasText: 'ABC-1D23' }).locator('img').count(), 0, 'foto do caminhão quebrada não aparece');
    assert.match(await entrega.locator('.eqv-quando').textContent(), /Sábado, 12\/12 · chegada 13:00/);
    assert.match(await p.locator('.eqv-secao').nth(2).textContent(), /Equipe ainda não definida.*Veículo ainda não definido/s);
    const cab = await p.textContent('.eqv-paper .eqv-topo');
    assert.match(cab, /Equipe e veículos/); assert.match(cab, /Pedido Nº 30/); assert.match(cab, /Lis Decor/);
    assert.match(await p.textContent('.eqv-paper .eqv-local'), /Vale dos Desejos/);
    const alinhado = await p.evaluate(() => { const papel = document.querySelector('.eqv-paper').getBoundingClientRect(), topo = document.querySelector('.eqv-topo').getBoundingClientRect(), local = document.querySelector('.eqv-local').getBoundingClientRect(), sec = document.querySelector('.eqv-secoes').getBoundingClientRect(); return Math.abs(topo.left - papel.left) < 1 && Math.abs(topo.right - papel.right) < 1 && Math.abs(local.left - sec.left) < 1; });
    assert.ok(alinhado, 'faixa de ponta a ponta e local alinhado com as seções');
    assert.ok(await p.evaluate(() => document.querySelector('.eqv-local h2').getBoundingClientRect().height < 40), 'nome do local numa linha');
    if (process.env.SP) await p.screenshot({ path: process.env.SP + '/equipe.png', fullPage: false });
    await p.click('[data-eqv-whats]');
    const texto = await p.evaluate(() => navigator.clipboard.readText());
    assert.match(texto, /\*Equipe e veículos · Pedido 30\*/); assert.match(texto, /• Eduardo Nunes \(responsável\)/); assert.match(texto, /🚚 HBZ-7I14 · Mercedes 1620/);
    // PDF: mesmo documento na impressão
    await p.evaluate(() => { window.__html = null; const orig = HTMLIFrameElement.prototype; Object.defineProperty(orig, 'srcdoc', { set(v) { window.__html = v; this.setAttribute('srcdoc', v); }, configurable: true }); });
    await p.click('[data-eqv-pdf]');
    await p.waitForFunction(() => window.__html);
    const html = await p.evaluate(() => window.__html);
    const q = await ctx.newPage(); await q.setContent(html, { waitUntil: 'networkidle' }); const pdf = await q.pdf({ preferCSSPageSize: true }); if (process.env.SP) { await q.emulateMedia({ media: 'print' }); await q.setViewportSize({ width: 794, height: 1123 }); await q.screenshot({ path: process.env.SP + '/equipe-pdf.png' }); } await q.close();
    const paginas = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    assert.equal(paginas, 1, 'cabe numa página só (achou ' + paginas + ')'); assert.ok(html.includes("equipe-evento.css") && html.includes("eqv-pessoas") && html.includes("HBZ-7I14"), "PDF com o mesmo documento");
    assert.deepEqual(errs, []);
    console.log('ok 1 - documento com entrega/coleta/serviço, responsável primeiro, fotos com reserva, placas, WhatsApp e PDF');

    // sem escala nenhuma
    await p.keyboard.press('Escape');
    await p.evaluate(() => { window.supabaseClient.rpc = async () => ({ data: { pedido: { numero: '31' }, etapas: [] }, error: null }); return window.__abrir(); });
    await p.waitForSelector('.eqv-vazio-geral');
    assert.match(await p.textContent('.eqv-vazio-geral'), /ainda não foram definidos/);
    console.log('ok 2 - pedido sem escala avisa que a logística ainda não definiu');
  } finally { await b.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
