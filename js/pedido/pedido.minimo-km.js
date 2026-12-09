/* =====================================================
   VALOR MÍNIMO DO PEDIDO POR DISTÂNCIA (dez/2026)
   Quanto mais longe o evento, maior o valor mínimo para o pedido valer a pena. As faixas ficam em
   Parâmetros › Comercial › "Valor mínimo por distância" (comercial_prod_config.config.minimo_km =
   { ativo, base: "locacao" | "total", faixas: [{ ate_km (null = acima), valor }] }).
   - No Financeiro do pedido, um aviso embaixo do Resumo mostra a faixa da distância e se o pedido atingiu o mínimo.
   - Ao salvar como pré-reserva ou reservado abaixo do mínimo, pede confirmação (não bloqueia).
   Distância = window.kmPedido (a mesma do frete). Base "locacao" = itens + serviços + sublocados, sem frete e montagem.
===================================================== */
(function () {
  "use strict";
  const s = { cfg: null, carregando: null };
  const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const kmTxt = (v) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " km";
  const lerMoeda = (t) => { const n = Number(String(t || "").replace(/[^\d,-]/g, "").replace(/\./g, "").replace(",", ".")); return isFinite(n) ? n : 0; };

  async function carregar() {
    if (s.cfg) return s.cfg;
    if (s.carregando) return s.carregando;
    s.carregando = (async () => {
      try {
        await window.aguardarContexto?.();
        const sb = window.supabaseClient, empresa = window.__CONTEXT?.empresa_id || sessionStorage.getItem("empresa_id");
        if (!sb || !empresa) return null;
        const { data, error } = await sb.rpc("comercial_minimo_km", { p_empresa: empresa });
        if (error) throw error;
        s.cfg = data || { ativo: false, faixas: [] };
      } catch (e) { console.warn("[pedido] valor mínimo por distância:", e); s.cfg = { ativo: false, faixas: [] }; }
      return s.cfg;
    })();
    return s.carregando;
  }

  // faixa da distância: a primeira com ate_km >= km (ordenadas); sem ate_km = "acima de"
  function faixaDe(km, faixas) {
    const lista = (faixas || []).filter((f) => Number(f.valor) > 0).sort((a, b) => (a.ate_km == null ? Infinity : Number(a.ate_km)) - (b.ate_km == null ? Infinity : Number(b.ate_km)));
    let anterior = 0;
    for (const f of lista) {
      const ate = f.ate_km == null || f.ate_km === "" ? Infinity : Number(f.ate_km);
      if (km <= ate) return { ...f, de: anterior, ate };
      anterior = ate;
    }
    return null;
  }

  // situação do pedido aberto (null quando não há regra, distância ou faixa)
  function situacao() {
    const c = s.cfg;
    if (!c || !c.ativo) return null;
    const km = Number(window.kmPedido || 0);
    if (!(km > 0)) return { semKm: true };
    const f = faixaDe(km, c.faixas);
    if (!f) return null;
    const base = c.base === "total" ? lerMoeda(document.getElementById("resumoTotalGeral")?.textContent) || Number(window.__TOTAL_PEDIDO || 0) : Number(window.__PEDIDO_VALORES?.locacao || 0);
    const minimo = Number(f.valor) || 0;
    return { km, faixa: f, minimo, base, falta: Math.max(0, minimo - base), baseRotulo: c.base === "total" ? "valor total do pedido" : "valor da locação (sem frete e montagem)" };
  }
  const nomeFaixa = (f) => (f.ate === Infinity ? "acima de " + kmTxt(f.de) : f.de ? "de " + kmTxt(f.de) + " a " + kmTxt(f.ate) : "até " + kmTxt(f.ate));

  function pintar() {
    const card = document.getElementById("resumoTotalGeral")?.closest("section");
    if (!card) return;
    let el = document.getElementById("pedidoMinimoKm");
    const st = situacao();
    if (!st || st.semKm) { if (el) el.hidden = true; return; }
    if (!el) { el = document.createElement("div"); el.id = "pedidoMinimoKm"; el.className = "pedido-minimo-km"; el.setAttribute("role", "status"); card.append(el); }
    el.hidden = false;
    el.classList.toggle("abaixo", st.falta > 0.005);
    el.innerHTML = st.falta > 0.005
      ? "<b>Abaixo do mínimo para esta distância</b><span>Evento a " + kmTxt(st.km) + " (" + nomeFaixa(st.faixa) + "): mínimo de " + brl(st.minimo) + " no " + st.baseRotulo + ". Faltam " + brl(st.falta) + ".</span>"
      : "<b>Valor mínimo atingido</b><span>Evento a " + kmTxt(st.km) + " (" + nomeFaixa(st.faixa) + "): mínimo de " + brl(st.minimo) + " no " + st.baseRotulo + ".</span>";
  }

  // chamada pelo salvar: true = pode seguir
  async function conferirAoSalvar(status) {
    if (!["pre_reserva", "aprovado", "finalizado", "enviado"].includes(status)) return true;
    await carregar();
    const st = situacao();
    if (!st || st.semKm || st.falta <= 0.005) return true;
    const texto = "Este pedido está abaixo do valor mínimo para a distância do evento.\n\nEvento a " + kmTxt(st.km) + " (" + nomeFaixa(st.faixa) + "): mínimo de " + brl(st.minimo) + " no " + st.baseRotulo + ". O pedido tem " + brl(st.base) + " (faltam " + brl(st.falta) + ").\n\nSalvar mesmo assim?";
    return window.confirmarGlobal ? await window.confirmarGlobal(texto, "Valor mínimo por distância") : window.confirm(texto);
  }

  window.__pedidoMinimoKm = { carregar, situacao, conferirAoSalvar, pintar };
  carregar().then(pintar);
  // repinta quando os valores do pedido ou a distância mudam (o resumo é reescrito a cada recálculo)
  const observar = () => {
    const alvo = document.getElementById("resumoTotalGeral");
    if (!alvo) return setTimeout(observar, 800);
    new MutationObserver(() => pintar()).observe(alvo, { childList: true, characterData: true, subtree: true });
    const km = document.getElementById("freteKmManual") || document.querySelector(".frete-km-chip");
    if (km) new MutationObserver(() => pintar()).observe(km, { childList: true, characterData: true, subtree: true, attributes: true });
    setInterval(pintar, 4000);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", observar); else observar();
})();
