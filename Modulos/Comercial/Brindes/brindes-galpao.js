/* Ponto de partida das rotas de brindes = "Endereço Google" do cadastro da empresa (Parâmetros › Dados da empresa).
   Achado pelo Google Places (Geocoder de reserva) e guardado no navegador; refaz se o endereço mudar.
   window.BrindesGalpao.obter(supabase, empresaId) → Promise<{lat,lng} | null>. Usado pela tela de Brindes e pelo app de entregas. */
(function () {
  "use strict";
  const memoria = new Map();
  async function achar(endereco) {
    if (typeof window.carregarGooglePlaces !== "function") return null;
    await window.carregarGooglePlaces(); const g = window.google.maps;
    return new Promise((ok) => {
      try {
        new g.places.PlacesService(document.createElement("div")).findPlaceFromQuery({ query: endereco, fields: ["geometry"] }, (r, st) => {
          const loc = st === "OK" && r?.[0]?.geometry?.location; if (loc) return ok({ lat: loc.lat(), lng: loc.lng() });
          new g.Geocoder().geocode({ address: endereco }, (r2, st2) => { const l2 = st2 === "OK" && r2?.[0]?.geometry?.location; ok(l2 ? { lat: l2.lat(), lng: l2.lng() } : null); });
        });
      } catch (_) { ok(null); }
    });
  }
  async function buscar(sb, emp) {
    try {
      const { data } = await sb.from("empresas").select("endereco_google").eq("id", emp).maybeSingle();
      const end = String(data?.endereco_google || "").trim(); if (!end) return null;
      const ck = "brindes_galpao:" + emp; let salvo = null;
      try { salvo = JSON.parse(localStorage.getItem(ck) || "null"); } catch (_) {}
      if (salvo?.end === end && Number.isFinite(salvo.lat)) return { lat: salvo.lat, lng: salvo.lng };
      const ponto = await achar(end); if (!ponto) return null;
      try { localStorage.setItem(ck, JSON.stringify({ end, ...ponto })); } catch (_) {}
      return ponto;
    } catch (_) { return null; }
  }
  // Para quem não tem login (página pública da rota): o endereço vem pronto do servidor.
  async function deEndereco(end, chave) {
    end = String(end || "").trim(); if (!end) return null;
    const ck = "brindes_galpao:" + (chave || "pub"); let salvo = null;
    try { salvo = JSON.parse(localStorage.getItem(ck) || "null"); } catch (_) {}
    if (salvo?.end === end && Number.isFinite(salvo.lat)) return { lat: salvo.lat, lng: salvo.lng };
    const ponto = await achar(end); if (ponto) { try { localStorage.setItem(ck, JSON.stringify({ end, ...ponto })); } catch (_) {} }
    return ponto;
  }
  window.BrindesGalpao = {
    deEndereco,
    obter(sb, emp) { if (!sb || !emp) return Promise.resolve(null); if (!memoria.has(emp)) memoria.set(emp, buscar(sb, emp)); return memoria.get(emp); },
  };
})();
