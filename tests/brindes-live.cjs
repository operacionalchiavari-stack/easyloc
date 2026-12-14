// Teste opt-in (RUN_BRINDES_LIVE=1): módulo Brindes de fim de ano numa campanha só do teste (ano 2099, apagada no fim),
// usuário admin temporário (apagado no fim). Abre as 6 abas, o link público e o app de entregas; desfaz o que gravar.
require('dotenv').config({ quiet: true });
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const FOTOS = process.env.FOTOS || path.join(root, 'outputs', 'brindes');
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/json' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', tipos[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); });
(async () => {
  if (process.env.RUN_BRINDES_LIVE !== '1') throw new Error('Defina RUN_BRINDES_LIVE=1');
  fs.mkdirSync(FOTOS, { recursive: true });
  const url = process.env.SUPABASE_URL;
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const sufixo = crypto.randomUUID().slice(0, 8), senha = `Test-${crypto.randomUUID()}!`;
  let usuario, browser, criadas = [], respostas = [], kitTeste = null;
  const empresa = ok(await admin.rpc('gs_empresa_dona'));
  // Campanha só do teste (ano 2099), nunca a de verdade: apagada no fim (cascade).
  await admin.from('brindes_campanhas').delete().eq('empresa_id', empresa).eq('ano', 2099);
  const c26 = ok(await admin.from('brindes_campanhas').insert({ empresa_id: empresa, ano: 2099, nome: 'TESTE brindes 2099', fonte: 'planilha', faturamento_arquivo: 'teste.xlsx' }).select().single());
  const linha = (cli, liq, tot) => ({ empresa_id: empresa, campanha_id: c26.id, cliente: cli, data_evento: '2099-05-10', valor_locacao: liq, valor_liquido: liq, valor_total: tot, quitado: tot });
  ok(await admin.from('brindes_faturamento').insert([linha('Kelly Khawam', 500000, 600000), linha('Kelly Khawan', 110000, 170000), linha('Lis Baetas', 577690.6, 743339.61), linha('Fabi Gabrich', 250000, 300000), linha('Fabiane Gabrich', 124303.11, 155496.11), linha('Dan Sendas', 265625.53, 384875.02)]));
  await new Promise((r) => srv.listen(5631, r));
  try {
    const u = ok(await admin.auth.admin.createUser({ email: `teste-brindes-${sufixo}@example.invalid`, password: senha, email_confirm: true })).user; usuario = u.id;
    ok(await admin.from('usuarios').insert({ id: u.id, empresa_id: empresa, nome: 'Teste Brindes' }));
    ok(await admin.from('usuarios_empresas').insert({ user_id: u.id, empresa_id: empresa, role: 'admin' }));
    const cli = createClient(url, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const sessao = ok(await cli.auth.signInWithPassword({ email: u.email, password: senha })).session;
    // 2FA: marca a sessão como verificada se a empresa exige
    try { await admin.from('seguranca_2fa_sessoes').insert({ user_id: u.id, session_id: JSON.parse(Buffer.from(sessao.access_token.split('.')[1], 'base64url')).session_id, expira_em: new Date(Date.now() + 864e5).toISOString() }); } catch (_) {}

    browser = await chromium.launch({ channel: 'msedge' });
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 940 } });
    await ctx.addInitScript(([s, emp]) => { localStorage.setItem('easyloc-auth', JSON.stringify(s)); sessionStorage.setItem('empresa_id', emp); sessionStorage.setItem('login_ok', '1'); }, [sessao, empresa]);
    const page = await ctx.newPage();
    const erros = []; page.on('pageerror', (e) => erros.push(e.message));
    await page.goto('http://localhost:5631/Modulos/Comercial/Brindes/brindes.html?ano=2099', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-aba="kits"].active', { timeout: 30000 }); await page.waitForSelector('.bd-kits');
    assert.equal(await page.getAttribute('[data-aba="kits"]', 'aria-selected'), 'true', 'sem kit cadastrado, abre na aba Kits');
    await page.screenshot({ path: path.join(FOTOS, '0-kits-vazio.png') });
    await page.click('[data-aba="ranking"]');
    await page.waitForSelector('.bd-rank tbody tr', { timeout: 30000 });
    const rank = await page.evaluate(() => [...document.querySelectorAll('.bd-rank tbody tr')].slice(0, 3).map((tr) => tr.querySelector('.bd-nome b').textContent));
    assert.deepEqual(rank, ['Kelly Khawam', 'Lis Baetas', 'Fabiane Gabrich'], 'ordem pela locação, com Khawan/Khawam e Fabi/Fabiane juntados');
    await page.screenshot({ path: path.join(FOTOS, '1-ranking.png'), fullPage: false });
    console.log('ok 1 - ranking pela locação, nomes juntados', rank.join(', '));
    await page.click('tr[data-rank-linha]:nth-child(1) .bd-nome b');
    await page.waitForSelector('.bd-rank-det .bd-pedidos tbody tr');
    assert.equal(await page.locator('.bd-rank-det .bd-pedidos tbody tr').count(), 2, 'clicar no decorador mostra os 2 pedidos dele (Khawam + Khawan)');
    await page.screenshot({ path: path.join(FOTOS, '1a-ranking-pedidos.png') });
    await page.click('tr[data-rank-linha]:nth-child(1) .bd-nome b');
    assert.equal(await page.locator('.bd-rank-det').count(), 0, 'clicar de novo fecha');
    console.log('ok 1b - clicar na linha mostra os pedidos do decorador');

    // Incluir do ranking (desfeito no fim)
    await page.click('.bd-rank tbody tr:first-child [data-incluir-rank]');
    await page.waitForSelector('.bd-rank tbody tr:first-child.na-lista');
    const esperaStatus = async (st) => { for (let i = 0; i < 40; i++) { const { data } = await admin.from('brindes_pessoas').select('*').eq('campanha_id', c26.id).eq('nome', 'Kelly Khawam').maybeSingle(); if (data && data.status === st) return data; await page.waitForTimeout(250); } throw new Error('status ' + st + ' não gravou'); };
    let p1 = await esperaStatus('lista'); criadas.push(p1.id);
    // Desmarcar e aprovar de novo: rápido, sem janela, a tela muda na hora
    await page.click('.bd-rank tbody tr:first-child [data-desmarcar-rank]');
    await page.waitForSelector('.bd-rank tbody tr:first-child:not(.na-lista) .bd-retirado', { timeout: 1500 });
    assert.equal((await esperaStatus('fora')).fora_motivo, 'Desmarcado no ranking');
    await page.click('.bd-rank tbody tr:first-child [data-incluir-rank]');
    await page.waitForSelector('.bd-rank tbody tr:first-child.na-lista', { timeout: 1500 });
    p1 = await esperaStatus('lista');
    assert.equal(p1.endereco, null, 'endereço do ano passado não vem junto (só pelo Google)');
    // (sem campanha anterior com endereço, não há telefone para trazer)
    assert.ok(await page.locator('.bd-rank tbody tr.na-lista').count() === 1, 'linha de quem foi incluído fica verde');
    await page.screenshot({ path: path.join(FOTOS, '1b-ranking-incluido.png') });
    // Coluna "Outros": locais/apoios/cerimoniais/parceiros do ano anterior, com aprovar/desmarcar e "+ Incluir pessoa"
    assert.equal(await page.locator('#bdOutros [data-acao="incluir-outro"]').count(), 1, 'Outros tem + Incluir pessoa');
    const outro = page.locator('#bdOutros [data-aprovar-outro]:not([disabled])').first();
    if (await outro.count()) {
      const k = await outro.getAttribute('data-aprovar-outro');
      await outro.click();
      await page.waitForSelector('#bdOutros [data-desmarcar-outro="' + k + '"]:not([disabled])', { timeout: 1500 });
      await page.waitForTimeout(800);
      await page.click('#bdOutros [data-desmarcar-outro="' + k + '"]');
      await page.waitForSelector('#bdOutros [data-aprovar-outro="' + k + '"]:not([disabled])', { timeout: 1500 });
      await page.waitForTimeout(800);
    }
    // Quantidade de brindes na coluna Outros (− 1 +), para quem está na lista
    { const par = ok(await admin.from('brindes_pessoas').insert({ empresa_id: empresa, campanha_id: c26.id, nome: 'Parceiro Teste Qtd', categoria: 'parceiro', origem: 'manual', quantidade: 1 }).select().single());
      await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('#bdOutros');
      await page.click('#bdOutros [data-qtd-pessoa="' + par.id + '"][data-d="1"]');
      for (let i = 0; i < 20; i++) { const { data } = await admin.from('brindes_pessoas').select('quantidade').eq('id', par.id).single(); if (data.quantidade === 2) break; await page.waitForTimeout(200); }
      assert.equal(ok(await admin.from('brindes_pessoas').select('quantidade').eq('id', par.id).single()).quantidade, 2, '+ em Outros gravou 2 brindes');
      assert.equal((await page.locator('#bdOutros .bd-qtd-passo b').first().textContent()).trim(), '2');
      await page.screenshot({ path: path.join(FOTOS, '1d-candidatos.png') });
      await admin.from('brindes_eventos').delete().eq('pessoa_id', par.id); await admin.from('brindes_pessoas').delete().eq('id', par.id); }
    { const c26real = await page.locator('[data-campanha]').filter({ hasText: '2026' }).first(); if (await c26real.count()) { await c26real.click(); await page.waitForSelector('#bdOutros'); await page.waitForTimeout(600); await page.screenshot({ path: path.join(FOTOS, '1e-candidatos-2026.png') }); await page.locator('[data-campanha]').filter({ hasText: '2099' }).first().click(); await page.waitForSelector('#bdOutros'); } }
    console.log('ok 2 - incluir pelo ranking; linha fica verde');

    // Kit de teste
    const fotoKit = empresa + '/kits/teste-' + Date.now() + '.png';
    ok(await admin.storage.from('brindes').upload(fotoKit, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), { contentType: 'image/png' }));
    kitTeste = ok(await admin.from('brindes_kits').insert({ empresa_id: empresa, campanha_id: c26.id, nome: 'Kit teste guirlanda', descricao: 'Necessaire, vela e cartão', quantidade: 3, fotos: [{ path: fotoKit }] }).select().single());
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.bd-rank tr.bd-corte');
    const corte = await page.evaluate(() => { const linhas = [...document.querySelectorAll('.bd-rank tbody tr')]; const i = linhas.findIndex((tr) => tr.classList.contains('bd-corte')); return { antes: linhas.slice(0, i).length, texto: linhas[i].textContent }; });
    assert.equal(corte.antes, 3, 'com 3 kits e 1 na lista, cabem mais 2: a linha de corte vem depois do 3º');
    assert.match(corte.texto, /2 brindes que sobram/);
    await page.screenshot({ path: path.join(FOTOS, '1c-ranking-corte.png') });
    console.log('ok 2b - quantidade do kit: faixa de estoque e linha de corte no ranking');
    await page.click('[data-aba="lista"]'); await page.waitForSelector('.bd-lista');
    await page.waitForSelector('#bdFlutua .bd-fl-item');
    assert.match(await page.textContent('#bdFlutua'), /disponíve/, 'quadro flutuante com o saldo dos brindes');
    await page.click('#bdFlutua [data-ver-kit]'); await page.waitForSelector('#bdVisor:not([hidden])', { timeout: 5000 });
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    if (await page.locator('#bdVisor:not([hidden])').count()) await page.click('#bdVisor [data-visor-fechar], #bdVisor', { position: { x: 10, y: 10 } });
    await page.click('[data-kit-abrir="' + p1.id + '"]');
    await page.waitForSelector('.bd-kit-pop [data-kit-escolher]');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(FOTOS, '2a-lista-escolher-kit.png') });
    await page.click('.bd-kit-pop [data-kit-escolher="' + kitTeste.id + '"]');
    await page.waitForSelector('[data-kit-abrir="' + p1.id + '"].tem');
    await page.waitForTimeout(500);
    assert.equal(ok(await admin.from('brindes_pessoas').select('kit_id').eq('id', p1.id).single()).kit_id, kitTeste.id);
    assert.ok(await page.locator('.bd-lista .bd-end-input[placeholder*="Google"]').count() >= 1, 'quem não tem endereço tem o campo do Google na tabela');
    assert.equal(await page.locator('.bd-lista th', { hasText: 'Confirmação' }).count(), 0, 'sem a coluna Confirmação');
    { // endereço pelo Google direto na tabela (se o Google responder neste endereço)
      const inp = page.locator('.bd-lista .bd-end-input').first(); const pid = await inp.getAttribute('data-end-pessoa');
      await inp.click(); await inp.type('Rua Doutor Nelson de Sá Earp 235 Petrópolis', { delay: 20 });
      const sug = await page.waitForSelector('.bd-lista .bd-sug-lista li[data-i]', { timeout: 8000 }).catch(() => null);
      if (sug) {
        await sug.dispatchEvent('mousedown');
        let d = null; for (let i = 0; i < 30; i++) { d = ok(await admin.from('brindes_pessoas').select('endereco,lat,endereco_confirmado').eq('id', pid).single()); if (d.lat != null) break; await page.waitForTimeout(250); }
        assert.ok(d.lat != null && d.endereco, 'endereço do Google gravou com a localização'); assert.equal(d.endereco_confirmado, true);
        await page.waitForSelector('.bd-lista [data-end-alterar="' + pid + '"]', { timeout: 3000 });
        console.log('   (endereço do Google gravado na tabela: ' + d.endereco + ')');
      } else console.log('   (Google não respondeu neste endereço local; campo conferido sem escolher)');
    }
    { const ref = page.locator('.bd-lista .bd-ref-input').first(); const rid = await ref.getAttribute('data-ref-pessoa');
      await ref.fill('Portão verde ao lado da padaria'); await ref.blur();
      let r = null; for (let i = 0; i < 20; i++) { r = ok(await admin.from('brindes_pessoas').select('referencia').eq('id', rid).single()); if (r.referencia) break; await page.waitForTimeout(200); }
      assert.equal(r.referencia, 'Portão verde ao lado da padaria', 'ponto de referência grava na linha');
      const cab = (await page.locator('.bd-lista thead th').allTextContents()).map((t) => t.trim().toLowerCase()).filter(Boolean);
      assert.deepEqual(cab, ['categoria', 'qtd.', 'quem recebe', 'telefone', 'brinde', 'endereço de entrega', 'ponto de referência', 'na ausência, podemos entregar para', 'entrega']); }
    await page.screenshot({ path: path.join(FOTOS, '2-lista.png') });
    assert.equal(await page.locator('[data-acao="distribuir"]').count(), 1, 'Distribuir kits fica na Lista de brindes');
    { // sem a ficha: clicar na linha não abre nada; telefone se edita na linha
      await page.click('tr[data-pessoa="' + p1.id + '"] .bd-nome'); await page.waitForTimeout(300);
      assert.equal(await page.locator('.bd-gaveta.aberta').count(), 0, 'clicar na linha não abre a ficha');
      const tel = page.locator('.bd-tel-input[data-tel-pessoa="' + p1.id + '"]'); await tel.fill('24 98888-7777'); await tel.blur();
      let t = null; for (let i = 0; i < 20; i++) { t = ok(await admin.from('brindes_pessoas').select('telefone').eq('id', p1.id).single()); if (t.telefone === '24988887777') break; await page.waitForTimeout(200); }
      assert.equal(t.telefone, '24988887777', 'telefone grava na linha'); }
    console.log('ok 3 - lista com kit escolhido na linha; sem ficha, telefone editado na linha');

    // Retirar com motivo
    await page.hover('tr[data-pessoa="' + p1.id + '"]'); await page.click('[data-retirar-linha="' + p1.id + '"]'); await page.waitForSelector('#bdMotivo');
    await page.click('#bdDialogRodape .perigo'); assert.match(await page.textContent('#bdErro'), /motivo/i);
    await page.fill('#bdMotivo', 'Teste de retirada'); await page.click('#bdDialogRodape .perigo');
    await page.waitForSelector('.bd-retirados [data-devolver="' + p1.id + '"]', { state: 'attached' });
    assert.equal(ok(await admin.from('brindes_pessoas').select('status,fora_motivo').eq('id', p1.id).single()).status, 'fora');
    await page.waitForLoadState('networkidle'); await page.waitForTimeout(500);
    await page.click('.bd-retirados summary'); await page.waitForSelector('.bd-retirados[open]'); await page.click('[data-devolver="' + p1.id + '"]'); await page.waitForTimeout(800);
    console.log('ok 4 - retirar exige motivo; devolver volta para a lista');

    // Vários endereços (10/12/2026): 3 caixas = até 3 endereços; o 1º fica com pelo menos 1
    ok(await admin.from('brindes_kits').update({ quantidade: 100 }).eq('campanha_id', c26.id));
    ok(await admin.from('brindes_pessoas').update({ quantidade: 3 }).eq('id', p1.id));
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.click('[data-aba="lista"]');
    await page.waitForSelector('[data-end-novo="' + p1.id + '"]');
    await page.click('[data-end-novo="' + p1.id + '"]');
    await page.waitForSelector('tr.bd-sub-end .bd-end-input');
    const filho = ok(await admin.from('brindes_pessoas').select('*').eq('principal_id', p1.id).single());
    assert.equal(filho.quantidade, 1); assert.equal(filho.status, 'lista');
    await page.click('[data-qtd-end="' + filho.id + '"][data-d="1"]'); await page.waitForTimeout(900);
    assert.equal(ok(await admin.from('brindes_pessoas').select('quantidade').eq('id', filho.id).single()).quantidade, 2, 'caixas do 2º endereço');
    assert.ok(await page.locator('[data-qtd-end="' + filho.id + '"][data-d="1"]').isDisabled(), '1º endereço fica com pelo menos 1');
    assert.match(await page.textContent('tr[data-pessoa="' + p1.id + '"] .bd-end-n'), /1º endereço · 1 caixa/);
    assert.equal((await page.textContent('tr[data-pessoa="' + p1.id + '"] .bd-qtd')).trim(), '1', 'Qtd. da linha da pessoa = caixas do 1º endereço');
    { const e1 = await admin.from('brindes_pessoas').update({ quantidade: 2 }).eq('id', p1.id); assert.ok(e1.error && /divididas/.test(e1.error.message), 'não diminui abaixo do que está dividido'); }
    { const e2 = await admin.from('brindes_pessoas').insert({ empresa_id: empresa, campanha_id: c26.id, principal_id: p1.id, nome: 'x', quantidade: 1 }); assert.ok(e2.error && /pelo menos 1/.test(e2.error.message), 'não passa das caixas da pessoa'); }
    ok(await admin.from('brindes_pessoas').update({ endereco: 'Rua do Imperador', numero: '100', cidade: 'Petrópolis', lat: -22.51, lng: -43.18, endereco_confirmado: true }).eq('id', filho.id));
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.click('[data-aba="lista"]'); await page.waitForSelector('tr.bd-sub-end');
    await page.screenshot({ path: path.join(FOTOS, '4b-dois-enderecos.png') });
    console.log('ok 4b - outro endereço com as caixas escolhidas; travas de quantidade no banco');

    for (const aba of ['kits', 'link', 'entregas', 'historico']) {
      await page.click('[data-aba="' + aba + '"]'); await page.waitForTimeout(aba === 'entregas' ? 2500 : 700);
      await page.screenshot({ path: path.join(FOTOS, '4-' + aba + '.png') });
    }

    // Link público (celular)
    const tel = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const pub = await tel.newPage(); const errPub = []; pub.on('pageerror', (e) => errPub.push(e.message));
    await pub.goto('http://localhost:5631/Modulos/Comercial/Brindes/endereco.html?c=' + c26.link_slug, { waitUntil: 'domcontentloaded' });
    await pub.waitForSelector('#enForm:not([hidden])');
    await pub.screenshot({ path: path.join(FOTOS, '5-link-celular.png'), fullPage: true });
    // envio sem Google (endereço não escolhido) é recusado na tela
    await pub.fill('[name="nome"]', 'Kelly Khawam Teste');
    // CPF inválido bloqueia o envio (09/12/2026)
    await pub.fill('[name="cpf"]', '111.111.111-11'); await pub.click('#enEnviar');
    assert.match(await pub.textContent('#enErro'), /CPF inválido/i, 'CPF inválido é recusado na tela');
    assert.equal(await pub.inputValue('[name="cpf"]'), '111.111.111-11', 'CPF com máscara');
    await pub.fill('[name="cpf"]', '52998224725');
    assert.equal(await pub.inputValue('[name="cpf"]'), '529.982.247-25');
    await pub.fill('[name="email"]', 'kelly@'); await pub.click('#enEnviar');
    assert.match(await pub.textContent('#enErro'), /e-mail válido/i, 'e-mail obrigatório e válido na tela');
    await pub.fill('[name="email"]', 'kelly@exemplo.com');
    await pub.fill('[name="telefone"]', '24988326573'); await pub.fill('#enBusca', 'Rua Dr Nelson de Sá Earp 235');
    await pub.fill('[name="ausencia"]', 'Caseiro'); await pub.click('#enEnviar');
    assert.match(await pub.textContent('#enErro'), /escolha uma opção/i);
    // envio direto pela função pública
    const r = ok(await createClient(url, process.env.SUPABASE_ANON_KEY).rpc('brindes_link_enviar', { p_slug: c26.link_slug, p_dados: { nome: 'Kelly Khawam Teste', cpf: '52998224725', email: 'kelly@exemplo.com', telefone: '24988326573', endereco: 'Rua Dr. Nelson de Sá Earp', numero: '235', bairro: 'Centro', cidade: 'Petrópolis', uf: 'RJ', lat: -22.4, lng: -43.2, complemento: 'Apto 1002', referencia: 'Portão verde', ausencia: 'Caseiro' } }));
    assert.equal(r.ok, true);
    respostas = ok(await admin.from('brindes_respostas').select('id').eq('campanha_id', c26.id).eq('nome', 'Kelly Khawam Teste')).map((x) => x.id);
    const ruim = ok(await createClient(url, process.env.SUPABASE_ANON_KEY).rpc('brindes_link_enviar', { p_slug: c26.link_slug, p_dados: { nome: 'Lis', telefone: '1', endereco: 'x' } }));
    assert.ok(ruim.erro);
    const cpfRuim = ok(await createClient(url, process.env.SUPABASE_ANON_KEY).rpc('brindes_link_enviar', { p_slug: c26.link_slug, p_dados: { nome: 'Kelly Khawam Teste', cpf: '52998224724', email: 'kelly@exemplo.com', telefone: '24988326573', endereco: 'Rua Dr. Nelson de Sá Earp', numero: '235', complemento: 'Apto 1', referencia: 'Portão verde', ausencia: 'Caseiro' } }));
    assert.match(cpfRuim.erro || '', /CPF inválido/i, 'banco recusa CPF inválido');
    const semEmail = ok(await createClient(url, process.env.SUPABASE_ANON_KEY).rpc('brindes_link_enviar', { p_slug: c26.link_slug, p_dados: { nome: 'Kelly Khawam Teste', cpf: '52998224725', telefone: '24988326573', endereco: 'Rua Dr. Nelson de Sá Earp', numero: '235', complemento: 'Apto 1', referencia: 'Portão verde', ausencia: 'Caseiro' } }));
    assert.match(semEmail.erro || '', /e-mail/i, 'banco recusa sem e-mail');
    const curto = ok(await admin.from('brindes_campanhas').select('link_curto').eq('id', c26.id).single()).link_curto;
    const viaCurto = ok(await createClient(url, process.env.SUPABASE_ANON_KEY).rpc('brindes_link_abrir', { p_slug: curto }));
    assert.ok(!viaCurto.erro, 'link curto abre a campanha');
    const semRef = ok(await createClient(url, process.env.SUPABASE_ANON_KEY).rpc('brindes_link_enviar', { p_slug: c26.link_slug, p_dados: { nome: 'Kelly Khawam Teste', cpf: '52998224725', email: 'kelly@exemplo.com', telefone: '24988326573', endereco: 'Rua Dr. Nelson de Sá Earp', numero: '235', complemento: 'Apto 1002', lat: -22.4, lng: -43.2, ausencia: 'Caseiro' } }));
    assert.match(semRef.erro || '', /refer/i, 'ponto de referência obrigatório no link');
    assert.equal(await pub.locator('[name="numero"],[name="empresa_nome"],[name="observacoes"]').count(), 0, 'link só com as perguntas da tabela');
    // 2º endereço volta a 1 caixa: sobram 2 no 1º, então a resposta pode virar outro endereço
    ok(await admin.from('brindes_pessoas').update({ quantidade: 1 }).eq('principal_id', p1.id));
    await page.click('[data-aba="link"]'); await page.reload({ waitUntil: 'domcontentloaded' }); await page.click('[data-aba="link"]');
    await page.waitForSelector('.bd-respostas-tabela .bd-sug-item');
    const sug = await page.textContent('.bd-respostas-tabela .bd-sug-item b'); assert.equal(sug, 'Kelly Khawam', 'sugere a pessoa certa');
    await page.screenshot({ path: path.join(FOTOS, '6-respostas.png') });
    await page.click('.bd-respostas-tabela .bd-sug-item');
    await page.waitForSelector('#bdDialogRodape button:has-text("Usar como outro endereço")');
    assert.equal(await page.locator('#bdDialogRodape button:has-text("Trocar o endereço")').count(), 1, 'quem já tem endereço: pergunta trocar ou outro');
    await page.screenshot({ path: path.join(FOTOS, '6b-como-usar.png') });
    await page.click('#bdDialogRodape button:has-text("Usar como outro endereço")'); await page.waitForTimeout(1500);
    const ends = ok(await admin.from('brindes_pessoas').select('*').eq('principal_id', p1.id).order('created_at'));
    assert.equal(ends.length, 2, 'resposta virou o 3º endereço');
    const n3 = ends[1]; assert.equal(n3.endereco_origem, 'link'); assert.equal(n3.endereco_confirmado, true); assert.equal(n3.ausencia, 'Caseiro'); assert.equal(n3.quantidade, 1);
    assert.equal(ok(await admin.from('brindes_respostas').select('pessoa_id').eq('campanha_id', c26.id).eq('status', 'vinculada').single()).pessoa_id, n3.id);
    assert.equal(ok(await admin.from('brindes_pessoas').select('endereco_origem').eq('id', p1.id).single()).endereco_origem !== 'link', true, '1º endereço não foi trocado');
    console.log('ok 5 - link público valida; resposta sugere a pessoa e vira outro endereço dela');

    // Rota + app
    const rota = ok(await admin.from('brindes_rotas').insert({ empresa_id: empresa, campanha_id: c26.id, nome: 'Rota teste Petrópolis' }).select().single());
    ok(await admin.from('brindes_pessoas').update({ rota_id: rota.id, rota_ordem: 1 }).eq('id', p1.id));
    ok(await admin.from('brindes_pessoas').update({ rota_id: rota.id, rota_ordem: 2 }).eq('principal_id', p1.id));
    await page.click('[data-aba="entregas"]'); await page.reload({ waitUntil: 'domcontentloaded' }); await page.click('[data-aba="entregas"]');
    await page.click('[data-aba-ent-btn="rotas"]'); await page.click('[data-abrir-rota="' + rota.id + '"]'); await page.waitForTimeout(3500);
    assert.equal(await page.locator('.bd-ent-fila [data-abrir-rota="' + rota.id + '"]').count(), 1, 'rota na coluna da esquerda, aba Rotas');
    await page.screenshot({ path: path.join(FOTOS, '7-rota.png') });
    await page.click('[data-qr-rota="' + rota.id + '"]'); await page.waitForSelector('#bdQrRota canvas', { state: 'attached', timeout: 15000 });
    await page.screenshot({ path: path.join(FOTOS, '7b-rota-qr.png') }); await page.keyboard.press('Escape'); await page.click('#bdDialogRodape button').catch(() => {});
    { const [pop] = await Promise.all([page.waitForEvent('popup'), page.click('[data-imprimir-rota="' + rota.id + '"]')]);
      await pop.waitForSelector('.lista tbody tr', { timeout: 10000 });
      assert.ok(await pop.locator('.cab .qr img').count() === 1, 'roteiro começa com o QR da rota');
      assert.match(await pop.textContent('.lista tbody tr'), /Kelly Khawam/); assert.match(await pop.textContent('.lista tbody tr .br'), /Kit teste/);
      await pop.screenshot({ path: path.join(FOTOS, '7c-roteiro.png'), fullPage: true }); await pop.close(); }
    assert.equal(await page.locator('.bd-rota-acoes a', { hasText: 'Google Maps' }).count(), 0, 'sem Abrir no Google Maps na tela');
    await tel.addInitScript(([s, emp]) => { localStorage.setItem('easyloc-auth', JSON.stringify(s)); sessionStorage.setItem('empresa_id', emp); }, [sessao, empresa]);
    const app = await tel.newPage(); const errApp = []; app.on('pageerror', (e) => errApp.push(e.message));
    await app.goto('http://localhost:5631/Modulos/Comercial/Brindes/entregas.html?app=1', { waitUntil: 'domcontentloaded' });
    await app.waitForSelector('[data-ler-qr]');
    await app.click('[data-ler-qr]'); await app.waitForSelector('#etQrTexto');
    await app.fill('#etQrTexto', 'ACERVO:ROTA:' + rota.id); await app.press('#etQrTexto', 'Enter');
    await app.waitForSelector('.et-parada', { timeout: 8000 });
    assert.equal(ok(await admin.from('brindes_rotas').select('entregador_id').eq('id', rota.id).single()).entregador_id, u.id, 'ler o QR deixa a rota com quem leu');
    assert.ok(await app.locator('.et-levar li').count() >= 1, 'a rota mostra o que levar');
    { const rr = ok(await cli.rpc('brindes_app_rotas', { p_empresa: empresa })).rotas.find((x) => x.id === rota.id);
      assert.deepEqual(rr.paradas.map((x) => [x.quantidade, x.outro_endereco]), [[1, false], [1, true], [1, true]], 'cada endereço leva só as caixas dele');
      assert.equal(await app.locator('.et-parada').count(), 3, 'uma parada por endereço'); }
    await app.goBack(); await app.waitForSelector('.et-rota'); await app.screenshot({ path: path.join(FOTOS, '8-app-rotas.png') });
    await app.click('.et-rota'); await app.waitForSelector('.et-parada'); await app.screenshot({ path: path.join(FOTOS, '9-app-rota.png') });
    await app.click('.et-parada'); await app.waitForSelector('[data-entregar]'); await app.screenshot({ path: path.join(FOTOS, '10-app-parada.png'), fullPage: true });
    await app.click('[data-entregar]'); await app.waitForSelector('#etFoto', { state: 'attached' });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await app.click('#etConfirmar'); assert.match(await app.textContent('#etErro'), /foto/i);
    await app.setInputFiles('#etFoto', { name: 'f.png', mimeType: 'image/png', buffer: png });
    await app.fill('#etRecebido', 'Caseiro João'); await app.screenshot({ path: path.join(FOTOS, '11-app-entregar.png') });
    await app.click('#etConfirmar'); await app.waitForSelector('.et-parada.entregue', { timeout: 15000 });
    const ent = ok(await admin.from('brindes_pessoas').select('*').eq('id', p1.id).single());
    assert.equal(ent.entrega_status, 'entregue'); assert.equal(ent.recebido_por, 'Caseiro João'); assert.ok(ent.foto_path);
    console.log('ok 6 - app: rota, parada, foto obrigatória, entrega confirmada');

    // Rota pública (entregador terceirizado, sem login): QR = rota.html?t=<token>
    const fotosPub = [];
    { const rr = ok(await admin.from('brindes_rotas').select('link_token').eq('id', rota.id).single());
      assert.ok(rr.link_token && rr.link_token.length >= 32, 'rota nasce com o link secreto');
      const anon = createClient(url, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
      assert.ok((await anon.rpc('brindes_rota_pub', { p_token: 'x'.repeat(40) })).error, 'token errado não abre a rota');
      const terc = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ['geolocation'], geolocation: { latitude: -22.45, longitude: -43.18 } });
      const rp = await terc.newPage(); const errRota = []; rp.on('pageerror', (e) => errRota.push(e.message));
      await rp.goto('http://localhost:5631/Modulos/Comercial/Brindes/rota.html?t=' + rr.link_token, { waitUntil: 'domcontentloaded' });
      await rp.waitForSelector('#etQuemNome');
      await rp.click('#etComecar'); await rp.waitForFunction(() => document.querySelector('#etErro')?.textContent.length > 0); assert.match(await rp.textContent('#etErro'), /nome/i, 'sem nome não começa');
      await rp.fill('#etQuemNome', 'Marcos Freteiro Teste'); await rp.fill('#etQuemTel', '24 99999-1234'); await rp.click('#etComecar');
      await rp.waitForSelector('.et-parada'); await rp.waitForSelector('#etMapa', { state: 'attached' });
      const r2 = ok(await admin.from('brindes_rotas').select('entregador_nome,entregador_telefone').eq('id', rota.id).single());
      assert.equal(r2.entregador_nome, 'Marcos Freteiro Teste'); assert.equal(r2.entregador_telefone, '24999991234');
      await rp.screenshot({ path: path.join(FOTOS, '12-rota-publica.png') });
      // Navegação própria: abre em tela cheia, segue o GPS e, ao chegar, oferece a entrega com foto
      { const alvo = ok(await admin.from('brindes_pessoas').select('lat,lng').eq('rota_id', rota.id).neq('entrega_status', 'entregue').not('lat', 'is', null).limit(1).single());
        await terc.setGeolocation({ latitude: alvo.lat + 0.004, longitude: alvo.lng });
        await rp.click('[data-navegar]'); await rp.waitForSelector('#rnTela:not([hidden])');
        await rp.waitForTimeout(6000); await rp.screenshot({ path: path.join(FOTOS, '13-navegacao.png') });
        const aviso = await rp.textContent('#rnAviso'); const texto = await rp.textContent('#rnTexto');
        console.log('   (navegação: "' + texto.trim() + '"' + (aviso ? ' · aviso: ' + aviso : '') + ')');
        await terc.setGeolocation({ latitude: alvo.lat, longitude: alvo.lng });
        try { await rp.waitForSelector('#rnChegada:not([hidden])', { timeout: 12000 }); await rp.screenshot({ path: path.join(FOTOS, '14-chegou.png') }); console.log('   (chegada mostrada)'); } catch (_) { console.log('   (chegada NÃO apareceu)'); }
        await rp.click('#rnSair').catch(() => {}); await rp.evaluate(() => window.RotaNav?.parar());
      }
      await rp.locator('.et-parada:not(.entregue)').first().click(); await rp.waitForSelector('[data-entregar]');
      await rp.click('[data-entregar]'); await rp.waitForSelector('#etFoto', { state: 'attached' });
      await rp.setInputFiles('#etFoto', { name: 'f.png', mimeType: 'image/png', buffer: png });
      await rp.fill('#etRecebido', 'Porteiro Zé'); await rp.click('#etConfirmar');
      await rp.waitForFunction(() => document.querySelectorAll('.et-parada.entregue').length >= 2, null, { timeout: 15000 });
      const p2 = ok(await admin.from('brindes_pessoas').select('*').eq('rota_id', rota.id).eq('recebido_por', 'Porteiro Zé').single());
      assert.equal(p2.entrega_status, 'entregue'); assert.equal(p2.recebido_por, 'Porteiro Zé'); assert.equal(p2.entregue_por_nome, 'Marcos Freteiro Teste');
      assert.ok(p2.foto_path.includes('/entregas-rota/'), 'foto na pasta da rota'); fotosPub.push(p2.foto_path);
      ok(await anon.rpc('brindes_rota_pub_posicao', { p_token: rr.link_token, p_lat: -22.46, p_lng: -43.17, p_precisao: 12 }));
      const r3 = ok(await admin.from('brindes_rotas').select('pos_lat,pos_em').eq('id', rota.id).single());
      assert.equal(r3.pos_lat, -22.46); assert.ok(r3.pos_em, 'posição gravada');
      assert.ok(ok(await admin.from('brindes_rota_trajeto').select('id').eq('rota_id', rota.id)).length >= 1, 'trajeto gravado');
      const up = await anon.storage.from('brindes').upload(empresa + '/entregas-rota/' + 'y'.repeat(64) + '/x.jpg', png, { contentType: 'image/jpeg' });
      assert.ok(up.error, 'sem token válido não envia foto');
      assert.deepEqual(errRota, []);
      await terc.close();
      console.log('ok 6b - rota pública sem login: identificação, entrega com foto, posição');
    }
    assert.deepEqual({ tela: erros, link: errPub, app: errApp }, { tela: [], link: [], app: [] });
    console.log('ok 7 - sem erros de JavaScript');
    if (ent.foto_path) await admin.storage.from('brindes').remove([ent.foto_path, ...fotosPub]);
    await admin.from('brindes_rotas').delete().eq('id', rota.id);
  } finally {
    if (browser) await browser.close();
    srv.close();
    if (respostas.length) await admin.from('brindes_respostas').delete().in('id', respostas);
    if (criadas.length) { await admin.from('brindes_eventos').delete().in('pessoa_id', criadas); await admin.from('brindes_pessoas').delete().in('id', criadas); }
    if (kitTeste) await admin.from('brindes_kits').delete().eq('id', kitTeste.id);
    if (kitTeste?.fotos?.length) await admin.storage.from('brindes').remove(kitTeste.fotos.map((f) => f.path));
    { const { data: resto } = await admin.from('brindes_pessoas').select('id').eq('campanha_id', c26.id); const ids = (resto || []).map((r) => r.id); if (ids.length) { await admin.from('brindes_eventos').delete().in('pessoa_id', ids); await admin.from('brindes_pessoas').delete().in('id', ids); } }
    await admin.from('brindes_campanhas').delete().eq('id', c26.id);
    if (usuario) { await admin.from('seguranca_2fa_sessoes').delete().eq('user_id', usuario); await admin.from('usuarios_empresas').delete().eq('user_id', usuario); await admin.from('usuarios').delete().eq('id', usuario); await admin.auth.admin.deleteUser(usuario); }
  }
})().catch((e) => { console.error(e); process.exit(1); });
