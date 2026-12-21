/* Navegação do parceiro com o visual do portal e os próprios módulos/permissões. */
(function(){
  "use strict";
  const $=(id)=>document.getElementById(id);
  const mobile=()=>matchMedia("(max-width:860px)").matches;
  function drawer(open){
    document.body.classList.toggle("pc-menu-aberto",open);
    $("pcMenuAbrir").setAttribute("aria-expanded",String(open));
    $("pcMenuAbrir").setAttribute("aria-label",open?"Fechar menu":"Abrir menu");
    $("pcMenuFundo").hidden=!open;
    $("pcWorkspace").inert=open;
  }
  function close(){drawer(false);}
  function init(){
    $("pcMenuAbrir").addEventListener("click",()=>drawer(!document.body.classList.contains("pc-menu-aberto")));
    $("pcMenuFundo").addEventListener("click",()=>{close();$("pcMenuAbrir").focus();});
    $("pcAbas").addEventListener("click",(e)=>{if(e.target.closest("[data-aba]")){close();$("pcWorkspace").focus();}});
    document.addEventListener("click",(e)=>{if(!mobile()&&!e.target.closest(".pc-menu"))close();});
    document.addEventListener("keydown",(e)=>{
      if(e.key==="Escape"){
        if(document.body.classList.contains("pc-menu-aberto")){close();$("pcMenuAbrir").focus();}
      }
      if(e.key==="Tab"&&document.body.classList.contains("pc-menu-aberto")){
        const nodes=[...document.querySelectorAll('.pc-menu button:not([hidden])')].filter((n)=>n.getClientRects().length);
        const first=nodes[0],last=nodes[nodes.length-1];
        if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
        else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
      }
    });
    window.addEventListener("resize",()=>{if(!mobile())drawer(false);});
    $("pcSair").addEventListener("click",close);
  }
  function sync(state){
    const user=$("pcMenuUsuario");user.replaceChildren();
    const name=document.createElement("strong"),role=document.createElement("small");
    name.textContent=state.d?.autor || "";
    role.textContent={administrador:"Responsável",operacao:"Reservas e logística",estoque:"Estoque e manutenção",financeiro:"Financeiro"}[state.d?.perfil] || "";
    user.append(name,role);
  }
  window.ParceiroMenu={init,sync,close};
})();
