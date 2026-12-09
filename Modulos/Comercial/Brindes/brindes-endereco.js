/* Busca de endereço do Google para os brindes (dez/2026): usada na tela do módulo e no link público do decorador.
   As sugestões ficam numa lista própria logo abaixo do campo (a lista nativa do Google some atrás de <dialog>);
   ao escolher, o Geocoder devolve as partes do endereço e as coordenadas (para montar as rotas de entrega).
   Uso: BrindesEndereco.ligar(input, { aoEscolher(dados), aoDigitar() }) → dados = {endereco, numero, bairro, cidade, uf, cep,
   lat, lng, place_id, descricao}. */
(function () {
  "use strict";
  let servico = null, geocoder = null, detalhes = null;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  async function google() {
    if (servico) return true;
    if (!window.google?.maps?.places) {
      if (typeof window.carregarGooglePlaces !== "function") return false;
      try { await window.carregarGooglePlaces(); } catch (_) { return false; }
    }
    servico = new window.google.maps.places.AutocompleteService();
    geocoder = new window.google.maps.Geocoder();
    return true;
  }
  function partes(r, descricao) {
    const comp = (tipo, curto) => { const c = (r.address_components || []).find((x) => x.types.includes(tipo)); return c ? (curto ? c.short_name : c.long_name) : ""; };
    const l = r.geometry?.location;
    return {
      endereco: comp("route") || descricao.split(",")[0],
      numero: comp("street_number"),
      bairro: comp("sublocality_level_1") || comp("sublocality") || comp("neighborhood"),
      cidade: comp("administrative_area_level_2") || comp("locality"),
      uf: comp("administrative_area_level_1", true),
      cep: comp("postal_code"),
      lat: l ? l.lat() : null, lng: l ? l.lng() : null,
      place_id: r.place_id || "",
      descricao: r.formatted_address || descricao,
    };
  }
  function ligar(input, op = {}) {
    if (!input || input.dataset.bdEndereco) return;
    input.dataset.bdEndereco = "1";
    input.setAttribute("autocomplete", "off");
    const caixa = document.createElement("div");
    caixa.className = "bd-sug";
    input.insertAdjacentElement("afterend", caixa);
    const lista = document.createElement("ul");
    lista.className = "bd-sug-lista"; lista.hidden = true; lista.setAttribute("role", "listbox");
    caixa.appendChild(lista);
    let timer = 0, ativo = -1, itens = [], sessao = null;
    const fechar = () => { lista.hidden = true; lista.innerHTML = ""; ativo = -1; };
    const mostrar = (r) => {
      itens = r || []; ativo = -1;
      lista.innerHTML = itens.map((p, i) => '<li role="option" data-i="' + i + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg><span><b>' +
        esc(p.structured_formatting?.main_text || p.description) + "</b><small>" + esc(p.structured_formatting?.secondary_text || "") + "</small></span></li>").join("")
        + '<li class="bd-sug-google" aria-hidden="true">Endereços do Google</li>';
      lista.hidden = !itens.length;
    };
    const escolher = (p) => {
      input.value = p.description; fechar();
      const fim = (res) => {
        const dados = res ? partes(res, p.description) : { endereco: p.description.split(",")[0], descricao: p.description, place_id: p.place_id };
        if (!dados.place_id) dados.place_id = p.place_id;
        input.value = dados.descricao; op.aoEscolher?.(dados);
      };
      // Detalhes do lugar pelo Places (mesma API da busca); o Geocoder fica de reserva.
      const tok = sessao; sessao = null;
      const porGeocoder = () => geocoder.geocode({ placeId: p.place_id }, (r, st) => fim(st === "OK" && r[0] ? r[0] : null));
      try {
        detalhes = detalhes || new window.google.maps.places.PlacesService(document.createElement("div"));
        detalhes.getDetails({ placeId: p.place_id, fields: ["address_components", "geometry", "formatted_address", "place_id"], sessionToken: tok || undefined }, (r, st) => {
          if (st === "OK" && r && r.geometry) fim(r); else porGeocoder();
        });
      } catch (_) { porGeocoder(); }
    };
    input.addEventListener("input", () => {
      op.aoDigitar?.();
      clearTimeout(timer);
      const texto = input.value.trim();
      if (texto.length < 3) return fechar();
      timer = setTimeout(async () => {
        if (!(await google())) return;
        sessao = sessao || new window.google.maps.places.AutocompleteSessionToken();
        servico.getPlacePredictions({ input: texto, componentRestrictions: { country: "br" }, sessionToken: sessao }, (r) => { if (input.value.trim() === texto) mostrar(r); });
      }, 250);
    });
    input.addEventListener("keydown", (e) => {
      if (lista.hidden) return;
      const lis = lista.querySelectorAll("li[data-i]");
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); ativo = (ativo + (e.key === "ArrowDown" ? 1 : -1) + lis.length) % lis.length; lis.forEach((li, i) => li.classList.toggle("ativo", i === ativo)); }
      else if (e.key === "Enter" && ativo >= 0) { e.preventDefault(); escolher(itens[ativo]); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fechar(); }
    });
    lista.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-i]"); if (li) { e.preventDefault(); escolher(itens[Number(li.dataset.i)]); } });
    input.addEventListener("blur", () => setTimeout(fechar, 160));
    google();
  }
  window.BrindesEndereco = { ligar, google };
})();
