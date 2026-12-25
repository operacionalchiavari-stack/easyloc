// Botão "?" do menu (dez/2026): abre a Central de Ajuda já na apostila da tela que está aberta.
// A apostila certa é escolhida em ajuda.js pelo campo "tela" de cada docs/ajuda/*.md.
(function () {
  window.abrirAjudaDaTela = function () {
    let tela = "";
    try {
      const f = document.getElementById("appModuleFrame");
      const u = f && !f.classList.contains("hidden") && f.contentWindow ? f.contentWindow.location : null;
      if (u && u.pathname && !/about:blank/.test(u.href)) tela = u.pathname + u.search;
    } catch (_) {}
    const destino = "Modulos/Geral/Ajuda/ajuda.html" + (tela ? "?tela=" + encodeURIComponent(tela) : "");
    if (typeof window.shellNavigate === "function") window.shellNavigate(destino);
    else location.href = destino;
  };
})();
