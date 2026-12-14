/* Rota de entregas de brindes para entregador terceirizado, sem login (dez/2026).
   Aberta pelo QR da rota: rota.html?t=<link_token>. Telas: identificação (nome e telefone, uma vez) → a rota (mapa do
   Google, o que levar, paradas) → a parada (GPS, ligar, entregar com foto ou registrar que não conseguiu).
   Enquanto a página está aberta e faltam entregas, manda a posição a cada 20 s (a Chiavari acompanha em Brindes › Entregas). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const sb = window.supabaseClient;
  const TOKEN = new URLSearchParams(location.search).get("t") || "";
  const CHAVE_QUEM = "brindes_rota_quem:" + TOKEN.slice(0, 16);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fone = (t) => { const d = String(t || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, ""); if (d.length === 11) return "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7); if (d.length === 10) return "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6); return t || ""; };
  const dataCurta = (d) => d ? new Date(d + "T12:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }) : "";
  const ST = { pendente: ["pend", "A entregar"], em_rota: ["rota", "A caminho"], entregue: ["ok", "Entregue"], nao_entregue: ["nao", "Não entregue"] };
  const COR = { pendente: "#9aa3ad", em_rota: "#2a78d6", entregue: "#1f9d63", nao_entregue: "#d24a43" };
  let R = null; // a rota

  function sinal(tipo, texto) { const s = $("etSinal"); s.className = "et-sinal " + tipo; s.textContent = texto; s.hidden = false; clearTimeout(sinal.t); sinal.t = setTimeout(() => { s.hidden = true; }, 2800); }
  async function rpc(nome, args) { const { data, error } = await sb.rpc(nome, { p_token: TOKEN, ...args }); if (error) throw new Error(error.message); return data; }
  function quem() { try { return JSON.parse(localStorage.getItem(CHAVE_QUEM) || "null"); } catch (_) { return null; } }
  const fotos = new Map(); // foto do kit → link assinado (o bucket é privado; a regra deixa ver só fotos de kits)
  async function carregar() {
    R = await rpc("brindes_rota_pub");
    const faltam = [...new Set(R.paradas.map((p) => p.kit_foto).filter((x) => x && !fotos.has(x)))];
    if (faltam.length) { try { const { data } = await sb.storage.from("brindes").createSignedUrls(faltam, 3600 * 12); (data || []).forEach((x) => x.signedUrl && fotos.set(x.path, x.signedUrl)); } catch (_) {} }
  }
  const fotoKit = (path, cls) => (path && fotos.get(path) ? '<img class="' + (cls || "") + '" src="' + esc(fotos.get(path)) + '" alt="">' : '<span class="et-kit-ic">🎁</span>');

  const hashDe = () => Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  function ir(h) { history.pushState(null, "", location.pathname + location.search + "#" + new URLSearchParams(h).toString()); render(); }
  window.addEventListener("popstate", render);
  $("etVoltar").addEventListener("click", () => { if (location.hash.length > 1) history.back(); });
  $("etAtualizar").addEventListener("click", async () => { try { await carregar(); render(); sinal("ok", "Atualizado"); } catch (e) { sinal("erro", e.message); } });

  function render() {
    if (!R) return;
    let eu = quem();
    // A rota ficou sem entregador (a Chiavari limpou) ou outra pessoa se identificou: pede nome e telefone de novo.
    if (eu?.nome && (R.entregador || "") !== eu.nome) { try { localStorage.removeItem(CHAVE_QUEM); } catch (_) {} eu = null; }
    if (!eu?.nome) return telaQuem();
    const p = R.paradas.find((x) => x.id === hashDe().parada);
    $("etVoltar").style.visibility = p ? "visible" : "hidden";
    acompanharGps();
    if (p) return telaParada(p);
    telaRota();
  }

  /* ---------- Quem vai entregar ---------- */
  function telaQuem() {
    $("etVoltar").style.visibility = "hidden"; $("etTitulo").textContent = R.nome;
    $("etTela").innerHTML = '<article class="et-cartao et-quem"><p class="et-sub">' + esc(R.empresa || "") + '</p><h2>Rota de entregas · ' + esc(R.nome) + "</h2>"
      + "<p>Antes de começar, diga quem vai fazer as entregas. A Chiavari acompanha a rota por aqui.</p>"
      + '<label class="et-campo">Seu nome completo<input type="text" id="etQuemNome" autocomplete="name"></label>'
      + '<label class="et-campo">Seu telefone (WhatsApp)<input type="tel" id="etQuemTel" inputmode="tel" autocomplete="tel" placeholder="(24) 99999-9999"></label>'
      + '<p class="et-erro" id="etErro"></p><button type="button" class="et-btn grande primario" id="etComecar">Começar</button></article>';
    $("etComecar").addEventListener("click", async (e) => {
      const nome = $("etQuemNome").value.trim(), tel = $("etQuemTel").value.trim(); const b = e.currentTarget;
      b.disabled = true;
      try { await rpc("brindes_rota_pub_identificar", { p_nome: nome, p_telefone: tel }); localStorage.setItem(CHAVE_QUEM, JSON.stringify({ nome, tel })); await carregar(); render(); }
      catch (err) { $("etErro").textContent = err.message; b.disabled = false; }
    });
  }

  /* ---------- Navegação própria (rota-nav.js) ---------- */
  function proxima() { const ab = R.paradas.filter((p) => p.lat != null && p.status !== "entregue"); return ab.find((p) => p.status !== "nao_entregue") || ab[0] || null; }
  const endLinha = (p) => [[p.endereco, p.numero].filter(Boolean).join(", "), p.complemento, p.bairro].filter(Boolean).join(" · ");
  function navegar(p) {
    if (!p || p.lat == null) { sinal("erro", "Esta parada não tem a localização no mapa. Use o Google Maps."); return; }
    window.RotaNav.iniciar({ destino: { lat: p.lat, lng: p.lng }, nome: p.nome, endereco: endLinha(p),
      aoChegar: (oque) => { if (hashDe().parada !== p.id) ir({ parada: p.id }); else render(); if (oque === "entregar") folhaEntregar(p); },
      aoSair: () => render() });
  }

  /* ---------- A rota ---------- */
  function levarHtml() {
    const m = new Map(); R.paradas.filter((p) => p.status !== "entregue").forEach((p) => { const k = p.kit || "Brinde não definido"; const x = m.get(k) || { n: 0, foto: p.kit_foto }; x.n += p.quantidade || 1; m.set(k, x); });
    if (!m.size) return "";
    return '<div class="et-levar"><small>Levar</small><ul>' + [...m.entries()].map(([k, x]) => "<li>" + fotoKit(x.foto) + "<b>" + x.n + "×</b><span>" + esc(k) + "</span></li>").join("") + "</ul></div>";
  }
  function telaRota() {
    $("etTitulo").textContent = R.nome;
    const t = R.paradas.length, e = R.paradas.filter((p) => p.status === "entregue").length;
    const pend = R.paradas.some((p) => p.status === "pendente" || p.status === "nao_entregue");
    const eu = quem();
    $("etTela").innerHTML = '<div class="et-mapa-caixa"><div id="etMapa" class="et-mapa"></div><p class="et-mapa-leg"><span><i class="gps"></i>Você</span><span><i class="pend"></i>A entregar</span><span><i class="ok"></i>Entregue</span><span><i class="galpao"></i>Galpão</span></p></div>'
      + '<section class="et-resumo"><div><small>' + esc([dataCurta(R.data), "Entregador: " + (eu?.nome || "")].filter(Boolean).join(" · ")) + "</small><b>" + e + " de " + t + ' entregues</b></div><i class="et-barra grande"><em style="width:' + (t ? (e / t) * 100 : 0) + '%"></em></i>'
      + (R.observacoes ? '<p class="et-obs">' + esc(R.observacoes) + "</p>" : "") + levarHtml()
      + (proxima() ? '<button type="button" class="et-btn grande primario et-navegar" data-navegar="' + proxima().id + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l7 19-7-4-7 4z"/></svg><span>Navegar até a próxima entrega<small>' + esc(proxima().nome) + "</small></span></button>" : "")
      + '<div class="et-resumo-acoes">'
      + (pend ? '<button type="button" class="et-btn" data-saiu>Saí para as entregas</button>' : "") + '<button type="button" class="et-btn texto" data-trocar-quem>Não sou ' + esc((eu?.nome || "").split(" ")[0]) + "</button></div></section>"
      + '<ol class="et-paradas">' + R.paradas.map((p, i) => { const [c, txt] = ST[p.status] || ST.pendente; return '<li><button type="button" class="et-parada ' + p.status + '" data-parada="' + p.id + '"><span class="et-n">' + (p.status === "entregue" ? "✓" : i + 1) + '</span><span class="et-parada-txt"><b>' + esc(p.nome + (p.outro_endereco ? " · outro endereço" : "")) + (p.quantidade > 1 ? " · " + p.quantidade + " brindes" : "") + "</b><small>" + esc([p.endereco, p.numero, p.complemento].filter(Boolean).join(", ")) + "</small><small>" + esc([p.bairro, p.cidade].filter(Boolean).join(", ")) + '</small></span><span class="et-st ' + c + '">' + txt + "</span></button></li>"; }).join("") + "</ol>";
    desenharMapa();
  }

  /* ---------- Mapa (Google) e posição ---------- */
  const GPS = { watch: null, ultimoEnvio: 0, pos: null, marcador: null, mapa: null };
  const caminhos = new Map();
  async function desenharMapa() {
    const el = $("etMapa"); if (!el) return;
    try { if (!window.google?.maps?.Map) await window.carregarGooglePlaces(); } catch (_) { el.innerHTML = '<p class="et-mapa-erro">Mapa indisponível agora. Use "Navegar no Google Maps".</p>'; return; }
    const galpao = await window.BrindesGalpao?.deEndereco(R.galpao, R.empresa_id);
    if ($("etMapa") !== el) return;
    const g = window.google.maps;
    const mapa = new g.Map(el, { center: galpao || { lat: -22.39, lng: -43.13 }, zoom: 11, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, gestureHandling: "greedy", styles: [{ featureType: "poi", stylers: [{ visibility: "off" }] }, { featureType: "transit", stylers: [{ visibility: "off" }] }] });
    GPS.mapa = mapa; GPS.marcador = null;
    const lim = new g.LatLngBounds(); const info = new g.InfoWindow();
    if (galpao) { new g.Marker({ position: galpao, map: mapa, title: "Galpão", icon: { path: g.SymbolPath.CIRCLE, scale: 7, fillColor: "#5a5a55", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 } }); lim.extend(galpao); }
    R.paradas.forEach((p, i) => {
      if (p.lat == null) return;
      const m = new g.Marker({ position: { lat: p.lat, lng: p.lng }, map: mapa, title: p.nome, zIndex: p.status === "entregue" ? 1 : 10,
        label: { text: p.status === "entregue" ? "✓" : String(i + 1), color: "#fff", fontSize: "12px", fontWeight: "700" },
        icon: { path: g.SymbolPath.CIRCLE, scale: 12, fillColor: COR[p.status] || COR.pendente, fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 } });
      m.addListener("click", () => { info.setContent('<div style="font:13px Manrope,sans-serif;min-width:150px"><b>' + esc(p.nome) + "</b><br>" + esc([p.endereco, p.numero].filter(Boolean).join(", ")) + '<br><a href="#" data-ir-parada="' + p.id + '">Abrir a parada</a></div>'); info.open(mapa, m); });
      lim.extend({ lat: p.lat, lng: p.lng });
    });
    g.event.addListener(info, "domready", () => { document.querySelectorAll("[data-ir-parada]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); ir({ parada: a.dataset.irParada }); })); });
    if (GPS.pos) { pintarVoce(); lim.extend(GPS.pos); }
    if (!lim.isEmpty()) mapa.fitBounds(lim, 36);
    const faltam = R.paradas.filter((p) => p.lat != null && p.status !== "entregue").map((p) => ({ lat: p.lat, lng: p.lng }));
    const inicio = GPS.pos || galpao; if (!inicio || !faltam.length) return;
    const pontos = [inicio, ...faltam]; const chave = faltam.map((p) => p.lat + "," + p.lng).join(";") + "|" + (GPS.pos ? "gps" : "galpao");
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
  function acompanharGps() {
    if (!R.paradas.some((p) => p.status !== "entregue")) { if (GPS.watch != null) { navigator.geolocation.clearWatch(GPS.watch); GPS.watch = null; } return; }
    if (GPS.watch != null || !navigator.geolocation) return;
    GPS.watch = navigator.geolocation.watchPosition((p) => {
      GPS.pos = { lat: p.coords.latitude, lng: p.coords.longitude }; pintarVoce();
      if (Date.now() - GPS.ultimoEnvio < 20000) return; GPS.ultimoEnvio = Date.now();
      rpc("brindes_rota_pub_posicao", { p_lat: GPS.pos.lat, p_lng: GPS.pos.lng, p_precisao: p.coords.accuracy }).catch(() => {});
    }, () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  }

  /* ---------- A parada ---------- */
  function telaParada(p) {
    $("etTitulo").textContent = p.nome;
    const [c, txt] = ST[p.status] || ST.pendente; const tel = String(p.telefone || "").replace(/\D/g, "");
    $("etTela").innerHTML = '<article class="et-cartao"><span class="et-st ' + c + '">' + txt + "</span><h2>" + esc(p.nome + (p.outro_endereco ? " · outro endereço" : "")) + "</h2>" + (p.empresa_nome ? '<p class="et-sub">' + esc(p.empresa_nome) + "</p>" : "")
      + '<div class="et-end"><b>' + esc([p.endereco, p.numero].filter(Boolean).join(", ")) + "</b>" + (p.complemento ? "<span>" + esc(p.complemento) + "</span>" : "") + "<span>" + esc([p.bairro, p.cidade].filter(Boolean).join(", ")) + "</span>" + (p.referencia ? "<span>Referência: " + esc(p.referencia) + "</span>" : "") + "</div>"
      + (p.status !== "entregue" && p.lat != null ? '<button type="button" class="et-btn grande primario et-navegar" data-navegar="' + p.id + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l7 19-7-4-7 4z"/></svg><span>Navegar até aqui</span></button>' : "")
      + '<div class="et-acoes">'
      + (tel ? '<a class="et-btn" href="tel:' + tel + '">Ligar</a><a class="et-btn" href="https://wa.me/55' + tel.replace(/^55/, "") + '" target="_blank" rel="noopener">WhatsApp</a>' : "") + "</div>"
      + '<dl class="et-info">' + (p.ausencia ? '<div class="destaque"><dt>Na ausência, entregar para</dt><dd>' + esc(p.ausencia) + "</dd></div>" : "") + (tel ? "<div><dt>Telefone</dt><dd>" + esc(fone(tel)) + "</dd></div>" : "") + "</dl>"
      + '<div class="et-kit">' + fotoKit(p.kit_foto) + '<div><small>Entregar</small><b>' + esc(p.kit || "Brinde não definido") + "</b><span>" + p.quantidade + (p.quantidade === 1 ? " brinde" : " brindes") + "</span></div></div>"
      + (p.status === "entregue" ? '<div class="et-feito"><p><b>Recebido por ' + esc(p.recebido_por || "") + "</b><br>" + (p.entregue_em ? new Date(p.entregue_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "") + "</p></div>"
        : (p.status === "nao_entregue" ? '<p class="et-aviso">Tentativa anterior: ' + esc(p.motivo || "") + "</p>" : "") + '<div class="et-final"><button type="button" class="et-btn grande sucesso" data-entregar="' + p.id + '">Entregue · tirar a foto</button><button type="button" class="et-btn grande texto" data-nao="' + p.id + '">Não consegui entregar</button></div>')
      + "</article>";
  }

  /* ---------- Folha de baixo ---------- */
  function folha(titulo, html, montar) { $("etFolhaTit").textContent = titulo; $("etFolhaCorpo").innerHTML = html; $("etFolha").hidden = false; montar?.($("etFolhaCorpo")); }
  const fecharFolha = () => { $("etFolha").hidden = true; };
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
      '<label class="et-foto"><input type="file" accept="image/*" capture="environment" id="etFoto" hidden><span id="etFotoPrev"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/></svg><b>Tirar a foto de quem recebeu</b><small>Obrigatória</small></span></label>'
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
            const path = R.empresa_id + "/entregas-rota/" + TOKEN + "/" + crypto.randomUUID() + ".jpg";
            const up = await sb.storage.from("brindes").upload(path, blob, { contentType: "image/jpeg" }); if (up.error) throw new Error("Não foi possível enviar a foto. Confira a internet e tente de novo.");
            await rpc("brindes_rota_pub_entregar", { p_pessoa: p.id, p_quem: quem()?.nome || "", p_recebido_por: nome, p_foto_path: path, p_lat: pos?.latitude ?? null, p_lng: pos?.longitude ?? null });
            fecharFolha(); await carregar(); history.back(); sinal("ok", "Entrega confirmada 🎁"); setTimeout(oferecerProxima, 400);
          } catch (err) { b.disabled = false; b.textContent = "Confirmar entrega"; erro(err.message); }
        });
      });
  }
  function oferecerProxima() {
    const p = proxima();
    if (!p) { folha("Rota concluída 🎉", '<p class="et-dica">Todas as entregas desta rota foram registradas. Obrigado!</p><button type="button" class="et-btn grande" data-fechar-folha>Fechar</button>'); return; }
    folha("Próxima entrega", '<div class="et-prox"><b>' + esc(p.nome) + "</b><span>" + esc(endLinha(p)) + '</span></div><button type="button" class="et-btn grande primario" id="etNavProx">Navegar até lá</button><button type="button" class="et-btn texto" data-fechar-folha>Agora não</button>',
      (corpo) => corpo.querySelector("#etNavProx").addEventListener("click", () => { fecharFolha(); navegar(p); }));
  }
  function folhaNao(p) {
    const motivos = ["Ninguém para receber", "Endereço não encontrado", "Pessoa pediu outro dia", "Não deu tempo na rota"];
    folha("Não consegui entregar", '<div class="et-motivos">' + motivos.map((m) => '<button type="button" data-m="' + esc(m) + '">' + esc(m) + "</button>").join("") + '</div><label class="et-campo">Motivo<textarea id="etMotivo" rows="3"></textarea></label><p class="et-erro" id="etErro"></p><button type="button" class="et-btn grande perigo" id="etSalvarNao">Registrar</button>',
      (corpo) => {
        corpo.addEventListener("click", (e) => { const b = e.target.closest("[data-m]"); if (b) corpo.querySelector("#etMotivo").value = b.dataset.m; });
        corpo.querySelector("#etSalvarNao").addEventListener("click", async () => {
          const m = corpo.querySelector("#etMotivo").value.trim(); if (m.length < 3) { corpo.querySelector("#etErro").textContent = "Escreva o motivo."; return; }
          try { await rpc("brindes_rota_pub_nao_entregue", { p_pessoa: p.id, p_quem: quem()?.nome || "", p_motivo: m }); fecharFolha(); await carregar(); history.back(); sinal("aviso", "Registrado. A Chiavari vai reagendar."); setTimeout(oferecerProxima, 400); }
          catch (err) { corpo.querySelector("#etErro").textContent = err.message; }
        });
      });
  }
  $("etTela").addEventListener("click", async (e) => {
    const t = e.target;
    const nv = t.closest("[data-navegar]"); if (nv) return navegar(R.paradas.find((x) => x.id === nv.dataset.navegar));
    const pa = t.closest("[data-parada]"); if (pa) return ir({ parada: pa.dataset.parada });
    const achar = (id) => R.paradas.find((x) => x.id === id);
    const en = t.closest("[data-entregar]"); if (en) return folhaEntregar(achar(en.dataset.entregar));
    const na = t.closest("[data-nao]"); if (na) return folhaNao(achar(na.dataset.nao));
    if (t.closest("[data-trocar-quem]")) { localStorage.removeItem(CHAVE_QUEM); return render(); }
    if (t.closest("[data-saiu]")) { try { await rpc("brindes_rota_pub_saiu"); await carregar(); render(); sinal("ok", "Boa entrega! A Chiavari vê que você saiu."); } catch (err) { sinal("erro", err.message); } }
  });
  // Volta para a aba: confere de novo (a Chiavari pode ter mudado a rota).
  document.addEventListener("visibilitychange", async () => { if (!document.hidden && R && $("etFolha").hidden) { try { await carregar(); render(); } catch (_) {} } });

  (async () => {
    if (!TOKEN) { $("etTela").innerHTML = '<div class="et-vazio"><h2>Link incompleto</h2><p>Leia de novo o QR Code da rota.</p></div>'; return; }
    try { await carregar(); render(); }
    catch (e) { $("etTela").innerHTML = '<div class="et-vazio"><h2>Não foi possível abrir a rota</h2><p>' + esc(e.message) + "</p></div>"; }
  })();
})();
