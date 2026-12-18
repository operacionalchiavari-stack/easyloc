import { acessoConta, sessao, EMPRESA, carregarAcervo, esc } from "./site.js?v=20261215-marketing";
import { clienteEditor, item3d, notify, carregarInterfaceEditor, prepararNotificacoesRender } from "./projetos-contexto.js?v=20261215-marketing";
import { prepararVitrinePedidos } from "./pedidos-vitrine.js?v=20261215-marketing";
const host = document.getElementById("catalogProjetos"), voltar = document.querySelector("[data-voltar]");
voltar.id = "pedidosVoltar";
window.addEventListener("site-saiu",() => location.replace("entrar.html?volta=lista.html"));
const s = sessao();
if(!s) location.replace("entrar.html?volta=lista.html");
else try {
  const quem = await acessoConta;
  if(!quem || sessao()?.token !== s.token) throw new Error("Entre novamente para acessar seus pedidos.");
  const [dados,client,projetos,editor,vitrine] = await Promise.all([
    carregarAcervo(), clienteEditor(),
    import("../Modulos/Comercial/Catalogo/catalogo-projetos.mjs?v=20261215-dock-foto"),
    import("../Modulos/Comercial/Catalogo/catalogo-studio-lazy.mjs?v=20261215-painel-render"),
    prepararVitrinePedidos(quem)
  ]);
  if(sessao()?.token !== s.token) throw new Error("Sua sessão terminou. Entre novamente.");
  sessionStorage.setItem("catalogo_token",s.token);
  const items = (dados.itens || []).map(item3d), byId = new Map(items.map(i=>[String(i.id),i]));
  if(quem.modulo3d === true){
    const interface3d = await carregarInterfaceEditor();
    for(const id of ["catalogProjetos","catalogProjetoDock","studioNotificacoes","voltarAo3D"]) interface3d.querySelector("#"+id)?.remove();
    interface3d.querySelector("#catalogStudio").classList.add("hidden");
    document.querySelector(".pedidos-pagina").append(interface3d);
  }
  editor.initCatalogStudio3D({items,supabase:client,empresaId:EMPRESA,ownerId:quem.cliente_id,token:s.token,sitePermitido:quem.modulo3d === true});
  const abrir = options => projetos.openCatalogProjetos(options);
  window.catalogNotify = notify;
  await prepararNotificacoesRender(`${EMPRESA}:${quem.cliente_id}`);
  projetos.initCatalogProjetos({supabase:client,getSession:()=>({token:sessao()?.token,empresa_id:EMPRESA,cliente_id:quem.cliente_id}),
    ...vitrine,semAmbientesNaCriacao:true,cabecalhoCompacto:true,isStaff:()=>false,findItem:id=>byId.get(String(id)),getDecorator:()=>dados.decorador,getCompany:()=>dados.empresa,
    garantirItens:async()=>{},notify,cenaEditor:editor.cenaEditor,openProjetos:abrir,ondeEsta:()=>"Nos meus pedidos",
    goCatalog:async()=>{if(await projetos.beforeLeaveProjetos()) location.href="catalogo.html";},
    goStudio:async()=>{if(quem.modulo3d === true && await projetos.beforeLeaveProjetos()) location.href="modulo-3d.html";
      else if(!quem.modulo3d) notify({title:"Módulo 3D",message:"Este recurso precisa ser liberado pela nossa equipe."});}
  });
  await abrir();
  host.setAttribute("aria-busy","false");
  const novoPedido = document.createElement("button");
  novoPedido.type = "button";
  novoPedido.className = "cpj-btn cpj-btn-primary pedidos-novo";
  novoPedido.dataset.novoPedido = "";
  novoPedido.textContent = "＋ Novo pedido";
  document.querySelector(".navegacao").append(novoPedido);
  novoPedido.onclick = () => host.querySelector('[data-cpj="novo"]')?.click();
  const historico = document.createElement("button");
  historico.type = "button";
  historico.className = "cpj-btn cpj-btn-ghost pedidos-historico-botao";
  historico.dataset.historicoPedido = "";
  historico.textContent = "Histórico";
  document.querySelector(".navegacao").append(historico);
  historico.onclick = () => host.querySelector('.cpj-btn-historico')?.click();
  const atualizarNovoPedido = () => {
    novoPedido.hidden = !host.querySelector(".cpj-listing");
    const original = host.querySelector('.cpj-btn-historico');
    historico.hidden = !original;
    if(original && historico.innerHTML !== original.innerHTML) historico.innerHTML = original.innerHTML;
  };
  new MutationObserver(atualizarNovoPedido).observe(host,{childList:true,subtree:true});
  atualizarNovoPedido();
  voltar.addEventListener("click",event=>{
    if(!host.querySelector(".cpj-work") || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); event.stopImmediatePropagation();
    projetos.backCatalogProjetos();
  },true);

} catch(e){
  host.setAttribute("aria-busy","false");
  host.innerHTML = '<p class="cpj-empty">'+esc(e.message || "Não foi possível abrir seus pedidos.")+'</p><p class="cpj-empty"><button class="cpj-btn" type="button" data-tentar>Tentar novamente</button></p>';
  host.querySelector("[data-tentar]").onclick=()=>location.reload();
}
