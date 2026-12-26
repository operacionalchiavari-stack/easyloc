// Painel Logístico › Acesso ao local (era Visão da rua) (26/12/2026).
// À esquerda, os pedidos reservados com entrega ou coleta de hoje em diante; à direita, a visão da rua do local
// (Google Street View na própria tela, sem janela) ou o satélite, e "Tirar foto", que guarda a vista na hora
// como foto do pedido (tabela pedido_fotos_acesso). As fotos aparecem nos pedidos de Entrega e de Coleta.
(function () {
  'use strict';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const S = {pedidos: [], sel: null, fotos: [], busca: '', modo: 'rua', iniciado: false, pano: null, mapa: null, pov: null, panoId: null, pontoRua: null};
  const sb = () => window.supabaseClient;
  const hojeISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const br = iso => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '';
  const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const host = () => document.getElementById('plModuloRua');
  async function empresa() { return (await window.aguardarContexto?.())?.empresa_id || sessionStorage.getItem('empresa_id'); }

  async function carregarPedidos() {
    const emp = await empresa(), sem = window.PainelSemana, ini = sem?.inicio?.() || hojeISO(), fim = sem?.fim?.() || hojeISO();
    // Só os pedidos que estão no cronograma desta semana (alguma etapa entre terça e segunda).
    const et = await sb().from('operacao_etapas').select('pedido_id').eq('empresa_id', emp).gte('data', ini).lte('data', fim).limit(2000);
    if (et.error) throw Error(et.error.message);
    const ids = [...new Set((et.data || []).map(e => e.pedido_id).filter(Boolean))];
    if (!ids.length) { S.pedidos = []; return; }
    const r = await sb().from('separacoes_pedidos').select('id,numero_pedido,cliente_id,cliente_nome,local_id,local_nome,data_entrega,data_coleta,data_evento,status,status_comercial,observacoes')
      .eq('empresa_id', emp).in('id', ids).in('status_comercial', ['aprovado', 'finalizado', 'enviado']).order('data_entrega', {ascending: true});
    if (r.error) throw Error(r.error.message);
    const peds = (r.data || []).filter(p => p.status !== 'cancelado' && !p.observacoes?.teste_cronograma);
    const locIds = [...new Set(peds.map(p => p.local_id).filter(Boolean))], cliIds = [...new Set(peds.map(p => p.cliente_id).filter(Boolean))];
    const [locs, clis, fotos] = await Promise.all([
      locIds.length ? sb().from('locais_empresas').select('id,nome_razao,endereco,numero_endereco,latitude,longitude').in('id', locIds) : {data: []},
      cliIds.length ? sb().from('clientes_empresas').select('id,catalogo_logo_url').in('id', cliIds) : {data: []},
      peds.length ? sb().from('pedido_fotos_acesso').select('pedido_id').in('pedido_id', peds.map(p => p.id)) : {data: []}
    ]);
    const mL = new Map((locs.data || []).map(l => [l.id, l])), mC = new Map((clis.data || []).map(c => [c.id, c.catalogo_logo_url])), qtd = {};
    (fotos.data || []).forEach(f => { qtd[f.pedido_id] = (qtd[f.pedido_id] || 0) + 1; });
    S.pedidos = peds.map(p => {
      const l = mL.get(p.local_id) || {}, endereco = [l.endereco, l.numero_endereco && !String(l.endereco || '').includes(String(l.numero_endereco)) ? l.numero_endereco : ''].filter(Boolean).join(', ');
      return {...p, foto: mC.get(p.cliente_id) || '', localNome: p.local_nome || l.nome_razao || '', endereco, lat: l.latitude, lng: l.longitude, fotos: qtd[p.id] || 0};
    });
  }

  function iniciais(n) { return String(n || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toUpperCase(); }
  function linhaPedido(p) {
    const sel = S.sel && S.sel.id === p.id;
    return '<button type="button" class="prua-ped' + (sel ? ' is-sel' : '') + '" data-rua-ped="' + esc(p.id) + '">'
      + '<span class="prua-num">' + esc(p.numero_pedido || '—') + '</span>'
      + '<span class="prua-foto">' + (p.foto ? '<img src="' + esc(p.foto) + '" alt="" loading="lazy">' : esc(iniciais(p.cliente_nome))) + '</span>'
      + '<span class="prua-txt"><strong>' + esc(p.cliente_nome || '—') + '</strong><small>' + esc(p.localNome || 'Sem local') + '</small>'
      + '<small>Entrega ' + esc(br(p.data_entrega)) + ' · Coleta ' + esc(br(p.data_coleta)) + '</small></span>'
      + (p.fotos ? '<span class="prua-qtd" title="Fotos da rua neste pedido">📷 ' + p.fotos + '</span>' : '') + '</button>';
  }
  function filtrados() {
    const termos = norm(S.busca).split(/\s+/).filter(Boolean);
    return S.pedidos.filter(p => { const t = norm([p.numero_pedido, p.cliente_nome, p.localNome, p.endereco].join(' ')); return termos.every(x => t.includes(x)); });
  }
  function pintarLista() {
    const lista = host().querySelector('[data-rua-lista]'), f = filtrados();
    lista.innerHTML = f.length ? f.map(linhaPedido).join('') : '<p class="prua-vazio">' + (S.busca ? 'Nada encontrado nesta pesquisa.' : 'Nenhum pedido no cronograma desta semana.') + '</p>';
  }

  // Google Maps (mesmo carregador do sistema).
  async function google() {
    if (window.google?.maps?.StreetViewPanorama) return true;
    try { await window.carregarGooglePlaces(); return !!window.google?.maps?.StreetViewPanorama; } catch (_) { return false; }
  }
  async function ruaMaisPerto(lat, lng) {
    const sv = new window.google.maps.StreetViewService();
    const fontes = [window.google.maps.StreetViewSource.GOOGLE || window.google.maps.StreetViewSource.OUTDOOR, window.google.maps.StreetViewSource.OUTDOOR];
    for (const fonte of fontes) for (const raio of [60, 200, 600, 1500]) {
      try {
        const r = await sv.getPanorama({location: {lat, lng}, radius: raio, source: fonte, preference: window.google.maps.StreetViewPreference.NEAREST});
        if (r?.data?.location?.pano) return {pano: r.data.location.pano, latLng: r.data.location.latLng};
      } catch (_) {}
    }
    return null;
  }
  function aviso(t) { const a = host().querySelector('[data-rua-aviso]'); if (a) a.textContent = t || ''; }
  async function mostrarLocal() {
    const p = S.sel, area = host().querySelector('[data-rua-vista]');
    host().querySelectorAll('[data-rua-modo]').forEach(b => b.classList.toggle('is-ativo', b.dataset.ruaModo === S.modo));
    const lat = Number(String(p?.lat ?? '').replace(',', '.')), lng = Number(String(p?.lng ?? '').replace(',', '.'));
    if (!p || !isFinite(lat) || !isFinite(lng) || (!lat && !lng)) { area.innerHTML = '<p class="prua-sem">' + (p ? 'Este local ainda não tem a localização no Cadastro de Locais.' : 'Escolha um pedido.') + '</p>'; aviso(''); return; }
    if (!(await google())) { area.innerHTML = '<p class="prua-sem">Não foi possível carregar o Google Maps.</p>'; return; }
    const g = window.google.maps, alvo = {lat, lng};
    if (S.modo === 'mapa') {
      area.innerHTML = '<div class="prua-canvas"></div>';
      S.pano = null; S.mapa = new g.Map(area.firstChild, {center: alvo, zoom: 19, mapTypeId: 'hybrid', tilt: 0, streetViewControl: false, fullscreenControl: true});
      new g.Marker({position: alvo, map: S.mapa}); aviso(''); return;
    }
    aviso('Procurando a rua mais perto…');
    const ponto = await ruaMaisPerto(lat, lng);
    if (S.sel !== p || S.modo !== 'rua') return;
    if (!ponto) { aviso('Não há visão da rua perto deste local. Mostrando o satélite.'); S.modo = 'mapa'; return mostrarLocal(); }
    const dist = g.geometry?.spherical ? Math.round(g.geometry.spherical.computeDistanceBetween(ponto.latLng, new g.LatLng(lat, lng))) : 0;
    const heading = g.geometry?.spherical ? g.geometry.spherical.computeHeading(ponto.latLng, new g.LatLng(lat, lng)) : 0;
    area.innerHTML = '<div class="prua-canvas"></div>';
    S.mapa = null;
    S.pano = new g.StreetViewPanorama(area.firstChild, {pano: ponto.pano, pov: {heading, pitch: 0}, zoom: 0, addressControl: true, fullscreenControl: true, motionTracking: false, motionTrackingControl: false});
    aviso(dist > 80 ? 'Rua mais perto, a cerca de ' + dist + ' m do local.' : '');
  }

  // "Tirar foto": a vista que está na tela vira uma foto do pedido.
  async function capturarStatic() {
    const g = window.google.maps, key = window.EASYLOC_GOOGLE_MAPS_KEY;
    if (!key) return null;
    let url;
    if (S.modo === 'rua' && S.pano) {
      const pov = S.pano.getPov(), zoom = S.pano.getZoom() || 0, fov = Math.max(10, Math.min(120, 180 / Math.pow(2, zoom)));
      url = 'https://maps.googleapis.com/maps/api/streetview?size=640x400&scale=2&pano=' + encodeURIComponent(S.pano.getPano()) + '&heading=' + pov.heading.toFixed(1) + '&pitch=' + pov.pitch.toFixed(1) + '&fov=' + fov.toFixed(0) + '&key=' + key;
    } else if (S.mapa) {
      const c = S.mapa.getCenter();
      url = 'https://maps.googleapis.com/maps/api/staticmap?size=640x400&scale=2&maptype=hybrid&zoom=' + S.mapa.getZoom() + '&center=' + c.lat() + ',' + c.lng() + '&markers=' + S.sel.lat + ',' + S.sel.lng + '&key=' + key;
    } else return null;
    try { const r = await fetch(url); if (!r.ok || !/image/.test(r.headers.get('content-type') || '')) return null; return await r.blob(); } catch (_) { return null; }
  }
  // Corta faixas lisas (branco da página, preto da gravação) que sobrarem nas bordas.
  function aparar(cv) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, d = g.getImageData(0, 0, W, H).data;
    const lisa = (i0, passo, n) => { const base = d[i0] + d[i0 + 1] + d[i0 + 2]; let fora = 0; for (let k = 0; k < n; k++) { const i = i0 + k * passo; if (Math.abs(d[i] + d[i + 1] + d[i + 2] - base) > 36) fora++; } return fora < n * 0.06; };
    const linha = y => lisa(y * W * 4, 4, W), coluna = x => lisa(x * 4, W * 4, H);
    let t = 0, b = H - 1, l = 0, r = W - 1;
    while (t < H * .2 && linha(t)) t++; while (b > H * .8 && linha(b)) b--; while (l < W * .2 && coluna(l)) l++; while (r > W * .8 && coluna(r)) r--;
    if (!t && b === H - 1 && !l && r === W - 1) return cv;
    const out = document.createElement('canvas'); out.width = r - l + 1; out.height = b - t + 1;
    out.getContext('2d').drawImage(cv, l, t, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }
  // Sem a API de imagens do Google liberada: grava a própria tela (o navegador pergunta antes; escolha esta aba).
  // Tira os botões, o endereço e as marcas do Google da vista enquanto a foto é tirada (volta logo depois).
  function limparVista(sim) {
    const area = host().querySelector('[data-rua-vista]');
    area.classList.toggle('is-capturando', sim);
    try {
      if (S.pano) S.pano.setOptions(sim ? {disableDefaultUI: true, addressControl: false, linksControl: false, panControl: false, zoomControl: false, fullscreenControl: false, showRoadLabels: false, motionTrackingControl: false, clickToGo: false}
        : {disableDefaultUI: false, addressControl: true, linksControl: true, panControl: true, zoomControl: true, fullscreenControl: true, showRoadLabels: true, motionTrackingControl: false, clickToGo: true});
      if (S.mapa) S.mapa.setOptions({disableDefaultUI: sim});
    } catch (_) {}
  }
  // Sem a API de imagens do Google liberada: grava a própria tela (o navegador pergunta antes; escolha esta aba).
  async function capturarTela() {
    const area = host().querySelector('[data-rua-vista]');
    if (!navigator.mediaDevices?.getDisplayMedia) throw Error('Este navegador não permite tirar a foto da tela.');
    const fluxo = await navigator.mediaDevices.getDisplayMedia({video: {displaySurface: 'browser'}, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include'});
    limparVista(true);
    try {
      const video = document.createElement('video'); video.srcObject = fluxo; video.muted = true; await video.play();
      await new Promise(ok => setTimeout(ok, 700));
      const vw = video.videoWidth, vh = video.videoHeight;
      // A gravação é a aba inteira, encaixada no vídeo (pode sobrar faixa preta dos lados ou em cima e embaixo).
      const tw = window.top.innerWidth || innerWidth, th = window.top.innerHeight || innerHeight;
      const esc = Math.min(vw / tw, vh / th), mx = (vw - tw * esc) / 2, my = (vh - th * esc) / 2;
      let ox = 0, oy = 0;
      try { let w = window; while (w !== window.top) { const fr = w.frameElement.getBoundingClientRect(); ox += fr.left + (w.frameElement.clientLeft || 0); oy += fr.top + (w.frameElement.clientTop || 0); w = w.parent; } } catch (_) {}
      const r = area.getBoundingClientRect(), corte = 2;
      const x = mx + (ox + r.left + corte) * esc, y = my + (oy + r.top + corte) * esc, w = (r.width - corte * 2) * esc, h = (r.height - corte * 2) * esc;
      const cv = document.createElement('canvas'); cv.width = Math.round(w); cv.height = Math.round(h);
      cv.getContext('2d').drawImage(video, x, y, w, h, 0, 0, cv.width, cv.height);
      return await new Promise(ok => aparar(cv).toBlob(ok, 'image/jpeg', 0.9));
    } finally { fluxo.getTracks().forEach(t => t.stop()); limparVista(false); }
  }
  async function tirarFoto(botao) {
    if (!S.sel) return;
    if (!S.pano && !S.mapa) { window.alerta?.('Espere a vista carregar para tirar a foto.', 'Acesso ao local', 'aviso'); return; }
    botao.disabled = true; const texto = botao.textContent; botao.textContent = 'Tirando a foto…';
    try {
      let blob = await capturarStatic();
      if (!blob) blob = await capturarTela();
      if (!blob) throw Error('Não foi possível tirar a foto.');
      const emp = await empresa(), id = crypto.randomUUID(), path = emp + '/pedidos/' + S.sel.id + '/rua-' + id + '.jpg';
      const up = await sb().storage.from('locais-midia').upload(path, blob, {contentType: 'image/jpeg', upsert: false});
      if (up.error) throw Error(up.error.message);
      const url = sb().storage.from('locais-midia').getPublicUrl(path).data.publicUrl;
      const pov = S.pano?.getPov?.(), pos = S.pano?.getPosition?.() || S.mapa?.getCenter?.();
      const etapa = host().querySelector('[data-rua-etapa]')?.value || 'ambas';
      const ins = await sb().from('pedido_fotos_acesso').insert({empresa_id: emp, pedido_id: S.sel.id, url, path, etapa, heading: pov?.heading ?? null, pitch: pov?.pitch ?? null, lat: pos?.lat?.() ?? null, lng: pos?.lng?.() ?? null}).select().single();
      if (ins.error) { await sb().storage.from('locais-midia').remove([path]); throw Error(ins.error.message); }
      S.fotos.unshift(ins.data); S.sel.fotos = (S.sel.fotos || 0) + 1; pintarFotos(); pintarLista();
      window.alerta?.('Foto guardada no pedido ' + (S.sel.numero_pedido || '') + '.', 'Acesso ao local', 'sucesso');
    } catch (e) {
      if (e?.name !== 'NotAllowedError') window.alerta?.(e.message || 'Não foi possível tirar a foto.', 'Acesso ao local', 'erro');
    } finally { botao.disabled = false; botao.textContent = texto; }
  }
  const NOME_ETAPA = {ambas: 'Entrega e coleta', entrega: 'Só entrega', coleta: 'Só coleta'};
  async function carregarFotos() {
    if (!S.sel) { S.fotos = []; return; }
    const r = await sb().from('pedido_fotos_acesso').select('*').eq('pedido_id', S.sel.id).order('criado_em', {ascending: false});
    S.fotos = r.data || [];
  }
  function pintarFotos() {
    const alvo = host().querySelector('[data-rua-fotos]'); if (!alvo) return;
    alvo.innerHTML = S.fotos.length ? S.fotos.map(f => '<figure class="prua-foto-item"><a href="' + esc(f.url) + '" target="_blank" rel="noopener"><img src="' + esc(f.url) + '" alt="Foto da rua" loading="lazy"></a>'
      + '<figcaption><select data-rua-foto-etapa="' + esc(f.id) + '" aria-label="Em qual pedido aparece">' + Object.entries(NOME_ETAPA).map(([k, v]) => '<option value="' + k + '"' + (f.etapa === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>'
      + '<button type="button" data-rua-foto-apagar="' + esc(f.id) + '" aria-label="Apagar a foto" title="Apagar a foto">✕</button></figcaption></figure>').join('')
      : '<p class="prua-sem-fotos">Nenhuma foto da rua neste pedido ainda.</p>';
  }
  async function escolher(id) {
    S.sel = S.pedidos.find(p => p.id === id) || null;
    host().querySelector('[data-rua-titulo]').innerHTML = S.sel ? '<b>Pedido ' + esc(S.sel.numero_pedido || '') + '</b> · ' + esc(S.sel.cliente_nome || '') + '<small>' + esc([S.sel.localNome, S.sel.endereco].filter(Boolean).join(' · ')) + '</small>' : '';
    pintarLista();
    S.modo = 'rua';
    await Promise.all([mostrarLocal(), carregarFotos().then(pintarFotos)]);
  }

  function montar() {
    host().innerHTML = '<div class="prua">'
      + '<div class="prua-esq"><div class="prua-semana"><button type="button" data-crono-semana="-7" aria-label="Semana anterior" title="Semana anterior">‹</button><span data-crono-semana-rotulo></span><button type="button" data-crono-semana="7" aria-label="Próxima semana" title="Próxima semana">›</button></div>'
      + '<aside class="prua-lista" data-rua-lista></aside></div>'
      + '<section class="prua-direita"><header class="prua-topo"><div class="prua-titulo" data-rua-titulo></div>'
      + '<div class="prua-acoes"><button type="button" data-rua-modo="rua" class="is-ativo">Visão da rua</button><button type="button" data-rua-modo="mapa">Satélite</button>'
      + '<label class="prua-etapa">Vale para <select data-rua-etapa><option value="ambas">Entrega e coleta</option><option value="entrega">Só entrega</option><option value="coleta">Só coleta</option></select></label>'
      + '<button type="button" class="prua-foto-btn" data-rua-foto>📷 Tirar foto</button></div></header>'
      + '<small class="prua-aviso" data-rua-aviso></small>'
      + '<div class="prua-vista" data-rua-vista><p class="prua-sem">Escolha um pedido.</p></div>'
      + '<h3 class="prua-fotos-titulo">Fotos da rua neste pedido</h3><div class="prua-fotos" data-rua-fotos></div></section></div>';
    host().addEventListener('click', ev => {
      const ped = ev.target.closest('[data-rua-ped]'); if (ped) { escolher(ped.dataset.ruaPed); return; }
      const modo = ev.target.closest('[data-rua-modo]'); if (modo) { S.modo = modo.dataset.ruaModo; mostrarLocal(); return; }
      const foto = ev.target.closest('[data-rua-foto]'); if (foto) { tirarFoto(foto); return; }
      const apagar = ev.target.closest('[data-rua-foto-apagar]');
      if (apagar) (async () => {
        const f = S.fotos.find(x => x.id === apagar.dataset.ruaFotoApagar); if (!f) return;
        if (window.confirmarGlobal && !(await window.confirmarGlobal('Apagar esta foto do pedido?'))) return;
        const r = await sb().from('pedido_fotos_acesso').delete().eq('id', f.id);
        if (r.error) { window.alerta?.(r.error.message, 'Acesso ao local', 'erro'); return; }
        if (f.path) sb().storage.from('locais-midia').remove([f.path]);
        S.fotos = S.fotos.filter(x => x.id !== f.id); S.sel.fotos = Math.max(0, (S.sel.fotos || 1) - 1); pintarFotos(); pintarLista();
      })();
    });
    host().addEventListener('change', async ev => {
      const s = ev.target.closest('[data-rua-foto-etapa]'); if (!s) return;
      const r = await sb().from('pedido_fotos_acesso').update({etapa: s.value}).eq('id', s.dataset.ruaFotoEtapa);
      if (r.error) window.alerta?.(r.error.message, 'Acesso ao local', 'erro'); else { const f = S.fotos.find(x => x.id === s.dataset.ruaFotoEtapa); if (f) f.etapa = s.value; }
    });
  }

  // A tela tem zoom: a altura que sobra até o fim da janela é medida, não calculada pelo CSS.
  function ajustarAltura() {
    const g = host().querySelector('.prua'); if (!g || host().hidden) return;
    const zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1, topo = g.getBoundingClientRect().top;
    g.style.setProperty('--prua-altura', Math.max(420, Math.floor((innerHeight - topo) / zoom - 50)) + 'px');
  }
  window.PainelRua = {
    async abrir() {
      if (!S.iniciado) { S.iniciado = true; montar(); addEventListener('resize', ajustarAltura); }
      window.PainelSemana?.pintar?.();
      requestAnimationFrame(ajustarAltura);
      host().querySelector('[data-rua-lista]').innerHTML = '<p class="prua-vazio">Carregando pedidos…</p>';
      await carregarPedidos(); pintarLista();
      if (!S.sel && S.pedidos.length) await escolher(S.pedidos[0].id);
    },
    buscar(t) { S.busca = t || ''; if (S.iniciado) pintarLista(); },
    async definirSemana() {
      if (!S.iniciado) return;
      host().querySelector('[data-rua-lista]').innerHTML = '<p class="prua-vazio">Carregando pedidos…</p>';
      await carregarPedidos(); pintarLista();
      if (!S.sel || !S.pedidos.some(p => p.id === S.sel.id)) { S.sel = null; if (S.pedidos.length) await escolher(S.pedidos[0].id); else { host().querySelector('[data-rua-titulo]').innerHTML = ''; S.fotos = []; pintarFotos(); await mostrarLocal(); } }
    }
  };
})();
