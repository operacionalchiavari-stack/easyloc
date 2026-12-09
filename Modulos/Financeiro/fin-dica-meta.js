// A receber (Financeiro e Comercial), 27/11/2026: a linha "tipo · Evento · Entrega · Coleta" embaixo do cliente fica
// escondida e aparece num cartão branco ao passar o mouse (ou focar) no cliente.
(function () {
  let card = null;
  const fechar = () => { if (card) card.hidden = true; };
  function mostrar(alvo) {
    const meta = alvo.querySelector(".fin-linha-meta");
    if (!meta || !meta.textContent.trim()) return;
    if (!card) { card = document.createElement("div"); card.className = "fin-dica-meta"; card.setAttribute("role", "tooltip"); document.body.appendChild(card); }
    card.innerHTML = meta.textContent.split(" · ").map((p) => {
      const m = p.match(/^(Evento|Entrega|Coleta|pedido)\s+(.*)$/);
      return m ? "<div><span>" + (m[1] === "pedido" ? "Valor do pedido" : m[1]) + "</span><b></b></div>" : "<div><b></b></div>";
    }).join("");
    const partes = meta.textContent.split(" · ");
    card.querySelectorAll("b").forEach((b, i) => { const m = partes[i].match(/^(Evento|Entrega|Coleta|pedido)\s+(.*)$/); b.textContent = m ? m[2] : partes[i]; });
    card.hidden = false;
    const r = alvo.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    let top = r.bottom + 6; if (top + h > innerHeight - 8) top = r.top - h - 6;
    card.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + "px";
    card.style.top = Math.max(8, top) + "px";
  }
  document.addEventListener("mouseover", (e) => { const q = e.target.closest && e.target.closest(".fin-quem"); if (q && q.querySelector(".fin-linha-meta")) mostrar(q); else fechar(); });
  document.addEventListener("focusin", (e) => { const q = e.target.closest && e.target.closest(".fin-quem"); if (q) mostrar(q); });
  addEventListener("scroll", fechar, true);
})();
