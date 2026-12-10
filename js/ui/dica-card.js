// Cartão branco ao passar o mouse (28/11/2026). Qualquer elemento com data-dica="Texto" (e, se quiser,
// data-dica2="linha menor") mostra um cartão branco preso à tela, acima de tabelas com rolagem própria.
// Também abre com o foco do teclado. Usado pela bolinha de vencimento de A receber / A pagar.
(function () {
  if (window.EasyLocDica) return;
  let card = null, alvo = null;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function mostrar(el) {
    alvo = el;
    if (!card) { card = document.createElement("div"); card.className = "dica-card"; card.setAttribute("role", "tooltip"); document.body.appendChild(card); }
    const cor = el.dataset.dicaCor || "";
    card.innerHTML = '<b>' + (cor ? '<i class="dica-card-cor ' + esc(cor) + '"></i>' : "") + esc(el.dataset.dica) + "</b>" + (el.dataset.dica2 ? "<small>" + esc(el.dataset.dica2) + "</small>" : "");
    card.style.display = "block";
    const r = el.getBoundingClientRect(), c = card.getBoundingClientRect();
    let x = r.left + r.width / 2 - c.width / 2, y = r.top - c.height - 8;
    if (y < 6) y = r.bottom + 8;
    x = Math.max(6, Math.min(x, innerWidth - c.width - 6));
    card.style.left = x + "px"; card.style.top = y + "px";
  }
  function esconder() { alvo = null; if (card) card.style.display = "none"; }
  document.addEventListener("mouseover", (e) => { const el = e.target.closest?.("[data-dica]"); if (el && el !== alvo) mostrar(el); else if (!el && alvo) esconder(); });
  document.addEventListener("focusin", (e) => { const el = e.target.closest?.("[data-dica]"); if (el) mostrar(el); });
  document.addEventListener("focusout", (e) => { if (e.target.closest?.("[data-dica]")) esconder(); });
  addEventListener("scroll", esconder, true);
  const st = document.createElement("style");
  st.textContent = ".dica-card{position:fixed;z-index:2147483000;display:none;pointer-events:none;background:#fff;color:#1f2020;border-radius:10px;padding:8px 12px;" +
    "box-shadow:0 8px 24px rgba(15,23,42,.16),0 0 0 1px rgba(15,23,42,.06);font:500 13px/1.35 Inter,system-ui,sans-serif;max-width:320px}" +
    ".dica-card b{display:flex;align-items:center;gap:7px;font-weight:600}.dica-card small{display:block;margin-top:2px;color:#6b6b6b;font-size:12px;font-weight:400;white-space:pre-wrap}" +
    ".dica-card-cor{width:8px;height:8px;border-radius:50%;flex:none}.dica-card-cor.vermelho{background:#e60012}.dica-card-cor.amarelo{background:#f0b400}.dica-card-cor.verde{background:#1f9d63}";
  document.head.appendChild(st);
  window.EasyLocDica = { mostrar, esconder };
})();
