/* Site: peças de uma categoria (13/12/2026). Só nome, foto e medidas (sem preço nem estoque).
   A mesma peça em cores diferentes vira um cartão só, com as cores embaixo. */
import { rpc, esc, foto } from "./site.js?v=20261213-pesquisa";

const nome = new URLSearchParams(location.search).get("c") || "";
const alvo = document.getElementById("pecas");
document.getElementById("catNome").textContent = nome || "Categoria";
document.title = (nome || "Categoria") + " · Chiavari Móveis para Eventos";

const m = (v) => Number(v) > 0.015 ? String(Math.round(Number(v) * 100)) : ""; // 0,01 m = medida não cadastrada
const medidas = (p) => { const l = m(p.largura), a = m(p.altura), f = m(p.profundidade); return l || a || f ? `(L) ${l || "–"} × (A) ${a || "–"} × (P) ${f || "–"} cm` : ""; };
// tira a cor do fim do nome para juntar as variações
const semCor = (p) => { const n = String(p.nome || ""); const c = String(p.cor || "").trim(); return c && n.toLowerCase().endsWith(c.toLowerCase()) ? n.slice(0, -c.length).trim() : n; };

if (!nome) alvo.outerHTML = '<p class="cat-vazio">Escolha uma categoria em <a href="catalogo.html"><u>Categorias</u></a>.</p>';
else rpc("site_itens", { p_categoria: nome }).then((l) => {
  const grupos = new Map();
  for (const p of l || []) {
    const k = semCor(p).toLowerCase() + "|" + medidas(p);
    if (!grupos.has(k)) grupos.set(k, { nome: semCor(p), medidas: medidas(p), pecas: [] });
    grupos.get(k).pecas.push(p);
  }
  const lista = [...grupos.values()].map((g) => {
    const variantes = [...new Map(g.pecas.filter(p => p.foto).map(p => [String(p.cor || p.id).trim().toLocaleLowerCase("pt-BR"), p])).values()];
    return { ...g, variantes, capa: variantes[0] };
  }).filter((g) => g.capa);
  if (!lista.length) { alvo.outerHTML = '<p class="cat-vazio">Nenhuma peça nesta categoria por enquanto.</p>'; return; }
  alvo.innerHTML = lista.map((g, i) => {
    return `<article class="p" data-grupo="${i}"><a class="q" href="item.html?id=${encodeURIComponent(g.capa.id)}&c=${encodeURIComponent(nome)}" aria-label="Ver detalhes de ${esc(g.nome)}"><img loading="lazy" src="${esc(foto(g.capa.foto, 640))}" alt="${esc(g.nome)}"></a>
      <h3>${esc(g.nome)}</h3>${g.medidas ? `<small>${esc(g.medidas)}</small>` : ""}
      ${g.variantes.length > 1 ? `<div class="categoria-cores" role="group" aria-label="Cores disponíveis de ${esc(g.nome)}">${g.variantes.map((p,j) => {
        const rotulo = p.cor || `Opção ${j + 1}`;
        return `<button type="button" data-variante="${j}" aria-pressed="${j === 0}" aria-label="Ver ${esc(rotulo)}" title="${esc(rotulo)}"><img src="${esc(foto(p.foto,160))}" alt="" loading="lazy" decoding="async"></button>`;
      }).join("")}</div>` : ""}</article>`;
  }).join("");
  alvo.addEventListener("click", async e => {
    const botao = e.target.closest("[data-variante]");
    if (!botao) return;
    const cartao = botao.closest("[data-grupo]"), g = lista[Number(cartao.dataset.grupo)];
    const p = g.variantes[Number(botao.dataset.variante)], link = cartao.querySelector(".q"), imagem = link.querySelector("img");
    cartao.querySelectorAll("[data-variante]").forEach(b => b.setAttribute("aria-pressed", String(b === botao)));
    link.href = `item.html?id=${encodeURIComponent(p.id)}&c=${encodeURIComponent(nome)}`;
    link.dataset.selecao = String(p.id);
    const nova = new Image(); nova.src = foto(p.foto,640);
    await nova.decode().catch(() => {});
    if (link.dataset.selecao !== String(p.id)) return;
    imagem.src = nova.src; imagem.alt = [g.nome,p.cor].filter(Boolean).join(" — ");
    imagem.getAnimations().forEach(a => a.cancel());
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) imagem.animate([{opacity:.3},{opacity:1}], {duration:400,easing:"ease-in-out"});
  });
}).catch((e) => { alvo.outerHTML = `<p class="cat-vazio">${esc(e.message)}</p>`; });
