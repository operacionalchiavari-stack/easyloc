/* Os estilos reais do acervo trocam sozinhos a cada alguns segundos (14/12/2026; antes trocavam pela rolagem).
   Pausa com o mouse ou o foco na seção, fora da tela e com a aba escondida; clicar num estilo vai direto para ele. */
import { rpc, esc, foto } from "./site.js?v=20261214-sem-inspire";

const opcoes = document.getElementById("estilosOpcoes");
const pecas = document.getElementById("estilosPecas");
const vitrine = document.getElementById("estilosVitrine");
const secao = document.getElementById("estilos");
const fixo = secao?.querySelector(".estilos-fixo");
const anuncio = document.getElementById("estilosAnuncio");
const tituloSecao = document.getElementById("tituloEstilos");
const tituloOriginal = tituloSecao?.innerHTML;
const tituloPersonalizaveis = 'Também personalizamos para ficar <em>do seu jeito</em>';
const normalizar = (v) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();
const seta = '<svg class="estilo-seta" viewBox="0 0 48 36" aria-hidden="true"><path class="traco" d="M3 33c6-9 13-16 22-21 4-2 8-3 12-4"/><path class="ponta" d="M34 3.5l7.5 3.8-5.6 6"/></svg>';

if (opcoes && pecas) {
  const reduzido = matchMedia("(prefers-reduced-motion: reduce)");
  const fotosPreparadas = new Map();
  let grupos = [], atual = -1, fotosEstilo = {};
  const QTD = 6;
  const ambiente = document.getElementById("estilosAmbiente");
  // Foto ambientada do estilo: a escolhida em Parâmetros › Catálogo; sem ela, uma ambientada de algum móvel do estilo; senão a da entrada.
  function fotoAmbiente(g) {
    const escolhida = fotosEstilo[g.personalizaveis ? "personalizaveis" : normalizar(g.nome)];
    if (escolhida) return foto(escolhida, 1400);
    for (const p of g.itens) { const f = (p.itens_fotos || []).find((x) => String(x.slot || "").startsWith("galeria") && x.url); if (f) return foto(f.url, 1400); }
    return "fotos/portal.webp";
  }
  function trocarAmbiente(g) {
    if (!ambiente) return;
    const url = fotoAmbiente(g), atualImg = ambiente.querySelector("img.ativa");
    ambiente.querySelector("figcaption").textContent = g.nome;
    if (atualImg?.dataset.url === url) return;
    const img = new Image(); img.alt = `Móveis do estilo ${g.nome} num ambiente`; img.dataset.url = url; img.decoding = "async";
    img.onload = () => { ambiente.querySelectorAll("img:not(.ativa)").forEach((x) => x.remove()); ambiente.prepend(img); requestAnimationFrame(() => { img.classList.add("ativa"); atualImg?.classList.remove("ativa"); setTimeout(() => atualImg?.remove(), 1200); }); };
    img.src = url;
  }
  function prepararFoto(p, prioridade = "auto") {
    const url = foto(p.foto_url, 900);
    if (!fotosPreparadas.has(url)) {
      const imagem = new Image();
      imagem.decoding = "async";
      imagem.crossOrigin = "anonymous";
      imagem.fetchPriority = prioridade;
      imagem.src = url;
      fotosPreparadas.set(url, imagem.decode().catch(() => {}));
    }
    return fotosPreparadas.get(url);
  }
  function progredir(valor) {
    const progresso = Math.max(0, Math.min(1, valor));
    opcoes.style.setProperty("--andamento", progresso);
    // Pequeno deslocamento decorativo dos contornos, acompanhando o estilo da vez.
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
    trocarAmbiente(grupo);
    vitrine.setAttribute("aria-label", grupo.personalizaveis ? "Móveis personalizáveis" : `Peças do estilo ${grupo.nome}`);
    const itens = grupo.itens.slice(0, QTD);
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
      return `<figure class="estilo-peca" tabindex="0" aria-label="${esc(titulo)}"><div class="estilo-foto"><img class="estilo-foto-atual" crossorigin="anonymous" src="${esc(foto(p.foto_url, 900))}" alt="${esc(titulo)}" loading="eager" decoding="async"></div><figcaption class="estilo-descricao">${seta}<h4>${esc(titulo)}</h4></figcaption></figure>`;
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
    grupos[atual + 1]?.itens.slice(0, QTD).forEach((p) => prepararFoto(p, "low"));
    const proxima = grupos[atual + 1] && fotoAmbiente(grupos[atual + 1]); if (proxima) new Image().src = proxima;
  }
  const INTERVALO = 7000;
  let relogio = 0, emCima = false, naTela = false;
  function medir() { secao.classList.remove("com-percurso"); secao.style.height = ""; medirLinha(); }
  function parar() { clearTimeout(relogio); relogio = 0; }
  function programar() {
    parar();
    if (grupos.length < 2 || reduzido.matches || emCima || !naTela || document.hidden) return;
    relogio = setTimeout(() => { relogio = 0; pintar((atual + 1) % grupos.length).finally(programar); }, INTERVALO);
  }
  // O nome do móvel vai no espaço vazio ao lado da foto (ou acima/abaixo), com a seta apontando para o móvel.
  function areaDaFoto(img) {
    const caixa = img.getBoundingClientRect();
    if (!img.naturalWidth || !img.naturalHeight) return caixa;
    const escala = Math.min(caixa.width / img.naturalWidth, caixa.height / img.naturalHeight);
    const w = img.naturalWidth * escala, h = img.naturalHeight * escala;
    const pos = getComputedStyle(img).objectPosition.split(" ")[0];
    const x = pos.startsWith("0") || pos === "left" ? caixa.left : pos.startsWith("100") || pos === "right" ? caixa.right - w : caixa.left + (caixa.width - w) / 2;
    const y = caixa.top + (caixa.height - h) / 2;
    // A foto tem margem branca: usa só a parte em que o móvel aparece.
    const m = conteudoDaFoto(img);
    const r = { left: x + w * m.l, right: x + w * m.r, top: y + h * m.t, bottom: y + h * m.b };
    return { ...r, width: r.right - r.left, height: r.bottom - r.top };
  }
  const conteudos = new Map();
  function conteudoDaFoto(img) {
    const chave = img.currentSrc || img.src;
    if (conteudos.has(chave)) return conteudos.get(chave);
    let m = { l: 0, r: 1, t: 0, b: 1 };
    try {
      const W = 120, H = Math.max(1, Math.round(120 * img.naturalHeight / img.naturalWidth));
      const tela = document.createElement("canvas"); tela.width = W; tela.height = H;
      const c = tela.getContext("2d", { willReadFrequently: true }); c.drawImage(img, 0, 0, W, H);
      const d = c.getImageData(0, 0, W, H).data;
      let l = W, r = -1, t = H, b = -1;
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
        const k = (yy * W + xx) * 4;
        if (d[k + 3] > 20 && (d[k] < 232 || d[k + 1] < 232 || d[k + 2] < 232)) { if (xx < l) l = xx; if (xx > r) r = xx; if (yy < t) t = yy; if (yy > b) b = yy; }
      }
      if (r >= l && b >= t) m = { l: l / W, r: (r + 1) / W, t: t / H, b: (b + 1) / H };
    } catch { /* sem acesso aos pixels: usa a foto inteira */ }
    conteudos.set(chave, m);
    return m;
  }
  function posicionarNome(peca) {
    const rotulo = peca.querySelector(".estilo-descricao"), img = peca.querySelector(".estilo-foto-atual");
    if (!rotulo || !img) return;
    const fig = peca.getBoundingClientRect(), area = areaDaFoto(img);
    const zoom = fig.width / (peca.offsetWidth || fig.width) || 1;
    const px = (v) => `${Math.round(v / zoom)}px`;
    // Tudo em que o nome não pode encostar: as fotos (inclusive a do próprio móvel), a barra dos estilos e o botão.
    const obstaculos = [...pecas.querySelectorAll(".estilo-foto-atual")].map(areaDaFoto);
    [opcoes, ...secao.querySelectorAll("a")].forEach((el) => { if (el && !pecas.contains(el)) obstaculos.push(el.getBoundingClientRect()); });
    const limite = secao.getBoundingClientRect();
    const larg = Math.max(area.width, Math.min(fig.width, 230 * zoom));
    const centroX = Math.min(Math.max(area.left + area.width / 2 - larg / 2, limite.left + 4), limite.right - larg - 4) - fig.left;
    const yLado = Math.max(0, area.top - fig.top + area.height * .18);
    // Espaço livre de cada lado da foto, até a próxima foto ou a borda da seção, na altura do móvel.
    const outros = obstaculos.filter((o) => o.left !== area.left || o.top !== area.top);
    const mesmaAltura = (o) => o.bottom > area.top && o.top < area.bottom;
    let ateEsq = area.left - limite.left, ateDir = limite.right - area.right;
    outros.forEach((o) => { if (!mesmaAltura(o)) return; if (o.right <= area.left) ateEsq = Math.min(ateEsq, area.left - o.right); if (o.left >= area.right) ateDir = Math.min(ateDir, o.left - area.right); });
    const largEsq = Math.min(260 * zoom, ateEsq - 8 * zoom), largDir = Math.min(260 * zoom, ateDir - 8 * zoom);
    const opcoesLado = [
      ["esq", { left: px(area.left - fig.left - largEsq - 4 * zoom), width: px(largEsq), top: px(yLado) }],
      ["dir", { left: px(area.right - fig.left + 4 * zoom), width: px(largDir), top: px(yLado) }],
      ["cima", { left: px(centroX), width: px(larg), bottom: px(fig.bottom - area.top) }],
      ["baixo", { left: px(centroX), width: px(larg), top: px(area.bottom - fig.top) }],
    ];
    const titulo = rotulo.querySelector("h4");
    let melhor = null;
    for (const [lado, estilo] of opcoesLado) {
      rotulo.dataset.lado = lado;
      Object.assign(rotulo.style, { left: "", right: "", top: "", bottom: "", width: "" }, estilo, { transform: "none", transition: "none" });
      const r = titulo.getBoundingClientRect(), seta = rotulo.querySelector(".estilo-seta").getBoundingClientRect();
      const caixa = { left: Math.min(r.left, seta.left), right: Math.max(r.right, seta.right), top: Math.min(r.top, seta.top), bottom: Math.max(r.bottom, seta.bottom) };
      let bate = 0;
      obstaculos.forEach((o) => { const x = Math.min(caixa.right, o.right) - Math.max(caixa.left, o.left), y = Math.min(caixa.bottom, o.bottom) - Math.max(caixa.top, o.top); if (x > 0 && y > 0) bate += x * y; });
      if (caixa.left < limite.left || caixa.right > limite.right || caixa.top < limite.top || caixa.bottom > limite.bottom) bate += 1e7;
      if (r.width < 90 * zoom) bate += 1e6;
      const altura = caixa.bottom - caixa.top;
      if (!melhor || bate < melhor.bate || (bate === melhor.bate && altura < melhor.altura - 2)) melhor = { lado, estilo, bate, altura };
    }
    rotulo.dataset.lado = melhor.lado;
    Object.assign(rotulo.style, { left: "", right: "", top: "", bottom: "", width: "", transform: "", transition: "" }, melhor.estilo);
  }
  pecas.addEventListener("pointerover", (e) => { const peca = e.target.closest?.(".estilo-peca"); if (peca && !peca.contains(e.relatedTarget)) posicionarNome(peca); });
  pecas.addEventListener("focusin", (e) => { const peca = e.target.closest?.(".estilo-peca"); if (peca) posicionarNome(peca); });
  opcoes.addEventListener("click", (e) => {
    const b = e.target.closest("[data-estilo]");
    if (!b) return;
    parar(); pintar(Number(b.dataset.estilo)).finally(programar);
  });
  window.addEventListener("resize", medir);
  reduzido.addEventListener("change", programar);
  fixo.addEventListener("pointerenter", () => { emCima = true; parar(); });
  fixo.addEventListener("pointerleave", () => { emCima = false; programar(); });
  fixo.addEventListener("focusin", () => { emCima = true; parar(); });
  fixo.addEventListener("focusout", (e) => { if (!fixo.contains(e.relatedTarget)) { emCima = false; programar(); } });
  document.addEventListener("visibilitychange", programar);
  new IntersectionObserver(([e]) => { naTela = e.isIntersecting; programar(); }, { threshold: .2 }).observe(secao);
  new ResizeObserver(medir).observe(fixo);
  new ResizeObserver(medirLinha).observe(opcoes);

  Promise.all([rpc("catalogo_publico_carregar"), rpc("site_estilos_fotos").catch(() => ({}))]).then(async ([dados, fotosSalvas]) => {
    fotosEstilo = fotosSalvas && typeof fotosSalvas === "object" ? fotosSalvas : {};
    if (!Array.isArray(dados?.itens)) throw new Error("Acervo indisponível");
    const mapa = new Map();
    for (const p of dados.itens) {
      if (!p.foto_url || !p.categoria) continue;
      const estilos = Array.isArray(p.estilo) ? p.estilo : String(p.estilo || "").split(/[;,|]/);
      for (const valor of estilos) {
        const estilo = String(valor).trim(), chave = normalizar(estilo);
        if (!chave) continue;
        if (!mapa.has(chave)) mapa.set(chave, { nome: estilo, itens: [], ids: new Set(), fotos: new Set() });
        const g = mapa.get(chave);
        if (!g.ids.has(p.id) && !g.fotos.has(p.foto_url)) { g.itens.push(p); g.ids.add(p.id); g.fotos.add(p.foto_url); }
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
    programar();
  }).catch(() => {
    pecas.innerHTML = '<p class="estilos-estado" role="status">Não foi possível carregar os estilos agora. Tente atualizar a página ou explore nosso catálogo.</p>';
  }).finally(() => vitrine.setAttribute("aria-busy", "false"));
}
