import { esc, foto } from "./site.js?v=20261215-marketing";

export function prepararVitrinePedidos(){
  const data = valor => {
    const d = new Date(String(valor || "").slice(0,10)+"T12:00:00");
    return Number.isNaN(d.getTime()) ? "Data a definir" : d.toLocaleDateString("pt-BR",{day:"2-digit",month:"long",year:"numeric"});
  };
  return {
    renderAberturaPedidos({projetos,proximos,rotulos,carregado,erro}){
      const proximo = proximos.find(p=>!['arquivado','cancelado'].includes(p.status));
      const destaque = proximo || [...projetos].sort((a,b)=>String(b.data_evento || "").localeCompare(String(a.data_evento || "")))[0];
      const fotoEvento = destaque?.foto_casal_url;
      const capa = fotoEvento ? foto(fotoEvento,1000) : "fotos/portal-m.webp";
      // O título "Seus próximos momentos." vai para a linha de "Voltar · Início", centralizado (15/12/2026).
      setTimeout(() => {
        const h = document.querySelector(".pedidos-abertura h1"), nav = document.querySelector(".navegacao");
        if (!h || !nav) return;
        nav.querySelectorAll(".navegacao-titulo").forEach((t) => t.remove());
        h.classList.add("navegacao-titulo"); nav.append(h);
      });
      return `<header class="pedidos-abertura"><h1>Seus próximos <em>momentos.</em></h1></header>
      ${carregado && !erro ? `<section class="pedidos-destaque" aria-label="${proximo ? "Próximo evento" : destaque ? "Último evento" : "Seu primeiro evento"}"><div class="pedidos-destaque-foto${fotoEvento ? " com-foto-casal" : ""}"><img src="${esc(capa)}" alt="${fotoEvento ? "Foto dos noivos" : "Composição Chiavari em um evento ao ar livre"}" fetchpriority="high" decoding="async"><span>O cenário dos seus melhores encontros</span></div><div class="pedidos-destaque-conteudo"><div class="pedidos-destaque-topo"><span class="pedidos-sobretitulo">${proximo ? "SEU PRÓXIMO EVENTO" : destaque ? "UM MOMENTO PARA REVER" : "VAMOS COMEÇAR?"}</span>${destaque ? `<span class="pedidos-destaque-situacao">${esc(rotulos[destaque.status] || destaque.status || "Em planejamento")}</span>` : ""}</div><h2>${esc(destaque?.noivos || "Seu próximo evento começa aqui.")}</h2>${destaque ? `<p class="pedidos-destaque-local">${esc(destaque.local_evento || "Local a definir")}</p><p class="pedidos-destaque-data">${esc(data(destaque.data_evento))}</p><div class="pedidos-destaque-detalhes"><span>${Number(destaque.ambientes)||0} ${Number(destaque.ambientes)===1 ? "ambiente" : "ambientes"}</span><span>${Number(destaque.itens)||0} ${Number(destaque.itens)===1 ? "peça selecionada" : "peças selecionadas"}</span></div><button type="button" class="cpj-btn cpj-btn-primary" data-cpj-open="${esc(destaque.id)}">${destaque.status === "rascunho" ? "Continuar meu pedido" : "Ver meu pedido"}<span aria-hidden="true">↗</span></button>` : '<p class="pedidos-destaque-convite">Escolha as peças, componha os ambientes e conte com a nossa equipe para cuidar dos detalhes.</p><button type="button" class="cpj-btn cpj-btn-primary" data-cpj="novo">Criar meu primeiro pedido <span aria-hidden="true">↗</span></button>'}</div></section><div class="pedidos-lista-titulo"><h2>Meus pedidos</h2><span>${projetos.length} ${projetos.length===1 ? "evento" : "eventos"}</span></div>` : ""}`;
    }
  };
}
