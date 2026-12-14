/* Navegação própria da rota de brindes (dez/2026), adaptada do App do Motorista (Uber/motorista.html).
   Sem saída para o Google Maps ou o Waze (a Chiavari precisa da posição dele o tempo todo).
   Mapa seguindo o entregador, instrução da próxima manobra com seta e voz, recálculo quando sai do caminho,
   tempo e distância até a parada. Ao chegar (< 50 m), mostra a parada com "Entregue · tirar a foto".
   window.RotaNav.iniciar({ destino:{lat,lng}, nome, endereco, aoChegar(), aoSair() }) · window.RotaNav.parar() */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const SETAS = {
    esquerda: '<svg viewBox="0 0 48 48"><path d="M30 40V22a6 6 0 0 0-6-6H10"/><path d="M17 8l-8 8 8 8"/></svg>',
    direita: '<svg viewBox="0 0 48 48"><path d="M18 40V22a6 6 0 0 1 6-6h14"/><path d="M31 8l8 8-8 8"/></svg>',
    levesEsquerda: '<svg viewBox="0 0 48 48"><path d="M28 42V26L16 12"/><path d="M14 22V10h12"/></svg>',
    levesDireita: '<svg viewBox="0 0 48 48"><path d="M20 42V26l12-14"/><path d="M34 22V10H22"/></svg>',
    retorno: '<svg viewBox="0 0 48 48"><path d="M32 42V18a8 8 0 0 0-16 0v10"/><path d="M9 21l7 8 7-8"/></svg>',
    rotatoria: '<svg viewBox="0 0 48 48"><circle cx="24" cy="22" r="8"/><path d="M24 42V30M30 16l8-8M30 8h8v8"/></svg>',
    reto: '<svg viewBox="0 0 48 48"><path d="M24 42V8M14 18L24 8l10 10"/></svg>',
    chegada: '<svg viewBox="0 0 48 48"><path d="M12 44V6"/><path d="M12 8h24l-5 8 5 8H12"/></svg>',
  };
  const SOM = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/></svg>';
  const MUDO = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
  const n = { ativo: false, op: null, mapa: null, passos: [], i: 0, leg: null, caminho: [], linhas: [], carro: null, fim: null, watch: null,
    seguir: true, fora: 0, ultimoRecalculo: 0, falado: {}, voz: true, trava: null, ultimaPos: null, rumo: 0, chegou: false };

  function montar() {
    if ($("rnTela")) return;
    const d = document.createElement("div"); d.id = "rnTela"; d.className = "rn-tela"; d.hidden = true;
    d.innerHTML = '<div id="rnMapa" class="rn-mapa"></div>'
      + '<div class="rn-topo"><div class="rn-manobra"><span class="rn-ico" id="rnIco"></span><div><strong id="rnDist">—</strong><span id="rnTexto">Procurando sua localização…</span></div></div><div class="rn-depois" id="rnDepois"></div><div class="rn-aviso" id="rnAviso"></div></div>'
      + '<div class="rn-lateral"><button type="button" class="rn-recentrar" id="rnRecentrar" hidden>Seguir</button><button type="button" id="rnSom" aria-label="Ligar ou desligar a voz"></button></div>'
      + '<div class="rn-baixo" id="rnBaixo"><button type="button" class="rn-sair" id="rnSair" aria-label="Encerrar navegação"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button><div class="rn-eta"><strong id="rnTempo">—</strong><span id="rnResto">—</span><small id="rnPara"></small></div><span class="rn-espaco" aria-hidden="true"></span></div>'
      + '<div class="rn-chegada" id="rnChegada" hidden><small>Você chegou</small><h2 id="rnChegadaNome"></h2><p id="rnChegadaEnd"></p><button type="button" class="et-btn grande sucesso" id="rnEntregar">Entregue · tirar a foto</button><button type="button" class="et-btn" id="rnVerParada">Ver a parada (ligar, observações)</button><button type="button" class="et-btn texto" id="rnContinuar">Ainda não cheguei · continuar navegando</button></div>';
    document.body.appendChild(d);
    $("rnSair").addEventListener("click", () => sair());
    $("rnRecentrar").addEventListener("click", recentrar);
    $("rnSom").addEventListener("click", () => { n.voz = !n.voz; pintarSom(); if (!n.voz) calar(); else falar("Voz ligada"); });
    $("rnEntregar").addEventListener("click", () => { const op = n.op; parar(); op?.aoChegar?.("entregar"); });
    $("rnVerParada").addEventListener("click", () => { const op = n.op; parar(); op?.aoChegar?.("parada"); });
    $("rnContinuar").addEventListener("click", () => { $("rnChegada").hidden = true; $("rnBaixo").hidden = false; n.chegou = false; n.ignorarChegadaAte = Date.now() + 60000; });
  }
  const pintarSom = () => { $("rnSom").innerHTML = n.voz ? SOM : MUDO; $("rnSom").classList.toggle("ativo", n.voz); };
  const LL = (p) => (p instanceof google.maps.LatLng ? p : new google.maps.LatLng(p));
  function distancia(a, b) {
    const g = google.maps.geometry?.spherical; if (g) return g.computeDistanceBetween(LL(a), LL(b));
    const A = LL(a), B = LL(b), R = 6371000, dLa = (B.lat() - A.lat()) * Math.PI / 180, dLo = (B.lng() - A.lng()) * Math.PI / 180;
    const x = Math.sin(dLa / 2) ** 2 + Math.cos(A.lat() * Math.PI / 180) * Math.cos(B.lat() * Math.PI / 180) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x));
  }
  function naLinha(pos, caminho, tol) { const poly = google.maps.geometry?.poly; if (poly) return poly.isLocationOnEdge(pos, new google.maps.Polyline({ path: caminho }), tol); return caminho.some((p) => distancia(pos, p) < 70); }
  function textoLimpo(html) { const d = document.createElement("div"); d.innerHTML = String(html || "").replace(/<div[^>]*>/g, " · ").replace(/<\/div>/g, ""); return d.textContent.replace(/\s+/g, " ").replace(/^ · /, "").trim(); }
  function seta(m) {
    m = String(m || "");
    if (/uturn/.test(m)) return SETAS.retorno; if (/roundabout/.test(m)) return SETAS.rotatoria;
    if (/slight-left|fork-left|ramp-left|keep-left/.test(m)) return SETAS.levesEsquerda;
    if (/slight-right|fork-right|ramp-right|keep-right|merge/.test(m)) return SETAS.levesDireita;
    if (/left/.test(m)) return SETAS.esquerda; if (/right/.test(m)) return SETAS.direita; return SETAS.reto;
  }
  function metros(m) { if (m >= 1000) return (m / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " km"; if (m >= 100) return Math.round(m / 50) * 50 + " m"; return Math.max(10, Math.round(m / 10) * 10) + " m"; }
  function falar(t) { if (!n.voz || !("speechSynthesis" in window)) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = "pt-BR"; u.rate = 1.02; speechSynthesis.speak(u); } catch (_) {} }
  function calar() { try { speechSynthesis.cancel(); } catch (_) {} }

  async function iniciar(op) {
    montar(); parar(true);
    n.op = op; n.ativo = true; n.falado = {}; n.i = 0; n.seguir = true; n.chegou = false; n.fora = 0; n.ignorarChegadaAte = 0;
    const tela = $("rnTela"); tela.hidden = false; document.body.classList.add("rn-navegando");
    $("rnChegada").hidden = true; $("rnBaixo").hidden = false; $("rnRecentrar").hidden = true;
    $("rnIco").innerHTML = SETAS.reto; $("rnDist").textContent = ""; $("rnTexto").textContent = "Procurando sua localização…"; $("rnDepois").innerHTML = ""; $("rnAviso").textContent = "";
    $("rnPara").textContent = "Até " + (op.nome || "a parada"); pintarSom();
    try { if ("wakeLock" in navigator) n.trava = await navigator.wakeLock.request("screen"); } catch (_) {}
    try { if (!window.google?.maps?.Map) await window.carregarGooglePlaces(); } catch (_) { $("rnAviso").textContent = "O mapa não carregou. Confira a internet e toque em × e depois em Navegar de novo."; return; }
    const g = google.maps;
    n.mapa = new g.Map($("rnMapa"), { center: op.destino, zoom: 15, disableDefaultUI: true, gestureHandling: "greedy", clickableIcons: false,
      styles: [{ featureType: "poi", stylers: [{ visibility: "off" }] }, { featureType: "transit", stylers: [{ visibility: "off" }] }] });
    n.mapa.addListener("dragstart", () => { if (n.ativo) { n.seguir = false; $("rnRecentrar").hidden = false; } });
    n.fim = new g.Marker({ map: n.mapa, position: op.destino, zIndex: 5, icon: { path: g.SymbolPath.CIRCLE, scale: 11, fillColor: "#d24a43", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 3 } });
    if (!navigator.geolocation) { $("rnAviso").textContent = "Este celular não informa a localização. Ligue a localização (GPS) e tente de novo."; return; }
    navigator.geolocation.getCurrentPosition((p) => {
      if (!n.ativo) return;
      calcular({ lat: p.coords.latitude, lng: p.coords.longitude }, (ok) => { if (!ok) return; posicao(p); n.watch = navigator.geolocation.watchPosition(posicao, () => { $("rnAviso").textContent = "Sinal de GPS fraco…"; }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }); const p0 = n.passos[0]; falar("Vamos até " + (op.nome || "a parada") + ". " + (p0 ? p0.texto : "")); });
    }, (e) => { $("rnAviso").textContent = e && e.code === 1 ? "Libere a localização para este site nas configurações do navegador e tente de novo." : "Não foi possível pegar a localização."; },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 });
  }
  function calcular(origem, pronto) {
    const g = google.maps;
    new g.DirectionsService().route({ origin: origem, destination: n.op.destino, travelMode: g.TravelMode.DRIVING, region: "br", language: "pt-BR" }, (res, s) => {
      if (!n.ativo) return;
      if (s !== "OK") { $("rnAviso").textContent = "Não foi possível traçar o caminho até lá. Confira a internet e tente de novo."; pronto(false); return; }
      n.leg = res.routes[0].legs[0];
      n.passos = n.leg.steps.map((p) => ({ texto: textoLimpo(p.instructions), manobra: p.maneuver || "", dist: p.distance.value, fim: p.end_location, caminho: p.path }));
      n.caminho = res.routes[0].overview_path;
      n.linhas.forEach((l) => l.setMap(null));
      n.linhas = [new g.Polyline({ path: n.caminho, map: n.mapa, strokeColor: "#0b3a7a", strokeWeight: 11, zIndex: 1 }), new g.Polyline({ path: n.caminho, map: n.mapa, strokeColor: "#2a78d6", strokeWeight: 7, zIndex: 2 })];
      n.mapa.fitBounds(res.routes[0].bounds, { top: 170, bottom: 120, left: 40, right: 40 });
      resumo(n.leg.distance.value, n.leg.duration.value); pronto(true);
    });
  }
  function iconeCarro(rumo) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" fill="rgba(26,115,232,.18)"/><g transform="rotate(' + Math.round(rumo || 0) + ' 22 22)"><path d="M22 8 L32 33 L22 27 L12 33 Z" fill="#1a73e8" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></g></svg>';
    return { url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg), anchor: new google.maps.Point(22, 22), scaledSize: new google.maps.Size(44, 44) };
  }
  function posicao(p) {
    if (!n.ativo || !n.leg) return;
    $("rnAviso").textContent = "";
    const pos = new google.maps.LatLng(p.coords.latitude, p.coords.longitude);
    if (n.ultimaPos && distancia(n.ultimaPos, pos) > 3) n.rumo = google.maps.geometry?.spherical ? google.maps.geometry.spherical.computeHeading(n.ultimaPos, pos) : n.rumo;
    else if (typeof p.coords.heading === "number" && !isNaN(p.coords.heading)) n.rumo = p.coords.heading;
    n.ultimaPos = pos;
    if (!n.carro) n.carro = new google.maps.Marker({ map: n.mapa, zIndex: 10 });
    n.carro.setPosition(pos); n.carro.setIcon(iconeCarro(n.rumo));
    if (n.seguir) { n.mapa.panTo(pos); if (n.mapa.getZoom() < 16) n.mapa.setZoom(17); }
    if (!n.chegou && Date.now() > (n.ignorarChegadaAte || 0) && distancia(pos, n.op.destino) < 50) return chegou();
    const naRota = naLinha(pos, n.caminho, 0.0006);
    n.fora = naRota ? 0 : n.fora + 1;
    if (n.fora >= 3 && Date.now() - n.ultimoRecalculo > 15000) {
      n.ultimoRecalculo = Date.now(); n.fora = 0; $("rnTexto").textContent = "Recalculando o caminho…"; falar("Recalculando");
      calcular({ lat: pos.lat(), lng: pos.lng() }, () => { n.i = 0; n.falado = {}; }); return;
    }
    let i = n.i;
    while (i < n.passos.length - 1 && distancia(pos, n.passos[i].fim) < 25) i++;
    for (let k = i; k < Math.min(n.passos.length, n.i + 3); k++) { if (naLinha(pos, n.passos[k].caminho, 0.0004)) { i = k; break; } }
    n.i = i;
    const ate = distancia(pos, n.passos[i].fim); const prox = n.passos[i + 1];
    instrucao(prox || { texto: "Chegada: " + (n.op.nome || "parada"), manobra: "chegada" }, ate, n.passos[i + 2]);
    if (prox) {
      if (ate < 350 && ate > 120 && !n.falado[i + "a"]) { n.falado[i + "a"] = true; falar("Em " + metros(ate) + ", " + prox.texto); }
      if (ate <= 60 && !n.falado[i + "b"]) { n.falado[i + "b"] = true; falar(prox.texto); }
    }
    let resto = ate; for (let k = i + 1; k < n.passos.length; k++) resto += n.passos[k].dist;
    resumo(resto, n.leg.duration.value * (resto / Math.max(1, n.leg.distance.value)));
  }
  function instrucao(passo, dist, depois) {
    $("rnIco").innerHTML = passo.manobra === "chegada" ? SETAS.chegada : seta(passo.manobra);
    $("rnDist").textContent = dist == null ? "" : metros(dist); $("rnTexto").textContent = passo.texto || "Siga em frente";
    $("rnDepois").innerHTML = depois ? "<span>Depois</span>" + seta(depois.manobra) + "<span>" + esc(depois.texto.length > 60 ? depois.texto.slice(0, 58) + "…" : depois.texto) + "</span>" : "";
  }
  function resumo(m, seg) {
    const min = Math.max(1, Math.round(seg / 60)); const ch = new Date(Date.now() + seg * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    $("rnTempo").textContent = min >= 60 ? Math.floor(min / 60) + " h " + (min % 60) + " min" : min + " min"; $("rnResto").textContent = metros(m) + " · chegada " + ch;
  }
  function chegou() {
    n.chegou = true; falar("Você chegou. Entregue o brinde e tire a foto de quem recebeu.");
    $("rnChegadaNome").textContent = n.op.nome || "Parada"; $("rnChegadaEnd").textContent = n.op.endereco || "";
    $("rnChegada").hidden = false; $("rnBaixo").hidden = true;
  }
  function recentrar() { n.seguir = true; $("rnRecentrar").hidden = true; if (n.ultimaPos) { n.mapa.panTo(n.ultimaPos); n.mapa.setZoom(17); } }
  function parar(silencioso) {
    if (n.watch != null) { try { navigator.geolocation.clearWatch(n.watch); } catch (_) {} n.watch = null; }
    if (n.trava) { try { n.trava.release(); } catch (_) {} n.trava = null; }
    calar(); n.ativo = false; n.leg = null; n.carro = null; n.linhas = []; n.ultimaPos = null;
    if ($("rnTela")) $("rnTela").hidden = true; document.body.classList.remove("rn-navegando");
    if (!silencioso) n.op = null;
  }
  function sair() { const op = n.op; parar(); op?.aoSair?.(); }
  // A tela acesa cai quando a página some; ao voltar, pede de novo.
  document.addEventListener("visibilitychange", async () => { if (!document.hidden && n.ativo) { try { n.trava = await navigator.wakeLock.request("screen"); } catch (_) {} } });
  window.RotaNav = { iniciar, parar: () => parar(), ativo: () => n.ativo };
})();
