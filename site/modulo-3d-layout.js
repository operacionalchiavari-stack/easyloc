// Usado pelo site (sem opções) e pelo 3D do pedido comercial (dez/2026): `aoVoltar` troca o link por uma ação, `marca`
// ({nome, logo}) é a empresa logada.
export function montarPainelModulo3D({aoVoltar,marca}={}){
  const library=document.querySelector("#catalogStudio .studio-library");
  if(!library || library.querySelector(".modulo3d-cabecalho")) return;
  document.querySelector("#studioCanvasHost .studio-camera-help")?.remove();
  const header=document.createElement("header"); header.className="modulo3d-cabecalho";
  const back=document.querySelector(".navegacao-voltar") || document.createElement("a");
  back.className="modulo3d-voltar"; back.href="catalogo.html";
  if(!back.textContent.trim()) back.textContent="← Voltar";
  if(aoVoltar){back.href="#";back.setAttribute("role","button");back.addEventListener("click",event=>{event.preventDefault();aoVoltar();});}
  const brand=document.createElement(marca?"span":"a");brand.className="modulo3d-marca";
  if(!marca){brand.href="index.html";brand.setAttribute("aria-label","Chiavari, página inicial");}
  const logo=document.createElement("img");logo.src=new URL("./fotos/logo-branca.webp",import.meta.url).href;logo.alt="Chiavari Móveis para Eventos";logo.width=150;logo.height=44;
  if(marca){
    brand.classList.add("is-empresa");logo.alt=marca.nome || "";
    // logo quadrada com a arte só na faixa do meio: recorta a faixa (mesma regra do cabeçalho do pedido)
    logo.addEventListener("load",()=>logo.classList.toggle("is-quadrada",logo.naturalWidth/logo.naturalHeight<1.6));
    if(marca.logo) logo.src=marca.logo; else {const nome=document.createElement("b");nome.textContent=marca.nome || "";brand.append(nome);logo.hidden=true;}
  }
  const toggle=document.createElement("button");toggle.type="button";toggle.className="modulo3d-recolher";
  toggle.textContent="‹";
  library.id="modulo3dPainel";
  const studio=library.closest(".catalog-studio");
  const handle=document.createElement("button");handle.type="button";handle.className="modulo3d-alca";
  handle.textContent="›";handle.hidden=true;
  for(const button of [toggle,handle]) button.setAttribute("aria-controls",library.id);
  handle.setAttribute("aria-label","Mostrar painel de controles");handle.title="Mostrar painel de controles";
  brand.append(logo);header.append(back,brand,toggle);
  const account=document.getElementById("contas");
  library.prepend(header);
  const toolbar=document.getElementById("studioToolbar");
  const sceneBar=document.createElement("div");sceneBar.className="modulo3d-barra-cena";
  const roomStatus=document.getElementById("studioRoomStatus");roomStatus.dataset.compact="true";
  sceneBar.append(roomStatus,toolbar);
  if(account){account.classList.add("modulo3d-conta");sceneBar.append(account);}
  // Contextual tools share the bar's flow, so wrapped buttons always push them down.
  const context=document.createElement("div");context.className="modulo3d-contexto-cena";
  for(const id of ["studioEnvironmentControls","studioRulerStatus","studioWallDrawStatus","studioCropStatus","studioGroupingBar"]){
    const panel=document.getElementById(id);if(panel) context.append(panel);
  }
  sceneBar.append(context);
  document.getElementById("studioCanvasHost").prepend(sceneBar);
  // Keep measuring/import tools available inside Espaço without a separate Planta button.
  const plan=toolbar.querySelector(".studio-tool-menu-plan");
  const space=toolbar.querySelector(".studio-tool-menu-space [data-studio-menu-panel]");
  if(plan && space){
    const tools=document.createElement("details");tools.className="modulo3d-ferramentas";
    const summary=document.createElement("summary");summary.textContent="Medidas e planta importada";
    const actions=document.createElement("div");actions.className="studio-tool-menu-actions";
    actions.append(...plan.querySelector("[data-studio-menu-panel]").children);
    actions.querySelector("strong")?.remove();tools.append(summary,actions);space.append(tools);plan.remove();
  }
  const view=toolbar.querySelector(".studio-tool-menu-view");
  if(view && space){
    const extra=document.createElement("details");extra.className="modulo3d-ferramentas";
    const summary=document.createElement("summary");summary.textContent="Tela e navegação";
    const actions=document.createElement("div");actions.className="studio-tool-menu-actions";
    actions.append(view.querySelector("#studioCameraLock"),view.querySelector("#studioFullscreen"));
    extra.append(summary,actions);space.append(extra);view.remove();
  }
  const cameras=document.querySelector("#studioCanvasHost .studio-camera-controls");
  if(cameras){
    const top=cameras.querySelector('[data-studio-camera="top-view"]');top.id="studioTopView";top.setAttribute("aria-pressed","false");
    const perspective=cameras.querySelector('[data-studio-camera="perspective-view"]');perspective.id="studioPerspectiveView";perspective.setAttribute("aria-pressed","true");
    toolbar.querySelector("#studioFloorPlan").after(cameras);
  }
  const render=toolbar.querySelector("#studioRenderButton");
  if(render){render.dataset.idleLabel="Renderizar";render.textContent="Renderizar";}
  const project=toolbar.querySelector("#studioAddProjectButton");
  project?.setAttribute("aria-label","Adicionar ao projeto");
  if(project?.querySelector("span")) project.querySelector("span").textContent="Projeto";
  studio.append(handle);
  let automatic=false,open=true,closeTimer;
  function update(){
    studio.classList.toggle("modulo3d-auto",automatic);
    studio.classList.toggle("modulo3d-painel-aberto",open);
    library.inert=!open;handle.hidden=!automatic;
    toggle.setAttribute("aria-label",automatic?"Fixar painel aberto":"Recolher painel");
    toggle.title=toggle.getAttribute("aria-label");toggle.textContent=automatic?"⊙":"‹";
    toggle.setAttribute("aria-expanded",String(open));handle.setAttribute("aria-expanded",String(open));
  }
  function reveal(){clearTimeout(closeTimer);if(automatic){open=true;update();}}
  function close(){
    clearTimeout(closeTimer);
    if(!automatic || library.contains(document.activeElement)) return;
    open=false;update();
  }
  function scheduleClose(){clearTimeout(closeTimer);closeTimer=setTimeout(()=>{
    if(!library.matches(":hover") && !handle.matches(":hover")) close();
  },250);}
  toggle.addEventListener("click",()=>{
    clearTimeout(closeTimer);automatic=!automatic;open=!automatic;
    if(automatic){handle.hidden=false;handle.focus({preventScroll:true});}
    update();
  });
  handle.addEventListener("pointerenter",event=>{if(event.pointerType==="mouse") reveal();});
  handle.addEventListener("click",()=>{
    reveal();toggle.focus({preventScroll:true});
  });
  studio.addEventListener("pointerdown",event=>{
    if(automatic && open && !library.contains(event.target) && event.target!==handle){
      if(library.contains(document.activeElement)) document.activeElement.blur();
      close();
    }
  });
  library.addEventListener("pointerenter",()=>clearTimeout(closeTimer));
  library.addEventListener("pointerleave",scheduleClose);handle.addEventListener("pointerleave",scheduleClose);
  library.addEventListener("focusout",scheduleClose);handle.addEventListener("focusout",scheduleClose);
  studio.addEventListener("keydown",event=>{
    if(event.key==="Escape" && automatic && open){handle.focus({preventScroll:true});close();}
  });
  update();
  document.querySelector(".modulo3d-pagina > .navegacao")?.remove();
}
