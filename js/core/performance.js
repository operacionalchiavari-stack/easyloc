(function () {
  'use strict';
  if (window.AcervoPerformance) return;
  const base = new URL('../../', document.currentScript.src);
  const connection = navigator.connection || {};
  const economy = navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4 || connection.saveData || /(^|-)2g$/.test(connection.effectiveType || '') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.toggle('acervo-economico', economy);
  if (economy) {
    const style = document.createElement('style');
    style.textContent = '.acervo-economico .festive-art *,.acervo-economico .catalog-login-peca img,.acervo-economico .catalog-login-centro{animation:none!important}.acervo-economico .catalog-login-peca{transition:opacity .15s!important}';
    document.head.appendChild(style);
  }
  const scripts = new Map(), styles = new Map(), features = new Map();
  const reads = new Map(), pending = new Map();
  let generation = 0, bytes = 0;
  const MAX_BYTES = 2 * 1024 * 1024, MAX_ENTRIES = 40;
  const stableTables = new Set(['configuracoes_empresa', 'cadastro_etiquetas', 'rh_cadastro_opcoes', 'fin_config', 'fin_categorias', 'fin_centros_custo', 'fin_contas',
    // configurações que a tela do pedido lia várias vezes ao abrir (dez/2026)
    'contratos_assinaturas_empresa', 'contratos_modelos', 'empresas', 'empresas_configuracoes', 'empresa_financeiro', 'categorias_montagem', 'categorias_caminhao', 'comercial_motivos_bv', 'comercial_motivos_cancelamento', 'servicos_adicionais']);
  // (dez/2026) Funções do banco que só leem: não apagam o que está guardado e chamadas iguais seguidas viram uma só.
  // Antes, qualquer chamada de função (mesmo de leitura) apagava tudo e a tela repetia as mesmas consultas.
  const readRpc = /^(funcionario_contexto|get_permissoes_usuario_resolvidas|comercial_minimo_km|pedido_logistica_manual_permissoes|pedido_email_ultimo|pedido_saldo_conta_cliente|pedido_bv_regra|pedido_precos_evento|pedido_extras|pedido_catalogo_carregar|pedido_catalogo_estoque|pedido_estoque_detalhes|catalogo_capas_carregar_interno|comercial_avisos_pedido_ler|comercial_avisos_pedido_textos|personalizacao_lista|central_pedidos_indice|comercial_fluxo_pedidos|pedidos_recebimentos|comercial_followup_lista|metas_contexto|operacao_resumo_dia|almox_compra_config|acervo_setores_os|app_celular_modulos|seguranca_2fa_status|.*_(ler|lista|listar|painel|contexto|obter|indice)$)$/;
  // têm nome de leitura mas gravam algo (conferido no banco em dez/2026): nunca guardar
  const rpcQueGrava = new Set(['app_notif_ler', 'comercial_prod_contexto', 'frete_veiculos_lista', 'pagamento_link_obter', 'triagem_app_ler']);
  const SHORT_MS = 2500;
  // Saldo, disponibilidade e pagamentos mudam o tempo todo: só junta pedidos iguais feitos AO MESMO TEMPO, nunca guarda.
  const volateis = new Set(['fin_receber', 'fin_pagar', 'fin_baixas', 'fin_movimentos', 'fin_saldos', 'itens', 'payment_gateway_payments']);
  const rpcVolatil = /(estoque|saldo|disponib)/;
  function load(url, css) {
    url = new URL(url, base).href;
    const map = css ? styles : scripts;
    if (map.has(url)) return map.get(url);
    const promise = new Promise((resolve, reject) => {
      const el = document.createElement(css ? 'link' : 'script');
      if (css) { el.rel = 'stylesheet'; el.href = url; } else { el.src = url; el.async = false; }
      el.onload = resolve;
      el.onerror = () => { map.delete(url); el.remove(); reject(new Error('Não foi possível carregar este recurso. Tente novamente.')); };
      document.head.appendChild(el);
    });
    map.set(url, promise);
    return promise;
  }
  function define(name, urls) { features.set(name, urls); }
  async function requireFeature(name) {
    for (const url of features.get(name) || []) await load(url, /\.css(?:[?#]|$)/.test(url));
  }
  function invalidate() { generation++; reads.clear(); pending.clear(); bytes = 0; }
  function parentRuntime() {
    try { return window.parent !== window && window.parent.location.origin === location.origin ? window.parent.AcervoPerformance : null; } catch (_) { return null; }
  }
  async function cachedFetch(input, init = {}, delegated = false) {
    const parent = !delegated && parentRuntime();
    if (parent) return parent.cachedFetch(input, init, true);
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const method = (init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const database = /\.supabase\.co$/.test(url.hostname) && url.pathname.startsWith('/rest/v1/');
    const table = url.pathname.split('/')[3];
    const rpcName = table === 'rpc' ? url.pathname.split('/')[4] : '';
    const readOnlyRpc = database && method === 'POST' && rpcName && readRpc.test(rpcName) && !rpcQueGrava.has(rpcName);
    if (!readOnlyRpc && (database || /\.supabase\.co$/.test(url.hostname) && url.pathname.startsWith('/functions/v1/')) && !['GET', 'HEAD'].includes(method)) invalidate();
    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
    const auth = headers.get('authorization');
    const context = window.__CONTEXT;
    // estáveis: guardadas 60 s; outras leituras e funções de leitura: só junta pedidos iguais feitos em 2,5 s
    // (qualquer gravação feita nesta aba apaga tudo)
    const stable = method === 'GET' && stableTables.has(table);
    const shortRead = (method === 'GET' && !stable) || readOnlyRpc;
    const body = readOnlyRpc ? (typeof init.body === 'string' ? init.body : null) : '';
    if (!database || !(stable || shortRead) || body === null || !auth || !context?.empresa_id || !context?.usuario_id || init.signal?.aborted || headers.get('prefer')?.includes('count')) return fetch(input, init);
    const volatil = volateis.has(table) || (readOnlyRpc && rpcVolatil.test(rpcName));
    const key = [context.empresa_id, context.usuario_id, auth, method, url.href, body, ...['accept', 'accept-profile', 'prefer', 'range'].map(k => headers.get(k) || '')].join('|');
    const hit = reads.get(key);
    if (hit && hit.until > Date.now()) return new Response(hit.body, { status: hit.status, headers: hit.headers });
    if (hit) { bytes -= hit.body.length; reads.delete(key); }
    // Signals belong to the caller: aborting one screen must not cancel another screen's request.
    if (init.signal || input instanceof Request && input.signal) return fetch(input, init);
    if (pending.has(key)) return (await pending.get(key)).clone();
    const epoch = generation;
    const request = (async () => {
      const response = await fetch(input, init);
      if (response.ok) {
        const body = await response.clone().text();
        if (!volatil && epoch === generation && body.length <= 256 * 1024) {
          while (reads.size && (reads.size >= MAX_ENTRIES || bytes + body.length > MAX_BYTES)) { const first = reads.keys().next().value; bytes -= reads.get(first).body.length; reads.delete(first); }
          reads.set(key, { body, status: response.status, headers: [...response.headers], until: Date.now() + (stable ? 60000 : SHORT_MS) }); bytes += body.length;
        }
      }
      return response;
    })();
    pending.set(key, request);
    try { return (await request).clone(); } finally { if (pending.get(key) === request) pending.delete(key); }
  }
  const accessRequests = new Map();
  async function access(client, empresa, user, token) {
    const parent = parentRuntime();
    if (parent) return parent.access(client, empresa, user, token);
    const key = [empresa, user, token || ''].join('|'), old = accessRequests.get(key);
    if (old && old.until > Date.now()) return old.promise;
    const promise = Promise.resolve(client.rpc('funcionario_contexto', { p_empresa_id: empresa }));
    accessRequests.clear(); accessRequests.set(key, { promise, until: Date.now() + 3000 });
    try { const r = await promise; if (r.error || !r.data?.ativo) accessRequests.delete(key); return r; } catch (e) { accessRequests.delete(key); throw e; }
  }
  function idle(fn) {
    if (economy || document.hidden || connection.saveData) return;
    if ('requestIdleCallback' in window) requestIdleCallback(() => { if (!document.hidden) fn(); }, { timeout: 5000 });
    else setTimeout(() => { if (!document.hidden) fn(); }, 1500);
  }
  const visible = () => {
    if (document.hidden) return false;
    try { if (window.frameElement && !window.frameElement.getClientRects().length) return false; } catch (_) {}
    return true;
  };
  window.AcervoPerformance = { economy, base, visible, loadScript: url => load(url, false), loadStyle: url => load(url, true), define, require: requireFeature, cachedFetch, invalidate, access, idle };
  window.addEventListener('pageshow', e => { if (e.persisted) invalidate(); });
  window.addEventListener('acervo:cache-invalidar', invalidate);
  // Warm only a deliberate navigation target, with a hard budget and no data queries.
  const prefetched = new Set(); let intent;
  document.addEventListener('pointerover', event => {
    if (economy || connection.saveData || prefetched.size >= 2) return;
    const item = event.target.closest?.('[data-module-href]'), href = item?.getAttribute('data-module-href');
    if (!href || !window.EasyLocPermissions?.canNavigate(href)) return;
    const url = new URL(href, location.href);
    if (url.origin !== location.origin || !url.pathname.endsWith('.html') || prefetched.has(url.href)) return;
    clearTimeout(intent);
    intent = setTimeout(() => { if (!visible() || !item.matches(':hover')) return; const link = document.createElement('link'); link.rel = 'prefetch'; link.href = url.href; document.head.appendChild(link); prefetched.add(url.href); }, 180);
  });
})();
