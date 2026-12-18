// Regras do js/core/aoVivo.js (17/12/2026): node tests/ao-vivo-browser.cjs
// Supabase simulado: dispara avisos de mudança e confere quando a tela recarrega.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage();
  const erros = []; page.on('pageerror', (e) => erros.push(e.message));
  await page.setContent('<input id="campo"><dialog id="dlg">x</dialog>');
  await page.evaluate(() => {
    window.__ouvintes = []; window.__status = null;
    const canal = { on(_t, f, cb) { window.__ouvintes.push({ f, cb }); return canal; }, subscribe(cb) { window.__status = cb; setTimeout(() => cb('SUBSCRIBED'), 0); return canal; } };
    window.supabaseClient = { channel: () => canal, removeChannel() {} };
    window.__aviso = (tabela) => window.__ouvintes.filter((o) => o.f.table === tabela && o.f.event === 'UPDATE').forEach((o) => o.cb({}));
  });
  await page.addScriptTag({ path: path.join(__dirname, '..', 'js', 'core', 'aoVivo.js') });
  await page.evaluate(() => { window.__recargas = []; window.EasyLocAoVivo.vigiar({ nome: 't', empresa: 'E', tabelas: ['a', 'b'], espera: 200, aoMudar: (m) => window.__recargas.push([...m].sort().join(',')) }); });
  await page.waitForTimeout(100);
  const recargas = () => page.evaluate(() => window.__recargas);
  const conf = (c, m) => { if (!c) throw new Error(m); console.log('ok', m); };
  conf((await page.evaluate(() => window.__ouvintes.length)) === 6, 'assina insert, update e delete das 2 tabelas');
  conf((await page.evaluate(() => window.__ouvintes.find((o) => o.f.event === 'UPDATE').f.filter)) === 'empresa_id=eq.E', 'filtra pela empresa');
  await page.waitForTimeout(1500); conf((await recargas()).length === 0, 'sem mudança, nada recarrega (nenhum intervalo)');
  await page.evaluate(() => { window.__aviso('a'); window.__aviso('a'); window.__aviso('b'); });
  await page.waitForTimeout(500); conf(JSON.stringify(await recargas()) === '["a,b"]', 'três avisos seguidos viram uma recarga só');
  await page.click('#campo'); await page.keyboard.type('abc');
  await page.evaluate(() => window.__aviso('a')); await page.waitForTimeout(800);
  conf((await recargas()).length === 1, 'não recarrega enquanto a pessoa digita');
  await page.evaluate(() => document.getElementById('campo').blur()); await page.waitForTimeout(800);
  conf((await recargas()).length === 2, 'recarrega assim que ela sai do campo');
  await page.evaluate(() => document.getElementById('dlg').showModal());
  await page.evaluate(() => window.__aviso('b')); await page.waitForTimeout(800);
  conf((await recargas()).length === 2, 'não recarrega com janela aberta');
  await page.evaluate(() => document.getElementById('dlg').close()); await page.waitForTimeout(800);
  conf((await recargas()).length === 3, 'recarrega quando a janela fecha');
  await page.evaluate(() => { window.__status('CHANNEL_ERROR'); window.__status('SUBSCRIBED'); }); await page.waitForTimeout(500);
  conf((await recargas()).slice(-1)[0] === '*', 'conexão caiu e voltou: confere uma vez');
  conf(!erros.length, 'sem erros: ' + erros.join('; '));
  await browser.close(); console.log('OK');
})().catch((e) => { console.error('FALHOU', e.message); process.exit(1); });
