import { rpc, esc, foto } from "./site.js?v=20261214-sem-inspire";

const barra = document.querySelector(".navegacao");
if (barra && !document.body.classList.contains("item-tela-cheia")) {
  barra.classList.add("com-pesquisa");
  barra.insertAdjacentHTML("beforeend", `<form class="catalogo-pesquisa" role="search" aria-label="Pesquisar no catálogo" autocomplete="off">
    <div class="catalogo-pesquisa-campo"><input type="search" name="q" placeholder="Pesquisar móveis" aria-label="Pesquisar móveis" aria-controls="pesquisaResultados" minlength="2"><button type="submit" aria-label="Pesquisar"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button></div>
    <div class="catalogo-pesquisa-resultados" id="pesquisaResultados" hidden><p role="status" aria-live="polite"></p><div class="catalogo-pesquisa-lista"></div></div>
  </form>`);
  const form = barra.querySelector("form"), input = form.querySelector("input");
  const resultados = form.querySelector("#pesquisaResultados"), status = resultados.querySelector("p"), lista = resultados.querySelector(".catalogo-pesquisa-lista");
  const normalizar = valor => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();
  let acervo, atraso, sequencia = 0;
  const carregar = () => acervo ||= rpc("catalogo_publico_carregar").then(d => {
    if (!Array.isArray(d?.itens)) throw new Error("Acervo indisponível");
    return d.itens.filter(p => p.foto_url && p.categoria).map(p => {
      const nome = [p.produto_base, p.produto].filter(Boolean).join(" ").trim() || p.descricao_total || "Peça do acervo";
      return { ...p, nome, busca: normalizar([nome,p.referencia,p.categoria,p.subcategoria,p.cor,p.material,p.estilo].flat().join(" ")) };
    });
  }).catch(erro => { acervo = null; throw erro; });
  function fechar() { clearTimeout(atraso); sequencia++; resultados.hidden = true; }
  async function pesquisar() {
    clearTimeout(atraso);
    const consulta = normalizar(input.value), pedido = ++sequencia;
    if (consulta.length < 2) { resultados.hidden = true; return; }
    resultados.hidden = false; lista.replaceChildren(); status.textContent = "Pesquisando…";
    try {
      const itens = await carregar();
      if (pedido !== sequencia) return;
      const palavras = consulta.split(" ");
      const encontrados = itens.filter(p => palavras.every(palavra => p.busca.includes(palavra)))
        .sort((a,b) => Number(normalizar(b.nome).startsWith(consulta)) - Number(normalizar(a.nome).startsWith(consulta)) || a.nome.localeCompare(b.nome,"pt-BR"));
      const visiveis = encontrados.slice(0,12);
      status.textContent = encontrados.length ? (encontrados.length > 12 ? `Mostrando 12 de ${encontrados.length} peças. Refine a pesquisa para encontrar outras.` : `${encontrados.length} ${encontrados.length === 1 ? "peça encontrada" : "peças encontradas"}`) : "Nenhuma peça encontrada. Tente outro nome, categoria ou referência.";
      lista.innerHTML = visiveis.map(p => `<a href="item.html?id=${encodeURIComponent(p.id)}&c=${encodeURIComponent(p.categoria)}"><img src="${esc(foto(p.foto_url,180))}" alt="" loading="lazy"><span><strong>${esc(p.nome)}</strong><small>${esc(p.categoria)}${p.cor ? ` · ${esc(p.cor)}` : ""}</small></span></a>`).join("");
    } catch {
      if (pedido !== sequencia) return;
      status.textContent = "Não foi possível pesquisar agora. Tente novamente.";
    }
  }
  form.addEventListener("submit", e => { e.preventDefault(); pesquisar(); });
  input.addEventListener("input", () => {
    fechar();
    if (normalizar(input.value).length >= 2) atraso = setTimeout(pesquisar,180);
  });
  input.addEventListener("focus", e => { if (!form.contains(e.relatedTarget) && normalizar(input.value).length >= 2) pesquisar(); });
  form.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); fechar(); input.focus(); } });
  document.addEventListener("click", e => { if (!form.contains(e.target)) fechar(); });
  document.addEventListener("focusin", e => { if (!form.contains(e.target)) fechar(); });
}
