// Visão da rua (Street View) do Google dentro do sistema, numa janela.
// EasyLocRua.abrir({lat, lng, titulo, endereco}); quando a tela está dentro de outra
// (ex.: Cronograma na aba do Painel Logístico), a janela abre na tela de fora.
(function () {
  'use strict';
  if (window.EasyLocRua) return;
  const BASE = (document.currentScript && document.currentScript.src || '').replace(/js\/ui\/rua-google\.js.*$/, '');
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const CSS = `
  dialog.rua-g{width:min(1180px,96vw);height:min(760px,90vh);max-width:none;max-height:none;padding:0;border:0;border-radius:14px;overflow:hidden;box-shadow:0 24px 60px rgba(15,23,42,.35);background:#fff}
  dialog.rua-g::backdrop{background:rgba(15,23,42,.55)}
  dialog.rua-g .rua-g-corpo{display:flex;flex-direction:column;height:100%}
  dialog.rua-g header{display:flex;align-items:center;gap:12px;padding:10px 14px;border-bottom:1px solid #e3e7ec;font:400 13px/1.3 Inter,system-ui,sans-serif;color:#1f2020}
  dialog.rua-g header div{flex:1;min-width:0}
  dialog.rua-g header strong{display:block;font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  dialog.rua-g header small{display:block;color:#6b6b6b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  dialog.rua-g header button{min-height:0;height:34px;padding:0 12px;border:1px solid #dfe4ea;border-radius:9px;background:#fff;color:#1f2020;font:600 12.5px/1 Inter,system-ui,sans-serif;cursor:pointer;text-transform:none;letter-spacing:0;box-shadow:none}
  dialog.rua-g header button:hover{border-color:#123f86;color:#123f86}
  dialog.rua-g header button.rua-g-ativo{background:#eaf0fa;border-color:#123f86;color:#123f86}
  dialog.rua-g header small.rua-g-aviso{color:#8a5a00}
  dialog.rua-g header small.rua-g-aviso:empty{display:none}
  dialog.rua-g iframe{flex:1;width:100%;border:0;background:#e9edf2}`;
  function alvo() {
    try { if (window.parent !== window && window.parent.EasyLocRua && window.parent.document) return window.parent; } catch (_) {}
    return window;
  }
  function endereco(o, modo) {
    const lat = Number(o.lat), lng = Number(o.lng);
    if (modo === 'rua') return 'https://maps.google.com/maps?layer=c&cbll=' + lat + ',' + lng + '&cbp=11,0,0,0,0&output=svembed';
    return 'https://maps.google.com/maps?q=' + lat + ',' + lng + '&z=18&t=k&output=embed';
  }
  // Ponto de rua mais perto do local (o Street View só existe na via; a fazenda costuma ficar longe dela).
  function carregarScript(src) { return new Promise((ok, erro) => { const sc = document.createElement('script'); sc.src = src; sc.onload = ok; sc.onerror = erro; document.head.appendChild(sc); }); }
  async function googleMaps() {
    if (window.google?.maps?.StreetViewService) return true;
    try {
      if (!window.EASYLOC_GOOGLE_MAPS_KEY) await carregarScript(BASE + 'js/core/google.config.js');
      if (!window.carregarGooglePlaces) await carregarScript(BASE + 'js/core/google.js');
      await window.carregarGooglePlaces();
      return !!window.google?.maps?.StreetViewService;
    } catch (_) { return false; }
  }
  async function pontoDaRua(o) {
    if (!(await googleMaps())) return null;
    const sv = new google.maps.StreetViewService();
    for (const raio of [60, 200, 600, 1500]) {
      try {
        const r = await sv.getPanorama({location: {lat: Number(o.lat), lng: Number(o.lng)}, radius: raio, source: google.maps.StreetViewSource.OUTDOOR, preference: google.maps.StreetViewPreference.NEAREST});
        const ll = r?.data?.location?.latLng; if (ll) return {lat: ll.lat(), lng: ll.lng(), distancia: Math.round(google.maps.geometry?.spherical?.computeDistanceBetween?.(ll, new google.maps.LatLng(Number(o.lat), Number(o.lng))) || 0)};
      } catch (_) {}
    }
    return false;
  }
  function abrirAqui(o) {
    if (!document.getElementById('rua-g-css')) { const st = document.createElement('style'); st.id = 'rua-g-css'; st.textContent = CSS; document.head.appendChild(st); }
    document.querySelector('dialog.rua-g')?.remove();
    const d = document.createElement('dialog');
    d.className = 'rua-g';
    d.innerHTML = '<div class="rua-g-corpo"><header><div><strong>' + esc(o.titulo || 'Visão da rua') + '</strong>' + (o.endereco ? '<small>' + esc(o.endereco) + '</small>' : '') + '<small class="rua-g-aviso" data-rua-aviso></small></div>'
      + '<button type="button" data-rua-modo="rua" class="rua-g-ativo">Visão da rua</button><button type="button" data-rua-modo="mapa">Satélite</button>'
      + '<button type="button" data-rua-fechar aria-label="Fechar">✕ Fechar</button></header><iframe title="Visão da rua" allowfullscreen referrerpolicy="no-referrer-when-downgrade"></iframe></div>';
    document.body.appendChild(d);
    const quadro = d.querySelector('iframe');
    let rua = null;
    const aviso = d.querySelector('[data-rua-aviso]');
    const marcar = modo => d.querySelectorAll('[data-rua-modo]').forEach(b => b.classList.toggle('rua-g-ativo', b.dataset.ruaModo === modo));
    const usar = async modo => {
      marcar(modo);
      if (modo !== 'rua') { aviso.textContent = ''; quadro.src = endereco(o, 'mapa'); return; }
      if (rua === null) { aviso.textContent = 'Procurando a rua mais perto…'; rua = await pontoDaRua(o); }
      if (rua === false) { aviso.textContent = 'Não há visão da rua perto deste local. Mostrando o satélite.'; marcar('mapa'); quadro.src = endereco(o, 'mapa'); return; }
      aviso.textContent = rua && rua.distancia > 80 ? 'Rua mais perto, a cerca de ' + rua.distancia + ' m do local.' : '';
      quadro.src = endereco(rua || o, 'rua');
    };
    d.addEventListener('click', ev => {
      if (ev.target === d || ev.target.closest('[data-rua-fechar]')) { d.close(); return; }
      const b = ev.target.closest('[data-rua-modo]'); if (b) usar(b.dataset.ruaModo);
    });
    d.addEventListener('close', () => d.remove());
    usar('rua');
    d.showModal();
  }
  window.EasyLocRua = {
    abrir(o) {
      if (!o || !isFinite(Number(o.lat)) || !isFinite(Number(o.lng))) return false;
      const w = alvo();
      if (w !== window) return w.EasyLocRua.abrir(o);
      abrirAqui(o); return true;
    }
  };
})();
