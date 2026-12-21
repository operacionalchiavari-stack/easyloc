require('dotenv').config({ quiet: true });
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', tipos[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); });
(async () => {
  const url = process.env.SUPABASE_URL;
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const empresa = ok(await admin.rpc('gs_empresa_dona'));
  const ped = ok(await admin.from('separacoes_pedidos').select('id').eq('empresa_id', empresa).eq('numero_pedido', '1717'))[0].id;
  const senha = `Test-${crypto.randomUUID()}!`; let usuario, browser;
  await new Promise((r) => srv.listen(5635, r));
  try {
    const u = ok(await admin.auth.admin.createUser({ email: `perf-${crypto.randomUUID().slice(0, 8)}@example.invalid`, password: senha, email_confirm: true })).user; usuario = u.id;
    ok(await admin.from('usuarios').insert({ id: u.id, empresa_id: empresa, nome: 'Medição' }));
    ok(await admin.from('usuarios_empresas').insert({ user_id: u.id, empresa_id: empresa, role: 'admin' }));
    const cli = createClient(url, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const sessao = ok(await cli.auth.signInWithPassword({ email: u.email, password: senha })).session;
    await admin.from('seguranca_2fa_sessoes').insert({ user_id: u.id, metodo: 'whatsapp', session_id: JSON.parse(Buffer.from(sessao.access_token.split('.')[1], 'base64url')).session_id, expira_em: new Date(Date.now() + 864e5).toISOString() });
    browser = await chromium.launch({ channel: 'msedge' });
    const telas = (process.env.TELAS ? process.env.TELAS.replace('PED', ped) : 'dashboard.html,Modulos/Comercial/Pedidos/CentralPedidos.html,Modulos/Comercial/Pedidos/importar-pedidos.html,Modulos/Comercial/Pedidos/pedido.html?pedido=' + ped + '&modo=editar').split(',');
    for (const lento of (process.env.SO_LENTO ? [true] : process.env.SO_RAPIDO ? [false] : [false, true])) for (const t of telas) {
      const ctx = await browser.newContext({ viewport: { width: 1500, height: 940 } });
      await ctx.addInitScript(([s, emp]) => { localStorage.setItem('easyloc-auth', JSON.stringify(s)); sessionStorage.setItem('empresa_id', emp); sessionStorage.setItem('login_ok', '1'); sessionStorage.setItem('usuario_nome', 'Medição'); }, [sessao, empresa]);
      const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page); await cdp.send('Network.enable'); let bytes = 0, bytesSb = 0; const big = {}; const urls = {}; cdp.on('Network.responseReceived', (e) => { urls[e.requestId] = e.response.url; }); cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; const u = urls[e.requestId] || ''; if (/supabase/.test(u)) bytesSb += e.encodedDataLength; big[u.split('?')[0].replace(/^https?:\/\/[^/]+\//, '')] = (big[u.split('?')[0].replace(/^https?:\/\/[^/]+\//, '')] || 0) + e.encodedDataLength; });
      if (lento) { const c = cdp; await c.send('Network.emulateNetworkConditions', { offline: false, latency: 250, downloadThroughput: 1.5e6 / 8, uploadThroughput: 0.75e6 / 8 }); }
      const reqs = [];
      page.on('request', (r) => { const u = r.url(); reqs.push({ t: Date.now(), sb: /supabase\.co/.test(u), u: r.method() + ' ' + decodeURIComponent(u.replace(/^.*supabase\.co\//, '').replace(/^http:\/\/localhost:5635\//, '')).slice(0, 120) }); });
      page.on('requestfinished', async (r) => { const x = reqs.find((y) => y.req === undefined && y.u.endsWith(decodeURIComponent(r.url().replace(/^.*supabase\.co\//, '').replace(/^http:\/\/localhost:5635\//, '')).slice(0, 120))); });
      await page.route(/rpc\/edicao_trava/, (rt) => rt.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
      await page.route(/supabase\.co\/(rest\/v1\/(?!rpc\/)|storage\/v1\/object\/(?!public|sign))/, (rt) => ['GET', 'HEAD'].includes(rt.request().method()) ? rt.continue() : rt.fulfill({ status: 204, body: '' }));
      const t0 = Date.now();
      await page.goto((process.env.BASE || 'http://localhost:5635/') + t, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch((e) => console.log('ERRO', e.message.split('\n')[0]));
      await page.waitForLoadState('networkidle', { timeout: 90000 }).catch(() => {});
      const fim = Date.now() - t0;
      const sb = reqs.filter((r) => r.sb);
      console.log(JSON.stringify({ lento, tela: t.split('?')[0].split('/').pop(), ms: fim, pedidos_total: reqs.length, consultas_banco: sb.length, ultima_consulta_ms: sb.length ? sb[sb.length - 1].t - t0 : 0, kb: Math.round(bytes / 1024), kb_banco: Math.round(bytesSb / 1024) }));
      if (process.env.GRANDES && !lento) Object.entries(big).sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([u, b]) => console.log('    ', Math.round(b / 1024) + 'kb', u.slice(0, 110)));
      if (process.env.DETALHE) sb.forEach((x) => console.log('   ', x.t - t0, x.u));
      await ctx.close();
    }
  } finally {
    if (browser) await browser.close();
    if (usuario) { await admin.from('seguranca_2fa_sessoes').delete().eq('user_id', usuario); await admin.from('usuarios_empresas').delete().eq('user_id', usuario); await admin.from('usuarios').delete().eq('id', usuario); await admin.auth.admin.deleteUser(usuario); }
    srv.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
