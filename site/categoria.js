/* Site: peças de uma categoria (13/12/2026). Só nome, foto e medidas (sem preço nem estoque).
   A mesma peça em cores diferentes vira um cartão só, com as cores embaixo. */
import { rpc, esc, foto, sessao } from "./site.js?v=20261215-marketing";

const nome = new URLSearchParams(location.search).get("c") || "";
const alvo = document.getElementById("pecas");
document.getElementById("catNome").textContent = nome || "Categoria";
document.title = (nome || "Categoria") + " · Chiavari Móveis para Eventos";

const m = (v) => Number(v) > 0.015 ? String(Math.round(Number(v) * 100)) : ""; // 0,01 m = medida não cadastrada
const medidas = (p) => { const l = m(p.largura), a = m(p.altura), f = m(p.profundidade); return l || a || f ? `(L) ${l || "–"} × (A) ${a || "–"} × (P) ${f || "–"} cm` : ""; };
// Nome da variação: a Cor; se outras variações têm a mesma Cor, o que as diferencia é a descrição complementar.
const limpar = (v) => String(v || "").replace(/^\s*\(|\)\s*$/g, "").trim();
// Tira o começo que todas as descrições complementares têm igual ("Encosto Palhinha e Almofada Assento …"), sobra o que muda.
function semComum(texto, todos) {
  const palavras = todos.map((t) => t.split(/\s+/).filter(Boolean));
  if (palavras.length < 2) return texto;
  let n = 0;
  while (palavras.every((p) => p.length > n + 1 && p[n].toLowerCase() === palavras[0][n].toLowerCase())) n++;
  return n ? texto.split(/\s+/).filter(Boolean).slice(n).join(" ") : texto;
}
function rotuloVariante(p, todas) {
  const cor = String(p.cor || "").trim(), comp = limpar(p.complemento);
  const repetida = todas.filter((x) => String(x.cor || "").trim().toLowerCase() === cor.toLowerCase()).length > 1;
  if (!repetida || !comp) return cor || comp;
  const curto = semComum(comp, todas.map((x) => limpar(x.complemento)).filter(Boolean));
  return todas.every((x) => String(x.cor || "").trim().toLowerCase() === cor.toLowerCase()) ? curto : `${cor} · ${curto}`;
}
// tira a cor do fim do nome para juntar as variações
const semCor = (p) => { const n = String(p.nome || ""); const c = String(p.cor || "").trim(); return c && n.toLowerCase().endsWith(c.toLowerCase()) ? n.slice(0, -c.length).trim() : n; };

// Chip "− ＋ Qtd." igual ao dos cartões do catálogo (catalogo-projetos.mjs, projetoAddMarkup): com a conta do site, o
// catálogo cuida dos cliques (＋ soma 1, o número abre a quantidade, − tira 1) e o dock mostra o projeto e o ambiente.
const chip = (id) => `<span class="cpj-add-chip" role="button" tabindex="0" data-projeto-add="${esc(id)}" aria-label="Adicionar ao pedido" title="Adicionar ao pedido"><span class="cpj-add-minus" role="button" tabindex="0" data-projeto-remove hidden aria-label="Tirar 1 do pedido" title="Tirar 1 do pedido">−</span><span class="cpj-add-plus" aria-hidden="true">＋</span><b class="cpj-add-count" role="button" tabindex="0" data-projeto-qty aria-label="Digitar a quantidade" title="Digitar a quantidade">Qtd.</b></span>`;
let projetos = null; // módulo do catálogo, só com a conta do site
const personalizarMod = import("./personalizar.js?v=20261215-marketing");
const obterProjetos = () => import("./pedido-rapido.js?v=20261215-marketing").then((r) => r.preparar(() => {}));
if (sessao()) {
  Promise.all([import("./pedido-rapido.js?v=20261215-marketing"), import("./projetos-contexto.js?v=20261215-marketing")])
    .then(([r, c]) => r.preparar((n) => c.notify(n)))
    .then((m) => { projetos = m; m.setProjetoDockVisible(true); m.atualizarBotoes(alvo); })
    .catch((e) => console.warn(e));
} else {
  // Visitante: o chip leva para Entrar e volta para esta categoria.
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".cpj-add-chip")) return;
    e.preventDefault(); e.stopPropagation();
    location.href = "entrar.html?volta=" + encodeURIComponent("categoria.html" + location.search);
  }, true);
}

// Filtro "Filtre por… | Todos ▾ | Material ▾", igual ao de dentro de uma categoria do catálogo.
const chave = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const filtro = { sub: "", mat: new Set(), aberto: "", q: chave(new URLSearchParams(location.search).get("q")) };
// Pesquisa do topo (pesquisa.js): todas as palavras precisam aparecer no nome, medidas, cor, material, subcategoria…
const casaPesquisa = (g) => !filtro.q || filtro.q.split(" ").every((w) => g.busca.includes(w));
const barra = document.getElementById("catFiltro");
let lista = [];
function opcoes(campo, grupos) {
  const m = new Map();
  for (const g of grupos) for (const k of new Set(g.pecas.map((p) => chave(p[campo])).filter(Boolean))) {
    const rot = g.pecas.find((p) => chave(p[campo]) === k)[campo];
    const o = m.get(k) || { k, rot: String(rot).trim(), n: 0 }; o.n++; m.set(k, o);
  }
  return [...m.values()].sort((a, b) => a.rot.localeCompare(b.rot, "pt-BR"));
}
const passa = (g, sem) => (sem === "sub" || !filtro.sub || g.pecas.some((p) => chave(p.subcategoria) === filtro.sub))
  && (sem === "mat" || !filtro.mat.size || g.pecas.some((p) => filtro.mat.has(chave(p.material)))) && casaPesquisa(g);
function pintarFiltro() {
  if (!barra) return;
  const subs = opcoes("subcategoria", lista), mats = opcoes("material", lista);
  const temSub = subs.length > 1, temMat = mats.length > 1;
  barra.hidden = !temSub && !temMat;
  if (barra.hidden) return;
  const seta = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  const subRot = filtro.sub ? subs.find((o) => o.k === filtro.sub)?.rot || "Todos" : "Todos";
  const subsVis = opcoes("subcategoria", lista.filter((g) => passa(g, "sub")));
  const matsVis = opcoes("material", lista.filter((g) => passa(g, "mat")));
  barra.innerHTML = `<span class="cf-rotulo">Filtre por...</span>
    ${temSub ? `<div class="cf-campo"><button type="button" class="cf-botao${filtro.sub ? " ativo" : ""}" data-cf-abrir="sub" aria-expanded="${filtro.aberto === "sub"}">${esc(subRot)} ${seta}</button>
      <div class="cf-painel" ${filtro.aberto === "sub" ? "" : "hidden"}><button type="button" data-cf-sub="" class="${filtro.sub ? "" : "ativo"}">Todos</button>${subsVis.map((o) => `<button type="button" data-cf-sub="${esc(o.k)}" class="${filtro.sub === o.k ? "ativo" : ""}">${esc(o.rot)} <small>${o.n}</small></button>`).join("")}</div></div>` : ""}
    ${temMat ? `<div class="cf-campo"><button type="button" class="cf-botao${filtro.mat.size ? " ativo" : ""}" data-cf-abrir="mat" aria-expanded="${filtro.aberto === "mat"}">Material${filtro.mat.size ? ` <b>${filtro.mat.size}</b>` : ""} ${seta}</button>
      <div class="cf-painel" ${filtro.aberto === "mat" ? "" : "hidden"}>${matsVis.map((o) => `<label><input type="checkbox" data-cf-mat="${esc(o.k)}" ${filtro.mat.has(o.k) ? "checked" : ""}> ${esc(o.rot)} <small>${o.n}</small></label>`).join("")}</div></div>` : ""}
    ${filtro.sub || filtro.mat.size ? '<button type="button" class="cf-limpar" data-cf-limpar>Limpar</button>' : ""}`;
}
function aplicarFiltro() {
  let n = 0;
  alvo.querySelectorAll("[data-grupo]").forEach((c) => { const ok = passa(lista[Number(c.dataset.grupo)]); c.hidden = !ok; n += ok; });
  let vazio = alvo.querySelector(".cat-vazio-filtro");
  if (!n && !vazio) { vazio = document.createElement("p"); vazio.className = "cat-vazio cat-vazio-filtro"; vazio.textContent = filtro.q ? "Nenhuma peça encontrada nesta categoria." : "Nenhuma peça com esses filtros."; alvo.append(vazio); }
  else if (n && vazio) vazio.remove();
  pintarFiltro();
}
barra?.addEventListener("click", (e) => {
  const abrir = e.target.closest("[data-cf-abrir]");
  if (abrir) { filtro.aberto = filtro.aberto === abrir.dataset.cfAbrir ? "" : abrir.dataset.cfAbrir; pintarFiltro(); return; }
  const sub = e.target.closest("[data-cf-sub]");
  if (sub) { filtro.sub = sub.dataset.cfSub; filtro.aberto = ""; aplicarFiltro(); return; }
  if (e.target.closest("[data-cf-limpar]")) { filtro.sub = ""; filtro.mat.clear(); filtro.aberto = ""; aplicarFiltro(); }
});
barra?.addEventListener("change", (e) => {
  const mat = e.target.closest("[data-cf-mat]");
  if (!mat) return;
  mat.checked ? filtro.mat.add(mat.dataset.cfMat) : filtro.mat.delete(mat.dataset.cfMat);
  aplicarFiltro(); barra.querySelector(`[data-cf-mat="${CSS.escape(mat.dataset.cfMat)}"]`)?.focus();
});
window.addEventListener("site-pesquisa", (e) => { filtro.q = chave(e.detail); if (lista.length) aplicarFiltro(); });
document.addEventListener("click", (e) => { if (filtro.aberto && !e.composedPath().includes(barra)) { filtro.aberto = ""; pintarFiltro(); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && filtro.aberto) { filtro.aberto = ""; pintarFiltro(); } });

if (!nome) alvo.outerHTML = '<p class="cat-vazio">Escolha uma categoria em <a href="catalogo.html"><u>Categorias</u></a>.</p>';
else rpc("site_itens", { p_categoria: nome }).then((l) => {
  const grupos = new Map();
  for (const p of l || []) {
    const k = semCor(p).toLowerCase() + "|" + medidas(p);
    if (!grupos.has(k)) grupos.set(k, { nome: semCor(p), medidas: medidas(p), pecas: [] });
    grupos.get(k).pecas.push(p);
  }
  lista = [...grupos.values()].map((g) => {
    // A variação pode estar só na descrição complementar (Poltrona Allana: mesma Cor, almofadas de cores diferentes).
    const variantes = [...new Map(g.pecas.filter(p => p.foto).map(p => [[p.cor || "", p.complemento || "", p.cor || p.complemento ? "" : p.id].join("|").trim().toLocaleLowerCase("pt-BR"), p])).values()];
    const busca = chave([g.nome, g.medidas, ...g.pecas.flatMap((p) => [p.nome, p.cor, p.material, p.subcategoria, p.complemento])].filter(Boolean).join(" "));
    return { ...g, variantes, capa: variantes[0], busca };
  }).filter((g) => g.capa);
  if (!lista.length) { alvo.outerHTML = '<p class="cat-vazio">Nenhuma peça nesta categoria por enquanto.</p>'; return; }
  alvo.innerHTML = lista.map((g, i) => {
    return `<article class="p" data-grupo="${i}" data-ids="${esc(g.pecas.map((p) => p.id).join(","))}"><a class="q" href="item.html?id=${encodeURIComponent(g.capa.id)}&c=${encodeURIComponent(nome)}" aria-label="Ver detalhes de ${esc(g.nome)}"><img loading="lazy" src="${esc(foto(g.capa.foto, 640))}" data-original="${esc(g.capa.foto)}" alt="${esc(g.nome)}"></a>${chip(g.capa.id)}
      <h3>${esc(g.nome)}</h3>${g.medidas ? `<small>${esc(g.medidas)}</small>` : ""}
      <button type="button" class="site-personalizar site-personalizar-card" data-personalizar ${g.capa.personalizavel || g.capa.customizavel ? "" : "hidden"} aria-label="Personalizar ${esc(g.nome)}" title="Personalizar: escolha o tecido ou a cor">✦ Personalizar</button>
      ${g.variantes.length > 1 ? `<div class="categoria-cores" role="group" aria-label="Cores disponíveis de ${esc(g.nome)}">${g.variantes.map((p,j) => {
        const rotulo = rotuloVariante(p, g.variantes) || `Opção ${j + 1}`;
        return `<button type="button" data-variante="${j}" aria-pressed="${j === 0}" aria-label="Ver ${esc(rotulo)}" title="${esc(rotulo)}"><img src="${esc(foto(p.foto,160))}" alt="" loading="lazy" decoding="async"></button>`;
      }).join("")}</div>` : ""}</article>`;
  }).join("");
  aplicarFiltro();
  projetos?.atualizarBotoes(alvo);
  window.dispatchEvent(new Event("site-pecas")); // modo edição (editar.js): arrastar para mudar a ordem
  alvo.addEventListener("click", async e => {
    const pers = e.target.closest("[data-personalizar]");
    if (pers) {
      const cartao = pers.closest("[data-grupo]"), g = lista[Number(cartao.dataset.grupo)];
      const sel = cartao.querySelector(".q").dataset.selecao, p = g.variantes.find((v) => String(v.id) === sel) || g.capa;
      (await personalizarMod).personalizar({ ...p, fotos: [], nome: [g.nome, rotuloVariante(p, g.variantes)].filter(Boolean).join(" ") }, obterProjetos);
      return;
    }
    const botao = e.target.closest("[data-variante]");
    if (!botao) return;
    const cartao = botao.closest("[data-grupo]"), g = lista[Number(cartao.dataset.grupo)];
    const p = g.variantes[Number(botao.dataset.variante)], link = cartao.querySelector(".q"), imagem = link.querySelector("img");
    cartao.querySelectorAll("[data-variante]").forEach(b => b.setAttribute("aria-pressed", String(b === botao)));
    link.href = `item.html?id=${encodeURIComponent(p.id)}&c=${encodeURIComponent(nome)}`;
    link.dataset.selecao = String(p.id);
    cartao.querySelector(".cpj-add-chip").dataset.projetoAdd = String(p.id); // o chip passa a valer para a cor escolhida
    cartao.querySelector("[data-personalizar]").hidden = !(p.personalizavel || p.customizavel);
    projetos?.atualizarBotoes(cartao);
    const nova = new Image(); nova.src = foto(p.foto,640);
    await nova.decode().catch(() => {});
    if (link.dataset.selecao !== String(p.id)) return;
    imagem.src = nova.src; imagem.dataset.original = p.foto; imagem.alt = [g.nome, rotuloVariante(p, g.variantes)].filter(Boolean).join(" — ");
    imagem.getAnimations().forEach(a => a.cancel());
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) imagem.animate([{opacity:.3},{opacity:1}], {duration:400,easing:"ease-in-out"});
  });
}).catch((e) => { alvo.outerHTML = `<p class="cat-vazio">${esc(e.message)}</p>`; });
