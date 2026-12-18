/* Site › Categorias: filtro "Filtre por… | Material | Estilo | Customizáveis" (14/12/2026).
   Sem filtro, ficam as categorias de sempre; com filtro, as peças que passam, agrupadas por categoria. */
import { rpc, esc, foto } from "./site.js?v=20261215-marketing";

const barra = document.getElementById("capasFiltro"), capas = document.getElementById("capas"), saida = document.getElementById("capasResultado");
const chave = (v) => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const m = (v) => Number(v) > 0.015 ? String(Math.round(Number(v) * 100)) : "";
const medidas = (p) => { const l = m(p.largura), a = m(p.altura), f = m(p.profundidade); return l || a || f ? `(L) ${l || "–"} × (A) ${a || "–"} × (P) ${f || "–"} cm` : ""; };
const nomeDe = (p) => [p.produto_base, p.produto].filter(Boolean).join(" ").trim() || p.descricao_total || "Peça do acervo";
const semCor = (n, c) => (c && n.toLowerCase().endsWith(String(c).trim().toLowerCase())) ? n.slice(0, -String(c).trim().length).trim() : n;
const CAMPOS = [["material", "Material"], ["estilo", "Estilo"]];
const filtro = { material: new Set(), estilo: new Set(), cust: false, aberto: "", q: chave(new URLSearchParams(location.search).get("q")) };
const casaPesquisa = (g) => !filtro.q || filtro.q.split(" ").every((w) => g.busca.includes(w));
let grupos = [];

const passa = (g, sem) => CAMPOS.every(([c]) => c === sem || !filtro[c].size || g.pecas.some((p) => filtro[c].has(chave(p[c]))))
  && (sem === "cust" || !filtro.cust || g.pecas.some((p) => p.customizavel)) && casaPesquisa(g);
const ativo = () => filtro.material.size || filtro.estilo.size || filtro.cust || filtro.q;
function opcoes(campo, lista) {
  const o = new Map();
  for (const g of lista) for (const k of new Set(g.pecas.map((p) => chave(p[campo])).filter(Boolean))) {
    const x = o.get(k) || { k, rot: String(g.pecas.find((p) => chave(p[campo]) === k)[campo]).trim(), n: 0 }; x.n++; o.set(k, x);
  }
  return [...o.values()].sort((a, b) => a.rot.localeCompare(b.rot, "pt-BR"));
}
const seta = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
function pintarBarra() {
  const campos = CAMPOS.filter(([c]) => opcoes(c, grupos).length > 1);
  const nCust = grupos.filter((g) => passa(g, "cust") && g.pecas.some((p) => p.customizavel)).length;
  const temCust = grupos.some((g) => g.pecas.some((p) => p.customizavel));
  barra.hidden = !campos.length && !temCust;
  barra.innerHTML = `<span class="cf-rotulo">Filtre por...</span>
    ${campos.map(([c, rot]) => `<div class="cf-campo"><button type="button" class="cf-botao${filtro[c].size ? " ativo" : ""}" data-cf-abrir="${c}" aria-expanded="${filtro.aberto === c}">${rot}${filtro[c].size ? ` <b>${filtro[c].size}</b>` : ""} ${seta}</button>
      <div class="cf-painel" ${filtro.aberto === c ? "" : "hidden"}>${opcoes(c, grupos.filter((g) => passa(g, c))).map((o) => `<label><input type="checkbox" data-cf-campo="${c}" value="${esc(o.k)}" ${filtro[c].has(o.k) ? "checked" : ""}> ${esc(o.rot)} <small>${o.n}</small></label>`).join("")}</div></div>`).join("")}
    ${temCust ? `<button type="button" class="cf-botao${filtro.cust ? " ativo" : ""}" data-cf-cust aria-pressed="${filtro.cust}" ${!filtro.cust && !nCust ? "disabled" : ""}>Customizáveis <small class="cf-n">${nCust}</small></button>` : ""}
    ${filtro.material.size || filtro.estilo.size || filtro.cust ? '<button type="button" class="cf-limpar" data-cf-limpar>Limpar</button>' : ""}`;
}
function pintarResultado() {
  capas.hidden = !!ativo(); saida.hidden = !ativo();
  if (!ativo()) { saida.innerHTML = ""; return; }
  const porCat = new Map();
  for (const g of grupos.filter((g) => passa(g))) (porCat.get(g.cat) || porCat.set(g.cat, []).get(g.cat)).push(g);
  const total = [...porCat.values()].reduce((s, l) => s + l.length, 0);
  saida.innerHTML = `<p class="cf-resumo" role="status">${total ? `${total} ${total === 1 ? "peça" : "peças"} em ${porCat.size} ${porCat.size === 1 ? "categoria" : "categorias"}` : (filtro.q ? "Nenhuma peça encontrada. Tente outro nome, cor ou material." : "Nenhuma peça com esses filtros.")}</p>`
    + [...porCat].map(([cat, l]) => `<section class="cf-grupo"><h2><a href="categoria.html?c=${encodeURIComponent(cat)}">${esc(cat)}</a> <small>${l.length}</small></h2>
      <div class="pecas-cat">${l.map((g) => `<article class="p"><a class="q" href="item.html?id=${encodeURIComponent(g.capa.id)}&c=${encodeURIComponent(cat)}" aria-label="Ver detalhes de ${esc(g.nome)}"><img loading="lazy" src="${esc(foto(g.capa.foto_url, 640))}" alt="${esc(g.nome)}"></a>
        <h3>${esc(g.nome)}</h3>${g.medidas ? `<small>${esc(g.medidas)}</small>` : ""}${g.pecas.length > 1 ? `<small>${g.pecas.length} opções</small>` : ""}</article>`).join("")}</div></section>`).join("");
}
const pintar = () => { pintarBarra(); pintarResultado(); };

if (barra && capas && saida) rpc("catalogo_publico_carregar").then((d) => {
  const itens = (d?.itens || []).filter((p) => p.foto_url && p.categoria)
    .sort((a, b) => (a.categoria_ordem ?? 1e9) - (b.categoria_ordem ?? 1e9) || String(a.categoria).localeCompare(String(b.categoria), "pt-BR")
      || (a.ordem_exposicao_site ?? 1e9) - (b.ordem_exposicao_site ?? 1e9));
  const mapa = new Map();
  for (const p of itens) {
    const nome = semCor(nomeDe(p), p.cor), k = p.categoria + "|" + nome.toLowerCase() + "|" + medidas(p);
    if (!mapa.has(k)) mapa.set(k, { cat: p.categoria, nome, medidas: medidas(p), capa: p, pecas: [] });
    mapa.get(k).pecas.push(p);
  }
  grupos = [...mapa.values()].map((g) => ({ ...g, busca: chave([g.cat, g.nome, g.medidas, ...g.pecas.flatMap((p) => [p.cor, p.material, p.estilo, p.subcategoria, p.referencia, p.descricao_complementar])].filter(Boolean).join(" ")) }));
  pintar();
}).catch(() => { barra.hidden = true; });

barra?.addEventListener("click", (e) => {
  const abrir = e.target.closest("[data-cf-abrir]");
  if (abrir) { filtro.aberto = filtro.aberto === abrir.dataset.cfAbrir ? "" : abrir.dataset.cfAbrir; pintarBarra(); return; }
  if (e.target.closest("[data-cf-cust]")) { filtro.cust = !filtro.cust; filtro.aberto = ""; pintar(); return; }
  if (e.target.closest("[data-cf-limpar]")) { CAMPOS.forEach(([c]) => filtro[c].clear()); filtro.cust = false; filtro.aberto = ""; pintar(); }
});
barra?.addEventListener("change", (e) => {
  const cx = e.target.closest("[data-cf-campo]"); if (!cx) return;
  const s = filtro[cx.dataset.cfCampo]; cx.checked ? s.add(cx.value) : s.delete(cx.value);
  pintar(); barra.querySelector(`[data-cf-campo="${cx.dataset.cfCampo}"][value="${CSS.escape(cx.value)}"]`)?.focus();
});
window.addEventListener("site-pesquisa", (e) => { filtro.q = chave(e.detail); if (grupos.length) pintar(); });
document.addEventListener("click", (e) => { if (filtro.aberto && !e.composedPath().includes(barra)) { filtro.aberto = ""; pintarBarra(); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && filtro.aberto) { filtro.aberto = ""; pintarBarra(); } });
