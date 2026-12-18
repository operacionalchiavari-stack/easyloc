import { rpc, esc, foto, sessao, acessoConta, sairDaConta, editorDoSite } from "./site.js?v=20261215-marketing";
const EDICAO = "./editar.js?v=20261215-marketing10";

const conteudo = document.getElementById("inspiracoesConteudo"), caminho = document.getElementById("inspiracoesCaminho");
const dialog = document.querySelector(".inspiracoes-zoom");
let pastas = [], fotos = [], exibidas = [], indice = 0, ed = null, todasFotos = [];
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
  const barraEd = ed ? `<div class="ed-inspire"><span>${atual ? "Nesta pasta" : "Inspire-se"} · fotos ${ed.escopo ? "só de " + esc(ed.nomeEscopo()) : "para todos"}</span>
    ${atual ? `<button type="button" class="ed-b cheio" data-ed-fotos>Adicionar fotos</button>
    <button type="button" class="ed-b" data-ed-renomear>Renomear pasta</button><button type="button" class="ed-b perigo" data-ed-excluir>Excluir pasta</button>` : ""}</div>` : "";
  if (id && !atual) { conteudo.innerHTML = '<p class="inspiracoes-estado">Esta pasta não está disponível. <a href="inspire-se.html" data-pasta>Ver todas as inspirações</a></p>'; return; }
  const folders = filhas(id);
  exibidas = fotos.filter(f => (f.pasta_id || null) === id);
  const novaPasta = ed ? `<button type="button" class="inspiracoes-pasta ed-nova-pasta" data-ed-nova-pasta><div class="inspiracoes-capa"><svg viewBox="0 0 64 48" aria-hidden="true"><path d="M3 12V7h22l7 7h29v31H3z"/><path d="M32 22v14M25 29h14"/></svg></div><strong>Nova pasta</strong></button>` : "";
  conteudo.innerHTML = (atual ? barraEd : "") + (folders.length || novaPasta ? `<div class="inspiracoes-pastas">${folders.map(p => {
    const imagens = fotosAbaixo(p.id), capa = imagens[0];
    return `<a class="inspiracoes-pasta" href="${esc(link(p.id))}" data-pasta><div class="inspiracoes-capa">${capa ? `<img src="${esc(foto(capa.url,640))}" alt="" loading="lazy">` : '<svg viewBox="0 0 64 48" aria-hidden="true"><path d="M3 12V7h22l7 7h29v31H3z"/><path d="M3 19h58"/></svg>'}</div><strong>${esc(p.nome)}</strong><small>${imagens.length} foto${imagens.length === 1 ? "" : "s"}</small></a>`;
  }).join("")}${novaPasta}</div>` : "") + (exibidas.length ? `<div class="inspiracoes-fotos">${exibidas.map((f,i) => `<button type="button" class="inspiracoes-foto" data-foto="${i}" aria-label="${esc(f.titulo || "Ampliar inspiração")}"><img src="${esc(foto(f.url,900))}" alt="${esc(f.titulo || "Inspiração para eventos")}" loading="lazy">${f.titulo ? `<span>${esc(f.titulo)}</span>` : ""}${ed && f.cliente_id ? `<em class="ed-so-de">Só de ${esc(ed.nomeEscopo())}</em>` : ""}${ed ? `<span class="ed-tirar-foto" role="button" tabindex="0" data-ed-tirar="${esc(f.id)}" aria-label="Tirar esta foto" title="Tirar esta foto">×</span>` : ""}</button>`).join("")}</div>` : "") || '<p class="inspiracoes-estado">Em breve, novas inspirações por aqui.</p>';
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
  if (ed && editar(e)) return;
  const b = e.target.closest("[data-foto]"); if (b) ampliar(Number(b.dataset.foto));
});
// Modo edição (marketing): pastas, subpastas e fotos, gerais ou só de um decorador. Gravação em editar.js.
function editar(e) {
  const alvo = e.target.closest("[data-ed-nova-pasta],[data-ed-fotos],[data-ed-renomear],[data-ed-excluir],[data-ed-tirar]");
  if (!alvo) return false;
  e.preventDefault(); e.stopPropagation();
  import(EDICAO).then(async (m) => {
    const id = pastaAtual(), atual = pastas.find((p) => p.id === id);
    try {
      if ("edNovaPasta" in alvo.dataset) {
        const nome = await m.pedirNomePasta({ titulo: atual ? `Nova pasta em "${atual.nome}"` : "Nova pasta", acao: "Criar pasta" });
        if (!nome) return;
        pastas.push(await m.criarPasta(ed, nome, id, filhas(id).length)); ed.aviso("Pasta criada.");
      } else if ("edRenomear" in alvo.dataset) {
        const nome = await m.pedirNomePasta({ titulo: "Renomear pasta", valor: atual.nome, acao: "Salvar" });
        if (!nome || nome === atual.nome) return;
        await m.renomearPasta(ed, atual.id, nome); atual.nome = nome; ed.aviso("Pasta renomeada.");
      } else if ("edExcluir" in alvo.dataset) {
        const ids = new Set(); const juntar = (x) => { ids.add(x); filhas(x).forEach((f) => juntar(f.id)); }; juntar(atual.id);
        const dentro = todasFotos.filter((f) => ids.has(f.pasta_id));
        if (!confirm(`Excluir a pasta "${atual.nome}"${ids.size > 1 ? `, as ${ids.size - 1} pastas de dentro` : ""} e ${dentro.length} foto(s), inclusive as de decoradores? Não dá para desfazer.`)) return;
        await m.excluirPasta(ed, atual.id, dentro.map((f) => f.path).filter(Boolean));
        pastas = pastas.filter((p) => !ids.has(p.id)); todasFotos = todasFotos.filter((f) => !ids.has(f.pasta_id));
        history.replaceState(null, "", link(atual.pai_id || null)); ed.aviso("Pasta excluída.");
      } else if ("edFotos" in alvo.dataset) {
        const arqs = await ed.escolherArquivos(true); if (!arqs.length) return;
        todasFotos.push(...await m.enviarFotos(ed, atual, arqs, (n, t) => ed.aviso(`Enviando ${n} de ${t}…`)));
        ed.aviso(ed.escopo ? `Fotos adicionadas só para ${ed.nomeEscopo()}.` : "Fotos adicionadas para todos.");
      } else if ("edTirar" in alvo.dataset) {
        const f = todasFotos.find((x) => String(x.id) === alvo.dataset.edTirar);
        if (!f || !confirm("Tirar esta foto do Inspire-se?")) return;
        await m.removerFoto(ed, f); todasFotos = todasFotos.filter((x) => x !== f); ed.aviso("Foto tirada.");
      }
      filtrarEscopo(); pintar();
    } catch (err) { ed.aviso("Não foi possível salvar: " + (err.message || err), true); }
  });
  return true;
}
const filtrarEscopo = () => { fotos = todasFotos.filter((f) => f.url && (!f.cliente_id || f.cliente_id === ed.escopo)); };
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
    ed = await editorDoSite();
    if (ed) {
      const m = await import(EDICAO), dados = await m.bibliotecaEditor(ed);
      pastas = dados.pastas; todasFotos = dados.fotos; filtrarEscopo(); pintar();
      window.addEventListener("site-escopo", () => { filtrarEscopo(); pintar(); });
      return;
    }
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
