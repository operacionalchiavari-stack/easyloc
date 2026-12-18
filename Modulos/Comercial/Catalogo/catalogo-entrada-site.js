// O catálogo não é mais uma tela (15/12/2026): a vitrine é o site, para todos (visitante, decorador e equipe).
// O catálogo só continua por dentro da tela do pedido do Comercial (?comercial=pedido) e no editor 3D do site (?site=modulo3d).
// O app do celular (catalogo-app.html) só abre para a Helena (?agente=helena).
(() => {
  const q = new URLSearchParams(location.search);
  const noIframe = window.parent !== window;
  if (noIframe && q.get("site") === "modulo3d") { document.documentElement.classList.add("catalogo-editor-site"); return; }
  if (q.get("comercial") === "pedido") return;
  if (/catalogo-app\.html$/.test(location.pathname) && q.get("agente") === "helena") return;
  const destino = { biblioteca:"inspire-se.html", modulo3d:"modulo-3d.html", projetos:"lista.html" }[q.get("ir")] || "catalogo.html";
  location.replace("../../../site/" + destino);
})();
