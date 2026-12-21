/* =====================================================
   MODULE LOADER GLOBAL EASYLOC (SPA SAFE ✅ FINAL)
===================================================== */

/* =====================
   LOCK GLOBAL
===================== */
window.__loadingModule = false;

// Evita piscar o indicador em navegações rápidas.
window.moduleLoadingIndicator = (() => {
  let timer;
  function hide() {
    clearTimeout(timer);
    timer = undefined;
    document.getElementById("global-loader")?.classList.add("hidden");
  }
  function show() {
    hide();
    timer = setTimeout(() => {
      timer = undefined;
      document.getElementById("global-loader")?.classList.remove("hidden");
    }, 500);
  }
  return { show, hide };
})();

/* Live Server (computador local) injeta o script de recarga em cada </svg> de um HTML sem </body> (as telas
   antigas são fragmentos), mas avisa ao navegador o tamanho do arquivo contando UMA injeção só: com dois ou mais
   </svg>, o fim da tela chega cortado (15/11/2026: a Disponibilidade perdeu a tabela). Uma injeção só é removida
   (não serve para nada dentro de innerHTML); mais de uma vira erro claro em vez de uma tela pela metade.
   Regra: fragmento de tela antiga não tem </svg>, </head> nem </body> escritos (tests/fragmentos-live-server.test.cjs). */
const MARCA_LIVE_SERVER = /<!-- Code injected by live-server -->\s*<script>[\s\S]*?<\/script>\s*/g;
function removerInjecaoLiveServer(html, origem){
  const qtd = (html.match(/<!-- Code injected by live-server -->/g) || []).length;
  if(qtd > 1) throw new Error("A tela " + origem + " chegou cortada pelo Live Server: o arquivo tem " + qtd + " pontos de injeção (</svg>, </head> ou </body>). Tire essas marcas do HTML da tela.");
  return qtd ? html.replace(MARCA_LIVE_SERVER, "") : html;
}

window.carregarNaMain = async function (
  htmlPath,
  jsPath,
  el,
  cssPath
){
  const frameAtual=document.getElementById('appModuleFrame');
  try{if(frameAtual&&!frameAtual.classList.contains('hidden')&&await frameAtual.contentWindow.appBeforeLeave?.()===false)return;}catch{return;}
  await window.EasyLocPermissions?.load();
  if (!window.EasyLocPermissions?.canNavigate(htmlPath)) {
    window.alerta?.("Você não possui acesso a esta parte do sistema.");
    return;
  }

  function reaplicarOverridesGlobais(){
    document
      .getElementById("dynamic-module-overrides-css")
      ?.remove();

    const overrides = document.createElement("link");
    overrides.rel = "stylesheet";
    overrides.href = "styles/module-overrides.css";
    overrides.id = "dynamic-module-overrides-css";

    document.head.appendChild(overrides);
    document.getElementById("dynamic-design-system-css")?.remove();
    const dimensions = document.createElement("link");
    dimensions.id = "dynamic-design-system-css";
    dimensions.rel = "stylesheet";
    dimensions.href = "styles/design-system.css";
    document.head.appendChild(dimensions);
  }

  function normalizarBotoesGlobais(root){
    if(!root) return;

    root.querySelectorAll("button").forEach((button) => {
      const texto = (button.textContent || "").trim().toLowerCase();
      const aria = (button.getAttribute("aria-label") || "").trim().toLowerCase();
      const onclick = (button.getAttribute("onclick") || "").toLowerCase();
      const dataClose = button.hasAttribute("data-close");

      if(texto === "fechar" || aria === "fechar"){
        button.classList.add("btn", "danger", "btn-fechar");
        button.classList.remove("secondary", "btn-cancel", "btn-cancelar");
        return;
      }

      if(texto === "salvar"){
        button.classList.add("btn", "primary");
        return;
      }

      if(texto === "cancelar"){
        button.classList.add("btn", "secondary");
        return;
      }

      if(texto === "sair" || onclick.includes("sair") || dataClose && texto === "x"){
        button.classList.add("btn", "danger");
      }
    });
  }

  /* =====================
   FINALIZADOR GLOBAL
===================== */

window.finalizarCarregamentoModulo = function(){

  window.moduleLoadingIndicator.hide();

  requestAnimationFrame(()=>{
    requestAnimationFrame(()=>{
      window.moduleLoadingIndicator.hide();
    });
  });

};

  /* =====================
     ANTI DOUBLE CLICK
  ===================== */
  if (window.__loadingModule) {
    console.log("⚠️ carregamento já em andamento");
    return;
  }

  window.__loadingModule = true;

  const main   = document.getElementById("main-content");

  if(!main){
    window.__loadingModule = false;
    return;
  }

  try{

    window.moduleLoadingIndicator.show();

    // módulo antigo (fragmento via innerHTML) — garante que o iframe
    // de módulos novos fique escondido enquanto este é exibido.
    window.__activarMainContentLegado?.();
    window.shellRecordLegacy?.(htmlPath, jsPath, cssPath);

    /* =====================
       ACTIVE MENU
    ===================== */
    document
      .querySelectorAll(".submenu-item, [data-module-href]")
      .forEach(i => i.classList.remove("active"));

    el?.classList.add("active");

/* =====================================================
   DESTROY MÓDULO ANTERIOR (SPA SAFE ✅)
===================================================== */

if (typeof window.__activeModuleDestroy === "function") {

  try{
    console.log("🧹 destruindo módulo anterior");
    window.__activeModuleDestroy();
  }catch(e){
    console.warn("Erro ao destruir módulo:", e);
  }

}

delete window.__activeModuleDestroy;
    /* =====================================================
       LIMPA INIT + FLAGS ANTIGAS
    ===================================================== */
    delete window.__moduleInit;
delete window.__caminhoesEventosAtivos;
    delete window.__fornecedoresInicializado;
    delete window.__caminhoesInicializado;
    delete window.__pedidoInicializado;
    delete window.__personalizacoesLoaded;
    delete window.almoxarifadoInitialized;
    delete window.eventListenersAlmoxarifado;


    /* =====================
       REMOVE SCRIPT ANTIGO
    ===================== */
    document
      .getElementById("dynamic-module-js")
      ?.remove();


    /* =====================
       LOAD HTML
    ===================== */
    const response = await fetch(htmlPath);
    if(!response.ok) throw new Error("A tela não foi encontrada (" + response.status + ").");
    const html = removerInjecaoLiveServer(await response.text(), htmlPath);

    main.innerHTML = html;
    normalizarBotoesGlobais(main);


    /* =====================
       LOAD CSS
    ===================== */
    if(cssPath){

      document
        .getElementById("dynamic-module-css")
        ?.remove();

      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = cssPath;
      link.id = "dynamic-module-css";

      document.head.appendChild(link);
    }

    reaplicarOverridesGlobais();


    /* =====================
       LOAD JS DO MÓDULO
    ===================== */
    if(jsPath){

      await new Promise((resolve, reject)=>{

const script = document.createElement("script");

if (/\.mjs(?:[?#]|$)/.test(jsPath)) {
  script.type = "module";   // 🔥 ESSENCIAL PARA MJS
}

// Módulo (.mjs) só executa uma vez por endereço: ao reabrir a tela, o endereço ganha um número, senão ela vem vazia (dez/2026)
const modulosAbertos = window.__modulosAbertos = window.__modulosAbertos || {};
const vezes = modulosAbertos[jsPath] = (modulosAbertos[jsPath] || 0) + 1;
script.src = script.type === "module" && vezes > 1
  ? jsPath + (jsPath.includes("?") ? "&" : "?") + "abertura=" + vezes
  : jsPath;
script.id  = "dynamic-module-js";

script.onload = () => {

  console.log("✅ módulo carregado:", jsPath);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {

      /* ================= INIT DO MÓDULO ================= */
      if(
        window.__moduleInit &&
        typeof window.__moduleInit === "function"
      ){
        console.log("🚀 init do módulo executado");

        try{
          window.__moduleInit();
        }catch(e){
          console.error("❌ erro no init:", e);
        }

        delete window.__moduleInit;
      }

      /* ================= 🔥 RECRIAR ÍCONES LUCIDE ================= */
      if (window.lucide) {
        lucide.createIcons();
      }

      resolve();

    });
  });

};

        // sem isto, um arquivo que não carrega deixava a tela esperando para sempre
        script.onerror = () => reject(new Error("Não foi possível carregar o arquivo da tela."));
        document.body.appendChild(script);

      });

    }

  }catch(err){
    console.error("❌ Erro ao carregar módulo:", err);
    // avisa em vez de deixar a tela parada em "carregando" (ex.: servidor local desligado, sem internet)
    try{ window.moduleLoadingIndicator?.hide?.(); }catch(_){}
    const aviso = document.createElement("div");
    aviso.setAttribute("role", "alert");
    aviso.style.cssText = "margin:32px auto;max-width:560px;padding:20px 24px;border:1px solid #f1c4c0;border-radius:12px;background:#fdf1f0;color:#7a1f17;font:15px/1.5 Inter,system-ui,sans-serif";
    aviso.innerHTML = "<strong>Não foi possível abrir esta tela.</strong><br>" + (/live server/i.test(err?.message || "") ? String(err.message).replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]) : navigator.onLine ? "Confira se o sistema está no ar (no computador local: o Live Server ligado) e tente de novo." : "Sem conexão com a internet.");
    if(main){ main.innerHTML = ""; main.append(aviso); }
  }
finally{

  /* loader agora é controlado pelo módulo */
  window.__loadingModule = false;
}

};
