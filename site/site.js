/* Site da Chiavari: cabeçalho, rodapé e os dados públicos (categorias e matérias). Comum a todas as páginas. */
const EMPRESA = "bb1260f0-99cd-4d17-ab9b-23c299b4c50b"; // Chiavari, sempre (existe outra empresa no mesmo banco)
const API = "https://awemuohtvwvrdzfxwrmd.supabase.co", CHAVE = "sb_publishable_tlm-v5vvX9jgChODJmDCtw_JqMxLtpZ";
// O catálogo deixou de ser uma tela separada (13/12/2026): o site é a entrada. Categoria abre categoria.html.
const categoria = (nome) => "categoria.html?c=" + encodeURIComponent(nome);
const SESSAO = "chiavari_site_sessao"; // {token, nome, expira}
export const sessao = () => { try { const s = JSON.parse(localStorage.getItem(SESSAO) || "null"); return s && s.expira > Date.now() ? s : null; } catch { return null; } };
const ENDERECO = "Estrada União e Indústria, 15500, Itaipava, Petrópolis - RJ";
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pagina = document.body.dataset.pagina;

const MENU = [["home", "index.html", "Início"], ["historia", "nossa-historia.html", "Nossa história"], ["trabalho", "como-trabalhamos.html", "Como trabalhamos"], ["catalogo", "catalogo.html", "Catálogo"], ["modulo3d", "modulo-3d.html", "Módulo 3D"], ["lista", "lista.html", "Meus pedidos"], ["midia", "midia.html", "Mídia"], ["contato", "#contato", "Contato"]];
if (pagina === "home" && location.hash === "#acervo") location.replace("catalogo.html");

document.body.insertAdjacentHTML("afterbegin", `<header class="topo">
  <a class="marca" href="index.html" aria-label="Chiavari, página inicial"><img src="fotos/logo-branca.webp" alt="Chiavari Móveis para Eventos" width="175" height="50"></a>
  <nav id="menu" aria-label="Principal">${MENU.map(([k, h, t]) => `<a href="${h}"${k === "modulo3d" ? ' data-acesso-3d hidden' : k === "lista" ? ' data-conta hidden' : ""}${k === pagina ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
  <div class="contas" id="contas"></div>
  <button class="abrir" type="button" aria-label="Menu" aria-expanded="false" aria-controls="menu"><svg viewBox="0 0 24 24"><path d="M3 7h18M3 12h18M3 17h18"/></svg></button>
</header>`);

// Caminho da página e retorno seguro quando ela foi aberta diretamente.
if (pagina !== "home") {
  const arquivo = location.pathname.split("/").pop();
  const nomeCategoria = new URLSearchParams(location.search).get("c") || "Categoria";
  const caminho = [{ nome: "Início", href: "index.html" }];
  if (arquivo === "item.html") {
    caminho.push({ nome: "Catálogo", href: "catalogo.html" }, { nome: "Peça" });
  } else if (arquivo === "categoria.html") {
    caminho.push({ nome: "Catálogo", href: "catalogo.html" }, { nome: nomeCategoria });
  } else {
    caminho.push({ nome: MENU.find(([chave]) => chave === pagina)?.[2] || ({ entrar: "Entrar" }[pagina] || "Página") });
  }
  const anterior = caminho.at(-2).href;
  const telaCheia = document.body.classList.contains("item-tela-cheia");
  $("main")?.insertAdjacentHTML("afterbegin", `<nav class="navegacao" aria-label="${telaCheia ? "Navegação do item" : "Caminho de navegação"}">
    ${telaCheia ? '<a class="item-marca" href="index.html" aria-label="Chiavari, página inicial"><img src="fotos/logo-branca.webp" alt="Chiavari Móveis para Eventos" width="175" height="50"></a>' : ""}
    <a class="navegacao-voltar" href="${anterior}" data-voltar><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>Voltar</a>
    ${telaCheia ? "" : `<ol>${caminho.map((parte) => `<li>${parte.href ? `<a href="${parte.href}">${esc(parte.nome)}</a>` : `<span aria-current="page">${esc(parte.nome)}</span>`}</li>`).join("")}</ol>`}
  </nav>`);
  // Título da página (Categorias, nome da categoria) na mesma linha de "Voltar · Início / Catálogo", no centro.
  const titulo = !telaCheia && $(".cat-topo h1, #acervo > .titulo-cat");
  if (titulo) {
    const secao = titulo.closest(".cat-topo");
    titulo.classList.add("navegacao-titulo");
    $(".navegacao").append(titulo);
    secao?.remove();
  }
  $("[data-voltar]")?.addEventListener("click", (evento) => {
    if (evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
    const origem = document.referrer ? new URL(document.referrer) : null;
    const pasta = location.pathname.slice(0, location.pathname.lastIndexOf("/") + 1);
    if (history.length > 1 && origem?.origin === location.origin && origem.pathname.startsWith(pasta)) {
      evento.preventDefault();
      history.back();
    }
  });
}

export function caminhoItem(nome, categoria) {
  const trilha = $(".navegacao ol"), voltar = $("[data-voltar]");
  const href = "categoria.html?c=" + encodeURIComponent(categoria);
  if (trilha) trilha.innerHTML = `<li><a href="index.html">Início</a></li><li><a href="catalogo.html">Catálogo</a></li>${categoria ? `<li><a href="${href}">${esc(categoria)}</a></li>` : ""}<li><span aria-current="page">${esc(nome)}</span></li>`;
  if (voltar) voltar.href = categoria ? href : "catalogo.html";
}

document.body.insertAdjacentHTML("beforeend", `<footer class="contato" id="contato">
  <div class="g">
    <div><h2>Vamos celebrar juntos?</h2><a class="bt" href="https://wa.me/5524992036652" target="_blank" rel="noopener">Falar no WhatsApp</a></div>
    <div><h3>Fale com a gente</h3><p><a href="tel:+552422222778">(24) 2222-2778</a><br><a href="tel:+5521993277043">(21) 99327-7043</a><br><a href="tel:+5524992036652">(24) 99203-6652</a><br><a href="mailto:contato@chiavari.com.br">contato@chiavari.com.br</a></p></div>
    <div><h3>Onde estamos</h3><p>Condomínio Oswaldo Cruz, galpão 8<br>Estrada União e Indústria, 15.500<br>Itaipava, Petrópolis, RJ<br><a class="rota" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ENDERECO)}" target="_blank" rel="noopener">Como chegar</a></p></div>
    <iframe title="Mapa: onde fica a Chiavari" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://maps.google.com/maps?q=${encodeURIComponent(ENDERECO)}&t=h&z=17&hl=pt-BR&output=embed"></iframe>
  </div>
  <div class="fim"><span>© ${new Date().getFullYear()} Chiavari Móveis para Eventos</span><a href="#" data-topo>Voltar ao início</a></div>
</footer>`);

const topo = $(".topo"), abrir = $(".abrir");
abrir.addEventListener("click", () => abrir.setAttribute("aria-expanded", topo.classList.toggle("aberto")));
document.addEventListener("click", (e) => {
  const a = e.target.closest("a,button");
  if (!a) return;
  if (a.closest("nav")) { topo.classList.remove("aberto"); abrir.setAttribute("aria-expanded", "false"); }
  if (a.matches("[data-sair]")) sairDaConta();
  if (a.matches("[data-topo]")) { e.preventDefault(); scrollTo({ top: 0 }); }
});
// Canto superior direito: Entrar / Cadastre-se, ou "Olá, nome" + Sair.
const volta = encodeURIComponent(location.pathname.split("/").pop() + location.search + location.hash);
let perfilConta = null;
function pintarConta() {
  if (!$("#contas")) return;
  const s = sessao(), el = $("#contas");
  document.querySelectorAll("[data-conta]").forEach(a => a.hidden = !s);
  const nome = perfilConta?.nome || s?.nome || "", imagem = perfilConta?.foto_url;
  const avatar = /^https?:\/\//i.test(imagem || "")
    ? `<img class="perfil-foto" src="${esc(imagem)}" alt="Foto de ${esc(nome)}" width="56" height="56">`
    : `<span class="perfil-foto perfil-inicial" aria-hidden="true">${esc(nome.trim().charAt(0).toLocaleUpperCase("pt-BR"))}</span>`;
  el.innerHTML = s
    ? `${perfilConta?.exclusivo ? '<span class="site-creditos" id="siteCreditos"></span>' : ""}<div class="perfil" title="${esc(nome)}">${avatar}<span class="ola">Olá, ${esc(nome.split(" ")[0])}</span></div><button class="conta" type="button" data-sair>Sair</button>`
    : `<a class="conta" href="entrar.html?volta=${volta}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>Entrar</a><a class="conta cheia" href="entrar.html?criar=1&volta=${volta}">Cadastre-se</a>`;
  if (perfilConta?.exclusivo) window.CatalogCredits?.refresh().catch(() => {});
}

const foto = (url, w) => url.replace("/object/public/", "/render/image/public/").split("?")[0] + `?width=${w}&quality=80&resize=contain`;

export const rpc = (nome, args = {}) => fetch(API + "/rest/v1/rpc/" + nome, { method: "POST", headers: { apikey: CHAVE, "content-type": "application/json" }, body: JSON.stringify({ p_empresa_id: EMPRESA, ...args }) })
  .then(async (r) => { const j = await r.json().catch(() => null); if (r.ok) return j; throw new Error(j?.message || "Não foi possível falar com o servidor."); });
// chamada sem p_empresa_id (funções que recebem o token)
export const chamar = (nome, corpo) => fetch(API + "/rest/v1/rpc/" + nome, { method: "POST", headers: { apikey: CHAVE, "content-type": "application/json" }, body: JSON.stringify(corpo) })
  .then(async (r) => { const j = await r.json().catch(() => null); if (r.ok) return j; throw new Error(j?.message || "Não foi possível falar com o servidor."); });
localStorage.removeItem("chiavari_site_lista");
export const sairDaConta = () => { localStorage.removeItem(SESSAO); sessionStorage.removeItem("catalogo_token"); perfilConta = null; document.querySelectorAll("[data-acesso-3d]").forEach(el => el.hidden = true); pintarConta(); window.dispatchEvent(new Event("site-saiu")); };
window.addEventListener("storage", e => { if (e.key === SESSAO && !sessao()) sairDaConta(); });
window.addEventListener("pageshow", e => { if (e.persisted && !sessao()) sairDaConta(); });
export { EMPRESA, esc, foto, SESSAO, API, CHAVE };
pintarConta();

// A liberação vem do banco a cada página; nunca é deduzida do login ou do perfil escolhido no cadastro.
export const acessoConta = (async () => {
  const s = sessao();
  if (!s) return null;
  try {
    const quem = await chamar("site_quem", { p_token: s.token });
    if (sessao()?.token !== s.token) return null;
    if (!quem || quem.empresa_id !== EMPRESA) { sairDaConta(); return null; }
    perfilConta = quem;
    pintarConta();
    document.querySelectorAll("[data-acesso-3d]").forEach(el => el.hidden = quem.modulo3d !== true);
    if (quem.exclusivo === true) prepararCreditos().catch(() => {});
    return quem;
  } catch { return null; }
})();

let creditosCarregando;
export async function prepararCreditos() {
  if (!perfilConta?.exclusivo || !sessao()) return null;
  if (!creditosCarregando) creditosCarregando = (async () => {
    const css = document.createElement("link"); css.rel = "stylesheet";
    css.href = "../Modulos/Comercial/Catalogo/catalogo-creditos.css?v=20261214-site";
    document.head.append(css);
    window.CatalogCreditsConfig = {
      getToken: () => sessao()?.token,
      isExternal: () => Boolean(sessao() && perfilConta?.exclusivo),
      getHost: () => document.getElementById("siteCreditos"),
      client: {
        rpc: async (nome, args) => { try { return {data:await chamar(nome,args),error:null}; } catch (error) { return {data:null,error}; } },
        functions: {invoke: async (nome, options) => {
          try {
            const r = await fetch(API + "/functions/v1/" + nome,{method:"POST",headers:{apikey:CHAVE,"content-type":"application/json"},body:JSON.stringify(options?.body || {})});
            const data = await r.json();
            if (!r.ok) throw new Error(data?.erro || data?.error?.message || "Não foi possível concluir a operação.");
            return {data,error:null};
          } catch (error) { return {data:null,error}; }
        }},
      },
    };
    await import("../Modulos/Comercial/Catalogo/catalogo-creditos.js?v=20261215-render-progresso");
    return window.CatalogCredits;
  })();
  return creditosCarregando;
}
export async function carregarAcervo() {
  const s = sessao();
  if (!s) return rpc("site_acervo");
  try {
    const dados = await rpc("site_acervo", { p_token: s.token });
    return sessao()?.token === s.token ? dados : rpc("site_acervo");
  }
  catch (e) {
    if (!/sessão/i.test(e.message)) throw e;
    sairDaConta(); return rpc("site_acervo");
  }
}

if (pagina === "catalogo" && !document.body.classList.contains("item-tela-cheia")) import("./pesquisa.js?v=20261215-marketing");

// Entrada: as fotos cadastradas no sistema (Parâmetros › Catálogo e site), uma depois da outra.
// Sem nenhuma cadastrada, fica a foto do Portal do catálogo (se a equipe trocar lá, troca aqui também).
const FOTO_SALVA = "bca7d41a-2404-44e5-a13e-5b449d25e3c7", portal = $(".portal");
const comToken = () => (sessao() ? { p_token: sessao().token } : {});
if (portal) rpc("site_entrada2", comToken()).then((l) => {
  if (window.__siteEntradaEditor) return; // modo edição (editar.js) já está cuidando das fotos
  if (Array.isArray(l) && l.length) return mostrarEntrada(l);
  return rpc("catalogo_capas_publico").then((c) => { if (c?.portal && !c.portal.includes(FOTO_SALVA)) { const i = $("img", portal); i.removeAttribute("srcset"); i.src = foto(c.portal, 2400); } });
}).catch(() => {});
let relogioEntrada = 0;
// Enquadramento escolhido pelo marketing: ponto da foto no centro (x, y em %) e zoom.
export function enquadrar(img, f) {
  const x = Number(f?.x ?? 50), y = Number(f?.y ?? 50), z = Number(f?.zoom ?? 1);
  img.style.objectPosition = `${x}% ${y}%`;
  img.style.transformOrigin = `${x}% ${y}%`;
  img.style.transform = z > 1 ? `scale(${z})` : "";
}
// Mostra as fotos da entrada (uma depois da outra). Itens: endereço ou {url, x, y, zoom}.
// O modo edição (editar.js) chama de novo com {parado:true, inicio} e usa o controle devolvido.
export function mostrarEntrada(lista, opcoes = {}) {
  if (!portal) return null;
  clearInterval(relogioEntrada);
  const itens = lista.map((f) => (typeof f === "string" ? { url: f } : f));
  const imgs0 = [...portal.querySelectorAll(":scope > img")];
  imgs0.slice(1).forEach((i) => i.remove()); portal.querySelector(".pontos")?.remove(); portal.classList.remove("varias");
  const primeira = imgs0[0];
  if (!itens.length) { primeira.classList.remove("ativa"); enquadrar(primeira, null); primeira.src = "fotos/portal.webp"; primeira.setAttribute("srcset", "fotos/portal-m.webp 1200w, fotos/portal.webp 2400w"); return { imgs: [primeira], ir() {}, atual: () => 0 }; }
  const imgs = itens.map((f, n) => { const i = n ? document.createElement("img") : primeira; i.removeAttribute("srcset"); i.alt = ""; if (n) { i.loading = "lazy"; primeira.parentNode.insertBefore(i, portal.querySelector(".portal-atalhos")); } i.src = foto(f.url, 2400); enquadrar(i, f); return i; });
  let atual = Math.min(opcoes.inicio || 0, imgs.length - 1);
  const ir = (n) => { atual = (n + imgs.length) % imgs.length; imgs.forEach((i, k) => i.classList.toggle("ativa", k === atual)); if (pontos) [...pontos.children].forEach((b, k) => b.toggleAttribute("aria-current", k === atual)); };
  let pontos = null;
  if (imgs.length < 2) { primeira.classList.remove("ativa"); return { imgs, ir() {}, atual: () => 0 }; }
  portal.classList.add("varias");
  pontos = document.createElement("div"); pontos.className = "pontos";
  pontos.innerHTML = imgs.map((_, n) => `<button type="button" aria-label="Foto ${n + 1}"></button>`).join("");
  portal.append(pontos); ir(atual);
  const tocar = () => { clearInterval(relogioEntrada); if (!opcoes.parado) relogioEntrada = setInterval(() => ir(atual + 1), 6000); };
  pontos.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; ir([...pontos.children].indexOf(b)); tocar(); opcoes.aoTrocar?.(atual); });
  tocar();
  return { imgs, ir, atual: () => atual };
}

// O scroll conduz o percurso: a linha chega a cada etapa e termina na quarta.
const processo = $(".processo-trilha");
if (processo) {
  const janela = processo.parentElement, etapas = [...processo.querySelectorAll("li")];
  const movimentoReduzido = matchMedia("(prefers-reduced-motion: reduce)");
  const faixa = processo.closest(".palha");
  let quadro = 0, distancia = 0;
  function pintar(progresso) {
    processo.style.setProperty("--progresso", progresso);
    processo.style.transform = `translateX(${-distancia * progresso}px)`;
    const atual = Math.min(3, Math.floor(progresso * 3 + .0001));
    etapas.forEach((etapa, n) => {
      etapa.classList.toggle("atual", n === atual);
      etapa.classList.toggle("concluida", n < atual);
    });
  }
  function atualizar() {
    quadro = 0;
    distancia = Math.max(0, processo.offsetWidth - janela.clientWidth);
    const progresso = (innerHeight * .85 - faixa.getBoundingClientRect().top) / (innerHeight * .65);
    pintar(movimentoReduzido.matches ? 1 : Math.max(0, Math.min(1, progresso)));
  }
  function agendar() { if (!quadro) quadro = requestAnimationFrame(atualizar); }
  new ResizeObserver(agendar).observe(janela);
  window.addEventListener("scroll", agendar, { passive: true });
  window.addEventListener("resize", agendar);
  movimentoReduzido.addEventListener("change", agendar);
  agendar();
}

if ($(".caminho")) import("./caminho.js?v=20261212v");

// Como trabalhamos: cada parte entra quando aparece na tela.
const partes = document.querySelectorAll(".mv>*,.valores>h2,.valores dl div,.etapas article");
if (partes.length) {
  const ver = new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("entrou"); ver.unobserve(e.target); } }), { threshold: .2 });
  partes.forEach((e) => ver.observe(e));
}

// A prévia 3D da Início aparece para todos, inclusive sem conta (15/12/2026). O Módulo 3D completo
// (modulo-3d.html, link do menu com data-acesso-3d) continua só para contas com Acesso exclusivo.
const estudio = $(".estudio");
if (estudio) {
  estudio.hidden = false;
  const perto = new IntersectionObserver(([e]) => { if (e.isIntersecting) { perto.disconnect(); import("./estudio.js?v=20261215-marketing"); } }, { rootMargin: "500px" });
  perto.observe(estudio);
}

const capas = $("#capas");
export const capaHtml = (c) => `<a href="${esc(categoria(c.categoria))}" data-categoria="${esc(c.categoria)}"><div class="q"><img loading="lazy" src="${esc(foto(c.foto, 520))}" alt=""></div><span>${esc(c.categoria)}</span></a>`;
if (capas) rpc("site_categorias", comToken())
  .then((l) => { capas.innerHTML = l.filter((c) => c.foto).map(capaHtml).join("") || '<p class="cat-vazio">Nenhuma categoria disponível por enquanto.</p>'; window.dispatchEvent(new Event("site-capas")); })
  .catch(() => { capas.innerHTML = '<p class="cat-vazio" role="status">Não foi possível carregar as categorias. Tente novamente em instantes.</p>'; })
  .finally(() => capas.setAttribute("aria-busy", "false"));

const data = (d) => new Date(d + "T12:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
const nomeVeiculo = (v) => v.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
// Foto da matéria: as do arquivo ficam em fotos/; as cadastradas pelo marketing têm o endereço completo.
const fotoMateria = (f) => (/^https?:/.test(f) ? foto(f, 900) : "fotos/" + f);
const materia = (m) => `<a class="mat" href="${esc(m.url)}" target="_blank" rel="noopener"${m.id ? ` data-midia-id="${esc(m.id)}"` : ` data-midia-url="${esc(m.url)}"`}><div class="f"><img loading="lazy" src="${esc(fotoMateria(m.foto))}" alt=""></div><small>${esc(nomeVeiculo(m.veiculo || ""))}${m.data ? ", " + data(m.data) : ""}</small><h3>${esc(m.titulo)}</h3></a>`;
// Matérias de Mídia: as do arquivo midia.json + as cadastradas pelo marketing no site (site_midias), sem as que ele escondeu.
export async function listaMidias() {
  const [arquivo, banco] = await Promise.all([fetch("midia.json").then((r) => r.json()), rpc("site_midias").catch(() => [])]);
  const ocultas = new Set(banco.filter((m) => m.oculta && m.origem_url).map((m) => m.origem_url));
  return [...banco.filter((m) => !m.oculta), ...arquivo.filter((m) => !ocultas.has(m.url))].filter((m) => m.foto && m.data)
    .sort((a, b) => String(b.data).localeCompare(String(a.data)));
}
export { materia };
const midia = $("#midia");
if (midia) listaMidias().then((com) => {
  if (pagina !== "midia") { midia.innerHTML = com.slice(0, 4).map(materia).join(""); return; }
  window.siteMidiaRepintar = () => listaMidias().then((l) => { com.splice(0, com.length, ...l); pintar(); window.dispatchEvent(new Event("site-midias")); });
  const veiculos = [...new Set(com.map((m) => m.veiculo))]; let atual = "", qtd = 24;
  const filtro = $("#filtro"), mais = $("#mais");
  const pintar = () => {
    const s = com.filter((m) => !atual || m.veiculo === atual);
    midia.innerHTML = s.slice(0, qtd).map(materia).join(""); mais.hidden = s.length <= qtd;
    filtro.innerHTML = veiculos.length < 2 ? "" : [["", "Todas"], ...veiculos.map((v) => [v, nomeVeiculo(v)])].map(([v, t]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${v === atual}">${esc(t)}</button>`).join("");
  };
  filtro.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { atual = b.dataset.v; qtd = 24; pintar(); } });
  mais.addEventListener("click", () => { qtd += 24; pintar(); }); pintar();
}).finally(() => window.dispatchEvent(new Event("site-midias")));

// Modo edição (15/12/2026): quem é da equipe e está logado no sistema (mesmo endereço) e pode "Editar o site"
// vê os controles do marketing em cima do próprio site (editar.js). Visitantes e decoradores nunca carregam nada disso.
const EDITOR = "./editar.js?v=20261215-marketing10";
export const editorDoSite = () => (localStorage.getItem("easyloc-auth") ? import(EDITOR).then((m) => m.editor).catch(() => null) : Promise.resolve(null));
if (localStorage.getItem("easyloc-auth")) import(EDITOR).catch((e) => console.warn("Modo edição indisponível:", e));
