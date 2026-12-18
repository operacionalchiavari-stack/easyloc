import { acessoConta, sessao, EMPRESA, carregarAcervo, prepararCreditos, esc } from "./site.js?v=20261215-marketing";
const host = document.getElementById("modulo3dConteudo");
function bloquear() {
  host.className = "modulo3d-estado";
  host.innerHTML = sessao()
    ? '<h1>Módulo 3D</h1><p>Este recurso precisa ser liberado pela nossa equipe para a sua conta.</p><a class="bt" href="index.html">Voltar ao site</a>'
    : '<h1>Módulo 3D</h1><p>Entre na sua conta para consultar o seu acesso.</p><a class="bt" href="entrar.html?volta=modulo-3d.html">Entrar</a>';
}
window.addEventListener("site-saiu",() => location.replace("entrar.html?volta=modulo-3d.html"));

import { clienteEditor, item3d, notify, carregarInterfaceEditor, prepararNotificacoesRender } from "./projetos-contexto.js?v=20261215-marketing";
import { montarPainelModulo3D } from "./modulo-3d-layout.js?v=20261215-paineis-contextuais";

const quem = await acessoConta, s = sessao();
if (quem?.modulo3d !== true || !s) bloquear();
else try {
  const [dados,client] = await Promise.all([carregarAcervo(),clienteEditor(),prepararCreditos()]);
  if (dados?.exclusivo !== true || sessao()?.token !== s.token) bloquear();
  else {
    sessionStorage.setItem("catalogo_token",s.token);
    host.className = "modulo3d-editor";
    host.replaceChildren(await carregarInterfaceEditor());
    montarPainelModulo3D();
    await prepararNotificacoesRender(`${EMPRESA}:${quem.cliente_id}`);
    const [editor,projetos] = await Promise.all([
      import("../Modulos/Comercial/Catalogo/catalogo-studio3d.mjs?v=20261215-comandos-diretos"),
      import("../Modulos/Comercial/Catalogo/catalogo-projetos.mjs?v=20261215-dock-foto"),
    ]);
    if (sessao()?.token !== s.token) bloquear();
    else {
      const items = (dados.itens || []).map(item3d), byId = new Map(items.map(i=>[String(i.id),i]));
      const studio = document.getElementById("catalogStudio"), projectHost = document.getElementById("catalogProjetos"), voltar = document.getElementById("voltarAo3D");
      const abrirStudio = () => {
        projetos.closeCatalogProjetos(); studio.classList.remove("hidden"); projectHost.classList.add("hidden"); voltar.hidden=true;
        window.dispatchEvent(new Event("catalog-studio-open"));
      };
      const abrirProjetos = options => { studio.classList.add("hidden"); projectHost.classList.remove("hidden"); voltar.hidden=false; projetos.openCatalogProjetos(options); };
      voltar.onclick = abrirStudio;
      window.catalogNotify = notify;
      projetos.initCatalogProjetos({supabase:client,getSession:()=>({token:sessao()?.token,empresa_id:EMPRESA,cliente_id:quem.cliente_id}),
        semAmbientesNaCriacao:true,isStaff:()=>false,findItem:id=>byId.get(String(id)),getDecorator:()=>dados.decorador,getCompany:()=>dados.empresa,
        garantirItens:async()=>{},notify,goCatalog:()=>{location.href="catalogo.html";},goStudio:abrirStudio,
        cenaEditor:editor.cenaEditor,openProjetos:abrirProjetos,ondeEsta:()=>studio.classList.contains("hidden")?"No projeto":"No Módulo 3D"});
      editor.initCatalogStudio3D({items,supabase:client,empresaId:EMPRESA,ownerId:quem.cliente_id,token:s.token});
      window.dispatchEvent(new Event("catalog-studio-open"));
    }
  }
} catch (e) {
  host.className = "modulo3d-estado";
  host.innerHTML = `<h1>Módulo 3D</h1><p>${esc(e.message || "Não foi possível abrir o editor.")}</p><button class="bt" type="button" data-tentar>Tentar novamente</button>`;
  host.querySelector("[data-tentar]").onclick = () => location.reload();
}
