/* Static files only. Authenticated data and API calls never enter Cache Storage. */
(function () {
  const VERSION = '__ACERVO_RELEASE__';
  self.AcervoStaticCache = function (prefix, limit = 180) {
    const name = prefix + VERSION;
    const eligible = request => {
      const url = new URL(request.url);
      return request.method === 'GET' && !request.headers.has('authorization') &&
        (url.origin === self.location.origin && /\.(?:html|css|m?js|woff2?|png|jpe?g|webp|svg)$/.test(url.pathname) && !/\/(?:api|server|supabase|tests|Scripts|docs)\/|\.env|\/\.backups\//.test(url.pathname) || /^https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@\d+\.\d+\.\d+(?:\/|$)/.test(url.href));
    };
    async function put(cache, request, response) {
      if (!response.ok || response.type === 'opaque' || Number(response.headers.get('content-length')) > 5 * 1024 * 1024) return;
      await cache.put(request, response.clone());
      const keys = await cache.keys();
      for (const key of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(key);
    }
    self.addEventListener('activate', event => event.waitUntil((async () => {
      const old = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== name);
      for (const key of old.slice(0, -1)) await caches.delete(key);
      await self.clients.claim();
    })()));
    self.addEventListener('fetch', event => {
      if (!eligible(event.request)) return;
      event.respondWith((async () => {
        const request = event.request, cache = await caches.open(name), cached = await cache.match(request);
        if (cached && /\.[a-f0-9]{16}\.(?:css|m?js|woff2?)$/.test(new URL(request.url).pathname)) return cached;
        const network = fetch(request).then(async response => { await put(cache, request, response); return response; });
        if (cached) {
          let timer;
          const fallback = new Promise(resolve => { timer = setTimeout(() => resolve(cached), 1800); });
          event.waitUntil(network.then(() => {}).catch(() => {}));
          try { return await Promise.race([network, fallback]); } catch (_) { return cached; } finally { clearTimeout(timer); }
        }
        try { return await network; } catch (_) { return await caches.match(request) || Response.error(); }
      })());
    });
    self.addEventListener('message', event => {
      if (event.data?.tipo !== 'preparar') return;
      event.waitUntil((async () => {
        const cache = await caches.open(name);
        for (const url of (event.data.urls || []).slice(0, limit)) {
          try { const request = new Request(new URL(url, self.location.origin)); if (eligible(request)) await put(cache, request, await fetch(request)); } catch (_) {}
        }
        event.source?.postMessage({ tipo: 'operacao-offline-preparada' });
      })());
    });
  };
})();
