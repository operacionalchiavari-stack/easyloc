const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    for (const pode of [true, false]) {
      const p = await browser.newPage();
      await p.setContent('<div id="pr-painel-rh"><form></form></div>');
      await p.evaluate((pode) => {
        window.aguardarContexto = async () => ({ empresa_id: 'empresa-teste' });
        window.supabaseClient = { auth: { getSession: async () => ({ data: { session: { access_token: 'teste' } } }) } };
        window.EasyLocPermissions = { hasPermission: () => pode };
        window.chamadas = [];
        window.fetch = async (url, options) => {
          const payload = JSON.parse(options.body);
          window.chamadas.push(payload);
          return { json: async () => ({ resultado: payload.fn === 'centralConfigObter' ? {
            comissoes: { estofados: 1, pintura: 2, supervisao: 10, os: { Costura: 5 } }, setores: ['Costura'],
          } : { ok: true } }) };
        };
      }, pode);
      await p.addScriptTag({ path: 'Modulos/Configuracoes/Parametros/parametros-central-metas.js' });
      const card = p.locator('#prCardCentralMetas');
      await card.locator('[name="estofados"]').waitFor();
      assert.equal(await card.locator('h3').textContent(), 'Regras de bônus');
      assert.equal(await card.locator('[name="pintura"]').inputValue(), '2');
      assert.equal(await card.locator('button').isDisabled(), !pode);
      if (pode) {
        await card.locator('[name="estofados"]').fill('3.5');
        await card.locator('button').click();
        await p.getByText('Regras de bônus salvas.', { exact: true }).waitFor();
        const chamada = await p.evaluate(() => window.chamadas.find((c) => c.fn === 'centralConfigSalvar'));
        assert.equal(chamada.empresa_id, 'empresa-teste');
        assert.equal(Number(chamada.args[0].comissoes.estofados), 3.5);
        assert.equal(Number(chamada.args[0].comissoes.os.Costura), 5);
      } else {
        await card.locator('form').dispatchEvent('submit');
        assert.equal(await p.evaluate(() => window.chamadas.filter((c) => c.fn === 'centralConfigSalvar').length), 0);
      }
      await p.close();
    }
    console.log('OK: regras de bônus em Parâmetros, percentuais carregados, salvamento e acesso de leitura.');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
