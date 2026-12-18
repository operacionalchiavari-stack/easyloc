// Teste opt-in (RUN_EMAILS_LIVE=1): aba Parâmetros › E-mails com empresa e usuário temporários.
// Confere os três cards, salvar o e-mail do fechamento da Central de Metas e o "Ver como fica" (Edge Function central-metas-email).
require('dotenv').config({ quiet: true });
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', tipos[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); });

(async () => {
  if (process.env.RUN_EMAILS_LIVE !== '1') throw new Error('Defina RUN_EMAILS_LIVE=1');
  const url = process.env.SUPABASE_URL;
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const sufixo = crypto.randomUUID().slice(0, 8), senha = `Test-${crypto.randomUUID()}!`;
  let empresa, usuario, browser;
  await new Promise((r) => srv.listen(5615, r));
  try {
    empresa = ok(await admin.from('empresas').insert({ nome: `TESTE EMAILS ${sufixo}` }).select('id').single()).id;
    const u = ok(await admin.auth.admin.createUser({ email: `teste-emails-${sufixo}@example.invalid`, password: senha, email_confirm: true })).user; usuario = u.id;
    ok(await admin.from('usuarios').insert({ id: u.id, empresa_id: empresa, nome: 'Gestor Emails' }));
    ok(await admin.from('usuarios_empresas').insert({ user_id: u.id, empresa_id: empresa, role: 'admin' }));
    const cli = createClient(url, 'sb_publishable_tlm-v5vvX9jgChODJmDCtw_JqMxLtpZ', { auth: { persistSession: false, autoRefreshToken: false } });
    const sessao = ok(await cli.auth.signInWithPassword({ email: u.email, password: senha })).session;

    browser = await chromium.launch({ channel: 'msedge' });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const erros = []; page.on('pageerror', (e) => { if (!/sandboxed/.test(e.message)) erros.push(e.message); });
    await page.addInitScript(([s, emp]) => { localStorage.setItem('easyloc-auth', JSON.stringify(s)); sessionStorage.setItem('empresa_id', emp); sessionStorage.setItem('login_ok', '1'); }, [sessao, empresa]);
    await page.goto('http://localhost:5615/Modulos/Configuracoes/Parametros/parametros.html', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !document.querySelector('#salvarEmpresaParametros')?.disabled || document.querySelector('#empresaParametrosStatus')?.textContent === '', null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.click('#pr-tab-emails');
    await page.waitForSelector('#pr-painel-emails .pr-email-metas [data-salvar]', { timeout: 30000 });
    await page.waitForSelector('#pr-painel-emails .pr-email-pedido', { timeout: 30000 });
    await page.waitForSelector('#pr-painel-emails .pr-rel-fin', { timeout: 30000 });
    const titulos = await page.$$eval('#pr-painel-emails > .pr-card > h3', (h) => h.map((x) => x.textContent));
    assert.deepEqual(titulos, ['Fechamento do mês (Central de Metas)', 'E-mails do pedido', 'Relatórios do Financeiro por e-mail']);
    await page.click('#pr-tab-comercial');
    await page.waitForFunction(() => document.querySelector('#pr-tab-comercial').getAttribute('aria-selected') === 'true' && !document.querySelector('#salvarEmpresaParametros').disabled, null, { timeout: 30000 });
    assert.equal(await page.locator('#pr-painel-comercial .pr-email-pedido').count(), 0, 'E-mails do pedido saiu do Comercial');
    await page.click('#pr-tab-emails');
    await page.waitForFunction(() => document.querySelector('#pr-tab-emails').getAttribute('aria-selected') === 'true', null, { timeout: 30000 });
    assert.equal(await page.locator('#pr-painel-emails').isVisible(), true);
    assert.equal(await page.locator('#pr-painel-comercial').isVisible(), false);
    console.log('ok 1 - aba E-mails com os três cards');

    const card = page.locator('.pr-email-metas');
    await card.locator('[data-ativo]').check();
    await card.locator('[data-emails] input').fill('diretoria@example.com'); await card.locator('[data-emails] input').press('Enter');
    await card.locator('[data-emails] input').fill('rh@example.com'); await card.locator('[data-emails] input').press('Enter');
    await card.locator('[data-salvar]').click();
    await page.waitForFunction(() => document.querySelector('.pr-email-metas .pr-card-status')?.textContent === 'Salvo', null, { timeout: 15000 });
    const cfg = ok(await admin.from('central_email_config').select('*').eq('empresa_id', empresa).single());
    assert.equal(cfg.ativo, true); assert.deepEqual(cfg.emails, ['diretoria@example.com', 'rh@example.com']);
    console.log('ok 2 - salvou ligado com os e-mails');

    await card.locator('[data-ver]').click();
    await page.waitForSelector('dialog.prf-dlg[open] iframe', { timeout: 30000 });
    const assunto = await page.textContent('dialog.prf-dlg .prf-cab h4');
    const html = await page.$eval('dialog.prf-dlg iframe', (f) => f.srcdoc);
    assert.ok(/Central de Metas/.test(html) && /Quanto vai para cada setor/.test(html), 'e-mail com o conteúdo do fechamento');
    await page.screenshot({ path: path.join(root, 'outputs', 'parametros-emails-previa.png') });
    console.log('ok 3 - Ver como fica: ' + assunto);
    await page.keyboard.press('Escape');
    await page.screenshot({ path: path.join(root, 'outputs', 'parametros-emails.png'), clip: { x: 0, y: 0, width: 1440, height: 1500 } });
    assert.deepEqual(erros, []);
  } finally {
    if (browser) await browser.close();
    srv.close();
    if (empresa) {
      await admin.from('central_email_config').delete().eq('empresa_id', empresa);
      await admin.from('usuarios_empresas').delete().eq('empresa_id', empresa);
      if (usuario) { await admin.from('usuarios').delete().eq('id', usuario); await admin.auth.admin.deleteUser(usuario); }
      await admin.from('empresas').delete().eq('id', empresa);
    }
  }
})().catch((e) => { console.error(e); process.exit(1); });
