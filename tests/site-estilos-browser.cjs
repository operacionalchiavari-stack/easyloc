const { chromium } = require('playwright');
const express = require('express');
const assert = require('node:assert/strict');

(async () => {
  const app = express(); app.use(express.static(process.cwd()));
  const server = app.listen(0); await new Promise(r => server.once('listening', r));
  const browser = await chromium.launch({ channel: 'msedge' });
  const url = `http://localhost:${server.address().port}/site/`;
  const image = url + 'fotos/portal-m.webp';
  const estilos = ['Clássico', 'Contemporâneo', 'Industrial'];
  const itens = Array.from({ length: 30 }, (_, n) => ({
    id: `item-${n}`, produto: `${estilos[Math.floor(n / 10)]} ${n}`,
    estilo: n === 1 ? ' classico ' : n === 2 ? 'Clássico; Clássico' : estilos[Math.floor(n / 10)],
    customizavel: n % 3 === 0,
    personalizable: n === 1,
    foto_url: url + 'fotos/' + ['portal-m.webp', 'home-nossa-essencia.webp', 'como-trabalhamos-fundo.webp'][Math.floor(n / 10)], categoria: n % 2 ? 'Cadeiras' : 'Mesas Auxiliares'
  }));
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 850 } });
      await page.addInitScript(() => {
        const animate = Element.prototype.animate;
        window.transicoesEstilos = [];
        Element.prototype.animate = function(frames, options) {
          const animation = animate.call(this, frames, options);
          if (this.classList.contains('estilo-foto-atual')) window.transicoesEstilos.push({ node: this, animation, anteriorPresente: Boolean(this.parentElement.querySelector('.estilo-foto-anterior')) });
          return animation;
        };
      });
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      let modo = 'normal';
      await page.route('https://**/*', r => r.fulfill({ json: [] }));
      await page.route('**/estudio.js*', r => r.fulfill({ body: '', contentType: 'application/javascript' }));
      await page.route('**/rest/v1/rpc/**', r => {
        const endpoint = r.request().url().split('/').pop();
        if (endpoint === 'catalogo_publico_carregar') {
          if (modo === 'erro') return r.fulfill({ status: 503, json: { message: 'Indisponível' } });
          return r.fulfill({ json: { itens: modo === 'vazio' ? [] : modo === 'sem-estilo' ? itens.map(i => ({ ...i, estilo: '', customizavel: false, personalizable: false })) : itens } });
        }
        if (endpoint === 'site_categorias') return r.fulfill({ json: [{ categoria: 'Cadeiras', foto: image }, { categoria: 'Mesas Auxiliares', foto: image }] });
        if (endpoint === 'site_itens') return r.fulfill({ json: [{ id: 'item-1', nome: 'Cadeira', foto: image }] });
        return r.fulfill({ json: [] });
      });
      const carregar = async () => {
        await page.goto(url + 'index.html');
        await page.waitForFunction(() => document.querySelector('#estilosVitrine').getAttribute('aria-busy') === 'false');
      };
      await carregar();
      assert.equal(await page.locator('.topo').count(), 1);
      assert.equal(await page.locator('#capas,#estiloNome,#estiloQuantidade,#estilosOutras').count(), 0);
      assert.equal(await page.locator('[data-estilo]').count(), 4);
      assert.equal(await page.locator('[data-estilo="3"]').textContent(), 'Personalizáveis');
      assert.equal(await page.locator('[data-estilo] [aria-hidden]').count(), 0, 'as opções não têm setinhas');
      for (const label of await page.locator('[data-estilo]>span').all()) assert.ok(await label.isVisible(), 'nomes dos estilos permanecem visíveis');
      assert.equal(await page.locator('.estilo-peca').count(), 10, 'exibe dez peças sem duplicar etiquetas');
      assert.equal(await page.locator('.estilo-peca a,a.estilo-peca').count(), 0, 'as fotos não navegam');
      assert.equal(await page.locator('.estilos-catalogo.bt').textContent(), 'Acessar catálogo');
      assert.equal(await page.locator('.estilos-catalogo').getAttribute('href'), 'catalogo.html');
      assert.equal(await page.locator('.estilos-escolha').evaluate(e => getComputedStyle(e).backgroundColor), 'rgba(0, 0, 0, 0)');
      assert.equal(await page.getByRole('progressbar', { name: 'Progresso pelos estilos' }).count(), 1);
      let tituloY;
      for (const i of [0, 1, 2, 3, 2, 1, 0]) {
        await page.evaluate(index => {
          const s = document.getElementById('estilos');
          const inicio = s.getBoundingClientRect().top + scrollY - document.querySelector('.topo').offsetHeight;
          const passo = Math.max(240, Math.round(innerHeight * .35));
          scrollTo({ top: inicio + passo * (index + .2), behavior: 'instant' });
        }, i);
        await page.waitForFunction(index => document.querySelector(`[data-estilo="${index}"]`).getAttribute('aria-pressed') === 'true', i);
        await page.waitForFunction(index => document.querySelector('#estilosVitrine').dataset.estiloVisivel === String(index), i);
        if (i === 1) {
          const resultado = await page.evaluate(() => {
            const t = window.transicoesEstilos.at(-1);
            if (!t) return null;
            t.animation.pause(); t.animation.currentTime = Number(t.animation.effect.getTiming().duration) / 2;
            const progress = t.animation.effect.getComputedTiming().progress;
            const alpha = Number(getComputedStyle(t.node).opacity);
            t.animation.finish();
            return { anteriorPresente: t.anteriorPresente, alpha, progress, connected: t.node.isConnected };
          });
          assert.ok(resultado?.anteriorPresente, 'a foto anterior permanece durante a entrada da próxima');
          assert.ok(resultado.alpha > 0 && resultado.alpha < 1, 'as fotos se misturam gradualmente: ' + JSON.stringify(resultado));
          await page.waitForFunction(() => !document.querySelector('.estilo-foto-anterior'));
        }
        const nomes = await page.locator('.estilo-peca h4').allTextContents();
        if (i === 3) {
          const permitidos = new Set(itens.filter(p => p.customizavel || p.personalizable).map(p => p.produto));
          assert.ok(nomes.every(n => permitidos.has(n)), 'etapa mostra apenas peças cadastradas como personalizáveis');
          assert.ok(nomes.includes(itens[1].produto), 'aceita também personalização vinculada ao item');
          assert.match(await page.locator('#tituloEstilos').textContent(), /Também personalizamos/);
          assert.equal(await page.locator('#estilosVitrine').getAttribute('aria-label'), 'Móveis personalizáveis');
        } else {
          assert.ok(nomes.every(n => n.startsWith(estilos[i])));
          assert.match(await page.locator('#tituloEstilos').textContent(), /Transite por vários estilos/);
        }
        const esperado = Math.min(100, (i + .2) / 3 * 100);
        await page.waitForFunction(valor => Math.abs(Number(document.querySelector('.estilos-progresso').getAttribute('aria-valuenow')) - valor) <= 1, esperado);
        const progresso = Number(await page.getByRole('progressbar').getAttribute('aria-valuenow'));
        assert.ok(Math.abs(progresso - esperado) <= 1, 'linha acompanha o avanço e o recuo do scroll');
        const ligacao = await page.evaluate(() => {
          const bar = document.querySelector('.estilos-progresso').getBoundingClientRect();
          const nodes = [...document.querySelectorAll('[data-estilo]')].map(b => {
            const r = b.getBoundingClientRect(), dot = getComputedStyle(b, '::before');
            return { x: r.left + parseFloat(dot.left) + 4, y: r.top + parseFloat(dot.top) + 4 };
          });
          return { bar: { x: bar.x, y: bar.y, right: bar.right, bottom: bar.bottom, width: bar.width, height: bar.height }, first: nodes[0], last: nodes.at(-1) };
        });
        assert.ok(Math.abs(ligacao.bar.x - ligacao.first.x) < 2);
        assert.ok(Math.abs(ligacao.bar.right - ligacao.last.x) < 2);
        assert.ok(Math.abs(ligacao.bar.y - ligacao.first.y) < 2);
        const positions = await page.evaluate(() => ({
          title: document.querySelector('#tituloEstilos').getBoundingClientRect().top,
          menu: document.querySelector('.topo').getBoundingClientRect().bottom,
          figures: [...document.querySelectorAll('.estilo-peca')].map(e => ({ left: e.offsetLeft, top: e.offsetTop, width: e.offsetWidth, height: e.offsetHeight }))
        }));
        assert.ok(positions.title > positions.menu && positions.title - positions.menu < 35, 'frase fica logo abaixo do menu');
        tituloY ??= positions.title;
        assert.ok(Math.abs(positions.title - tituloY) < 1, 'frase permanece fixa durante o percurso');
        for (let a = 0; a < positions.figures.length; a++) {
          for (let b = a + 1; b < positions.figures.length; b++) {
            const x = positions.figures[a], y = positions.figures[b];
            const sobrepoe = x.left < y.left + y.width && x.left + x.width > y.left && x.top < y.top + y.height && x.top + x.height > y.top;
            assert.equal(sobrepoe, false, 'nenhuma peça se sobrepõe a outra');
          }
        }
        const tamanhos = positions.figures.map(p => p.width * p.height);
        assert.ok(Math.max(...tamanhos) / Math.min(...tamanhos) < 1.05, 'fotos usam áreas equilibradas');
        assert.equal(new Set(positions.figures.map(p => p.top)).size, width > 760 ? 2 : 5, 'duas linhas de cinco no computador e cinco de duas no celular');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      await page.locator('[data-estilo="2"]').click();
      await page.waitForFunction(() => document.querySelector('[data-estilo="2"]').getAttribute('aria-pressed') === 'true');
      await page.waitForTimeout(260); // aguarda a entrada das novas peças
      const card = page.locator('.estilo-peca').first();
      await page.mouse.move(0, 0);
      await card.locator('.estilo-descricao').waitFor({ state: 'hidden' });
      assert.equal(await card.locator('.estilo-seta').count(), 1);
      await card.hover();
      await card.locator('.estilo-descricao').waitFor({ state: 'visible' });
      await page.waitForFunction(() => getComputedStyle(document.querySelector('.estilo-seta .traco')).strokeDashoffset === '0px');
      const antes = page.url(); await card.click(); assert.equal(page.url(), antes);
      await card.evaluate(e => e.blur());
      await page.evaluate(() => scrollTo({ top: document.querySelector('#estilos').offsetTop + document.querySelector('#estilos').offsetHeight + 20, behavior: 'instant' }));
      assert.ok(await page.locator('.estilos-fixo').evaluate(e => e.getBoundingClientRect().bottom < document.querySelector('.topo').offsetHeight + 1), 'a página segue após o último estilo');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForFunction(() => !document.querySelector('#estilos').classList.contains('com-percurso'));
      await page.locator('[data-estilo="1"]').click();
      assert.equal(await page.locator('[data-estilo="1"]').getAttribute('aria-pressed'), 'true');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      if (width < 1000) await page.locator('.topo .abrir').click();
      await page.locator('.topo nav a[href="catalogo.html"]').click();
      await page.locator('#capas a').first().waitFor();
      assert.equal(await page.locator('#capas a').count(), 2);
      await page.locator('#capas a').first().click();
      await page.locator('.pecas-cat .p').waitFor();
      await page.locator('.navegacao ol a[href="catalogo.html"]').click();
      assert.ok(page.url().endsWith('/catalogo.html'));
      for (const state of ['sem-estilo', 'vazio', 'erro']) {
        modo = state; await carregar();
        assert.equal(await page.locator('#estilos.com-percurso').count(), 0);
        if (state === 'sem-estilo') {
          assert.equal(await page.locator('[data-estilo]').count(), 1);
          assert.ok(await page.locator('.estilo-peca').count() > 0);
        } else {
          assert.equal(await page.locator('[data-estilo]').count(), 0);
          assert.ok(await page.locator('.estilos-estado').isVisible());
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      assert.deepEqual(errors, []);
      console.log(`OK ${width}px: percurso no scroll, frase fixa, colagem, nomes e setas, sem links, estados e acessibilidade`);
      await page.close();
    }
  } finally {
    await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r));
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
