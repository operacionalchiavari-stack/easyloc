// A entrada pública agora é o site; a equipe mantém o acervo no sistema.
(() => {
  const q = new URLSearchParams(location.search);
  const editorDoSite = window.parent !== window && q.get("site") === "modulo3d";
  if (editorDoSite) { document.documentElement.classList.add("catalogo-editor-site"); return; }
  if (window.parent !== window || sessionStorage.getItem("login_ok") || sessionStorage.getItem("catalogo_acesso_interno_direto")) return;
  const destino = { biblioteca:"inspire-se.html", modulo3d:"modulo-3d.html", projetos:"lista.html" }[q.get("ir")] || "catalogo.html";
  location.replace("../../../site/" + destino);
})();
