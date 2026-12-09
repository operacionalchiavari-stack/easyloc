const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs');
function runtime(fetch) {
  const sandbox = { URL, Request, Response, Headers, Map, Set, Promise, Date, setTimeout, clearTimeout, fetch, navigator: { hardwareConcurrency: 4 }, matchMedia: () => ({ matches: false }), location: { href: 'https://sistema.test/dashboard.html', origin: 'https://sistema.test' }, document: { createElement: () => ({}), head: { appendChild() {} }, currentScript: { src: 'https://sistema.test/js/core/performance.js' }, documentElement: { classList: { toggle() {} } } } };
  sandbox.window = sandbox; sandbox.parent = sandbox; sandbox.__CONTEXT = { empresa_id: 'e1', usuario_id: 'u1' }; sandbox.addEventListener = () => {}; sandbox.document.addEventListener = () => {};
  vm.runInNewContext(fs.readFileSync('js/core/performance.js', 'utf8'), sandbox);
  return sandbox;
}
const stable = 'https://projeto.supabase.co/rest/v1/fin_categorias?empresa_id=eq.e1';
const auth = { headers: { authorization: 'Bearer token1' } };
test('cadastros: deduplica chamadas, separa usuario/token e invalida depois de escrita', async () => {
  let calls = 0;
  const w = runtime(async () => { calls++; return new Response(JSON.stringify([{ id: calls }])); });
  const api = w.AcervoPerformance;
  const [a, b] = await Promise.all([api.cachedFetch(stable, auth), api.cachedFetch(stable, auth)]);
  assert.deepEqual(await a.json(), await b.json()); assert.equal(calls, 1);
  await api.cachedFetch(stable, auth); assert.equal(calls, 1);
  w.__CONTEXT.usuario_id = 'u2'; await api.cachedFetch(stable, auth); assert.equal(calls, 2);
  await api.cachedFetch(stable, { headers: { authorization: 'Bearer token2' } }); assert.equal(calls, 3);
  await api.cachedFetch(stable, { ...auth, method: 'PATCH' });
  await api.cachedFetch(stable, auth); assert.equal(calls, 5);
});
test('saldo, disponibilidade, pagamentos, erros e consultas sem usuario nao entram no cache', async () => {
  let calls = 0;
  const w = runtime(async () => { calls++; return new Response('[]'); });
  for (const table of ['fin_receber', 'fin_pagar', 'itens', 'fin_baixas', 'payment_gateway_payments']) {
    const url = stable.replace('fin_categorias', table); await w.AcervoPerformance.cachedFetch(url, auth); await w.AcervoPerformance.cachedFetch(url, auth);
  }
  assert.equal(calls, 10);
  w.__CONTEXT = null; await w.AcervoPerformance.cachedFetch(stable, auth); await w.AcervoPerformance.cachedFetch(stable, auth); assert.equal(calls, 12);
  let errors = 0; const failing = runtime(async () => { errors++; return new Response('erro', { status: 500 }); });
  await failing.AcervoPerformance.cachedFetch(stable, auth); await failing.AcervoPerformance.cachedFetch(stable, auth); assert.equal(errors, 2);
});
test('uma leitura iniciada antes de uma escrita nao repovoa o cache com dados antigos', async () => {
  let resolve, calls = 0;
  const w = runtime(async (_url, init) => { calls++; if (calls === 1) return new Promise(ok => { resolve = ok; }); return new Response('[]'); });
  const first = w.AcervoPerformance.cachedFetch(stable, auth);
  await Promise.resolve();
  await w.AcervoPerformance.cachedFetch(stable, { ...auth, method: 'POST' });
  resolve(new Response('[{"antigo":true}]')); await first;
  const current = await w.AcervoPerformance.cachedFetch(stable, auth); assert.deepEqual(await current.json(), []); assert.equal(calls, 3);
});
test('validacao de acesso e compartilhada apenas para a mesma sessao; acesso negado nao e guardado', async () => {
  let calls = 0;
  const w = runtime(fetch), client = { rpc: async () => { calls++; return { data: { ativo: true } }; } };
  await Promise.all([w.AcervoPerformance.access(client, 'e1', 'u1', 't1'), w.AcervoPerformance.access(client, 'e1', 'u1', 't1')]); assert.equal(calls, 1);
  await w.AcervoPerformance.access(client, 'e1', 'u2', 't1'); assert.equal(calls, 2);
  client.rpc = async () => { calls++; return { data: { ativo: false } }; };
  await w.AcervoPerformance.access(client, 'e1', 'u2', 't2'); await w.AcervoPerformance.access(client, 'e1', 'u2', 't2'); assert.equal(calls, 4);
});
test('service worker preserva caches de outros apps e nao intercepta APIs autenticadas', async () => {
  const handlers = {}, deleted = [];
  const sandbox = { URL, Request, Response, setTimeout, clearTimeout, fetch, caches: { keys: async () => ['catalogo-app-old', 'acervo-operacao-estatica-atual', 'outro-app'], delete: async key => deleted.push(key) } };
  sandbox.self = { location: { origin: 'https://sistema.test' }, clients: { claim: async () => {} }, addEventListener: (name, fn) => { handlers[name] = fn; } };
  vm.runInNewContext(fs.readFileSync('sw-cache.js', 'utf8'), sandbox); sandbox.self.AcervoStaticCache('catalogo-app-');
  let activated; handlers.activate({ waitUntil: p => { activated = p; } }); await activated;
  assert.equal(deleted.includes('acervo-operacao-estatica-atual'), false); assert.equal(deleted.includes('outro-app'), false);
  for (const url of ['https://sistema.test/api/config.js', 'https://projeto.supabase.co/rest/v1/fin_receber', 'https://sistema.test/js/core/context.js']) {
    let intercepted = false;
    handlers.fetch({ request: new Request(url, auth), respondWith: () => { intercepted = true; } });
    assert.equal(intercepted, false);
  }
});
test('listas grandes mantem no maximo 40 grupos no DOM sem mudar totais ou a ordenacao', () => {
  const sandbox = { window: {}, localStorage: { getItem: () => null, setItem() {} } };
  vm.runInNewContext(fs.readFileSync('Modulos/Financeiro/financeiro-pagar-lista.js', 'utf8'), sandbox);
  const rows = Array.from({ length: 10000 }, (_, id) => ({ id, valor: id }));
  const api = sandbox.window.FinanceiroOrdenar;
  const first = api.pagina('teste', rows, 'filtro1'); assert.equal(first.rows.length, 40); assert.equal(first.rows[0].id, 0);
  let click;
  first.bind({ querySelectorAll: () => [{ dataset: { passo: '1' }, addEventListener: (_name, fn) => { click = fn; } }] }, () => {}); click();
  const second = api.pagina('teste', rows, 'filtro1'); assert.equal(second.rows.length, 40); assert.equal(second.rows[0].id, 40);
  assert.equal(api.pagina('teste', rows, 'filtro2').rows[0].id, 0); assert.equal(rows.length, 10000);
});
test('historico usa o mes escolhido, conserva contas abertas antigas e completa apenas os grupos encontrados', async () => {
  const source = fs.readFileSync('Modulos/Financeiro/financeiro.js', 'utf8');
  const scope = source.match(/function limitarHistorico\(q\) \{([\s\S]*?)\n  \}/)[1];
  let filter;
  const query = { or: value => { filter = value; return query; } };
  new Function('periodoTitulos', 'mesFim', 'q', scope)(() => '2028-02', () => '2028-02-29', query);
  assert.match(filter, /status\.neq\.cancelado,aberto\.gt\.0\.005/); assert.match(filter, /vencimento\.gte\.2028-02-01,vencimento\.lte\.2028-02-29/);
  const body = source.match(/async function completarGrupos\(receber\) \{([\s\S]*?)\n  \}/)[1];
  const oldPaid = { id: 'pago-antigo', pedido_id: 'pedido1', valor: 100, aberto: 0 }, current = { id: 'aberto', pedido_id: 'pedido1', valor: 900, aberto: 900 };
  const all = [oldPaid, current, ...Array.from({ length: 5000 }, (_, n) => ({ id: 'outro' + n, pedido_id: 'pedido-antigo-' + n }))];
  let fetched = 0;
  const todos = async (_table, _columns, change) => { let field, ids; const q = { in: (f, values) => { field = f; ids = values; return q; }, order: () => q }; change(q); const rows = all.filter(row => ids.includes(row[field])); fetched += rows.length; return rows; };
  const rows = await new (Object.getPrototypeOf(async function() {}).constructor)('todos', 'receber', body)(todos, [current]);
  assert.equal(fetched, 2); assert.equal(rows.length, 2); assert.equal(rows.reduce((sum, row) => sum + row.valor, 0), 1000); assert.equal(rows.reduce((sum, row) => sum + row.aberto, 0), 900);
});
