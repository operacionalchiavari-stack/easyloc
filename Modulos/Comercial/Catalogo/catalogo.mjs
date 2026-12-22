import '../../../js/core/imagens.js';
import { getEmpresaAtualId } from "../../Estoque/CadastroItens/itens.api.mjs";
import { aplicarPrecosEvento } from '../../../js/pedido/precos-evento.mjs?v=20261130-implantacao-comercial';
import { iniciarDetalhesEstoque } from "./pedido-estoque-tooltip.mjs?v=20261029-mesma-conta";
import { iniciarVitrineLogin } from "./catalogo-login-vitrine.mjs?v=20260926-login-nomes";
import { initCatalogStudio3D, cenaEditor, carregarStudio } from "./catalogo-studio-lazy.mjs?v=20261219-selecao";
import {prepararImagemPersonalizacao} from './catalogo-personalizacao-imagem.mjs?v=20261118-personalizacao';



import { chaveEscolha } from './catalogo-personalizacao-modal.mjs?v=20261118-reuso';


let initCatalogAssistente = () => {};
let initCatalogBiblioteca = () => {};
let openCatalogBiblioteca = () => {};
let backCatalogBiblioteca = () => {};
let definirProjetoComercialPedido = () => {};
let sincronizarProjetoComercialPedido = () => {};
let initCatalogProjetos = () => {};
let escolherProjetoNaEntrada = () => {};
let openCatalogProjetos = () => {};
let closeCatalogProjetos = () => {};
let setProjetoDockVisible = () => {};
let projetoAddMarkupOriginal = () => '';
let atualizarBotoesProjeto = () => {};
let backCatalogProjetos = async () => false;
let beforeLeaveProjetos = async () => true;
let personalizacoesDoItem = () => [];
let abrirPersonalizarItem = () => {};
let registrarPersonalizacaoGerada = () => {};
let adicionarPersonalizacaoAoProjeto = () => {};
let buscarPersonalizacoesGeradas = async () => [];
async function carregarFerramentasCatalogo(visitante){
  if (!visitante) { const m = await import("./catalogo-assistente.mjs?v=20261215-print-historico-auto"); initCatalogAssistente = m.initCatalogAssistente; }
  { const m = await import("./catalogo-biblioteca.mjs?v=20261021-subpastas"); initCatalogBiblioteca = m.initCatalogBiblioteca; openCatalogBiblioteca = m.openCatalogBiblioteca; backCatalogBiblioteca = m.backCatalogBiblioteca; }
  if (!visitante) { const m = await import("./catalogo-projetos.mjs?v=20261221-importacao"); definirProjetoComercialPedido = m.definirProjetoComercialPedido; sincronizarProjetoComercialPedido = m.sincronizarProjetoComercialPedido; initCatalogProjetos = m.initCatalogProjetos; escolherProjetoNaEntrada = m.escolherProjetoNaEntrada; openCatalogProjetos = m.openCatalogProjetos; closeCatalogProjetos = m.closeCatalogProjetos; setProjetoDockVisible = m.setProjetoDockVisible; projetoAddMarkupOriginal = m.projetoAddMarkup; atualizarBotoesProjeto = m.atualizarBotoes; backCatalogProjetos = m.backCatalogProjetos; beforeLeaveProjetos = m.beforeLeaveProjetos; personalizacoesDoItem = m.personalizacoesDoItem; abrirPersonalizarItem = m.abrirPersonalizarItem; registrarPersonalizacaoGerada = m.registrarPersonalizacaoGerada; adicionarPersonalizacaoAoProjeto = m.adicionarPersonalizacaoAoProjeto; buscarPersonalizacoesGeradas = m.buscarPersonalizacoesGeradas; }
}

const supabase = window.supabaseClient;
const modoPedido = new URLSearchParams(location.search).get('comercial') === 'pedido' && window.parent !== window;
function projetoAddMarkup(itemId,tipo='chip'){return projetoAddMarkupOriginal(itemId,tipo);}
if(modoPedido)document.documentElement.classList.add('catalogo-comercial-pedido');

const FOTO_PLACEHOLDER = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNDAgMjQwIj48cmVjdCB3aWR0aD0iMjQwIiBoZWlnaHQ9IjI0MCIgZmlsbD0iI2YxZjJmNCIvPjxnIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2M3Y2JkMSIgc3Ryb2tlLXdpZHRoPSI2IiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxyZWN0IHg9IjYwIiB5PSI2OCIgd2lkdGg9IjEyMCIgaGVpZ2h0PSI5MCIgcng9IjgiLz48Y2lyY2xlIGN4PSI5MCIgY3k9Ijk2IiByPSIxMCIvPjxwYXRoIGQ9Ik02MCAxNDMgTDEwMCAxMTMgTDEzMCAxMzggTDE1NSAxMTYgTDE4MCAxNDMiLz48L2c+PHRleHQgeD0iMTIwIiB5PSIxODIiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGZvbnQtZmFtaWx5PSJBcmlhbCwgSGVsdmV0aWNhLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjE2IiBmaWxsPSIjOWFhMGE4Ij5TZW0gZm90bzwvdGV4dD48L3N2Zz4=";
// Home do catálogo (pedido explícito do usuário): substitui a antiga tela
// de Destaques e o menu de categorias no cabeçalho — vira o menu do
// catálogo, mostrando um card por categoria (ver renderHome()).
const HOME_VIEW = "__home__";
// Itens que passam pelos filtros da tela "Categorias", na visualização imersiva (ver applyView/renderCurrentView).
const FILTER_VIEW = "__filtro__";
// Portal de entrada (pedido explícito do usuário): 3 destinos — Catálogo,
// Biblioteca, Módulo 3D — primeira tela tanto da equipe quanto do
// decorador (ver renderGateway()). É o valor inicial de activeView, "na
// frente" até da Home de categorias.
const GATEWAY_VIEW = "__gateway__";
// Chave única da foto de fundo do Portal em `catalogo_capas` (ver
// migration 20260918000100). Antes eram 3 fotos, uma por bloco — pedido
// explícito do usuário depois de ver o Portal de verdade: "ao invés de
// ser 3 fotos quero que seja uma foto só... a foto será da tela toda, o
// funcionamento dos módulos continuam normal" — os 3 destinos continuam
// existindo e navegando exatamente igual (GATEWAY_TILES/
// activateGatewayTile, inalterados), só a APRESENTAÇÃO virou uma foto
// só cobrindo a tela inteira, com os 3 nomes sobrepostos como zonas de
// clique, em vez de 3 fotos lado a lado com fotos/bordas próprias.
const GATEWAY_PHOTO_KEY = "portal";
// Visitante usa Catálogo e Biblioteca; Módulo 3D e Projetos aparecem com cadeado (pedido do usuário: ele vê que existem,
// mas são de quem tem acesso exclusivo). Clicar num bloco com cadeado explica e oferece entrar com e-mail e senha.
const BLOCOS_LIVRES_VISITANTE = ["catalogo", "biblioteca"];
const blocoBloqueado = (key) => (ehVisitante() && !BLOCOS_LIVRES_VISITANTE.includes(key)) || (key === "modulo3d" && !state.acessoInterno && state.catalogSession?.site_exclusivo !== true);
const blocosDoPortal = () => GATEWAY_TILES;
const ICONE_CADEADO = '<svg class="catalog-gateway-cadeado" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const GATEWAY_TILES = [
  { key: "catalogo", label: "Catálogo" },
  { key: "biblioteca", label: "Biblioteca" },
  { key: "modulo3d", label: "Módulo 3D" },
  // 4º destino (pedido explícito do usuário: montar um projeto por evento, dividido em ambientes, direto do catálogo)
  // — ver catalogo-projetos.mjs.
  { key: "projetos", label: "Projetos" },
];
// O mini-menu do Módulo 3D (3D Livre/Composições/Em desenvolvimento) e o Módulo Lounge (Composições) existiram
// nesta sessão e foram removidos por pedido explícito do usuário: "dentro do modulo de 3d deixe apenas o 3d livre,
// ou seja, pode remover os outros, quando eu clicar em em modulo 3d ele ja vai direto... nao precisa mais ter os 3
// modulos separados, pode remover tambem". "Módulo 3D" no Portal volta a abrir o Estúdio de Ambientes direto (ver
// activateGatewayTile). Foram junto: catalogo-lounge.mjs/.css (apagados), o botão "Composições" no espaço de
// trabalho de Projetos, e os botões de marcar "modelo em destaque" por módulo na página do item (o banco —
// itens.capa_modulo3d_estudio/_lounge/_ar — não foi tocado, mesma cautela já documentada neste arquivo pra outras
// remoções: fica órfão, não apagado). Achado só ao tentar apagar catalogo-lounge.mjs: catalogo-studio3d.mjs
// IMPORTAVA `studioFormats`/`studioFormatPlacements` de lá (feature "formatos reutilizáveis" do 3D Livre, de uma
// sessão anterior) — essas duas funções (puras, sem DOM/Three.js/Supabase) foram extraídas pra um arquivo novo,
// catalogo-formatos.mjs, antes de apagar o resto do módulo. Ver seção correspondente no CLAUDE.md.
const state = { items: [], activeView: modoPedido ? HOME_VIEW : GATEWAY_VIEW, company: null, decorator: null, catalogSession: null, sectionObserver: null, activeSection: null, eventTimer: null, customizeItem: null, fabricDataUrl: "", fabricFile: null, viewMode: modoPedido ? "grid" : "immersive", currentItems: [], currentHeading: "", overlay: null, gatewayCapas: {}, acessoInterno: false, eventPaused: false, activeSubcat: "", homeFilters: newHomeFilters(), homeFilterOpen: "", categoryFilters: newHomeFilters(), categoryFilterOpen: "", currentCategoryItems: null, navBack: [], navForward: [], navCurrent: null, navSuppress: false, timelineSignature: "" };
const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[ch]));
const escapeAttr = (value) => escapeHtml(value).replace(/`/g, "&#96;");
const normalizeSearch = (value) => String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// Cat\u00e1logo lento pra carregar fotos ao entrar numa categoria (pedido
// expl\u00edcito do usu\u00e1rio: "busque formas do cat\u00e1logo abrir com mais
// As fotos permanecem originais no Storage. Cada contexto pede uma copia
// proporcional e cacheavel; somente a ampliacao busca o arquivo completo.
const IMG_WIDTH = {
  hero: 1600,   // foto principal/ambientada em tela cheia (imersiva)
  gateway: 1920, // foto do Portal, full-bleed
  card: 380,    // cards da Home/grade de categorias/produtos
  mosaic: 640,  // colunas do modo mosaico
  thumb: 160,   // itens relacionados, miniaturas pequenas
  swatch: 110,  // c\u00edrculos de cor das variantes
  toast: 340,   // foto dentro da notifica\u00e7\u00e3o
};
const IMG_QUALITY_HERO = 86;

// Reescreve uma URL p\u00fablica do Storage pra pedir a vers\u00e3o transformada
// (redimensionada + recomprimida, cacheada pelo CDN da Supabase) em vez
// do arquivo original. Nunca mexe em URLs que n\u00e3o sejam do Storage
// (data:, blob:, o SVG embutido do placeholder "Sem foto") \u2014 passam
// direto, sem transforma\u00e7\u00e3o nenhuma. Importante: NUNCA aplicar em
// item.photo/detail.img/event.img guardados no objeto do item \u2014 v\u00e1rias
// rotinas (crop inline, compara\u00e7\u00e3o de troca de variante) precisam da URL
// crua original; s\u00f3 transformar no exato ponto de montar o `src` vis\u00edvel.
// BUG REAL já encontrado e corrigido (usuário reportou com print: fotos
// da Home cortadas/esticadas, só uma fatia vertical do móvel visível):
// pedir só `width` ao transformador do Supabase, sem `resize=contain`,
// faz ele manter a ALTURA ORIGINAL inteira e só encolher a largura — uma
// foto de 5215x4032 virava 1600x4032 (achatada/cortada), não 1600x1237
// (proporcional). `resize=contain` corrige isso mesmo sem informar
// height (o Storage calcula a altura sozinho a partir da proporção real
// do arquivo) — testado direto contra o Storage antes de aplicar aqui.
function otimizarFoto(url, width, quality = 74){
  if(!url || typeof url !== "string" || !width) return url;
  const marcador = "/storage/v1/object/public/";
  const indice = url.indexOf(marcador);
  if(indice === -1) return url;
  const base = url.slice(0, indice);
  const caminho = url.slice(indice + marcador.length);
  const separador = caminho.includes("?") ? "&" : "?";
  return `${base}/storage/v1/render/image/public/${caminho}${separador}width=${width}&quality=${quality}&resize=contain`;
}

function notify({ title, message, status = "done", actionLabel = "", onAction = null, duration = 7000, image = "", centro = false }){
  const host = $("catalogNotifications");
  if(!host) return { close(){}, update(){} };
  const toast = document.createElement("article");
  if(centro){ // aviso no meio da tela, um por vez
    document.querySelector(".catalog-notifications.is-centro")?.remove();
    const meio = document.createElement("div"); meio.className = "catalog-notifications is-centro"; meio.setAttribute("role", "alert");
    meio.appendChild(toast); document.body.appendChild(meio);
  }else host.appendChild(toast);
  const state = { title, message, status, actionLabel, onAction, image, duration };
  const startedAt = Date.now();
  let closeTimer = null;
  let percentTimer = null;

  // Percentual "vivo" pro estado "working" (pedido explícito do usuário,
  // no lugar do círculo girando genérico: "quero que coloque
  // porcentagem, bem discreto bonito mas ao mesmo tempo visível") — sobe
  // rápido no início e desacelera com uma curva assintótica sobre o
  // tempo REAL decorrido (nunca chega em 100% sozinho, só quando
  // update() troca o status de verdade) — evita a "mentira" clássica de
  // barra de progresso que bate 100% e ainda fica esperando, e é "fiel
  // ao tempo que de fato demora" (pedido explícito) porque acompanha o
  // relógio de verdade, não uma animação de duração fixa. `tau=50`
  // calibrado pelos "~2 minutos" que o texto de status do tecido já
  // promete: aos 120s mostra ~87%, sem travar antes disso se demorar
  // mais.
  function currentPercent(){
    const elapsedSeconds = (Date.now() - startedAt) / 1000;
    return Math.min(96, Math.round(96 * (1 - Math.exp(-elapsedSeconds / 50))));
  }
  function stopPercentTimer(){
    clearInterval(percentTimer);
    percentTimer = null;
  }
  function iconHTML(){
    if(state.status === "working") return `<span class="catalog-notification-icon is-progress" aria-hidden="true" style="--pct:${currentPercent()}"><span class="catalog-notification-percent">${currentPercent()}%</span></span>`;
    return `<span class="catalog-notification-icon" aria-hidden="true">${state.status === "error" ? "!" : "✓"}</span>`;
  }
  function paint(){
    toast.className = `catalog-notification is-${state.status}${state.image ? " has-photo" : ""}`;
    toast.innerHTML = `${state.image ? `<img class="catalog-notification-photo" src="${escapeAttr(otimizarFoto(state.image, IMG_WIDTH.toast))}" alt="">` : ""}${iconHTML()}<div class="catalog-notification-copy"><strong>${escapeHtml(state.title)}</strong><span>${escapeHtml(state.message)}</span></div>${state.actionLabel ? `<button type="button" class="catalog-notification-action">${escapeHtml(state.actionLabel)}</button>` : ""}<button type="button" class="catalog-notification-close" aria-label="Fechar">×</button>`;
    toast.querySelector(".catalog-notification-close")?.addEventListener("click", close);
    toast.querySelector(".catalog-notification-action")?.addEventListener("click", () => { state.onAction?.(); close(); });
    stopPercentTimer();
    if(state.status === "working"){
      percentTimer = window.setInterval(() => {
        const pct = currentPercent();
        const icon = toast.querySelector(".catalog-notification-icon");
        const label = toast.querySelector(".catalog-notification-percent");
        if(icon) icon.style.setProperty("--pct", pct);
        if(label) label.textContent = `${pct}%`;
      }, 400);
    }
  }
  const close = () => {
    if(!toast.isConnected) return;
    clearTimeout(closeTimer);
    stopPercentTimer();
    toast.classList.add("is-leaving");
    window.setTimeout(() => toast.remove(), 300);
  };
  function armCloseTimer(){
    clearTimeout(closeTimer);
    if(state.duration > 0) closeTimer = window.setTimeout(close, state.duration);
  }
  // Reaproveita o MESMO elemento em vez de fechar e criar um toast novo
  // — pedido explícito do usuário pro tecido: "no momento que bater 100%
  // a imagem deve aparecer". Ao sair de "working" pra "done" (sucesso de
  // verdade), mostra 100% por um instante antes de virar o conteúdo
  // final, pra a pessoa VER o percentual realmente chegar no fim, em vez
  // do número sumir escondido atrás da troca de conteúdo. Erro não passa
  // por esse "flash" (não faz sentido mostrar 100% de uma geração que
  // falhou).
  function update(next){
    const wasWorking = state.status === "working";
    Object.assign(state, next);
    if(wasWorking && state.status === "done"){
      const label = toast.querySelector(".catalog-notification-percent");
      const icon = toast.querySelector(".catalog-notification-icon");
      if(label && icon){
        icon.style.setProperty("--pct", 100);
        label.textContent = "100%";
        stopPercentTimer();
        window.setTimeout(() => { paint(); armCloseTimer(); }, 450);
        return;
      }
    }
    paint();
    armCloseTimer();
  }

  paint();
  armCloseTimer();
  return { close, update, element: toast };
}
window.catalogNotify = notify;

function ensureFonts(){
  if($("catalog-fonts")) return;
  const link = document.createElement("link");
  link.id = "catalog-fonts";
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Manrope:wght@400;500;600&display=swap";
  document.head.appendChild(link);
}

function slugify(value){
  return String(value || "sem-categoria").trim().toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "sem-categoria";
}

function formatDims(largura, altura, profundidade){
  const values = [largura, altura, profundidade].map((value) =>
    value !== null && value !== "" && Number.isFinite(Number(value)) ? Math.round(Number(value) * 100) : null
  );
  return values.every((value) => value === null) ? "" : values.map((value) => value ?? "–").join(" × ") + " cm";
}

// Medidas com sigla em cada valor, no painel técnico da página do item (pedido: "nas medidas faltam as siglas"):
// L = largura, A = altura, P = profundidade — a mesma convenção do cadastro e do projeto ("(L) 2.20 m (A)...").
function formatDimsSiglas(largura, altura, profundidade){
  const values = [largura, altura, profundidade].map((value) =>
    value !== null && value !== "" && Number.isFinite(Number(value)) ? Math.round(Number(value) * 100) : null
  );
  if(values.every((value) => value === null)) return "";
  return ["L", "A", "P"].map((sigla, i) => `(${sigla}) ${values[i] ?? "–"}`).join(" × ") + " cm";
}

function catalogItemAllowed(row){
  return ['item','kit'].includes(String(row?.tipo || '').trim().toLowerCase());
}

function mapRow(row){
  const model = Array.isArray(row.itens_modelos_3d) ? row.itens_modelos_3d[0] : row.itens_modelos_3d;
  const photos = (row.itens_fotos || []).filter((photo) => photo.url).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  const details = photos.filter((photo) => photo.tipo === "detalhe");
  // Fotos exclusivas do decorador têm prioridade; sem elas, usa o catálogo padrão.
  const ownEvents = photos.filter((photo) => photo.tipo === "galeria" && photo.cliente_id && String(photo.cliente_id) === String(state.catalogSession?.cliente_id || ""));
  const events = ownEvents.length ? ownEvents : photos.filter((photo) => photo.tipo === "galeria" && !photo.cliente_id);
  // PRODUTO (row.produto_base, ex. "Cadeira") prefixa a ESPECIFICAÇÃO
  // (row.produto, ex. "Arabesco") no nome exibido — mesmo padrão de
  // `nomeGerado`/`descricao_total` usado no cadastro manual e na
  // importação em massa (ver itens.api.mjs / montarDescricaoTotal).
  const nome = row.produto_base ? `${row.produto_base} ${row.produto || ""}`.trim() : (row.produto || "Item sem nome");
  return {
    id: row.id,
    tipo: row.tipo,
    rentalPrice: row.valor_locacao != null && String(row.valor_locacao).trim() !== "" && Number.isFinite(Number(row.valor_locacao)) && Number(row.valor_locacao) >= 0 ? Number(row.valor_locacao) : null,
    replacementPrice: row.valor_reposicao != null && String(row.valor_reposicao).trim() !== "" && Number.isFinite(Number(row.valor_reposicao)) && Number(row.valor_reposicao) >= 0 ? Number(row.valor_reposicao) : null,
    material: row.material || "",
    estilo: row.estilo || "",
    cor: row.cor || "",
    personalizable: row.personalizable === true,
    cat: slugify(row.categoria),
    catLabel: row.categoria || "Sem categoria",
    // Filtro premium por subcategoria dentro de uma categoria (pedido
    // explícito do usuário: "quero que apareça as subcategorias que tem
    // dentro do cadastro itens... e um filtro premium" — ver
    // renderSubcatFilter()/GATEWAY... abaixo). String vazia = item sem
    // subcategoria cadastrada, nunca vira um chip (só apareceria "vazio"
    // clicável, sem sentido) mas continua contado no "Todos".
    subcat: row.subcategoria ? slugify(row.subcategoria) : "",
    subcatLabel: row.subcategoria || "",
    name: nome,
    fullName: String(row.descricao_total || '').trim() || nome,
    dims: formatDims(row.largura, row.altura, row.profundidade),
    dimensions: {
      width: Number(row.largura) > 0 ? Number(row.largura) : null,
      height: Number(row.altura) > 0 ? Number(row.altura) : null,
      depth: Number(row.profundidade) > 0 ? Number(row.profundidade) : null,
    },
    desc: row.descricao_complementar || "",
    // Capa da categoria na Home do catálogo (pedido explícito do usuário) —
    // ver categoryCoverPhoto()/renderHome().
    capaCategoria: row.capa_categoria === true,
    // Posição da categoria na tela "Categorias" (equipe arrasta os cards — ver reordenarCategorias()); null = sem ordem.
    catOrdem: row.categoria_ordem === null || row.categoria_ordem === undefined ? null : Number(row.categoria_ordem),
    // Posição do item dentro da categoria, definida pela equipe arrastando os cards (ver reordenarCategoria()).
    // null = sem ordem definida (vai pro fim, na ordem de sempre).
    ordem: Number.isFinite(Number(row.ordem_exposicao_site)) && row.ordem_exposicao_site !== null ? Number(row.ordem_exposicao_site) : null,
    // O mini-menu "Módulo 3D" (que usava capa_modulo3d_estudio/_lounge/_ar pra escolher um modelo em destaque por
    // card) foi removido — colunas continuam existindo no banco (mesma cautela de sempre pra órfãos), só não são
    // mais lidas aqui.
    // Painel técnico (pedido explícito do usuário): algumas informações
    // relevantes do cadastro do item, além do que já aparece (nome e
    // medidas). A tela não tem mais nenhum lugar mostrando a categoria por
    // item (o breadcrumb "← CATEGORIA" foi removido numa edição anterior),
    // então ela entra aqui também.
    specs: [
      { label: "Categoria", value: row.categoria },
      { label: "Família", value: row.familia },
      { label: "Material", value: row.material },
      { label: "Cor", value: row.cor },
      { label: "Estilo", value: row.estilo },
      { label: "Marca/Modelo", value: row.marca_modelo },
      // As medidas moravam numa linha própria abaixo do nome (.product-dimensions,
      // com letras bem espaçadas); a pedido do usuário ("coloque as medidas junto
      // com categoria, material...") viraram uma linha das specs, como as outras.
      { label: "Medidas", value: formatDimsSiglas(row.largura, row.altura, row.profundidade) },
      { label: "Código", value: row.referencia },
    ].filter((spec) => String(spec.value || "").trim()),
    photo: row.foto_url || FOTO_PLACEHOLDER,
    glb: model && model.status !== "removido" ? model.url : null,
    // slot/path só existem pra poder EDITAR essas fotos direto do catálogo
    // (equipe interna, ver startInlineEdit()) — substituir ou remover uma
    // foto de slot específico precisa saber qual slot ela ocupa e onde
    // está no Storage pra limpar o arquivo antigo.
    details: details.map((photo) => ({ img: photo.url, label: photo.titulo || `Detalhe de ${nome}`, slot: photo.slot, path: photo.path })),
    events: events.map((photo) => ({ img: photo.url, label: photo.titulo || `${nome} em evento`, slot: photo.slot, path: photo.path })),
  };
}

// Agrupamento de variantes (pedido explícito do usuário): quando duas ou
// mais linhas do cadastro têm o mesmo nome, categoria, material e medidas
// — e só diferem em Cor e/ou Descrição complementar (ex.: a mesma poltrona
// em 5 cores) — elas viram UM card só no catálogo, com miniaturas de cada
// variante abaixo do card de personalização, estilo marketplace. Chave
// deliberadamente NÃO inclui cor/descrição complementar (são exatamente o
// que pode variar dentro do grupo); dims entra na chave pra nunca juntar
// produtos de tamanhos diferentes (ex.: "P"/"M"/"G") por engano.
function chaveVariante(item){
  return [item.cat, item.tipo || "", item.name, item.material || "", item.dims || ""].join("||");
}

function agruparVariantes(items){
  const grupos = new Map();
  items.forEach((item) => {
    const chave = chaveVariante(item);
    if(!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(item);
  });
  const resultado = [];
  grupos.forEach((variantes) => {
    if(variantes.length === 1){
      resultado.push(variantes[0]);
      return;
    }
    const ordenadas = [...variantes].sort((a, b) =>
      (a.cor || "").localeCompare(b.cor || "", "pt-BR") || (a.desc || "").localeCompare(b.desc || "", "pt-BR")
    );
    // Cada variante guarda a mesma referência de array — dá pra achar as
    // irmãs a partir de QUALQUER uma delas, não só da principal (necessário
    // depois de trocar de variante mais de uma vez, ver applyVariant()).
    ordenadas.forEach((variante) => { variante.variantGroup = ordenadas; });
    const comFoto = ordenadas.filter((variante) => variante.photo && variante.photo !== FOTO_PLACEHOLDER);
    const candidatas = comFoto.length ? comFoto : ordenadas;
    const principal = candidatas.find((variante) => variante.capaCategoria) || candidatas[0];
    principal.capaCategoria = ordenadas.some((variante) => variante.capaCategoria);
    // O card do grupo fica na posição da variante que estiver mais à frente.
    const ordens = ordenadas.map((variante) => variante.ordem).filter((ordem) => ordem !== null);
    principal.ordem = ordens.length ? Math.min(...ordens) : null;
    resultado.push(principal);
  });
  return resultado;
}

// Acha um item (principal OU variante) pelo id — precisa procurar dentro
// de variantGroup porque, depois de trocar de variante numa seção, o
// data-product-id daquela seção passa a ser o id de uma variante que não
// é a "principal" e por isso não está em state.items diretamente.
function findItemById(id){
  for(const item of state.items){
    if(String(item.id) === String(id)) return item;
    const variante = item.variantGroup?.find((candidate) => String(candidate.id) === String(id));
    if(variante) return variante;
  }
  return itensExtras.get(String(id)) || null;
}

// Itens que não aparecem no catálogo mas entram no pedido comercial (out/2026): COMPONENTES. Ficam guardados aqui pra
// lista/prévia/PDF mostrarem nome, foto, medidas e valores como os dos móveis.
const itensExtras = new Map();
const COLUNAS_EXTRAS = "id,tipo,produto,produto_base,descricao_total,foto_url,largura,altura,profundidade,valor_locacao,valor_reposicao,referencia,codigo,categoria,subcategoria,material,cor,ativo";
function registrarItensExtras(rows){
  (rows || []).forEach((row) => {
    try { itensExtras.set(String(row.id), mapRow({ ...row, itens_fotos: [], itens_modelos_3d: [] })); }
    catch(error){ console.warn("Componente não pôde ser lido:", error); }
  });
}
async function buscarComponentes(texto = ""){
  const empresa = state.catalogSession?.empresa_id;
  let q = supabase.from("itens").select(COLUNAS_EXTRAS).eq("empresa_id", empresa).eq("tipo", "Componente").eq("ativo", true).order("produto").limit(40);
  const t = String(texto || "").replace(/[,%()]/g, " ").trim();
  if(t) q = q.or(["descricao_total","produto","codigo","referencia"].map((c) => c + ".ilike.%" + t + "%").join(","));
  const { data, error } = await q;
  if(error) throw error;
  const rows = modoPedido ? aplicarPrecosEvento(data || [], await window.parent.pedidoConsultarPrecosEvento()) : data;
  registrarItensExtras(rows);
  return (data || []).map((row) => itensExtras.get(String(row.id))).filter(Boolean);
}
// Garante que os componentes já salvos no pedido sejam conhecidos antes de desenhar a lista.
async function garantirItensExtras(ids){
  const faltam = [...new Set((ids || []).map(String))].filter((id) => !findItemById(id));
  if(!faltam.length) return;
  const { data } = await supabase.from("itens").select(COLUNAS_EXTRAS).eq("empresa_id", state.catalogSession?.empresa_id).in("id", faltam);
  registrarItensExtras(modoPedido ? aplicarPrecosEvento(data || [], await window.parent.pedidoConsultarPrecosEvento()) : data);
}

// Visitante (pedido do usuário): entrou pela tela de login em "Explorar o catálogo", sem e-mail/senha. Vê o catálogo padrão
// da empresa (o mesmo da equipe) e a Biblioteca, sem preços, sem edição, sem Módulo 3D e sem Projetos. Os dados vêm de
// leituras públicas (catalogo_publico_carregar / catalogo_capas_publico / biblioteca_publico_carregar) — o preço é cortado
// no próprio banco. A escolha fica na aba (sessionStorage.catalogo_visitante) pra recarregar sem passar pela entrada de novo.
function ehVisitante(){ return Boolean(state.catalogSession?.visitante); }
const empresaDoLink = () => new URLSearchParams(location.search).get("empresa");
const paramEmpresaDoLink = () => empresaDoLink() ? { p_empresa_id: empresaDoLink() } : {};

async function carregarItens(){
  if(ehVisitante()){
    const { data, error } = await catalogRpc("catalogo_publico_carregar", paramEmpresaDoLink());
    if(error) throw error;
    if(!Array.isArray(data?.itens)) throw new Error("O servidor não retornou os itens do catálogo. Recarregue para tentar novamente.");
    state.company = data.empresa || null;
    state.decorator = null;
    state.catalogSession.empresa_id = data.empresa_id || null;
    return agruparVariantes(data.itens.filter(catalogItemAllowed).map(mapRow));
  }
  const externo = Boolean(state.catalogSession?.token);
  const { data, error } = await catalogRpc(
    externo ? "catalogo_carregar" : modoPedido ? "pedido_catalogo_carregar" : "catalogo_carregar_interno",
    externo ? { p_token: state.catalogSession.token } : { p_empresa_id: state.catalogSession?.empresa_id || await getEmpresaAtualId() }
  );
  if(error) throw error;
  if(!Array.isArray(data?.itens)) throw new Error("O servidor não retornou os itens do catálogo. Recarregue para tentar novamente.");
  state.company = data.empresa || null;
  state.decorator = externo ? data.decorador || null : null;
  // Botão de ocultar valores: só pro decorador e só se ele pode ver preço (Parâmetros > Catálogo).
  state.valoresToggle = externo && data.exibir?.preco !== false;
  const rows = modoPedido ? aplicarPrecosEvento(data.itens, await window.parent.pedidoConsultarPrecosEvento()) : data.itens;
  return agruparVariantes(rows.filter(catalogItemAllowed).map(mapRow));
}

async function carregarEmpresa(){
  if(state.company) return state.company;
  const empresaId = state.catalogSession?.empresa_id || await getEmpresaAtualId();
  await window.EasyLocTheme?.applyForEmpresa(empresaId);
  const { data, error } = await supabase.from("empresas").select("nome,logo_url").eq("id", empresaId).maybeSingle();
  if(error) console.warn("Não foi possível carregar a identidade da empresa:", error);
  return data || null;
}

function getCategories(){
  const map = new Map();
  state.items.forEach((item) => { if(!map.has(item.cat)) map.set(item.cat, { cat: item.cat, label: item.catLabel, ordem: item.catOrdem ?? null }); });
  // Ordem definida pela equipe primeiro (sort estável: sem ordem, fica na ordem em que veio do banco).
  return [...map.values()].sort((a, b) => (a.ordem === null) - (b.ordem === null) || (a.ordem ?? 0) - (b.ordem ?? 0)).map(({ cat, label }) => ({ cat, label }));
}

function renderHeader(){
  const logo = $("catalogBrandLogo");
  const name = $("catalogBrandName");
  const companyName = state.company?.nome || "Acervo";
  const user = $("catalogUser");
  const userName = $("catalogUserName");
  const userLogo = $("catalogUserLogo");

  name.textContent = companyName;
  if(state.company?.logo_url){
    logo.src = state.company.logo_url;
    logo.alt = `Logo ${companyName}`;
    logo.classList.remove("hidden");
    name.classList.add("hidden");
    logo.addEventListener("error", () => {
      logo.classList.add("hidden");
      name.classList.remove("hidden");
    }, { once: true });
  }

  if(state.decorator?.nome){
    userName.textContent = state.decorator.nome;
    user.classList.remove("hidden");
    user.querySelector(".catalog-user-badge")?.classList.remove("hidden");
    if(state.decorator.logo_url){
      userLogo.src = state.decorator.logo_url;
      userLogo.alt = `Logo de ${state.decorator.nome}`;
      userLogo.classList.remove("hidden");
    }else userLogo.classList.add("hidden");
  }else if(state.acessoInterno || ehVisitante()){
    // Visitante também cai aqui: só o botão de sair, que o leva de volta à tela de entrada (pra entrar com acesso exclusivo).
    // Pedido explícito do usuário: "na versão do decorador tem um botão
    // pra sair, mas na versão do adm não tem, precisa colocar" — faltava
    // só pra quem entra pela EQUIPE direto nesta própria tela (login
    // direto, ver requireCatalogLogin()/resolveAcessoInterno() acima):
    // sem dashboard nenhum por cima pra oferecer outro jeito de sair, a
    // sessão do Supabase Auth simplesmente ficava presa aqui. Quando vem
    // do dashboard (.catalog-modo-sistema), esse bloco inteiro já fica
    // escondido por CSS (!important, ver catalogo.css) — o dashboard tem
    // o próprio logout, mostrar outro aqui seria duplicado; então isso só
    // aparece de verdade no caminho sem dashboard. Sem "CATÁLOGO DE
    // {nome}" aqui — essa legenda é do decorador, não faz sentido pra
    // equipe — só o botão de sair mesmo, ícone sozinho.
    user.classList.remove("hidden");
    user.querySelector(".catalog-user-badge")?.classList.add("hidden");
    userLogo.classList.add("hidden");
  }
}

// --header-h e usado em varios lugares (altura de cada secao de produto, do
// Painel 3D) para descontar exatamente o espaco do cabecalho — por isso
// precisa refletir a altura REAL renderizada, nao um numero fixo.
// ResizeObserver acompanha qualquer mudanca (janela redimensionada etc.).
// Observa só .catalog-header (não o wrapper .catalog-top-chrome) — a
// trilha de navegação ("Catálogo / Categoria / Item", apagada depois a
// pedido do usuário) era position:absolute, flutuava por CIMA do conteúdo em vez de empurrá-lo
// pra baixo (pedido explícito do usuário: a foto ambientada em tela
// cheia precisa encostar no cabeçalho, não parar na trilha), então ela
// não deve entrar nesta conta — só o cabeçalho reserva espaço de
// verdade no layout.
function syncHeaderHeight(){
  const header = document.querySelector(".catalog-header");
  const page = document.querySelector(".catalog-page");
  if(!header || !page) return;
  page.style.setProperty("--header-h", `${header.offsetHeight}px`);
}

// A busca mora no lado direito do cabeçalho, junto dos créditos e do decorador (.catalog-header-right), e a
// largura desse bloco muda (créditos carregam depois, nome do decorador etc.). A linha do tempo fica centrada
// na tela e reserva --nav-gutter dos DOIS lados — então o recuo precisa ser pelo menos a largura real desse
// bloco, senão o nome da tela passa por baixo da busca. O valor do CSS continua sendo o mínimo (espaço da logo).
function syncNavGutter(){
  const header = document.querySelector(".catalog-header");
  const nav = document.querySelector(".catalog-navigation");
  const right = document.querySelector(".catalog-header-right");
  if(!header || !nav || !right) return;
  nav.style.removeProperty("--nav-gutter");
  if(!window.matchMedia("(min-width:768px)").matches || getComputedStyle(nav).position !== "absolute") return;
  const base = parseFloat(getComputedStyle(nav).getPropertyValue("--nav-gutter")) || 0;
  const rightW = right.offsetWidth ? header.getBoundingClientRect().right - right.getBoundingClientRect().left + 16 : 0;
  // dez/2026: aberto pelo sistema, a pesquisa fica na faixa, à esquerda — a linha do tempo não pode passar por baixo dela.
  const busca = document.body.classList.contains("catalog-modo-sistema") ? document.querySelector(".catalog-top-tools .catalog-search") : null;
  const r = busca?.offsetWidth ? busca.getBoundingClientRect() : null;
  const leftW = r && r.top < header.getBoundingClientRect().bottom ? r.right - header.getBoundingClientRect().left + 16 : 0;
  const maior = Math.max(rightW, leftW);
  if(maior > base) nav.style.setProperty("--nav-gutter", `${Math.ceil(maior)}px`);
}

function watchHeaderHeight(){
  const header = document.querySelector(".catalog-header");
  if(!header || !("ResizeObserver" in window)) return;
  const sync = () => { syncHeaderHeight(); syncNavGutter(); };
  const observer = new ResizeObserver(sync);
  observer.observe(header);
  const right = document.querySelector(".catalog-header-right");
  if(right) observer.observe(right);
  sync();
}

// Centraliza a última linha da grade de categorias da Home quando ela não
// fecha todas as colunas (pedido explícito do usuário, com print
// mostrando a 2ª linha "Estofados/Mesas Auxiliares/.../Objetos" grudada
// à esquerda, com um vão vazio grande à direita). `.catalog-home-grid`
// continua `auto-fill`/`1fr` de sempre (linhas cheias não mudam nada) —
// só os cards da última linha, quando incompleta, ganham um
// `grid-column-start` deslocado pro meio das colunas existentes, em vez
// de começar sempre na 1ª coluna. Recalculado a cada redesenho da Home E
// no resize (o número de colunas por linha é responsivo, via auto-fill).
function centerLastHomeGridRow(){
  const grid = document.querySelector(".catalog-home-grid");
  if(!grid) return;
  const cards = [...grid.children];
  cards.forEach((card) => { card.style.gridColumnStart = ""; });
  if(!cards.length) return;
  const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length;
  if(columns <= 1) return;
  const remainder = cards.length % columns;
  if(!remainder) return;
  const start = Math.floor((columns - remainder) / 2) + 1;
  cards.slice(-remainder).forEach((card, i) => { card.style.gridColumnStart = String(start + i); });
}

function watchHomeGridWidth(){
  const grid = $("catalogGrid");
  if(!grid || !("ResizeObserver" in window)) return;
  new ResizeObserver(centerLastHomeGridRow).observe(grid);
}

// O catálogo mostra só UMA categoria de cada vez — pedido explícito do
// usuário: antes ele renderizava TODOS os itens de uma vez (uma seção de
// tela cheia por item, todas empilhadas), pesado pra carregar e sem
// separação real por categoria. Trocar de categoria re-renderiza só o
// subconjunto certo.
function itemsForView(view){
  return state.items.filter((item) => item.cat === view);
}

// Mostra/esconde os ícones de imersivo/grade (#catalogViewSwitcher) —
// só fazem sentido dentro de uma categoria, não no Portal nem na Home
// (que já são, por natureza, uma grade, sem uma "visualização imersiva"
// equivalente).
function updateViewToggleVisibility(){
  const categorias = $("catalogPedidoCategorias");
  if(categorias) categorias.hidden = !modoPedido || Boolean(state.overlay) || state.activeView === HOME_VIEW || state.activeView === GATEWAY_VIEW;
  $("catalogViewSwitcher")?.classList.toggle("hidden", state.activeView === HOME_VIEW || state.activeView === FILTER_VIEW || state.activeView === GATEWAY_VIEW || state.overlay);
}

// Único jeito de abrir esses dois overlays hoje: os blocos do Portal
// (activateGatewayTile) — os botões "Biblioteca"/"Painel 3D" que
// existiam soltos no cabeçalho foram removidos a pedido do usuário
// (ver bindInteractions/comentário em cima de .catalog-page-label);
// pra chegar neles de dentro de uma categoria agora é preciso voltar
// pro Portal primeiro (clicando na logo).
async function montarModulo3dPedido(){
  const studio = $("catalogStudio");
  if(!studio || studio.closest(".modulo3d-editor")) return;
  const { montarPainelModulo3D } = await import("../../../site/modulo-3d-layout.js?v=20261219-pedido");
  const casa = document.createElement("div");
  casa.className = "modulo3d-editor modulo3d-no-pedido";
  studio.before(casa); casa.append(studio);
  montarPainelModulo3D({
    aoVoltar: () => window.parent.__pedidoSairDo3d?.(),
    marca: { nome: state.company?.nome || "", logo: state.company?.logo_url || "" },
  });
}

function openStudioOverlay(){
  if (!state.acessoInterno && state.catalogSession?.site_exclusivo !== true) {
    notify({ title:"Módulo 3D", message:"Este recurso precisa ser liberado pela nossa equipe para a sua conta." });
    return;
  }
  if(cenaEditor.ocupado()) return;
  setActiveOverlay("studio");
  // O motor do 3D é carregado só aqui (catalogo-studio-lazy.mjs). Sem isso a tela abria vazia (dez/2026):
  // a lista de móveis e a cena são montadas pelo módulo, que só passa a ouvir "catalog-studio-open" depois de carregado.
  carregarStudio().then(() => window.dispatchEvent(new Event("catalog-studio-open")))
    .catch((error) => { console.error("3D", error); window.catalogNotify?.({ title: "3D indisponível", message: "Não foi possível carregar o 3D. Confira a internet e abra de novo.", status: "error" }); });
}

function openBibliotecaOverlay(){
  setActiveOverlay("biblioteca");
  openCatalogBiblioteca();
}

function openProjetosOverlay(options = {}){
  setActiveOverlay("projetos");
  openCatalogProjetos(options);
}

// Clique/Enter num bloco do Portal (ver renderGateway). Pedido explícito do usuário numa sessão seguinte: "dentro
// do modulo de 3d deixe apenas o 3d livre... quando eu clicar em modulo 3d ele ja vai direto... nao precisa mais
// ter os 3 modulos separados" — o mini-menu (que tinha 3D Livre/Composições/Em desenvolvimento) e o Módulo Lounge
// (Composições) foram removidos por completo; "Módulo 3D" agora abre o Estúdio de Ambientes direto, do mesmo jeito
// que era antes do mini-menu existir.
function activateGatewayTile(key){
  if(blocoBloqueado(key)){
    const nome = GATEWAY_TILES.find((t) => t.key === key)?.label || "Este módulo";
    notify({ title: `${nome} é exclusivo`, message: "Disponível para clientes com acesso exclusivo. Entre com o e-mail e a senha fornecidos pela Chiavari.",
      actionLabel: "Entrar com acesso exclusivo", duration: 9000, onAction: irParaAcessoExclusivo });
    return;
  }
  if(key === "catalogo"){
    if(state.acessoInterno || ehVisitante()) applyView(HOME_VIEW);
    else { setActiveOverlay("project-entry"); escolherProjetoNaEntrada(); }
  }
  else if(key === "biblioteca") openBibliotecaOverlay();
  else if(key === "modulo3d") openStudioOverlay();
  else if(key === "projetos") openProjetosOverlay();
}

// Só UMA das três telas do catálogo aparece por vez: os produtos/Home
// (#catalogGrid), o Painel 3D (#catalogStudio) ou a Biblioteca
// (#catalogBiblioteca). `mode` é "studio", "biblioteca" ou null (mostra #catalogGrid).
function setActiveOverlay(mode){
  // Projetos salva o que estiver pendente ao sair da tela.
  if(state.overlay === "projetos" && mode !== "projetos") closeCatalogProjetos();
  if(mode !== "project-entry") document.querySelector(".cpj-entry")?.remove();
  state.overlay = mode;
  // Pedido comercial: a barra de etapas do pedido (tela de cima) acompanha se está no catálogo ou na lista.
  if(modoPedido) window.parent.__pedidoSincronizarEtapa?.(mode === "projetos" ? "lista" : mode === "studio" ? "modulo3d" : "catalogo");
  $("catalogStudio")?.classList.toggle("hidden", mode !== "studio");
  $("catalogBiblioteca")?.classList.toggle("hidden", mode !== "biblioteca");
  $("catalogProjetos")?.classList.toggle("hidden", mode !== "projetos");
  $("catalogGrid")?.classList.toggle("hidden", Boolean(mode));
  $("catalogSearch")?.closest(".catalog-search")?.classList.toggle("hidden", Boolean(mode));
  updateViewToggleVisibility();
  syncNavigation();
}

function applyView(view, options = {}){
  state.activeView = view;
  state.itemReturn = null;
  // Voltar pro Portal é recomeçar: os filtros da tela "Categorias" zeram (navegar entre as telas de dentro
  // do catálogo os mantém — abrir um item e voltar pela linha do tempo não perde o que foi filtrado).
  if(view === GATEWAY_VIEW){ state.homeFilters = newHomeFilters(); state.homeFilterOpen = ""; }
  // Pedido explícito do usuário, com print mostrando a visualização em
  // grade aberta numa categoria: "quando eu clicar em categoria, eu
  // quero que apareça assim, sempre" — toda vez que a pessoa entra numa
  // categoria (ou volta pra ela pela trilha/Home), começa em grade, não
  // mais na imersiva. Clicar num card da grade ainda abre o item na
  // imersiva normalmente (openImmersiveFromGrid) — só o PONTO DE
  // ENTRADA da categoria mudou, os botões #catalogViewSwitcher continuam
  // funcionando pra quem quiser trocar depois de já estar lá dentro.
  // Só se aplica a uma categoria de verdade (nunca Home/Portal, que nem
  // usam viewMode) — do contrário a BUSCA (que não passa por applyView,
  // só chama renderProducts direto) herdaria esse "grid" sempre que
  // rodasse a partir da Home sem antes ter entrado numa categoria,
  // mudando um comportamento que não foi pedido.
  if(view === FILTER_VIEW){
    state.viewMode = "immersive";
    updateViewToggleButton();
  }else if(view !== GATEWAY_VIEW && view !== HOME_VIEW){
    state.viewMode = "grid";
    updateViewToggleButton();
  }
  // Mesmo raciocínio do reset de viewMode acima: entrar numa categoria
  // (mesmo que seja a mesma de novo, via clique na trilha) volta pro
  // estado "limpo" — sem filtro de subcategoria nenhum selecionado, e
  // sem Material/Estilo/Personalizáveis marcados (ver renderCategoryFilterBar).
  state.activeSubcat = "";
  state.categoryFilters = newHomeFilters();
  state.categoryFilterOpen = "";
  // Toda navegação (Home, categoria) sai do Painel 3D/Biblioteca se
  // estiverem abertos e limpa a busca — mesma limpeza que antes só
  // acontecia ao clicar numa categoria do cabeçalho (ver antigo bloco
  // [data-header-category] em bindInteractions, removido junto com o
  // menu de categorias no topo).
  setActiveOverlay(null);
  if($("catalogSearch")) $("catalogSearch").value = "";
  renderCurrentView();
  syncNavigation();
  // "auto" aqui respeitaria o `scroll-behavior:smooth` do <html> (definido
  // em catalogo.css pros outros scrolls do catálogo) e animaria a subida —
  // exatamente o efeito que o usuário pediu pra tirar ao trocar de
  // categoria. "instant" ignora esse CSS e pula direto pro topo.
  window.scrollTo({ top: 0, behavior: "instant" });
  // Vindo de um card dos resultados filtrados: já cai no item clicado, dentro da lista filtrada.
  if(options.focusItemId){
    // Só o item clicado na tela (sem rolar pros outros resultados); "Voltar" volta pros resultados pela linha do tempo.
    const focado = findItemById(options.focusItemId);
    if(focado) openSingleItem(focado, state.currentHeading);
  }
}

function categoryButtons(activeCat){
  return getCategories().map((category) =>
    `<button type="button" class="bottom-category ${category.cat === activeCat ? "active" : ""}" data-category-target="${escapeAttr(category.cat)}">${escapeHtml(category.label)}</button>`
  ).join("");
}

function specsPanel(item){
  if(!item.specs.length) return "";
  return `<dl class="product-specs">${item.specs.map((spec) =>
    `<div class="product-specs-row"><dt>${escapeHtml(spec.label)}</dt><dd${spec.label === "Medidas" ? " class=\"is-medidas\"" : ""}>${escapeHtml(spec.value)}</dd></div>`
  ).join("")}</dl>`;
}

// Carrossel da foto principal (pedido explícito do usuário, depois de
// ver a tela do item com o bloco "Detalhes"/"Visualização 3D" separado
// embaixo: "quero apagar aquele campo onde tem o 3d e as duas fotos de
// detalhe, quero que a pessoa veja os detalhes no mesmo lugar da foto
// principal, quero que tenha uma seta esmaecida premium onde a pessoa
// troque a foto no próprio local da foto principal" — confirmado que o
// modelo 3D por item SOME de vez dessa tela, não vira mais um slide;
// o Módulo 3D do Portal, que monta composições, continua existindo
// normalmente, só esse atalho por item que deixa de existir).
//
// `mainSlides(item)` monta a sequência navegável: principal + até 2
// detalhes cadastrados. Pra equipe interna (acessoInterno), slots de
// detalhe AINDA VAZIOS entram como slides "vazios" (`empty:true`) — é
// assim que a equipe continua alcançando "+ Adicionar Detalhe" sem
// nenhum card separado, só navegando o carrossel; pro decorador, só
// entram slides com foto de verdade (nunca mostra um slide vazio pra
// quem não pode editar).
function mainSlides(item){
  // `rawSrc` guarda a URL crua (sem transformação) — é o que vai pra
  // data-original-src, único lugar que precisa da identidade real do
  // arquivo; `src` (transformado via otimizarFoto) é só pra exibição.
  const slides = [{ slot: "principal", src: otimizarFoto(item.photo, IMG_WIDTH.hero, IMG_QUALITY_HERO), rawSrc: item.photo, alt: item.name, empty: false }];
  ["detalhe_01", "detalhe_02"].forEach((slot) => {
    const detail = item.details.find((foto) => foto.slot === slot);
    if(detail){
      slides.push({ slot, src: otimizarFoto(detail.img, IMG_WIDTH.hero, IMG_QUALITY_HERO), rawSrc: detail.img, alt: detail.label, empty: false });
    }else if(state.acessoInterno){
      slides.push({ slot, src: FOTO_PLACEHOLDER, rawSrc: FOTO_PLACEHOLDER, alt: ITEM_PHOTO_SLOTS_CONFIG[slot].label, empty: true });
    }
  });
  return slides;
}

// Pinta o slide `slot` dentro do carrossel já existente na seção — usada
// tanto pra navegar (stepMainSlide) quanto pra sincronizar depois de
// trocar de variante/editar uma foto (applyVariant). Atualiza a imagem,
// os pontinhos, e retarget o lápis de edição (data-inline-edit) pro slot
// que está em foco — o mesmo gatilho de edição de sempre, só que agora
// segue o carrossel em vez de ficar fixo na foto principal.
function renderMainSlide(section, item, slot){
  const media = section.querySelector(".product-main-media");
  const img = media?.querySelector(".product-main-image");
  if(!media || !img) return;
  const slides = mainSlides(item);
  const target = slides.find((s) => s.slot === slot) || slides[0];
  media.dataset.activeSlot = target.slot;
  const commit = () => {
    img.src = target.src;
    img.alt = target.alt;
    img.classList.toggle("is-empty-slide", target.empty);
    if(target.slot === "principal"){
      img.dataset.originalSrc = target.rawSrc;
      img.dataset.originalAlt = target.alt;
    }
    requestAnimationFrame(() => img.classList.remove("is-changing"));
  };
  if(img.src === target.src) commit();
  else{
    img.classList.add("is-changing");
    setTimeout(commit, 120);
  }
  media.querySelectorAll(".product-main-dot").forEach((dot, i) => dot.classList.toggle("is-active", slides[i] === target));
  const badge = media.querySelector("[data-inline-edit]");
  if(badge){
    badge.dataset.inlineEdit = target.slot;
    badge.textContent = target.empty ? "+" : "✎";
    badge.setAttribute("aria-label", target.empty ? `Adicionar ${target.alt}` : `Ajustar ${target.alt}`);
  }
}

// Seta ‹ › — pedido explícito do usuário, "esmaecida premium": ver
// .product-main-nav em catalogo.css.
function stepMainSlide(section, item, direction){
  const media = section.querySelector(".product-main-media");
  if(!media) return;
  const slides = mainSlides(item);
  if(slides.length < 2) return;
  const currentIndex = Math.max(0, slides.findIndex((s) => s.slot === (media.dataset.activeSlot || "principal")));
  const nextIndex = (currentIndex + direction + slides.length) % slides.length;
  renderMainSlide(section, item, slides[nextIndex].slot);
}

function mainCarouselMarkup(item){
  const slides = mainSlides(item);
  if(slides.length < 2) return "";
  return `<button type="button" class="product-main-nav product-main-nav-prev" data-main-nav="prev" aria-label="Foto anterior">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M15 5 8 12l7 7"/></svg>
    </button>
    <button type="button" class="product-main-nav product-main-nav-next" data-main-nav="next" aria-label="Próxima foto">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>
    </button>
    <div class="product-main-dots">${slides.map((slide, i) => `<span class="product-main-dot${i === 0 ? " is-active" : ""}"></span>`).join("")}</div>`;
}

// Card de variantes (pedido explícito do usuário, estilo marketplace):
// miniatura de cada variante do grupo (ver agruparVariantes), rotulada
// pela Cor + Descrição complementar quando existirem. Fica escondido
// quando o grupo tem só 1 variante (produto sem irmãs de cor).
//
// Pedido explícito do usuário, depois de ver a tela de verdade: "quero
// diminuir um pouco o nome do item e quero colocar ao lado na mesma
// linha os círculos das cores disponíveis" — o rótulo "Cores
// disponíveis" (que existia como título da própria seção, numa linha
// separada acima dos círculos) foi removido: ao lado do nome do item já
// fica óbvio o que aquilo é, e repetir o rótulo ali competiria por
// espaço na mesma linha do título. A informação não se perde — cada
// círculo continua com `title`/`aria-label`, e o GRUPO ganha
// `aria-label="Cores disponíveis"` pra quem usa leitor de tela. O nome
// de cada cor embaixo do círculo (pedido "estilo marketplace" de uma
// sessão anterior) foi mantido — só o cabeçalho do grupo que sumiu, não
// a legenda de cada variante.
function variantLabel(variante){
  return [variante.cor, variante.desc].filter((valor) => String(valor || "").trim()).join(" ") || "Padrão";
}

function variantSwatchesBlock(item){
  const grupo = item.variantGroup;
  if(!grupo || grupo.length < 2) return "";
  return `<div class="product-variants-row" role="group" aria-label="Cores disponíveis">
    ${grupo.map((variante) => {
      const rotulo = variantLabel(variante);
      return `<button type="button" class="product-variant-swatch ${String(variante.id) === String(item.id) ? "active" : ""}" data-variant-id="${escapeAttr(variante.id)}" title="${escapeAttr(rotulo)}" aria-label="${escapeAttr(rotulo)}">
        <span class="product-variant-swatch-photo"><img src="${escapeAttr(otimizarFoto(variante.photo, IMG_WIDTH.swatch))}" alt="${escapeAttr(rotulo)}" loading="lazy" decoding="async"></span>
        <span class="product-variant-swatch-label">${escapeHtml(variante.cor || rotulo)}</span>
      </button>`;
    }).join("")}
  </div>`;
}

// Capa da categoria (pedido explícito do usuário): botão persistente,
// nunca escondido atrás de outro controle — equipe marca o item aberto
// como capa da SUA categoria (mesmo campo itens.capa_categoria do
// Cadastro de Itens), desmarcando quem era capa antes.
function capaToggleMarkup(item){
  if(!state.acessoInterno || modoPedido) return "";
  const categoryLabel = getCategories().find((category) => category.cat === item.cat)?.label || item.catLabel;
  const isCapa = Boolean(item.capaCategoria);
  return `<button type="button" class="catalog-capa-toggle ${isCapa ? "is-active" : ""}" data-capa-toggle title="${isCapa ? "Capa" : "Definir como capa"} da categoria ${escapeAttr(categoryLabel)}">
    <span class="catalog-capa-toggle-star" aria-hidden="true">${isCapa ? "★" : "☆"}</span>
    <span>${isCapa ? "Capa da categoria" : "Definir como capa"}</span>
  </button>`;
}

// Painel de foto ambientada — função única usada tanto no primeiro render
// (productTemplate) quanto ao trocar de variante (applyVariant), pra não
// duplicar o template em dois lugares (o comportamento de sempre —
// mostra item.events[0], sem mudar) e, pra equipe interna, soma os 3
// pontinhos de seleção de slot (galeria_01/02/03) usados pela edição
// inline — ver [data-inline-edit] em bindInteractions().
function eventPanelMarkup(item, index){
  const event = item.events[0];
  const img = event
    ? `<img class="product-event-image" src="${escapeAttr(otimizarFoto(event.img, IMG_WIDTH.hero, IMG_QUALITY_HERO))}" alt="${escapeAttr(event.label)}" data-event-index="0" data-original-src="${escapeAttr(event.img)}" ${index === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`
    : `<img class="event-fallback" src="${escapeAttr(FOTO_PLACEHOLDER)}" alt="Sem foto">`;
  const controls = eventControlsMarkup(item);
  if(!state.acessoInterno || modoPedido) return img + controls;
  const slots = ["galeria_01", "galeria_02", "galeria_03"];
  const picker = `<div class="catalog-event-slot-picker">${slots.map((slot) => {
    const filled = item.events.some((foto) => foto.slot === slot);
    return `<button type="button" class="catalog-event-slot-dot ${filled ? "is-filled" : ""}" data-inline-edit="${escapeAttr(slot)}" aria-label="Ajustar ${escapeAttr(ITEM_PHOTO_SLOTS_CONFIG[slot].label)}"></button>`;
  }).join("")}</div>`;
  return img + controls + picker;
}

// Setas (anterior/próxima) e "pausar" da foto ambientada (pedido do usuário: "na foto do item ambientado eu
// quero que tenha uma seta de avançar ou voltar e um pause também, bem discreto, pra parar de alterar").
// A foto ambientada troca sozinha a cada 10s (startEventRotation); agora dá pra passar na mão e pra parar a
// troca automática. Só aparecem com 2+ fotos (com uma só não há o que trocar). "Pausar" vale pra TODOS os
// itens enquanto a página está aberta (state.eventPaused) — as setas continuam funcionando pausado.
const EVENT_ICONS = {
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="5" width="3.4" height="14" rx="1"/><rect x="13.6" y="5" width="3.4" height="14" rx="1"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
};

function eventPauseAttrs(){
  return state.eventPaused
    ? { label: "Retomar a troca automática das fotos", icon: EVENT_ICONS.play }
    : { label: "Pausar a troca automática das fotos", icon: EVENT_ICONS.pause };
}

function eventControlsMarkup(item){
  if(item.events.length < 2) return "";
  const pause = eventPauseAttrs();
  return `<button type="button" class="catalog-event-nav is-prev" data-event-nav="prev" aria-label="Foto ambientada anterior" title="Anterior">${EVENT_ICONS.prev}</button>
    <button type="button" class="catalog-event-nav is-next" data-event-nav="next" aria-label="Próxima foto ambientada" title="Próxima">${EVENT_ICONS.next}</button>
    <button type="button" class="catalog-event-pause" data-event-pause aria-pressed="${state.eventPaused}" aria-label="${pause.label}" title="${pause.label}">${pause.icon}</button>`;
}

// Todos os botões de pausar que estão na tela acompanham o estado (só as seções renderizadas existem no DOM).
function syncEventPauseButtons(){
  const pause = eventPauseAttrs();
  document.querySelectorAll("[data-event-pause]").forEach((button) => {
    button.setAttribute("aria-pressed", String(state.eventPaused));
    button.setAttribute("aria-label", pause.label);
    button.title = pause.label;
    button.innerHTML = pause.icon;
  });
}

// Sugestões de combinação (pedido explícito do usuário, no lugar onde
// ficavam as fotos de Detalhe: "quero que apareça alguns itens
// relacionados, esses itens você coloca itens que são da mesma
// subcategoria lá dentro de cadastro... pra pessoa conseguir ver
// sugestões de combinações"). Mesma categoria E subcategoria do item
// aberto (nunca só subcategoria isolada — duas categorias diferentes
// poderiam coincidir no nome da subcategoria por acaso); item sem
// subcategoria cadastrada não tem como ter "relacionados" (nada pra
// comparar). Nunca inclui o próprio item nem as variantes de cor dele
// (variantGroup) — sugerir a mesma poltrona noutra cor não é uma
// "combinação". Lê de state.items (lista principal, uma entrada por
// grupo de variante) pra cada item relacionado resolver direto pra uma
// seção já renderizada (mesma categoria = já está no DOM da imersiva).
function relatedItems(item){
  if(!item.subcat) return [];
  const ownGroupIds = new Set((item.variantGroup || [item]).map((variante) => String(variante.id)));
  return state.items.filter((candidate) =>
    candidate.cat === item.cat && candidate.subcat === item.subcat && !ownGroupIds.has(String(candidate.id))
  );
}

// Faixa passando sozinha (pedido explícito do usuário: "eles ficarão
// passando ali") — CSS puro (@keyframes translateX 0→-50%, ver
// .catalog-related-track em catalogo.css), pausa no hover/foco pra dar
// tempo de clicar. A lista dobrada (looped) é o truque padrão de loop
// perfeito: ao andar exatamente 50% da largura (que é 2x a lista real),
// a "cópia" cai visualmente onde o original começou. Duração
// proporcional à quantidade REAL de itens (não à cópia), com um piso —
// poucos itens não podem passar rápido demais pra dar tempo de ver.
// "Mas quero a foto desses itens pequena mesmo" — só foto pequena, nome
// só aparece no hover (mesmo padrão de revelação já usado no modo
// mosaico). Precisa de 2+ pra fazer sentido como faixa "passando" — com
// só 1, a cópia ficaria só repetindo a mesma foto sem nenhum efeito.
function relatedItemsMarkup(item){
  const related = relatedItems(item);
  if(related.length < 2) return "";
  const looped = [...related, ...related];
  const duration = Math.max(18, related.length * 4);
  // Só a 1ª cópia (índice < related.length) recebe foco por teclado — a
  // 2ª existe só pro loop visual da animação, dar Tab nela repetiria os
  // mesmos itens de novo sem nenhum motivo.
  return `<div class="catalog-related-items" style="--catalog-related-duration:${duration}s">
    <span class="catalog-related-label">Combine também com</span>
    <div class="catalog-related-track">
      ${looped.map((relacionado, i) => `<button type="button" class="catalog-related-item" data-related-item="${escapeAttr(relacionado.id)}" aria-label="Ver ${escapeAttr(relacionado.name)}"${i >= related.length ? ' tabindex="-1" aria-hidden="true"' : ""}>
        <img class="catalog-related-photo" src="${escapeAttr(otimizarFoto(relacionado.photo, IMG_WIDTH.thumb))}" alt="${escapeAttr(relacionado.name)}" loading="lazy" decoding="async">
        <span class="catalog-related-name">${escapeHtml(relacionado.name)}</span>
      </button>`).join("")}
    </div>
  </div>`;
}

const rentalMoney = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
// Decorador: botão (olho) que esconde/mostra os valores na tela — reunião com o cliente final, onde às vezes não quer
// mostrar preço. Só visual: classe catalogo-sem-valores no <html> (CSS no fim de catalogo.css; o PDF do pedido também
// respeita). Lembrado por decorador neste navegador.
function iniciarToggleValores(){
  const botao = $("catalogValoresToggle");
  if(!botao) return;
  if(!state.valoresToggle){ botao.hidden = true; document.documentElement.classList.remove("catalogo-sem-valores"); return; }
  const chave = "catalogo_ocultar_valores:" + (state.catalogSession?.cliente_id || "");
  let ocultos = false;
  try { ocultos = localStorage.getItem(chave) === "1"; } catch {}
  const aplicar = () => {
    document.documentElement.classList.toggle("catalogo-sem-valores", ocultos);
    botao.setAttribute("aria-pressed", String(ocultos));
    botao.classList.toggle("is-ocultos", ocultos);
    const rotulo = ocultos ? "Mostrar valores" : "Ocultar valores";
    botao.title = rotulo; botao.setAttribute("aria-label", rotulo);
  };
  botao.hidden = false;
  aplicar();
  if(botao.dataset.ligado) return;
  botao.dataset.ligado = "1";
  botao.addEventListener("click", () => {
    ocultos = !ocultos;
    try { localStorage.setItem(chave, ocultos ? "1" : "0"); } catch {}
    aplicar();
    notify({ title: ocultos ? "Valores ocultos" : "Valores visíveis", message: ocultos ? "Os preços não aparecem na tela nem no PDF do pedido." : "Os preços voltaram a aparecer.", status: "done" });
  });
}

function rentalPriceMarkup(item, detail = false){
  const value = item.rentalPrice === null ? "Sob consulta" : rentalMoney.format(item.rentalPrice);
  return `<span class="catalog-rental-price${detail ? " catalog-rental-price--detail" : ""}" aria-label="Locação: ${escapeAttr(value)}">${detail ? '<span class="catalog-rental-price-label">Locação</span>' : ""}<span class="catalog-rental-price-value">${escapeHtml(value)}</span></span>`;
}

// "Experimente outro tecido" (personalização com IA): botão pequeno escrito, ao lado do nome do item (pedido do usuário),
// no lugar do antigo cartão "SOB MEDIDA". Se não couber ao lado do nome, desce pra linha de baixo.
// Item personalizável COM personalização cadastrada (cartela de tecidos/tintas, Estoque > Personalizações): o botão vira
// "Personalizar" e abre a cartela com os códigos (pedido do usuário, out/2026). Só vale para item marcado como
// personalizável (pedido do usuário); sem cartela, continua o envio da foto do tecido.
// Personalização sem nenhum material "escolhido pelo cliente" (só materiais fixos) não tem o que escolher: fica o botão antigo.
const temCartela = (item) => Boolean(item?.personalizable) && !ehVisitante()
  && personalizacoesDoItem(item.id).some((p) => (p.tiposCartela || []).length > 0);
function bespokeTexto(item){ return temCartela(item) ? "Personalizar" : personalizacaoPintura(item)?"Experimente sua cor":"Experimente outro tecido"; }
function bespokeIconMarkup(item){
  const ativo = Boolean(item.personalizable);
  return `<button type="button" class="product-bespoke-icon${ativo ? "" : " hidden"}" data-customize-item="${escapeAttr(item.id)}" aria-label="${temCartela(item) ? "Personalizar — escolha o tecido ou a tinta pelo código" : bespokeTexto(item) + " — personalize com inteligência artificial"}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7z"/></svg><span>${bespokeTexto(item)}</span>
  </button>`;
}
function atualizarBotaoPersonalizar(botao, item){
  if(!botao || !item) return;
  botao.dataset.customizeItem = String(item.id);
  botao.classList.toggle("hidden", !item.personalizable);
  const span = botao.querySelector("span"); if(span) span.textContent = bespokeTexto(item);
  botao.setAttribute("aria-label", temCartela(item) ? "Personalizar — escolha o tecido ou a tinta pelo código" : bespokeTexto(item) + " — personalize com inteligência artificial");
}

function productTemplate(item, index){
  const personalizavel = !ehVisitante() && (item.personalizable || item.variantGroup?.some((variante) => variante.personalizable));
  return `<section class="catalog-product-section" id="produto-${escapeAttr(item.id)}" data-product-id="${escapeAttr(item.id)}" data-category="${escapeAttr(item.cat)}" data-search="${escapeAttr(normalizeSearch(`${item.name} ${item.catLabel || ""}`))}">
    <div class="catalog-detail-panel">
      <div class="catalog-detail-top">
        <div class="product-copy product-reveal">
          <div class="product-title-row">
            <div class="product-title-line">
              <h1 class="product-title">${escapeHtml(item.name)}</h1>
              ${personalizavel ? bespokeIconMarkup(item) : ""}
            </div>
            ${variantSwatchesBlock(item)}
          </div>
          <div class="product-rule" aria-hidden="true"></div>
          ${specsPanel(item)}
          ${capaToggleMarkup(item)}
          ${rentalPriceMarkup(item, true)}
          ${projetoAddMarkup(item.id, "page")}
        </div>
        <div class="product-main-media product-reveal${state.acessoInterno && !modoPedido ? " catalog-editable" : ""}" data-active-slot="principal">
          <img class="product-main-image" src="${escapeAttr(otimizarFoto(item.photo, IMG_WIDTH.hero, IMG_QUALITY_HERO))}" alt="${escapeAttr(item.name)}" data-original-src="${escapeAttr(item.photo)}" data-original-alt="${escapeAttr(item.name)}" ${index === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">
          ${mainCarouselMarkup(item)}
          ${state.acessoInterno && !modoPedido ? `<span class="catalog-inline-edit-badge" data-inline-edit="principal" role="button" tabindex="0" aria-label="Ajustar foto principal">✎</span>` : ""}
        </div>
      </div>
      ${relatedItemsMarkup(item)}
    </div>
    <aside class="product-event-panel${state.acessoInterno && !modoPedido ? " catalog-editable" : ""}">
      ${eventPanelMarkup(item, index)}
    </aside>
  </section>`;
}

// Nome mostrado como título da visualização em grade — mesma categoria
// ativa no momento (ver applyView), calculado aqui em vez de guardado à
// parte pra nunca ficar desatualizado.
function currentViewLabel(){
  return getCategories().find((category) => category.cat === state.activeView)?.label || "";
}

// Rótulo no cabeçalho, no lugar onde ficavam os botões "Biblioteca"/
// "Painel 3D" (removidos a pedido do usuário: "ali onde está biblioteca
// e painel 3d no menu eu quero remover, e ali sempre vai entrar o nome
// da página que estamos" — Portal = "Home", grade de categorias =
// "Categoria", dentro de uma categoria = o nome dela, overlays =
// "Biblioteca"/"Painel 3D"). Diferente da trilha logo abaixo, este
// SEMPRE mostra algo (não some no Portal) — chamado de dentro de
// syncNavigation(), que já roda em todo ponto de navegação certo.
// Extraído de updatePageLabel() pra ser reaproveitado pelas legendas das
// setas de voltar/avançar (ver trackNavHistory() mais abaixo) — mesmo
// texto pra QUALQUER screen {activeView, overlay}, não só o atual.
function screenLabelFor(screen){
  if(screen.overlay === "project-entry") return "Catálogo";
  if(screen.overlay === "biblioteca") return "Biblioteca";
  if(screen.overlay === "projetos") return "Pedidos";
  if(screen.overlay === "studio") return "3D Livre";
  if(screen.activeView === GATEWAY_VIEW) return "Home";
  if(screen.activeView === HOME_VIEW) return "Categorias";
  if(screen.activeView === FILTER_VIEW) return "Resultados";
  return getCategories().find((category) => category.cat === screen.activeView)?.label || "Categoria";
}

function updatePageLabel(){
  const label = $("catalogPageLabel");
  if(!label) return;
  const text = screenLabelFor({ activeView: state.activeView, overlay: state.overlay });
  if(label.textContent !== text) label.textContent = text;
}

// LINHA DO TEMPO das telas visitadas, no cabeçalho (pedido explícito do
// usuário, evoluindo as antigas setas de voltar/avançar: "no menu eu quero
// algo conceitual, eu quero que forme tipo uma linha do tempo com todas as
// páginas que eu acessei, então por exemplo, a primeira seria home, a
// segunda seria categorias, a terceira seria bares... a minha tela que eu
// estou agora ela deve ser sempre centralizada e do jeito que está hoje...
// quando eu mudasse de página rolasse um efeito no menu trocando de uma
// tela pra outra, tipo uma rolagem"). Modelo de HISTÓRICO (a ORDEM em que a
// pessoa navegou, com repetição — Home › Categorias › Bares › Categorias),
// diferente da antiga trilha #catalogBreadcrumb (HIERARQUIA Catálogo/
// Categoria/Item, já removida). Cada entrada é `{id, activeView, overlay}` — o suficiente pra
// restaurar a tela via applyView()/openXOverlay(), sem tentar preservar
// estado mais fino (scroll, item em foco, filtro). O `id` é o que permite
// a animação de rolagem reconhecer a MESMA entrada entre uma renderização
// e a seguinte (ver renderTimeline()).
//
// Estrutura no cabeçalho: [entradas anteriores] [#catalogPageLabel = a
// tela ATUAL] [entradas seguintes] — as duas laterais são colunas iguais
// de um grid `1fr auto 1fr`, então a tela atual fica no centro exato como
// já era (ver .catalog-navigation em catalogo.css); as laterais só
// mostram o que couber, esmaecendo pra fora.
let navEntrySeq = 0;
const TIMELINE_MAX_SIDE = 14;
const TIMELINE_MAX_HISTORY = 60;

function trackNavHistory(){
  const screen = { activeView: state.activeView, overlay: state.overlay };
  const current = state.navCurrent;
  if(!current){
    state.navCurrent = { id: ++navEntrySeq, ...screen };
  }else if(state.navSuppress){
    // navSuppress fica true só durante jumpToHistoryEntry() (clique numa
    // entrada da linha do tempo) — as pilhas já foram reorganizadas à mão
    // ali; empilhar de novo aqui criaria um loop. Só sincroniza a tela da
    // entrada com o que realmente ficou ativo (abrir um overlay não muda
    // state.activeView, então os dois podem diferir).
    current.activeView = screen.activeView;
    current.overlay = screen.overlay;
  }else if(current.activeView !== screen.activeView || current.overlay !== screen.overlay){
    state.navBack.push(current);
    if(state.navBack.length > TIMELINE_MAX_HISTORY) state.navBack.shift();
    // Navegação NOVA descarta as entradas "seguintes" — igual navegador.
    state.navForward = [];
    state.navCurrent = { id: ++navEntrySeq, ...screen };
  }
  renderTimeline();
}

function restoreNavScreen(screen){
  if(screen.overlay === "project-entry") activateGatewayTile("catalogo");
  else if(screen.overlay === "biblioteca") openBibliotecaOverlay();
  else if(screen.overlay === "studio") openStudioOverlay();
  else if(screen.overlay === "projetos") openProjetosOverlay();
  else applyView(screen.activeView);
}

// Vai direto pra QUALQUER entrada da linha do tempo (anterior ou seguinte,
// pulando quantas telas forem) — a lista inteira vira [...voltar, atual,
// ...avançar], o alvo vira a tela atual e o que estava antes/depois dele
// se reparte de novo nos dois lados.
function jumpToHistoryEntry(id){
  const all = [...state.navBack, state.navCurrent, ...state.navForward];
  const targetIndex = all.findIndex((entry) => String(entry.id) === String(id));
  if(targetIndex < 0 || targetIndex === state.navBack.length) return;
  const target = all[targetIndex];
  state.navBack = all.slice(0, targetIndex);
  state.navForward = all.slice(targetIndex + 1);
  state.navCurrent = target;
  state.navSuppress = true;
  restoreNavScreen(target);
  state.navSuppress = false;
}

function timelineItemMarkup(entry, distance){
  const label = screenLabelFor(entry);
  return `<button type="button" class="catalog-timeline-item${distance === 1 ? " is-near" : ""}" data-timeline-entry="${entry.id}" style="--d:${distance}" aria-label="${escapeAttr(`Ir para ${label}`)}"><span>${escapeHtml(label)}</span></button>`;
}

// Retrato da posição/tamanho/opacidade de cada entrada visível (as das
// laterais + a tela atual, que é o próprio #catalogPageLabel) — a base da
// animação "FLIP": mede ANTES de mexer no DOM, mede DEPOIS, e anima cada
// elemento do lugar antigo pro novo, pelo `id` da entrada.
function timelineSnapshot(){
  const snapshot = new Map();
  const put = (element, id) => {
    const box = element.getBoundingClientRect();
    if(!box.width || !box.height || !id) return;
    snapshot.set(String(id), { cx: box.left + box.width / 2, cy: box.top + box.height / 2, w: box.width, opacity: Number(getComputedStyle(element).opacity) });
  };
  document.querySelectorAll("#catalogTimelinePast [data-timeline-entry], #catalogTimelineFuture [data-timeline-entry]").forEach((element) => put(element, element.dataset.timelineEntry));
  const label = $("catalogPageLabel");
  if(label) put(label, label.dataset.entryId);
  return snapshot;
}

const TIMELINE_ANIMATION = { duration: 640, easing: "cubic-bezier(.22,1,.36,1)" };

// "Rolagem" ao trocar de tela (pedido explícito do usuário): a tela que
// era a atual ENCOLHE e desliza pro lado virando uma entrada da linha do
// tempo, e a nova cresce/entra no centro — tudo junto, como uma fita
// rolando. Entrada que já existia (mesmo id) vai do lugar antigo pro novo;
// a tela ATUAL nova, quando é uma navegação inédita (não existia antes),
// entra vinda da direita.
function animateTimeline(first){
  if(!first.size || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const last = timelineSnapshot();
  const label = $("catalogPageLabel");
  const mobile = window.matchMedia("(max-width: 767px)").matches;
  const targets = mobile
    ? [[label, label.dataset.entryId]]
    : [...document.querySelectorAll("#catalogTimelinePast [data-timeline-entry], #catalogTimelineFuture [data-timeline-entry]")].map((element) => [element, element.dataset.timelineEntry]).concat([[label, label.dataset.entryId]]);
  targets.forEach(([element, id]) => {
    const to = last.get(String(id));
    if(!to) return;
    const from = first.get(String(id));
    if(!from || mobile){
      const isLabel = element === label;
      const shift = isLabel ? (from ? from.cx - to.cx : 90) : 0;
      element.animate(
        [{ transform: `translateX(${shift}px)`, opacity: 0 }, { transform: "none", opacity: to.opacity }],
        TIMELINE_ANIMATION
      );
      return;
    }
    const scale = to.w ? from.w / to.w : 1;
    element.animate(
      [
        { transform: `translate(${from.cx - to.cx}px, ${from.cy - to.cy}px) scale(${scale})`, opacity: from.opacity },
        { transform: "none", opacity: to.opacity },
      ],
      TIMELINE_ANIMATION
    );
  });
}

// Só redesenha (e anima) quando a linha do tempo mudou de verdade —
// syncNavigation() roda várias vezes por navegação (applyView chama duas)
// e a cada troca de item por scroll, e nada disso deve reiniciar a
// animação: a assinatura (ids + rótulos) filtra esses casos.
function renderTimeline(){
  const past = $("catalogTimelinePast");
  const future = $("catalogTimelineFuture");
  const label = $("catalogPageLabel");
  const current = state.navCurrent;
  if(!past || !future || !label || !current) return;
  const backSlice = state.navBack.slice(-TIMELINE_MAX_SIDE);
  const forwardSlice = state.navForward.slice(0, TIMELINE_MAX_SIDE);
  const currentLabel = screenLabelFor(current);
  const signature = [backSlice.map((entry) => `${entry.id}:${screenLabelFor(entry)}`).join(","), `${current.id}:${currentLabel}`, forwardSlice.map((entry) => `${entry.id}:${screenLabelFor(entry)}`).join(",")].join("|");
  if(signature === state.timelineSignature) return;
  const first = timelineSnapshot();
  past.innerHTML = backSlice.map((entry, index) => timelineItemMarkup(entry, backSlice.length - index)).join("");
  future.innerHTML = forwardSlice.map((entry, index) => timelineItemMarkup(entry, index + 1)).join("");
  label.textContent = currentLabel;
  label.dataset.entryId = String(current.id);
  // No Portal (rótulo "Home") as laterais somem — mesmo pedido explícito
  // das antigas setas: "na home não precisa ter esses botões, só nos
  // outros". A tela atual continua lá, centralizada, como sempre.
  label.closest(".catalog-navigation")?.classList.toggle("is-portal", state.activeView === GATEWAY_VIEW && !state.overlay);
  state.timelineSignature = signature;
  animateTimeline(first);
}

// Atalhos de teclado do Comercial (out/2026): F2 vai para o Catálogo (categorias) e F4 vai direto para a pesquisa
// (uma tecla só, pedido do usuário; funcionam mesmo digitando num campo). Alt+C/Alt+P continuam valendo.
// Dentro do pedido (iframe) quem decide a etapa é a tela do pedido, então o atalho é repassado para ela.
// No catálogo o cursor fica sempre na pesquisa (pedido do usuário: "pra não se perder"): volta para ela depois de
// cada navegação e, digitando fora de um campo, as letras vão para ela. Não em tela de toque (abriria o teclado).
function focarPesquisaCatalogo(){
  if(state.overlay || state.activeView === GATEWAY_VIEW) applyView(HOME_VIEW);
  const input = $("catalogSearch");
  if(!input || !input.offsetParent) return false;
  input.focus();
  input.select();
  return true;
}
window.focarPesquisaCatalogo = focarPesquisaCatalogo;
function atalhoComercial(event){
  if(event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return "";
  if(!event.altKey) return event.key === "F2" ? "catalogo" : event.key === "F4" ? "pesquisar" : "";
  return event.code === "KeyC" ? "catalogo" : event.code === "KeyP" ? "pesquisar" : "";
}
const campoDigitavel = (el) => Boolean(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)));
function podeFocarPesquisa(){
  if(matchMedia("(hover: none), (pointer: coarse)").matches || document.querySelector("dialog[open]")) return false;
  const assistente = document.getElementById("catalogAssistente");
  if(assistente && !assistente.hidden) return false;
  const ativo = document.activeElement;
  if(campoDigitavel(ativo) && ativo.id !== "catalogSearch") return false;
  // dentro do pedido: não tira o cursor de um campo da tela do pedido
  try { const fora = window.parent !== window && window.parent.document.activeElement; if(fora && fora.tagName !== "IFRAME" && campoDigitavel(fora)) return false; } catch {}
  const input = $("catalogSearch");
  return Boolean(input && input.offsetParent);
}
// Dez/2026 (pedido do usuário): a pesquisa NÃO fica mais marcada ao entrar nem a cada troca de tela. Continua valendo:
// digitar fora de um campo leva a letra para a pesquisa, F4 vai para ela, ↑ na 1ª linha de cards volta para ela.
function manterCursorNaPesquisa(){}
function bindAtalhosTeclado(){
  const busca = $("catalogSearch");
  if(busca){ busca.placeholder = "Pesquisar (F4)"; busca.title = "F4 vai para a pesquisa · Esc limpa"; busca.setAttribute("aria-keyshortcuts", "F4 Escape"); busca.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){e.preventDefault();e.stopPropagation();busca.value='';busca.dispatchEvent(new Event('input',{bubbles:true}));}}); }
  // + (fora de um campo, ou na pesquisa) cria um ambiente novo, nunca vai para a pesquisa (nov/2026)
  document.addEventListener("keydown", (event) => {
    if(event.key !== "+" || event.ctrlKey || event.metaKey || event.altKey || ehVisitante() || !window.catalogNovoAmbiente) return;
    if(document.querySelector("dialog[open], .cpj-qty-pop")) return;
    const ativo = document.activeElement;
    if(campoDigitavel(ativo) && ativo !== $("catalogSearch")) return;
    event.preventDefault(); event.stopPropagation();
    window.catalogNovoAmbiente();
  }, true);
  // digitando fora de um campo, a letra vai para a pesquisa
  document.addEventListener("keydown", (event) => {
    if(event.key.length !== 1 || event.key === " " || event.ctrlKey || event.metaKey || event.altKey) return;
    if(campoDigitavel(document.activeElement) || !podeFocarPesquisa()) return;
    busca.__porDigitacao = true;
    $("catalogSearch").focus({ preventScroll: true });
    busca.__porDigitacao = false;
    $("catalogSearch").select(); // a palavra anterior é trocada pela nova (nov/2026, pedido do usuário)
  });
  // Toda vez que o cursor chega na pesquisa vindo de outro lugar, o texto fica marcado: digitar já substitui
  // (sem precisar apagar a palavra anterior). Um clique dentro do texto continua posicionando o cursor normalmente.
  if(busca){
    let veioDoMouse = false;
    busca.addEventListener("pointerdown", () => { veioDoMouse = document.activeElement === busca; });
    busca.addEventListener("focus", () => { if(busca.__porDigitacao){ veioDoMouse = false; return; } if(!veioDoMouse) requestAnimationFrame(() => { if(document.activeElement === busca) busca.select(); }); veioDoMouse = false; });
  }
  manterCursorNaPesquisa();
  // Setas escolhem os cards (itens e categorias) e Enter num item abre a quantidade (nov/2026, pedido do usuário):
  // ← → card anterior/seguinte, ↑ ↓ o card de cima/de baixo na mesma coluna. Da pesquisa, ↓ vai para o 1º card.
  document.addEventListener("keydown", (event) => {
    if(!/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Enter)$/.test(event.key) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if(document.querySelector("dialog[open], .cpj-qty-pop")) return;
    const ativo = document.activeElement;
    const cards = [...document.querySelectorAll("#catalogGrid .catalog-grid-card")].filter((c) => c.getClientRects().length && !c.closest("[hidden]"));
    if(!cards.length) return;
    const card = ativo?.classList?.contains("catalog-grid-card") ? ativo : null;
    if(!card){
      if(event.key === "Enter") return;
      const naPesquisa = ativo === $("catalogSearch");
      if(campoDigitavel(ativo) && !(naPesquisa && event.key === "ArrowDown")) return;
      if(ativo && ativo !== document.body && !naPesquisa && !campoDigitavel(ativo) && ativo.closest("button,a,[role=button]")) return;
      event.preventDefault();
      cards[0].focus(); cards[0].scrollIntoView({ block: "nearest" });
      return;
    }
    if(event.key === "Enter"){
      const qtd = card.querySelector("[data-projeto-qty]");
      if(!qtd) return; // sem projeto (visitante) Enter abre o item, como antes
      event.preventDefault(); event.stopPropagation();
      if(modoPedido) escolherNoCard(card); else qtd.click();
      return;
    }
    event.preventDefault();
    const i = cards.indexOf(card);
    let alvo = null;
    if(event.key === "ArrowRight") alvo = cards[i + 1];
    else if(event.key === "ArrowLeft") alvo = cards[i - 1];
    else{
      const r = card.getBoundingClientRect(), cx = r.left + r.width / 2, desce = event.key === "ArrowDown";
      let melhor = Infinity;
      for(const c of cards){
        if(c === card) continue;
        const q = c.getBoundingClientRect();
        const dy = desce ? q.top - r.top : r.top - q.top;
        if(dy < r.height / 2) continue; // só a linha de baixo (ou de cima)
        const nota = dy * 4 + Math.abs(q.left + q.width / 2 - cx);
        if(nota < melhor){ melhor = nota; alvo = c; }
      }
      if(!alvo && !desce){ $("catalogSearch")?.focus(); return; } // ↑ na 1ª linha volta para a pesquisa
    }
    if(alvo){ alvo.focus({ preventScroll: true }); alvo.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  }, true);
  document.addEventListener("keydown", (event) => {
    const acao = atalhoComercial(event);
    if(!acao || document.querySelector("dialog[open]")) return;
    event.preventDefault();
    if(modoPedido && window.parent.__pedidoAtalho){ window.parent.__pedidoAtalho(acao); return; }
    if(acao === "catalogo") applyView(HOME_VIEW);
    else focarPesquisaCatalogo();
  });
  if(new URLSearchParams(location.search).get("pesquisar") === "1") setTimeout(focarPesquisaCatalogo, 300);
}

function bindNavHistory(){
  window.appBeforeLeave=beforeLeaveProjetos;
  window.appGoBack=async()=>{
    if(await backCatalogProjetos()) return true;
    if(!state.overlay && closeSingleItem()) return true;
    if(state.overlay === "biblioteca" && backCatalogBiblioteca()) return true; // dentro de pasta: sobe uma pasta
    if(state.navBack.length){ jumpToHistoryEntry(state.navBack.at(-1).id); return true; }
    if(state.overlay || state.activeView!==GATEWAY_VIEW){ applyView(GATEWAY_VIEW); return true; }
    return false;
  };
  // Aberto pelo menu do sistema (dentro do dashboard): Voltar à esquerda da pesquisa, na linha do título (dez/2026,
  // pedido do usuário). Dentro do pedido comercial não: a tela do pedido tem o Voltar dela.
  if(window!==window.parent && !modoPedido && !document.getElementById('catalogGlobalBack')){
    const back=document.createElement('button'); back.id='catalogGlobalBack'; back.type='button';
    back.className='catalog-global-back is-sistema';
    back.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span>Voltar</span>';
    back.onclick=async()=>{ if(!(await window.appGoBack())) applyView(GATEWAY_VIEW); };
    const tools=document.querySelector('.catalog-top-tools');
    if(tools) tools.prepend(back);
  }
  if(window===window.parent && !document.getElementById('catalogGlobalBack')){
    const back=document.createElement('button'); back.id='catalogGlobalBack'; back.type='button';
    back.className='catalog-global-back';
    back.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span>Voltar</span>';
    back.onclick=async()=>{ if(!(await window.appGoBack())) applyView(GATEWAY_VIEW); };
    // Abaixo da logo, fora do menu (pedido do usuário). Mora em .catalog-top-chrome (sticky), então acompanha o
    // cabeçalho ao rolar; as telas reservam um respiro no topo pra ele não cobrir nada (ver .catalog-global-back no CSS).
    const chrome=document.querySelector('.catalog-top-chrome');
    (chrome||document.body).append(back);
    document.body.classList.add('catalog-tem-voltar');
    // A busca fica logo à direita dele (CSS .catalog-top-tools): guarda a largura real do botão.
    const medirVoltar=()=>{ if(back.offsetWidth) document.documentElement.style.setProperty('--catalog-voltar-w', back.offsetWidth+'px'); };
    requestAnimationFrame(medirVoltar); document.fonts?.ready?.then(medirVoltar);
  }
  const onClick = (event) => {
    const item = event.target.closest("[data-timeline-entry]");
    if(item) jumpToHistoryEntry(item.dataset.timelineEntry);
  };
  $("catalogTimelinePast")?.addEventListener("click", onClick);
  $("catalogTimelineFuture")?.addEventListener("click", onClick);
}

// Estado de navegação do catálogo — chamada por applyView() (troca de
// categoria/Home), setActiveOverlay() (abrir/fechar Biblioteca/3D
// Livre/Composições), pelo observer de seção (rolar pra outro item, ver
// setupObservers()) e pela busca. Sempre recalcula do zero a partir de
// state.activeView/state.overlay. (Chamava-se renderBreadcrumb() quando
// também desenhava a trilha "Catálogo / Categoria / Item" abaixo do
// cabeçalho — a trilha foi apagada a pedido do usuário; o caminho
// percorrido continua na linha do tempo do cabeçalho.)
function syncNavigation(){
  // trackNavHistory() vem ANTES de updatePageLabel() de propósito: a
  // animação da linha do tempo mede o rótulo com o texto ANTIGO ainda no
  // lugar (renderTimeline() é quem troca o texto); updatePageLabel() só
  // garante o texto certo quando a linha do tempo não redesenhou.
  trackNavHistory();
  updatePageLabel();
  // A pílula do projeto ativo aparece na navegação do catálogo (categorias, itens), não no Portal nem dentro dos
  // overlays (onde o próprio módulo já mostra/pergunta o destino).
  setProjetoDockVisible(!state.overlay && state.activeView !== GATEWAY_VIEW);
  // Na Home (Portal) não tem busca nem "← Voltar" (pedido explícito do usuário) — ver .catalog-no-portal no CSS.
  document.body.classList.toggle("catalog-no-portal", !state.overlay && state.activeView === GATEWAY_VIEW);
  manterCursorNaPesquisa();
}

// Foto de capa de uma categoria, pra Home (pedido explícito do usuário):
// usa o item marcado capaCategoria=true nessa categoria; sem nenhum
// marcado, cai pro primeiro item da categoria (decisão confirmada com o
// usuário — a categoria nunca aparece sem foto na Home).
function categoryCoverPhoto(cat){
  const itemsInCategory = state.items.filter((item) => item.cat === cat);
  const cover = itemsInCategory.find((item) => item.capaCategoria) || itemsInCategory[0];
  return cover?.photo || FOTO_PLACEHOLDER;
}

// Home do catálogo (pedido explícito do usuário — substitui a antiga tela
// de Destaques e o menu de categorias do cabeçalho): um card por
// categoria, mesmo formato visual dos cards de produto da visualização em
// grade (ver renderGridMarkup), só que com o nome da categoria + a foto de
// capa em vez de nome do produto + dimensões. Sem título "Categorias"
// aqui dentro (tinha um <h2>, removido a pedido do usuário: "como o nome
// está no menu, o que está embaixo pode remover pra não ficar
// duplicado" — ver #catalogPageLabel no cabeçalho, que já mostra isso).
// Clicar num card entra na
// categoria (ver data-home-category em bindInteractions).
// Filtros da tela "Categorias" (pedido do usuário: "quero colocar alguns filtros dentro do módulo de
// categorias, exemplos de filtro... Material, Estilo e customizáveis, quando fizermos isso aparece todos
// os itens com esse filtro e separados por categoria, então imagina que aparece aparadores, aí em baixo os
// móveis, aí depois armários e por aí vai").
//
// Sem nenhum filtro, a tela é a grade de categorias de sempre. Com algum filtro ativo, a grade de
// categorias dá lugar aos ITENS que passam por todos os filtros, agrupados por categoria (um título por
// categoria, com a contagem, e os cards do item embaixo). Regras: dentro de um mesmo filtro os valores
// marcados se somam (Madeira OU Ferro); entre filtros diferentes, todos precisam bater (Madeira E
// personalizável). As contagens ao lado de cada opção respeitam os OUTROS filtros já ativos (quanto
// resultaria se marcasse aquela opção) — uma opção que zeraria fica apagada.
//
// Um filtro sem nenhuma opção nos itens carregados NÃO aparece (hoje nenhum item tem "Estilo"
// cadastrado, então só aparecem Material e Personalizáveis — Estilo entra sozinho quando houver dado).
// O estado (`state.homeFilters`) fica guardado enquanto a pessoa navega (abrir um item e voltar pela
// linha do tempo mantém os filtros) e só zera ao voltar pro Portal.
const HOME_FILTER_FIELDS = [
  { key: "estilo", label: "Estilo" },
  { key: "material", label: "Material" },
];

function newHomeFilters(){
  return { material: new Set(), estilo: new Set(), personalizable: false };
}

// "Estofado Tecido" e "estofado tecido" (ou com acento diferente) contam como o mesmo valor.
const filterKey = (value) => normalizeSearch(String(value || "").trim().replace(/\s+/g, " "));

function itemIsPersonalizable(item){
  return Boolean(item.personalizable || item.variantGroup?.some((variante) => variante.personalizable));
}

// Um item do catálogo pode ser um GRUPO de variantes (mesma poltrona em 5 cores) — o material é igual
// dentro do grupo (faz parte da chave), mas o estilo pode variar, então olha o grupo inteiro.
function homeFilterKeysOf(item, field){
  const grupo = item.variantGroup?.length ? item.variantGroup : [item];
  return [...new Set(grupo.map((variante) => filterKey(variante[field])).filter(Boolean))];
}

// `skip` = campo a IGNORAR na conta (usado pra contar "quanto daria se eu marcasse esta opção").
function itemMatchesHomeFilters(item, skip = ""){
  const filters = state.homeFilters;
  for(const { key } of HOME_FILTER_FIELDS){
    if(key === skip || !filters[key].size) continue;
    if(!homeFilterKeysOf(item, key).some((valor) => filters[key].has(valor))) return false;
  }
  if(filters.personalizable && skip !== "personalizable" && !itemIsPersonalizable(item)) return false;
  return true;
}

function hasHomeFilters(){
  const filters = state.homeFilters;
  return filters.personalizable || HOME_FILTER_FIELDS.some(({ key }) => filters[key].size > 0);
}

function filteredHomeItems(){
  return state.items.filter((item) => itemMatchesHomeFilters(item));
}

// Opções de um campo (todas as que existem nos itens, ordem alfabética) com a contagem contextual.
// O rótulo mostrado é a grafia mais frequente daquele valor.
function homeFilterOptions(field){
  const grafias = new Map();
  const contagens = new Map();
  state.items.forEach((item) => {
    (item.variantGroup?.length ? item.variantGroup : [item]).forEach((variante) => {
      const bruto = String(variante[field] || "").trim();
      const chave = filterKey(bruto);
      if(!chave) return;
      if(!grafias.has(chave)) grafias.set(chave, new Map());
      grafias.get(chave).set(bruto, (grafias.get(chave).get(bruto) || 0) + 1);
    });
    if(itemMatchesHomeFilters(item, field)) homeFilterKeysOf(item, field).forEach((chave) => contagens.set(chave, (contagens.get(chave) || 0) + 1));
  });
  return [...grafias].map(([key, opcoes]) => ({
    key,
    label: [...opcoes].sort((a, b) => b[1] - a[1])[0][0],
    count: contagens.get(key) || 0,
  })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

function homeFilterFieldMarkup(field, options){
  return `<div class="catalog-filter" data-home-filter-field="${escapeAttr(field.key)}">
    <button type="button" class="catalog-filter-chip catalog-filter-trigger" data-home-filter-trigger="${escapeAttr(field.key)}" aria-haspopup="true" aria-expanded="false">
      <span>${escapeHtml(field.label)}</span><em class="catalog-filter-count" hidden>0</em>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    </button>
    <div class="catalog-filter-panel" role="group" aria-label="${escapeAttr(field.label)}" hidden>
      ${options.map((option) => `<label class="catalog-filter-option"><input type="checkbox" data-home-filter-option="${escapeAttr(field.key)}" value="${escapeAttr(option.key)}"><span class="catalog-filter-option-label">${escapeHtml(option.label)}</span><em class="catalog-filter-option-count">${option.count}</em></label>`).join("")}
    </div>
  </div>`;
}

function homeFilterBarMarkup(){
  const fields = HOME_FILTER_FIELDS.map((field) => ({ field, options: homeFilterOptions(field.key) })).filter(({ options }) => options.length);
  const hasPersonalizable = state.items.some(itemIsPersonalizable);
  if(!fields.length && !hasPersonalizable) return "";
  const chevron = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
  return `<div class="catalog-home-filters-wrap">
    <div class="catalog-home-filters" role="group" aria-label="Filtros">
      <span class="catalog-filter-label">Filtre por...</span>
      ${fields.map(({ field, options }) => homeFilterFieldMarkup(field, options)).join("")}
      ${hasPersonalizable ? `<button type="button" class="catalog-filter-chip" data-home-filter-toggle="personalizable" aria-pressed="false"><span>Personalizáveis</span><em class="catalog-filter-count">0</em>${chevron}</button>` : ""}
    </div>
    <button type="button" class="catalog-filter-clear" id="catalogHomeFilterClear" data-home-filter-clear hidden>Limpar filtros</button>
    <p class="catalog-filter-summary" id="catalogHomeFilterSummary" aria-live="polite"></p>
  </div>`;
}

function homeCategoriesMarkup(categories){
  const reordenavel = Boolean(state.acessoInterno && !modoPedido);
  const alca = `<span class="catalog-grid-drag" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg></span>`;
  return `<div class="catalog-grid catalog-home-grid${reordenavel ? " is-reorderable" : ""}">${categories.map((category) => `
      <button type="button" class="catalog-grid-card catalog-home-card${reordenavel ? " is-reorderable" : ""}" data-home-category="${escapeAttr(category.cat)}"${reordenavel ? ` draggable="true" title="Arraste para mudar a posição"` : ""}>${reordenavel ? alca : ""}
        <span class="catalog-grid-card-photo"><img src="${escapeAttr(otimizarFoto(categoryCoverPhoto(category.cat), IMG_WIDTH.card))}" alt="${escapeAttr(category.label)}" loading="lazy" decoding="async"></span>
        <span class="catalog-grid-card-body"><span class="catalog-grid-card-name">${escapeHtml(category.label)}</span></span>
      </button>`).join("")}
    </div>`;
}

// O que aparece embaixo da barra de filtros: as categorias (sem filtro) ou os itens filtrados, por categoria.
function homeResultsMarkup(items){
  const categories = getCategories();
  if(!hasHomeFilters()) return homeCategoriesMarkup(categories);
  if(!items.length){
    return `<p class="catalog-subcat-empty">Nenhum item com esses filtros. <button type="button" class="catalog-filter-clear-inline" data-home-filter-clear>Limpar filtros</button></p>`;
  }
  return categories.map((category) => {
    const grupo = items.filter((item) => item.cat === category.cat);
    if(!grupo.length) return "";
    return `<section class="catalog-filter-group" aria-label="${escapeAttr(category.label)}">
      <h2 class="catalog-filter-group-title"><span>${escapeHtml(category.label)}</span><em>${grupo.length}</em></h2>
      <div class="catalog-grid">${grupo.map(gridCardMarkup).join("")}</div>
    </section>`;
  }).join("");
}

function renderHomeMarkup(){
  return `<div class="catalog-grid-wrap">
    ${homeFilterBarMarkup()}
    <div id="catalogHomeResults"></div>
  </div>`;
}

// Redesenha só o que depende dos filtros (resultados, contagens, marcações) sem recriar a barra — o painel
// aberto continua aberto e o foco continua na caixinha clicada, então dá pra marcar vários valores seguidos.
function refreshHomeFilters(){
  const results = $("catalogHomeResults");
  if(!results) return;
  const filters = state.homeFilters;
  const active = hasHomeFilters();
  const items = active ? filteredHomeItems() : [];
  state.currentItems = items;
  results.innerHTML = homeResultsMarkup(items);
  centerLastHomeGridRow();
  HOME_FILTER_FIELDS.forEach(({ key }) => {
    const field = document.querySelector(`[data-home-filter-field="${key}"]`);
    if(!field) return;
    const selected = filters[key];
    const trigger = field.querySelector("[data-home-filter-trigger]");
    trigger.classList.toggle("is-active", selected.size > 0);
    const badge = trigger.querySelector(".catalog-filter-count");
    badge.textContent = String(selected.size);
    badge.hidden = selected.size === 0;
    const inputs = new Map([...field.querySelectorAll("[data-home-filter-option]")].map((input) => [input.value, input]));
    homeFilterOptions(key).forEach((option) => {
      const input = inputs.get(option.key);
      if(!input) return;
      input.checked = selected.has(option.key);
      const vazia = option.count === 0 && !input.checked;
      input.disabled = vazia;
      const label = input.closest("label");
      label.classList.toggle("is-empty", vazia);
      label.querySelector(".catalog-filter-option-count").textContent = String(option.count);
    });
  });
  const personalizable = document.querySelector('[data-home-filter-toggle="personalizable"]');
  if(personalizable){
    personalizable.classList.toggle("is-active", filters.personalizable);
    personalizable.setAttribute("aria-pressed", String(filters.personalizable));
    personalizable.querySelector(".catalog-filter-count").textContent = String(state.items.filter((item) => itemMatchesHomeFilters(item, "personalizable") && itemIsPersonalizable(item)).length);
  }
  const clear = $("catalogHomeFilterClear");
  if(clear) clear.hidden = !active;
  const summary = $("catalogHomeFilterSummary");
  if(summary){
    const categorias = new Set(items.map((item) => item.cat)).size;
    summary.textContent = active && items.length
      ? `${items.length} ${items.length === 1 ? "item" : "itens"} em ${categorias} ${categorias === 1 ? "categoria" : "categorias"}`
      : "";
  }
}

function setHomeFilterOpen(key){
  state.homeFilterOpen = key || "";
  document.querySelectorAll("[data-home-filter-field]").forEach((field) => {
    const open = field.dataset.homeFilterField === state.homeFilterOpen;
    field.classList.toggle("is-open", open);
    field.querySelector(".catalog-filter-panel").hidden = !open;
    field.querySelector("[data-home-filter-trigger]").setAttribute("aria-expanded", String(open));
  });
}

function clearHomeFilters(){
  state.homeFilters = newHomeFilters();
  refreshHomeFilters();
}

function renderHome(){
  const grid = $("catalogGrid");
  state.currentHeading = "Categorias";
  state.homeFilterOpen = "";
  grid.classList.add("catalog-products-static-mode");
  // Mesma limpeza de observers/animação da visualização em grade — nada
  // disso se aplica à Home (ver renderProducts, ramo "grid").
  state.sectionObserver?.disconnect();
  state.motionCleanup?.();
  state.activeSection = null;
  const categories = getCategories();
  grid.innerHTML = categories.length ? renderHomeMarkup() : "";
  state.currentItems = [];
  refreshHomeFilters();
  $("catalogEmpty")?.classList.toggle("hidden", categories.length > 0);
}

// Portal de entrada: UMA foto só cobrindo a tela inteira (pedido
// explícito do usuário — ver comentário em GATEWAY_PHOTO_KEY acima),
// com os 3 destinos (Catálogo/Biblioteca/Módulo 3D) sobrepostos como
// zonas de clique lado a lado sobre essa mesma foto, sem foto/borda
// própria de cada um. Equipe interna vê UM SÓ botão "Trocar foto"
// (acessoInterno vem de acessoInternoDoSistema(), calculado uma vez em
// init()); o decorador só clica pra navegar. A foto fica no MESMO bucket
// "biblioteca" (path `${empresaId}/_capas/portal.ext`, dentro da mesma
// política de storage por prefixo de empresa) — sem bucket novo.
state.gatewayClienteId = null;
state.gatewayClientes = [];
state.gatewayCapasPorCliente = {};
state.gatewayCapasEquipe = {};

function renderGateway(){
  const grid = $("catalogGrid");
  grid.classList.add("catalog-products-static-mode");
  state.currentItems = [];
  state.currentHeading = "";
  state.sectionObserver?.disconnect();
  state.motionCleanup?.();
  state.activeSection = null;
  // Os controles da equipe (Ajustar/Trocar foto) ficam FORA das zonas de
  // clique — não tem mais um bloco por destino pra aninhar dentro. O
  // clique pra navegar continua delegado (data-gateway-tile) e ignora
  // cliques que caem dentro do data-gateway-edit/data-gateway-adjust —
  // ver bindInteractions().
  grid.innerHTML = `<div class="catalog-gateway">
    <img class="catalog-gateway-photo" src="${escapeAttr(otimizarFoto(state.gatewayCapas[GATEWAY_PHOTO_KEY] || FOTO_PLACEHOLDER, IMG_WIDTH.gateway, IMG_QUALITY_HERO))}" alt="" loading="eager" decoding="async">
    <div class="catalog-gateway-zones">${blocosDoPortal().map((tile) => `
      <div class="catalog-gateway-zone${blocoBloqueado(tile.key) ? " is-bloqueado" : ""}" data-gateway-tile="${escapeAttr(tile.key)}" role="button" tabindex="0"${blocoBloqueado(tile.key) ? ` aria-label="${escapeAttr(tile.label)} — acesso exclusivo"` : ""}>
        ${blocoBloqueado(tile.key) ? ICONE_CADEADO : ""}<span class="catalog-gateway-title">${escapeHtml(tile.label)}</span>${blocoBloqueado(tile.key) ? '<span class="catalog-gateway-exclusivo">Acesso exclusivo</span>' : ""}
      </div>`).join("")}
    </div>
    ${state.acessoInterno ? `<div class="catalog-gateway-controls">
      <select class="catalog-gateway-client" data-gateway-client aria-label="Decorador da capa da Home">
        <option value="">Home da equipe</option>
        ${state.gatewayClientes.map(c => `<option value="${escapeAttr(c.id)}"${c.id === state.gatewayClienteId ? " selected" : ""}>${escapeHtml(c.nome)}</option>`).join("")}
      </select>
      <button type="button" class="catalog-gateway-adjust" data-gateway-adjust="${GATEWAY_PHOTO_KEY}" aria-label="Ajustar posição e zoom da foto" title="Ajustar foto">✎</button>
      <label class="catalog-gateway-edit" data-gateway-edit="${GATEWAY_PHOTO_KEY}">
        <span>Trocar foto</span>
        <input type="file" accept="image/png,image/jpeg,image/webp" data-gateway-file="${GATEWAY_PHOTO_KEY}">
      </label>
    </div>` : ""}
  </div>`;
  $("catalogEmpty")?.classList.add("hidden");
}

async function carregarCapasGateway(){
  try{
    if(ehVisitante()){
      const { data, error } = await supabase.rpc("catalogo_capas_publico", paramEmpresaDoLink());
      if(error) throw error;
      state.gatewayCapas = data && typeof data === "object" ? data : {};
      return;
    }
    const externo = Boolean(state.catalogSession?.token);
    const { data, error } = await supabase.rpc(
      externo ? "catalogo_capas_carregar" : "catalogo_capas_carregar_interno",
      externo ? { p_token: state.catalogSession.token } : { p_empresa_id: state.catalogSession.empresa_id }
    );
    if(error) throw error;
    state.gatewayCapas = data && typeof data === "object" ? data : {};
    if(!externo){
      const { clientes = [], capas_clientes = [], ...capasEquipe } = state.gatewayCapas;
      state.gatewayClientes = clientes;
      state.gatewayCapasEquipe = capasEquipe;
      state.gatewayCapasPorCliente = {};
      for(const capa of capas_clientes){
        (state.gatewayCapasPorCliente[capa.cliente_id] ||= {})[capa.chave] = capa.url;
      }
      state.gatewayCapas = state.gatewayClienteId
        ? (state.gatewayCapasPorCliente[state.gatewayClienteId] ||= {}) : capasEquipe;
    }
  }catch(error){
    console.error("Não foi possível carregar as fotos do portal:", error);
    state.gatewayCapas = {};
  }
}

function extensaoImagemGateway(mime){
  return ({ "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" })[mime] || "png";
}

// Retorna true/false (sucesso/falha) — usado tanto pela troca instantânea
// (clique direto em "Trocar foto") quanto pelo ajuste inline
// (applyInlineEdit(), que precisa saber se deu certo pra decidir se fecha
// a sessão de crop ou deixa aberta pra tentar de novo).
async function trocarCapaGateway(chave, file){
  if(!state.acessoInterno) return false;
  if(!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 15 * 1024 * 1024){
    notify({ title: "Não foi possível trocar a foto", message: "Envie uma imagem PNG, JPG ou WebP de até 15 MB.", status: "error" });
    return false;
  }
  const empresaId = state.catalogSession.empresa_id;
  const clienteId = state.gatewayClienteId;
  let salvo;
  try { salvo = await globalThis.AcervoImagens.salvar(supabase.storage.from('biblioteca'), empresaId+'/_capas/'+(clienteId || 'equipe')+'/'+chave, await arquivoOriginalDaSessao(file), file); }
  catch(error){ notify({title:'Nao foi possivel salvar a foto', message:error.message || 'Tente novamente.',status:'error'}); return false; }
  const {path,url} = salvo;
  const { error: upsertError } = await supabase.from("catalogo_capas")
    .upsert({ empresa_id: empresaId, cliente_id: clienteId, chave, path, url }, { onConflict: "empresa_id,cliente_id,chave" });
  if(upsertError){
    console.error("Erro ao salvar foto do portal:", upsertError);
    notify({ title: "Não foi possível trocar a foto", message: "Tente novamente em instantes.", status: "error" });
    return false;
  }
  const capas = clienteId ? (state.gatewayCapasPorCliente[clienteId] ||= {}) : state.gatewayCapasEquipe;
  capas[chave] = url;
  if(state.gatewayClienteId === clienteId){
    state.gatewayCapas = capas;
    if(state.activeView === GATEWAY_VIEW) renderGateway();
  }
  notify({ title: "Foto atualizada", message: "Portal", duration: 4000 });
  return true;
}

// Ponto único de decisão do que desenhar em #catalogGrid: o Portal (3
// blocos), a Home (menu de categorias) ou os produtos da categoria ativa,
// no modo atual (imersivo/grade/mosaico). Usado por applyView() e
// sempre que a busca é limpa.
function renderCurrentView(){
  if(state.activeView === GATEWAY_VIEW){
    renderGateway();
    return;
  }
  if(state.activeView === HOME_VIEW){
    renderHome();
    return;
  }
  if(state.activeView === FILTER_VIEW){
    // Restaurada pela linha do tempo depois de os filtros terem sido limpos: não sobra o que mostrar,
    // volta pra grade de categorias.
    if(!hasHomeFilters()){
      state.activeView = HOME_VIEW;
      renderHome();
      return;
    }
    renderProducts(filteredHomeItems(), "Resultados", null);
    return;
  }
  // categoryItems = TODOS os itens da categoria, sem nenhum filtro
  // aplicado — precisa deles inteiros pra sempre listar todas as opções
  // possíveis nos campos (não só as que sobraram depois do filtro atual,
  // senão escolher um valor faria as outras "sumirem" do próprio filtro).
  // `items` (Subcategoria/"Todos" + Material/Estilo/Personalizáveis, ver
  // renderCategoryFilterBar) é quem realmente desenha na tela.
  const categoryItems = itemsForView(state.activeView);
  const items = categoryItems.filter((item) => itemMatchesCategoryFilters(item));
  renderProducts(items, undefined, categoryItems);
}

// Filtro premium dentro de uma categoria (pedido explícito do usuário, com print da categoria "Estofados" cheia
// de produtos: "quero que apareça as subcategorias que tem dentro do cadastro itens, por exemplo, Clássicos, e
// quando eu selecionar ali só vai aparecer os móveis daquela subcategoria... um filtro premium").
//
// Virou o MESMO grupo Subcategoria + Material/Estilo/Personalizáveis da tela "Categorias" (ver
// HOME_FILTER_FIELDS/renderCategoryFilterBar mais acima), pedido explícito numa sessão seguinte, com print da
// barra antiga (Subcategoria como uma fileira de chips soltos, sem Material/Personalizáveis): "essas
// subcategorias precisam estar dentro de todos... e do lado vai estar os mesmos filtros da categorias, material
// e personalizaveis... quando eu clicar em todos vai aparecer as subcategorias, aí eu seleciono qual eu quero
// ver" — "Todos" (o texto que já servia de "sem filtro") virou o RÓTULO do próprio campo Subcategoria, um
// dropdown de seleção ÚNICA (não caixinhas como Material/Estilo — só faz sentido UMA subcategoria de cada vez),
// que troca de nome pro valor escolhido, igual um <select>.
//
// Estado PRÓPRIO (`state.categoryFilters`/`state.categoryFilterOpen`), independente de `state.homeFilters` —
// cada tela reseta o seu sozinha (`applyView()`), então mexer aqui nunca arrisca a barra da tela "Categorias"
// (já coberta por tests/catalogo-filtros-browser.cjs). Diferente de `refreshHomeFilters()` (que só repinta
// contagens/marcações, preservando o painel aberto sem recriar nada — pensado pro volume de itens do catálogo
// inteiro), aqui cada clique passa por um `renderCurrentView()` de verdade (mesmo padrão simples que a
// subcategoria já usava sozinha antes) — o painel aberto continua aberto porque `state.categoryFilterOpen`
// decide isso NO PRÓPRIO ESTADO, refeito a cada render, não em manipulação de DOM.
function categorySubcatOptions(categoryItems){
  const seen = new Map();
  categoryItems.forEach((item) => {
    if(item.subcat && !seen.has(item.subcat)) seen.set(item.subcat, item.subcatLabel);
  });
  return [...seen].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
}

// Igual a itemMatchesHomeFilters, só que escopado a `state.categoryFilters`/`state.activeSubcat` em vez dos da
// tela "Categorias" — `skip="subcat"` ignora o filtro de subcategoria (pra contar as próprias opções dela).
function itemMatchesCategoryFilters(item, skip = ""){
  if(skip !== "subcat" && state.activeSubcat && item.subcat !== state.activeSubcat) return false;
  const filters = state.categoryFilters;
  for(const { key } of HOME_FILTER_FIELDS){
    if(key === skip || !filters[key].size) continue;
    if(!homeFilterKeysOf(item, key).some((valor) => filters[key].has(valor))) return false;
  }
  if(filters.personalizable && skip !== "personalizable" && !itemIsPersonalizable(item)) return false;
  return true;
}

function hasCategoryFilters(){
  return Boolean(state.activeSubcat) || state.categoryFilters.personalizable || HOME_FILTER_FIELDS.some(({ key }) => state.categoryFilters[key].size > 0);
}

// Opções de Material/Estilo já dentro da subcategoria escolhida (se houver) — escolher "Estantes" precisa
// restringir o que Material mostra, do contrário marcar um valor ali poderia trazer item de OUTRA subcategoria.
function categoryFieldOptions(categoryItems, field){
  const escopo = state.activeSubcat ? categoryItems.filter((item) => item.subcat === state.activeSubcat) : categoryItems;
  const grafias = new Map();
  const contagens = new Map();
  escopo.forEach((item) => {
    (item.variantGroup?.length ? item.variantGroup : [item]).forEach((variante) => {
      const bruto = String(variante[field] || "").trim();
      const chave = filterKey(bruto);
      if(!chave) return;
      if(!grafias.has(chave)) grafias.set(chave, new Map());
      grafias.get(chave).set(bruto, (grafias.get(chave).get(bruto) || 0) + 1);
    });
    if(itemMatchesCategoryFilters(item, field)) homeFilterKeysOf(item, field).forEach((chave) => contagens.set(chave, (contagens.get(chave) || 0) + 1));
  });
  return [...grafias].map(([key, opcoes]) => ({
    key, label: [...opcoes].sort((a, b) => b[1] - a[1])[0][0], count: contagens.get(key) || 0,
  })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

const CATALOG_FILTER_CHEVRON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;

// Só aparece quando a categoria tem PELO MENOS 2 subcategorias distintas — com 0 ou 1, escolher não ajudaria em
// nada (só uma opção além de "Todos"). O rótulo do botão É a subcategoria escolhida (ou "Todos", sem nada
// marcado) — igual um <select>, diferente de Material/Estilo, que sempre mostram o nome do campo.
function categorySubcatFieldMarkup(categoryItems){
  const options = categorySubcatOptions(categoryItems);
  if(options.length < 2) return "";
  const ativo = Boolean(state.activeSubcat);
  const rotulo = ativo ? (options.find(([slug]) => slug === state.activeSubcat)?.[1] || "Todos") : "Todos";
  const aberto = state.categoryFilterOpen === "subcat";
  const linhas = [["", "Todos", categoryItems.filter((item) => itemMatchesCategoryFilters(item, "subcat")).length],
    ...options.map(([slug, label]) => [slug, label, categoryItems.filter((item) => item.subcat === slug && itemMatchesCategoryFilters(item, "subcat")).length])];
  return `<div class="catalog-filter${aberto ? " is-open" : ""}" data-cat-filter-field="subcat">
    <button type="button" class="catalog-filter-chip catalog-filter-trigger${ativo ? " is-active" : ""}" data-cat-filter-trigger="subcat" aria-haspopup="true" aria-expanded="${aberto}">
      <span>${escapeHtml(rotulo)}</span>${CATALOG_FILTER_CHEVRON}
    </button>
    <div class="catalog-filter-panel" role="group" aria-label="Subcategoria"${aberto ? "" : " hidden"}>
      ${linhas.map(([slug, label, count]) => `<button type="button" class="catalog-filter-option${state.activeSubcat === slug ? " is-selected" : ""}" data-cat-subcat-option="${escapeAttr(slug)}"><span class="catalog-filter-option-label">${escapeHtml(label)}</span><em class="catalog-filter-option-count">${count}</em></button>`).join("")}
    </div>
  </div>`;
}

function categoryFilterFieldMarkup(field, options){
  const selected = state.categoryFilters[field.key];
  const aberto = state.categoryFilterOpen === field.key;
  return `<div class="catalog-filter${aberto ? " is-open" : ""}" data-cat-filter-field="${escapeAttr(field.key)}">
    <button type="button" class="catalog-filter-chip catalog-filter-trigger${selected.size ? " is-active" : ""}" data-cat-filter-trigger="${escapeAttr(field.key)}" aria-haspopup="true" aria-expanded="${aberto}">
      <span>${escapeHtml(field.label)}</span><em class="catalog-filter-count"${selected.size ? "" : " hidden"}>${selected.size}</em>${CATALOG_FILTER_CHEVRON}
    </button>
    <div class="catalog-filter-panel" role="group" aria-label="${escapeAttr(field.label)}"${aberto ? "" : " hidden"}>
      ${options.map((option) => `<label class="catalog-filter-option"><input type="checkbox" data-cat-filter-option="${escapeAttr(field.key)}" value="${escapeAttr(option.key)}"${selected.has(option.key) ? " checked" : ""}${option.count === 0 && !selected.has(option.key) ? " disabled" : ""}><span class="catalog-filter-option-label">${escapeHtml(option.label)}</span><em class="catalog-filter-option-count">${option.count}</em></label>`).join("")}
    </div>
  </div>`;
}

function renderCategoryFilterBar(categoryItems){
  const subcatField = categorySubcatFieldMarkup(categoryItems);
  // Diferente da tela "Categorias" (catálogo inteiro, onde 1 valor só já vale mostrar): aqui, escopado a uma
  // categoria, um campo com um valor SÓ não ajudaria em nada (mesmo raciocínio de categorySubcatFieldMarkup) —
  // precisa de 2+ pra virar filtro de verdade. Decidido pelos itens da categoria INTEIRA (sem escopar pela
  // subcategoria já escolhida) — senão o campo apareceria e sumiria sozinho conforme a pessoa troca de
  // subcategoria (ex.: "Sofás" só ter 1 material dentro não deve fazer o campo Material desaparecer da barra,
  // só a lista de opções dentro dele fica mais curta).
  const fields = HOME_FILTER_FIELDS
    .filter((field) => new Set(categoryItems.flatMap((item) => homeFilterKeysOf(item, field.key))).size > 1)
    .map((field) => ({ field, options: categoryFieldOptions(categoryItems, field.key) }));
  const hasPersonalizable = categoryItems.some(itemIsPersonalizable);
  if(!subcatField && !fields.length && !hasPersonalizable) return "";
  return `<div class="catalog-subcat-filter" role="group" aria-label="Filtros">
    <span class="catalog-filter-label">Filtre por...</span>
    ${subcatField}
    ${fields.map(({ field, options }) => categoryFilterFieldMarkup(field, options)).join("")}
    ${hasPersonalizable ? `<button type="button" class="catalog-filter-chip${state.categoryFilters.personalizable ? " is-active" : ""}" data-cat-filter-toggle="personalizable" aria-pressed="${state.categoryFilters.personalizable}"><span>Personalizáveis</span><em class="catalog-filter-count">${categoryItems.filter((item) => itemMatchesCategoryFilters(item, "personalizable") && itemIsPersonalizable(item)).length}</em>${CATALOG_FILTER_CHEVRON}</button>` : ""}
  </div>`;
}

// Card de um item (foto + nome + dimensões) — usado pela grade de uma categoria e pelos resultados dos
// filtros da tela "Categorias". Clicar nele: ver data-grid-item em bindInteractions.
// Cores disponíveis no card (pedido do usuário: "quero que apareça as cores que temos disponíveis quando tiver mais de
// uma cor do mesmo item, igual" ao da página do item) — mesmos círculos (.product-variant-swatch), mas como <span
// role="button">: o card inteiro já é um <button> e um botão não pode conter outro. Discretos de propósito (pedido: "ficou muito grande"): só a bolinha,
// sem o nome da cor embaixo — o nome fica no title/aria-label. Clicar numa cor troca a foto/nome/
// medidas DO PRÓPRIO CARD (selectGridVariant) sem abrir o item; o card passa a abrir aquela cor.
function gridSwatchesMarkup(item){
  const grupo = item.variantGroup;
  if(!grupo || grupo.length < 2) return "";
  return `<span class="catalog-grid-swatches" role="group" aria-label="Cores disponíveis">${grupo.map((variante) => {
    const rotulo = variantLabel(variante);
    const ativa = String(variante.id) === String(item.id);
    return `<span role="button" tabindex="0" class="product-variant-swatch${ativa ? " active" : ""}" data-grid-variant="${escapeAttr(variante.id)}" title="${escapeAttr(rotulo)}" aria-label="${escapeAttr(rotulo)}" aria-pressed="${ativa}"><span class="product-variant-swatch-photo"><img src="${escapeAttr(otimizarFoto(variante.photo, IMG_WIDTH.swatch))}" alt="" loading="lazy" decoding="async"></span></span>`;
  }).join("")}</span>`;
}


// Estoque e disponível nos cards (pedido do usuário). Disponível = unidades livres na data do evento do projeto aberto
// (sem projeto, hoje) — mesma conta da Helena e da tela Disponibilidade de Itens. Uma consulta por data pro acervo todo.
const estoqueCache = new Map();
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
function dataDoEstoque(){
  const d = String(window.catalogAssistenteProjeto?.retrato?.()?.data_evento || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : hojeSP();
}
// Dentro do pedido comercial: período inteiro (entrega → coleta, como o salvar confere) e o próprio pedido fora da
// conta — antes as peças dele apareciam como reservadas por outro ("Esgotado" sem estar).
function periodoPedidoAberto(){
  if(!modoPedido) return null;
  let doc;
  try{ doc = window.parent.document; }catch{ return null; }
  const campo = (id) => String(doc.getElementById(id)?.value || "").slice(0, 10);
  const ok = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const ini = [campo("dataEntrega"), campo("dataEvento")].find(ok);
  if(!ini) return null;
  const fim = [campo("dataColeta"), campo("dataEventoFim"), campo("dataEvento")].find((v) => ok(v) && v >= ini) || ini;
  return { ini, fim, pedido: window.parent.__PEDIDO_ATUAL_ID || null };
}
function consultaEstoque(){
  const periodo = periodoPedidoAberto();
  if(periodo) return { chave: `${periodo.ini}~${periodo.fim}~${periodo.pedido || ""}`, data: periodo.ini, periodo };
  const data = dataDoEstoque();
  return { chave: data, data, periodo: null };
}
// Cada consulta vale 1 minuto: as reservas de outros pedidos mudam com a tela aberta.
let estoqueConsultas = 0;
function estoqueDaData(consulta){
  const guardado = estoqueCache.get(consulta.chave);
  if(guardado && guardado.ate > Date.now()) return guardado;
  const sessao = state.catalogSession || {};
  // Parâmetros > Catálogo decide o que volta (estoque e/ou disponível, ou nada) — inclusive para o visitante.
  const rpc = modoPedido ? "pedido_catalogo_estoque" : "catalogo_estoque";
  const args = { p_data: consulta.data, p_empresa_id: sessao.empresa_id || null };
  if(!modoPedido) args.p_token = sessao.token || null;
  if(consulta.periodo) Object.assign(args, { p_pedido: consulta.periodo.pedido, p_inicio: consulta.periodo.ini, p_fim: consulta.periodo.fim });
  const entrada = { id: ++estoqueConsultas, ate: Date.now() + 60000 };
  entrada.promessa = supabase.rpc(rpc, args)
    .then(({ data: r, error }) => { if(error || !r) throw error || new Error("sem mapa"); return r; })
    .catch(() => { entrada.ate = Date.now() + 15000; return null; });
  estoqueCache.set(consulta.chave, entrada);
  return entrada;
}
function estoqueHtml(d, consulta){
  if(!d) return "";
  const [total, livre, bloqueado] = d; // null = escondido pelos Parâmetros do catálogo; bloqueado = divergência aguardando a contagem geral
  const data = consulta.data, periodo = consulta.periodo;
  const quando = periodo && periodo.fim !== periodo.ini ? "no período"
    : data === hojeSP() ? "hoje" : "em " + data.slice(8, 10) + "/" + data.slice(5, 7);
  return (total != null ? `<span class="is-estoque">Estoque <b>${total}</b></span>` : "") +
    (bloqueado ? `<span class="is-esgotado is-bloqueado-contagem" title="Peça em contagem no estoque: faltou ou sobrou numa volta de evento. Enquanto o estoque não conta o item no galpão, ele não entra em novos pedidos. Fale com o estoque para liberar.">Bloqueado · em contagem no estoque</span>`
    : livre != null ? `<span class="${livre ? "is-livre" : "is-esgotado"}">${livre ? `Disponível ${quando} <b>${livre}</b>` : `Esgotado ${quando}`}</span>` : "");
}
let estoquePintando = null;
// mapa {item: [estoque, livre]} da data/período atual — o projeto usa para não deixar passar do disponível
window.catalogMapaEstoque = () => estoqueDaData(consultaEstoque()).promessa;
async function pintarEstoque(raiz = document){
  const consulta = consultaEstoque();
  const entrada = estoqueDaData(consulta);
  const marca = `${consulta.chave}#${entrada.id}:`;
  const alvos = [...raiz.querySelectorAll("[data-stock-item]")].filter((el) => el.dataset.stockData !== marca + el.dataset.stockItem);
  if(!alvos.length) return;
  const mapa = await entrada.promessa;
  if(!mapa) return;
  for(const el of alvos){
    el.dataset.stockData = marca + el.dataset.stockItem;
    const html = estoqueHtml(mapa[el.dataset.stockItem], consulta);
    el.hidden = !html;
    if(el.innerHTML !== html) el.innerHTML = html;
    el.removeAttribute('tabindex');
    if(modoPedido) el.querySelectorAll('.is-estoque,.is-esgotado,.is-livre').forEach(selo => { selo.tabIndex = 0; });
  }
}
function vigiarEstoque(){
  if(modoPedido) iniciarDetalhesEstoque({supabase, empresa: () => state.catalogSession?.empresa_id, data: dataDoEstoque, pedido: () => periodoPedidoAberto()?.pedido || null, periodo: () => periodoPedidoAberto()});
  const agendar = () => { if(estoquePintando) return; estoquePintando = requestAnimationFrame(() => { estoquePintando = null; pintarEstoque(); }); };
  new MutationObserver((lista) => { if(lista.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && (n.matches?.("[data-stock-item]") || n.querySelector?.("[data-stock-item]"))))) agendar(); })
    .observe(document.body, { childList: true, subtree: true });
  setInterval(agendar, 3000);
  agendar();
}

function selectGridVariant(card, variante){
  card.dataset.gridItem = String(variante.id);
  const img = card.querySelector(".catalog-grid-card-photo > img");
  if(img){ img.src = otimizarFoto(variante.photo, IMG_WIDTH.card); img.alt = variante.name; }
  const nome = card.querySelector(".catalog-grid-card-name");
  if(nome) nome.textContent = variante.name;
  const dims = card.querySelector(".catalog-grid-card-dims");
  if(dims && variante.dims) dims.textContent = `Dimensões: ${variante.dims}`;
  const price = card.querySelector(".catalog-rental-price");
  if(price) price.outerHTML = rentalPriceMarkup(variante);
  const stock = card.querySelector("[data-stock-item]");
  if(stock){ stock.dataset.stockItem = String(variante.id); pintarEstoque(card); }
  card.querySelectorAll("[data-grid-variant]").forEach((swatch) => {
    const ativa = swatch.dataset.gridVariant === String(variante.id);
    swatch.classList.toggle("active", ativa);
    swatch.setAttribute("aria-pressed", String(ativa));
  });
  // O "＋ Adicionar ao projeto" do card passa a adicionar a cor que está na tela.
  const chip = card.querySelector("[data-projeto-add]");
  if(chip) chip.dataset.projetoAdd = String(variante.id);
  const pedidoChip=card.querySelector('[data-pedido-item]');
  if(pedidoChip)pedidoChip.dataset.pedidoItem=String(variante.id);
  const personalizar=card.querySelector('[data-customize-item]');
  if(personalizar){personalizar.dataset.customizeItem=String(variante.id);personalizar.hidden=!variante.personalizable;}
  atualizarBotoesProjeto(card);
}

// Pedido comercial: escolher a cor numa janelinha no centro da tela e já digitar a quantidade. Setas escolhem, Enter
// confirma, Esc fecha. A classe cpj-qty-pop é a mesma da janela de quantidade (visual e proteção dos atalhos).
let fecharCorPop = null;
function escolherNoCard(card){
  fecharCorPop?.();
  const abrirQuantidade = () => card.querySelector("[data-projeto-qty]")?.click();
  const cores = [...card.querySelectorAll("[data-grid-variant]")].map((el) => findItemById(el.dataset.gridVariant)).filter(Boolean);
  if(cores.length < 2){ abrirQuantidade(); return; }
  // a foto de cada cor tem o mesmo tamanho da foto do card
  const zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const foto = Math.round((card.querySelector(".catalog-grid-card-photo > img")?.getBoundingClientRect().width || 180) / zoom);
  const colunas = Math.max(1, Math.min(cores.length, 4, Math.floor((innerWidth / zoom - 46) / (foto + 22))));
  const el = document.createElement("div");
  el.className = "cpj-qty-pop catalog-cor-pop";
  el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Escolher a cor"); el.dataset.setasNativas = "";
  el.style.setProperty("--cores", colunas); el.style.setProperty("--foto", foto + "px");
  el.innerHTML = `<p class="cpj-qty-pop-title">${escapeHtml(cores[0].name)}</p>
    <p class="cpj-qty-pop-sub">Qual cor?</p>
    <div class="catalog-cor-lista">${cores.map((v) => `<button type="button" data-cor="${escapeAttr(v.id)}" aria-label="${escapeAttr(variantLabel(v))}"><img src="${escapeAttr(otimizarFoto(v.photo, IMG_WIDTH.card))}" alt=""><span>${escapeHtml(String(v.cor || "").trim() || "Padrão")}</span><small></small></button>`).join("")}</div>
    <small class="cpj-qty-pop-hint">Setas escolhem · Enter confirma · Esc fecha</small>`;
  document.body.append(el);
  const botoes = [...el.querySelectorAll("[data-cor]")];
  const posicionar = () => {
    const p = el.getBoundingClientRect();
    el.style.left = Math.max(8, (innerWidth - p.width) / 2) / zoom + "px";
    el.style.top = Math.max(8, (innerHeight - p.height) / 2) / zoom + "px";
  };
  const fechar = (voltar = true) => {
    el.remove(); fecharCorPop = null;
    window.removeEventListener("keydown", tecla, true);
    document.removeEventListener("pointerdown", fora, true);
    window.removeEventListener("resize", posicionar);
    if(voltar && card.isConnected) card.focus({ preventScroll: true });
  };
  const escolher = (botao) => {
    const variante = findItemById(botao.dataset.cor);
    fechar();
    if(!variante || !card.isConnected) return;
    selectGridVariant(card, variante);
    abrirQuantidade();
  };
  const fora = (event) => { if(!el.contains(event.target)) fechar(false); };
  // Na janela (window, captura) para vir antes dos atalhos da página.
  const tecla = (event) => {
    if(/^(Shift|Control|Alt|Meta|CapsLock)$/.test(event.key)) return;
    const i = Math.max(0, botoes.indexOf(document.activeElement)), n = botoes.length;
    const passo = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: colunas, ArrowUp: -colunas, Tab: event.shiftKey ? -1 : 1 }[event.key];
    if(!passo && !/^(Enter| |Escape)$/.test(event.key)){ fechar(); return; } // outra tecla: fecha e segue (ex.: pesquisar)
    event.preventDefault(); event.stopImmediatePropagation();
    if(event.key === "Escape"){ fechar(); return; }
    if(passo){
      const alvo = Math.abs(passo) === 1 ? (i + passo + n) % n : Math.min(n - 1, i + passo);
      if(alvo >= 0) botoes[alvo].focus();
    }else if(!event.repeat) escolher(botoes[i]);
  };
  el.addEventListener("click", (event) => { const b = event.target.closest("[data-cor]"); if(b) escolher(b); });
  el.addEventListener("pointermove", (event) => { const b = event.target.closest("[data-cor]"); if(b && b !== document.activeElement) b.focus({ preventScroll: true }); }); // uma marcada só, mouse ou teclado
  window.addEventListener("keydown", tecla, true);
  document.addEventListener("pointerdown", fora, true);
  window.addEventListener("resize", posicionar);
  fecharCorPop = fechar;
  posicionar();
  (botoes.find((b) => b.dataset.cor === String(card.dataset.gridItem)) || botoes[0]).focus({ preventScroll: true });
  window.catalogMapaEstoque().then((mapa) => {
    if(!mapa || !el.isConnected) return;
    for(const b of botoes){
      const [, livre, bloqueado] = mapa[b.dataset.cor] || [];
      if(livre == null && !bloqueado) continue;
      b.querySelector("small").textContent = bloqueado ? "Em contagem" : livre ? `${livre} disponíve${livre === 1 ? "l" : "is"}` : "Esgotado";
      b.classList.toggle("sem-estoque", Boolean(bloqueado || !livre));
    }
    posicionar();
  });
}

function gridCardMarkup(item, { reordenavel = false } = {}){
  return `
      <button type="button" class="catalog-grid-card${reordenavel ? " is-reorderable" : ""}" data-tab-so-eu data-grid-item="${escapeAttr(item.id)}"${reordenavel ? ` draggable="true" title="Arraste para mudar a posição"` : ""}>
        ${reordenavel ? `<span class="catalog-grid-drag" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg></span>` : ""}
        <span class="catalog-grid-card-photo"><img src="${escapeAttr(otimizarFoto(item.photo, IMG_WIDTH.card))}" alt="${escapeAttr(item.name)}" loading="lazy" decoding="async">${modoPedido && (item.personalizable || item.variantGroup?.some(v=>v.personalizable)) ? `<span class="catalog-card-personalizar" role="button" tabindex="0" data-customize-item="${escapeAttr(item.id)}" aria-label="Personalizar ${escapeAttr(item.name)}" ${item.personalizable?'':'hidden'}>✦ Personalizar</span>` : ''}${projetoAddMarkup(item.id)}</span>
        <span class="catalog-grid-card-body">
          <span class="catalog-grid-card-name">${escapeHtml(item.name)}</span>
          ${item.dims ? `<span class="catalog-grid-card-dims">Dimensões: ${escapeHtml(item.dims)}</span>` : ""}
          ${rentalPriceMarkup(item)}
          <span class="catalog-grid-card-stock" data-stock-item="${escapeAttr(item.id)}" hidden></span>
          ${gridSwatchesMarkup(item)}
        </span>
      </button>`;
}

// Card da visualização em grade de produtos (pedido explícito do usuário):
// só foto do produto + nome + dimensões, agrupados sob o nome da categoria
// ativa — sem fotos ambientadas/de evento, sem painel técnico, sem galeria
// de detalhe. Clicar num card abre o produto na visualização imersiva (ver
// data-grid-item em bindInteractions). `categoryItems` (opcional, só
// presente na navegação normal por categoria — a busca não passa) é a
// base do filtro de subcategoria; sem ela, a barra de chips não aparece.
function renderGridMarkup(items, heading, categoryItems){
  // Título só aparece quando é DIFERENTE do nome da categoria ativa —
  // caso da busca ("Resultados da busca", não mostrado em lugar nenhum
  // do cabeçalho). O nome da categoria em si (heading === currentViewLabel())
  // já está no rótulo do cabeçalho (#catalogPageLabel) — mostrar de novo
  // aqui embaixo foi removido a pedido do usuário: "como o nome está no
  // menu, o que está embaixo pode remover pra não ficar duplicado"
  // (reportado com print mostrando "BIBLIOTECA" repetida — mesma lógica
  // vale pro nome da categoria aqui).
  const showHeading = heading && heading !== currentViewLabel() && !(modoPedido && heading === "Resultados da busca"); // nov/2026: no catálogo do pedido comercial a busca não mostra o título
  const subcatBar = categoryItems ? renderCategoryFilterBar(categoryItems) : "";
  if(!items.length && !subcatBar) return "";
  return `<div class="catalog-grid-wrap">
    ${showHeading ? `<h2 class="catalog-grid-heading">${escapeHtml(heading)}</h2>` : ""}
    ${subcatBar}
    ${items.length ? `<div class="catalog-grid${podeReordenar(categoryItems) ? " is-reorderable" : ""}">${items.map((item) => gridCardMarkup(item, { reordenavel: podeReordenar(categoryItems) })).join("")}</div>` : `<p class="catalog-subcat-empty">${hasCategoryFilters() ? "Nenhum item com esses filtros." : "Nenhum item nessa subcategoria."}</p>`}
  </div>`;
}

// Visualização "mosaico" (pedido explícito do usuário, com print de um
// moodboard de referência: "eu quero que tenha mais um estilo de
// visualização que é assim tudo junto, meio que bagunçado mesmo, sem o
// nome do item, o nome e as informações só aparecem quando a gente passa
// o mouse por cima dele"). Terceiro modo ao lado de grade/imersivo — as
// fotos entram numa grade de colunas em `columns` (CSS puro, sem JS de
// posicionamento): cada foto mantém a PRÓPRIA proporção natural
// (`width:100%;height:auto`, sem cortar/espremer em nenhum quadrado
// fixo), então itens com formatos bem diferentes (um banco baixo e
// largo, uma mesinha alta e estreita) já criam sozinhos o efeito
// "bagunçado"/moodboard do print, sem precisar de posicionamento
// aleatório calculado à mão. Nome/dimensões ficam num overlay
// (`.catalog-mosaic-info`) com opacity:0 em repouso, revelado só no
// hover/foco — mesmo mecanismo de fade já usado em outros lugares do
// catálogo (ex. escurecer da foto ambientada do item).
function renderMosaicMarkup(items, heading, categoryItems){
  const showHeading = heading && heading !== currentViewLabel() && !(modoPedido && heading === "Resultados da busca"); // nov/2026: no catálogo do pedido comercial a busca não mostra o título
  const subcatBar = categoryItems ? renderCategoryFilterBar(categoryItems) : "";
  if(!items.length && !subcatBar) return "";
  return `<div class="catalog-grid-wrap">
    ${showHeading ? `<h2 class="catalog-grid-heading">${escapeHtml(heading)}</h2>` : ""}
    ${subcatBar}
    ${items.length ? `<div class="catalog-mosaic">${items.map((item) => `
      <button type="button" class="catalog-mosaic-tile" data-grid-item="${escapeAttr(item.id)}">
        <img src="${escapeAttr(otimizarFoto(item.photo, IMG_WIDTH.mosaic))}" alt="${escapeAttr(item.name)}" loading="lazy" decoding="async">
        ${projetoAddMarkup(item.id)}
        <span class="catalog-mosaic-info">
          <span class="catalog-mosaic-name">${escapeHtml(item.name)}</span>
          ${item.dims ? `<span class="catalog-mosaic-dims">${escapeHtml(item.dims)}</span>` : ""}
        </span>
      </button>`).join("")}
    </div>` : `<p class="catalog-subcat-empty">${hasCategoryFilters() ? "Nenhum item com esses filtros." : "Nenhum item nessa subcategoria."}</p>`}
  </div>`;
}

// Ordem de exibição dentro de uma lista: primeiro a ordem definida pela equipe (arrastando os cards — ver
// reordenarCategoria()), depois quem não tem ordem, priorizando os itens com foto (regra de antes), preservando a
// ordem atual no resto (sort estável).
function compararOrdemCatalogo(a, b){
  const oa = a.ordem ?? null, ob = b.ordem ?? null;
  if(oa !== null && ob !== null && oa !== ob) return oa - ob;
  if((oa === null) !== (ob === null)) return oa === null ? 1 : -1;
  return Number(Boolean(b.photo && b.photo !== FOTO_PLACEHOLDER)) - Number(Boolean(a.photo && a.photo !== FOTO_PLACEHOLDER));
}

// Arrastar pra reordenar (pedido do usuário: "essa função deve ser somente da equipe interna da Chiavari... se eu quiser
// colocar a estante Lord na frente da estante Cacau eu posso simplesmente arrastar ela pra posição que eu quero, e
// aquela posição passa a ser a padrão que todos os decoradores vão ver"). Só na GRADE de uma categoria (não na busca,
// que mistura categorias), só pra equipe interna. Grava em itens.ordem_exposicao_site via RPC catalogo_reordenar.
function podeReordenar(categoryItems){
  return Boolean(!modoPedido && state.acessoInterno && Array.isArray(categoryItems) && state.viewMode === "grid");
}

// O item "da lista" (principal do grupo de variantes) a partir de qualquer id — o card pode estar mostrando outra cor.
function grupoDoItem(id){
  return state.items.find((item) => String(item.id) === String(id) || item.variantGroup?.some((variante) => String(variante.id) === String(id))) || null;
}

async function reordenarCategoria(idsVisiveis){
  if(modoPedido)return;
  const cat = state.activeView;
  const todos = itemsForView(cat).sort(compararOrdemCatalogo);
  const visiveis = idsVisiveis.map(grupoDoItem).filter(Boolean);
  const setVisiveis = new Set(visiveis);
  // Com filtro ativo, só os itens visíveis trocam de lugar ENTRE SI; os escondidos pelo filtro ficam onde estavam.
  let k = 0;
  const nova = todos.map((item) => setVisiveis.has(item) ? visiveis[k++] : item);
  const antes = todos.map((item) => item.ordem);
  if(nova.every((item, i) => item === todos[i]) && todos.every((item) => item.ordem !== null)) return;
  const payload = [];
  nova.forEach((item, i) => {
    const ordem = (i + 1) * 10;
    item.ordem = ordem;
    (item.variantGroup || [item]).forEach((variante) => { variante.ordem = ordem; payload.push({ id: variante.id, ordem }); });
  });
  const { error } = await supabase.rpc("catalogo_reordenar", { p_empresa_id: state.catalogSession.empresa_id, p_itens: payload });
  if(error){
    console.error("Erro ao salvar a ordem do catálogo:", error);
    todos.forEach((item, i) => { item.ordem = antes[i]; (item.variantGroup || []).forEach((variante) => { variante.ordem = antes[i]; }); });
    notify({ title: "Não foi possível salvar a ordem", message: "Tente novamente.", status: "error" });
    renderCurrentView();
    return;
  }
  notify({ title: "Ordem salva", message: "Os decoradores vão ver os itens nessa sequência.", duration: 2600 });
}

// Mesma função, na tela "Categorias" (pedido do usuário: "quero que a mesma função seja aplicada dentro de categorias").
// Grava a lista inteira de categorias na nova ordem (catalogo_categorias_reordenar) e atualiza catOrdem em todos os itens.
async function reordenarCategorias(cats){
  if(modoPedido)return;
  const antes = new Map(getCategories().map((c, i) => [c.cat, i]));
  const labels = new Map(getCategories().map((c) => [c.cat, c.label]));
  const anterior = state.items.map((item) => item.catOrdem);
  const pos = new Map(cats.map((cat, i) => [cat, (i + 1) * 10]));
  const aplicar = (item) => { item.catOrdem = pos.get(item.cat) ?? null; };
  state.items.forEach((item) => { aplicar(item); item.variantGroup?.forEach(aplicar); });
  // O banco guarda pelo nome original da categoria (itens.categoria), não pelo slug usado na tela.
  const nomes = cats.map((cat) => state.items.find((item) => item.cat === cat)?.catLabel ?? cat);
  const { error } = await supabase.rpc("catalogo_categorias_reordenar", { p_empresa_id: state.catalogSession.empresa_id, p_categorias: nomes });
  if(error){
    console.error("Erro ao salvar a ordem das categorias:", error, antes);
    state.items.forEach((item, i) => { item.catOrdem = anterior[i]; item.variantGroup?.forEach((v) => { v.catOrdem = anterior[i]; }); });
    notify({ title: "Não foi possível salvar a ordem", message: "Tente novamente.", status: "error" });
    renderCurrentView();
    return;
  }
  notify({ title: "Ordem salva", message: "Os decoradores vão ver as categorias nessa sequência.", duration: 2600 });
}

function bindReordenarCards(){
  if(modoPedido)return;
  const grid = $("catalogGrid");
  if(!grid || grid.dataset.reorderBound) return;
  grid.dataset.reorderBound = "1";
  let arrastando = null;
  let ordemInicial = "";
  const ordemAtual = (lista) => [...lista.querySelectorAll(".catalog-grid-card")].map((card) => card.dataset.gridItem ?? card.dataset.homeCategory);
  grid.addEventListener("dragstart", (event) => {
    const card = event.target.closest?.(".catalog-grid-card.is-reorderable");
    if(!card) return;
    arrastando = card;
    ordemInicial = ordemAtual(card.parentElement).join("|");
    event.dataTransfer.effectAllowed = "move";
    try{ event.dataTransfer.setData("text/plain", card.dataset.gridItem); }catch{}
    requestAnimationFrame(() => card.classList.add("is-dragging"));
  });
  grid.addEventListener("dragover", (event) => {
    if(!arrastando) return;
    const lista = arrastando.parentElement;
    event.preventDefault();
    // A Home centraliza a última linha com grid-column-start inline (centerLastHomeGridRow) — tira durante o arrasto.
    // Só aqui, no 1º dragover: mexer na posição do card já no dragstart faz o Chromium cancelar o arrasto na hora.
    if(!lista.dataset.semCentro){ lista.dataset.semCentro = "1"; lista.querySelectorAll(".catalog-grid-card").forEach((outro) => { outro.style.gridColumnStart = ""; }); }
    event.dataTransfer.dropEffect = "move";
    const alvo = event.target.closest?.(".catalog-grid-card");
    if(!alvo || alvo === arrastando || alvo.parentElement !== lista) return;
    const r = alvo.getBoundingClientRect();
    const depois = event.clientX > r.left + r.width / 2;
    const referencia = depois ? alvo.nextElementSibling : alvo;
    if(referencia !== arrastando && arrastando.nextElementSibling !== referencia) lista.insertBefore(arrastando, referencia);
  });
  grid.addEventListener("drop", (event) => { if(arrastando) event.preventDefault(); });
  grid.addEventListener("dragend", () => {
    if(!arrastando) return;
    const card = arrastando;
    arrastando = null;
    card.classList.remove("is-dragging");
    const lista = card.parentElement;
    const ids = ordemAtual(lista);
    const categorias = lista.classList.contains("catalog-home-grid");
    delete lista.dataset.semCentro;
    if(categorias) centerLastHomeGridRow();
    if(ids.join("|") !== ordemInicial) (categorias ? reordenarCategorias(ids) : reordenarCategoria(ids));
  });
}

function renderProducts(items, heading, categoryItems){
  items = [...items].sort(compararOrdemCatalogo);
  // dez/2026 (pedido do usuário): a página de um item NUNCA rola para outros itens. A visualização de tela cheia só
  // aceita um item; com mais de um (ex.: digitar na pesquisa com um item aberto), vira a grade.
  if(state.viewMode === "immersive" && items.length > 1){
    state.viewMode = "grid";
    updateViewToggleButton();
  }
  const grid = $("catalogGrid");
  state.currentItems = items;
  state.currentHeading = heading ?? currentViewLabel();
  // undefined = "não mexe" (setViewMode/openImmersiveFromGrid só
  // re-renderizam o que já estava, sem recalcular a categoria inteira de
  // novo) — categoria de verdade passa um array, busca passa `null`
  // explícito (sem barra de subcategoria nos resultados de busca).
  if(categoryItems !== undefined) state.currentCategoryItems = categoryItems;
  // "static" cobre tanto grade quanto mosaico — as duas são visualizações
  // paradas (sem scroll-snap de tela cheia nem observers de seção), só o
  // CARTÃO de cada item muda entre elas.
  grid.classList.toggle("catalog-products-static-mode", state.viewMode !== "immersive");
  if(state.viewMode !== "immersive"){
    // Observers/animação de scroll são só da visualização imersiva —
    // desconecta antes de trocar o conteúdo pra não vazar, apontando pra
    // seções que não existem mais nesse modo.
    state.sectionObserver?.disconnect();
    state.motionCleanup?.();
    state.activeSection = null;
    grid.innerHTML = state.viewMode === "grid"
      ? renderGridMarkup(items, state.currentHeading, state.currentCategoryItems)
      : renderMosaicMarkup(items, state.currentHeading, state.currentCategoryItems);
    // Checa o HTML de verdade, não só items.length: um filtro de
    // subcategoria pode zerar os itens da tela sem a categoria estar
    // vazia (a barra de chips continua lá, só a mensagem embaixo muda) —
    // nesse caso #catalogEmpty (a mensagem genérica de catálogo vazio)
    // continua escondido, quem explica a ausência é o texto dentro do
    // próprio .catalog-grid-wrap.
    $("catalogEmpty")?.classList.toggle("hidden", grid.innerHTML.trim() !== "");
    return;
  }
  grid.innerHTML = items.map((item, index) => productTemplate(item, index, items.length)).join("");
  $("catalogEmpty")?.classList.toggle("hidden", items.length > 0);
  // Cada troca de categoria substitui o conteúdo de #catalogGrid inteiro —
  // os observers antigos (setupObservers) ficam apontando pra elementos
  // que não existem mais, então precisam ser recriados aqui.
  setupObservers();
  requestAnimationFrame(() => grid.querySelector(".catalog-product-section")?.classList.add("is-visible"));
}

// Escolhe a visualização diretamente (imersiva ou grade) — pedido
// explícito do usuário, depois de ver o ícone único (que ALTERNAVA entre
// os dois) espremido ao lado do nome da categoria no cabeçalho: "quero
// colocar no canto direito da tela, logo abaixo do menu... quero que
// tenha um ícone pra cada tipo de visualização... no caso de hoje
// precisa ter 2 ícones ali" — um botão por modo, não mais um botão só
// que alterna. Ver #catalogViewSwitcher (catalogo.html) e a chamada em
// bindInteractions().
function setViewMode(mode){
  if(state.viewMode === mode) return;
  state.viewMode = mode;
  updateViewToggleButton();
  renderProducts(state.currentItems, state.currentHeading);
  window.scrollTo({ top: 0, behavior: "instant" });
}

function updateViewToggleButton(){
  const switcher = $("catalogViewSwitcher");
  if(!switcher) return;
  switcher.querySelectorAll("[data-view-mode]").forEach((button) => {
    const active = button.dataset.viewMode === state.viewMode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

// Clique num card da grade: mostra o mesmo produto na visualização
// imersiva, dentro do mesmo conjunto de itens que já estava na grade
// (categoria ou resultado de busca — ver state.currentItems).
// A seção imersiva de um grupo de cores é desenhada com o id do item "principal"; abrir uma cor que não é a principal
// = abrir a seção e trocar pra ela (a mesma troca dos círculos da página do item).
// Síncrono, logo depois de desenhar as seções (antes de qualquer quadro pintado) — a troca não aparece como um pisca da cor
// principal. Devolve a seção pra rolar até ela no quadro seguinte.
function showItemSection(item){
  const principal = state.items.find((candidato) => String(candidato.id) === String(item.id) || candidato.variantGroup?.some((v) => String(v.id) === String(item.id))) || item;
  const section = document.getElementById(`produto-${principal.id}`);
  if(section && String(principal.id) !== String(item.id)) applyVariant(section, item);
  return section;
}

// A página do item mostra SÓ aquele item (pedido explícito do usuário: "não quero que tenha a opção de arrastar
// pra baixo, somente voltar pros itens") — antes desenhava a categoria inteira em seções de tela cheia e dava pra
// rolar de um item pro outro. A lista de onde veio (itens, título, modo e posição da rolagem) fica guardada em
// state.itemReturn, e "Voltar" (appGoBack) volta exatamente pra ela. Uma sugestão de "Combine também com" troca
// o item da página, sem empilhar retornos.
// Cartões de itens da assistente comercial: abre o item na página dele, voltando pra categoria dele.
// A Helena mostra as peças no PRÓPRIO catálogo (pedido do usuário: "a tela vai mexendo sozinha e ela circula quando
// fizer uma indicação específica"). Peças de uma categoria só → abre a categoria; de várias → a grade "Seleção da
// Helena" (como o resultado da busca). Rola até a primeira e, com `circular`, desenha um círculo à mão em volta de cada.
const SVG_CIRCULO = `<svg class="helena-circulo" viewBox="0 0 200 160" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M58 22 C112 4 184 22 190 74 C196 128 120 156 66 146 C14 136 2 86 22 52 C36 28 74 14 118 16"/></svg>`;
function principalDaGrade(id){
  const alvo = String(id);
  const item = state.items.find((i) => String(i.id) === alvo || i.variantGroup?.some((v) => String(v.id) === alvo));
  return item ? String(item.id) : null;
}
// circular: põe o círculo (só na peça que a pessoa escolheu). ondeEstiver: se a peça já está na grade da tela, circula
// ali mesmo, sem trocar de tela. exato: mostra exatamente essas peças (as opções), com o título dado.
function mostrarPelaHelena(ids, { circular = false, ondeEstiver = false, exato = false, titulo = "" } = {}){
  const principais = [...new Set((ids || []).map(principalDaGrade).filter(Boolean))];
  if(!principais.length) return false;
  const itens = principais.map((id) => state.items.find((i) => String(i.id) === id));
  const naTela = () => [...document.querySelectorAll("#catalogGrid [data-grid-item]")].filter((c) => principais.includes(principalDaGrade(c.dataset.gridItem)));
  const jaEsta = ondeEstiver && !state.overlay && !state.itemReturn && !$("catalogGrid")?.hidden && naTela().length === principais.length;
  if(!jaEsta){
    const cats = new Set(itens.map((i) => i.cat));
    if(!exato && cats.size === 1) applyView(itens[0].cat);
    else{
      if(state.overlay) setActiveOverlay(null);
      state.itemReturn = null;
      state.viewMode = "grid"; updateViewToggleButton();
      renderProducts(itens, titulo || "Seleção da Helena", null);
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const cards = naTela();
    if(!cards.length) return;
    cards[0].scrollIntoView({ behavior: "smooth", block: "center" });
    if(!circular) return;
    document.querySelectorAll("#catalogGrid .helena-alvo").forEach((c) => { c.classList.remove("helena-alvo"); c.querySelector(".helena-circulo")?.remove(); });
    cards.forEach((card, n) => {
      card.classList.add("helena-alvo");
      card.insertAdjacentHTML("beforeend", SVG_CIRCULO);
      card.querySelector(".helena-circulo").style.animationDelay = `${400 + n * 350}ms`;
    });
  }));
  return true;
}

function abrirItemPelaAssistente(id){
  const item = findItemById(id);
  if(!item) return;
  if(state.overlay) setActiveOverlay(null);
  applyView(item.cat);
  state.itemReturn = null;
  openImmersiveFromGrid(item);
}

function openImmersiveFromGrid(item){
  if(!state.itemReturn){
    state.itemReturn = { items: state.currentItems, heading: state.currentHeading, viewMode: state.viewMode, scrollY: window.scrollY };
  }
  openSingleItem(item, state.itemReturn.heading);
}

function openSingleItem(item, heading){
  const principal = state.items.find((candidato) => String(candidato.id) === String(item.id) || candidato.variantGroup?.some((v) => String(v.id) === String(item.id))) || item;
  if(state.viewMode !== "immersive"){
    state.viewMode = "immersive";
    updateViewToggleButton();
  }
  renderProducts([principal], heading);
  const section = showItemSection(item);
  window.scrollTo({ top: 0, behavior: "instant" });
  // Entrada animada da página do item (pedido do usuário): a foto ambientada se abre, a foto do produto sobe e o texto
  // entra em cascata. A classe sai depois, pra trocar de cor/foto não repetir a animação.
  // Página de um item só: cresce com o conteúdo e a página rola (as seções da imersiva antiga tinham altura travada
  // na da tela, e o que passava disso — ex. "Combine também com" — ficava cortado sem rolagem).
  section?.classList.add("is-single");
  caberItemNaTela(section);
  if(section){
    section.classList.add("is-entering");
    clearTimeout(section._entradaTimer);
    section._entradaTimer = setTimeout(() => section.classList.remove("is-entering"), 2200);
  }
}

// dez/2026 (pedido do usuário): a página do item cabe numa tela só, sem barra vertical. A seção fica com a altura que
// sobra da janela abaixo dela e a foto encolhe junto. O texto da esquerda fica sempre do mesmo tamanho em todos os itens.
function caberItemNaTela(section){
  if(!section) return;
  const ajustar = () => {
    if(!section.isConnected || !section.classList.contains("is-single")) return;
    if(window.matchMedia("(max-width:767px)").matches){ section.style.height = ""; return; }
    const topo = section.getBoundingClientRect().top + window.scrollY;
    const zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
    section.style.height = Math.max(360, Math.floor(window.innerHeight / zoom - topo)) + "px";
  };
  ajustar();
  requestAnimationFrame(ajustar);
  setTimeout(ajustar, 400);
  if(!caberItemNaTela.ligado){
    caberItemNaTela.ligado = true;
    window.addEventListener("resize", () => { const s = document.querySelector(".catalog-product-section.is-single"); if(s) caberItemNaTela(s); });
  }
}

function closeSingleItem(){
  const ret = state.itemReturn;
  if(!ret) return false;
  state.itemReturn = null;
  state.viewMode = ret.viewMode === "immersive" ? "grid" : ret.viewMode;
  updateViewToggleButton();
  renderProducts(ret.items, ret.heading);
  requestAnimationFrame(() => window.scrollTo({ top: ret.scrollY || 0, behavior: "instant" }));
  return true;
}

function scrollToIndex(index){
  document.querySelectorAll(".catalog-product-section")[index]?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function bindInteractions(){
  $("catalogPedidoCategorias")?.addEventListener("click", () => applyView(HOME_VIEW));
  bindReordenarCards();
  $("catalogViewSwitcher")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-view-mode]");
    if(button) setViewMode(button.dataset.viewMode);
  });

  // Marcar/desmarcar um valor num filtro da tela "Categorias" — o painel continua aberto pra marcar outros.
  $("catalogGrid").addEventListener("change", (event) => {
    const option = event.target.closest("[data-home-filter-option]");
    if(option){
      const selected = state.homeFilters[option.dataset.homeFilterOption];
      if(option.checked) selected.add(option.value); else selected.delete(option.value);
      refreshHomeFilters();
      return;
    }
    // Mesma marcação, agora dentro de uma categoria (Material/Estilo, ver renderCategoryFilterBar) — aqui não
    // tem o "refresh cirúrgico" de refreshHomeFilters(): renderCurrentView() de novo já basta (mesmo padrão
    // simples que a subcategoria sozinha já usava), e o painel continua aberto porque state.categoryFilterOpen
    // decide isso no próprio estado, não em manipulação de DOM.
    const catOption = event.target.closest("[data-cat-filter-option]");
    if(catOption){
      const selected = state.categoryFilters[catOption.dataset.catFilterOption];
      if(catOption.checked) selected.add(catOption.value); else selected.delete(catOption.value);
      renderCurrentView();
    }
  });
  // Painel de filtro aberto fecha clicando fora dele e com Esc (o foco volta pro botão que o abriu).
  document.addEventListener("click", (event) => {
    if(state.homeFilterOpen && !event.target.closest("[data-home-filter-field]")) setHomeFilterOpen("");
    if(state.categoryFilterOpen && !event.target.closest("[data-cat-filter-field]")){
      state.categoryFilterOpen = "";
      renderCurrentView();
    }
  });
  document.addEventListener("keydown", (event) => {
    if(event.key !== "Escape") return;
    if(state.homeFilterOpen){
      const trigger = document.querySelector(`[data-home-filter-trigger="${state.homeFilterOpen}"]`);
      setHomeFilterOpen("");
      trigger?.focus();
    }
    if(state.categoryFilterOpen){
      const key = state.categoryFilterOpen;
      state.categoryFilterOpen = "";
      renderCurrentView();
      document.querySelector(`[data-cat-filter-trigger="${key}"]`)?.focus();
    }
  });

  $("catalogGrid").addEventListener("click", (event) => {
    // Clique dentro do "Trocar foto" (label/input) não deve navegar — só
    // o clique fora dele, no resto do bloco, abre o destino.
    if(event.target.closest("[data-gateway-edit]")) return;
    const gatewayAdjust = event.target.closest("[data-gateway-adjust]");
    if(gatewayAdjust){
      startInlineEditForGateway(gatewayAdjust.dataset.gatewayAdjust);
      return;
    }
    const gatewayTile = event.target.closest("[data-gateway-tile]");
    if(gatewayTile){
      activateGatewayTile(gatewayTile.dataset.gatewayTile);
      return;
    }
    // Filtros da tela "Categorias" (ver HOME_FILTER_FIELDS).
    const filterTrigger = event.target.closest("[data-home-filter-trigger]");
    if(filterTrigger){
      const key = filterTrigger.dataset.homeFilterTrigger;
      setHomeFilterOpen(state.homeFilterOpen === key ? "" : key);
      return;
    }
    const filterToggle = event.target.closest("[data-home-filter-toggle]");
    if(filterToggle){
      state.homeFilters.personalizable = !state.homeFilters.personalizable;
      refreshHomeFilters();
      return;
    }
    if(event.target.closest("[data-home-filter-clear]")){
      clearHomeFilters();
      return;
    }
    // Filtro dentro de uma categoria (Subcategoria/"Todos" + Material/Estilo/Personalizáveis, ver
    // renderCategoryFilterBar) — mesma ideia dos de cima, escopados a state.categoryFilters/activeSubcat.
    const catSubcatOption = event.target.closest("[data-cat-subcat-option]");
    if(catSubcatOption){
      state.activeSubcat = catSubcatOption.dataset.catSubcatOption;
      state.categoryFilterOpen = "";
      renderCurrentView();
      return;
    }
    const catFilterTrigger = event.target.closest("[data-cat-filter-trigger]");
    if(catFilterTrigger){
      const key = catFilterTrigger.dataset.catFilterTrigger;
      state.categoryFilterOpen = state.categoryFilterOpen === key ? "" : key;
      renderCurrentView();
      return;
    }
    const catFilterToggle = event.target.closest('[data-cat-filter-toggle="personalizable"]');
    if(catFilterToggle){
      state.categoryFilters.personalizable = !state.categoryFilters.personalizable;
      renderCurrentView();
      return;
    }
    const gridVariant = event.target.closest("[data-grid-variant]");
    if(gridVariant){
      const variante = findItemById(gridVariant.dataset.gridVariant);
      const card = gridVariant.closest(".catalog-grid-card");
      if(variante && card) selectGridVariant(card, variante);
      return;
    }
    const gridCard = event.target.closest("[data-grid-item]");
    if(gridCard){
      // dez/2026 (pedido do usuário): no pedido comercial, clicar no item pergunta a cor (se houver mais de uma) e
      // depois a quantidade. Os selos de estoque têm o próprio quadro de detalhes.
      if(modoPedido){ if(!event.target.closest("[data-stock-item]")) escolherNoCard(gridCard); return; }
      const item = findItemById(gridCard.dataset.gridItem);
      if(!item) return;
      // Card dos resultados filtrados: abre o item dentro da LISTA FILTRADA (rolar pro próximo item continua
      // nos itens filtrados), como uma tela nova na linha do tempo — não a categoria inteira.
      if(state.activeView === HOME_VIEW && hasHomeFilters()) applyView(FILTER_VIEW, { focusItemId: item.id });
      else openImmersiveFromGrid(item);
      return;
    }
    const homeCard = event.target.closest("[data-home-category]");
    if(homeCard){
      applyView(homeCard.dataset.homeCategory);
      return;
    }
    const step = event.target.closest("[data-step]");
    if(step && !step.disabled){
      const section = step.closest(".catalog-product-section");
      const sections = [...document.querySelectorAll(".catalog-product-section")];
      scrollToIndex(sections.indexOf(section) + Number(step.dataset.step));
      return;
    }
    const category = event.target.closest("[data-category-target]");
    if(category){
      applyView(category.dataset.categoryTarget);
      return;
    }
    const inlineEditTrigger = event.target.closest("[data-inline-edit]");
    if(inlineEditTrigger){
      const section = inlineEditTrigger.closest(".catalog-product-section");
      const item = findItemById(section?.dataset.productId);
      if(item && section) startInlineEdit(section, item, inlineEditTrigger.dataset.inlineEdit);
      return;
    }
    const cropZoomIn = event.target.closest("[data-crop-zoom-in]");
    if(cropZoomIn){ cropZoom(1); return; }
    const cropZoomOut = event.target.closest("[data-crop-zoom-out]");
    if(cropZoomOut){ cropZoom(-1); return; }
    const cropCancel = event.target.closest("[data-crop-cancel]");
    if(cropCancel){ cancelInlineEdit(); return; }
    const cropApply = event.target.closest("[data-crop-apply]");
    if(cropApply){ applyInlineEdit(); return; }
    const cropRemove = event.target.closest("[data-crop-remove]");
    if(cropRemove){ removeCropSlot(); return; }
    const capaToggle = event.target.closest("[data-capa-toggle]");
    if(capaToggle){
      const section = capaToggle.closest(".catalog-product-section");
      const item = findItemById(section?.dataset.productId);
      if(item) handleCapaToggleClick(item, capaToggle);
      return;
    }
    // Setas do carrossel da foto principal (pedido explícito do usuário:
    // "uma seta esmaecida premium onde a pessoa troque a foto no próprio
    // local da foto principal") — navega entre principal/detalhes sem
    // sair do lugar da foto grande. Ver stepMainSlide()/mainSlides().
    const mainNav = event.target.closest("[data-main-nav]");
    if(mainNav){
      const section = mainNav.closest(".catalog-product-section");
      const item = findItemById(section?.dataset.productId);
      if(item && section) stepMainSlide(section, item, mainNav.dataset.mainNav === "next" ? 1 : -1);
      return;
    }
    // Clicar na própria foto (principal/detalhe no carrossel, ou a
    // ambientada) abre o visualizador de zoom em resolução bem maior —
    // pedido explícito do usuário depois de saber que a exibição normal
    // usa uma versão reduzida pra carregar rápido ("eu quero que a
    // pessoa possa dar zoom e de fato ver os detalhes"). `data-original-
    // src` é sempre a URL crua (nunca a já otimizada que está no `src`
    // hoje em tela) — ver mainSlides()/rotateActiveEvent(). Badge de
    // edição e setas de navegação são elementos IRMÃOS da foto (não
    // filhos), então cliques neles nunca alcançam este `closest`.
    const zoomableMain = event.target.closest(".product-main-image");
    if(zoomableMain){
      if(!zoomableMain.classList.contains("is-empty-slide")) openPhotoZoom(zoomableMain.dataset.originalSrc, zoomableMain.alt, zoomableMain.currentSrc || zoomableMain.src, zoomGalleryForMainImage(zoomableMain));
      return;
    }
    // Setas e pausar da foto ambientada — botões irmãos da foto, nunca alcançam o zoom.
    const eventNav = event.target.closest("[data-event-nav]");
    if(eventNav){
      const section = eventNav.closest(".catalog-product-section");
      if(section) stepEvent(section, eventNav.dataset.eventNav === "next" ? 1 : -1, { manual: true });
      startEventRotation();   // recomeça os 10s: a troca automática não dispara logo depois de um clique
      return;
    }
    if(event.target.closest("[data-event-pause]")){
      state.eventPaused = !state.eventPaused;
      syncEventPauseButtons();
      if(!state.eventPaused) startEventRotation();
      return;
    }
    const zoomableEvent = event.target.closest(".product-event-image");
    if(zoomableEvent){
      openPhotoZoom(zoomableEvent.dataset.originalSrc, zoomableEvent.alt, zoomableEvent.currentSrc || zoomableEvent.src, zoomGalleryForEventImage(zoomableEvent));
      return;
    }
    // Sugestão de combinação (ver relatedItemsMarkup()) — item sempre da
    // MESMA categoria do que está aberto, então a seção dele já está
    // renderizada na imersiva (categoria inteira no DOM de uma vez); só
    // precisa rolar até ela, mesmo padrão de scrollToIndex().
    const relatedItem = event.target.closest("[data-related-item]");
    if(relatedItem){
      const relacionado = findItemById(relatedItem.dataset.relatedItem);
      if(relacionado && state.itemReturn) openSingleItem(relacionado, state.itemReturn.heading);
      else document.getElementById(`produto-${relatedItem.dataset.relatedItem}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const customizeButton = event.target.closest("[data-customize-item]");
    if(customizeButton){
      const item = findItemById(customizeButton.dataset.customizeItem);
      if(item && temCartela(item)) abrirPersonalizarItem(item.id, { aoIA: (escolha) => gerarComCartela(item, escolha), infoIA: textoCustoIA });
      else if(item) openCustomizeDialog(item);
      return;
    }
    const variantSwatch = event.target.closest("[data-variant-id]");
    if(variantSwatch){
      const section = variantSwatch.closest(".catalog-product-section");
      const current = findItemById(section?.dataset.productId);
      const variante = current?.variantGroup?.find((candidate) => String(candidate.id) === variantSwatch.dataset.variantId);
      if(variante && section) applyVariant(section, variante);
      return;
    }
  });

  // Clicar na logo leva pro Portal (as 3 fotos — Catálogo/Biblioteca/
  // Módulo 3D) de qualquer lugar do catálogo — mesma ideia de "clicar na
  // logo volta pro início", só que o início agora é o Portal, não mais a
  // Home de categorias direto (ver GATEWAY_VIEW). O <a> mantém
  // href="#catalogGrid" como fallback (funciona mesmo sem JS), mas o
  // clique normal é interceptado pra navegar de verdade em vez de só
  // rolar a página.
  document.querySelector(".catalog-brand")?.addEventListener("click", (event) => {
    event.preventDefault();
    applyView(GATEWAY_VIEW);
  });

  $("catalogGrid").addEventListener("keydown", (event) => {
    if(event.key === "Escape" && cropSession){
      cancelInlineEdit();
      return;
    }
    if(event.key !== "Enter" && event.key !== " ") return;
    const gridVariantKey = event.target.closest("[data-grid-variant]");
    if(gridVariantKey){ event.preventDefault(); gridVariantKey.click(); return; }
    const inlineEditTrigger = event.target.closest("[data-inline-edit]");
    if(inlineEditTrigger){
      event.preventDefault();
      const section = inlineEditTrigger.closest(".catalog-product-section");
      const item = findItemById(section?.dataset.productId);
      if(item && section) startInlineEdit(section, item, inlineEditTrigger.dataset.inlineEdit);
      return;
    }
    const gatewayTile = event.target.closest("[data-gateway-tile]");
    if(!gatewayTile || event.target.closest("[data-gateway-edit]")) return;
    event.preventDefault();
    activateGatewayTile(gatewayTile.dataset.gatewayTile);
  });

  $("catalogGrid").addEventListener("change", async (event) => {
    if(event.target.matches("[data-gateway-client]") && state.acessoInterno){
      cancelInlineEdit();
      state.gatewayClienteId = event.target.value || null;
      state.gatewayCapas = state.gatewayClienteId
        ? (state.gatewayCapasPorCliente[state.gatewayClienteId] ||= {}) : state.gatewayCapasEquipe;
      renderGateway();
      return;
    }
    const gatewayFileInput = event.target.closest("[data-gateway-file]");
    if(gatewayFileInput){
      const file = gatewayFileInput.files?.[0];
      gatewayFileInput.value = "";
      if(file) trocarCapaGateway(gatewayFileInput.dataset.gatewayFile, file);
      return;
    }
    const cropSwapInput = event.target.closest("[data-crop-swap]");
    if(cropSwapInput){
      const file = cropSwapInput.files?.[0];
      cropSwapInput.value = "";
      if(!file || !cropSession) return;
      if(!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 15 * 1024 * 1024){
        notify({ title: "Arquivo inválido", message: "Envie uma imagem PNG, JPG ou WebP de até 15 MB.", status: "error" });
        return;
      }
      try{
        await setCropSource(file);
      }catch(error){
        console.error("Erro ao abrir a foto escolhida:", error);
        notify({ title: "Não foi possível abrir essa foto", message: "Tente novamente.", status: "error" });
      }
    }
  });

  $("catalogSearch")?.addEventListener("input", (event) => {
    const query = normalizeSearch(event.target.value.trim());
    // Busca precisa varrer TODAS as categorias, não só a view ativa: como
    // só a categoria atual (ou a Home) fica no DOM por vez (ver
    // itemsForView/applyView, pedido explícito de performance), filtrar
    // apenas as seções já renderizadas fazia a busca "não achar" um item
    // que existe mas está numa categoria diferente da aberta no momento.
    // Corrigido re-renderizando a partir de `state.items` inteiro quando
    // há busca. Query vazia volta pra o que estava ativo (Home incluída).
    if(!query){
      renderCurrentView();
      syncNavigation();
      return;
    }
    state.itemReturn = null; // dez/2026: a busca sai da página do item (os resultados vêm em grade)
    const matches = buscarItens(query);
    // `null` explícito (não `undefined`) pra LIMPAR a barra de filtro de
    // subcategoria de uma categoria anterior — resultado de busca mistura
    // categorias diferentes, filtrar por subcategoria de uma só não faria
    // sentido aqui.
    renderProducts(matches, "Resultados da busca", null);
  });
}

// Busca por palavras em qualquer ordem (nov/2026: "mesa centro" acha "Mesa Auxiliar Centro Elô"): cada palavra
// precisa aparecer em algum lugar do item (nome, categoria, subcategoria, material, cor, estilo, código ou nome das
// cores), sem acento e sem diferenciar maiúscula; "de/da/do/e/com…" são ignoradas e o plural vale como o singular.
// O que bate no nome vem primeiro, depois quem bate a frase inteira em ordem.
const PALAVRAS_VAZIAS = new Set(["de", "da", "do", "das", "dos", "e", "com", "para", "pra", "a", "o", "em"]);
function buscarItens(query){
  const palavras = query.split(/\s+/).filter((p) => p && !PALAVRAS_VAZIAS.has(p));
  if(!palavras.length) return [];
  const raiz = (p) => p.length > 3 && p.endsWith("s") ? p.slice(0, -1) : p;
  const textoDe = (item) => normalizeSearch([item.name, item.fullName, item.catLabel, item.subcatLabel, item.material, item.cor, item.estilo, ...(item.specs || []).map((x) => x.value),
    ...(item.variantGroup || []).map((v) => `${v.name || ""} ${v.cor || ""}`)].filter(Boolean).join(" "));
  const achados = [];
  for(const item of state.items){
    const texto = textoDe(item);
    if(!palavras.every((p) => texto.includes(raiz(p)))) continue;
    const nome = normalizeSearch(item.name);
    const noNome = palavras.filter((p) => nome.includes(raiz(p))).length;
    achados.push({ item, nota: noNome * 10 + (nome.includes(palavras.join(" ")) ? 5 : 0) });
  }
  return achados.sort((x, y) => y.nota - x.nota).map((x) => x.item);
}

function bindCatalogSession(){
  $("catalogLogout")?.addEventListener("click", async () => {
    sessionStorage.removeItem("catalogo_token");
    // Login direto da equipe (ver resolveAcessoInterno()) persiste como
    // uma sessão de verdade do Supabase Auth, não só um hint de
    // sessionStorage — só remover "catalogo_acesso_interno_direto" e
    // recarregar não bastaria: resolveAcessoInterno() acharia a MESMA
    // sessão ainda válida e autenticaria de novo sozinho, sem pedir
    // login, fazendo o botão parecer que não fez nada. signOut() é
    // seguro de chamar mesmo no fluxo do decorador (que nunca autentica
    // via Supabase Auth) — vira um no-op inofensivo nesse caso.
    sessionStorage.removeItem("catalogo_acesso_interno_direto");
    sessionStorage.removeItem("catalogo_visitante");
    await supabase?.auth.signOut().catch(() => {});
    location.reload();
  });
}

function fileToDataUrl(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function flattenImageOnCatalogBackground(src){
  try{
    const response = await fetch(src);
    if(!response.ok) return src;
    const bitmap = await createImageBitmap(await response.blob());
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { alpha: false });
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0);
    bitmap.close?.();
    return canvas.toDataURL("image/png");
  }catch(error){
    console.warn("Não foi possível consolidar o fundo do catálogo:", error);
    return src;
  }
}

function personalizacaoPintura(item){return personalizacoesDoItem(item.id).some(p=>/pintura|tinta/i.test(p.tipo||p.nome||''))&&!personalizacoesDoItem(item.id).some(p=>/forra|tecido|estof/i.test(p.tipo||p.nome||''));}
const imagemPersonalizacao=item=>prepararImagemPersonalizacao(item,{fotoPlaceholder:FOTO_PLACEHOLDER,capturar3D:id=>cenaEditor.fotoDoItem(id)});
function openCustomizeDialog(item){
  if(state.fabricGenerating){
    $("catalogCustomizeDialog").showModal();
    return;
  }
  state.customizeItem = item;
  const pintura=personalizacaoPintura(item),dlg=$('catalogCustomizeDialog');
  dlg.querySelector('h2').textContent=pintura?'Experimente sua cor':'Experimente seu tecido';
  dlg.querySelector('.catalog-customize-intro p').textContent=pintura?'Envie uma amostra da cor e do acabamento. A IA aplicará somente a pintura, preservando o desenho e as proporções do móvel.':'Envie uma foto nítida da trama. A IA aplicará somente o revestimento, preservando desenho, estrutura e proporções do móvel.';
  $('catalogFabricUpload').querySelector('span').textContent=pintura?'Adicionar amostra de cor':'Adicionar tecido';
  $('catalogCustomizeGenerate').textContent=pintura?'Aplicar cor com IA':'Aplicar tecido com IA';
  state.fabricDataUrl = "";
  state.fabricFile = null;
  // A mesma foto válida (ou captura do modelo) alimenta a prévia e a IA.
  $("catalogCustomizeProduct").src = otimizarFoto(item.customizedPhoto || item.photo, IMG_WIDTH.card);
  $("catalogCustomizeProduct").alt = item.name;
  $("catalogFabricPreview").src = "";
  $("catalogFabricPreview").classList.add("hidden");
  $("catalogFabricUpload").classList.remove("has-fabric");
  $("catalogFabricInput").value = "";
  $("catalogCustomizeGenerate").disabled = true;
  $("catalogCustomizeStatus").textContent = "";
  $("catalogCustomizeDialog").showModal();
  const referencia={item,promise:imagemPersonalizacao(item)};state.customizeReference=referencia;
  $("catalogCustomizeStatus").textContent='Preparando a imagem do móvel…';
  referencia.promise.then(src=>{
    if(state.customizeReference!==referencia)return;
    $("catalogCustomizeProduct").src=src;
    if(!state.fabricGenerating)$("catalogCustomizeStatus").textContent='';
  }).catch(error=>{if(state.customizeReference===referencia&&!state.fabricGenerating)$("catalogCustomizeStatus").textContent=error.message;});
  window.CatalogCredits.prepareFabric();
}

// cartela: { referencia (data URL da amostra), descricao, ehTinta } — vem da escolha na cartela (gerarComCartela);
// sem ela, usa a foto de tecido enviada no diálogo, como sempre.
async function generateFabricVariation(cartela = null){
  const item = cartela ? cartela.item : state.customizeItem;
  if(state.fabricGenerating || !item) return;
  const pintura=cartela?!!cartela.ehTinta:personalizacaoPintura(item);
  const material=pintura?'a cor':'o tecido';
  if(!cartela && (!state.fabricDataUrl || !state.fabricFile)) return;
  state.fabricGenerating = true;
  const fabricReference = cartela ? cartela.referencia : state.fabricDataUrl;
  const button = $("catalogCustomizeGenerate");
  button.disabled = true;
  button.textContent = "Criando sua versão…";
  $("catalogFabricInput").disabled = true;
  $("catalogAiLoading").classList.remove("hidden");
  $("catalogCustomizeStatus").textContent = `Aplicando ${material}. A geração pode levar cerca de 2 minutos. Você pode fechar esta janela e continuar navegando.`;
  // Pedido explícito do usuário: ao mandar aplicar, o diálogo fecha
  // sozinho (em vez de ficar parado mostrando "Criando sua versão…") —
  // a notificação no canto da tela (abaixo) é quem avisa do andamento e
  // do resultado. Reabrir "SOB MEDIDA" enquanto ainda gera continua
  // funcionando (openCustomizeDialog() já tem esse caminho).
  if($("catalogCustomizeDialog").open) $("catalogCustomizeDialog").close();
    const workingToast = notify({ title: "Personalização em andamento", message: cartela ? `${item.name} com ${cartela.descricao}. Você pode continuar navegando.` : `${item.name} está recebendo ${material}. Você pode continuar navegando.`, status: "working", duration: 0 });
  try{
    const imagemProduto=await (!cartela&&state.customizeReference?.item===item?state.customizeReference.promise:imagemPersonalizacao(item));
    const empresaId = state.catalogSession.empresa_id;
    const { data, error } = await window.CatalogCredits.invoke("studio-ai-engine", {
      body: {
        empresa_id: empresaId,
        catalog_token: state.catalogSession.token,
        prompt: cartela ? cartela.prompt : pintura ? `Edite exclusivamente a pintura das superfícies pintadas do móvel ${item.name} da primeira imagem, aplicando a cor e o acabamento da amostra da segunda imagem. Preserve geometria, estrutura, perspectiva, iluminação e sombras. Preserve tecidos, vidros, metais e partes não pintadas. Fundo branco puro #FFFFFF.` : `Edite exclusivamente o revestimento têxtil do móvel da primeira imagem, aplicando com alta fidelidade o tecido fornecido na segunda imagem. Preserve absolutamente o mesmo ${item.name}: geometria, desenho, estrutura, junco, madeira, metal, pés, costuras, almofadas, volumes, perspectiva, enquadramento, iluminação, sombras e resolução. O fundo deve ser liso, uniforme e totalmente opaco no branco puro exato do catálogo #FFFFFF, sem cenário, textura, gradiente, preto ou transparência. O contorno do móvel deve permanecer limpo, natural e sem halos. Não redesenhe o móvel, não altere cores de partes não estofadas e não modifique o ambiente. A textura deve acompanhar dobras, costuras e direção real do tecido.`,
        scene: {
          referencePolicy: "fabric_customization",
          personalizacao: { item_id: item.id, tipo: pintura ? 'tinta' : 'tecido', descricao: cartela?.descricao || (pintura ? 'Tinta personalizada' : 'Tecido personalizado'), escolha: cartela?.escolha || null },
          fabricReference,
          preview: imagemProduto,
          objects: [{ itemId: item.id, itemName: cartela ? cartela.descricao : pintura?"Amostra de cor":"Amostra de tecido", itemImage: fabricReference }],
          options: { formato: { largura: 1536, altura: 1024 }, convidados: "Sem convidados", ambientacao: [] },
        },
        provider: "openai", versions: 1,
      },
    });
    if(error){
      let payload;
      try { payload = await error.context?.json(); } catch { /* Resposta sem JSON. */ }
      throw new Error(payload?.details || payload?.erro || payload?.error?.message || error.message);
    }
    if(data?.providerStatus !== "ok"){
      const providerMessage = data?.error?.message || data?.error?.error?.message || data?.erro;
      throw new Error(providerMessage || "O Studio IA não conseguiu processar as imagens.");
    }
    const result = data?.images?.[0];
    const rawSrc = result?.base64
      ? (String(result.base64).startsWith("data:") ? result.base64 : `data:image/png;base64,${result.base64}`)
      : result?.url;
    if(!rawSrc) throw new Error(data?.erro || data?.error?.message || "A IA não retornou a imagem.");
    const src = data.personalizacaoSalva?.url || await flattenImageOnCatalogBackground(rawSrc);
    const resultado = data.personalizacaoSalva || { url: src, personalizacao: { item_id: item.id, tipo: pintura ? 'tinta' : 'tecido', descricao: cartela?.descricao || '', escolha: cartela?.escolha || null } };
    if(cartela?.escolha)resultado.personalizacao={...resultado.personalizacao,escolha:structuredClone(cartela.escolha)};
    item.customizedResult = resultado;
    registrarPersonalizacaoGerada(item.id, resultado);
    item.customizedPhoto = src;
    $("catalogCustomizeProduct").src = src;
    $("catalogCustomizeStatus").textContent = "Personalização aplicada. A imagem acima e a foto do catálogo foram atualizadas.";
    const section = document.querySelector(`.catalog-product-section[data-product-id="${CSS.escape(String(item.id))}"]`);
    const image = section?.querySelector(".product-main-image");
    if(image){
      image.src = src;
      image.alt = `${item.name} com ${pintura?'pintura':'tecido'} personalizado`;
      image.classList.remove("hidden");
    }
    workingToast.update({
      status: "done",
      title: data.reutilizada ? 'Versão já renderizada reutilizada' : 'Sua personalização ficou pronta',
      message: data.reutilizada ? `${item.name}. Nenhum crédito de IA utilizado.` : data.personalizacaoSalva ? `${item.name}. Salva em Comercial › Renderizações › Itens personalizáveis.` : (data.personalizacaoErro || 'A imagem ainda não foi salva em Personalizações IA. Baixe o resultado para preservá-lo.'),
      image: src,
      actionLabel: "Ver resultado",
      duration: 0,
      onAction: () => openFabricResultPreview(item, src, resultado),
    });
  }catch(error){
    console.error("Erro ao personalizar tecido:", error);
    const rawDetail = String(error?.message || "").trim();
    const detail = /billing hard limit|billing limit|quota/i.test(rawDetail)
      ? "O limite de uso da IA foi atingido. Regularize o faturamento da API para continuar."
      : rawDetail;
    $("catalogCustomizeStatus").textContent = detail || "Não foi possível aplicar a personalização. Tente novamente.";
    workingToast.update({ status: "error", title: "Personalização não concluída", message: detail || "Não foi possível gerar esta versão. Tente novamente.", actionLabel: "", onAction: null, image: "", duration: 12000 });
  }finally{
    state.fabricGenerating = false;
    $("catalogFabricInput").disabled = false;
    $("catalogAiLoading").classList.add("hidden");
    button.disabled = false;
    button.textContent = pintura?'Aplicar cor com IA':'Aplicar tecido com IA';
    window.CatalogCredits.syncFabric();
  }
}

// "Ver como fica com IA" a partir da cartela: a amostra escolhida (foto ou, sem foto, a cor) vira a referência da IA.
async function amostraDataUrl(escolha){
  if(escolha?.foto_url){
    try{
      const blob = await (await fetch(escolha.foto_url, { mode: "cors" })).blob();
      return await fileToDataUrl(blob);
    }catch(error){ console.warn("Amostra da cartela:", error); }
  }
  if(escolha?.cor){
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 512;
    const c = canvas.getContext("2d"); c.fillStyle = escolha.cor; c.fillRect(0, 0, 512, 512);
    return canvas.toDataURL("image/png");
  }
  return "";
}
const ehTinta = (tipo) => /tint|pint|laca|esmalt|verniz|^cor\b/i.test(String(tipo || ""));
const descreverEscolha = (tipo, o) => `${String(tipo || "").toLowerCase()} ${o.codigo} ${o.nome}${o.fornecedor ? ` (${o.fornecedor})` : ""}${o.cor ? `, cor ${o.cor}` : ""}`;
async function gerarComCartela(item, escolha){
  try{
    const fotos=await buscarPersonalizacoesGeradas(item.id);
    const existente=fotos.find(f=>chaveEscolha(f.personalizacao?.escolha)===chaveEscolha(escolha));
    if(existente){
      const resultado={...existente,personalizacao:{...existente.personalizacao,escolha:structuredClone(escolha)}};
      item.customizedResult=resultado;registrarPersonalizacaoGerada(item.id,resultado);
      openFabricResultPreview(item,resultado.url,resultado);
      notify({title:'Essa combinação já está renderizada',message:'Reutilizamos a imagem pronta. Nenhum crédito de IA utilizado.',status:'done'});
      return;
    }
  }catch(error){notify({title:'Não foi possível verificar as versões renderizadas',message:'Tente novamente antes de usar a IA.',status:'error'});return;}
  const entradas = Object.entries(escolha?.escolhas || {}).filter(([, o]) => o?.opcao_id);
  if(!entradas.length) return;
  let referencia = "", principal = entradas[0];
  for(const entrada of entradas){
    referencia = await amostraDataUrl(entrada[1]);
    if(referencia){ principal = entrada; break; }
  }
  if(!referencia){ notify({ title: "Sem amostra para a IA", message: "A opção escolhida não tem foto nem cor cadastrada. Cadastre em Estoque > Personalizações > Cartelas.", status: "error" }); return; }
  const descricao = entradas.map(([t, o]) => descreverEscolha(t, o)).join(" e ");
  const outras = entradas.filter((e) => e !== principal).map(([t, o]) => descreverEscolha(t, o));
  const regraFundo = "O fundo deve ser liso, uniforme e totalmente opaco no branco puro exato do catálogo #FFFFFF, sem cenário, textura, gradiente, preto ou transparência. O contorno do móvel deve permanecer limpo, natural e sem halos.";
  const preserva = `Preserve absolutamente o mesmo ${item.name}: geometria, desenho, estrutura, pés, costuras, volumes, perspectiva, enquadramento, iluminação, sombras e resolução. Não redesenhe o móvel e não modifique o ambiente.`;
  const [tipo, o] = principal;
  const acao = ehTinta(tipo)
    ? `Edite exclusivamente a pintura das partes pintadas do móvel da primeira imagem, aplicando com alta fidelidade a cor e o acabamento da amostra da segunda imagem (${descreverEscolha(tipo, o)}). Partes estofadas, tecidos, vidros e metais não pintados continuam como estão.`
    : `Edite exclusivamente o revestimento têxtil do móvel da primeira imagem, aplicando com alta fidelidade o tecido da amostra da segunda imagem (${descreverEscolha(tipo, o)}). A textura deve acompanhar dobras, costuras e a direção real do tecido. Não altere as cores de partes não estofadas.`;
  const extra = outras.length ? ` Aplique também: ${outras.join("; ")}.` : "";
  if(state.catalogSession?.token) await window.CatalogCredits.prepareFabric();
  generateFabricVariation({ item, referencia, descricao, escolha:structuredClone(escolha), ehTinta:ehTinta(tipo), prompt: `${acao}${extra} ${preserva} ${regraFundo}` });
}
async function textoCustoIA(){
  if(!state.catalogSession?.token) return "";
  const carteira = await window.CatalogCredits.refresh();
  const custo = carteira?.custos?.tecido;
  return Number.isInteger(custo) ? `Usa ${custo} créditos · saldo ${carteira.saldo}` : "";
}

// Pedido explícito do usuário: clicar em "Ver resultado" na notificação
// não deve reabrir o diálogo inteiro de "Experimente seu tecido" (com
// upload/dropzone/botão de aplicar, que não fazem sentido pra só OLHAR o
// que já foi gerado) — abre uma prévia minimalista, só a foto grande +
// um link de baixar (mesmo padrão do resultado do Painel 3D).
function openFabricResultPreview(item, src, resultado = item.customizedResult){
  const tipo = resultado?.personalizacao?.tipo === 'tinta' ? 'tinta' : 'tecido';
  $("catalogFabricResultImage").src = src;
  $("catalogFabricResultImage").alt = `${item.name} com ${tipo} personalizado`;
  $("catalogFabricResultTitle").textContent = item.name;
  const download = $("catalogFabricResultDownload");
  download.href = src;
  download.download = `${slugify(item.name)}-${tipo}-personalizado.png`;
  const botao=$('catalogFabricResultAdd');
  botao.onclick=async()=>{if(await adicionarPersonalizacaoAoProjeto(resultado,{botao}))$('catalogFabricResultDialog').close();};
  $("catalogFabricResultDialog").showModal();
}

function bindCustomization(){
  // Os controles dos cards e da lista não devem abrir o item nem alterar a quantidade.
  const personalizarAtalho=event=>{
    const botao=event.target.closest('[data-customize-item]');
    if(!botao || !botao.closest('.catalog-grid-card,.pa-itens'))return;
    if(event.type==='keydown' && !['Enter',' '].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const item=findItemById(botao.dataset.customizeItem);
    if(item && temCartela(item))abrirPersonalizarItem(item.id,{aoIA:escolha=>gerarComCartela(item,escolha),infoIA:textoCustoIA});
    else if(item)openCustomizeDialog(item);
  };
  document.addEventListener('click',personalizarAtalho,true);
  document.addEventListener('keydown',personalizarAtalho,true);
  document.addEventListener("catalog-personalizacoes", () => {
    document.querySelectorAll(".product-bespoke-icon[data-customize-item]").forEach((b) => atualizarBotaoPersonalizar(b, findItemById(b.dataset.customizeItem)));
  });
  $("catalogCustomizeClose")?.addEventListener("click", () => $("catalogCustomizeDialog").close());
  $("catalogFabricResultClose")?.addEventListener("click", () => $("catalogFabricResultDialog").close());
  $("catalogFabricInput")?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if(!file) return;
    if(!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 15 * 1024 * 1024){
      state.fabricDataUrl = "";
      state.fabricFile = null;
      $("catalogCustomizeGenerate").disabled = true;
      $("catalogCustomizeStatus").textContent = "Envie uma imagem PNG, JPG ou WebP de até 15 MB.";
      event.target.value = "";
      return;
    }
    state.fabricDataUrl = await fileToDataUrl(file);
    state.fabricFile = file;
    $("catalogFabricPreview").src = state.fabricDataUrl;
    $("catalogFabricPreview").classList.remove("hidden");
    $("catalogFabricUpload").classList.add("has-fabric");
    $("catalogCustomizeGenerate").disabled = false;
    $("catalogCustomizeStatus").textContent = "Amostra pronta para aplicação.";
    window.CatalogCredits.syncFabric();
  });
  $("catalogCustomizeGenerate")?.addEventListener("click", () => generateFabricVariation());
}

// Visualizador de zoom da foto (pedido explícito do usuário, depois de
// perguntar sobre a otimização de carregamento: "eu quero que a pessoa
// possa dar zoom e de fato ver os detalhes" — servir uma versão menor
// pra deixar o catálogo rápido não podia significar nunca dar pra ver
// textura/acabamento de perto). Clicar na foto principal ou na
// ambientada (dentro da visualização imersiva, ver bindInteractions())
// abre este diálogo em tela cheia com a MESMA foto em IMG_WIDTH.zoom —
// carregada só nesse clique, nunca pré-carregada, então não pesa a
// navegação normal que a otimização de leitura resolveu.
const photoZoom = { scale: 1, x: 0, y: 0, dragging: false, startX: 0, startY: 0, originX: 0, originY: 0 };
const PHOTO_ZOOM_MIN = 1;
const PHOTO_ZOOM_MAX = 4;
const PHOTO_ZOOM_STEP = 0.6;
const PHOTO_SWIPE_MIN = 90;

function applyPhotoZoomTransform(){
  $("catalogPhotoZoomImage").style.transform = `translate(${photoZoom.x}px, ${photoZoom.y}px) scale(${photoZoom.scale})`;
}

function resetPhotoZoom(){
  photoZoom.scale = 1;
  photoZoom.x = 0;
  photoZoom.y = 0;
  applyPhotoZoomTransform();
}

// `src` é sempre a URL CRUA (data-original-src do elemento clicado, não
// o src já otimizado que está na tela) — só aqui, no momento de abrir o
// zoom, é que pedimos a versão grande; o resto do catálogo continua
// pedindo a versão pequena o tempo todo.
// Bug real reportado pelo usuário: "quando eu clico pra ampliar uma foto ele
// abre a última foto que ampliei, depois pisca e abre a foto que realmente é
// pra aparecer". Causa: o <img> do diálogo é UM elemento só, reaproveitado; ao
// trocar o src, o navegador continua desenhando a imagem ANTERIOR até a nova
// (3200px, demora) terminar de carregar — então o diálogo abria mostrando a
// foto da vez passada e só depois trocava. Agora, a cada abertura: (1) o <img>
// é esvaziado e escondido (opacity 0) — nunca sobra a foto anterior; (2) a
// versão pequena que JÁ está na tela e em cache (`previewSrc`) aparece na hora,
// então o clique responde de imediato; (3) a grande carrega e é decodificada por
// trás (new Image().decode()) e só troca quando está pronta — sem piscar,
// porque preview e grande ocupam exatamente a mesma caixa (ver CSS). `openId`
// invalida respostas atrasadas de uma abertura anterior.
let photoZoomOpenId = 0;

function clearPhotoZoomImage(){
  photoZoomOpenId++;
  const img = $("catalogPhotoZoomImage");
  if(!img) return;
  img.classList.remove("is-ready");
  img.removeAttribute("src");
}

// Mostra UMA foto no <img> do diálogo (esvazia, preview, grande por trás) —
// usada tanto pra abrir quanto pra passar de uma foto pra outra.
function showPhotoZoomPhoto(src, alt, previewSrc){
  const img = $("catalogPhotoZoomImage");
  clearPhotoZoomImage();
  const openId = photoZoomOpenId;
  const full = globalThis.AcervoImagens.original(src);
  const originalLink = $('catalogPhotoOriginalLink');
  if(originalLink) originalLink.href = globalThis.AcervoImagens.fonte(src);
  const reveal = () => { if(openId === photoZoomOpenId) img.classList.add("is-ready"); };
  img.alt = alt || "";
  resetPhotoZoom();
  img.addEventListener("load", reveal, { once: true });
  if(previewSrc && previewSrc !== full){
    img.src = previewSrc;
    const big = new Image();
    big.src = full;
    const swapToFull = () => { if(openId === photoZoomOpenId) img.src = full; };
    // Se a grande falhar, fica a pequena (melhor que trocar por uma imagem quebrada).
    big.decode().then(swapToFull, () => {});
  }else{
    img.src = full;
  }
}

// Galeria do visualizador (pedido do usuário: "quero poder trocar as fotos
// pelo preview"): quem abre pode passar `gallery = { items: [{ src, alt,
// preview }], index }` — as fotos "irmãs" da clicada (as da pasta da
// Biblioteca, os slides do carrossel do item, as ambientadas do item). Com 2+
// fotos aparecem as setas e o contador; com uma só, o visualizador é o mesmo
// de sempre. `src` é sempre a URL crua; `preview` é a versão pequena (já em
// cache quando a foto está na tela).
let photoZoomGallery = null;

function renderPhotoZoomNav(){
  const dialog = $("catalogPhotoZoomDialog");
  const multiple = !!photoZoomGallery;
  dialog.classList.toggle("has-gallery", multiple);
  [$("catalogPhotoZoomPrev"), $("catalogPhotoZoomNext"), $("catalogPhotoZoomCounter")].forEach((el) => { if(el) el.hidden = !multiple; });
  if(multiple) $("catalogPhotoZoomCounter").textContent = `${photoZoomGallery.index + 1} / ${photoZoomGallery.items.length}`;
}

// Só as vizinhas imediatas, e só a versão pequena: passar de foto responde na
// hora sem baixar 3200px de fotos que talvez ninguém abra.
function preloadPhotoZoomNeighbors(){
  if(!photoZoomGallery) return;
  const { items, index } = photoZoomGallery;
  [-1, 1].forEach((offset) => {
    const neighbor = items[(index + offset + items.length) % items.length];
    const url = neighbor?.preview || (neighbor?.src ? otimizarFoto(neighbor.src, IMG_WIDTH.hero, IMG_QUALITY_HERO) : "");
    if(url) new Image().src = url;
  });
}

function stepPhotoZoom(direction){
  if(!photoZoomGallery) return;
  const { items } = photoZoomGallery;
  photoZoomGallery.index = (photoZoomGallery.index + direction + items.length) % items.length;
  const target = items[photoZoomGallery.index];
  showPhotoZoomPhoto(target.src, target.alt, target.preview || otimizarFoto(target.src, IMG_WIDTH.hero, IMG_QUALITY_HERO));
  renderPhotoZoomNav();
  preloadPhotoZoomNeighbors();
}

function openPhotoZoom(src, alt, previewSrc, gallery){
  // Sem foto de verdade (placeholder genérico "Sem foto") não tem o que
  // ampliar — silenciosamente não abre, mesmo comportamento de clicar
  // ali antes desta feature existir.
  if(!src || src === FOTO_PLACEHOLDER) return;
  const items = gallery?.items || [];
  photoZoomGallery = items.length > 1
    ? { items, index: Math.min(items.length - 1, Math.max(0, gallery.index || 0)) }
    : null;
  showPhotoZoomPhoto(src, alt, previewSrc);
  renderPhotoZoomNav();
  preloadPhotoZoomNeighbors();
  const dialog = $("catalogPhotoZoomDialog");
  if(!dialog.open) dialog.showModal();
}

// Galerias dos dois lugares do item que abrem o visualizador. A foto clicada
// entra com a URL/alt/preview que JÁ estão na tela (pode ser, por exemplo, a
// foto personalizada com tecido, que não é a que está em item.photo).
function zoomGalleryForMainImage(image){
  const section = image.closest(".catalog-product-section");
  const item = section ? findItemById(section.dataset.productId) : null;
  if(!item) return null;
  const slides = mainSlides(item).filter((slide) => !slide.empty);
  const activeSlot = image.closest(".product-main-media")?.dataset.activeSlot || "principal";
  const index = Math.max(0, slides.findIndex((slide) => slide.slot === activeSlot));
  const items = slides.map((slide) => ({ src: slide.rawSrc, alt: slide.alt, preview: slide.src }));
  if(items[index]) items[index] = { src: image.dataset.originalSrc, alt: image.alt, preview: image.currentSrc || image.src };
  return { items, index };
}

function zoomGalleryForEventImage(image){
  const section = image.closest(".catalog-product-section");
  const item = section ? findItemById(section.dataset.productId) : null;
  if(!item) return null;
  const events = item.events.filter((event) => event.img);
  const index = Math.min(events.length - 1, Number(image.dataset.eventIndex || 0));
  const items = events.map((event) => ({ src: event.img, alt: event.label, preview: otimizarFoto(event.img, IMG_WIDTH.hero, IMG_QUALITY_HERO) }));
  if(items[index]) items[index] = { src: image.dataset.originalSrc, alt: image.alt, preview: image.currentSrc || image.src };
  return { items, index };
}

function photoZoomBy(delta){
  photoZoom.scale = Math.min(PHOTO_ZOOM_MAX, Math.max(PHOTO_ZOOM_MIN, photoZoom.scale + delta));
  // Volta pro centro ao encolher até o mínimo — sem isso, dar zoom de
  // novo depois de já ter arrastado começaria descentralizado.
  if(photoZoom.scale === PHOTO_ZOOM_MIN){ photoZoom.x = 0; photoZoom.y = 0; }
  applyPhotoZoomTransform();
}

function bindPhotoZoom(){
  const dialog = $("catalogPhotoZoomDialog");
  const stage = $("catalogPhotoZoomStage");
  if(!dialog || !stage) return;
  $("catalogPhotoZoomClose")?.addEventListener("click", () => dialog.close());
  // Escape já fecha um <dialog> aberto via showModal() sozinho (nativo do
  // navegador) — só precisamos resetar o zoom/posição pra próxima vez que
  // abrir, não importa como foi fechado (botão, Escape, clique fora).
  dialog.addEventListener("close", () => { resetPhotoZoom(); clearPhotoZoomImage(); photoZoomGallery = null; renderPhotoZoomNav(); });
  // Passar de foto: setas do teclado, botões e arrastar pro lado (só sem zoom — com zoom, arrastar é mover a foto).
  $("catalogPhotoZoomPrev")?.addEventListener("click", () => stepPhotoZoom(-1));
  $("catalogPhotoZoomNext")?.addEventListener("click", () => stepPhotoZoom(1));
  dialog.addEventListener("keydown", (event) => {
    if(!photoZoomGallery || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    event.preventDefault();
    stepPhotoZoom(event.key === "ArrowRight" ? 1 : -1);
  });
  dialog.querySelector("[data-photo-zoom-in]")?.addEventListener("click", () => photoZoomBy(PHOTO_ZOOM_STEP));
  dialog.querySelector("[data-photo-zoom-out]")?.addEventListener("click", () => photoZoomBy(-PHOTO_ZOOM_STEP));
  dialog.querySelector("[data-photo-zoom-reset]")?.addEventListener("click", resetPhotoZoom);
  stage.addEventListener("wheel", (event) => {
    event.preventDefault();
    photoZoomBy(event.deltaY < 0 ? PHOTO_ZOOM_STEP : -PHOTO_ZOOM_STEP);
  }, { passive: false });
  stage.addEventListener("pointerdown", (event) => {
    photoZoom.dragging = true;
    photoZoom.startX = event.clientX;
    photoZoom.startY = event.clientY;
    photoZoom.originX = photoZoom.x;
    photoZoom.originY = photoZoom.y;
    stage.classList.add("is-dragging");
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener("pointermove", (event) => {
    if(!photoZoom.dragging) return;
    photoZoom.x = photoZoom.originX + (event.clientX - photoZoom.startX);
    photoZoom.y = photoZoom.originY + (event.clientY - photoZoom.startY);
    applyPhotoZoomTransform();
  });
  const endPhotoZoomDrag = (event) => {
    if(!photoZoom.dragging) return;
    photoZoom.dragging = false;
    stage.classList.remove("is-dragging");
    try{ stage.releasePointerCapture(event.pointerId); }catch{ /* já liberado */ }
    // Arrastar pro lado (sem zoom) passa pra próxima/anterior — o gesto natural no celular.
    const dx = event.clientX - photoZoom.startX;
    const dy = event.clientY - photoZoom.startY;
    if(event.type === "pointerup" && photoZoomGallery && photoZoom.scale === PHOTO_ZOOM_MIN && Math.abs(dx) >= PHOTO_SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5){
      stepPhotoZoom(dx < 0 ? 1 : -1);
    }
  };
  stage.addEventListener("pointerup", endPhotoZoomDrag);
  stage.addEventListener("pointercancel", endPhotoZoomDrag);
}

// A Biblioteca (catalogo-biblioteca.mjs) é um módulo self-contido que não
// importa este arquivo — mesmo padrão de window.catalogNotify: o visualizador
// de foto em tela cheia fica aqui e ela o chama por esta ponte. Recebe a URL
// CRUA da foto (openPhotoZoom pede a versão grande ao Storage).
window.catalogOpenPhotoZoom = openPhotoZoom;

// Edição de fotos do item, DIRETO no layout real do catálogo (pedido
// explícito do usuário, depois de rejeitar uma primeira versão em modal:
// "não quero que abra um modal... quero que a pessoa adicione no próprio
// html, assim ele pode ajustar, aproximar, chegar pro lado" — a pessoa
// vê exatamente como a foto vai ficar publicada enquanto ajusta, sem
// popup). Equipe interna pode trocar TODAS as fotos que aparecem no
// catálogo (principal, Detalhes, Ambientadas) e a capa da categoria, sem
// sair da visualização imersiva — e o que muda aqui é o MESMO dado do
// Cadastro de Itens (itens.foto_url, itens_fotos, itens.capa_categoria),
// não uma cópia à parte. Mesmo bucket/convenção de caminho do Cadastro
// de Itens (Modulos/Estoque/CadastroItens/itens.foto.mjs) —
// reimplementado aqui de propósito, não importado, porque aquele arquivo
// é todo acoplado ao DOM específico de item-detalhes.html; aqui o upload
// é instantâneo por foto, mesmo padrão já usado pra Biblioteca/Portal.
const ITEM_PHOTO_SLOTS_CONFIG = {
  detalhe_01: { tipo: "detalhe", titulo: "Detalhe 01", ordem: 1, arquivo: "detalhe-01", label: "Detalhe 1" },
  detalhe_02: { tipo: "detalhe", titulo: "Detalhe 02", ordem: 2, arquivo: "detalhe-02", label: "Detalhe 2" },
  galeria_01: { tipo: "galeria", titulo: "Galeria 01", ordem: 1, arquivo: "galeria-01", label: "Ambientada 1" },
  galeria_02: { tipo: "galeria", titulo: "Galeria 02", ordem: 2, arquivo: "galeria-02", label: "Ambientada 2" },
  galeria_03: { tipo: "galeria", titulo: "Galeria 03", ordem: 3, arquivo: "galeria-03", label: "Ambientada 3" },
};

function normalizarMimeItemFoto(mime){
  return ["image/png", "image/webp", "image/jpeg"].includes(mime) ? mime : "image/png";
}
function extensaoItemFoto(mime){
  return ({ "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" })[normalizarMimeItemFoto(mime)];
}

async function arquivoOriginalDaSessao(file){
  if(!cropSession?.fonteOriginal) return cropSession?.blob || file;
  const response = await fetch(cropSession.fonteOriginal);
  if(!response.ok) throw new Error('Nao foi possivel preservar a foto original. Tente novamente.');
  return response.blob();
}

async function trocarFotoPrincipal(item, file){
  if(modoPedido) throw new Error('Edite o acervo pela area do catalogo.');
  const empresaId = state.catalogSession.empresa_id;
  const salvo = await globalThis.AcervoImagens.salvar(supabase.storage.from('itens'), empresaId+'/'+item.id+'/principal', await arquivoOriginalDaSessao(file), file);
  const url = salvo.url;
  const { error: updateError } = await supabase.from("itens").update({ foto_url: url }).eq("id", item.id);
  if(updateError) throw updateError;
  item.photo = url;
  item.variantGroup?.forEach((variante) => { if(String(variante.id) === String(item.id)) variante.photo = url; });
}

async function trocarFotoSlot(item, slot, file){
  if(modoPedido) throw new Error('Edite o acervo pela area do catalogo.');
  const config = ITEM_PHOTO_SLOTS_CONFIG[slot];
  const empresaId = state.catalogSession.empresa_id;
  const mime = file.type;
  const lista = config.tipo === 'detalhe' ? item.details : item.events;
  const salvo = await globalThis.AcervoImagens.salvar(supabase.storage.from('itens'), empresaId+'/'+item.id+'/geral/'+config.arquivo, await arquivoOriginalDaSessao(file), file);
  const {path,url} = salvo;
  const { error: deleteError } = await supabase.from("itens_fotos").delete().eq("item_id", item.id).eq("slot", slot).is("cliente_id", null);
  if(deleteError) throw deleteError;
  const { error: insertError } = await supabase.from("itens_fotos").insert({
    empresa_id: empresaId, item_id: item.id, slot, tipo: config.tipo, titulo: config.titulo, ordem: config.ordem,
    path, url, mime_type: mime, tamanho_bytes: file.size, cliente_id: null,
  });
  if(insertError) throw insertError;
  const entry = { img: url, label: config.titulo, slot, path };
  const index = lista.findIndex((foto) => foto.slot === slot);
  if(index >= 0) lista[index] = entry; else lista.push(entry);
}

async function removerFotoSlot(item, slot){
  if(modoPedido) throw new Error('Edite o acervo pela area do catalogo.');
  const config = ITEM_PHOTO_SLOTS_CONFIG[slot];
  const lista = config.tipo === "detalhe" ? item.details : item.events;
  const existente = lista.find((foto) => foto.slot === slot);
  const { error: deleteError } = await supabase.from("itens_fotos").delete().eq("item_id", item.id).eq("slot", slot).is("cliente_id", null);
  if(deleteError) throw deleteError;
  if(existente?.path) await supabase.storage.from("itens").remove([existente.path]);
  const index = lista.findIndex((foto) => foto.slot === slot);
  if(index >= 0) lista.splice(index, 1);
}

// Só um item por categoria pode ser capa por vez — desmarca qualquer
// outro que já estivesse marcado antes de marcar o atual (o cadastro
// manual, em item-detalhes.html, não faz essa exclusão sozinho; ver
// "Não impede" na seção de capa por categoria no CLAUDE.md).
async function alternarCapaCategoria(item){
  if(modoPedido) throw new Error('Edite o acervo pela area do catalogo.');
  const empresaId = state.catalogSession.empresa_id;
  const novoValor = !item.capaCategoria;
  if(novoValor){
    const irmaos = state.items.filter((outro) => outro.cat === item.cat && String(outro.id) !== String(item.id) && outro.capaCategoria);
    for(const irmao of irmaos){
      const { error } = await supabase.from("itens").update({ capa_categoria: false }).eq("id", irmao.id);
      if(error) throw error;
      irmao.capaCategoria = false;
    }
  }
  const { error } = await supabase.from("itens").update({ capa_categoria: novoValor }).eq("id", item.id);
  if(error) throw error;
  item.capaCategoria = novoValor;
  item.variantGroup?.forEach((variante) => { if(String(variante.id) === String(item.id)) variante.capaCategoria = novoValor; });
}

// Reaplica o item na seção imersiva já aberta (se o usuário estiver
// olhando pra ele) — reaproveita applyVariant() tal qual, mesmo sem estar
// trocando de variante de verdade: ela só atualiza o que realmente mudou,
// então chamar de novo com o MESMO item é seguro e pega as mutações que
// as funções de troca de foto acima já fizeram direto no objeto.
// `preserveSlot:true` mantém o carrossel no MESMO slide que estava (ex.:
// editou a foto de Detalhe 1 e aplicou — continua vendo o Detalhe 1
// atualizado, em vez de voltar pra principal); uma troca de variante de
// cor de verdade (clique numa amostra) não pede isso, sempre volta pra
// principal — ver applyVariant().
function refreshOpenSection(item){
  const section = document.querySelector(`.catalog-product-section[data-product-id="${CSS.escape(String(item.id))}"]`);
  if(section) applyVariant(section, item, { preserveSlot: true });
}

async function handleCapaToggleClick(item, button){
  button.disabled = true;
  try{
    await alternarCapaCategoria(item);
    button.outerHTML = capaToggleMarkup(item);
    notify({ title: item.capaCategoria ? "Definida como capa" : "Capa removida", message: item.name, duration: 4000 });
  }catch(error){
    console.error("Erro ao definir capa da categoria:", error);
    notify({ title: "Não foi possível salvar", message: "Tente novamente.", status: "error" });
    button.disabled = false;
  }
}

// ============================================================
// Edição inline das fotos (pedido explícito do usuário: "não quero que
// abra um modal... quero que a pessoa adicione no próprio html, assim
// ele pode ajustar, aproximar, chegar pro lado" — a pessoa ajusta a foto
// vendo exatamente como vai ficar publicada, sem popup). Uma sessão de
// cada vez (`cropSession`), sempre ANCORADA no contêiner real da página
// (`.product-main-media` ou `.product-event-panel`) — esses elementos
// NUNCA têm o conteúdo original destruído: a UI de ajuste entra como um
// `<div class="catalog-inline-crop-overlay">` adicional por cima, com os
// filhos originais só escondidos (`.catalog-inline-crop-hide`) enquanto
// dura a sessão. Cancelar = remover o overlay e reexibir os filhos
// originais, sem tocar no banco. Aplicar = gerar o blob final (mesmo
// cálculo de itens_gerarImagemFinal() em itens.foto.mjs, só que usando o
// tamanho REAL do contêiner — a "moldura" — em vez da caixa de prévia
// fixa de 240×240 daquele arquivo), subir com trocarFotoPrincipal/
// trocarFotoSlot e então remover o overlay + refreshOpenSection() pra
// mostrar o resultado de verdade.
//
// Detalhe (`detalhe_01`/`detalhe_02`) usa a MESMA moldura da principal
// (`.product-main-media`) desde que os detalhes passaram a ser mais um
// slide do carrossel da foto principal, em vez de um card próprio
// embaixo (ver mainSlides()/renderMainSlide() acima — pedido explícito
// do usuário: "quero que a pessoa veja os detalhes no mesmo lugar da
// foto principal").
// ============================================================

let cropSession = null;

function cropFrameForSlot(section, slot){
  if(slot === "principal" || slot.startsWith("detalhe")) return section.querySelector(".product-main-media");
  return section.querySelector(".product-event-panel");
}

function cropClampScale(value){
  return Math.min(5, Math.max(0.3, value));
}

function applyCropTransform(){
  const img = cropSession?.placeholder.querySelector(".catalog-inline-crop-img");
  if(!img) return;
  img.style.transform = `translate(${cropSession.x}px, ${cropSession.y}px) scale(${cropSession.scale})`;
}

function cropZoom(direction){
  if(!cropSession || !cropSession.blob) return;
  cropSession.scale = cropClampScale(cropSession.scale + direction * 0.15);
  applyCropTransform();
}

function cropPointerMove(event){
  if(!cropSession?.dragging || event.pointerId !== cropSession.pointerId) return;
  cropSession.x = cropSession.startX + (event.clientX - cropSession.startPointerX);
  cropSession.y = cropSession.startY + (event.clientY - cropSession.startPointerY);
  applyCropTransform();
}

function cropPointerUp(event){
  if(!cropSession || event.pointerId !== cropSession.pointerId) return;
  cropSession.dragging = false;
  const img = event.currentTarget;
  img.removeEventListener("pointermove", cropPointerMove);
  img.removeEventListener("pointerup", cropPointerUp);
  img.removeEventListener("pointercancel", cropPointerUp);
}

function cropPointerDown(event){
  if(!cropSession) return;
  const img = event.currentTarget;
  img.setPointerCapture(event.pointerId);
  cropSession.dragging = true;
  cropSession.pointerId = event.pointerId;
  cropSession.startPointerX = event.clientX;
  cropSession.startPointerY = event.clientY;
  cropSession.startX = cropSession.x;
  cropSession.startY = cropSession.y;
  img.addEventListener("pointermove", cropPointerMove);
  img.addEventListener("pointerup", cropPointerUp);
  img.addEventListener("pointercancel", cropPointerUp);
  event.preventDefault();
}

function cropWheel(event){
  if(!cropSession || !cropSession.blob) return;
  event.preventDefault();
  cropSession.scale = cropClampScale(cropSession.scale - event.deltaY * 0.0015);
  applyCropTransform();
}

// Centraliza a imagem "em contain" dentro da moldura real (mesma relação
// Math.min(...) que o cálculo final do blob usa) — o transform de
// arrastar/zoom aplica POR CIMA desse tamanho-base, nunca substituindo.
function positionCropImage(){
  const img = cropSession?.placeholder.querySelector(".catalog-inline-crop-img");
  if(!img) return;
  const rect = cropSession.frame.getBoundingClientRect();
  const baseRatio = Math.min(rect.width / cropSession.naturalW, rect.height / cropSession.naturalH);
  const width = cropSession.naturalW * baseRatio;
  const height = cropSession.naturalH * baseRatio;
  img.style.width = `${width}px`;
  img.style.height = `${height}px`;
  img.style.marginLeft = `${-width / 2}px`;
  img.style.marginTop = `${-height / 2}px`;
  applyCropTransform();
  img.addEventListener("pointerdown", cropPointerDown);
  img.addEventListener("wheel", cropWheel, { passive: false });
}

function renderCropWorkspace(){
  const { placeholder, blob, slot } = cropSession;
  if(cropSession.objectUrl) URL.revokeObjectURL(cropSession.objectUrl);
  cropSession.objectUrl = URL.createObjectURL(blob);
  // Remover só faz sentido pra Detalhe/Ambientada — a foto principal do
  // item e a foto única do Portal não têm como ficar vazias (sempre
  // existe alguma, nem que seja o placeholder).
  const podeRemover = slot !== "principal" && !cropSession.gatewayKey && cropSession.hadExistingPhoto;
  placeholder.innerHTML = `<img class="catalog-inline-crop-img" src="${cropSession.objectUrl}" alt="Ajustar foto" draggable="false">
    <div class="catalog-inline-crop-toolbar">
      <label title="Trocar arquivo">🖼<input type="file" accept="image/png,image/jpeg,image/webp" data-crop-swap></label>
      <button type="button" data-crop-zoom-out aria-label="Diminuir zoom">−</button>
      <button type="button" data-crop-zoom-in aria-label="Aumentar zoom">+</button>
      ${podeRemover ? `<button type="button" data-crop-remove aria-label="Remover foto">🗑</button>` : ""}
      <button type="button" data-crop-cancel aria-label="Cancelar">✕</button>
      <button type="button" data-crop-apply aria-label="Aplicar">✓</button>
    </div>`;
  positionCropImage();
}

async function setCropSource(blobOrFile){
  cropSession.fonteOriginal = null;
  const bitmap = await createImageBitmap(blobOrFile);
  cropSession.blob = blobOrFile;
  cropSession.naturalW = bitmap.width;
  cropSession.naturalH = bitmap.height;
  cropSession.scale = 1;
  cropSession.x = 0;
  cropSession.y = 0;
  bitmap.close?.();
  renderCropWorkspace();
}

// Carrega a foto atual (Carregando… -> setCropSource) ou, sem foto
// nenhuma ainda, mostra "+ Escolher foto" e já abre o seletor de arquivo
// na hora (compartilhado entre startInlineEdit/startInlineEditForGateway
// — mesma lógica, só muda de onde vem existenteUrl/frame).
async function loadCropSourceOrEmptyPicker(existenteUrl, placeholder){
  if(existenteUrl){
    placeholder.innerHTML = `<div class="catalog-inline-crop-loading">Carregando…</div>`;
    try{
      const response = await fetch(existenteUrl);
      if(!response.ok) throw new Error(`status ${response.status}`);
      await setCropSource(await response.blob());
      const fonte = globalThis.AcervoImagens.fonte(existenteUrl);
      if(fonte !== existenteUrl) cropSession.fonteOriginal = fonte;
    }catch(error){
      console.error("Não foi possível carregar a foto atual pra ajustar:", error);
      placeholder.innerHTML = `<div class="catalog-inline-crop-error"><span>Não foi possível carregar essa foto.</span><button type="button" data-crop-cancel>Fechar</button></div>`;
    }
  }else{
    placeholder.innerHTML = `<label class="catalog-inline-crop-pick"><span>+ Escolher foto</span><input type="file" accept="image/png,image/jpeg,image/webp" data-crop-swap></label>
      <button type="button" class="catalog-inline-crop-empty-cancel" data-crop-cancel aria-label="Cancelar">✕</button>`;
    // Abre o seletor de arquivo do sistema na hora, sem exigir um segundo
    // clique em "+ Escolher foto" (pedido explícito do usuário: "hoje eu
    // estou tendo que colocar duas vezes"). Só funciona porque este
    // branch roda inteiro SÍNCRONO, sem nenhum await antes — ainda dentro
    // do mesmo clique/tecla do usuário que abriu a sessão de ajuste;
    // navegadores exigem um gesto do usuário pra abrir esse seletor, um
    // .click() fora dessa cadeia seria ignorado silenciosamente.
    placeholder.querySelector("[data-crop-swap]")?.click();
  }
}

async function startInlineEdit(section, item, slot){
  if(!state.acessoInterno || modoPedido) return;
  if(cropSession) cancelInlineEdit();
  const frame = cropFrameForSlot(section, slot);
  if(!frame) return;

  const placeholder = document.createElement("div");
  placeholder.className = "catalog-inline-crop-overlay";
  Array.from(frame.children).forEach((child) => child.classList.add("catalog-inline-crop-hide"));
  // Rede de segurança: SE algum dia um frame voltar a ser, ele mesmo, o
  // gatilho com [data-inline-edit] (em vez de um filho/badge separado —
  // era o caso do antigo detail-thumb vazio, removido junto com a
  // galeria de Detalhes própria, ver mainSlides() acima), um clique em
  // qualquer botão da barra de ferramentas (aninhada dentro desse mesmo
  // elemento) seria capturado de novo pelo cheque de [data-inline-edit]
  // em bindInteractions() (que roda ANTES do cheque de [data-crop-*]),
  // reabrindo a sessão em vez de aplicar/cancelar. Hoje nenhum frame
  // (.product-main-media/.product-event-panel) carrega esse atributo
  // diretamente — só filhos (badge/pontinhos) — então isso nunca
  // dispara na prática, mas não custa manter a proteção.
  const frameInlineEditSlot = frame.dataset.inlineEdit || null;
  if(frameInlineEditSlot) frame.removeAttribute("data-inline-edit");
  frame.appendChild(placeholder);
  frame.classList.add("is-cropping");
  const isPrincipal = slot === "principal";
  const config = isPrincipal ? null : ITEM_PHOTO_SLOTS_CONFIG[slot];
  const existenteUrl = isPrincipal
    ? (item.photo && item.photo !== FOTO_PLACEHOLDER ? item.photo : null)
    : (config.tipo === "detalhe" ? item.details : item.events).find((foto) => foto.slot === slot)?.img;

  cropSession = { section, item, slot, frame, placeholder, frameInlineEditSlot, scale: 1, x: 0, y: 0, naturalW: 0, naturalH: 0, blob: null, objectUrl: null, dragging: false, hadExistingPhoto: Boolean(existenteUrl) };
  await loadCropSourceOrEmptyPicker(existenteUrl, placeholder);
}

// Mesmo sistema de ajuste (arrastar/zoom) das fotos do item, aplicado à
// foto única do Portal — pedido explícito do usuário, depois do Portal
// virar uma foto só cobrindo a tela: "o ícone de mover, ajustar a foto
// não está aparecendo também" (esperava o mesmo recurso que já existe
// pras fotos do item). `cropSession` ganha um campo `gatewayKey` em vez
// de `item`/`slot`/`section` — todo o resto do sistema (arrastar, zoom,
// gerar o blob final, cancelar) já era genérico o bastante pra não
// precisar de nenhuma mudança; só `applyInlineEdit()`/`renderCropWorkspace()`
// precisam saber diferenciar os dois casos (ver abaixo). Frame = o
// próprio `.catalog-gateway` (mesma caixa que a foto real ocupa,
// `object-fit:cover` — ajustar aqui mostra exatamente o que vai
// aparecer publicado, mesmo raciocínio "sem popup" de sempre).
async function startInlineEditForGateway(chave){
  if(!state.acessoInterno || modoPedido) return;
  if(cropSession) cancelInlineEdit();
  const frame = document.querySelector(".catalog-gateway");
  if(!frame) return;

  const placeholder = document.createElement("div");
  placeholder.className = "catalog-inline-crop-overlay";
  Array.from(frame.children).forEach((child) => child.classList.add("catalog-inline-crop-hide"));
  frame.appendChild(placeholder);
  frame.classList.add("is-cropping");
  const existenteUrl = state.gatewayCapas[chave] && state.gatewayCapas[chave] !== FOTO_PLACEHOLDER ? state.gatewayCapas[chave] : null;

  cropSession = { gatewayKey: chave, frame, placeholder, frameInlineEditSlot: null, scale: 1, x: 0, y: 0, naturalW: 0, naturalH: 0, blob: null, objectUrl: null, dragging: false, hadExistingPhoto: Boolean(existenteUrl) };
  await loadCropSourceOrEmptyPicker(existenteUrl, placeholder);
}

function cancelInlineEdit(){
  if(!cropSession) return;
  const { frame, placeholder, objectUrl, frameInlineEditSlot } = cropSession;
  placeholder.remove();
  frame.classList.remove("is-cropping");
  Array.from(frame.children).forEach((child) => child.classList.remove("catalog-inline-crop-hide"));
  if(frameInlineEditSlot) frame.setAttribute("data-inline-edit", frameInlineEditSlot);
  if(objectUrl) URL.revokeObjectURL(objectUrl);
  cropSession = null;
}

// O original e enviado sem alteracao; somente um enquadramento explicito gera copia.
async function cropSessionBlob(){
  const { frame, blob, naturalW, naturalH, scale, x, y } = cropSession;
  if(scale===1 && x===0 && y===0) return blob;
  const rect = frame.getBoundingClientRect();
  let outputScale = Math.max(naturalW / rect.width, naturalH / rect.height, 1);
  let width = Math.max(1, Math.round(rect.width * outputScale));
  let height = Math.max(1, Math.round(rect.height * outputScale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
// Fundo branco apenas na copia enquadrada.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  const bitmap = await createImageBitmap(blob);
  const baseRatio = Math.min(width / bitmap.width, height / bitmap.height);
  const ratio = baseRatio * scale;
  const imgWidth = bitmap.width * ratio;
  const imgHeight = bitmap.height * ratio;
  const drawX = (width - imgWidth) / 2 + x * outputScale;
  const drawY = (height - imgHeight) / 2 + y * outputScale;
  ctx.drawImage(bitmap, drawX, drawY, imgWidth, imgHeight);
  bitmap.close?.();
  // O enquadramento e sem perdas e nao substitui o arquivo original.
  return new Promise((resolve) => canvas.toBlob((result) => resolve(result), 'image/png'));
}

async function applyInlineEdit(){
  if(!cropSession || !cropSession.blob) return;
  const { item, slot, gatewayKey } = cropSession;
  const toolbar = cropSession.placeholder.querySelector(".catalog-inline-crop-toolbar");
  toolbar?.querySelectorAll("button").forEach((button) => { button.disabled = true; });
  try{
    const blob = await cropSessionBlob();
    if(!blob) throw new Error("Canvas não gerou a imagem final.");
    // Sem ajustes, envia o mesmo arquivo selecionado; o recorte e uma copia.
    const file = blob;
    if(gatewayKey){
      // trocarCapaGateway() já mostra seu próprio notify() de erro (e,
      // em caso de sucesso, já re-renderiza o Portal via renderGateway()
      // — o que substitui #catalogGrid inteiro, derrubando o overlay de
      // crop junto; por isso NÃO chama cancelInlineEdit() nesse caminho,
      // ele operaria em nós já desconectados do documento). Falha =
      // sessão continua aberta, botões reabilitados, pra tentar de novo.
      const ok = await trocarCapaGateway(gatewayKey, file);
      if(!ok){ toolbar?.querySelectorAll("button").forEach((button) => { button.disabled = false; }); return; }
      cropSession = null;
      return;
    }
    if(slot === "principal") await trocarFotoPrincipal(item, file);
    else await trocarFotoSlot(item, slot, file);
    cancelInlineEdit();
    refreshOpenSection(item);
    notify({ title: "Foto atualizada", message: item.name, duration: 4000 });
  }catch(error){
    console.error("Erro ao salvar foto:", error);
    notify({ title: "Não foi possível salvar essa foto", message: "Tente novamente.", status: "error" });
    toolbar?.querySelectorAll("button").forEach((button) => { button.disabled = false; });
  }
}

async function removeCropSlot(){
  if(!cropSession || cropSession.slot === "principal" || cropSession.gatewayKey) return;
  const { item, slot } = cropSession;
  const toolbar = cropSession.placeholder.querySelector(".catalog-inline-crop-toolbar");
  toolbar?.querySelectorAll("button").forEach((button) => { button.disabled = true; });
  try{
    await removerFotoSlot(item, slot);
    cancelInlineEdit();
    refreshOpenSection(item);
    notify({ title: "Foto removida", message: item.name, duration: 4000 });
  }catch(error){
    console.error("Erro ao remover foto do item:", error);
    notify({ title: "Não foi possível remover essa foto", message: "Tente novamente.", status: "error" });
    toolbar?.querySelectorAll("button").forEach((button) => { button.disabled = false; });
  }
}

// Cache/loader de assets .glb — pedido pra REMOVER o modelo 3D por item
// desta tela (ver comentário em mainSlides()) não mexeu nisso aqui:
// window.catalogLoadModelAsset é reaproveitado pelo Módulo 3D
// (catalogo-studio3d.mjs, que continua existindo normalmente) pra buscar
// e cachear modelos sem baixar de novo — infraestrutura COMPARTILHADA,
// não exclusiva da prévia 3D por item que foi removida.
const modelAssetCache = new Map();
const MAX_MODEL_ASSETS_IN_MEMORY = 4;

function notifyAssetProgress(entry, progress){
  entry.listeners.forEach((listener) => listener(progress));
}

function trimModelAssetCache(currentUrl){
  if(modelAssetCache.size <= MAX_MODEL_ASSETS_IN_MEMORY) return;
  for(const [url, entry] of modelAssetCache){
    if(url === currentUrl || !entry.objectUrl) continue;
    URL.revokeObjectURL(entry.objectUrl);
    modelAssetCache.delete(url);
    if(modelAssetCache.size <= MAX_MODEL_ASSETS_IN_MEMORY) break;
  }
}

function loadModelAsset(url, onProgress){
  const key = String(url || "");
  let entry = modelAssetCache.get(key);
  if(entry){
    if(entry.objectUrl) onProgress?.(1);
    else if(onProgress) entry.listeners.add(onProgress);
    return entry.promise;
  }
  entry = { listeners: new Set(onProgress ? [onProgress] : []), objectUrl: "", promise: null };
  entry.promise = fetch(key, { cache: "force-cache", credentials: "omit" }).then(async (response) => {
    if(!response.ok) throw new Error(`Falha ao baixar o modelo (${response.status}).`);
    const total = Number(response.headers.get("content-length")) || 0;
    let blob;
    if(response.body && total > 0){
      const reader = response.body.getReader();
      const chunks = [];
      let loaded = 0;
      while(true){
        const { done, value } = await reader.read();
        if(done) break;
        chunks.push(value);
        loaded += value.byteLength;
        notifyAssetProgress(entry, loaded / total);
      }
      blob = new Blob(chunks, { type: response.headers.get("content-type") || "model/gltf-binary" });
    }else{
      blob = await response.blob();
    }
    entry.objectUrl = URL.createObjectURL(blob);
    notifyAssetProgress(entry, 1);
    entry.listeners.clear();
    trimModelAssetCache(key);
    return entry.objectUrl;
  }).catch((error) => {
    modelAssetCache.delete(key);
    throw error;
  });
  modelAssetCache.set(key, entry);
  return entry.promise;
}

window.catalogLoadModelAsset = loadModelAsset;
window.addEventListener("pagehide", () => {
  modelAssetCache.forEach((entry) => { if(entry.objectUrl) URL.revokeObjectURL(entry.objectUrl); });
  modelAssetCache.clear();
}, { once: true });

// Troca de variante (clique numa miniatura de cor): atualiza no lugar só
// as partes que podem mudar entre variantes do mesmo grupo (foto, texto
// complementar, specs, card de personalização, foto de evento) —
// nome/medida ficam intactos de propósito, já que são justamente o que
// garante que as variantes pertencem ao mesmo grupo (ver chaveVariante).
// `options.preserveSlot` (usado por refreshOpenSection, nunca por uma
// troca de cor de verdade): mantém o carrossel no slide que já estava
// em vez de voltar pra principal — ver comentário em refreshOpenSection.
function applyVariant(section, variant, options = {}){
  const price = section.querySelector(".catalog-rental-price");
  if(price) price.outerHTML = rentalPriceMarkup(variant, true);
  section.dataset.productId = String(variant.id);
  section.id = `produto-${variant.id}`;

  const media = section.querySelector(".product-main-media");
  if(media){
    const slot = options.preserveSlot ? (media.dataset.activeSlot || "principal") : "principal";
    renderMainSlide(section, variant, slot);
    const nav = mainCarouselMarkup(variant);
    media.querySelectorAll(".product-main-nav, .product-main-dots").forEach((el) => el.remove());
    media.querySelector(".product-main-image")?.insertAdjacentHTML("afterend", nav);
    media.querySelectorAll(".product-main-dot").forEach((dot, i) => dot.classList.toggle("is-active", i === mainSlides(variant).findIndex((s) => s.slot === slot)));
  }

  section.querySelector(".product-specs")?.remove();
  const bespokeCard = section.querySelector(".product-bespoke-icon");
  const specsHtml = specsPanel(variant);
  if(specsHtml){
    // .product-variants-row (os círculos de cor) mudou de lugar — agora
    // mora dentro de .product-title-row, embaixo do nome (pedido
    // explícito do usuário), não é mais irmã das specs. Âncora de
    // inserção passou a ser o botão de capa (próximo irmão fixo depois
    // das specs); sem ele (decorador externo), cai pro fim de
    // .product-rule, que SEMPRE existe, garantindo que as specs nunca
    // fiquem sem lugar pra entrar.
    const anchor = section.querySelector("[data-capa-toggle]") || section.querySelector(".product-copy > .catalog-rental-price");
    if(anchor) anchor.insertAdjacentHTML("beforebegin", specsHtml);
    else section.querySelector(".product-rule")?.insertAdjacentHTML("afterend", specsHtml);
  }

  if(bespokeCard){
    atualizarBotaoPersonalizar(bespokeCard, variant);
  }

  const eventPanel = section.querySelector(".product-event-panel");
  if(eventPanel) eventPanel.innerHTML = eventPanelMarkup(variant);

  const capaButton = section.querySelector("[data-capa-toggle]");
  if(capaButton) capaButton.outerHTML = capaToggleMarkup(variant);
  atualizarBotoesProjeto(section);

  section.querySelectorAll(".product-variant-swatch").forEach((button) => {
    button.classList.toggle("active", button.dataset.variantId === String(variant.id));
  });
}

// Troca a foto ambientada de uma seção pra anterior (direction -1) ou próxima (+1), com o mesmo fundido de
// sempre. Serve à troca automática (rotateActiveEvent) e às setas do painel (manual). Um clique manual
// durante uma troca em andamento NÃO se perde: guarda o último e roda quando a troca termina.
function stepEvent(section, direction, { manual = false } = {}){
  const item = findItemById(section.dataset.productId);
  const panel = section.querySelector(".product-event-panel");
  const image = panel?.querySelector(".product-event-image:not(.product-event-image-next)");
  if(!image || !item || item.events.length < 2) return;
  if(panel.dataset.transitioning === "true"){
    if(manual) panel._pendingEventStep = direction;
    return;
  }

  const total = item.events.length;
  const nextIndex = (Number(image.dataset.eventIndex || 0) + direction + total) % total;
  const nextEvent = item.events[nextIndex];
  panel.dataset.transitioning = "true";

  const nextImage = new Image();
  nextImage.className = "product-event-image product-event-image-next";
  nextImage.alt = nextEvent.label;
  nextImage.dataset.originalSrc = nextEvent.img;
  nextImage.decoding = "async";
  nextImage.onload = () => {
    panel.appendChild(nextImage);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        image.classList.add("is-leaving");
        nextImage.classList.add("is-visible");
      });
    });
    window.setTimeout(() => {
      /*
       * A camada já decodificada passa a ser a imagem principal. Evita trocar
       * o src novamente e elimina o frame vazio que causava a piscada.
       */
      nextImage.dataset.eventIndex = String(nextIndex);
      nextImage.classList.remove("product-event-image-next", "is-visible");
      image.remove();
      delete panel.dataset.transitioning;
      const pending = panel._pendingEventStep;
      panel._pendingEventStep = 0;
      if(pending) stepEvent(section, pending, { manual: true });
    }, 900);
  };
  nextImage.onerror = () => {
    delete panel.dataset.transitioning;
  };
  nextImage.src = otimizarFoto(nextEvent.img, IMG_WIDTH.hero, IMG_QUALITY_HERO);
}

// Troca automática (a cada 10s, ver startEventRotation): só a seção que está na tela, e não com a troca pausada.
function rotateActiveEvent(){
  if(state.eventPaused) return;
  if(document.hidden || $("catalogGrid")?.classList.contains("hidden")) return;
  const section = state.activeSection;
  if(!section) return;
  stepEvent(section, 1);
}

function startEventRotation(){
  clearInterval(state.eventTimer);
  state.eventTimer = window.setInterval(rotateActiveEvent, 10000);
}

function setupScrollMotion(){
  state.motionCleanup?.();
  const sections=[...document.querySelectorAll('.catalog-product-section')];
  const nearby=new Set();
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  const mobile=matchMedia('(max-width: 767px)');
  let frame=0;
  let smoothScroll=window.scrollY;
  let lastTime=0;
  function update(time){
    frame=0;
    const header=document.querySelector('.catalog-header')?.getBoundingClientRect().height || 0;
    const target=window.scrollY;
    const elapsed=lastTime?Math.min(64,time-lastTime):16;
    lastTime=time;
    smoothScroll=preference.matches || mobile.matches ? target : smoothScroll+(target-smoothScroll)*(1-Math.exp(-elapsed/190));
    if(Math.abs(target-smoothScroll)<.1) smoothScroll=target;
    const snapshots=[...nearby].map(section=>({section,rect:section.getBoundingClientRect(),gap:parseFloat(getComputedStyle(section).marginBottom)||parseFloat(getComputedStyle(section.previousElementSibling || section).marginBottom)||0}));
    for(const {section,rect,gap} of snapshots){
      const stride=Math.max(1,rect.height+gap);
      const relativeTop=rect.top+target-smoothScroll-header;
      const distance=preference.matches || mobile.matches ? 0 : Math.min(1,Math.abs(relativeTop/stride));
      // Symmetric curve: outgoing and incoming items share the same visual rhythm.
      const fade=distance*distance*(3-2*distance);
      const direction=Math.sign(relativeTop);
      const travel=preference.matches || mobile.matches ? 0 : direction*fade;
      const amplitude=Math.min(180,innerWidth*.12);
      section.style.setProperty('--catalog-photo-x',(-travel*amplitude)+'px');
      section.style.setProperty('--catalog-copy-x',(-travel*amplitude*.65)+'px');
      section.style.setProperty('--catalog-event-x',(travel*amplitude)+'px');
      section.style.setProperty('--catalog-photo-opacity',String(1-fade));
      section.style.setProperty('--catalog-photo-scale',String(1-.035*fade));
      section.style.setProperty('--catalog-copy-opacity',String(1-.22*fade));
      section.style.setProperty('--catalog-event-opacity',String(1-fade));
      section.style.setProperty('--catalog-copy-y',((preference.matches || mobile.matches)?0:Math.max(-10,Math.min(10,relativeTop/stride*10)))+'px');
    }
    if(smoothScroll!==target) frame=requestAnimationFrame(update);
    else lastTime=0;
  }
  function schedule(){if(!frame) frame=requestAnimationFrame(update);}
  const observer=new IntersectionObserver(entries=>{
    entries.forEach(entry=>entry.isIntersecting?nearby.add(entry.target):nearby.delete(entry.target));
    schedule();
  },{rootMargin:'100% 0px',threshold:0});
  sections.forEach(section=>observer.observe(section));
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule);
  preference.addEventListener('change',schedule);
  mobile.addEventListener('change',schedule);
  state.motionCleanup=()=>{
    observer.disconnect();cancelAnimationFrame(frame);
    window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);
    preference.removeEventListener('change',schedule);mobile.removeEventListener('change',schedule);
  };
}

function setupObservers(){
  setupScrollMotion();
  // Recriado a cada troca de categoria (renderProducts substitui o
  // #catalogGrid inteiro) — desconecta os observers antigos antes, senão
  // ficam vazando, observando elementos que já não existem mais no DOM.
  state.sectionObserver?.disconnect();
  state.sectionObserver = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if(entry.isIntersecting){
      entry.target.classList.add("is-visible");
      state.activeSection = entry.target;
      syncNavigation();
    }else{
      entry.target.classList.remove("is-visible");
    }
  }), { rootMargin: "-10% 0px -35% 0px", threshold: .08 });
  document.querySelectorAll(".catalog-product-section").forEach((section) => state.sectionObserver.observe(section));
}

function renderGate(title, message, href, label){
  document.body.innerHTML = `<div class="catalog-gate"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(message)}</p><a class="catalog-gate-btn" href="${href}">${escapeHtml(label)}</a></div>`;
}

async function catalogRpc(name, params, attempts = 3){
  let lastError = null;
  for(let attempt = 1; attempt <= attempts; attempt++){
    try{
      const result = await supabase.rpc(name, params);
      if(!result.error || result.error?.code) return result;
      lastError = result.error;
    }catch(error){ lastError = error; }
    if(attempt < attempts) await new Promise(resolve => setTimeout(resolve, attempt * 650));
  }
  return { data: null, error: lastError || new Error("Falha de conexão") };
}

// Reconhece a equipe interna tanto pelo acesso de dentro do sistema
// (dashboard, sessionStorage.login_ok) quanto por um LOGIN DIRETO nesta
// mesma tela do catálogo, usando a própria conta do Supabase Auth (a
// MESMA de login.html) — pedido explícito do usuário: "ao invés de eu
// editar pelo sistema eu quero editar pelo catálogo mesmo... vou entrar
// com o meu login, e o catálogo vai reconhecer que o meu login pode
// fazer edições". Retorna o empresa_id se autorizado, ou null — nunca
// lança erro (decorador não tem sessão nenhuma do Supabase Auth, isso é
// esperado, não é falha). A autorização de verdade é sempre esta checagem
// (mesma que catalogo_carregar_interno já faz de novo no banco, via
// funcionario_pode(...,'comercial.catalogo.visualizar')) — o que roda
// aqui no cliente só decide se mostra UI de edição, nunca é a barreira
// real.
async function resolveAcessoInterno(){
  try{
    const { data: authData } = await supabase.auth.getUser();
    if(!authData?.user) return null;
    const empresaId = await getEmpresaAtualId();
    const { data: access, error: accessError } = await supabase.rpc("funcionario_contexto", { p_empresa_id: empresaId });
    if(accessError || !access?.ativo) return null;
    if(!access.administrador_legado){
      const { data: permissions, error } = await supabase.rpc("get_permissoes_usuario_resolvidas", { p_empresa_id: empresaId, p_usuario_id: authData.user.id });
      if(error || !permissions?.some((p) => p.chave === "comercial.catalogo.visualizar" && p.permitido)) return null;
    }
    return empresaId;
  }catch{
    return null;
  }
}

async function requireCatalogLogin(){
  const login = $("catalogLogin");
  const form = $("catalogLoginForm");
  const status = $("catalogLoginStatus");
  const savedToken = sessionStorage.getItem("catalogo_token");
  if(savedToken){
    const { data } = await catalogRpc("catalogo_validar_sessao", { p_token: savedToken });
    if(data?.valido){
      state.catalogSession = { token: savedToken, cliente_id: data.cliente_id, empresa_id: data.empresa_id, site_exclusivo: data.site_exclusivo === true };
      login.classList.add("hidden");
      return;
    }
    sessionStorage.removeItem("catalogo_token");
  }
  if (new URLSearchParams(location.search).get("site") === "modulo3d" && window.parent !== window) {
    window.parent.location.href = new URL("../../../site/entrar.html?volta=modulo-3d.html",location.href).href;
    throw new Error("Sessão do site expirada");
  }
  // O script anti-flash no <head> pode ter escondido esta tela achando
  // (pela sessionStorage) que a sessão ainda era válida — se chegou até
  // aqui é porque não era mais (token de decorador expirado, sessão da
  // equipe expirada/sem permissão). Sem isso, a tela ficava em branco:
  // nem o catálogo carregava (sem sessão) nem o login aparecia (ainda
  // escondido pelo script anti-flash).
  sessionStorage.removeItem("catalogo_acesso_interno_direto");
  if(sessionStorage.getItem("catalogo_visitante")){ entrarComoVisitante(); return; }
  login.classList.remove("hidden");
  // Veio de um bloco com cadeado ("Entrar com acesso exclusivo"): já abre no e-mail e senha.
  const abrirExclusivo = sessionStorage.getItem("catalogo_abrir_exclusivo");
  sessionStorage.removeItem("catalogo_abrir_exclusivo");
  login.classList.toggle("is-exclusivo", Boolean(abrirExclusivo));
  login.querySelector("[data-login-exclusivo]")?.setAttribute("aria-expanded", abrirExclusivo ? "true" : "false");
  // Peças do acervo ao redor do login (só enquanto ele está na tela). ?empresa=<id> no link escolhe a empresa quando houver
  // mais de uma com catálogo (ver catalogo_vitrine_login).
  const pararVitrine = iniciarVitrineLogin(supabase, { empresaId: new URLSearchParams(location.search).get("empresa") });
  await new Promise((resolve) => {
  // "Explorar o catálogo" entra como visitante; "Tenho acesso exclusivo" mostra e-mail e senha; "← Entrar sem acesso
  // exclusivo" volta.
  const exclusivo = login.querySelector("[data-login-exclusivo]");
  login.querySelector("[data-login-visitante]")?.addEventListener("click", () => {
    sessionStorage.setItem("catalogo_visitante", "1");
    entrarComoVisitante();
    resolve();
  });
  exclusivo?.addEventListener("click", () => {
    login.classList.add("is-exclusivo"); exclusivo.setAttribute("aria-expanded", "true");
    $("catalogLoginEmail")?.focus();
  });
  login.querySelector("[data-login-voltar]")?.addEventListener("click", () => {
    login.classList.remove("is-exclusivo"); exclusivo?.setAttribute("aria-expanded", "false");
    status.textContent = "";
    login.querySelector("[data-login-visitante]")?.focus();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button[type=submit]");
    button.disabled = true; status.textContent = "Verificando acesso...";
    const email = $("catalogLoginEmail").value.trim().toLowerCase();
    const senha = $("catalogLoginPassword").value;

    // 1) Decorador (fluxo de sempre): e-mail/senha configurados pela
    // equipe pra um cliente específico — ver catalogo_login() no banco.
    const { data, error } = await catalogRpc("catalogo_login", { p_email: email, p_senha: senha });
    if(!error && data?.token){
      state.catalogSession = data;
      sessionStorage.setItem("catalogo_token", data.token);
      form.reset(); login.classList.add("hidden"); button.disabled = false; resolve();
      return;
    }
    const networkFailure = error && /failed to fetch|network|fetch failed/i.test(String(error.message || error));
    if(networkFailure){
      button.disabled = false;
      status.textContent = "Não foi possível conectar ao servidor. Verifique a internet e tente novamente.";
      return;
    }

    // 2) Não bateu como decorador — tenta como a PRÓPRIA equipe, com a
    // MESMA conta usada em login.html (Supabase Auth de verdade, não um
    // token do catálogo). Credenciais erradas aqui só retornam erro, não
    // deixam nenhuma sessão pendurada.
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({ email, password: senha });
    if(!authError && authData?.user){
      // Verificação em duas etapas (out/2026): o código do WhatsApp vem antes de liberar a equipe
      let liberado = true;
      try { liberado = await window.EasyLoc2FA?.garantir({ supabase }) ?? true; } catch (e) { console.warn("[catálogo] 2FA indisponível", e); }
      if(!liberado){ await supabase.auth.signOut(); button.disabled = false; status.textContent = "Entrada cancelada."; return; }
      const empresaIdInterno = await resolveAcessoInterno();
      if(empresaIdInterno){
        state.catalogSession = { token: null, cliente_id: null, empresa_id: empresaIdInterno, interno: true };
        state.company = await carregarEmpresa();
        sessionStorage.setItem("catalogo_acesso_interno_direto", "1");
        form.reset(); login.classList.add("hidden"); button.disabled = false; resolve();
        return;
      }
      // Login válido, mas sem permissão de ver o catálogo — não deixa uma
      // sessão autenticada pendurada nesta aba pra quem não devia ter
      // acesso a mais nada aqui além do próprio login.
      await supabase.auth.signOut();
    }

    button.disabled = false;
    status.textContent = "E-mail ou senha inválidos.";
  });
  });
  pararVitrine();
}

function irParaAcessoExclusivo(){
  sessionStorage.removeItem("catalogo_visitante");
  sessionStorage.setItem("catalogo_abrir_exclusivo", "1");
  location.reload();
}

function entrarComoVisitante(){
  state.catalogSession = { token: null, cliente_id: null, empresa_id: null, visitante: true };
  document.body.classList.add("catalog-visitante");
  $("catalogLogin")?.classList.add("hidden");
}

// Aberto de dentro do proprio sistema (equipe ja logada em login.html),
// nao pelo link publico enviado a um decorador — nesse caso mostra o
// catalogo padrao da empresa (todos os itens, sem personalizacao de um
// decorador especifico) e nao pede e-mail/senha de novo. Usado só pra
// decidir a classe visual .catalog-modo-sistema (esconde marca/busca do
// catálogo porque o dashboard já tem as suas) — a permissão de EDITAR em
// si vem de resolveAcessoInterno(), que reconhece a equipe tanto por
// aqui quanto por um login direto nesta própria tela (ver acima).
function acessoInternoDoSistema(){
  return Boolean(sessionStorage.getItem("login_ok"));
}

async function init(){
  ensureFonts();
  watchHeaderHeight();
  watchHomeGridWidth();
  if(!supabase){
    renderGate("Não foi possível conectar ao Acervo", "Abra esta página pelo endereço servido pelo sistema.", "../../../login.html", "Ir para o login");
    return;
  }
  try{
    if(acessoInternoDoSistema()){
      const empresaId = await getEmpresaAtualId();
      const { data: access, error: accessError } = await supabase.rpc("funcionario_contexto", { p_empresa_id: empresaId });
      const { data: auth } = await supabase.auth.getUser();
      if (accessError || !access?.ativo || !auth?.user) throw new Error("Acesso indisponível. Consulte o administrador.");
      if (!access.administrador_legado) {
        const { data: permissions, error } = await supabase.rpc("get_permissoes_usuario_resolvidas", { p_empresa_id: empresaId, p_usuario_id: auth.user.id });
        if (error || !permissions?.some(p => p.chave === "comercial.catalogo.visualizar" && p.permitido)) throw new Error("Você não possui permissão para acessar o catálogo.");
      }
      state.catalogSession = { token: null, cliente_id: null, empresa_id: empresaId };
      state.company = await carregarEmpresa();
      $("catalogLogin")?.classList.add("hidden");
      // Aberto de dentro do sistema: o dashboard ja tem seu proprio menu no
      // topo, entao a marca/busca/usuario do cabecalho do catalogo somem
      // (senao fica "menu dentro de menu") — ver .catalog-modo-sistema no
      // CSS. Só se aplica aqui (login_ok) — um login direto nesta própria
      // tela (ver bloco abaixo) continua mostrando o cabeçalho normal do
      // catálogo, igual um decorador veria.
      document.body.classList.add("catalog-modo-sistema"); requestAnimationFrame(syncNavGutter);
      state.acessoInterno = true;
    }else{
      // Não veio de dentro do sistema (sem login_ok) — mas pode já ter uma
      // sessão da EQUIPE válida neste navegador (login direto anterior
      // nesta própria tela: o Supabase Auth persiste sozinho entre
      // recarregamentos, então não pede e-mail/senha de novo à toa).
      const empresaIdDireto = await resolveAcessoInterno();
      if(empresaIdDireto){
        state.catalogSession = { token: null, cliente_id: null, empresa_id: empresaIdDireto };
        state.company = await carregarEmpresa();
        $("catalogLogin")?.classList.add("hidden");
        sessionStorage.setItem("catalogo_acesso_interno_direto", "1");
        state.acessoInterno = true;
      }else{
        await requireCatalogLogin();
        state.acessoInterno = Boolean(state.catalogSession?.interno);
      }
    }
    if (!state.acessoInterno && !modoPedido && window.top === window) {
      const ir = new URLSearchParams(location.search).get("ir");
      location.replace("../../../site/" + (ir === "modulo3d" ? "modulo-3d.html" : ir === "biblioteca" ? "inspire-se.html" : "catalogo.html"));
      return;
    }
    const empresaId = state.catalogSession.empresa_id;
    await carregarFerramentasCatalogo(ehVisitante());
    state.items = await carregarItens();
    iniciarToggleValores();
    window.CatalogCredits?.refresh().catch(() => {});
    await carregarCapasGateway();
    if(!ehVisitante()) initCatalogProjetos({
      pedidoComercial: modoPedido,
      editarPedidoComercial: () => window.parent.__pedidoIrPara?.("dados"),
      decoradoraPedido: () => window.parent.__pedidoClienteAtual || null,
      salvarPedidoComercial: project => window.parent.pedidoSincronizarProjetoCatalogo(project),
      finalizarPedidoComercial: () => window.parent.__salvarPedidoOperacional?.(),
      supabase,
      getSession: () => state.catalogSession,
      isStaff: () => state.acessoInterno,
      findItem: findItemById,
      buscarComponentes,
      garantirItens: garantirItensExtras,
      getDecorator: () => state.decorator,
      getCompany: () => state.company,
      notify,
      goCatalog: () => applyView(HOME_VIEW),
      goStudio: () => openStudioOverlay(),
      cenaEditor,
      openProjetos: (options) => openProjetosOverlay(options),
      ondeEsta: () => state.overlay === "studio" ? "No 3D Livre" : state.overlay === "projetos" ? "No projeto" : state.overlay === "biblioteca" ? "Na Biblioteca" : "No catálogo",
    });
    if(modoPedido){
      // Janelas (dialog modal) do catálogo dentro do pedido ficavam presas na área abaixo da barra de etapas, com o topo
      // coberto por ela (out/2026). Enquanto uma janela modal está aberta, a tela do pedido estica esta área para a tela toda.
      let modalAntes = false;
      const avisarModal = () => {
        const aberto = [...document.querySelectorAll("dialog[open]")].some((d) => d.matches(":modal"));
        if(aberto !== modalAntes){ modalAntes = aberto; window.parent.__pedidoCatalogoModal?.(aberto); }
      };
      new MutationObserver(avisarModal).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
      const projetoDoPedido = window.parent.pedidoProjetoCatalogo();
      await garantirItensExtras((projetoDoPedido?.dados?.ambientes || []).flatMap((a) => (a.itens || []).map((i) => i.item_id))).catch(() => {});
      await definirProjetoComercialPedido(projetoDoPedido);
      window.sincronizarPedidoCatalogo = async () => {
        await window.parent.__pedidoGarantirPrecosEvento?.();
        const tabela = await window.parent.pedidoConsultarPrecosEvento();
        const itens = [...state.items.flatMap(item => item.variantGroup || [item]), ...itensExtras.values()];
        // item que já está no pedido: vale o preço das linhas do pedido (congelado em Pré-reserva/Reservado)
        const linhas = window.parent.__pedidoPrecosLinhas?.() || {};
        for(const item of itens){
          const l = linhas[String(item.id)];
          item.rentalPrice = l && Number.isFinite(l.locacao) ? l.locacao : (tabela.precos[String(item.id)] ?? null);
          if(l && Number.isFinite(l.reposicao) && l.reposicao > 0) item.replacementPrice = l.reposicao;
        }
        if(!state.overlay) renderCurrentView();
        const project = await sincronizarProjetoComercialPedido(window.parent.pedidoMetadadosCatalogo());
        await window.parent.pedidoSincronizarProjetoCatalogo(project);
      };
      // Importação de pedidos: o catálogo fica aberto entre uma inclusão e outra, e recebe o projeto atual da conferência.
      window.redefinirProjetoComercialPedido = async (projeto) => {
        await garantirItensExtras((projeto?.dados?.ambientes || []).flatMap((a) => (a.itens || []).map((i) => i.item_id))).catch(() => {});
        await definirProjetoComercialPedido(projeto);
        if(!state.overlay) renderCurrentView();
      };
      window.importacaoInfoItem = (id) => { const it = findItemById(id); return it ? { nome: it.name || it.descricao_total || "", preco: Number.isFinite(it.rentalPrice) ? it.rentalPrice : null, reposicao: Number(it.replacementPrice) || 0 } : null; };
      window.abrirProjetoComercialPedido = async () => {
        await window.sincronizarPedidoCatalogo();openProjetosOverlay({view:'work',workTab:'geral'});
      };
      // Aba 'Pedido' (depois de Contrato): prévia do pedido, impressão e PDF.
      window.abrirPedidoComercialPedido = async () => {
        await window.sincronizarPedidoCatalogo();openProjetosOverlay({view:'work',workTab:'pedido'});
      };
      window.abrirPlantasComercialPedido = async () => {
        await window.sincronizarPedidoCatalogo();openProjetosOverlay({view:'work',workTab:'plantas'});
      };
      // "← Voltar" da barra do pedido: volta uma tela dentro do catálogo (item → categoria → categorias).
      // Devolve false quando já está nas categorias (ou na lista do projeto), aí o pedido volta uma etapa.
      window.voltarCatalogoComercial = () => {
        if(state.overlay) return false;
        if(closeSingleItem()) return true;
        const anterior = state.navBack.at(-1);
        if(anterior && anterior.activeView !== GATEWAY_VIEW && !anterior.overlay){ jumpToHistoryEntry(anterior.id); return true; }
        if(state.activeView !== HOME_VIEW){ applyView(HOME_VIEW); return true; }
        return false;
      };
      // Módulo 3D dentro do pedido: "Adicionar ao projeto" do 3D Livre grava a composição e os móveis no pedido.
      window.abrirModulo3dComercialPedido = async () => {
        await window.sincronizarPedidoCatalogo();closeCatalogProjetos();openStudioOverlay();
      };
      window.abrirCatalogoComercialPedido = async () => {
        await window.sincronizarPedidoCatalogo();closeCatalogProjetos();applyView(HOME_VIEW);
      };
    }
    renderHeader();
    updateViewToggleButton();
    updateViewToggleVisibility();
    renderCurrentView();
    syncNavigation();
    bindInteractions();
    bindCatalogSession();
    bindCustomization();
    bindPhotoZoom();
    bindNavHistory();
    bindAtalhosTeclado();
    startEventRotation();
    // 3D dentro do pedido (dez/2026): mesma tela do Módulo 3D do site, em tela cheia (a tela do pedido estica a área).
    if(modoPedido) await montarModulo3dPedido().catch((e) => console.error("3D do pedido", e));
    if(!ehVisitante()) initCatalogStudio3D({ items: state.items, supabase, empresaId, ownerId: state.catalogSession.cliente_id, token: state.catalogSession.token, pedidoComercial: modoPedido, sitePermitido: state.acessoInterno || state.catalogSession?.site_exclusivo === true });
    // Assistente comercial (out/2026): decorador e equipe; visitante não (não tem projeto nem pedido).
    vigiarEstoque(); // estoque/disponível conforme Parâmetros > Catálogo (o visitante também, se liberado)
    if(!ehVisitante()) initCatalogAssistente({
      supabase, getSession: () => state.catalogSession, modoPedido, cenaEditor, notify, temProjetos: true,
      findItem: findItemById, abrirItem: abrirItemPelaAssistente, mostrarNoCatalogo: mostrarPelaHelena,
      getDecorator:()=>modoPedido?window.parent.__pedidoClienteAtual:state.decorator,
    });
    initCatalogBiblioteca({
      supabase, empresaId, token: state.catalogSession.token,
      acessoInterno: state.acessoInterno, pedidoComercial: modoPedido, visitante: ehVisitante(), categories: getCategories(),
    });
    // Site da Chiavari (dez/2026): ?ir= abre direto num módulo (catalogo, biblioteca, modulo3d, projetos) ou numa categoria.
    const ir = modoPedido ? "" : new URLSearchParams(location.search).get("ir") || "";
    if(GATEWAY_TILES.some((t) => t.key === ir)) activateGatewayTile(ir);
    else if(ir){ const cat = getCategories().find((c) => slugify(c.label) === slugify(ir)); applyView(cat ? cat.cat : HOME_VIEW); }
  }catch(error){
    console.error("Erro ao carregar catálogo:", error);
    window.__catalogoFalhou = true; // a tela do pedido não fica esperando um catálogo que não carregou
    const interno = acessoInternoDoSistema();
    renderGate("Não foi possível carregar o catálogo", "Recarregue para tentar novamente. Se o problema continuar, entre em contato com a Chiavari.", interno ? "../../../dashboard.html" : location.pathname, interno ? "Voltar ao painel" : "Tentar novamente");
  }
}

init();
