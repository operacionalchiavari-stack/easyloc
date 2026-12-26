// Versão do sistema (10/12/2026). Passar o mouse na logo do menu mostra a versão desta página e se ela é a publicada.
// A cada publicação: subir VERSAO aqui E em /versao.json (os dois iguais) e o ?v= deste arquivo no dashboard.html.
(function () {
  const VERSAO = "2026.12.26-10";
  window.ACERVO_VERSAO = VERSAO;
  let publicada = null, app = null, buscando = null;
  function buscar() {
    if (!buscando) buscando = fetch("versao.json?t=" + Date.now(), { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((j) => { publicada = j?.versao || null; }).catch(() => {}).finally(() => { setTimeout(() => { buscando = null; }, 60000); });
    return buscando;
  }
  addEventListener("acervo:app", (e) => { app = e.detail?.versionName || null; atualizar(); });
  function alvo() { return document.querySelector("#sidebar .menu-nome"); }
  function atualizar() {
    const el = alvo(); if (!el) return;
    el.dataset.dica = "Versão " + VERSAO;
    el.dataset.dica2 = (publicada == null ? "Conferindo se está atualizada…" : publicada === VERSAO ? "Atualizada" : "Desatualizada · a mais nova é " + publicada + ". Recarregue a página (Ctrl+F5).")
      + (app ? " · App Android " + app : "");
    el.dataset.dicaCor = publicada == null ? "" : publicada === VERSAO ? "verde" : "vermelho";
    el.removeAttribute("title");
  }
  function ligar() {
    const el = alvo(); if (!el) return;
    atualizar(); buscar().then(atualizar);
    el.addEventListener("mouseenter", () => buscar().then(() => { atualizar(); }));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ligar); else ligar();
})();
