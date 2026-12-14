import { rpc, esc, foto, sessao, acessoConta, sairDaConta } from "./site.js?v=20261214-sem-inspire";

const conteudo = document.getElementById("inspiracoesConteudo"), caminho = document.getElementById("inspiracoesCaminho");
const dialog = document.querySelector(".inspiracoes-zoom");
let pastas = [], fotos = [], exibidas = [], indice = 0;
const link = id => id ? "inspire-se.html?pasta=" + encodeURIComponent(id) : "inspire-se.html";
const pastaAtual = () => new URLSearchParams(location.search).get("pasta") || null;
const filhas = id => pastas.filter(p => (p.pai_id || null) === id);
function fotosAbaixo(id, visitadas = new Set()) {
  if (visitadas.has(id)) return [];
  visitadas.add(id);
  return [...fotos.filter(f => f.pasta_id === id), ...filhas(id).flatMap(p => fotosAbaixo(p.id, visitadas))];
}
function pintar() {
  const id = pastaAtual(), atual = pastas.find(p => p.id === id);
  const trilha = [], vistas = new Set();
  let p = atual;
  while (p && !vistas.has(p.id)) { vistas.add(p.id); trilha.unshift(p); p = pastas.find(x => x.id === p.pai_id); }
  caminho.innerHTML = `<a href="${link(null)}" data-pasta>Inspire-se</a>` + trilha.map((p, i) => ` <span aria-hidden="true">/</span> ${i === trilha.length - 1 ? `<span aria-current="page">${esc(p.nome)}</span>` : `<a href="${esc(link(p.id))}" data-pasta>${esc(p.nome)}</a>`}`).join("");
  if (id && !atual) { conteudo.innerHTML = '<p class="inspiracoes-estado">Esta pasta não está disponível. <a href="inspire-se.html" data-pasta>Ver todas as inspirações</a></p>'; return; }
  const folders = filhas(id);
  exibidas = fotos.filter(f => (f.pasta_id || null) === id);
  conteudo.innerHTML = (folders.length ? `<div class="inspiracoes-pastas">${folders.map(p => {
    const imagens = fotosAbaixo(p.id), capa = imagens[0];
    return `<a class="inspiracoes-pasta" href="${esc(link(p.id))}" data-pasta><div class="inspiracoes-capa">${capa ? `<img src="${esc(foto(capa.url,640))}" alt="" loading="lazy">` : '<svg viewBox="0 0 64 48" aria-hidden="true"><path d="M3 12V7h22l7 7h29v31H3z"/><path d="M3 19h58"/></svg>'}</div><strong>${esc(p.nome)}</strong><small>${imagens.length} foto${imagens.length === 1 ? "" : "s"}</small></a>`;
  }).join("")}</div>` : "") + (exibidas.length ? `<div class="inspiracoes-fotos">${exibidas.map((f,i) => `<button type="button" class="inspiracoes-foto" data-foto="${i}" aria-label="${esc(f.titulo || "Ampliar inspiração")}"><img src="${esc(foto(f.url,900))}" alt="${esc(f.titulo || "Inspiração para eventos")}" loading="lazy">${f.titulo ? `<span>${esc(f.titulo)}</span>` : ""}</button>`).join("")}</div>` : "") || '<p class="inspiracoes-estado">Em breve, novas inspirações por aqui.</p>';
}
function ampliar(n) {
  if (!exibidas.length) return;
  indice = (n + exibidas.length) % exibidas.length;
  const f = exibidas[indice], img = dialog.querySelector("img");
  img.src = foto(f.url,2400); img.alt = f.titulo || "Inspiração para eventos";
  dialog.querySelector("figcaption").textContent = [f.titulo, `${indice + 1} / ${exibidas.length}`].filter(Boolean).join(" · ");
  dialog.querySelectorAll("[data-foto-anterior],[data-foto-proxima]").forEach(b => b.hidden = exibidas.length < 2);
  if (!dialog.open) dialog.showModal();
}
document.addEventListener("click", e => {
  const a = e.target.closest("[data-pasta]");
  if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); history.pushState(null,"",a.href); pintar(); }
  const b = e.target.closest("[data-foto]"); if (b) ampliar(Number(b.dataset.foto));
});
window.addEventListener("popstate",pintar);
dialog.querySelector(".inspiracoes-fechar").addEventListener("click",() => dialog.close());
dialog.querySelector("[data-foto-anterior]").addEventListener("click",() => ampliar(indice-1));
dialog.querySelector("[data-foto-proxima]").addEventListener("click",() => ampliar(indice+1));
dialog.addEventListener("click",e => { if (e.target === dialog) dialog.close(); });
dialog.addEventListener("keydown",e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); ampliar(indice + (e.key === "ArrowLeft" ? -1 : 1)); } });
window.addEventListener("site-saiu",() => { dialog.close(); fotos = fotos.filter(f => !f.cliente_id); pintar(); });
async function carregar() {
  conteudo.setAttribute("aria-busy","true");
  try {
    const quem = await acessoConta, s = sessao();
    const dados = await rpc("site_inspiracoes", quem && s ? { p_token:s.token } : {});
    pastas = Array.isArray(dados?.pastas) ? dados.pastas : [];
    fotos = (Array.isArray(dados?.fotos) ? dados.fotos : []).filter(f => f.url && (!f.cliente_id || (quem?.exclusivo === true && sessao()?.token === s?.token && f.cliente_id === quem.cliente_id)));
    pintar();
  } catch (e) {
    if (/sessão/i.test(e.message)) sairDaConta();
    conteudo.innerHTML = '<div class="inspiracoes-estado"><p>Não foi possível carregar as inspirações.</p><button type="button" class="bt" data-tentar>Tentar novamente</button></div>';
    conteudo.querySelector("[data-tentar]").addEventListener("click",carregar);
  } finally { conteudo.setAttribute("aria-busy","false"); }
}
carregar();
