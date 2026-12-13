/* A rolagem percorre os estilos reais do acervo, sem prender a roda do mouse. */
import { rpc, esc, foto } from "./site.js?v=20261213-pesquisa";

const opcoes = document.getElementById("estilosOpcoes");
const pecas = document.getElementById("estilosPecas");
const vitrine = document.getElementById("estilosVitrine");
const secao = document.getElementById("estilos");
const fixo = secao?.querySelector(".estilos-fixo");
const anuncio = document.getElementById("estilosAnuncio");
const tituloSecao = document.getElementById("tituloEstilos");
const tituloOriginal = tituloSecao?.innerHTML;
const tituloPersonalizaveis = 'Também personalizamos<br>para ficar <em>do seu jeito</em>';
const normalizar = (v) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();
const seta = '<svg class="estilo-seta" viewBox="0 0 48 36" aria-hidden="true"><path class="traco" d="M3 33c6-9 13-16 22-21 4-2 8-3 12-4"/><path class="ponta" d="M34 3.5l7.5 3.8-5.6 6"/></svg>';

if (opcoes && pecas) {
  const reduzido = matchMedia("(prefers-reduced-motion: reduce)");
  const fotosPreparadas = new Map();
  let grupos = [], atual = -1, quadro = 0, passo = 0;
  function prepararFoto(p, prioridade = "auto") {
    const url = foto(p.foto_url, 900);
    if (!fotosPreparadas.has(url)) {
      const imagem = new Image();
      imagem.decoding = "async";
      imagem.fetchPriority = prioridade;
      imagem.src = url;
      fotosPreparadas.set(url, imagem.decode().catch(() => {}));
    }
    return fotosPreparadas.get(url);
  }
  function progredir(valor) {
    const progresso = Math.max(0, Math.min(1, valor));
    opcoes.style.setProperty("--andamento", progresso);
    // Pequeno deslocamento decorativo, usando o mesmo quadro da rolagem.
    fixo.style.setProperty("--contorno-lado", `${reduzido.matches ? 0 : progresso * -28}px`);
    fixo.style.setProperty("--contorno-acervo", `${reduzido.matches ? 0 : progresso * 32}px`);
    opcoes.querySelector(".estilos-progresso")?.setAttribute("aria-valuenow", String(Math.round(progresso * 100)));
  }
  function medirLinha() {
    const botoes = [...opcoes.querySelectorAll("[data-estilo]")];
    if (!botoes.length) return;
    const primeiro = botoes[0], ultimo = botoes.at(-1);
    const inicio = primeiro.offsetLeft + primeiro.offsetWidth / 2;
    const fim = ultimo.offsetLeft + ultimo.offsetWidth / 2;
    opcoes.style.setProperty("--linha-inicio", `${inicio}px`);
    opcoes.style.setProperty("--linha-tamanho", `${Math.max(0, fim - inicio)}px`);
    opcoes.style.setProperty("--linha-y", `${primeiro.offsetTop + primeiro.offsetHeight - 5}px`);
  }
  async function pintar(indice) {
    if (indice === atual || !grupos[indice]) return;
    atual = indice;
    const grupo = grupos[atual];
    opcoes.querySelectorAll("[data-estilo]").forEach((b, i) => {
      b.setAttribute("aria-pressed", String(i === atual));
      b.classList.toggle("percorrido", i <= atual);
    });
    if (matchMedia("(max-width: 760px)").matches) {
      const escolhido = opcoes.querySelector(`[data-estilo="${atual}"]`);
      opcoes.scrollTo({ left: escolhido.offsetLeft + escolhido.offsetWidth / 2 - opcoes.clientWidth / 2, behavior: reduzido.matches ? "instant" : "smooth" });
    }
    progredir(grupos.length > 1 ? atual / (grupos.length - 1) : 1);
    anuncio.textContent = grupo.nome;
    vitrine.setAttribute("aria-label", grupo.personalizaveis ? "Móveis personalizáveis" : `Peças do estilo ${grupo.nome}`);
    const itens = grupo.itens.slice(0, 10);
    await Promise.all(itens.map((p) => prepararFoto(p)));
    // Uma rolagem rápida pode pedir outro estilo durante o carregamento.
    if (atual !== indice) return;
    const novoTitulo = grupo.personalizaveis ? tituloPersonalizaveis : tituloOriginal;
    if (tituloSecao.innerHTML !== novoTitulo) {
      tituloSecao.getAnimations().forEach((a) => a.cancel());
      tituloSecao.innerHTML = novoTitulo;
      if (!reduzido.matches) tituloSecao.animate([{ opacity: .3 }, { opacity: 1 }], { duration: 700, easing: "ease-in-out" });
    }
    const anteriores = [...pecas.querySelectorAll(".estilo-foto")].map((el) => [...el.querySelectorAll("img")].map((imagem) => {
      const copia = imagem.cloneNode(true);
      copia.style.opacity = getComputedStyle(imagem).opacity;
      return copia;
    }));
    // Dez peças em áreas separadas, sem cartões ou links.
    pecas.innerHTML = itens.map((p) => {
      const titulo = [p.produto_base, p.produto].filter(Boolean).join(" ").trim() || p.descricao_total || "Peça do acervo";
      return `<figure class="estilo-peca" tabindex="0" aria-label="${esc(titulo)}"><div class="estilo-foto"><img class="estilo-foto-atual" src="${esc(foto(p.foto_url, 900))}" alt="${esc(titulo)}" loading="eager" decoding="async"></div><figcaption class="estilo-descricao">${seta}<h4>${esc(titulo)}</h4></figcaption></figure>`;
    }).join("");
    pecas.querySelectorAll(".estilo-foto").forEach((el, i) => {
      const antigas = anteriores[i] || [], nova = el.querySelector("img");
      if (reduzido.matches || !antigas.length || (antigas.length === 1 && antigas[0].src === nova.src && Number(antigas[0].style.opacity) === 1)) return;
      antigas.forEach((antiga) => {
        antiga.className = "estilo-foto-anterior";
        antiga.alt = "";
        antiga.setAttribute("aria-hidden", "true");
      });
      nova.before(...antigas);
      const transicao = nova.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1100, easing: "cubic-bezier(.45,0,.55,1)" });
      const limpar = () => antigas.forEach((antiga) => antiga.remove());
      transicao.finished.then(limpar).catch(limpar);
    });
    vitrine.dataset.estiloVisivel = String(indice);
    // O próximo conjunto já fica decodificado para a troca não esperar a rede.
    grupos[atual + 1]?.itens.slice(0, 10).forEach((p) => prepararFoto(p, "low"));
  }
  function percorrer() {
    quadro = 0;
    if (!passo) return;
    const topoMenu = document.querySelector(".topo").getBoundingClientRect().height;
    const deslocamento = Math.max(0, topoMenu - secao.getBoundingClientRect().top);
    pintar(Math.min(grupos.length - 1, Math.floor(deslocamento / passo)));
    progredir(deslocamento / (passo * (grupos.length - 1)));
  }
  function agendar() { if (!quadro) quadro = requestAnimationFrame(percorrer); }
  function medir() {
    const usarScroll = grupos.length > 1 && !reduzido.matches && innerHeight > 600;
    passo = usarScroll ? Math.max(240, Math.round(innerHeight * .35)) : 0;
    secao.classList.toggle("com-percurso", usarScroll);
    secao.style.height = usarScroll ? `${fixo.offsetHeight + passo * grupos.length}px` : "";
    medirLinha();
    agendar();
  }
  opcoes.addEventListener("click", (e) => {
    const b = e.target.closest("[data-estilo]");
    if (!b) return;
    const indice = Number(b.dataset.estilo);
    if (!passo) { pintar(indice); return; }
    const menu = document.querySelector(".topo").offsetHeight;
    const topo = secao.getBoundingClientRect().top + scrollY;
    // Selecionar um estilo também posiciona o scroll naquela parte do percurso.
    scrollTo({ top: topo - menu + indice * passo + passo * .1, behavior: "smooth" });
  });
  window.addEventListener("scroll", agendar, { passive: true });
  window.addEventListener("resize", medir);
  reduzido.addEventListener("change", medir);
  new ResizeObserver(medir).observe(fixo);
  new ResizeObserver(medirLinha).observe(opcoes);

  rpc("catalogo_publico_carregar").then(async (dados) => {
    if (!Array.isArray(dados?.itens)) throw new Error("Acervo indisponível");
    const mapa = new Map();
    for (const p of dados.itens) {
      if (!p.foto_url || !p.categoria) continue;
      const estilos = Array.isArray(p.estilo) ? p.estilo : String(p.estilo || "").split(/[;,|]/);
      for (const valor of estilos) {
        const estilo = String(valor).trim(), chave = normalizar(estilo);
        if (!chave) continue;
        if (!mapa.has(chave)) mapa.set(chave, { nome: estilo, itens: [], ids: new Set() });
        const g = mapa.get(chave);
        if (!g.ids.has(p.id)) { g.itens.push(p); g.ids.add(p.id); }
      }
    }
    grupos = [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    if (!grupos.length) {
      const publicados = dados.itens.filter((p) => p.foto_url && p.categoria);
      if (!publicados.length) {
        pecas.innerHTML = '<p class="estilos-estado" role="status">Nossa seleção estará disponível em breve. Explore também o catálogo.</p>';
        return;
      }
      grupos = [{ nome: "Todo o acervo", itens: publicados }];
    }
    const personalizaveis = dados.itens.filter((p) => p.foto_url && p.categoria && (p.customizavel === true || p.personalizable === true));
    if (personalizaveis.length) grupos.push({ nome: "Personalizáveis", personalizaveis: true, itens: personalizaveis });
    for (const g of grupos) {
      const categorias = new Map();
      g.itens.forEach((p) => { if (!categorias.has(p.categoria)) categorias.set(p.categoria, []); categorias.get(p.categoria).push(p); });
      const ordem = []; let rodada = 0;
      while (ordem.length < g.itens.length) { for (const lista of categorias.values()) if (lista[rodada]) ordem.push(lista[rodada]); rodada++; }
      g.itens = ordem;
    }
    opcoes.classList.toggle("com-personalizaveis", personalizaveis.length > 0);
    opcoes.setAttribute("aria-label", "Estilos e personalização");
    opcoes.innerHTML = '<div class="estilos-progresso" role="progressbar" aria-label="Progresso pelos estilos e personalização" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div>' + grupos.map((g, i) => `<button type="button" data-estilo="${i}" aria-pressed="false"><span>${esc(g.nome)}</span></button>`).join("");
    medir();
    await pintar(0);
  }).catch(() => {
    pecas.innerHTML = '<p class="estilos-estado" role="status">Não foi possível carregar os estilos agora. Tente atualizar a página ou explore nosso catálogo.</p>';
  }).finally(() => vitrine.setAttribute("aria-busy", "false"));
}
