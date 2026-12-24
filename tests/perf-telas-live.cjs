// Medição opt-in (RUN_PERF_LIVE=1) de velocidade das telas do menu, com usuário admin temporário (apagado no fim).
// Não grava nada: escrita direta em tabelas e no Storage é respondida como sucesso sem ir ao banco
// (funções rpc passam, porque quase todas as telas leem por elas).
// Para cada tela: tempo até terminar de carregar, consultas ao banco, elementos na página e quanto custa
// mudar uma linha da lista (o que acontece ao aprovar, salvar uma linha, digitar numa busca).
// TELAS=a,b limita às telas que contêm esses textos.
require('dotenv').config({ quiet: true });
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/json' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', tipos[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); });
const menu = fs.readFileSync(path.join(root, 'js/ui/sidebarMenu.js'), 'utf8');
let telas = [...new Set([...menu.matchAll(/(?:href|html)\s*:\s*["']([^"']*\.html[^"']*)/g)].map((m) => m[1]))];
if (process.env.TELAS) telas = telas.filter((t) => process.env.TELAS.split(',').some((x) => t.includes(x)));

(async () => {
  if (process.env.RUN_PERF_LIVE !== '1') throw new Error('Defina RUN_PERF_LIVE=1');
  const url = process.env.SUPABASE_URL;
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const empresa = process.env.EMPRESA || '1844507d-b5d7-4693-bfef-f27df2a3c0f4'; // demonstração; nunca a Chiavari sem pedir
  const senha = `Test-${crypto.randomUUID()}!`; let usuario, browser;
  await new Promise((r) => srv.listen(5634, r));
  const saida = [];
  try {
    const u = ok(await admin.auth.admin.createUser({ email: `perf-${crypto.randomUUID().slice(0, 8)}@example.invalid`, password: senha, email_confirm: true })).user; usuario = u.id;
    ok(await admin.from('usuarios').insert({ id: u.id, empresa_id: empresa, nome: 'Medição' }));
    ok(await admin.from('usuarios_empresas').insert({ user_id: u.id, empresa_id: empresa, role: 'admin' }));
    const cli = createClient(url, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const sessao = ok(await cli.auth.signInWithPassword({ email: u.email, password: senha })).session;
    await admin.from('seguranca_2fa_sessoes').insert({ user_id: u.id, metodo: 'whatsapp', session_id: JSON.parse(Buffer.from(sessao.access_token.split('.')[1], 'base64url')).session_id, expira_em: new Date(Date.now() + 864e5).toISOString() });
    browser = await chromium.launch({ channel: 'msedge' });
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 940 } });
    await ctx.addInitScript(([s, emp]) => { localStorage.setItem('easyloc-auth', JSON.stringify(s)); sessionStorage.setItem('empresa_id', emp); sessionStorage.setItem('login_ok', '1'); sessionStorage.setItem('usuario_nome', 'Medição'); }, [sessao, empresa]);
    for (const t of telas) {
      const page = await ctx.newPage();
      const reqs = []; const erros = [];
      page.on('request', (r) => { if (/supabase\.co/.test(r.url())) reqs.push({ t: Date.now(), u: r.method() + ' ' + decodeURIComponent(r.url().replace(/^.*supabase\.co\//, '')).slice(0, 110) }); });
      page.on('pageerror', (e) => erros.push(e.message));
      await page.route(/supabase\.co\/(rest\/v1\/(?!rpc\/)|storage\/v1\/object\/(?!public|sign))/, (rt) => rt.request().method() === 'GET' || rt.request().method() === 'HEAD' ? rt.continue() : rt.fulfill({ status: 204, body: '' }));
      const t0 = Date.now();
      try {
        await page.goto('http://localhost:5634/' + t, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
      } catch (e) { saida.push({ tela: t, erro: e.message.split('\n')[0] }); await page.close(); continue; }
      const carregou = Date.now() - t0;
      await page.waitForTimeout(800);
      const m = await page.evaluate(() => {
        const medir = (fn) => { const r = []; for (let k = 0; k < 7; k++) { const t0 = performance.now(); fn(k); document.body.offsetHeight; r.push(performance.now() - t0); } r.sort((a, b) => a - b); return Math.round(r[3]); };
        const linhas = document.querySelectorAll('tbody tr');
        const linha = linhas.length ? medir((k) => { const tr = linhas[k % linhas.length]; const c = tr.cloneNode(true); c.classList.toggle('zz'); tr.replaceWith(c); }) : null;
        const geral = medir((k) => document.body.classList.toggle('zz' + k));
        return { url: location.pathname, elementos: document.querySelectorAll('*').length, linhas: linhas.length, linha, geral };
      });
      const r = { tela: t, carregou, consultas: reqs.length, ...m, erros: erros.length };
      if (process.env.DETALHE) r.pedidos = reqs.map((x) => (x.t - t0) + 'ms ' + x.u);
      if (!/\/login\.html/.test(m.url)) saida.push(r); else saida.push({ tela: t, erro: 'foi para o login' });
      console.log(JSON.stringify(saida[saida.length - 1]));
      await page.close();
    }
  } finally {
    if (browser) await browser.close(); srv.close();
    if (usuario) { await admin.from('seguranca_2fa_sessoes').delete().eq('user_id', usuario); await admin.from('usuarios_empresas').delete().eq('user_id', usuario); await admin.from('usuarios').delete().eq('id', usuario); await admin.auth.admin.deleteUser(usuario); }
  }
  if (process.env.SAIDA) fs.writeFileSync(process.env.SAIDA, JSON.stringify(saida, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
