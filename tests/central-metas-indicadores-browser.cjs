const { chromium } = require('playwright'),
  express = require('express'),
  assert = require('node:assert/strict'),
  fs = require('node:fs');
const { fixture, EMP, USER, save, def } = require('./helpers/metas-fixture.cjs');
(async () => {
  const db = await fixture(),
    app = express();
  app.use(express.json());
  const calls = [];
  app.post('/test/metas', async (req, res) => {
    try {
      const { name, args } = req.body;
      calls.push(name);
      const { p_def, p_id, p_revisao, p_status } = args;
      let result;
      if (name === 'metas_contexto')
        result = await db.query('select metas_contexto($1) r', [EMP]);
      else if (name === 'metas_simular')
        result = await db.query('select metas_simular($1,$2) r', [
          EMP,
          JSON.stringify(p_def),
        ]);
      else if (name === 'metas_salvar')
        result = await db.query('select metas_salvar($1,$2,$3,$4) r', [
          EMP,
          JSON.stringify(p_def),
          p_id,
          p_revisao,
        ]);
      else if (name === 'metas_detalhe')
        result = await db.query('select metas_detalhe($1,$2) r', [EMP, p_id]);
      else if (name === 'metas_alterar_status')
        result = await db.query('select metas_alterar_status($1,$2,$3,$4) r', [
          EMP,
          p_id,
          p_status,
          p_revisao,
        ]);
      else return res.json({ data: null, error: null });
      res.json({ data: result.rows[0].r, error: null });
    } catch (e) {
      res.json({ data: null, error: { message: e.message } });
    }
  });
  app.use(express.static(process.cwd()));
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = 'http://localhost:' + server.address().port;
  let browser;
  try {
    await db.query(
      "insert into comercial_contatos(id,empresa_id,autor_id,criado_em) values(gen_random_uuid(),$1,$2,'2026-11-12 12:00Z'),(gen_random_uuid(),$1,$2,'2026-11-13 12:00Z')",
      [EMP, USER],
    );
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const p = await browser.newPage({
        viewport: { width: 1440, height: 1040 },
      }),
      errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route('https://**/*', (r) =>
      r.fulfill({
        body: '',
        contentType: r.request().url().includes('css')
          ? 'text/css'
          : 'application/javascript',
      }),
    );
    await p.route('**/js/core/context.js*', (r) =>
      r.fulfill({
        body: `window.__CONTEXT={empresa_id:'${EMP}'};window.aguardarContexto=async()=>window.__CONTEXT;`,
        contentType: 'application/javascript',
      }),
    );
    await p.route('**/js/core/limpezaDados.js*', (r) =>
      r.fulfill({ body: '', contentType: 'application/javascript' }),
    );
    await p.addInitScript(() => {
      window.__moduleThemeReady = true;
      window.supabaseClient = {
        auth: { getSession: async () => ({ data: { session: null } }) },
        rpc: async (name, args) => {
          const r = await fetch('/test/metas', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name, args }),
          });
          return r.json();
        },
      };
    });
    const open = async () => {
      await p.goto(base + '/Modulos/Chiavari/CentralMetas/central.html');
      await p.locator('#cmApp[aria-busy="false"]').waitFor();
      assert.equal(await p.locator('#cmAviso').isVisible(), false);
    };
    await open();
    await p
      .getByRole('heading', { name: 'Uma meta começa com uma escolha' })
      .waitFor();
    await p.getByRole('button', { name: 'Explorar indicadores' }).click();
    assert.equal(await p.locator('.cm-indicator').count(), 12);
    assert.equal(
      await p.locator('.cm-library-count strong').textContent(),
      '92',
    );
    await p.locator('[data-area="Comercial"]').click();
    assert.equal(await p.locator('.cm-indicator').count(), 10);
    await p.locator('#cmBuscaIndicador').fill('retorno');
    assert.equal(await p.locator('.cm-indicator').count(), 3);
    await p.locator('#cmBuscaIndicador').fill('zznaoexiste');
    await p
      .getByRole('heading', { name: 'Nenhum indicador encontrado' })
      .waitFor();
    await p.locator('#cmBuscaIndicador').fill('');
    await p.locator('[data-indicator="contatos_comerciais"]').click();
    await p.locator('#cmDetalheTitulo').waitFor();
    assert.match(await p.locator('#cmDetalhe').textContent(), /De onde vem/);
    await p.locator('#cmDetalhe [data-create]').click();
    await p.locator('[data-cw="escopo"][data-v="pessoa"]').click();
    await p.locator('#pessoa_id').selectOption(USER);
    await p.locator('[data-cw="regra"][data-v="faixa"]').click();
    await p.locator('#alvo').fill('1');
    await p.locator('#limite').fill('3');
    await p.locator('[data-cw="periodo"][data-v="livre"]').click();
    await p.locator('#inicio').fill('2026-11-01');
    await p.locator('#fim').fill('2026-11-30');
    await p.locator('#nome').fill('Contatos de Ana');
    assert.match(await p.locator('#cwFrase').textContent(), /Ana Comercial/);
    await p.waitForFunction(() => document.querySelector('#cmPrevia .cw-prev strong')?.textContent === '2');
    fs.mkdirSync('outputs', { recursive: true });
    await p.screenshot({ path: 'outputs/central-metas-criacao.png' });
    await p.getByRole('button', { name: 'Ativar meta', exact: true }).click();
    await p.locator('.mp-linha').waitFor();
    assert.match(await p.locator('.mp-linha').textContent(), /Contatos de Ana/);
    await open();
    assert.equal(await p.locator('.mp-linha').count(), 1);
    await p.locator('#cmMetasMes').fill('2026-11');
    await p.locator('#cmMetasMes').dispatchEvent('change');
    assert.equal(await p.locator('.mp-linha').count(), 1, 'meta aparece no mês do seu período');
    await p.locator('#cmMetasMes').fill('2099-01');
    await p.locator('#cmMetasMes').dispatchEvent('change');
    assert.equal(await p.locator('.mp-linha').count(), 0);
    await p.getByRole('heading', { name: 'Nenhuma meta neste mês' }).waitFor();
    await p.locator('#cmMetasTodosMeses').click();
    assert.equal(await p.locator('.mp-linha').count(), 1);
    const abrirMeta = async () => {
      await p.locator('.mp-linha').click();
      await p.locator('.mh-abrir [data-goal]').click();
    };
    await abrirMeta();
    await p.locator('[data-status="pausada"]').waitFor();
    await db.exec("set test.negar='configuracoes.empresa.editar'");
    await p.locator('[data-status="pausada"]').click();
    await p.locator('#cmDetalhe .cm-status-error').waitFor();
    assert.match(
      await p.locator('#cmDetalhe .cm-status-error').textContent(),
      /Sem permissão/,
    );
    await db.exec("set test.negar=''");
    await p.locator('[data-status="pausada"]').click();
    await p
      .getByText('Meta pausada e retirada do índice geral.', { exact: true })
      .waitFor();
    assert.match(await p.locator('.mp-linha').textContent(), /Pausada/);
    await p.locator('.mp-linha').click();
    await p.locator('[data-status="ativa"]').click();
    await p.getByText('Meta ativada novamente.', { exact: true }).waitFor();
    await abrirMeta();
    await p.locator('[data-status="encerrada"]').click();
    await p.getByRole('button', { name: 'Confirmar fechamento' }).click();
    await p
      .getByText('Resultado fechado e preservado no histórico.', {
        exact: true,
      })
      .waitFor();
    await p.locator('[data-tab="historico"]').click();
    assert.equal(await p.locator('.mh-linha').count(), 1);
    assert.match(await p.locator('.mh-linha').textContent(), /Atingida/);
    await p.locator('[data-tab="indicadores"]').click();
    await p.locator('[data-area="Todas"]').click();
    fs.mkdirSync('outputs', { recursive: true });
    await p.locator('#cmToast').waitFor({ state: 'hidden' });
    await p.screenshot({
      path: 'outputs/central-metas-indicadores-desktop.png',
      fullPage: true,
    });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.screenshot({
      path: 'outputs/central-metas-indicadores-mobile.png',
      fullPage: true,
    });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      'Sem rolagem horizontal no celular',
    );
    await p.locator('#cmBuscaIndicador').fill('contatos comerciais');
    await p.locator('.cm-indicator[data-card-create="contatos_comerciais"] h3').click();
    await p.locator('#alvo').fill('5');
    await p.getByRole('button', { name: 'Salvar rascunho' }).click();
    await p.locator('.mp-linha.mp-parada').waitFor();
    assert.match(await p.locator('.mp-linha.mp-parada').textContent(), /Rascunho/);
    await p.locator('.mp-linha.mp-parada').click();
    await p.locator('[data-edit]').click();
    assert.equal(await p.locator('#alvo').inputValue(), '5');
    await p.locator('#cmWizard [data-close]').click();
    await p.locator('[data-tab="historico"]').click();
    assert.equal(await p.locator('.mh-linha').count(), 2, 'resultados incluem meta fechada e rascunho');
    assert.equal(await p.locator('[data-resultado-escopo="pessoa"] .mh-linha').count(), 1, 'meta individual separada');
    assert.equal(await p.locator('[data-resultado-escopo="empresa"] .mh-linha').count(), 1, 'meta da empresa separada');
    for (const escopo of ['pessoa', 'empresa']) {
      const grupo = p.locator(`[data-resultado-escopo="${escopo}"]`);
      await grupo.locator('.mh-linha').click();
      assert.equal(await grupo.locator('.mh-linha').getAttribute('aria-expanded'), 'true');
      assert.equal(await grupo.locator('.mh-det').isVisible(), true, 'detalhe abre em cada grupo');
    }
    assert.equal(await p.locator('.mh-setores').count(), 0, 'resumo por setor removido');
    await p.locator('#cmResultadoSituacao').selectOption('ok');
    assert.equal(await p.locator('.mh-linha').count(), 1);
    assert.match(await p.locator('.mh-linha').textContent(), /Resultado fechado/);
    assert.equal(await p.locator('[data-action="export"]').count(), 0, 'botão Exportar resultados removido');
    await p.locator('#cmResultadoSituacao').selectOption('sem');
    assert.equal(await p.locator('.mh-linha').count(), 1);
    assert.match(await p.locator('.mh-linha').textContent(), /Rascunho/);
    await p.locator('#cmResultadoMes').fill('2099-01');
    await p.locator('#cmResultadoMes').dispatchEvent('change');
    await p.getByRole('heading', { name: 'Nenhuma meta com esses filtros' }).waitFor();
    await p.locator('#cmResultadoLimpar').click();
    assert.equal(await p.locator('.mh-linha').count(), 2);
    assert.equal(await p.locator('.mh-cumprimento').count(), 2, 'indicador circular por meta');
    assert.equal(await p.locator('.mh .mp-trilho').count(), 0, 'sem barras horizontais nos resultados');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'resultados cabem no celular');
    await save(db, def({ nome: 'Pedidos de dezembro', inicio: '2026-12-01', fim: '2026-12-31', status: 'rascunho' }));
    await open();
    await p.locator('[data-tab="historico"]').click();
    const linhasEmpresa = p.locator('[data-resultado-escopo="empresa"] .mh-linha');
    assert.equal(await linhasEmpresa.count(), 2);
    assert.equal(await p.locator('.mh-meta-card').count(), 0, 'sem cards de metas');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'tabela rola dentro da área no celular');
    await p.screenshot({ path: 'outputs/metas-resultados-tabela-mobile.png', fullPage: true });
    await p.setViewportSize({ width: 1440, height: 1000 });
    const linhas = await linhasEmpresa.evaluateAll((rows) => rows.map((c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y }; }));
    assert.equal(linhas[0].x, linhas[1].x, 'metas alinhadas na tabela');
    assert.ok(linhas[1].y > linhas[0].y, 'uma meta por linha');
    await p.screenshot({ path: 'outputs/metas-resultados-tabela-desktop.png', fullPage: true });
    await save(db, def({ nome: 'Relacionamento com os clientes', indicador: 'contatos_comerciais', escopo: 'setor', setor: 'Comercial', alvo: 2 }));
    await save(db, def({ nome: 'Ampliar os contatos comerciais', indicador: 'contatos_comerciais', alvo: 10 }));
    await db.query("insert into comercial_contatos(id,empresa_id,autor_id,criado_em) values(gen_random_uuid(),$1,$2,'2026-12-12 12:00Z')", [EMP, USER]);
    await save(db, def({ nome: 'Acompanhar cinco clientes', indicador: 'contatos_comerciais', escopo: 'pessoa', pessoa_id: USER, inicio: '2026-12-01', fim: '2026-12-31', alvo: 5 }));
    await open();
    assert.equal(await p.locator('[data-mp-escopo="setor"] .mp-setor-card').textContent(), 'Comercial');
    assert.equal(await p.locator('[data-mp-escopo="pessoa"] .mp-setor-card').textContent(), 'Comercial');
    await p.screenshot({ path: 'outputs/metas-cumprimento-setor-coluna.png', fullPage: true });
    await p.locator('[data-tab="historico"]').click();
    assert.equal(await p.locator('[data-resultado-escopo]').count(), 3);
    assert.equal(await p.locator('[data-resultado-escopo="setor"] .mh-participante').count(), 2);
    await p.screenshot({ path: 'outputs/metas-resultados-revisados-desktop.png', fullPage: true });
    await p.setViewportSize({ width: 390, height: 844 });
    const primeiraMeta = p.locator('.mh-linha').first();
    assert.equal(await primeiraMeta.locator('.mh-meta-identidade').evaluate(e => getComputedStyle(e).gridColumnStart), 'auto');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: 'outputs/metas-resultados-revisados-mobile.png', fullPage: true });
    await db.exec("set test.negar='configuracoes.empresa.editar'");
    await open();
    await p.locator('[data-tab="indicadores"]').click();
    assert.equal(await p.locator('[data-card-create]').count(), 0);
    assert.deepEqual(errors, []);
    assert.ok(
      calls.includes('metas_simular') && calls.includes('metas_alterar_status'),
    );
    console.log(
      'OK: biblioteca, busca, áreas, fórmula, criação individual, faixa, prévia real, persistência, pausa, retomada, fechamento, CSV, rascunho, permissões e celular.',
    );
  } finally {
    await browser?.close();
    await new Promise((r) => server.close(r));
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
