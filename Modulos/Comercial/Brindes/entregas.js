/* App: entregas de brindes (dez/2026). Telas: rotas → paradas da rota → a parada (ligar, GPS, entregar com foto).
   Endereços (#rota=, #parada=) para o voltar do celular funcionar. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const sb = window.supabaseClient;
  const APP = "../../../app.html#inicio";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fone = (t) => { const d = String(t || "").replace(/\D/g, ""); if (d.length === 11) return "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7); if (d.length === 10) return "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6); return t || ""; };
  const dataCurta = (d) => d ? new Date(d + "T12:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }) : "Sem data";
  const S = { empresa: null, rotas: [], urls: new Map() };
  const ST = { pendente: ["pend", "A entregar"], em_rota: ["rota", "A caminho"], entregue: ["ok", "Entregue"], nao_entregue: ["nao", "Não entregue"] };

  function sinal(tipo, texto) { const s = $("etSinal"); s.className = "et-sinal " + tipo; s.textContent = texto; s.hidden = false; clearTimeout(sinal.t); sinal.t = setTimeout(() => { s.hidden = true; }, 2600); }
  function mensagemErro(e) { sinal("erro", e?.message || String(e)); }
  async function rpc(nome, args) { const { data, error } = await sb.rpc(nome, args); if (error) throw new Error(error.message); return data; }

  async function entrar() {
    await window.__limpezaDadosPronta;
    const { data: ses } = await sb.auth.getSession();
    const user = ses?.session?.user;
    if (!user) { try { sessionStorage.setItem("app_depois_login", location.pathname + location.search + location.hash); } catch (_) {} location.replace(APP); return false; }
    if (window.EasyLoc2FA && !(await window.EasyLoc2FA.garantir({ supabase: sb }))) { location.replace(APP); return false; }
    let empresa = sessionStorage.getItem("empresa_id") || localStorage.getItem("acervo_ultima_empresa");
    if (!empresa) { const r = await sb.from("usuarios_empresas").select("empresa_id").eq("user_id", user.id).limit(1); empresa = r.data?.[0]?.empresa_id; }
    if (!empresa) throw new Error("Seu usuário não está vinculado a uma empresa.");
    S.empresa = empresa; return true;
  }
  async function carregar() {
    const d = await rpc("brindes_app_rotas", { p_empresa: S.empresa });
    S.rotas = d?.rotas || []; S.todas = !!d?.todas;
    const paths = []; S.rotas.forEach((r) => r.paradas.forEach((p) => { if (p.kit_foto) paths.push(p.kit_foto); if (p.foto_path) paths.push(p.foto_path); }));
    const faltam = [...new Set(paths.filter((p) => !S.urls.has(p)))];
    if (faltam.length) { const { data } = await sb.storage.from("brindes").createSignedUrls(faltam, 3600 * 6); (data || []).forEach((x) => x.signedUrl && S.urls.set(x.path, x.signedUrl)); }
  }
  const url = (p) => (p ? S.urls.get(p) || "" : "");
  const hashDe = () => Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  function ir(h) { history.pushState(null, "", "#" + new URLSearchParams(h).toString()); render(); }
  window.addEventListener("popstate", render);
  $("etVoltar").addEventListener("click", () => { if (location.hash.length > 1) history.back(); else location.href = APP; });
  $("etAtualizar").addEventListener("click", async () => { try { await carregar(); render(); sinal("ok", "Atualizado"); } catch (e) { mensagemErro(e); } });

  function linksMaps(paradas) {
    const pts = paradas.filter((p) => p.lat != null && p.status !== "entregue").map((p) => p.lat + "," + p.lng); const links = []; let origem = null;
    for (let i = 0; i < pts.length; i += 10) { const parte = pts.slice(i, i + 10); const dest = parte.pop(); const u = new URL("https://www.google.com/maps/dir/"); u.searchParams.set("api", "1"); if (origem) u.searchParams.set("origin", origem); u.searchParams.set("destination", dest); if (parte.length) u.searchParams.set("waypoints", parte.join("|")); u.searchParams.set("travelmode", "driving"); links.push(u.href); origem = dest; }
    return links;
  }
  function render() {
    const h = hashDe(); const tela = $("etTela");
    const rota = S.rotas.find((r) => r.id === h.rota);
    const parada = rota?.paradas.find((p) => p.id === h.parada);
    acompanharGps(rota);
    if (parada) return telaParada(rota, parada);
    if (rota) return telaRota(rota);
    $("etTitulo").textContent = "Entregas de brindes";
    const botaoQr = '<button type="button" class="et-btn primario grande et-ler-qr" data-ler-qr><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z"/></svg>Ler QR da rota</button>';
    if (!S.rotas.length) { tela.innerHTML = botaoQr + '<div class="et-vazio"><span>🎁</span><h2>Nenhuma rota com você</h2><p>Leia o QR Code da rota que a Logística te entregou: ela aparece aqui, com as paradas e o que levar.</p></div>'; return; }
    const minhas = S.rotas.filter((r) => r.minha); const outras = S.rotas.filter((r) => !r.minha);
    const card = (r) => { const t = r.paradas.length, e = r.paradas.filter((p) => p.status === "entregue").length; return '<button type="button" class="et-rota" data-rota="' + r.id + '"><span class="et-rota-data"><b>' + (r.data ? r.data.slice(8, 10) + "/" + r.data.slice(5, 7) : "—") + "</b><small>" + (r.data ? new Date(r.data + "T12:00").toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "") : "") + '</small></span><span class="et-rota-txt"><b>' + esc(r.nome) + "</b><small>" + t + (t === 1 ? " entrega" : " entregas") + (r.minha ? "" : " · " + esc(r.entregador || "sem entregador")) + '</small><i class="et-barra"><em style="width:' + (t ? (e / t) * 100 : 0) + '%"></em></i></span><span class="et-rota-n">' + e + "/" + t + "</span></button>"; };
    tela.innerHTML = botaoQr + '<p class="et-sobre">' + esc(S.rotas[0].campanha || "") + "</p>" + (minhas.length ? '<h2 class="et-h2">Suas rotas</h2>' + minhas.map(card).join("") : "") + (outras.length ? '<h2 class="et-h2">Outras rotas</h2>' + outras.map(card).join("") : "");
  }
  // O que levar: soma dos brindes das paradas que ainda não foram entregues, por brinde.
  function levarHtml(r) {
    const m = new Map(); r.paradas.filter((p) => p.status !== "entregue").forEach((p) => { const k = p.kit || "Brinde não definido"; const x = m.get(k) || { n: 0, foto: p.kit_foto }; x.n += p.quantidade || 1; m.set(k, x); });
    if (!m.size) return "";
    return '<div class="et-levar"><small>Levar</small><ul>' + [...m.entries()].map(([k, x]) => "<li>" + (url(x.foto) ? '<img src="' + esc(url(x.foto)) + '" alt="">' : '<span class="et-kit-ic">🎁</span>') + "<b>" + x.n + "×</b><span>" + esc(k) + "</span></li>").join("") + "</ul></div>";
  }
  /* ---------- Ler o QR da rota ---------- */
  let leitorRota = null;
  // QR antigo (ACERVO:ROTA:<id>) ou o link novo (…/entregas.html?rota=<id>)
  const ROTA_QR = /(?:ACERVO\s*[:;çÇ]\s*ROTA\s*[:;çÇ]\s*|[?&]rota=)([0-9a-f-]{36})/i;
  function pararLeitor() { try { leitorRota?.desligar(); } catch (_) {} leitorRota = null; }
  async function assumirRota(texto) {
    const link = /rota\.html\?t=([0-9a-f]{32,})/i.exec(String(texto || "")); // QR novo: rota pública, sem login
    if (link) { pararLeitor(); location.href = "rota.html?t=" + link[1]; return; }
    const m = ROTA_QR.exec(String(texto || "")); if (!m) { sinal("erro", "Esse QR não é de uma rota de brindes."); return; }
    pararLeitor(); fecharFolha();
    try {
      const r = await rpc("brindes_app_assumir_rota", { p_empresa: S.empresa, p_rota: m[1] });
      await carregar(); sinal("ok", "Rota " + (r?.nome || "") + " é sua" + (r?.antes ? " (estava com " + r.antes + ")" : ""));
      ir({ rota: m[1] });
    } catch (e) { mensagemErro(e); }
  }
  function folhaQr() {
    folha("Ler QR da rota", '<div class="et-qr-camera"><video id="etQrVideo" playsinline muted></video><span class="et-qr-mira" aria-hidden="true"></span></div><p class="et-qr-dica">Aponte a câmera para o QR Code da rota.</p><label class="et-qr-manual">Ou digite / use o leitor<input type="text" id="etQrTexto" autocomplete="off" placeholder="ACERVO:ROTA:…"></label>',
      (corpo) => {
        const inp = corpo.querySelector("#etQrTexto"); const dica = corpo.querySelector(".et-qr-dica");
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); assumirRota(inp.value); } });
        if (!window.EasyLocLeitor) { dica.textContent = "Câmera indisponível. Digite o código."; return; }
        leitorRota = window.EasyLocLeitor.criar({ video: corpo.querySelector("#etQrVideo"), aoLer: (cod) => assumirRota(cod) });
        const lr = leitorRota; Promise.resolve(lr.ligar()).catch(() => { if (leitorRota === lr) dica.textContent = "Não foi possível abrir a câmera. Libere a câmera para o app ou digite o código."; });
      });
  }
  function telaRota(r) {
    $("etTitulo").textContent = r.nome;
    const t = r.paradas.length, e = r.paradas.filter((p) => p.status === "entregue").length;
    const pend = r.paradas.some((p) => p.status === "pendente" || p.status === "nao_entregue");
    const links = linksMaps(r.paradas);
    $("etTela").innerHTML = '<div class="et-mapa-caixa"><div id="etMapa" class="et-mapa"></div><p class="et-mapa-leg"><span><i class="gps"></i>Você</span><span><i class="pend"></i>A entregar</span><span><i class="ok"></i>Entregue</span><span><i class="galpao"></i>Galpão</span></p></div>'
      + '<section class="et-resumo"><div><small>' + esc(dataCurta(r.data)) + "</small><b>" + e + " de " + t + ' entregues</b></div><i class="et-barra grande"><em style="width:' + (t ? (e / t) * 100 : 0) + '%"></em></i>'
      + (r.observacoes ? '<p class="et-obs">' + esc(r.observacoes) + "</p>" : "")
      + levarHtml(r)
      + '<div class="et-resumo-acoes">' + links.map((u, i) => '<a class="et-btn primario" href="' + esc(u) + '" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>Abrir a rota no Google Maps' + (links.length > 1 ? " (" + (i + 1) + "/" + links.length + ")" : "") + "</a>").join("") + (pend ? '<button type="button" class="et-btn" data-saiu="' + r.id + '">Saí para as entregas</button>' : "") + "</div></section>"
      + '<ol class="et-paradas">' + r.paradas.map((p, i) => { const [c, txt] = ST[p.status]; return '<li><button type="button" class="et-parada ' + p.status + '" data-parada="' + p.id + '"><span class="et-n">' + (p.status === "entregue" ? "✓" : i + 1) + '</span><span class="et-parada-txt"><b>' + esc(p.nome + (p.outro_endereco ? " · outro endereço" : "")) + (p.quantidade > 1 ? " · " + p.quantidade + " brindes" : "") + "</b><small>" + esc([p.endereco, p.numero, p.complemento].filter(Boolean).join(", ")) + "</small><small>" + esc([p.bairro, p.cidade].filter(Boolean).join(", ")) + '</small></span><span class="et-st ' + c + '">' + txt + "</span></button></li>"; }).join("") + "</ol>";
    desenharMapa(r);
  }

  /* ---------- Mapa da rota (Google) e posição do entregador ---------- */
  const GPS = { watch: null, rota: null, ultimoEnvio: 0, pos: null, marcador: null, mapa: null };
  const COR = { pendente: "#9aa3ad", em_rota: "#2a78d6", entregue: "#1f9d63", nao_entregue: "#d24a43" };
  const caminhos = new Map(); // rota+paradas → resultados do Google (não pede o caminho de novo a cada tela)
  async function desenharMapa(r) {
    const el = $("etMapa"); if (!el) return;
    try { if (!window.google?.maps?.Map) await window.carregarGooglePlaces(); } catch (_) { el.innerHTML = '<p class="et-mapa-erro">Mapa indisponível agora. Use "Abrir a rota no Google Maps".</p>'; return; }
    const galpao = await window.BrindesGalpao?.obter(sb, S.empresa);
    if ($("etMapa") !== el) return;
    const g = window.google.maps;
    const mapa = new g.Map(el, { center: galpao || { lat: -22.39, lng: -43.13 }, zoom: 11, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, gestureHandling: "greedy", styles: [{ featureType: "poi", stylers: [{ visibility: "off" }] }, { featureType: "transit", stylers: [{ visibility: "off" }] }] });
    GPS.mapa = mapa; GPS.marcador = null;
    const lim = new g.LatLngBounds(); const info = new g.InfoWindow();
    if (galpao) { new g.Marker({ position: galpao, map: mapa, title: "Galpão", icon: { path: g.SymbolPath.CIRCLE, scale: 7, fillColor: "#5a5a55", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 } }); lim.extend(galpao); }
    r.paradas.forEach((p, i) => {
      if (p.lat == null) return;
      const m = new g.Marker({ position: { lat: p.lat, lng: p.lng }, map: mapa, title: p.nome, zIndex: p.status === "entregue" ? 1 : 10,
        label: { text: p.status === "entregue" ? "✓" : String(i + 1), color: "#fff", fontSize: "12px", fontWeight: "700" },
        icon: { path: g.SymbolPath.CIRCLE, scale: 12, fillColor: COR[p.status] || COR.pendente, fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 } });
      m.addListener("click", () => { info.setContent('<div style="font:13px Manrope,sans-serif;min-width:150px"><b>' + esc(p.nome) + "</b><br>" + esc([p.endereco, p.numero].filter(Boolean).join(", ")) + '<br><a href="#" data-ir-parada="' + p.id + '">Abrir a parada</a></div>'); info.open(mapa, m); });
      lim.extend({ lat: p.lat, lng: p.lng });
    });
    g.event.addListener(info, "domready", () => { document.querySelectorAll("[data-ir-parada]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); ir({ rota: r.id, parada: a.dataset.irParada }); })); });
    if (GPS.pos) { pintarVoce(); lim.extend(GPS.pos); }
    if (!lim.isEmpty()) mapa.fitBounds(lim, 36);
    // caminho pelas ruas: da posição atual (ou do galpão) por todas as paradas que faltam, na ordem da rota
    const faltam = r.paradas.filter((p) => p.lat != null && p.status !== "entregue").map((p) => ({ lat: p.lat, lng: p.lng }));
    const inicio = GPS.pos || galpao; if (!inicio || !faltam.length) return;
    const pontos = [inicio, ...faltam]; const chave = r.id + "|" + faltam.map((p) => p.lat + "," + p.lng).join(";") + "|" + (GPS.pos ? "gps" : "galpao");
    try {
      let res = caminhos.get(chave);
      if (!res) {
        res = []; const svc = new g.DirectionsService();
        for (let i = 0; i < pontos.length - 1; i += 24) { const t = pontos.slice(i, Math.min(i + 25, pontos.length)); res.push(await svc.route({ origin: t[0], destination: t[t.length - 1], waypoints: t.slice(1, -1).map((p) => ({ location: p, stopover: true })), travelMode: g.TravelMode.DRIVING, optimizeWaypoints: false })); }
        caminhos.set(chave, res);
      }
      if (GPS.mapa !== mapa) return;
      let seg = 0, metros = 0; res.forEach((d) => { new g.DirectionsRenderer({ map: mapa, directions: d, suppressMarkers: true, preserveViewport: true, polylineOptions: { strokeColor: "#123f86", strokeOpacity: 0.75, strokeWeight: 5 } }); d.routes[0].legs.forEach((l) => { seg += l.duration?.value || 0; metros += l.distance?.value || 0; }); });
      const leg = document.querySelector(".et-mapa-leg"); if (leg && metros) leg.insertAdjacentHTML("beforeend", '<b class="et-mapa-tot">Faltam ' + Math.round(metros / 1000) + " km · ~" + (seg >= 3600 ? Math.floor(seg / 3600) + " h " : "") + Math.round((seg % 3600) / 60) + " min</b>");
    } catch (_) {}
  }
  function pintarVoce() {
    const g = window.google?.maps; if (!g || !GPS.mapa || !GPS.pos) return;
    if (!GPS.marcador) GPS.marcador = new g.Marker({ map: GPS.mapa, zIndex: 99, title: "Você", icon: { path: g.SymbolPath.CIRCLE, scale: 8, fillColor: "#1a73e8", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 3 } });
    GPS.marcador.setPosition(GPS.pos);
  }
  // Enquanto uma rota que é sua está aberta (rota ou parada), o celular manda a posição a cada 20 s.
  function acompanharGps(rota) {
    const deveria = rota && rota.minha && rota.paradas.some((p) => p.status !== "entregue");
    if (!deveria) { pararGps(); return; }
    GPS.rota = rota.id;
    if (GPS.watch != null || !navigator.geolocation) return;
    GPS.watch = navigator.geolocation.watchPosition((p) => {
      GPS.pos = { lat: p.coords.latitude, lng: p.coords.longitude }; pintarVoce();
      if (Date.now() - GPS.ultimoEnvio < 20000 || !GPS.rota) return; GPS.ultimoEnvio = Date.now();
      sb.rpc("brindes_app_posicao", { p_rota: GPS.rota, p_lat: GPS.pos.lat, p_lng: GPS.pos.lng, p_precisao: p.coords.accuracy }).then(() => {}, () => {});
    }, () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  }
  function pararGps() { if (GPS.watch != null) { try { navigator.geolocation.clearWatch(GPS.watch); } catch (_) {} } GPS.watch = null; GPS.rota = null; }
  function telaParada(r, p) {
    $("etTitulo").textContent = p.nome;
    const [c, txt] = ST[p.status]; const tel = String(p.telefone || "").replace(/\D/g, "");
    const destino = p.lat != null ? p.lat + "," + p.lng : encodeURIComponent([p.endereco, p.numero, p.bairro, p.cidade].filter(Boolean).join(", "));
    $("etTela").innerHTML = '<article class="et-cartao"><span class="et-st ' + c + '">' + txt + "</span><h2>" + esc(p.nome + (p.outro_endereco ? " · outro endereço" : "")) + "</h2>" + (p.empresa_nome ? '<p class="et-sub">' + esc(p.empresa_nome) + "</p>" : "")
      + '<div class="et-end"><b>' + esc([p.endereco, p.numero].filter(Boolean).join(", ")) + "</b>" + (p.complemento ? "<span>" + esc(p.complemento) + "</span>" : "") + "<span>" + esc([p.bairro, p.cidade].filter(Boolean).join(", ")) + "</span>" + (p.referencia ? "<span>Referência: " + esc(p.referencia) + "</span>" : "") + "</div>"
      + '<div class="et-acoes"><a class="et-btn primario" href="https://www.google.com/maps/dir/?api=1&destination=' + destino + '&travelmode=driving" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8z"/></svg>Ir até lá</a>'
      + (tel ? '<a class="et-btn" href="tel:' + tel + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>Ligar</a><a class="et-btn" href="https://wa.me/55' + tel.replace(/^55/, "") + '" target="_blank" rel="noopener">WhatsApp</a>' : "") + "</div>"
      + '<dl class="et-info">' + (p.ausencia ? '<div class="destaque"><dt>Na ausência, entregar para</dt><dd>' + esc(p.ausencia) + "</dd></div>" : "") + (tel ? "<div><dt>Telefone</dt><dd>" + esc(fone(tel)) + "</dd></div>" : "") + (p.observacoes ? "<div><dt>Observações</dt><dd>" + esc(p.observacoes) + "</dd></div>" : "") + "</dl>"
      + '<div class="et-kit">' + (url(p.kit_foto) ? '<img src="' + esc(url(p.kit_foto)) + '" alt="">' : '<span class="et-kit-ic">🎁</span>') + "<div><small>Entregar</small><b>" + esc(p.kit || "Kit não definido") + "</b><span>" + p.quantidade + (p.quantidade === 1 ? " brinde" : " brindes") + "</span></div></div>"
      + (p.status === "entregue" ? '<div class="et-feito">' + (url(p.foto_path) ? '<img src="' + esc(url(p.foto_path)) + '" alt="Foto de quem recebeu">' : "") + "<p><b>Recebido por " + esc(p.recebido_por || "") + "</b><br>" + (p.entregue_em ? new Date(p.entregue_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "") + "</p></div>"
        : (p.status === "nao_entregue" ? '<p class="et-aviso">Tentativa anterior: ' + esc(p.motivo || "") + "</p>" : "") + '<div class="et-final"><button type="button" class="et-btn grande sucesso" data-entregar="' + p.id + '">Entregue · tirar a foto</button><button type="button" class="et-btn grande texto" data-nao="' + p.id + '">Não consegui entregar</button></div>')
      + "</article>";
  }

  /* ---------- Folha de baixo ---------- */
  function folha(titulo, html, montar) { $("etFolhaTit").textContent = titulo; $("etFolhaCorpo").innerHTML = html; $("etFolha").hidden = false; montar?.($("etFolhaCorpo")); }
  const fecharFolha = () => { $("etFolha").hidden = true; try { pararLeitor(); } catch (_) {} };
  $("etFolha").addEventListener("click", (e) => { if (e.target.closest("[data-fechar-folha]")) fecharFolha(); });
  async function comprimir(arquivo) {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Não foi possível abrir a foto.")); i.src = URL.createObjectURL(arquivo); });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return new Promise((res) => c.toBlob(res, "image/jpeg", 0.85));
  }
  const posicao = () => new Promise((res) => { if (!navigator.geolocation) return res(null); navigator.geolocation.getCurrentPosition((p) => res(p.coords), () => res(null), { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }); });
  function folhaEntregar(p) {
    let arquivo = null;
    folha("Entregar para " + p.nome,
      '<label class="et-foto" id="etFotoArea"><input type="file" accept="image/*" capture="environment" id="etFoto" hidden><span id="etFotoPrev"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/></svg><b>Tirar a foto de quem recebeu</b><small>Obrigatória</small></span></label>'
      + '<label class="et-campo">Nome de quem recebeu<input type="text" id="etRecebido" value="" autocomplete="off" placeholder="Digite o nome de quem recebeu"></label><p class="et-dica">Pergunte e escreva o nome de quem pegou o brinde (pode ser o porteiro ou um familiar).</p><p class="et-erro" id="etErro"></p><button type="button" class="et-btn grande sucesso" id="etConfirmar">Confirmar entrega</button>',
      (corpo) => {
        corpo.querySelector("#etFoto").addEventListener("change", (e) => { const f = e.target.files?.[0]; if (!f) return; arquivo = f; corpo.querySelector("#etFotoPrev").innerHTML = '<img src="' + URL.createObjectURL(f) + '" alt=""><small>Toque para tirar outra</small>'; });
        corpo.querySelector("#etConfirmar").addEventListener("click", async (e) => {
          const erro = (m) => { corpo.querySelector("#etErro").textContent = m; };
          const nome = corpo.querySelector("#etRecebido").value.trim();
          if (!arquivo) return erro("Tire a foto de quem recebeu."); if (nome.length < 2) return erro("Escreva o nome de quem recebeu.");
          const b = e.currentTarget; b.disabled = true; b.textContent = "Enviando…";
          try {
            const [blob, pos] = await Promise.all([comprimir(arquivo), posicao()]);
            const path = S.empresa + "/entregas/" + crypto.randomUUID() + ".jpg";
            const up = await sb.storage.from("brindes").upload(path, blob, { contentType: "image/jpeg" }); if (up.error) throw new Error(up.error.message);
            await rpc("brindes_app_entregar", { p_pessoa: p.id, p_recebido_por: nome, p_foto_path: path, p_lat: pos?.latitude ?? null, p_lng: pos?.longitude ?? null });
            fecharFolha(); await carregar(); history.back(); sinal("ok", "Entrega confirmada 🎁");
          } catch (err) { b.disabled = false; b.textContent = "Confirmar entrega"; erro(err.message); }
        });
      });
  }
  function folhaNao(p) {
    const motivos = ["Ninguém para receber", "Endereço não encontrado", "Pessoa pediu outro dia", "Não deu tempo na rota"];
    folha("Não consegui entregar", '<div class="et-motivos">' + motivos.map((m) => '<button type="button" data-m="' + esc(m) + '">' + esc(m) + "</button>").join("") + '</div><label class="et-campo">Motivo<textarea id="etMotivo" rows="3"></textarea></label><p class="et-erro" id="etErro"></p><button type="button" class="et-btn grande perigo" id="etSalvarNao">Registrar</button>',
      (corpo) => {
        corpo.addEventListener("click", (e) => { const b = e.target.closest("[data-m]"); if (b) corpo.querySelector("#etMotivo").value = b.dataset.m; });
        corpo.querySelector("#etSalvarNao").addEventListener("click", async () => {
          const m = corpo.querySelector("#etMotivo").value.trim(); if (m.length < 3) { corpo.querySelector("#etErro").textContent = "Escreva o motivo."; return; }
          try { await rpc("brindes_app_nao_entregue", { p_pessoa: p.id, p_motivo: m }); fecharFolha(); await carregar(); history.back(); sinal("aviso", "Registrado. A Logística vai reagendar."); } catch (err) { corpo.querySelector("#etErro").textContent = err.message; }
        });
      });
  }
  $("etTela").addEventListener("click", async (e) => {
    const t = e.target;
    if (t.closest("[data-ler-qr]")) return folhaQr();
    const r = t.closest("[data-rota]"); if (r) return ir({ rota: r.dataset.rota });
    const p = t.closest("[data-parada]"); if (p) return ir({ rota: hashDe().rota, parada: p.dataset.parada });
    const achar = (id) => { for (const ro of S.rotas) { const x = ro.paradas.find((y) => y.id === id); if (x) return x; } return null; };
    const en = t.closest("[data-entregar]"); if (en) return folhaEntregar(achar(en.dataset.entregar));
    const na = t.closest("[data-nao]"); if (na) return folhaNao(achar(na.dataset.nao));
    const sa = t.closest("[data-saiu]"); if (sa) { try { await rpc("brindes_app_saiu", { p_rota: sa.dataset.saiu }); await carregar(); render(); sinal("ok", "Boa entrega! A Logística vê que você saiu."); } catch (err) { mensagemErro(err); } }
  });
  (async () => {
    try {
      if (!(await entrar())) return; await carregar();
      const pelaUrl = new URLSearchParams(location.search).get("rota");
      if (pelaUrl) { history.replaceState(null, "", location.pathname + location.hash); await assumirRota("?rota=" + pelaUrl); if (!hashDe().rota) render(); return; }
      render();
    }
    catch (e) { $("etTela").innerHTML = '<div class="et-vazio"><h2>Não foi possível abrir</h2><p>' + esc(e.message) + "</p></div>"; }
    finally { window.AppCarregamento?.pronto(); }
  })();
})();
