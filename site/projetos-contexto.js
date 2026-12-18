import { API, CHAVE, esc } from "./site.js?v=20261215-marketing";
import { criarRenderNotificacao } from "./render-notificacao.js?v=20261215-persistente";
export { prepararNotificacoesRender } from "./render-notificacao.js?v=20261215-persistente";

export async function clienteEditor() {
  if (!window.supabase?.createClient) await new Promise((resolve,reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0";
    script.onload = resolve; script.onerror = () => reject(new Error("Não foi possível conectar o editor. Tente novamente."));
    document.head.append(script);
  });
  return window.supabase.createClient(API,CHAVE,{auth:{persistSession:false,autoRefreshToken:false}});
}

export function item3d(row) {
  const modelos = Array.isArray(row.itens_modelos_3d) ? row.itens_modelos_3d : [row.itens_modelos_3d];
  const model = modelos.find(m => m?.url && m.status !== "removido");
  const nome = [row.produto_base,row.produto].filter(Boolean).join(" ").trim() || row.descricao_total || "Móvel";
  const medidas = [row.largura,row.altura,row.profundidade].map(v => v != null && v !== "" && Number.isFinite(Number(v)) ? Math.round(Number(v)*100) : null);
  return {tipo:row.tipo || "Item",referencia:row.codigo || "",desc:row.descricao_complementar || "",dims:medidas.every(v=>v===null) ? "" : medidas.map(v=>v ?? "–").join(" × ")+" cm",id:row.id,name:nome,fullName:row.descricao_total || nome,photo:row.foto_url || "",glb:model?.url || null,
    cat:row.categoria || "",catLabel:row.categoria || "Sem categoria",subcat:row.subcategoria || "",subcatLabel:row.subcategoria || "",
    cor:row.cor || "",material:row.material || "",personalizable:row.personalizable === true,
    rentalPrice:row.valor_locacao ?? null,replacementPrice:row.valor_reposicao ?? null,
    dimensions:{width:Number(row.largura) || null,height:Number(row.altura) || null,depth:Number(row.profundidade) || null}};
}

export function notify({title="",message="",actionLabel,onAction,duration=6000,image,kind,status}={}) {
  if(kind === "render" || /renderiz/i.test(title) && (image || status === "working")){
    const card=criarRenderNotificacao({title,message,actionLabel,onAction,image,status});
    if(kind !== "render" && status === "working") card.start();
    return card;
  }
  const caixa = document.createElement("div"); caixa.className = "site-notificacao";
  caixa.innerHTML = `<strong>${esc(title)}</strong><p>${esc(message)}</p><button type="button" aria-label="Fechar aviso">×</button>`;
  const close = () => caixa.remove(); caixa.querySelector("button").onclick = close;
  if(image){const foto=document.createElement("img");foto.src=image;foto.alt=title;foto.className="site-notificacao-foto";caixa.append(foto);}
  if (actionLabel && onAction) { const b = document.createElement("button"); b.className="site-notificacao-acao"; b.textContent=actionLabel; b.onclick=onAction; caixa.append(b); }
  document.getElementById("studioNotificacoes")?.append(caixa);
  if (duration) setTimeout(close,duration);
  return {close,update:next=>{if(next.title)caixa.querySelector("strong").textContent=next.title;if(next.message)caixa.querySelector("p").textContent=next.message;}};
}


export async function carregarInterfaceEditor(){
  const resposta = await fetch(new URL("./editor-interface.html?v=20261215-camera",import.meta.url));
  if(!resposta.ok) throw new Error("Não foi possível carregar a interface 3D. Tente novamente.");
  const pagina = new DOMParser().parseFromString(await resposta.text(),"text/html");
  return document.importNode(pagina.getElementById("modulo3dInterface").content,true);
}
