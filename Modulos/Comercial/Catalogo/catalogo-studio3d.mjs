import { renderPdfPage } from './catalogo-pdf.mjs';
import { arquivosDoBucket } from './catalogo-arquivos.mjs';
// matchingItems importado sob outro nome: o arquivo já tem uma função local `matchingItems(pattern)` (usada
// pelo diálogo antigo de "Montagem automática"/PRESETS, assinatura totalmente diferente — um regex solto, não
// um papel de formato) — nomes iguais, propósitos diferentes, mantidos os dois sem tocar no que já existia.
import { studioFormats, studioFormatPlacements, matchingItems as formatoRoleItems } from './catalogo-formatos.mjs?v=20261029-sem-embutido';
import { fitCameraToBox } from './studio-camera.mjs';
const THREE_URL = "three";
const GLTF_URL = "three/addons/loaders/GLTFLoader.js";
const ORBIT_URL = "three/addons/controls/OrbitControls.js";
const TRANSFORM_URL = "three/addons/controls/TransformControls.js";

function detectPerformanceProfile(){
  const cores = Number(navigator.hardwareConcurrency) || 4;
  const memory = Number(navigator.deviceMemory) || 4;
  const compactScreen = matchMedia("(max-width: 820px)").matches;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const low = reducedMotion || cores <= 4 || memory <= 4 || compactScreen;
  const high = !low && cores >= 8 && memory >= 8;
  return {
    tier: low ? "economy" : high ? "high" : "balanced",
    antialias: !low,
    shadows: !low,
    maxFps: low ? 30 : high ? 60 : 45,
    pixelRatio: low ? 1 : high ? 1.5 : 1.25,
    shadowMapSize: high ? 1024 : 512,
    wallTextureSize: low ? 900 : high ? 1500 : 1200,
  };
}

// Bucket "lounge-formatos": o decorador (sem login) passa pela função catalogo-arquivos — ver catalogo-arquivos.mjs.
const arquivosLounge = () => arquivosDoBucket(studio.supabase, "lounge-formatos", () => ({ token: studio.token, empresa_id: studio.empresaId }));
const studio = {
  initialized: false, items: [], supabase: null, empresaId: null, three: null,
  scene: null, camera: null, renderer: null, orbit: null, transform: null,
  loader: null, objects: [], selected: null, raf: null, backgroundImage: null,
  floor: null, grid: null, neutralFloorMaterial: null, shadowFloorMaterial: null,
  cameraLocked: false, threePromise: null, scenePromise: null,
  backgroundFit: "contain", backgroundX: 50, backgroundY: 50,
  roomWidth: 10, roomDepth: 10, roomBorder: null,
  floorPlanMaterial: null, floorFinish: "neutral", floorFinishMaterials: new Map(),
  rulerActive: false, rulerPoints: [], rulerVisual: null, rulerDistance: null,
  floorPlanSource: null, cropActive: false, cropDrag: null,
  walls: {}, wallHeight: 4,
  customWalls: [], selectedCustomWallId: null, wallDrawActive: false,
  wallDrawPoints: [], wallDrawPreview: null, wallSequence: 0,
  gridVisible: true,
  zoomFocus: null,
  cameraFrame: null,
  directDrag: null,
  grouping: false, groupSelection: new Set(), groupHelpers: [],
  multi: new Set(), copiados: null,
  performance: detectPerformanceProfile(), lastFrameAt: 0,
  modelCache: new Map(), modelLoads: new Map(), modelProgress: new Map(),
};

const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[ch]));
const normalizeSearch = (value) => String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
// Mesma otimiza\u00e7\u00e3o de carregamento de catalogo.mjs (Storage do Supabase
// com transforma\u00e7\u00e3o de imagem habilitada) \u2014 duplicado aqui porque este
// m\u00f3dulo \u00e9 self-contido de prop\u00f3sito, sem importar nada de catalogo.mjs.
function otimizarFoto(url, width, quality = 74){
  if(!url || typeof url !== "string" || !width) return url;
  const marcador = "/storage/v1/object/public/";
  const indice = url.indexOf(marcador);
  if(indice === -1) return url;
  const base = url.slice(0, indice);
  const caminho = url.slice(indice + marcador.length);
  const separador = caminho.includes("?") ? "&" : "?";
  // resize=contain é obrigatório aqui: só `width` sem isso faz o Storage
  // manter a altura ORIGINAL inteira (bug real já visto em produção —
  // foto virava uma fatia vertical cortada/esticada, não uma miniatura
  // proporcional). Com resize=contain, a altura é calculada sozinha a
  // partir da proporção real do arquivo, mesmo sem informar height.
  return `${base}/storage/v1/render/image/public/${caminho}${separador}width=${width}&quality=${quality}&resize=contain`;
}

function isTopViewActive(){
  return $("studioTopView")?.getAttribute("aria-pressed") === "true";
}

function shouldEnableOrbit(){
  return !studio.rulerActive && !studio.cropActive && !studio.wallDrawActive && (!studio.cameraLocked || isTopViewActive());
}

function supportsWebGL(){
  try{
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if(!context) return false;
    context.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  }catch{
    return false;
  }
}

async function loadThree(){
  if(studio.three) return studio.three;
  if(studio.threePromise) return studio.threePromise;
  studio.threePromise = Promise.all([
    import(THREE_URL), import(GLTF_URL), import(ORBIT_URL), import(TRANSFORM_URL), import("three/addons/libs/meshopt_decoder.module.js"),
  ]).then(([THREE, loader, orbit, transform, meshopt]) => {
    studio.three = { THREE, GLTFLoader: loader.GLTFLoader, OrbitControls: orbit.OrbitControls, TransformControls: transform.TransformControls, MeshoptDecoder: meshopt.MeshoptDecoder };
    return studio.three;
  }).catch((error) => {
    studio.threePromise = null;
    throw error;
  });
  return studio.threePromise;
}

let availableFormats = [];
let insertingFormat = false;
const formatPreviewCache = new Map();
let formatPreviewQueue = Promise.resolve();
let formatPreviewObserver;

// Categoria escolhida no diálogo "Salvar formato" (chips de sugestão + campo livre — ver
// FORMAT_CATEGORY_SUGGESTIONS/renderFormatCategoryChips mais abaixo).
let formatCategoryChoice = "";

// Renderer offscreen ÚNICO, reaproveitado por TODA prévia de formato — antes
// cada chamada de renderFormatPreview() criava (`new THREE.WebGLRenderer`) e
// destruía (`dispose()`/`forceContextLoss()`) um contexto WebGL novo. Bug
// real reportado pelo usuário ("alguns formatos aparecendo prévia
// indisponível, inclusive essa que criei agora" + "esse painel 3d está
// ficando lento, quando eu movo o 3d ele está indo muito devagar"): os
// navegadores têm um LIMITE de contextos WebGL simultâneos (o Chromium gira
// em torno de 16, mas em placas de vídeo integradas/menos memória de vídeo
// esse teto na prática é mais baixo, e o contexto antigo não é liberado
// pelo driver INSTANTANEAMENTE só por chamar forceContextLoss() — o
// navegador ainda precisa coletar aquilo). Rolar a lista de formatos (o
// IntersectionObserver dispara uma prévia por cartão que entra na tela)
// criava um contexto atrás do outro rapidamente — estourar esse teto faz o
// PRÓXIMO `new THREE.WebGLRenderer(...)` falhar (prévia cai no catch, vira
// "Prévia indisponível"), e a pressão de memória de vídeo acumulada
// (contextos "zumbis" ainda não coletados) degrada o desempenho do
// renderer PRINCIPAL do estúdio também — é o mesmo motivo por trás dos dois
// sintomas reportados. Corrigido criando o contexto UMA vez só (sob
// demanda, na 1ª prévia) e reaproveitando — nunca mais cria nem destrói um
// contexto novo depois disso, então o teto do navegador nunca é alcançado.
let previewRenderer = null;
function ensurePreviewRenderer(THREE){
  if(previewRenderer) return previewRenderer;
  // Mesma lógica adaptativa já usada no renderer principal
  // (detectPerformanceProfile()) — sem antialiasing em máquina fraca, pra
  // "conseguir rodar em qualquer máquina facilmente" também valer aqui.
  previewRenderer = new THREE.WebGLRenderer({
    antialias: studio.performance.tier !== "economy", alpha: true,
    preserveDrawingBuffer: true, powerPreference: "low-power",
  });
  previewRenderer.outputColorSpace = THREE.SRGBColorSpace;
  return previewRenderer;
}

// Núcleo de renderFormatPreview() — extraído pra ser reaproveitado também na captura da FOTO de capa (ver
// "Formatos: foto no lugar do 3D ao vivo" no CLAUDE.md): monta a cena offscreen a partir de `placements` já
// prontos (item+posição+rotação), enquadra/recorta e devolve o <canvas> de 480×360 — quem chama decide o que
// fazer com ele (renderFormatPreview vira dataURL pra mostrar na lista; capturarFotoDoFormato vira JPEG pra
// subir no Storage). Nenhuma mudança de comportamento pra quem já chamava renderFormatPreview antes.
async function renderPlacementsCanvas(placements){
  const { THREE, GLTFLoader } = await loadThree();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f6f4f0');
  scene.add(new THREE.HemisphereLight(0xffffff, 0x827364, 2.5));
  const light = new THREE.DirectionalLight(0xffffff, 3);
  light.position.set(5, 8, 6);
  scene.add(light);
  const group = new THREE.Group();
  scene.add(group);
  const templates = new Map();
  // Resolução interna do render menor em máquina fraca (menos pixels pro
  // driver desenhar E pro loop de detecção de recorte varrer logo abaixo)
  // — a miniatura final mostrada na tela continua sempre 480×360, só o
  // render de origem (antes de recortar) muda de tamanho.
  const economy = studio.performance.tier === "economy";
  const renderWidth = economy ? 480 : 960, renderHeight = economy ? 360 : 720;
  try{
    const loader = new GLTFLoader().setMeshoptDecoder(studio.three.MeshoptDecoder);
    for(const placement of placements){
      const item = placement.item;
      if(!templates.has(item.glb)) templates.set(item.glb, (await loader.loadAsync(item.glb)).scene);
      const root = templates.get(item.glb).clone(true);
      const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
      const dimensions = item.dimensions || {};
      const scale = (target, current) => Number(target) > 0 && current > 0 ? Number(target) / current : 1;
      root.scale.multiply(new THREE.Vector3(scale(dimensions.width,size.x),scale(dimensions.height,size.y),scale(dimensions.depth,size.z)));
      const floor = new THREE.Box3().setFromObject(root).min.y;
      root.position.set(placement.position[0],placement.position[1] - floor,placement.position[2]);
      root.rotation.y = placement.rotation;
      group.add(root);
    }
    const bounds = new THREE.Box3().setFromObject(group);
    if(bounds.isEmpty()) throw new Error('Formato sem móveis');
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    const camera = new THREE.PerspectiveCamera(35, 4 / 3, .01, 1000);
    const distance = Math.max(sphere.radius, .1) / Math.sin(35 * Math.PI / 360) * 1.12;
    camera.position.copy(sphere.center).addScaledVector(new THREE.Vector3(1, .85, 1.3).normalize(), distance);
    camera.lookAt(sphere.center);
    scene.background = null;
    const renderer = ensurePreviewRenderer(THREE);
    renderer.setSize(renderWidth, renderHeight, false);
    renderer.render(scene,camera);
    // Frame the visible furniture rather than the model's often oversized bounds.
    const source = document.createElement('canvas');
    source.width = renderWidth; source.height = renderHeight;
    const sourceContext = source.getContext('2d');
    sourceContext.drawImage(renderer.domElement, 0, 0);
    const pixels = sourceContext.getImageData(0, 0, source.width, source.height).data;
    let left = source.width, top = source.height, right = -1, bottom = -1;
    for(let y = 0; y < source.height; y++){
      for(let x = 0; x < source.width; x++){
        if(pixels[(y * source.width + x) * 4 + 3] < 8) continue;
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }
    const preview = document.createElement('canvas');
    preview.width = 480; preview.height = 360;
    const context = preview.getContext('2d');
    context.fillStyle = '#f6f4f0';
    context.fillRect(0, 0, preview.width, preview.height);
    if(right >= left && bottom >= top){
      const width = right - left + 1, height = bottom - top + 1;
      const scale = Math.min(preview.width * .9 / width, preview.height * .9 / height);
      context.drawImage(source, left, top, width, height,
        (preview.width - width * scale) / 2, (preview.height - height * scale) / 2,
        width * scale, height * scale);
    }
    return preview;
  }finally{
    const disposed = new Set();
    const dispose = value => { if(value && !disposed.has(value)){ disposed.add(value); value.dispose?.(); } };
    templates.forEach(template => template.traverse(node => {
      dispose(node.geometry);
      (Array.isArray(node.material) ? node.material : [node.material]).filter(Boolean).forEach(material => {
        Object.values(material).filter(value => value?.isTexture).forEach(dispose);
        dispose(material);
      });
    }));
    scene.remove(group);
  }
}

// Prévia da LISTA (fallback pra formato sem foto ainda — ver renderFormatsBrowseModal) — mesma função de sempre,
// só que agora devolvendo o dataURL a partir do <canvas> de renderPlacementsCanvas(), com o mesmo cache em
// memória por sessão (nunca persiste — quem persiste de verdade é backfillFormatCapa(), chamada por quem exibe
// a lista assim que essa prévia termina de renderizar).
async function renderFormatPreview(format){
  const placements = studioFormatPlacements(format, studio.items);
  const key = JSON.stringify(placements);
  if(formatPreviewCache.has(key)) return formatPreviewCache.get(key);
  const canvas = await renderPlacementsCanvas(placements);
  const image = canvas.toDataURL('image/png');
  if(formatPreviewCache.size >= 60) formatPreviewCache.delete(formatPreviewCache.keys().next().value);
  formatPreviewCache.set(key, image);
  return image;
}

// Converte um <canvas> em blob JPEG comprimido — mesma qualidade (.86) já usada em outros uploads de foto desta
// sessão (Projetos: paraJpeg()). Usada tanto na captura em "Salvar formato" quanto no backfill da lista.
function canvasParaJpegBlob(canvas, qualidade = .86){
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Não foi possível gerar a imagem.")), "image/jpeg", qualidade));
}

// Sobe `blob` pro bucket lounge-formatos, no caminho fixo por formato (upsert — trocar a foto de novo no futuro,
// se algum dia existir edição, sobrescreve em vez de acumular arquivo órfão) e grava a URL/caminho no registro via
// a MESMA lounge_formato_salvar (2ª chamada, mesmo id — ver migration 20260923000100_lounge_formatos_capa.sql).
// Nunca lança: quem chama trata qualquer falha como "sem foto ainda", nunca como erro visível pra pessoa (ver
// anexarFotoDoFormato/backfillFormatCapa, os dois únicos chamadores).
async function salvarCapaDoFormato(formatoId, nome, papeis, blob, categoria){
  const path = `${studio.empresaId}/${formatoId}/capa.jpg`;
  const { error: uploadError } = await arquivosLounge().upload(path, blob, { upsert: true, contentType: "image/jpeg" });
  if(uploadError) throw uploadError;
  const { data: urlData } = arquivosLounge().getPublicUrl(path);
  // p_categoria repassada aqui também (não só na 1ª chamada) — o `coalesce` da RPC já protege contra apagar a
  // categoria existente se vier null, mas mandar o valor de verdade evita depender só do coalesce.
  const { error: rpcError } = await studio.supabase.rpc("lounge_formato_salvar", {
    p_token: studio.token || null, p_empresa_id: studio.empresaId,
    p_id: formatoId, p_nome: nome, p_papeis: papeis,
    p_capa_url: urlData?.publicUrl || null, p_capa_path: path,
    p_categoria: categoria || null,
  });
  if(rpcError) throw rpcError;
  return urlData?.publicUrl || null;
}

// Chamada em SILÊNCIO logo depois de "Salvar formato" ter concluído com sucesso — pedido explícito do usuário:
// "a forma de criar os formatos permanece a mesma isso nao deve ser alterado". A pessoa não vê nenhum passo novo
// nem espera extra; se isto falhar, o formato já está salvo e utilizável do mesmo jeito — só cai no console, a
// o modal "Todos os formatos" tem o fallback de renderFormatsBrowseModal pra formato sem foto. `pecas` = o MESMO array que acabou de
// ser gravado (formatDraft), então a foto é fiel ao que a pessoa realmente montou, não a uma escolha automática.
async function anexarFotoDoFormato(formatoId, nome, pecas, categoria){
  if(!formatoId) return;
  try{
    const placements = pecas.map((peca) => {
      const item = studio.items.find((candidate) => String(candidate.id) === String(peca.item_id));
      return item ? { item, position: peca.position, rotation: (Number(peca.rotation) || 0) * Math.PI / 180 } : null;
    }).filter(Boolean);
    if(!placements.length) return;
    const canvas = await renderPlacementsCanvas(placements);
    const blob = await canvasParaJpegBlob(canvas);
    const url = await salvarCapaDoFormato(formatoId, nome, pecas, blob, categoria);
    const runtime = availableFormats.find((format) => format.recordId === formatoId);
    if(runtime && url) runtime.capaUrl = url;
  }catch(error){
    console.error("Não foi possível gerar/anexar a foto do formato:", error);
  }
}

// Auto-cura pra formato SEM foto ainda (salvo antes desta feature existir): a 1ª vez que o modal "Todos os
// formatos" precisa renderizar o 3D dele ao vivo (fallback em renderFormatsBrowseModal), a MESMA imagem que
// acabou de ser gerada é aproveitada pra preencher a foto no banco — nunca mais vai precisar renderizar esse
// formato de novo. Só pra formato CUSTOM (tem `recordId` — dono da própria linha no banco); o embutido "Lounge
// compacto" não tem onde persistir, continua usando o cache em memória de sempre (formatPreviewCache). Mesmo
// tratamento de erro silencioso de anexarFotoDoFormato — nunca atrapalha quem só queria VER a prévia. Se o
// formato for favorito, a prateleira (que nunca renderiza ao vivo por conta própria) ganha a foto de graça.
async function backfillFormatCapa(format, dataUrl){
  if(!format.custom || !format.recordId || format.capaUrl) return;
  try{
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error("Falha ao decodificar a prévia")); image.src = dataUrl; });
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    canvas.getContext("2d").drawImage(image, 0, 0);
    const blob = await canvasParaJpegBlob(canvas);
    const url = await salvarCapaDoFormato(format.recordId, format.title, format.rawPapeis, blob, format.categoria);
    if(url){ format.capaUrl = url; renderFavoritesShelf(); }
  }catch(error){
    console.error("Não foi possível preencher a foto do formato retroativamente:", error);
  }
}

// Prateleira de favoritos, sempre visível ao lado de "Itens" (pedido explícito do usuário — ver
// "Formatos: modal grande + categoria obrigatória + favoritos" no CLAUDE.md). Só mostra formatos com
// favorito=true; fica escondida por completo quando não há nenhum. NUNCA dispara renderização 3D ao vivo —
// se o favorito ainda não tem foto (formato salvo antes desta feature, nunca aberto no modal), mostra um
// retângulo neutro em vez de um fallback caro; a foto real só chega quando o formato for aberto pelo menos
// uma vez no modal "Todos os formatos" (backfillFormatCapa chama renderFavoritesShelf() de novo depois).
function formatFavoriteCardMarkup(format){
  const titulo = escapeHtml(format.title);
  const photo = format.capaUrl
    ? `<img src="${escapeHtml(otimizarFoto(format.capaUrl, 160))}" alt="" loading="lazy">`
    : `<span class="studio-favorite-placeholder" aria-hidden="true"></span>`;
  return `<button type="button" class="studio-favorite-card" data-studio-format="${escapeHtml(format.key)}" title="${titulo}">${photo}<span>${titulo}</span></button>`;
}

function renderFavoritesShelf(){
  const wrap = $("studioFavorites");
  const list = $("studioFavoritesList");
  if(!wrap || !list) return;
  const favorites = availableFormats.filter((format) => format.favorito);
  wrap.classList.toggle("hidden", favorites.length === 0);
  list.innerHTML = favorites.map(formatFavoriteCardMarkup).join("");
}

// Cartão de formato: mostra a FOTO de capa direto (sem nenhum custo de 3D) quando ela existe — é o caso comum,
// depois que "Salvar formato"/o backfill já preencheram capaUrl. Só formato SEM foto ainda (built-in "Lounge
// compacto", que nunca tem onde persistir uma; ou um formato custom salvo antes desta feature) cai no fallback
// de sempre — spinner + renderização ao vivo sob demanda (IntersectionObserver), exatamente como era antes.
function formatCardMarkup(format){
  const titulo = escapeHtml(format.title);
  if(format.capaUrl){
    return `<button type="button" class="catalog-lounge-format studio-format-card" data-studio-format="${escapeHtml(format.key)}"><strong>${titulo}</strong><span class="studio-format-preview"><img src="${escapeHtml(otimizarFoto(format.capaUrl, 480))}" alt="Foto de ${titulo}" width="480" height="360" loading="lazy"></span></button>`;
  }
  return `<button type="button" class="catalog-lounge-format studio-format-card" data-studio-format="${escapeHtml(format.key)}"><strong>${titulo}</strong><span class="studio-format-preview" aria-busy="true"><img alt="Prévia de ${titulo}" width="480" height="360" hidden><span class="studio-format-spinner" role="status" aria-label="Carregando prévia"></span></span></button>`;
}

// Card do modal "Todos os formatos": o mesmo cartão de sempre (formatCardMarkup) + uma estrela por cima —
// clicar na estrela favorita/desfavorita na hora (sem editar o formato), clicar no resto do card fecha o modal
// e abre "Escolher os móveis" (ver initStudioLibraryTabs). Sem estrela pro "Lounge compacto" embutido (sem
// `recordId`, não tem onde persistir um favorito).
function formatBrowseCardMarkup(format){
  // 21/11/2026: foto grande em cima, só o nome embaixo; a estrela fica no canto da foto.
  const titulo = escapeHtml(format.title);
  const star = format.recordId
    ? `<button type="button" class="studio-format-favorite ${format.favorito ? "is-active" : ""}" data-format-favorite="${escapeHtml(format.key)}" aria-pressed="${format.favorito ? "true" : "false"}" aria-label="${format.favorito ? "Remover dos favoritos" : "Marcar como favorito"}" title="${format.favorito ? "Remover dos favoritos" : "Marcar como favorito"}">${format.favorito ? "★" : "☆"}</button>`
    : "";
  const foto = format.capaUrl
    ? `<span class="studio-format-preview"><img src="${escapeHtml(otimizarFoto(format.capaUrl, 560))}" alt="" width="480" height="360" loading="lazy"></span>`
    : `<span class="studio-format-preview" aria-busy="true"><img alt="" width="480" height="360" hidden><span class="studio-format-spinner" role="status" aria-label="Carregando prévia"></span></span>`;
  return `<div class="studio-format-browse-card sfb-card"><button type="button" class="sfb-abrir" data-studio-format="${escapeHtml(format.key)}" aria-label="${titulo}">${foto}<strong>${titulo}</strong></button>${star}</div>`;
}

// Modal grande "Todos os formatos" (pedido explícito do usuário) — agrupado por categoria ("Outros" pros
// formatos salvos antes desta feature, sem categoria), com pesquisa por nome OU categoria. Sem paginação: no
// lugar da paginação de 6 em 6 que a barra lateral estreita tinha, o modal (maior, com scroll próprio) mostra
// tudo de uma vez, dividido por seção — a categoria já é o "filtro" principal.
let formatsBrowseCat = "";
function renderFormatsBrowseModal(){
  const list = $("studioFormatsBrowseList");
  const status = $("studioFormatsBrowseStatus");
  if(!list) return;
  formatPreviewObserver?.disconnect();
  const query = normalizeSearch(($("studioFormatsBrowseSearch")?.value || "").trim());
  const daBusca = availableFormats.filter((format) => !query || normalizeSearch(`${format.title} ${format.categoria || ""}`).includes(query));
  // 21/11/2026: os tipos (categorias) ficam numa coluna à esquerda; clicar mostra só os formatos daquele tipo.
  const contagem = new Map();
  daBusca.forEach((format) => { const c = format.categoria || "Outros"; contagem.set(c, (contagem.get(c) || 0) + 1); });
  const tipos = [...contagem.keys()].sort((a, b) => a === "Outros" ? 1 : b === "Outros" ? -1 : a.localeCompare(b, "pt-BR"));
  if(formatsBrowseCat && !contagem.has(formatsBrowseCat)) formatsBrowseCat = "";
  const filtered = daBusca.filter((format) => !formatsBrowseCat || (format.categoria || "Outros") === formatsBrowseCat);
  if(status) status.textContent = filtered.length ? "" : (availableFormats.length ? "Nenhum formato encontrado." : "");
  const tipoBtn = (valor, nome, n) => `<button type="button" class="sfb-tipo ${formatsBrowseCat === valor ? "is-active" : ""}" data-format-cat="${escapeHtml(valor)}" aria-pressed="${formatsBrowseCat === valor}"><span>${escapeHtml(nome)}</span><b>${n}</b></button>`;
  list.innerHTML = `<nav class="sfb-tipos" aria-label="Tipos de formato">${tipoBtn("", "Todos", daBusca.length)}${tipos.map((t) => tipoBtn(t, t, contagem.get(t))).join("")}</nav>
    <div class="sfb-grade">${filtered.map(formatBrowseCardMarkup).join("")}</div>`;
  const semFoto = filtered.filter((format) => !format.capaUrl);
  if(!semFoto.length) return;
  const observer = new IntersectionObserver(entries => {
    entries.filter(entry => entry.isIntersecting).forEach(({target}) => {
      observer.unobserve(target);
      const format = semFoto.find(format => format.key === target.dataset.studioFormat);
      const image = target.querySelector('img');
      const preview = target.querySelector('.studio-format-preview');
      formatPreviewQueue = formatPreviewQueue.then(async () => {
        if(!target.isConnected) return;
        if(!$("studioFormatsBrowseDialog")?.open){ observer.observe(target); return; }
        try{
          const dataUrl = await renderFormatPreview(format);
          image.src = dataUrl;
          await image.decode();
          image.hidden = false;
          backfillFormatCapa(format, dataUrl);
        }catch{
          image.alt = 'Prévia indisponível';
          image.hidden = false;
        }finally{
          preview.setAttribute('aria-busy', 'false');
          preview.querySelector('.studio-format-spinner')?.remove();
        }
      });
    });
  }, {rootMargin:'120px', root: list.querySelector('.sfb-grade') || list});
  formatPreviewObserver = observer;
  semFoto.forEach((format) => {
    const card = list.querySelector(`[data-studio-format="${CSS.escape(format.key)}"]`);
    if(card) observer.observe(card);
  });
}

// Favoritar/desfavoritar direto do modal (sem editar o formato) — otimista: já atualiza a estrela e a
// prateleira lateral na hora, desfaz se a RPC falhar.
async function toggleFormatFavorite(key){
  const format = availableFormats.find((candidate) => candidate.key === key);
  if(!format || !format.recordId) return;
  const next = !format.favorito;
  format.favorito = next;
  renderFormatsBrowseModal();
  renderFavoritesShelf();
  try{
    const { error } = await studio.supabase.rpc("lounge_formato_favoritar", {
      p_token: studio.token || null, p_empresa_id: studio.empresaId,
      p_id: format.recordId, p_favorito: next,
    });
    if(error) throw error;
  }catch(error){
    format.favorito = !next;
    renderFormatsBrowseModal();
    renderFavoritesShelf();
    console.error("Não foi possível favoritar o formato:", error);
    window.catalogNotify?.({ title: "Favorito indisponível", message: "Não foi possível salvar essa alteração. Tente novamente.", status: "error" });
  }
}

async function loadStudioFormats(){
  const status = $("studioFormatsBrowseStatus");
  if(status) status.textContent = "Carregando formatos…";
  try{
    const { data, error } = await studio.supabase.rpc('lounge_formatos_listar', {
      p_token: studio.token || null, p_empresa_id: studio.empresaId,
    });
    if(error) throw error;
    availableFormats = studioFormats(Array.isArray(data) ? data : [], studio.items);
    renderFavoritesShelf();
    renderFormatsBrowseModal();
  }catch(error){
    if(status) status.textContent = error?.message || "Não foi possível carregar os formatos. Feche e abra o modal novamente pra tentar.";
  }
}

// "Formatos" abre o modal direto (pedido explícito do usuário — a barra lateral estreita não troca mais de
// painel, ver initStudioLibraryTabs). Recarrega toda vez que abre, pra sempre refletir formatos recém-criados.
function openFormatsBrowseDialog(){
  const dialog = $("studioFormatsBrowseDialog");
  if(!dialog) return;
  const search = $("studioFormatsBrowseSearch");
  if(search) search.value = "";
  formatsBrowseCat = "";
  dialog.showModal();
  loadStudioFormats();
  search?.focus();
}

// Insere de verdade na cena — mesma lógica de sempre, só que `selection` (mapa role.key -> item escolhido no
// diálogo "Escolher os móveis", ver openFormatApplyDialog abaixo) agora pode vencer a escolha automática de
// cada papel (ver studioFormatPlacements() em catalogo-formatos.mjs). `status`/`disableTargets` deixam a função
// reaproveitável — hoje só chamada pelo diálogo novo, mas sem acoplar o texto de status a um elemento fixo.
async function insertStudioFormat(format, selection, status, disableTargets){
  if(insertingFormat) return false;
  insertingFormat = true;
  const added = [];
  disableTargets?.forEach(button => button.disabled = true);
  try{
    const placements = studioFormatPlacements(format, studio.items, selection);
    if(!placements.length) throw new Error('Este formato não possui móveis disponíveis.');
    if(status) status.textContent = "Inserindo formato…";
    await ensureScene();
    const groupId = crypto.randomUUID();
    // Insert around the current camera focus; the new block can be moved as a whole.
    const focus = studio.orbit.target.clone();
    for(const placement of placements){
      const [x, y, z] = placement.position;
      const object = await addItem(placement.item, 0, {position:[x + focus.x, y, z + focus.z], rotation:placement.rotation});
      object.userData.catalogGroupId = groupId;
      added.push(object);
    }
    cancelGrouping();
    selectObject(added[0]);
    frameCamera("composition");
    window.catalogNotify?.({ title: "Formato inserido", message: `${format.title} — mova e gire o bloco pra posicionar.`, status: "success" });
    return true;
  }catch(error){
    added.forEach(object => studio.scene.remove(object));
    studio.objects = studio.objects.filter(object => !added.includes(object));
    if(added.length){ selectObject(null); updateCount(); }
    if(status) status.textContent = error?.message || "Não foi possível inserir o formato.";
    else window.catalogNotify?.({ title: "Não foi possível montar o formato", message: error?.message || "Tente de novo em instantes.", status: "error" });
    return false;
  }finally{
    insertingFormat = false;
    disableTargets?.forEach(button => button.disabled = false);
  }
}

// ---------- Diálogo "Escolher os móveis" ----------
// Pedido explícito do usuário: em vez de a lista renderizar o 3D de cada formato ao vivo (pesado — ver
// formatCardMarkup/renderFormatsBrowseModal acima), o cartão mostra uma FOTO; clicar nela abre este diálogo pra
// escolher, peça por peça, QUAL móvel entra em cada papel do formato — só depois disso o formato é inserido no
// painel 3D, com exatamente essas peças, nas posições/giros salvos. Mesmo padrão visual de 2 colunas do
// diálogo "Trocar item" (studioSwapDialog): esquerda = papéis do formato (clicar escolhe qual está "ativo"),
// direita = catálogo FILTRADO pro papel ativo (matchingItems), clicar escolhe o modelo daquele papel. A escolha
// PADRÃO de cada papel (ao abrir) já reproduz o comportamento de antes desta mudança — o item originalmente
// salvo, ou o 1º disponível — então só clicar "Inserir formato" sem mexer em nada dá o mesmo resultado de
// sempre; a novidade é poder trocar antes de inserir.
let formatApplyTarget = null;
let formatApplySelection = {};
let formatApplyRoleIndex = 0;

function formatApplyActiveRole(){
  return formatApplyTarget?.roles[formatApplyRoleIndex] || null;
}

function renderFormatApplyCurrentList(){
  // 21/11/2026: cada peça do formato é uma foto (a do móvel escolhido) com o nome curto embaixo e a disponibilidade.
  const list = $("studioFormatApplyCurrentList");
  if(!list || !formatApplyTarget) return;
  list.innerHTML = formatApplyTarget.roles.map((role, index) => {
    const item = formatApplySelection[role.key];
    const active = index === formatApplyRoleIndex;
    const nome = escapeHtml(item?.name || role.label || "Peça");
    return `
    <button type="button" class="sfa-peca ${active ? "is-active" : ""} ${item ? "" : "is-vazia"}" data-format-apply-target-index="${index}" aria-pressed="${active}" title="${nome}">
      <span class="sfa-foto">${item ? `<img src="${escapeHtml(otimizarFoto(item.photo, 240))}" alt="" loading="lazy">` : `<i aria-hidden="true">–</i>`}</span>
      <span class="sfa-nome">${nome}</span>
      ${item ? `<small class="sfa-stock" data-stock-item="${escapeHtml(item.id)}" hidden></small>` : `<small class="sfa-stock is-sem">Sem modelo</small>`}
    </button>`;
  }).join("");
}

function renderFormatApplyList(query = ""){
  const list = $("studioFormatApplyList");
  const role = formatApplyActiveRole();
  if(!list || !role) return;
  const options = formatoRoleItems(role, studio.items);
  const normalized = normalizeSearch(query.trim());
  const chosenId = formatApplySelection[role.key]?.id;
  list.innerHTML = options.length ? options.map((item) => {
    const search = normalizeSearch(`${nomeNaBiblioteca(item)} ${item.catLabel || ""}`);
    const hidden = normalized && !search.includes(normalized);
    const active = String(item.id) === String(chosenId);
    return `
    <button type="button" class="sfa-opcao ${active ? "is-active" : ""} ${hidden ? "hidden" : ""}" data-format-apply-choice="${escapeHtml(item.id)}" data-search="${escapeHtml(search)}" aria-pressed="${active}">
      <span class="sfa-foto">${item.photo ? `<img src="${escapeHtml(otimizarFoto(item.photo, 320))}" alt="" loading="lazy">` : `<i aria-hidden="true">–</i>`}${active ? `<b class="sfa-check" aria-hidden="true">✓</b>` : ""}</span>
      <span class="sfa-nome">${escapeHtml(item.name)}</span>
      <small class="sfa-stock" data-stock-item="${escapeHtml(item.id)}" hidden></small>
    </button>`;
  }).join("") : `<div class="studio-library-empty">Nenhum modelo para esta peça.</div>`;
}

function updateFormatApplyDescription(){
  const titulo = $("studioFormatApplyTitle");
  if(titulo && formatApplyTarget) titulo.textContent = formatApplyTarget.title;
  const description = $("studioFormatApplyDescription");
  if(description) description.textContent = "";
}

// Aviso pequeno no centro enquanto o formato é montado na cena (o modal já fechou).
function avisoMontando(mostrar, texto){
  let el = document.getElementById("studioMontandoAviso");
  if(!mostrar){ if(el){ el.classList.remove("on"); setTimeout(() => el.remove(), 260); } return; }
  if(!el){
    el = document.createElement("div"); el.id = "studioMontandoAviso"; el.className = "studio-montando"; el.setAttribute("role", "status");
    el.innerHTML = `<div class="studio-montando-card"><span class="studio-montando-anim" aria-hidden="true"><i></i><i></i><i></i></span><b></b><small>Colocando cada peça no lugar</small></div>`;
    document.body.append(el);
  }
  el.querySelector("b").textContent = texto || "Montando o formato…";
  requestAnimationFrame(() => el.classList.add("on"));
}

function openFormatApplyDialog(key){
  const format = availableFormats.find((candidate) => candidate.key === key);
  if(!format) return;
  formatApplyTarget = format;
  formatApplySelection = {};
  format.roles.forEach((role) => {
    const options = formatoRoleItems(role, studio.items);
    formatApplySelection[role.key] = options.find((item) => String(item.id) === String(role.itemId)) || options[0] || null;
  });
  formatApplyRoleIndex = 0;
  $("studioFormatApplyStatus").textContent = "";
  renderFormatApplyCurrentList();
  updateFormatApplyDescription();
  const search = $("studioFormatApplySearch");
  if(search) search.value = "";
  renderFormatApplyList("");
  const dialog = $("studioFormatApplyDialog");
  dialog.showModal();
  search?.focus();
}

async function confirmFormatApply(){
  if(!formatApplyTarget) return;
  const status = $("studioFormatApplyStatus");
  const missing = formatApplyTarget.roles.find((role) => !formatApplySelection[role.key]);
  if(missing){ status.textContent = `Sem modelo disponível pra "${missing.label || "uma das peças"}".`; return; }
  const alvo = formatApplyTarget, escolha = { ...formatApplySelection };
  $("studioFormatApplyDialog").close();
  avisoMontando(true, "Montando " + alvo.title + "…");
  try { await insertStudioFormat(alvo, escolha, null, []); } finally { avisoMontando(false); }
}

function initStudioLibraryTabs(){
  // "Formatos" abre o modal direto — não troca mais painel na barra lateral (ver comentário no HTML/
  // renderFavoritesShelf). "Itens" não tem mais nada pra alternar (é o único painel real), então fica sem
  // handler de clique.
  $("studioFormatsTab")?.addEventListener("click", openFormatsBrowseDialog);
  $("studioFormatsBrowseClose")?.addEventListener("click", () => $("studioFormatsBrowseDialog")?.close());
  $("studioFormatsBrowseSearch")?.addEventListener("input", () => renderFormatsBrowseModal());
  $("studioFormatsBrowseList")?.addEventListener("click", (event) => {
    const tipo = event.target.closest("[data-format-cat]");
    if(tipo){ formatsBrowseCat = tipo.dataset.formatCat; renderFormatsBrowseModal(); return; }
    const star = event.target.closest("[data-format-favorite]");
    if(star){ toggleFormatFavorite(star.dataset.formatFavorite); return; }
    const card = event.target.closest("[data-studio-format]");
    if(card){ $("studioFormatsBrowseDialog")?.close(); openFormatApplyDialog(card.dataset.studioFormat); }
  });
  $("studioFavoritesList")?.addEventListener("click", (event) => {
    const card = event.target.closest("[data-studio-format]");
    if(card) openFormatApplyDialog(card.dataset.studioFormat);
  });
  $("studioFormatApplyClose")?.addEventListener("click", () => $("studioFormatApplyDialog")?.close());
  $("studioFormatApplyCurrentList")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-format-apply-target-index]");
    if(!button) return;
    formatApplyRoleIndex = Number(button.dataset.formatApplyTargetIndex);
    renderFormatApplyCurrentList();
    updateFormatApplyDescription();
    const search = $("studioFormatApplySearch");
    if(search) search.value = "";
    renderFormatApplyList("");
  });
  $("studioFormatApplySearch")?.addEventListener("input", (event) => renderFormatApplyList(event.target.value));
  $("studioFormatApplyList")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-format-apply-choice]");
    const role = formatApplyActiveRole();
    if(!button || !role) return;
    const item = studio.items.find((candidate) => String(candidate.id) === button.dataset.formatApplyChoice);
    if(!item) return;
    formatApplySelection[role.key] = item;
    renderFormatApplyCurrentList();
    renderFormatApplyList($("studioFormatApplySearch")?.value || "");
  });
  $("studioFormatApplyForm")?.addEventListener("submit", (event) => { event.preventDefault(); confirmFormatApply(); });
}

// Extraído de renderLibrary() pra ser reaproveitado também pelo diálogo de
// "Trocar item" (renderSwapList() logo abaixo) — a MESMA lista de móveis,
// com o mesmo botão `data-studio-add`; quem decide se o clique ADICIONA
// (biblioteca lateral) ou TROCA (diálogo de swap) é o listener de cada
// lista, não a marcação em si.
// Cor do móvel ao lado do nome quando há mais de uma cor do mesmo móvel (senão ficariam nomes iguais).
function nomeNaBiblioteca(item){
  if(!(item.variantGroup?.length > 1)) return item.name;
  const cor = [item.cor, item.desc].filter((v) => String(v || "").trim()).join(" ");
  return cor ? `${item.name} · ${cor}` : item.name;
}

function libraryItemsMarkup(query = ""){
  const normalized = normalizeSearch(query.trim());
  const available = studio.items.filter((item) => item.glb);
  return available.length ? available.map((item) => {
    const loading = studio.modelProgress.has(String(item.id));
    const search = normalizeSearch(`${item.name} ${item.catLabel || ""}`);
    const hidden = normalized && !search.includes(normalized);
    return `
    <button type="button" class="studio-library-item ${loading ? "is-loading" : ""} ${hidden ? "hidden" : ""}" data-studio-add="${escapeHtml(item.id)}" data-search="${escapeHtml(search)}" title="${loading ? "Carregando" : "Adicionar"} ${escapeHtml(item.name)}" ${loading ? 'disabled aria-busy="true"' : ""}>
      <img src="${escapeHtml(otimizarFoto(item.photo, 120))}" alt="" loading="lazy">
      <span class="studio-library-item-text"><span>${escapeHtml(nomeNaBiblioteca(item))}</span><small class="studio-item-stock" data-stock-item="${escapeHtml(item.id)}" hidden></small></span><b aria-hidden="true">${loading ? "" : "+"}</b>
    </button>`;
  }).join("") + `<div class="studio-library-empty ${available.some((item) => !normalized || normalizeSearch(`${item.name} ${item.catLabel || ""}`).includes(normalized)) ? "hidden" : ""}">Nenhum modelo 3D disponível.</div>`
    : `<div class="studio-library-empty">Nenhum modelo 3D disponível.</div>`;
}

function renderLibrary(query = ""){
  const list = $("studioLibraryList");
  if(list) list.innerHTML = libraryItemsMarkup(query);
}

function renderSwapList(query = ""){
  const list = $("studioSwapList");
  if(list) list.innerHTML = libraryItemsMarkup(query);
}

function filterLibrary(query = ""){
  const list = $("studioLibraryList");
  const normalized = normalizeSearch(query.trim());
  let visible = 0;
  list?.querySelectorAll("[data-studio-add]").forEach((button) => {
    const match = !normalized || button.dataset.search.includes(normalized);
    button.classList.toggle("hidden", !match);
    if(match) visible += 1;
  });
  list?.querySelector(".studio-library-empty")?.classList.toggle("hidden", visible > 0);
}

function setModelLoading(item, loading, progress = 0){
  const key = String(item.id);
  if(loading) studio.modelProgress.set(key, Math.max(0, Math.min(1, progress)));
  else studio.modelProgress.delete(key);
  document.querySelectorAll(`[data-studio-add="${CSS.escape(key)}"]`).forEach((button) => {
    button.classList.toggle("is-loading", loading);
    button.toggleAttribute("disabled", loading);
    button.toggleAttribute("aria-busy", loading);
    button.title = `${loading ? "Carregando" : "Adicionar"} ${item.name}`;
    const indicator = button.querySelector(":scope > b");
    if(indicator) indicator.textContent = loading ? "" : "+";
  });
}

async function ensureScene(){
  if(studio.renderer) return;
  if(studio.scenePromise) return studio.scenePromise;
  studio.scenePromise = createScene().catch((error) => {
    studio.scenePromise = null;
    throw error;
  });
  return studio.scenePromise;
}

async function createScene(){
  if(!supportsWebGL()) throw new Error("WEBGL_UNAVAILABLE");
  const { THREE, GLTFLoader, OrbitControls, TransformControls } = await loadThree();
  THREE.Cache.enabled = true;
  const profile = studio.performance;
  const host = $("studioCanvasHost");
  host.dataset.performanceProfile = profile.tier;
  studio.scene = new THREE.Scene();
  studio.scene.background = null;
  studio.camera = new THREE.PerspectiveCamera(38, 1, .01, 200);
  studio.camera.position.set(6.4, 4.7, 7.6);

  studio.renderer = new THREE.WebGLRenderer({
    antialias: profile.antialias,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: profile.tier === "economy" ? "low-power" : "high-performance",
  });
  studio.renderer.setClearColor(0x000000, 0);
  studio.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, profile.pixelRatio));
  studio.renderer.outputColorSpace = THREE.SRGBColorSpace;
  studio.renderer.shadowMap.enabled = profile.shadows;
  studio.renderer.shadowMap.type = profile.tier === "high" ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  host.appendChild(studio.renderer.domElement);
  studio.renderer.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    showStudioLoadError("A visualização 3D foi interrompida pelo navegador.");
  });
  studio.renderer.domElement.addEventListener("webglcontextrestored", () => {
    $("studioCanvasEmpty")?.classList.toggle("hidden", studio.objects.length > 0);
    resize();
  });

  studio.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8ad9f, 2.2));
  const key = new THREE.DirectionalLight(0xfff8ed, 3.2);
  key.position.set(5, 8, 4); key.castShadow = profile.shadows; key.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
  studio.scene.add(key);
  studio.neutralFloorMaterial = new THREE.MeshStandardMaterial({ color: 0xd8d1c7, roughness: .92, metalness: 0 });
  studio.shadowFloorMaterial = new THREE.ShadowMaterial({ color: 0x463b34, opacity: .16, transparent: true });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(studio.roomWidth, studio.roomDepth), studio.neutralFloorMaterial);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = profile.shadows; floor.name = "studio-floor";
  studio.scene.add(floor); studio.floor = floor;
  const grid = new THREE.GridHelper(10, 10, 0xc2b8aa, 0xd2c9bd);
  grid.material.opacity = .2; grid.material.transparent = true; studio.scene.add(grid); studio.grid = grid;
  updateRoomPlan();

  studio.orbit = new OrbitControls(studio.camera, studio.renderer.domElement);
  studio.orbit.enableDamping = true;
  studio.orbit.target.set(0, .8, 0);
  studio.orbit.maxPolarAngle = Math.PI * .495;
  studio.orbit.screenSpacePanning = true;
  studio.orbit.zoomToCursor = false;
  studio.orbit.zoomSpeed = 1.15;
  studio.orbit.panSpeed = .9;
  studio.orbit.minDistance = .5;
  studio.orbit.maxDistance = 3000;
  studio.orbit.addEventListener("start", () => { studio.cameraFrame = null; });
  studio.transform = new TransformControls(studio.camera, studio.renderer.domElement);
  studio.transform.setMode("translate"); studio.transform.setSpace("world");
  studio.transform.showY = false;
  studio.transform.enabled = false;
  studio.transform.visible = false;
  studio.transform.addEventListener("dragging-changed", (event) => {
    studio.orbit.enabled = !event.value && shouldEnableOrbit();
  });
  studio.transform.addEventListener("objectChange", () => {
    if(studio.selected){
      const original = studio.selected.userData.catalogOriginalScale;
      if(original) studio.selected.scale.copy(original);
      keepObjectAboveFloor(studio.selected);
      validateRoomFit();
    }
  });
  studio.scene.add(studio.transform);
  studio.loader = new GLTFLoader().setMeshoptDecoder(studio.three.MeshoptDecoder);

  studio.renderer.domElement.addEventListener("pointerdown", selectFromPointer);
  studio.renderer.domElement.addEventListener("pointermove", moveSelectedFromPointer);
  studio.renderer.domElement.addEventListener("pointerup", finishDirectDrag);
  studio.renderer.domElement.addEventListener("pointercancel", finishDirectDrag);
  studio.renderer.domElement.addEventListener("dblclick", focusCameraFromPointer);
  window.addEventListener("resize", resize);
  resize();
  frameCamera("room", new THREE.Vector3(.72, .58, .82));
  new ResizeObserver(resize).observe(host);
  const loop = (time = 0) => {
    studio.raf = requestAnimationFrame(loop);
    // Com o editor de cena do projeto aberto (cenaEditor), o canvas mora no modal e o overlay do 3D Livre fica escondido.
    if(document.hidden || (!studio.cenaModal && $("catalogStudio")?.classList.contains("hidden"))) return;
    const minimumFrameTime = 1000 / studio.performance.maxFps;
    if(time - studio.lastFrameAt < minimumFrameTime) return;
    studio.lastFrameAt = time;
    studio.orbit.update();
    acompanharContornos();
    studio.renderer.render(studio.scene, studio.camera);
  };
  loop();
}

function showStudioLoadError(message){
  const empty = $("studioCanvasEmpty");
  if(!empty) return;
  empty.classList.remove("hidden");
  empty.innerHTML = `<strong>Não foi possível carregar o 3D</strong><span>${escapeHtml(message)}</span><button type="button" data-studio-retry>Tentar novamente</button>`;
}

async function openStudioScene(){
  const empty = $("studioCanvasEmpty");
  if(empty && !studio.renderer) empty.innerHTML = "<strong>Preparando o ambiente 3D</strong><span>Isso leva apenas um instante.</span>";
  try{
    await ensureScene();
    requestAnimationFrame(resize);
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if(!connection?.saveData && !/2g/.test(connection?.effectiveType || "")){
      const firstItem = studio.items.find((item) => item.glb);
      const preload = () => warmModel(firstItem);
      if("requestIdleCallback" in window) window.requestIdleCallback(preload, { timeout: 1800 });
      else window.setTimeout(preload, 500);
    }
  }catch(error){
    console.error("Falha ao iniciar painel 3D:", error);
    showStudioLoadError(error?.message === "WEBGL_UNAVAILABLE"
      ? "Ative a aceleração de hardware do navegador e recarregue a página."
      : "Confira a conexão e tente novamente.");
  }
}

function resize(){
  const host = studio.cenaModal?.host || $("studioCanvasHost");
  if(!host || !studio.renderer) return;
  const rect = host.getBoundingClientRect();
  if(rect.width < 2 || rect.height < 2) return;
  studio.camera.aspect = rect.width / rect.height;
  studio.camera.updateProjectionMatrix();
  studio.renderer.setSize(rect.width, rect.height, false);
  if(studio.cameraFrame) frameCamera(studio.cameraFrame.scope, null, false);
}

function frameCamera(scope = "composition", direction = null, measure = true){
  if(!studio.camera || !studio.orbit || !studio.three) return;
  if(measure) resize();
  const { THREE } = studio.three;
  const box = new THREE.Box3();
  const objects = scope === "selection" && studio.selected ? selecionados() : studio.objects;
  if(scope !== "room") objects.forEach(object => box.union(new THREE.Box3().setFromObject(object)));
  if(box.isEmpty()){
    box.set(new THREE.Vector3(-studio.roomWidth / 2, 0, -studio.roomDepth / 2),
      new THREE.Vector3(studio.roomWidth / 2, .1, studio.roomDepth / 2));
    studio.objects.forEach(object => box.union(new THREE.Box3().setFromObject(object)));
  }
  const offset = direction || studio.camera.position.clone().sub(studio.orbit.target);
  // Clear pending pan/rotation damping before applying an exact camera pose.
  const damping = studio.orbit.enableDamping;
  studio.orbit.enableDamping = false;
  studio.orbit.update();
  const target = fitCameraToBox(THREE, studio.camera, box, offset);
  studio.orbit.target.copy(target);
  studio.zoomFocus = null;
  studio.orbit.update();
  studio.orbit.enableDamping = damping;
  studio.cameraFrame = { scope };
  studio.renderer?.render(studio.scene, studio.camera);
}

function seededRandom(seed = 73421){
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function drawWoodPlate(context, x, y, size, vertical, index, random){
  const colors = ["#9a6542", "#a8734d", "#8b593b", "#b07b52", "#96613f", "#a56d47", "#875638"];
  const slats = 7;
  const slatSize = size / slats;
  context.save();
  context.beginPath();
  context.rect(x + 2, y + 2, size - 4, size - 4);
  context.clip();
  for(let slat = 0; slat < slats; slat += 1){
    const offset = slat * slatSize;
    context.fillStyle = colors[(index * 3 + slat) % colors.length];
    if(vertical) context.fillRect(x + offset, y, slatSize, size);
    else context.fillRect(x, y + offset, size, slatSize);
    context.strokeStyle = "rgba(255,225,184,.17)";
    context.lineWidth = 1;
    for(let grain = 0; grain < 4; grain += 1){
      context.beginPath();
      if(vertical){
        const gx = x + offset + slatSize * (.18 + random() * .64);
        context.moveTo(gx, y + random() * 24);
        context.bezierCurveTo(gx + 2, y + size * .35, gx - 2, y + size * .7, gx + 1, y + size);
      }else{
        const gy = y + offset + slatSize * (.18 + random() * .64);
        context.moveTo(x + random() * 24, gy);
        context.bezierCurveTo(x + size * .35, gy + 2, x + size * .7, gy - 2, x + size, gy + 1);
      }
      context.stroke();
    }
    context.fillStyle = "rgba(53,31,19,.42)";
    if(vertical) context.fillRect(x + offset + slatSize - 2.5, y, 2.5, size);
    else context.fillRect(x, y + offset + slatSize - 2.5, size, 2.5);
  }
  context.restore();
  context.strokeStyle = "rgba(57,35,22,.7)";
  context.lineWidth = 5;
  context.strokeRect(x + 2.5, y + 2.5, size - 5, size - 5);
}

function createFloorFinishCanvas(finish){
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  const random = seededRandom(finish === "grass" ? 9817 : finish === "sand" ? 4289 : 6421);
  if(finish === "grass"){
    context.fillStyle = "#66854a";
    context.fillRect(0, 0, 512, 512);
    for(let index = 0; index < 7000; index += 1){
      const x = random() * 512, y = random() * 512;
      const green = Math.floor(72 + random() * 62);
      context.fillStyle = `rgba(${Math.floor(green * .7)},${green},${Math.floor(green * .52)},${.2 + random() * .32})`;
      context.fillRect(x, y, 1 + random() * 1.8, 2 + random() * 4);
    }
  }else if(finish === "sand"){
    context.fillStyle = "#d8c294";
    context.fillRect(0, 0, 512, 512);
    for(let index = 0; index < 9000; index += 1){
      const shade = random() > .52 ? "110,84,48" : "255,242,204";
      context.fillStyle = `rgba(${shade},${.035 + random() * .11})`;
      const radius = .35 + random() * 1.2;
      context.beginPath();
      context.arc(random() * 512, random() * 512, radius, 0, Math.PI * 2);
      context.fill();
    }
    context.strokeStyle = "rgba(131,105,66,.09)";
    context.lineWidth = 2;
    for(let line = 0; line < 8; line += 1){
      const y = 30 + line * 64 + random() * 18;
      context.beginPath();
      context.moveTo(-20, y);
      context.bezierCurveTo(130, y - 13, 330, y + 16, 540, y - 4);
      context.stroke();
    }
  }else{
    context.fillStyle = "#68432d";
    context.fillRect(0, 0, 512, 512);
    const plateSize = 256;
    drawWoodPlate(context, 0, 0, plateSize, true, 0, random);
    drawWoodPlate(context, plateSize, 0, plateSize, false, 1, random);
    drawWoodPlate(context, 0, plateSize, plateSize, false, 2, random);
    drawWoodPlate(context, plateSize, plateSize, plateSize, true, 3, random);
  }
  return canvas;
}

function floorFinishMaterial(finish){
  if(finish === "neutral") return studio.neutralFloorMaterial;
  if(studio.floorFinishMaterials.has(finish)) return studio.floorFinishMaterials.get(finish);
  const { THREE } = studio.three;
  const texture = new THREE.CanvasTexture(createFloorFinishCanvas(finish));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(studio.performance.tier === "economy" ? 2 : 6, studio.renderer.capabilities.getMaxAnisotropy());
  const metersPerPattern = finish === "slatted-wood" ? 2 : 2.5;
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: finish === "slatted-wood" ? .76 : .98,
    metalness: 0,
  });
  material.userData.catalogMetersPerPattern = metersPerPattern;
  studio.floorFinishMaterials.set(finish, material);
  return material;
}

function updateFloorFinishScale(material = studio.floor?.material){
  const texture = material?.map;
  const meters = Number(material?.userData?.catalogMetersPerPattern);
  if(!texture || !(meters > 0)) return;
  texture.repeat.set(Math.max(.2, studio.roomWidth / meters), Math.max(.2, studio.roomDepth / meters));
  texture.needsUpdate = true;
}

function applyFloorFinish(finish, announce = false){
  if(!studio.floor || !studio.three) return;
  const next = finish === "plan" && studio.floorPlanMaterial ? "plan"
    : ["neutral", "grass", "sand", "slatted-wood"].includes(finish) ? finish : "neutral";
  studio.floorFinish = next;
  studio.floor.material = next === "plan" ? studio.floorPlanMaterial : floorFinishMaterial(next);
  updateFloorFinishScale(studio.floor.material);
  const select = $("studioFloorFinish");
  if(select) select.value = next;
  if(announce){
    const names = { neutral: "Piso neutro", grass: "Grama", sand: "Areia de praia", "slatted-wood": "Madeira ripada", plan: "Planta importada" };
    window.catalogNotify?.({ title: "Piso atualizado", message: `${names[next]} aplicado em toda a área, sem alterar as medidas.`, status: "success", duration: 4000 });
  }
}

function updateCount(){
  const host = $("studioCanvasHost");
  host?.classList.toggle("has-furniture", studio.objects.length > 0);
  if(host) host.dataset.furnitureCount = String(studio.objects.length);
  $("studioCanvasEmpty")?.classList.toggle("hidden", studio.objects.length > 0);
  document.querySelectorAll("[data-studio-selecao]").forEach((botao) => { botao.disabled = studio.objects.length < 2; });
  validateRoomFit();
}

function updateRoomPlan(){
  if(!studio.scene || !studio.three || !studio.floor) return;
  const { THREE } = studio.three;
  studio.floor.geometry.dispose();
  studio.floor.geometry = new THREE.PlaneGeometry(studio.roomWidth, studio.roomDepth);
  updateFloorFinishScale();
  if(studio.grid){
    studio.scene.remove(studio.grid);
    studio.grid.geometry?.dispose();
    studio.grid.material?.dispose();
  }
  const gridPoints = [];
  const halfWidth = studio.roomWidth / 2, halfDepth = studio.roomDepth / 2;
  for(let x = Math.ceil(-halfWidth); x <= halfWidth; x += 1) gridPoints.push(new THREE.Vector3(x, .006, -halfDepth), new THREE.Vector3(x, .006, halfDepth));
  for(let z = Math.ceil(-halfDepth); z <= halfDepth; z += 1) gridPoints.push(new THREE.Vector3(-halfWidth, .006, z), new THREE.Vector3(halfWidth, .006, z));
  studio.grid = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(gridPoints),
    new THREE.LineBasicMaterial({ color: 0xc5b9aa, transparent: true, opacity: .45 }),
  );
  studio.grid.visible = studio.gridVisible;
  studio.scene.add(studio.grid);
  if(studio.roomBorder){ studio.scene.remove(studio.roomBorder); studio.roomBorder.geometry.dispose(); studio.roomBorder.material.dispose(); }
  const w = studio.roomWidth / 2, d = studio.roomDepth / 2;
  const points = [[-w,.012,-d],[w,.012,-d],[w,.012,d],[-w,.012,d]].map((p) => new THREE.Vector3(...p));
  studio.roomBorder = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0x8b6a45 }));
  studio.scene.add(studio.roomBorder);
  updatePhotoWalls();
  validateRoomFit();
}

function validateRoomFit(){
  const status = $("studioRoomStatus");
  if(!status || !studio.three) return;
  const halfWidth = studio.roomWidth / 2, halfDepth = studio.roomDepth / 2;
  let outside = 0;
  studio.objects.forEach((object) => {
    const box = new studio.three.THREE.Box3().setFromObject(object);
    const doesNotFit = box.min.x < -halfWidth || box.max.x > halfWidth || box.min.z < -halfDepth || box.max.z > halfDepth;
    object.userData.outsideRoom = doesNotFit;
    if(doesNotFit) outside += 1;
  });
  status.classList.toggle("has-overflow", outside > 0);
  status.textContent = outside
    ? `Espaço: ${studio.roomWidth} × ${studio.roomDepth} m • ${outside} ${outside === 1 ? "item fora da planta" : "itens fora da planta"}`
    : `Espaço: ${studio.roomWidth} × ${studio.roomDepth} m${status.dataset.compact === "true" ? "" : " • Tudo dentro da planta"}`;
  if(studio.roomBorder) studio.roomBorder.material.color.setHex(outside ? 0xb43b31 : 0x8b6a45);
}

function showTopView(){
  if(!studio.camera || !studio.orbit) return;
  resize();
  studio.camera.up.set(0, 1, 0);
  studio.orbit.enableRotate = false;
  studio.orbit.minPolarAngle = 0;
  studio.orbit.maxPolarAngle = Math.PI;
  studio.orbit.enablePan = true;
  studio.orbit.enableZoom = true;
  studio.orbit.zoomToCursor = false;
  studio.orbit.mouseButtons.LEFT = studio.three.THREE.MOUSE.PAN;
  studio.orbit.mouseButtons.RIGHT = studio.three.THREE.MOUSE.PAN;
  studio.orbit.touches.ONE = studio.three.THREE.TOUCH.PAN;
  studio.orbit.touches.TWO = studio.three.THREE.TOUCH.DOLLY_PAN;
  frameCamera("room", new studio.three.THREE.Vector3(0, 1, .001));
  studio.cameraLocked = true;
  studio.orbit.enabled = !studio.rulerActive && !studio.cropActive;
  const lockButton = $("studioCameraLock");
  if(lockButton){
    lockButton.setAttribute("aria-pressed", "true");
    lockButton.textContent = "Câmera travada";
  }
  $("studioCanvasHost")?.classList.add("is-map-view");
  $("studioTopView")?.classList.add("active");
  $("studioTopView")?.setAttribute("aria-pressed", "true");
  $("studioPerspectiveView")?.classList.remove("active");
  $("studioPerspectiveView")?.setAttribute("aria-pressed", "false");
  studio.renderer?.render(studio.scene, studio.camera);
}

function showPerspectiveView(){
  if(!studio.camera || !studio.orbit || !studio.three) return;
  resize();
  studio.camera.up.set(0, 1, 0);
  studio.orbit.enabled = !studio.rulerActive && !studio.cropActive && !studio.wallDrawActive;
  studio.orbit.enableRotate = true;
  studio.orbit.enablePan = true;
  studio.orbit.enableZoom = true;
  studio.orbit.zoomToCursor = false;
  studio.orbit.screenSpacePanning = true;
  studio.orbit.mouseButtons.LEFT = studio.three.THREE.MOUSE.ROTATE;
  studio.orbit.mouseButtons.RIGHT = studio.three.THREE.MOUSE.PAN;
  studio.orbit.touches.ONE = studio.three.THREE.TOUCH.ROTATE;
  studio.orbit.touches.TWO = studio.three.THREE.TOUCH.DOLLY_PAN;
  studio.orbit.minPolarAngle = 0;
  studio.orbit.maxPolarAngle = Math.PI * .495;
  frameCamera("composition", new studio.three.THREE.Vector3(.72, .58, .82));
  studio.cameraLocked = false;
  $("studioCanvasHost")?.classList.remove("is-map-view");
  $("studioTopView")?.classList.remove("active");
  $("studioTopView")?.setAttribute("aria-pressed", "false");
  $("studioPerspectiveView")?.classList.add("active");
  $("studioPerspectiveView")?.setAttribute("aria-pressed", "true");
  const lockButton = $("studioCameraLock");
  if(lockButton){ lockButton.setAttribute("aria-pressed", "false"); lockButton.textContent = "Travar câmera"; }
  studio.renderer?.render(studio.scene, studio.camera);
}

function toggleGrid(){
  studio.gridVisible = !studio.gridVisible;
  if(studio.grid) studio.grid.visible = studio.gridVisible;
  const button = $("studioGridToggle");
  if(button){
    button.textContent = studio.gridVisible ? "Ocultar linhas" : "Mostrar linhas";
    button.setAttribute("aria-pressed", String(studio.gridVisible));
  }
}

function zoomPlan(factor){
  if(!studio.camera || !studio.orbit) return;
  studio.cameraFrame = null;
  const offset = studio.camera.position.clone().sub(studio.orbit.target);
  const nextLength = Math.max(.8, Math.min(180, offset.length() * factor));
  offset.setLength(nextLength);
  studio.camera.position.copy(studio.orbit.target).add(offset);
  studio.orbit.update();
}

function focusCameraFromPointer(event){
  if(studio.cameraLocked || studio.rulerActive || studio.cropActive) return;
  if(studio.selected){ frameCamera("selection"); return; }
  const point = floorPointFromPointer(event);
  if(!point) return;
  const offset = studio.camera.position.clone().sub(studio.orbit.target);
  studio.orbit.target.set(point.x, 0, point.z);
  studio.camera.position.copy(studio.orbit.target).add(offset);
  studio.cameraFrame = null;
  studio.orbit.update();
}

async function loadFloorPlan(file){
  if(!file) return;
  if(file.type === "application/pdf" || /\.pdf$/i.test(file.name)){
    try{
      window.catalogNotify?.({ title: "Abrindo PDF", message: "Preparando a planta em alta resolução...", status: "working", duration: 5000 });
      file = await renderPdfPage(file);
      if (!file) return;
    }catch(error){
      window.catalogNotify?.({ title: "Não foi possível abrir o PDF", message: error?.message || "Verifique o arquivo.", status: "error", duration: 12000 });
      return;
    }
  }
  if(!["image/png", "image/jpeg", "image/webp"].includes(file.type)){
    window.catalogNotify?.({ title: "Arquivo não compatível", message: "Envie a planta em PDF, PNG, JPG ou WebP.", status: "error" });
    return;
  }
  if(file.size > 15 * 1024 * 1024){
    window.catalogNotify?.({ title: "Planta muito grande", message: "Envie uma imagem de até 15 MB.", status: "error" });
    return;
  }
  let working;
  try{
    await ensureScene();
    working = window.catalogNotify?.({ title: "Lendo medidas da planta", message: "A IA está identificando cotas e limites...", status: "working", duration: 60000 });
    const planImage = await fileToDataUrl(file);
    const { data, error } = await window.CatalogCredits.invoke("studio-ai-engine", { body: {
      action: "analyze_floor_plan", empresa_id: studio.empresaId,
      catalog_token: sessionStorage.getItem("catalogo_token"), plan_image: planImage,
    }});
    if(error){
      let details = "";
      try{
        const payload = await error.context?.json();
        details = payload?.details || payload?.erro || payload?.error || "";
      }catch{ /* A resposta pode não ser JSON. */ }
      throw new Error(details || error.message || "A IA não conseguiu analisar a planta.");
    }
    if(!data?.ok) throw new Error(data?.details || data?.erro || "A IA não conseguiu analisar a planta.");
    const result = data.analysis || {};
    if(!(Number(result.width_m) > 0) || !(Number(result.depth_m) > 0)) throw new Error("As cotas principais não foram encontradas. Use uma imagem com medidas legíveis.");
    const imageSize = await getImageSize(planImage);
    const boundsWidth = Math.max(.05, Number(result.bounds?.right) - Number(result.bounds?.left));
    const boundsDepth = Math.max(.05, Number(result.bounds?.bottom) - Number(result.bounds?.top));
    const horizontalMetersPerPixel = Number(result.width_m) / (boundsWidth * imageSize.width);
    const verticalMetersPerPixel = Number(result.depth_m) / (boundsDepth * imageSize.height);
    const validScales = [horizontalMetersPerPixel, verticalMetersPerPixel].filter((value) => Number.isFinite(value) && value > 0);
    if(!validScales.length) throw new Error("Não foi possível calcular a escala da planta.");
    const metersPerPixel = validScales.length === 2 ? Math.sqrt(validScales[0] * validScales[1]) : validScales[0];
    studio.roomWidth = Number((imageSize.width * metersPerPixel).toFixed(3));
    studio.roomDepth = Number((imageSize.height * metersPerPixel).toFixed(3));
    $("studioRoomWidth").value = String(studio.roomWidth);
    $("studioRoomDepth").value = String(studio.roomDepth);
    updateRoomPlan();
    applyFloorPlanTexture(planImage);
    showTopView();
    working?.close?.();
    window.catalogNotify?.({ title: "Planta inteira dimensionada", message: `Escala calculada pelas cotas, sem cortar a imagem (${Math.round(Number(result.confidence || 0) * 100)}% de confiança).`, status: "success", duration: 12000 });
  }catch(error){
    working?.close?.();
    window.catalogNotify?.({ title: "Não foi possível medir", message: error?.message || "Confira se as cotas estão legíveis.", status: "error", duration: 12000 });
  }
}

function fileToDataUrl(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function getImageSize(src){
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = reject;
    image.src = src;
  });
}

function cropPlanImage(src, rawBounds){
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const clamp = (value, fallback) => Math.min(1, Math.max(0, Number.isFinite(Number(value)) ? Number(value) : fallback));
      const left = clamp(rawBounds?.left, 0), top = clamp(rawBounds?.top, 0);
      const right = Math.max(left + .05, clamp(rawBounds?.right, 1));
      const bottom = Math.max(top + .05, clamp(rawBounds?.bottom, 1));
      const sx = left * image.naturalWidth, sy = top * image.naturalHeight;
      const sw = Math.min(image.naturalWidth - sx, (right - left) * image.naturalWidth);
      const sh = Math.min(image.naturalHeight - sy, (bottom - top) * image.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(sw)); canvas.height = Math.max(1, Math.round(sh));
      canvas.getContext("2d").drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", .92));
    };
    image.onerror = reject; image.src = src;
  });
}

function applyFloorPlanTexture(url){
  studio.floorPlanSource = url;
  new studio.three.THREE.TextureLoader().load(url, (texture) => {
    texture.colorSpace = studio.three.THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(studio.performance.tier === "economy" ? 2 : 8, studio.renderer.capabilities.getMaxAnisotropy());
    studio.floorPlanMaterial?.map?.dispose();
    studio.floorPlanMaterial?.dispose();
    studio.floorPlanMaterial = new studio.three.THREE.MeshStandardMaterial({ map: texture, roughness: .95, metalness: 0 });
    const planOption = $("studioFloorPlanOption");
    if(planOption){ planOption.hidden = false; planOption.disabled = false; }
    applyFloorFinish("plan");
  }, undefined, () => {
    window.catalogNotify?.({ title: "Erro ao abrir planta", message: "Não foi possível ler essa imagem.", status: "error" });
  });
}

async function toggleStudioFullscreen(){
  const target = $("catalogStudio");
  if(!target) return;
  if(document.fullscreenElement) await document.exitFullscreen();
  else await target.requestFullscreen();
}

function groupMembers(object){
  const groupId = object?.userData?.catalogGroupId;
  return groupId ? studio.objects.filter((item) => item.userData.catalogGroupId === groupId) : object ? [object] : [];
}

// Seleção (dez/2026): clicar contorna o móvel (ou o bloco inteiro); Ctrl/Shift+clique e Ctrl+A juntam vários
// (studio.multi) sem precisar criar bloco. Tudo que age na seleção (mover, girar, remover, copiar, formato) usa isto.
function selecionados(){
  return studio.multi.size > 1 ? [...studio.multi].filter((object) => studio.objects.includes(object)) : groupMembers(studio.selected);
}
function selecionarVarios(objetos){
  const todos = new Set(); objetos.forEach((object) => groupMembers(object).forEach((membro) => todos.add(membro)));
  const lista = [...todos];
  selectObject(lista[0] || null, lista);
}
function selecionarTodos(){
  if(!studio.objects.length) return;
  if(studio.grouping){ studio.groupSelection = new Set(studio.objects); refreshGroupHelpers(); return; }
  selecionarVarios(studio.objects);
}
// "Criar formato" num clique só: usa o que estiver selecionado (2 ou mais) ou todos os móveis da cena.
function criarFormatoDaCena(){
  if(studio.grouping) cancelGrouping();
  if(selecionados().length < 2) selecionarTodos();
  if(selecionados().length < 2){
    window.catalogNotify?.({ title: "Coloque mais móveis", message: "Um formato precisa de pelo menos dois móveis no ambiente.", status: "error" });
    return;
  }
  openSaveFormat();
}
function copiarSelecionados(){
  const membros = selecionados();
  if(!membros.length) return false;
  studio.copiados = membros.map((object) => ({ item: object.userData.item, position: object.position.toArray(), rotation: object.rotation.y, scale: object.scale.toArray(), group: object.userData.catalogGroupId || null }));
  window.catalogNotify?.({ title: membros.length === 1 ? "Móvel copiado" : `${membros.length} móveis copiados`, message: "Ctrl + V para colar.", status: "success" });
  return true;
}
// Onde a cópia entra: ao lado do original, no primeiro lugar livre dentro do espaço (direita, esquerda, frente, fundo).
function lugarDaCopia(){
  const { THREE } = studio.three, caixa = new THREE.Box3(), M = .1;
  studio.copiados.forEach((c) => {
    const d = c.item.dimensions || {}, r = Math.max(Number(d.width) || .6, .2) / 2, p = Math.max(Number(d.depth) || .6, .2) / 2;
    const cos = Math.abs(Math.cos(c.rotation)), sen = Math.abs(Math.sin(c.rotation)), x = r * cos + p * sen, z = r * sen + p * cos;
    caixa.union(new THREE.Box3(new THREE.Vector3(c.position[0] - x, 0, c.position[2] - z), new THREE.Vector3(c.position[0] + x, 1, c.position[2] + z)));
  });
  const passoX = caixa.max.x - caixa.min.x + M, passoZ = caixa.max.z - caixa.min.z + M, w = studio.roomWidth / 2, d = studio.roomDepth / 2;
  const ocupadas = studio.objects.map((object) => new THREE.Box3().setFromObject(object));
  for(let n = 1; n <= 12; n += 1) for(const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]){
    const dx = sx * passoX * n, dz = sz * passoZ * n;
    const a = { x1: caixa.min.x + dx, x2: caixa.max.x + dx, z1: caixa.min.z + dz, z2: caixa.max.z + dz };
    if(a.x1 < -w || a.x2 > w || a.z1 < -d || a.z2 > d) continue;
    if(ocupadas.some((b) => a.x1 < b.max.x - .02 && a.x2 > b.min.x + .02 && a.z1 < b.max.z - .02 && a.z2 > b.min.z + .02)) continue;
    return [dx, dz];
  }
  return [passoX, 0];
}
let colando = false;
async function colarCopiados(){
  if(colando || !studio.copiados?.length) return;
  colando = true;
  const novos = [], grupos = new Map(), copiados = studio.copiados;
  try{
    await ensureScene();
    const [dx, dz] = lugarDaCopia();
    for(const c of copiados){
      const object = await addItem(c.item, 0, { position: [c.position[0] + dx, 0, c.position[2] + dz], rotation: c.rotation });
      object.position.y = c.position[1]; object.scale.fromArray(c.scale);
      if(c.group){ if(!grupos.has(c.group)) grupos.set(c.group, crypto.randomUUID()); object.userData.catalogGroupId = grupos.get(c.group); }
      rememberValidTransform(object); novos.push(object);
    }
  }catch(error){
    window.catalogNotify?.({ title: "Não foi possível colar tudo", message: error?.message || "Tente de novo.", status: "error" });
  }finally{ colando = false; }
  if(novos.length){ selecionarVarios(novos); validateRoomFit(); }
}

function clearGroupHelpers(){
  studio.groupHelpers.forEach((helper) => { studio.scene?.remove(helper); helper.geometry?.dispose?.(); helper.material?.dispose?.(); });
  studio.groupHelpers = [];
}

function refreshGroupHelpers(){
  clearGroupHelpers();
  if(!studio.three || studio.cenaModal) return;
  (studio.grouping ? studio.groupSelection : selecionados()).forEach((object) => {
    const helper = new studio.three.THREE.BoxHelper(object, 0xc28b46); // por cima do móvel, para o contorno aparecer inteiro
    helper.material.depthTest = false; helper.renderOrder = 10;
    studio.scene.add(helper); studio.groupHelpers.push(helper);
  });
  const count = studio.groupSelection.size;
  if($("studioGroupingCount")) $("studioGroupingCount").textContent = String(count);
  const label = $("studioGroupingBar")?.querySelector("span");
  if(label) label.lastChild.textContent = count === 1 ? " móvel selecionado" : " móveis selecionados";
}

// O contorno acompanha o móvel enquanto ele é arrastado/girado e some se o móvel saiu da cena.
function acompanharContornos(){
  studio.groupHelpers.forEach((helper) => {
    const vivo = !studio.cenaModal && studio.objects.includes(helper.object);
    helper.visible = vivo; if(vivo) helper.update();
  });
}

function toggleGrouping(){
  if(!studio.grouping && studio.multi.size > 1){ // vários já selecionados: vira bloco direto
    const groupId = crypto.randomUUID(), membros = selecionados();
    membros.forEach((object) => { object.userData.catalogGroupId = groupId; });
    selectObject(membros[0]);
    return;
  }
  if(!studio.grouping){
    studio.grouping = true;
    $("studioSaveFormatButton")?.classList.add("hidden");
    studio.groupSelection = new Set(studio.selected ? groupMembers(studio.selected) : []);
    refreshGroupHelpers();
    $("studioGroupButton").querySelector("small").textContent = "Concluir bloco";
    $("studioGroupingBar")?.classList.remove("hidden");
    window.catalogNotify?.({ title: "Selecione o bloco", message: "Clique nos outros móveis e depois em Concluir bloco.", status: "success" });
    return;
  }
  if(studio.groupSelection.size < 2){
    window.catalogNotify?.({ title: "Selecione mais móveis", message: "Um bloco precisa ter pelo menos duas peças.", status: "error" });
    return;
  }
  const groupId = crypto.randomUUID();
  studio.groupSelection.forEach((object) => { object.userData.catalogGroupId = groupId; });
  const first = [...studio.groupSelection][0];
  studio.grouping = false; clearGroupHelpers(); studio.groupSelection.clear();
  $("studioGroupingBar")?.classList.add("hidden");
  $("studioGroupButton").querySelector("small").textContent = "Criar bloco";
  selectObject(first);
}

function cancelGrouping(){
  studio.grouping = false; studio.groupSelection.clear(); clearGroupHelpers();
  $("studioGroupingBar")?.classList.add("hidden");
  if($("studioGroupButton")) $("studioGroupButton").querySelector("small").textContent = "Criar bloco";
  selectObject(studio.selected);
}

function ungroupSelected(){
  groupMembers(studio.selected).forEach((object) => { delete object.userData.catalogGroupId; });
  selectObject(studio.selected);
}

function selectedCustomWall(){
  return studio.customWalls.find((wall) => wall.id === studio.selectedCustomWallId) || null;
}

function disposeWallDrawPreview(){
  if(!studio.wallDrawPreview) return;
  studio.scene?.remove(studio.wallDrawPreview);
  studio.wallDrawPreview.traverse?.((node) => { node.geometry?.dispose?.(); node.material?.dispose?.(); });
  studio.wallDrawPreview = null;
}

function renderWallDrawPreview(start, end){
  if(!studio.scene || !studio.three || !start || !end) return;
  disposeWallDrawPreview();
  const { THREE } = studio.three;
  const group = new THREE.Group();
  group.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([start.clone().setY(.045), end.clone().setY(.045)]),
    new THREE.LineBasicMaterial({ color: 0xc84a37 }),
  ));
  for(const point of [start, end]){
    const marker = new THREE.Mesh(new THREE.SphereGeometry(.09, 14, 8), new THREE.MeshBasicMaterial({ color: 0xc84a37 }));
    marker.position.copy(point).setY(.055);
    group.add(marker);
  }
  studio.wallDrawPreview = group;
  studio.scene.add(group);
}

function renderCustomWallList(){
  const list = $("studioCustomWallList");
  if(!list) return;
  if(!studio.customWalls.length){ list.innerHTML = "<span>Nenhuma parede desenhada</span>"; return; }
  list.innerHTML = studio.customWalls.map((wall) => `
    <button type="button" class="${wall.id === studio.selectedCustomWallId ? "active" : ""} ${wall.image ? "has-photo" : ""}" data-custom-wall-id="${escapeHtml(wall.id)}">
      ${escapeHtml(wall.name)} · ${wall.length.toFixed(2).replace(".", ",")} m
    </button>`).join("");
}

function refreshCustomWallSelection(){
  const selected = selectedCustomWall();
  studio.customWalls.forEach((wall) => wall.floorLine?.material?.color?.setHex(wall === selected ? 0xc84a37 : 0x8b6a45));
  renderCustomWallList();
  $("studioCustomWallRemove")?.classList.toggle("hidden", !selected);
}

function selectCustomWall(id){
  const wall = studio.customWalls.find((candidate) => candidate.id === id);
  if(!wall) return;
  studio.selectedCustomWallId = wall.id;
  selectObject(null);
  refreshCustomWallSelection();
  refreshWallControls();
}

function updateCustomWallGeometry(wall){
  if(!wall || !studio.three) return;
  const { THREE } = studio.three;
  wall.length = wall.start.distanceTo(wall.end);
  wall.mesh.geometry.dispose();
  wall.mesh.geometry = new THREE.PlaneGeometry(wall.length, wall.height);
  wall.mesh.position.set((wall.start.x + wall.end.x) / 2, wall.height / 2, (wall.start.z + wall.end.z) / 2);
  wall.mesh.rotation.y = -Math.atan2(wall.end.z - wall.start.z, wall.end.x - wall.start.x);
  wall.floorLine.geometry.dispose();
  wall.floorLine.geometry = new THREE.BufferGeometry().setFromPoints([wall.start.clone().setY(.035), wall.end.clone().setY(.035)]);
  if(wall.image) configureWallTexture(wall, wall.length);
}

function createCustomWall(start, end){
  if(!studio.scene || !studio.three) return null;
  const { THREE } = studio.three;
  const length = start.distanceTo(end);
  if(length < .2) return null;
  const heightValue = Number($("studioWallHeight")?.value);
  const height = Number.isFinite(heightValue) ? Math.max(1, Math.min(12, heightValue)) : 3;
  const id = crypto.randomUUID();
  const name = `Parede ${++studio.wallSequence}`;
  const material = new THREE.MeshStandardMaterial({ color: 0xeee9e1, roughness: .9, metalness: 0, side: THREE.DoubleSide, transparent: true, opacity: .94 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(length, height), material);
  mesh.position.set((start.x + end.x) / 2, height / 2, (start.z + end.z) / 2);
  mesh.rotation.y = -Math.atan2(end.z - start.z, end.x - start.x);
  mesh.receiveShadow = true;
  mesh.userData.catalogCustomWallId = id;
  const floorLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([start.clone().setY(.035), end.clone().setY(.035)]),
    new THREE.LineBasicMaterial({ color: 0x8b6a45 }),
  );
  floorLine.userData.catalogCustomWallId = id;
  const wall = { id, name, start: start.clone(), end: end.clone(), length, height, mesh, floorLine, material, image: null, objectUrl: null, canvas: null, texture: null, fit: "cover", x: 50, y: 50, zoom: 1 };
  studio.customWalls.push(wall);
  studio.scene.add(mesh, floorLine);
  studio.selectedCustomWallId = id;
  refreshCustomWallSelection();
  refreshWallControls();
  return wall;
}

function wallPointFromPointer(event){
  const point = floorPointFromPointer(event);
  if(!point) return null;
  point.x = Math.max(-studio.roomWidth / 2, Math.min(studio.roomWidth / 2, point.x));
  point.z = Math.max(-studio.roomDepth / 2, Math.min(studio.roomDepth / 2, point.z));
  point.y = 0;
  return point;
}

function updateWallDrawPreview(event){
  if(!studio.wallDrawActive || studio.wallDrawPoints.length !== 1) return;
  const point = wallPointFromPointer(event);
  if(!point) return;
  renderWallDrawPreview(studio.wallDrawPoints[0], point);
  const distance = studio.wallDrawPoints[0].distanceTo(point);
  if($("studioWallDrawMessage")) $("studioWallDrawMessage").textContent = `${distance.toFixed(2).replace(".", ",")} m · clique para criar`;
}

function drawWallFromPointer(event){
  const point = wallPointFromPointer(event);
  if(!point) return;
  if(!studio.wallDrawPoints.length){
    studio.wallDrawPoints = [point.clone()];
    renderWallDrawPreview(point, point);
    if($("studioWallDrawMessage")) $("studioWallDrawMessage").textContent = "Mova o mouse e clique no final da parede";
    return;
  }
  const wall = createCustomWall(studio.wallDrawPoints[0], point);
  if(!wall){
    if($("studioWallDrawMessage")) $("studioWallDrawMessage").textContent = "A parede precisa ter pelo menos 20 cm";
    return;
  }
  studio.wallDrawPoints = [];
  disposeWallDrawPreview();
  if($("studioWallDrawMessage")) $("studioWallDrawMessage").textContent = `${wall.name} criada · clique para iniciar outra`;
}

function setWallDrawActive(active){
  studio.wallDrawActive = Boolean(active);
  studio.wallDrawPoints = [];
  disposeWallDrawPreview();
  $("studioWallDraw")?.setAttribute("aria-pressed", String(studio.wallDrawActive));
  if($("studioWallDraw")) $("studioWallDraw").textContent = studio.wallDrawActive ? "Desenhando paredes…" : "+ Desenhar parede";
  $("studioWallDrawStatus")?.classList.toggle("hidden", !studio.wallDrawActive);
  $("studioCanvasHost")?.classList.toggle("is-wall-draw-mode", studio.wallDrawActive);
  if($("studioWallDrawMessage")) $("studioWallDrawMessage").textContent = "Clique no início da parede";
  if(studio.orbit) studio.orbit.enabled = shouldEnableOrbit();
}

function toggleWallDraw(){
  const willActivate = !studio.wallDrawActive;
  if(willActivate){
    if(studio.rulerActive) toggleRuler();
    if(studio.cropActive) toggleCrop();
    studio.wallDrawActive = true;
    showTopView();
  }
  setWallDrawActive(willActivate);
}

function removeSelectedCustomWall(){
  const wall = selectedCustomWall();
  if(!wall) return;
  studio.scene?.remove(wall.mesh, wall.floorLine);
  wall.mesh.geometry?.dispose?.();
  wall.mesh.material?.dispose?.();
  wall.floorLine.geometry?.dispose?.();
  wall.floorLine.material?.dispose?.();
  wall.texture?.dispose?.();
  if(wall.objectUrl) URL.revokeObjectURL(wall.objectUrl);
  studio.customWalls = studio.customWalls.filter((candidate) => candidate !== wall);
  studio.selectedCustomWallId = null;
  refreshCustomWallSelection();
  refreshWallControls();
  window.catalogNotify?.({ title: "Parede removida", message: "A parede desenhada foi retirada do ambiente.", status: "success" });
}

let formatDraft = null;
let savingFormat = false;

// Categoria obrigatória em formato NOVO (pedido explícito do usuário) — chips de sugestão + campo livre,
// mesmo padrão já usado em "Ambientes" no módulo Projetos (texto livre com sugestões, sem tabela de lookup).
const FORMAT_CATEGORY_SUGGESTIONS = ["Lounge", "Mesa de convidados", "Mesa de bolo e doces", "Bar", "Cerimônia", "Recepção", "Buffet"];

function renderFormatCategoryChips(){
  const wrap = $("studioFormatCategoryChips");
  if(!wrap) return;
  const customFilled = Boolean($("studioFormatCategoryCustom")?.value.trim());
  wrap.innerHTML = FORMAT_CATEGORY_SUGGESTIONS.map((categoria) => `<button type="button" class="studio-format-category-chip ${!customFilled && formatCategoryChoice === categoria ? "is-active" : ""}" data-format-category-chip="${escapeHtml(categoria)}">${escapeHtml(categoria)}</button>`).join("");
}

function effectiveFormatCategory(){
  const custom = $("studioFormatCategoryCustom")?.value.trim() || "";
  return (custom || formatCategoryChoice || "").trim();
}

function openSaveFormat(){
  const members = selecionados();
  if(members.length < 2 || studio.grouping) return;
  const { THREE } = studio.three;
  const bounds = new THREE.Box3();
  members.forEach(object => bounds.expandByObject(object));
  const center = bounds.getCenter(new THREE.Vector3());
  formatDraft = members.map((object, index) => {
    const item = object.userData.item;
    // Both viewers ground the unrotated model before applying its rotation.
    // Bug real reportado pelo usuário ("clico em Salvar formato e não
    // acontece nada"): media essa caixa clonando o objeto inteiro
    // (object.clone(true)) — mas o Three.js clona `userData` via
    // `JSON.parse(JSON.stringify(...))` por baixo dos panos (ver
    // Object3D.prototype.copy), e um item com variantes de cor tem
    // `userData.item.variantGroup` como uma referência CIRCULAR (cada
    // variante aponta pro MESMO array que já a contém, ver
    // agruparVariantes() em catalogo.mjs) — JSON.stringify nunca
    // serializa isso, lançava "Converting circular structure to JSON" e
    // a exceção, sem try/catch em volta, cancelava o clique inteiro antes
    // do diálogo sequer abrir. Corrigido medindo o objeto REAL — zera
    // posição/rotação, mede, restaura — em vez de clonar; tudo síncrono
    // (sem repaint entre zerar e restaurar), então nunca aparece na tela,
    // e como nunca passa por clone()/copy(), o problema do userData
    // circular nem chega a existir.
    const originalPosition = object.position.clone();
    const originalRotation = object.rotation.clone();
    object.position.set(0, 0, 0);
    object.rotation.set(0, 0, 0);
    const grounded = new THREE.Box3().setFromObject(object);
    object.position.copy(originalPosition);
    object.rotation.copy(originalRotation);
    return { version: 2, role: `slot:${index}`, item_id: item.id,
      cat: item.cat || null, subcat: item.subcat || null, label: item.name,
      position: [object.position.x - center.x, object.position.y + grounded.min.y, object.position.z - center.z],
      rotation: object.rotation.y * 180 / Math.PI };
  });
  $("studioFormatName").value = "";
  $("studioFormatStatus").textContent = "";
  formatCategoryChoice = "";
  const categoryCustom = $("studioFormatCategoryCustom");
  if(categoryCustom) categoryCustom.value = "";
  renderFormatCategoryChips();
  $("studioFormatDescription").textContent = `${members.length} móveis, com suas posições e rotações, ficarão disponíveis pra reaplicar em qualquer ambiente.`;
  $("studioFormatDialog").showModal();
  $("studioFormatName").focus();
}

async function saveSelectedFormat(event){
  event.preventDefault();
  if(savingFormat || !formatDraft) return;
  const name = $("studioFormatName").value.trim();
  const status = $("studioFormatStatus");
  if(!name){ status.textContent = "Dê um nome ao formato."; return; }
  const categoria = effectiveFormatCategory();
  if(!categoria){ status.textContent = "Escolha uma categoria pro formato."; return; }
  if(JSON.stringify(formatDraft).length >= 20000){ status.textContent = "Este bloco é muito grande. Divida-o em formatos menores."; return; }
  savingFormat = true;
  const submit = $("studioFormatForm").querySelector('[type="submit"]');
  submit.disabled = true;
  $("studioFormatClose").disabled = true;
  status.textContent = "Salvando formato…";
  const pecas = formatDraft;
  try{
    const { data, error } = await studio.supabase.rpc("lounge_formato_salvar", {
      p_token: studio.token || null, p_empresa_id: studio.empresaId,
      p_id: null, p_nome: name, p_papeis: pecas, p_categoria: categoria,
    });
    if(error) throw error;
    $("studioFormatDialog").close();
    formatDraft = null;
    window.catalogNotify?.({ title: "Formato salvo", message: "Seu bloco já está disponível em Formatos.", status: "success" });
    // Foto de capa capturada em silêncio — ver anexarFotoDoFormato() (não altera nenhum passo visível da
    // criação, pedido explícito do usuário). Nunca bloqueia/atrasa o "finally" abaixo nem o resto do fluxo.
    anexarFotoDoFormato(data?.id, name, pecas, categoria);
  }catch(error){
    status.textContent = error?.message || "Não foi possível salvar. Tente novamente.";
  }finally{
    savingFormat = false;
    submit.disabled = false;
    $("studioFormatClose").disabled = false;
  }
}

function selectObject(object, varios = null){
  studio.selected = object || null;
  studio.multi = new Set(object && varios?.length > 1 ? varios : []);
  // vários que são exatamente um bloco = o próprio bloco
  if(studio.multi.size && groupMembers(object).length === studio.multi.size && groupMembers(object).every((o) => studio.multi.has(o))) studio.multi.clear();
  if(!studio.grouping) refreshGroupHelpers();
  $("studioSaveFormatButton")?.classList.toggle("hidden", !object || studio.grouping || selecionados().length < 2);
  $("studioSwapItemButton")?.classList.toggle("hidden", studio.multi.size > 1);
  if(object){
    studio.transform.detach();
    $("studioSelectedLabel").textContent = object.userData.item?.name || "Móvel selecionado";
    const dimensions = object.userData.item?.dimensions || {};
    const formatMeasure = (value) => Number(value) > 0 ? `${Number(value).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m` : "—";
    $("studioSelectedDimensions").textContent = `L ${formatMeasure(dimensions.width)} × A ${formatMeasure(dimensions.height)} × P ${formatMeasure(dimensions.depth)}`;
    $("studioEasyControls")?.classList.remove("hidden");
    const members = groupMembers(object);
    if(members.length > 1) $("studioSelectedLabel").textContent = `Bloco com ${members.length} móveis`;
    if(studio.multi.size > 1){ $("studioSelectedLabel").textContent = `${studio.multi.size} selecionados`; $("studioSelectedDimensions").textContent = ""; }
    $("studioUngroupButton")?.classList.toggle("hidden", members.length < 2 || studio.multi.size > 1);
    atualizarAnguloGiro();
  }else{
    studio.transform.detach();
    if($("studioSelectedDimensions")) $("studioSelectedDimensions").textContent = "";
    $("studioUngroupButton")?.classList.add("hidden");
    $("studioEasyControls")?.classList.add("hidden");
  }
}

function disposeRulerVisual(){
  if(studio.rulerVisual){
    studio.scene?.remove(studio.rulerVisual);
    studio.rulerVisual.traverse?.((node) => { node.geometry?.dispose?.(); node.material?.dispose?.(); });
    studio.rulerVisual = null;
  }
}

function clearRuler(){
  studio.rulerPoints = [];
  studio.rulerDistance = null;
  $("studioRulerCalibration")?.classList.add("hidden");
  disposeRulerVisual();
}

function renderRulerVisual(start, end, finished = false){
  if(!studio.scene || !studio.three) return;
  const { THREE } = studio.three;
  disposeRulerVisual();
  const group = new THREE.Group();
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(start.x, .06, start.z), new THREE.Vector3(end.x, .06, end.z),
  ]), new THREE.LineBasicMaterial({ color: 0xd52f25, depthTest: false }));
  line.renderOrder = 100;
  group.add(line);
  const markers = finished ? [start, end] : [start];
  for(const value of markers){
    const marker = new THREE.Mesh(new THREE.SphereGeometry(.07, 18, 18), new THREE.MeshBasicMaterial({ color: 0xd52f25, depthTest: false }));
    marker.position.set(value.x, .07, value.z);
    marker.renderOrder = 101;
    group.add(marker);
  }
  studio.rulerVisual = group;
  studio.scene.add(group);
}

function updateRulerPreview(event){
  if(!studio.rulerActive || studio.rulerPoints.length !== 1) return;
  const point = floorPointFromPointer(event);
  if(!point) return;
  const distance = studio.rulerPoints[0].distanceTo(point);
  renderRulerVisual(studio.rulerPoints[0], point);
  if($("studioRulerMessage")) $("studioRulerMessage").textContent = `${distance.toFixed(2).replace(".", ",")} m • clique para concluir`;
}

function measureFromPointer(event){
  const point = floorPointFromPointer(event);
  if(!point) return;
  if(studio.rulerPoints.length >= 2) clearRuler();
  studio.rulerPoints.push(point.clone());
  const message = $("studioRulerMessage");
  if(studio.rulerPoints.length === 1){
    renderRulerVisual(point, point);
    message.textContent = "Mova o mouse e clique no segundo ponto";
    return;
  }
  const [start, end] = studio.rulerPoints;
  const distance = start.distanceTo(end);
  studio.rulerDistance = distance;
  renderRulerVisual(start, end, true);
  message.textContent = `Régua: ${distance.toFixed(2).replace(".", ",")} m`;
  $("studioRulerCalibration")?.classList.remove("hidden");
  $("studioRulerActual")?.focus();
}

function toggleRuler(){
  studio.rulerActive = !studio.rulerActive;
  clearRuler();
  const button = $("studioRuler");
  button?.setAttribute("aria-pressed", String(studio.rulerActive));
  button?.classList.toggle("active", studio.rulerActive);
  const status = $("studioRulerStatus");
  status?.classList.toggle("hidden", !studio.rulerActive);
  $("studioCanvasHost")?.classList.toggle("is-ruler-mode", studio.rulerActive);
  if($("studioRulerMessage")) $("studioRulerMessage").textContent = "Clique no primeiro ponto";
  if(studio.orbit) studio.orbit.enabled = shouldEnableOrbit();
  if(studio.rulerActive) studio.transform?.detach();
  else studio.transform?.detach();
}

function calibrateFromRuler(){
  const actual = Number($("studioRulerActual")?.value);
  if(!(actual > 0) || !(studio.rulerDistance > 0)) return;
  const factor = actual / studio.rulerDistance;
  if(!Number.isFinite(factor) || factor < .05 || factor > 20) return;
  studio.roomWidth = Number((studio.roomWidth * factor).toFixed(3));
  studio.roomDepth = Number((studio.roomDepth * factor).toFixed(3));
  studio.objects.forEach((object) => {
    object.position.x *= factor;
    object.position.z *= factor;
    rememberValidTransform(object);
  });
  studio.customWalls.forEach((wall) => {
    wall.start.x *= factor; wall.start.z *= factor;
    wall.end.x *= factor; wall.end.z *= factor;
    updateCustomWallGeometry(wall);
  });
  $("studioRoomWidth").value = String(studio.roomWidth);
  $("studioRoomDepth").value = String(studio.roomDepth);
  updateRoomPlan();
  showTopView();
  clearRuler();
  $("studioRulerMessage").textContent = `Escala calibrada pela medida de ${actual.toFixed(2).replace(".", ",")} m`;
  window.catalogNotify?.({ title: "Escala corrigida", message: "Toda a planta foi recalculada pela medida marcada na régua.", status: "success" });
}

function selectFromPointer(event){
  if(event.button !== 0) return;
  if(studio.cenaModal) return; // no editor de cena do projeto a seleção é por clique (cenaModalPointerUp), sem arrastar nada
  if(beginWallDrag(event)) return;
  if(studio.wallDrawActive){ drawWallFromPointer(event); return; }
  if(studio.cropActive){ cropFromPointer(event); return; }
  if(studio.rulerActive){ measureFromPointer(event); return; }
  if(studio.transform.dragging || studio.transform.axis) return;
  const { THREE } = studio.three;
  const rect = studio.renderer.domElement.getBoundingClientRect();
  const pointer = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1
  );
  const ray = new THREE.Raycaster();
  ray.setFromCamera(pointer, studio.camera);
  const wallHit = ray.intersectObjects(studio.customWalls.map((wall) => wall.mesh), false)[0];
  if(wallHit?.object?.userData?.catalogCustomWallId){
    selectCustomWall(wallHit.object.userData.catalogCustomWallId);
    return;
  }
  const hits = ray.intersectObjects(studio.objects, true);
  if(!hits.length){ selectObject(null); return; }
  let root = hits[0].object;
  while(root.parent && !studio.objects.includes(root)) root = root.parent;
  if(!studio.objects.includes(root)) return;
  if(studio.grouping){
    if(studio.groupSelection.has(root)) studio.groupSelection.delete(root);
    else groupMembers(root).forEach((member) => studio.groupSelection.add(member));
    refreshGroupHelpers();
    return;
  }
  if(event.ctrlKey || event.metaKey || event.shiftKey){ // junta ou tira da seleção, sem arrastar
    const atual = new Set(selecionados()), membros = groupMembers(root), tirar = atual.has(root);
    membros.forEach((membro) => tirar ? atual.delete(membro) : atual.add(membro));
    selecionarVarios([...atual]);
    return;
  }
  if(!(studio.multi.size > 1 && studio.multi.has(root))) selectObject(root);
  const point = new studio.three.THREE.Vector3();
  const plane = new studio.three.THREE.Plane(new studio.three.THREE.Vector3(0, 1, 0), 0);
  if(ray.ray.intersectPlane(plane, point)){
    const members = selecionados();
    studio.directDrag = {
      object: root, members, plane, startPoint: point.clone(),
      starts: members.map((member) => member.position.clone()),
    };
    studio.orbit.enabled = false;
    studio.renderer.domElement.setPointerCapture?.(event.pointerId);
    studio.renderer.domElement.classList.add("is-dragging-object");
  }
}

function moveSelectedFromPointer(event){
  if(moveWallDrag(event)) return;
  if(studio.wallDrawActive){ updateWallDrawPreview(event); return; }
  if(!studio.directDrag && !studio.rulerActive && !studio.cropActive){
    const focus = floorPointFromPointer(event);
    if(focus) studio.zoomFocus = focus.clone();
  }
  if(studio.cropActive && studio.cropDrag){ updateCropSelection(event); return; }
  if(studio.rulerActive){ updateRulerPreview(event); return; }
  if(!studio.directDrag || !studio.renderer || !studio.camera) return;
  const { THREE } = studio.three;
  const rect = studio.renderer.domElement.getBoundingClientRect();
  const pointer = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  const ray = new THREE.Raycaster(); ray.setFromCamera(pointer, studio.camera);
  const point = new THREE.Vector3();
  if(!ray.ray.intersectPlane(studio.directDrag.plane, point)) return;
  const dx = point.x - studio.directDrag.startPoint.x, dz = point.z - studio.directDrag.startPoint.z;
  studio.directDrag.members.forEach((member, index) => {
    member.position.x = studio.directDrag.starts[index].x + dx;
    member.position.z = studio.directDrag.starts[index].z + dz;
    rememberValidTransform(member);
  });
  validateRoomFit();
}

function finishDirectDrag(event){
  if(studio.wallDrag){ studio.wallDrag = null; disposeWallDrawPreview(); studio.orbit.enabled = shouldEnableOrbit();  return; }
  if(studio.cropActive && studio.cropDrag){ finishCropSelection(event); return; }
  if(!studio.directDrag) return;
  studio.directDrag = null;
  studio.renderer?.domElement.classList.remove("is-dragging-object");
  if(studio.orbit) studio.orbit.enabled = shouldEnableOrbit();
}

// Giro do móvel (out/2026, pedido: "algo mais preciso, mais rápido, mais simples"): ↺/↻ giram 15° por clique (segurar
// repete), o campo mostra/aceita o ângulo exato em graus, e Q/E no teclado (Shift = 90°). O giro sempre cai num múltiplo
// do passo, para alinhar fácil. Num bloco, todos os móveis giram juntos em volta do centro do bloco, como uma peça só.
const PASSO_GIRO = 15;
function anguloSelecionado(){
  const object = studio.selected;
  if(!object) return 0;
  const graus = Math.round(-object.rotation.y * 180 / Math.PI);
  return ((graus % 360) + 360) % 360;
}
function atualizarAnguloGiro(){
  const campo = $("studioRotateAngle");
  if(campo && document.activeElement !== campo) campo.value = studio.selected ? anguloSelecionado() : "";
}
function girarSelecionado(radianos){
  if(!studio.selected || !radianos) return;
  const members = selecionados();
  if(members.length > 1){
    const centerX = members.reduce((sum, member) => sum + member.position.x, 0) / members.length;
    const centerZ = members.reduce((sum, member) => sum + member.position.z, 0) / members.length;
    const cosine = Math.cos(radianos), sine = Math.sin(radianos);
    members.forEach((member) => {
      const x = member.position.x - centerX, z = member.position.z - centerZ;
      member.position.x = centerX + x * cosine + z * sine;
      member.position.z = centerZ - x * sine + z * cosine;
      member.rotation.y += radianos;
    });
  }else studio.selected.rotation.y += radianos;
  members.forEach((member) => { keepObjectAboveFloor(member); rememberValidTransform(member); });
  validateRoomFit();
  studio.transform?.updateMatrixWorld();
  atualizarAnguloGiro();
}
function definirAnguloSelecionado(graus){
  if(!studio.selected || !Number.isFinite(graus)) return;
  const alvo = ((Math.round(graus) % 360) + 360) % 360;
  let diferenca = alvo - anguloSelecionado();
  if(diferenca > 180) diferenca -= 360;
  if(diferenca < -180) diferenca += 360;
  girarSelecionado(-diferenca * Math.PI / 180);
}
function passoGiro(sentido, passo = PASSO_GIRO){
  const atual = anguloSelecionado();
  definirAnguloSelecionado(sentido > 0 ? Math.floor(atual / passo) * passo + passo : Math.ceil(atual / passo) * passo - passo);
}

function floorPointFromPointer(event){
  if(!studio.renderer || !studio.camera || !studio.three) return null;
  const { THREE } = studio.three;
  const rect = studio.renderer.domElement.getBoundingClientRect();
  const pointer = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(pointer, studio.camera);
  const point = new THREE.Vector3();
  return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), point) ? point : null;
}

function cropImageSource(src, left, top, right, bottom){
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const sx = Math.round(left * image.naturalWidth), sy = Math.round(top * image.naturalHeight);
      const sw = Math.max(1, Math.round((right - left) * image.naturalWidth));
      const sh = Math.max(1, Math.round((bottom - top) * image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = sw; canvas.height = sh;
      canvas.getContext("2d").drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
      resolve(canvas.toDataURL("image/jpeg", .94));
    };
    image.onerror = reject; image.src = src;
  });
}

function cropFromPointer(event){
  const point = floorPointFromPointer(event);
  if(!point) return;
  const canvas = studio.renderer.domElement;
  const rect = canvas.getBoundingClientRect();
  studio.cropDrag = {
    point: point.clone(),
    pointerId: event.pointerId,
    startX: Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
    startY: Math.max(0, Math.min(rect.height, event.clientY - rect.top)),
  };
  canvas.setPointerCapture?.(event.pointerId);
  updateCropSelection(event);
  const status = $("studioCropStatus");
  if(status) status.textContent = "Arraste a caixa até o canto oposto e solte";
}

function updateCropSelection(event){
  const drag = studio.cropDrag;
  const selection = $("studioCropSelection");
  if(!drag || !selection || !studio.renderer) return;
  const canvasRect = studio.renderer.domElement.getBoundingClientRect();
  const hostRect = $("studioCanvasHost").getBoundingClientRect();
  const currentX = Math.max(0, Math.min(canvasRect.width, event.clientX - canvasRect.left));
  const currentY = Math.max(0, Math.min(canvasRect.height, event.clientY - canvasRect.top));
  selection.style.left = `${canvasRect.left - hostRect.left + Math.min(drag.startX, currentX)}px`;
  selection.style.top = `${canvasRect.top - hostRect.top + Math.min(drag.startY, currentY)}px`;
  selection.style.width = `${Math.abs(currentX - drag.startX)}px`;
  selection.style.height = `${Math.abs(currentY - drag.startY)}px`;
  selection.classList.remove("hidden");
}

async function finishCropSelection(event){
  const drag = studio.cropDrag;
  if(!drag) return;
  const canvas = studio.renderer?.domElement;
  const b = event.type === "pointercancel" ? null : floorPointFromPointer(event);
  studio.cropDrag = null;
  $("studioCropSelection")?.classList.add("hidden");
  try{ canvas?.releasePointerCapture?.(drag.pointerId); }catch{ /* A captura pode já ter sido liberada. */ }
  const status = $("studioCropStatus");
  if(!b){
    if(status) status.textContent = "Não foi possível marcar essa área. Tente novamente.";
    return;
  }
  const a = drag.point;
  const halfW = studio.roomWidth / 2, halfD = studio.roomDepth / 2;
  const minX = Math.max(-halfW, Math.min(a.x, b.x)), maxX = Math.min(halfW, Math.max(a.x, b.x));
  const minZ = Math.max(-halfD, Math.min(a.z, b.z)), maxZ = Math.min(halfD, Math.max(a.z, b.z));
  if(maxX - minX < .1 || maxZ - minZ < .1){
    if(status) status.textContent = "A área marcada é muito pequena. Clique e arraste novamente.";
    return;
  }
  const left = (minX + halfW) / studio.roomWidth, right = (maxX + halfW) / studio.roomWidth;
  const top = (halfD - maxZ) / studio.roomDepth, bottom = (halfD - minZ) / studio.roomDepth;
  try{
    const cropped = await cropImageSource(studio.floorPlanSource, left, top, right, bottom);
    const centerX = (minX + maxX) / 2, centerZ = (minZ + maxZ) / 2;
    studio.objects.forEach((object) => { object.position.x -= centerX; object.position.z -= centerZ; rememberValidTransform(object); });
    studio.customWalls.forEach((wall) => {
      wall.start.x -= centerX; wall.start.z -= centerZ;
      wall.end.x -= centerX; wall.end.z -= centerZ;
      updateCustomWallGeometry(wall);
    });
    studio.roomWidth = Number((maxX - minX).toFixed(3)); studio.roomDepth = Number((maxZ - minZ).toFixed(3));
    $("studioRoomWidth").value = String(studio.roomWidth); $("studioRoomDepth").value = String(studio.roomDepth);
    updateRoomPlan(); applyFloorPlanTexture(cropped); showTopView();
    window.catalogNotify?.({ title: "Planta recortada", message: "As bordas foram removidas sem alterar a escala em metros.", status: "success" });
  }catch{ window.catalogNotify?.({ title: "Falha ao recortar", message: "Não foi possível processar essa área.", status: "error" }); }
  toggleCrop();
}

function toggleCrop(){
  if(!studio.floorPlanSource){ window.catalogNotify?.({ title: "Importe uma planta", message: "Adicione uma planta antes de usar o recorte.", status: "error" }); return; }
  studio.cropActive = !studio.cropActive;
  studio.cropDrag = null;
  $("studioCropSelection")?.classList.add("hidden");
  if(studio.cropActive && studio.rulerActive) toggleRuler();
  $("studioCrop")?.classList.toggle("active", studio.cropActive);
  $("studioCrop")?.setAttribute("aria-pressed", String(studio.cropActive));
  $("studioCropStatus")?.classList.toggle("hidden", !studio.cropActive);
  $("studioCanvasHost")?.classList.toggle("is-crop-mode", studio.cropActive);
  if($("studioCropStatus")) $("studioCropStatus").textContent = "Clique, arraste e solte para marcar a área que deseja manter";
  if(studio.orbit) studio.orbit.enabled = shouldEnableOrbit();
  studio.transform?.detach();
  if(studio.cropActive) showTopView();
}

function loadModelTemplate(item, onProgress){
  const key = String(item.glb || "");
  if(studio.modelCache.has(key)) return Promise.resolve(studio.modelCache.get(key));
  if(studio.modelLoads.has(key)) return studio.modelLoads.get(key);
  const load = (async () => {
    const source = typeof window.catalogLoadModelAsset === "function"
      ? await window.catalogLoadModelAsset(key, onProgress)
      : key;
    return new Promise((resolve, reject) => {
      studio.loader.load(source, (gltf) => {
        gltf.scene.userData.catalogSourceUrl = source;
        triangulosDoModelo(gltf.scene);
        studio.modelCache.set(key, gltf.scene);
        resolve(gltf.scene);
      }, (event) => {
        if(source === key && event?.lengthComputable && event.total > 0) onProgress?.(event.loaded / event.total);
      }, reject);
    });
  })().finally(() => studio.modelLoads.delete(key));
  studio.modelLoads.set(key, load);
  return load;
}

function disposeTemplate(template){
  template?.traverse?.((node) => {
    node.geometry?.dispose?.();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    materials.filter(Boolean).forEach((material) => {
      Object.values(material).forEach((value) => { if(value?.isTexture) value.dispose?.(); });
      material.dispose?.();
    });
  });
  const source = template?.userData?.catalogSourceUrl;
  if(source) studio.three?.THREE.Cache.remove(source);
}

// Proteção contra cena pesada (bug real: "Mesa Nice 10 Lugares" travava — a Cadeira Katrina tinha ~970 mil
// triângulos, 10 cópias = ~10 milhões, desenhados 2× por quadro por causa da sombra). Conta os triângulos da cena e,
// acima de um limite, tira a sombra projetada dos móveis (corta o passe de sombra) e baixa a resolução do desenho.
// Volta ao normal sozinho quando a cena fica leve de novo. A correção de verdade é o modelo leve (ver CLAUDE.md).
const CENA_PESADA_TRIANGULOS = 1_500_000;
function triangulosDoModelo(root){
  if(Number.isFinite(root.userData.catalogTris)) return root.userData.catalogTris;
  let total = 0;
  root.traverse((node) => {
    const g = node.isMesh ? node.geometry : null;
    if(g) total += (g.index ? g.index.count : g.attributes.position?.count || 0) / 3;
  });
  root.userData.catalogTris = total;
  return total;
}
function ajustarCargaDaCena(){
  if(!studio.renderer) return;
  const total = studio.objects.reduce((soma, object) => soma + triangulosDoModelo(object), 0);
  const pesada = total > CENA_PESADA_TRIANGULOS;
  studio.cenaPesada = pesada;
  const sombra = studio.performance.shadows && !pesada;
  studio.objects.forEach((object) => object.traverse((node) => { if(node.isMesh) node.castShadow = sombra; }));
  const ratio = pesada ? 1 : studio.performance.pixelRatio;
  const alvo = Math.min(devicePixelRatio || 1, ratio);
  if(studio.renderer.getPixelRatio() !== alvo){ studio.renderer.setPixelRatio(alvo); resize(); }
}

function trimModelTemplateCache(){
  ajustarCargaDaCena();
  const limit = studio.performance.tier === "economy" ? 3 : 6;
  if(studio.modelCache.size <= limit) return;
  const activeUrls = new Set(studio.objects.map((object) => String(object.userData.item?.glb || "")));
  for(const [url, template] of studio.modelCache){
    if(activeUrls.has(url)) continue;
    studio.modelCache.delete(url);
    disposeTemplate(template);
    if(studio.modelCache.size <= limit) break;
  }
}

function warmModel(item){
  if(!item?.glb || !studio.loader || studio.modelCache.has(String(item.glb))) return;
  loadModelTemplate(item).catch(() => { /* O clique normal exibe o erro e permite nova tentativa. */ });
}

async function addItem(item, attempt = 0, placement = null){
  setModelLoading(item, true);
  try{
    await ensureScene();
    const template = await loadModelTemplate(item, (progress) => setModelLoading(item, true, progress));
    const root = template.clone(true);
    root.userData.item = item;
    root.traverse((node) => {
      if(node.isMesh){
        node.castShadow = studio.performance.shadows;
        node.receiveShadow = studio.performance.shadows;
      }
    });
    // O cadastro usa metros. Ajustamos cada eixo do GLB uma única vez para que
    // largura, altura e profundidade coincidam com as dimensões comerciais.
    const sourceBox = new studio.three.THREE.Box3().setFromObject(root);
    const sourceSize = sourceBox.getSize(new studio.three.THREE.Vector3());
    const dimensions = item.dimensions || {};
    const axisScale = (target, current) => Number(target) > 0 && current > 0 ? Number(target) / current : 1;
    root.scale.multiply(new studio.three.THREE.Vector3(
      axisScale(dimensions.width, sourceSize.x),
      axisScale(dimensions.height, sourceSize.y),
      axisScale(dimensions.depth, sourceSize.z),
    ));
    root.userData.catalogOriginalScale = root.scale.clone();
    root.userData.catalogDimensions = dimensions;
    const normalized = new studio.three.THREE.Box3().setFromObject(root);
    const position = placement?.position || [(studio.objects.length % 3 - 1) * 2.2, 0, Math.floor(studio.objects.length / 3) * -1.8];
    root.position.set(position[0], position[1] - normalized.min.y, position[2]);
    if(Number.isFinite(placement?.rotation)) root.rotation.y = placement.rotation;
    studio.scene.add(root); studio.objects.push(root); selectObject(root); updateCount();
    rememberValidTransform(root);
    trimModelTemplateCache();
    setModelLoading(item, false);
    if(!placement && !studio.cenaModal) frameCamera("composition");
    return root;
  }catch(error){
    console.warn("Falha ao carregar GLB no estúdio:", error);
    if(attempt < 1){
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      return addItem(item, attempt + 1, placement);
    }
    setModelLoading(item, false);
    const empty = $("studioCanvasEmpty");
    if(empty && studio.objects.length === 0){
      empty.classList.remove("hidden");
      empty.innerHTML = `<strong>Modelo indisponível</strong><span>Não foi possível abrir ${escapeHtml(item.name)}. Selecione-o novamente para tentar.</span>`;
    }
    throw error;
  }
}

function removeSelected(){
  if(!studio.selected) return;
  studio.transform.detach();
  const removing = new Set(selecionados());
  removing.forEach((object) => studio.scene.remove(object));
  studio.objects = studio.objects.filter((object) => !removing.has(object));
  studio.selected = null; studio.multi.clear(); clearGroupHelpers(); updateCount(); trimModelTemplateCache();
}

// Pedido explícito do usuário: "eu quero que seja possivel eu trocar um
// item de um formato pronto, por exemplo na composicao eu criei com uma
// modelo de sofa, mas depois eu quero alterar esse modelo de sofa por
// outro sem desfazer o formato" — troca só o MODELO 3D da peça
// selecionada (novo .glb, nova escala pelas dimensões do item novo, já
// calculada dentro de addItem()), preservando a posição (X/Z) e o giro
// (rotação em Y) exatos e, principalmente, o `catalogGroupId` — se a
// peça fazia parte de um bloco/formato, a peça nova entra no MESMO
// bloco, sem precisar desfazer/refazer o agrupamento. Posição Y sempre
// recalculada do zero (`position[1]=0`, o mesmo "nível do chão" que
// QUALQUER peça nova já usa) em vez de copiada da peça antiga — modelos
// diferentes têm alturas/origens de geometria diferentes, copiar o Y
// antigo poderia deixar a peça nova flutuando ou afundada.
async function trocarItemSelecionado(newItem){
  const old = studio.selected;
  if(!old || !newItem) return null;
  const groupId = old.userData.catalogGroupId;
  const placement = { position: [old.position.x, 0, old.position.z], rotation: old.rotation.y };
  const added = await addItem(newItem, 0, placement);
  if(groupId) added.userData.catalogGroupId = groupId;
  studio.scene.remove(old);
  studio.objects = studio.objects.filter((object) => object !== old);
  selectObject(added);
  trimModelTemplateCache();
  return added;
}

// Pedido explícito do usuário, reforçado depois de ver a 1ª versão (só um
// alvo, o que estava selecionado no canvas): "eu posso trocar qualquer
// peça de qualquer lugar do formato, não só o sofá" — o diálogo passou a
// ter DUAS colunas: à esquerda TODAS as peças do bloco/formato ao qual a
// peça selecionada pertence (groupMembers, retorna só ela mesma se não
// estiver agrupada), clicável pra escolher qual delas é o alvo da troca;
// à direita, o catálogo de sempre pra escolher o modelo novo. `swapGroup*`
// é estado só deste diálogo (não faz parte de `studio`, que é o estado da
// CENA) — só existe enquanto ele está aberto, recalculado do zero a cada
// abertura. Depois de trocar, o diálogo continua aberto (não fecha
// sozinho) e a lista da esquerda já mostra a peça nova no lugar da
// antiga — dá pra trocar mais de uma peça do mesmo formato numa sessão só
// sem precisar fechar e reabrir pra cada uma.
let swapGroupMembers = [];
let swapTargetIndex = 0;
let swappingItem = false;

function renderSwapCurrentList(){
  const list = $("studioSwapCurrentList");
  if(!list) return;
  list.innerHTML = swapGroupMembers.map((object, index) => {
    const item = object.userData.item;
    const active = index === swapTargetIndex;
    return `
    <button type="button" class="studio-library-item ${active ? "is-active" : ""}" data-swap-target-index="${index}" aria-pressed="${active}" title="${escapeHtml(item?.name || "Peça")}">
      <img src="${escapeHtml(otimizarFoto(item?.photo, 120))}" alt="" loading="lazy">
      <span>${escapeHtml(item?.name || "Peça")}</span><b aria-hidden="true">${active ? "✓" : ""}</b>
    </button>`;
  }).join("");
}

function updateSwapDescription(){
  const description = $("studioSwapDescription");
  if(!description) return;
  const target = swapGroupMembers[swapTargetIndex]?.userData.item;
  description.textContent = swapGroupMembers.length > 1
    ? `Escolha à esquerda qual peça do formato trocar — agora: "${target?.name || "peça selecionada"}" — e à direita o novo modelo. A posição e o giro de cada peça continuam os mesmos.`
    : `Escolha o novo modelo pra "${target?.name || "a peça selecionada"}". A posição e o giro continuam os mesmos.`;
}

function openSwapDialog(){
  if(!studio.selected) return;
  const dialog = $("studioSwapDialog");
  if(!dialog) return;
  swapGroupMembers = groupMembers(studio.selected);
  swapTargetIndex = Math.max(0, swapGroupMembers.indexOf(studio.selected));
  renderSwapCurrentList();
  updateSwapDescription();
  const search = $("studioSwapSearch");
  if(search) search.value = "";
  renderSwapList("");
  dialog.showModal();
  search?.focus();
}

function keepObjectAboveFloor(object){
  if(!object || !studio.three) return;
  object.updateMatrixWorld(true);
  const box = new studio.three.THREE.Box3().setFromObject(object);
  if(Number.isFinite(box.min.y) && box.min.y < 0){
    object.position.y += -box.min.y;
    object.updateMatrixWorld(true);
  }
}

function applyEasyAction(action){
  const object = studio.selected;
  if(!object) return;
  const step = .28;
  if(action === "left") object.position.x -= step;
  if(action === "right") object.position.x += step;
  if(action === "back") object.position.z -= step;
  if(action === "front") object.position.z += step;
  if(action === "up") object.position.y += step;
  if(action === "down") object.position.y -= step;
  if(action === "rotate-left") object.rotation.y -= Math.PI / 12;
  if(action === "rotate-right") object.rotation.y += Math.PI / 12;
  if(action === "remove") removeSelected();
  if(studio.selected) keepObjectAboveFloor(studio.selected);
  if(studio.selected) rememberValidTransform(studio.selected);
  validateRoomFit();
  studio.transform?.updateMatrixWorld();
}

const PRESETS = {
  lounge: {
    title: "Lounge compacto",
    description: "Escolha as peças; o formato compacto padrão será montado automaticamente e sem sobreposições.",
    fields: [
      ["sofa", "Sofá", /sof[aá]/i, true], ["armchair", "Poltrona", /poltrona/i, true],
      ["center", "Mesa de centro", /mesa.*centro|centro.*mesa/i], ["side", "Mesa lateral/canto", /mesa.*(lateral|canto)|(lateral|canto).*mesa/i],
      ["console", "Aparador", /aparador/i],
    ],
  },
  "guest-table": {
    title: "Mesa de convidados",
    description: "Selecione uma mesa e uma cadeira; todas as cadeiras serão distribuídas de uma só vez.",
    fields: [["table", "Mesa", /mesa/i, true], ["chair", "Cadeira", /cadeira/i, true]],
  },
};

function matchingItems(pattern){
  return studio.items.filter((item) => item.glb && pattern.test(`${item.catLabel || ""} ${item.name || ""}`));
}

function itemPicker([key, label, pattern, required]){
  const options = matchingItems(pattern);
  return `<fieldset class="studio-picker" data-picker="${escapeHtml(key)}">
    <div class="studio-picker-heading">
      <div><legend>${escapeHtml(label)}${required ? " *" : ""}</legend><small>${options.length} ${options.length === 1 ? "item" : "itens"}</small></div>
      <label class="studio-picker-search"><span aria-hidden="true">⌕</span><input type="search" data-picker-search placeholder="Pesquisar ${escapeHtml(label.toLocaleLowerCase("pt-BR"))}" autocomplete="off"></label>
    </div>
    <div class="studio-picker-items">
      ${required ? "" : `<label class="studio-picker-card studio-picker-none"><input type="radio" name="${key}" value="" checked><span>Não adicionar</span></label>`}
      ${options.map((item) => `<label class="studio-picker-card" data-picker-item data-search="${escapeHtml(normalizeSearch(`${item.name} ${item.catLabel || ""}`))}">
        <input type="radio" name="${key}" value="${escapeHtml(item.id)}" ${required ? "required" : ""}>
        <img src="${escapeHtml(otimizarFoto(item.photo, 160))}" alt="${escapeHtml(item.name)}" loading="lazy">
        <span>${escapeHtml(item.name)}</span><b>Selecionado</b>
      </label>`).join("")}
      <p class="studio-picker-empty hidden">Nenhum item encontrado nesta busca.</p>
    </div>
  </fieldset>`;
}

function loungeDiagram(){
  return `<section class="studio-lounge-diagram" aria-label="Esquema de posicionamento do lounge">
    <div class="studio-diagram-copy"><span>Formato padrão</span><strong>Lounge compacto</strong><small>Poltronas junto às pontas do sofá, voltadas para o centro e sem sobreposições.</small></div>
    <div class="studio-diagram-floor">
      <div class="diagram-piece diagram-console" data-diagram-role="console" data-diagram-optional="console">Aparador</div>
      <div class="diagram-piece diagram-sofa" data-diagram-role="sofa">Sofá</div>
      <div class="diagram-piece diagram-side diagram-side-left" data-diagram-role="side" data-diagram-optional="side">Mesa lateral</div>
      <div class="diagram-piece diagram-side diagram-side-right" data-diagram-role="side" data-diagram-optional="side">Mesa lateral</div>
      <div class="diagram-piece diagram-chair diagram-chair-left-one" data-diagram-role="armchair" data-rotation="90">Poltrona<i>FRENTE ↑</i><button type="button" data-diagram-rotate title="Segure e arraste para girar" aria-label="Girar poltrona livremente">↻</button></div>
      <div class="diagram-piece diagram-chair diagram-chair-left-two" data-diagram-role="armchair" data-rotation="90" data-diagram-second>Poltrona<i>FRENTE ↑</i><button type="button" data-diagram-rotate title="Segure e arraste para girar" aria-label="Girar poltrona livremente">↻</button></div>
      <div class="diagram-piece diagram-chair diagram-chair-right-one" data-diagram-role="armchair" data-rotation="-90">Poltrona<i>FRENTE ↑</i><button type="button" data-diagram-rotate title="Segure e arraste para girar" aria-label="Girar poltrona livremente">↻</button></div>
      <div class="diagram-piece diagram-chair diagram-chair-right-two" data-diagram-role="armchair" data-rotation="-90" data-diagram-second>Poltrona<i>FRENTE ↑</i><button type="button" data-diagram-rotate title="Segure e arraste para girar" aria-label="Girar poltrona livremente">↻</button></div>
      <div class="diagram-piece diagram-center" data-diagram-role="center" data-diagram-optional="center">Mesa de centro</div>
    </div>
  </section>`;
}

function bindDiagramDragging(){
  const floor = document.querySelector(".studio-diagram-floor");
  if(!floor) return;
  floor.querySelectorAll(".diagram-piece").forEach((piece) => {
    const floorRect = floor.getBoundingClientRect(), pieceRect = piece.getBoundingClientRect();
    piece.dataset.x = String((pieceRect.left + pieceRect.width / 2 - floorRect.left) / floorRect.width);
    piece.dataset.z = String((pieceRect.top + pieceRect.height / 2 - floorRect.top) / floorRect.height);
    const rotateHandle = piece.querySelector("[data-diagram-rotate]");
    rotateHandle?.addEventListener("pointerdown", (event) => {
      event.preventDefault(); event.stopPropagation();
      rotateHandle.setPointerCapture(event.pointerId);
      piece.classList.add("is-rotating");
      const rotate = (moveEvent) => {
        const bounds = piece.getBoundingClientRect();
        const centerX = bounds.left + bounds.width / 2, centerY = bounds.top + bounds.height / 2;
        const degrees = Math.atan2(moveEvent.clientY - centerY, moveEvent.clientX - centerX) * 180 / Math.PI + 90;
        const previousRotation = piece.dataset.rotation, previousTransform = piece.style.transform;
        piece.dataset.rotation = String(Number(degrees.toFixed(1)));
        piece.style.transform = piece.dataset.dragged === "true"
          ? `translate(-50%,-50%) rotate(${piece.dataset.rotation}deg)`
          : `rotate(${piece.dataset.rotation}deg)`;
        const current = piece.getBoundingClientRect();
        const collision = [...floor.querySelectorAll(".diagram-piece:not(.hidden):not(.is-disabled)")].some((other) => {
          if(other === piece) return false;
          const target = other.getBoundingClientRect(), gap = 6;
          return current.left < target.right + gap && current.right + gap > target.left && current.top < target.bottom + gap && current.bottom + gap > target.top;
        });
        if(collision){ piece.dataset.rotation = previousRotation; piece.style.transform = previousTransform; }
      };
      const finish = () => {
        piece.classList.remove("is-rotating");
        rotateHandle.removeEventListener("pointermove", rotate);
        rotateHandle.removeEventListener("pointerup", finish);
        rotateHandle.removeEventListener("pointercancel", finish);
      };
      rotateHandle.addEventListener("pointermove", rotate);
      rotateHandle.addEventListener("pointerup", finish);
      rotateHandle.addEventListener("pointercancel", finish);
    });
    piece.addEventListener("pointerdown", (event) => {
      event.preventDefault(); piece.setPointerCapture(event.pointerId); piece.classList.add("is-dragging");
      const move = (moveEvent) => {
        const bounds = floor.getBoundingClientRect(), own = piece.getBoundingClientRect();
        const previous = { left: piece.style.left, top: piece.style.top, right: piece.style.right, transform: piece.style.transform, x: piece.dataset.x, z: piece.dataset.z, dragged: piece.dataset.dragged };
        const x = Math.max(own.width / 2, Math.min(bounds.width - own.width / 2, moveEvent.clientX - bounds.left));
        const y = Math.max(own.height / 2, Math.min(bounds.height - own.height / 2, moveEvent.clientY - bounds.top));
        piece.style.left = `${x}px`; piece.style.top = `${y}px`; piece.style.right = "auto";
        piece.dataset.dragged = "true";
        piece.style.transform = piece.dataset.rotation ? `translate(-50%,-50%) rotate(${piece.dataset.rotation}deg)` : "translate(-50%,-50%)";
        piece.dataset.x = String(x / bounds.width); piece.dataset.z = String(y / bounds.height);
        const current = piece.getBoundingClientRect();
        const collision = [...floor.querySelectorAll(".diagram-piece:not(.hidden):not(.is-disabled)")].some((other) => {
          if(other === piece) return false;
          const target = other.getBoundingClientRect(), gap = 6;
          return current.left < target.right + gap && current.right + gap > target.left && current.top < target.bottom + gap && current.bottom + gap > target.top;
        });
        if(collision){
          piece.style.left = previous.left; piece.style.top = previous.top; piece.style.right = previous.right; piece.style.transform = previous.transform;
          piece.dataset.x = previous.x; piece.dataset.z = previous.z; piece.dataset.dragged = previous.dragged;
        }
      };
      const end = () => { piece.classList.remove("is-dragging"); piece.removeEventListener("pointermove", move); piece.removeEventListener("pointerup", end); };
      piece.addEventListener("pointermove", move); piece.addEventListener("pointerup", end);
    });
  });
}

function diagramPlacement(role, index, sofaSize){
  const pieces = [...document.querySelectorAll(`[data-diagram-role="${role}"]:not(.hidden)`)];
  const piece = pieces[index];
  if(!piece) return null;
  const spanX = Math.max(5, sofaSize.width * 2.5), spanZ = Math.max(4, sofaSize.depth * 5);
  return {
    position: [(Number(piece.dataset.x) - .5) * spanX, 0, (Number(piece.dataset.z) - .23) * spanZ],
    rotation: Number(piece.dataset.rotation || 0) * Math.PI / 180,
  };
}

function diagramPiece(role, index){
  return [...document.querySelectorAll(`[data-diagram-role="${role}"]:not(.hidden)`)][index] || null;
}

function updateLoungeDiagram(){
  const form = $("studioPresetForm");
  const diagram = form?.querySelector(".studio-lounge-diagram");
  if(!diagram) return;
  const data = new FormData(form);
  diagram.querySelectorAll("[data-diagram-second]").forEach((piece) => piece.classList.toggle("hidden", Number(data.get("armchairCount") || 1) < 2));
  diagram.querySelectorAll("[data-diagram-optional]").forEach((piece) => piece.classList.toggle("is-disabled", !data.get(piece.dataset.diagramOptional)));
}

function openPreset(type){
  const preset = PRESETS[type];
  if(!preset) return;
  const dialog = $("studioPresetDialog");
  dialog.dataset.preset = type;
  $("studioPresetTitle").textContent = preset.title;
  $("studioPresetDescription").textContent = preset.description;
  $("studioPresetFields").innerHTML = (type === "lounge" ? loungeDiagram() : "") + preset.fields.map(itemPicker).join("") + (type === "lounge"
    ? `<label class="studio-preset-quantity">Poltronas por lado<select name="armchairCount"><option value="1">1 de cada lado</option><option value="2">2 de cada lado</option></select></label>`
    : `<label class="studio-preset-quantity">Lugares<select name="chairCount"><option>4</option><option selected>6</option><option>8</option><option>10</option><option>12</option></select></label>`);
  $("studioPresetStatus").textContent = "";
  updateLoungeDiagram();
  dialog.showModal();
  requestAnimationFrame(bindDiagramDragging);
}

function selectedItem(form, name){
  const id = new FormData(form).get(name);
  return studio.items.find((item) => String(item.id) === String(id));
}

function footprint(object){
  const box = new studio.three.THREE.Box3().setFromObject(object);
  const size = box.getSize(new studio.three.THREE.Vector3());
  return { width: size.x, depth: size.z };
}

function ensureFurnitureSpacing(object, clearance = .3, candidates = studio.objects){
  if(!object || !studio.three) return;
  const { THREE } = studio.three;
  for(let attempt = 0; attempt < 10; attempt++){
    object.updateMatrixWorld(true);
    const current = new THREE.Box3().setFromObject(object);
    let collision = null;
    for(const other of candidates){
      if(other === object) continue;
      other.updateMatrixWorld(true);
      const otherBox = new THREE.Box3().setFromObject(other);
      const overlapX = Math.min(current.max.x, otherBox.max.x) - Math.max(current.min.x, otherBox.min.x) + clearance;
      const overlapZ = Math.min(current.max.z, otherBox.max.z) - Math.max(current.min.z, otherBox.min.z) + clearance;
      if(overlapX > 0 && overlapZ > 0){ collision = { otherBox, overlapX, overlapZ }; break; }
    }
    if(!collision) break;
    const center = current.getCenter(new THREE.Vector3());
    const otherCenter = collision.otherBox.getCenter(new THREE.Vector3());
    if(collision.overlapX < collision.overlapZ) object.position.x += (center.x >= otherCenter.x ? 1 : -1) * collision.overlapX;
    else object.position.z += (center.z >= otherCenter.z ? 1 : -1) * collision.overlapZ;
  }
  keepObjectAboveFloor(object);
  rememberValidTransform(object);
}

function placePresetWithoutOverlap(objects, existing, clearance = .35){
  if(!objects.length || !studio.three) return false;
  const { THREE } = studio.three;
  const groupBox = new THREE.Box3();
  objects.forEach((object) => { object.updateMatrixWorld(true); groupBox.union(new THREE.Box3().setFromObject(object)); });
  const size = groupBox.getSize(new THREE.Vector3());
  const center = groupBox.getCenter(new THREE.Vector3());
  const margin = .2;
  const minX = -studio.roomWidth / 2 + size.x / 2 + margin;
  const maxX = studio.roomWidth / 2 - size.x / 2 - margin;
  const minZ = -studio.roomDepth / 2 + size.z / 2 + margin;
  const maxZ = studio.roomDepth / 2 - size.z / 2 - margin;
  if(minX > maxX || minZ > maxZ) return false;
  const existingBoxes = existing.map((object) => {
    object.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(object).expandByVector(new THREE.Vector3(clearance, 0, clearance));
  });
  const columns = Math.min(32, Math.max(2, Math.ceil((maxX - minX) / Math.max(.5, size.x / 4))));
  const rows = Math.min(32, Math.max(2, Math.ceil((maxZ - minZ) / Math.max(.5, size.z / 4))));
  const candidates = [];
  for(let row = 0; row <= rows; row++) for(let column = 0; column <= columns; column++){
    const x = minX + (maxX - minX) * column / columns;
    const z = minZ + (maxZ - minZ) * row / rows;
    candidates.push({ x, z, distance: x * x + z * z });
  }
  candidates.push({ x: Math.max(minX, Math.min(maxX, 0)), z: Math.max(minZ, Math.min(maxZ, 0)), distance: 0 });
  candidates.sort((a, b) => a.distance - b.distance);
  const target = candidates.find((candidate) => {
    const shifted = groupBox.clone().translate(new THREE.Vector3(candidate.x - center.x, 0, candidate.z - center.z));
    return existingBoxes.every((box) => !shifted.intersectsBox(box));
  });
  if(!target) return false;
  const dx = target.x - center.x, dz = target.z - center.z;
  objects.forEach((object) => {
    object.position.x += dx;
    object.position.z += dz;
    keepObjectAboveFloor(object);
    rememberValidTransform(object);
  });
  return true;
}

function rememberValidTransform(object){
  object.userData.catalogValidPosition = object.position.clone();
  object.userData.catalogValidRotation = object.rotation.clone();
}

async function buildPreset(form){
  const type = $("studioPresetDialog").dataset.preset;
  const data = new FormData(form);
  const status = $("studioPresetStatus");
  status.textContent = "Montando composição...";
  const existing = [...studio.objects];
  const added = [];
  try{
    if(type === "guest-table"){
      const tableObject = await addItem(selectedItem(form, "table"), 0, { position: [0, 0, 0] });
      added.push(tableObject);
      const chair = selectedItem(form, "chair");
      const count = Number(data.get("chairCount"));
      const tableSize = footprint(tableObject);
      for(let i = 0; i < count; i++){
        const angle = i * Math.PI * 2 / count;
        const radiusX = tableSize.width / 2 + .72;
        const radiusZ = tableSize.depth / 2 + .72;
        const chairObject = await addItem(chair, 0, { position: [Math.sin(angle) * radiusX, 0, Math.cos(angle) * radiusZ], rotation: angle + Math.PI });
        added.push(chairObject);
        ensureFurnitureSpacing(chairObject, .25, added);
      }
    }else{
      const sofa = selectedItem(form, "sofa");
      const armchair = selectedItem(form, "armchair");
      const sofaObject = await addItem(sofa, 0, { position: [0, 0, 0], rotation: 0 });
      added.push(sofaObject);
      const sofaSize = footprint(sofaObject);
      const sofaPlacement = diagramPlacement("sofa", 0, sofaSize);
      if(sofaPlacement){
        sofaObject.position.x = sofaPlacement.position[0];
        sofaObject.position.z = sofaPlacement.position[2];
        sofaObject.rotation.y = 0;
        keepObjectAboveFloor(sofaObject);
        rememberValidTransform(sofaObject);
      }
      const perSide = Number(data.get("armchairCount"));
      let chairIndex = 0;
      for(const side of [-1, 1]) for(let i = 0; i < perSide; i++){
        const pieceIndex = chairIndex++;
        const diagram = diagramPiece("armchair", pieceIndex);
        const fallback = { position: [side * (sofaSize.width / 2 + .9 + i), 0, .25], rotation: side * -Math.PI / 6 };
        const chairObject = await addItem(armchair, 0, diagramPlacement("armchair", pieceIndex, sofaSize) || fallback);
        added.push(chairObject);
        if(diagram?.dataset.dragged !== "true"){
          const chairSize = footprint(chairObject);
          chairObject.position.x = side * (sofaSize.width / 2 + chairSize.width / 2 + .15);
          chairObject.position.z = sofaSize.depth / 2 + chairSize.depth / 2 - .1 + i * (chairSize.depth + .15);
          chairObject.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
          keepObjectAboveFloor(chairObject);
        }
        ensureFurnitureSpacing(chairObject, .15, added);
      }
      const optional = [["center",0,[0,0,sofaSize.depth / 2 + .9],0], ["side",0,[-sofaSize.width/2-.55,0,0],0], ["side",1,[sofaSize.width/2+.55,0,0],0], ["console",0,[0,0,-sofaSize.depth/2-.5],Math.PI]];
      for(const [key, index, position, rotation] of optional){
        const item = selectedItem(form, key);
        if(item){
          const optionalObject = await addItem(item, 0, diagramPlacement(key, index, sofaSize) || { position, rotation });
          added.push(optionalObject);
          if(diagramPiece(key, index)?.dataset.dragged !== "true"){
            const size = footprint(optionalObject);
            if(key === "center") optionalObject.position.set(0, optionalObject.position.y, sofaSize.depth / 2 + size.depth / 2 + .25);
            if(key === "console") optionalObject.position.set(0, optionalObject.position.y, -(sofaSize.depth / 2 + size.depth / 2 + .12));
            if(key === "side") optionalObject.position.set(index === 0 ? -(sofaSize.width / 2 + size.width / 2 + .12) : sofaSize.width / 2 + size.width / 2 + .12, optionalObject.position.y, .05);
            keepObjectAboveFloor(optionalObject);
          }
          ensureFurnitureSpacing(optionalObject, key === "center" ? .25 : .12, added);
        }
      }
    }
    if(!placePresetWithoutOverlap(added, existing)) throw new Error("NO_FREE_PRESET_SPACE");
    $("studioPresetDialog").close();
    frameCamera("composition");
    window.catalogNotify?.({ title: "Ambiente adicionado", message: "A nova composição foi posicionada sem remover os móveis que já estavam na planta.", status: "success" });
  }catch(error){
    console.error(error);
    const rollback = new Set(added);
    added.forEach((object) => studio.scene?.remove(object));
    studio.objects = studio.objects.filter((object) => !rollback.has(object));
    selectObject(null);
    updateCount();
    status.textContent = error?.message === "NO_FREE_PRESET_SPACE"
      ? "Não existe uma área livre suficiente para adicionar esse ambiente."
      : "Não foi possível carregar uma das peças selecionadas.";
  }
}

function configureWallTexture(entry, wallWidth){
  const imageAspect = entry.image.naturalWidth / Math.max(1, entry.image.naturalHeight);
  const wallAspect = wallWidth / (entry.height || studio.wallHeight);
  const canvas = entry.canvas;
  const textureSize = studio.performance.wallTextureSize;
  if(wallAspect >= 1){ canvas.width = textureSize; canvas.height = Math.max(280, Math.round(textureSize / wallAspect)); }
  else{ canvas.height = textureSize; canvas.width = Math.max(280, Math.round(textureSize * wallAspect)); }
  const context = canvas.getContext("2d");
  context.fillStyle = "#e8e4dc";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const baseScale = entry.fit === "contain"
    ? Math.min(canvas.width / entry.image.naturalWidth, canvas.height / entry.image.naturalHeight)
    : Math.max(canvas.width / entry.image.naturalWidth, canvas.height / entry.image.naturalHeight);
  const scale = baseScale * entry.zoom;
  const drawWidth = entry.image.naturalWidth * scale;
  const drawHeight = entry.image.naturalHeight * scale;
  const drawX = (canvas.width - drawWidth) * (entry.x / 100);
  const drawY = (canvas.height - drawHeight) * (entry.y / 100);
  context.drawImage(entry.image, drawX, drawY, drawWidth, drawHeight);
  entry.texture.needsUpdate = true;
}

function updatePhotoWalls(){
  if(!studio.scene || !studio.three) return;
  const { THREE } = studio.three;
  const halfWidth = studio.roomWidth / 2;
  const halfDepth = studio.roomDepth / 2;
  Object.entries(studio.walls).forEach(([side, entry]) => {
    const width = side === "left" || side === "right" ? studio.roomDepth : studio.roomWidth;
    entry.mesh.geometry.dispose();
    entry.mesh.geometry = new THREE.PlaneGeometry(width, studio.wallHeight);
    entry.mesh.position.set(0, studio.wallHeight / 2, 0);
    entry.mesh.rotation.set(0, 0, 0);
    if(side === "back") entry.mesh.position.z = -halfDepth;
    if(side === "front") { entry.mesh.position.z = halfDepth; entry.mesh.rotation.y = Math.PI; }
    if(side === "left") { entry.mesh.position.x = -halfWidth; entry.mesh.rotation.y = Math.PI / 2; }
    if(side === "right") { entry.mesh.position.x = halfWidth; entry.mesh.rotation.y = -Math.PI / 2; }
    configureWallTexture(entry, width);
  });
}

function loadEnvironment(file){
  if(!file) return;
  if(file.type && !["image/jpeg", "image/png", "image/webp"].includes(file.type)){
    window.catalogNotify?.({ title: "Imagem não compatível", message: "Escolha uma imagem JPG, PNG ou WebP.", status: "error" });
    return;
  }
  if(file.size > 15 * 1024 * 1024){
    window.catalogNotify?.({ title: "Imagem muito grande", message: "Escolha uma imagem de até 15 MB.", status: "error" });
    return;
  }
  const url = URL.createObjectURL(file);
  const customWallId = studio.selectedCustomWallId;
  const selectedSide = $("studioWallSide")?.value || "back";
  const image = new Image();
  image.onload = () => {
    const customWall = customWallId ? studio.customWalls.find((wall) => wall.id === customWallId) : null;
    if(customWallId && !customWall){ URL.revokeObjectURL(url); return; }
    if(customWall){
      if(customWall.objectUrl) URL.revokeObjectURL(customWall.objectUrl);
      customWall.texture?.dispose?.();
      customWall.mesh.material?.dispose?.();
      const canvas = document.createElement("canvas");
      const texture = new studio.three.THREE.CanvasTexture(canvas);
      texture.colorSpace = studio.three.THREE.SRGBColorSpace;
      const material = new studio.three.THREE.MeshBasicMaterial({ map: texture, side: studio.three.THREE.DoubleSide });
      Object.assign(customWall, { image, objectUrl: url, canvas, texture, material, fit: "cover", x: 50, y: 50, zoom: 1 });
      customWall.mesh.material = material;
      configureWallTexture(customWall, customWall.length);
      $("studioCanvasHost")?.classList.add("has-environment");
      refreshCustomWallSelection();
      refreshWallControls();
      window.catalogNotify?.({ title: "Foto aplicada", message: `A imagem foi aplicada à ${customWall.name.toLowerCase()}.`, status: "success" });
      return;
    }
    const side = selectedSide;
    const previous = studio.walls[side];
    if(previous){
      studio.scene.remove(previous.mesh);
      previous.mesh.geometry.dispose();
      previous.material.dispose();
      previous.texture.dispose();
      URL.revokeObjectURL(previous.objectUrl);
    }
    const canvas = document.createElement("canvas");
    const texture = new studio.three.THREE.CanvasTexture(canvas);
    texture.colorSpace = studio.three.THREE.SRGBColorSpace;
    const material = new studio.three.THREE.MeshBasicMaterial({ map: texture, side: studio.three.THREE.FrontSide });
    const mesh = new studio.three.THREE.Mesh(new studio.three.THREE.PlaneGeometry(1, 1), material);
    mesh.name = `studio-photo-wall-${side}`;
    studio.walls[side] = { image, objectUrl: url, canvas, texture, material, mesh, fit: "cover", x: 50, y: 50, zoom: 1 };
    studio.scene.add(mesh);
    updatePhotoWalls();
    const host = $("studioCanvasHost");
    host.style.backgroundImage = "none";
    host.classList.add("has-environment");
    refreshWallControls();
    applyFloorFinish(studio.floorFinish);
    if(studio.grid) studio.grid.visible = true;
    const sideNames = { back: "do fundo", front: "da frente", left: "esquerda", right: "direita" };
    window.catalogNotify?.({ title: "Parede criada", message: `A foto foi aplicada à parede ${sideNames[side]}.`, status: "success" });
  };
  image.onerror = () => {
    URL.revokeObjectURL(url);
    window.catalogNotify?.({ title: "Não foi possível abrir a imagem", message: "Tente usar outra imagem JPG, PNG ou WebP.", status: "error" });
  };
  image.src = url;
}

function selectedWallEntry(){
  return selectedCustomWall() || studio.walls[$("studioWallSide")?.value || "back"] || null;
}

function refreshWallControls(){
  const side = $("studioWallSide")?.value || "back";
  const customWall = selectedCustomWall();
  const entry = customWall || studio.walls[side];
  const controls = $("studioEnvironmentControls");
  controls?.classList.toggle("hidden", !entry?.image);
  const names = { back: "fundo", front: "frente", left: "esquerda", right: "direita" };
  if($("studioWallControlsTitle")) $("studioWallControlsTitle").textContent = customWall ? customWall.name : `Parede ${names[side]}`;
  $("studioWallSelector")?.querySelectorAll("[data-wall-side]").forEach((button) => {
    button.classList.toggle("active", !customWall && button.dataset.wallSide === side);
    button.classList.toggle("has-photo", Boolean(studio.walls[button.dataset.wallSide]));
  });
  const uploadLabel = $("studioEnvironmentButton")?.querySelector("span");
  if(uploadLabel) uploadLabel.textContent = entry?.image ? "Trocar foto desta parede" : customWall ? `Adicionar foto à ${customWall.name}` : "Adicionar foto";
  const menuSummary = $("studioWallsMenuSummary");
  if(menuSummary){
    const occupied = Object.keys(studio.walls).length;
    const selectedName = names[side]?.replace(/^./, (letter) => letter.toUpperCase()) || "Fundo";
    menuSummary.textContent = customWall ? `${customWall.name} · ${customWall.length.toFixed(2).replace(".", ",")} m` : occupied ? `${selectedName} · ${occupied}/4` : selectedName;
  }
  refreshCustomWallSelection();
  controls?.querySelectorAll("[data-wall-fit]").forEach((button) => button.classList.toggle("active", button.dataset.wallFit === entry?.fit));
}

function selectWallSide(side){
  if(!["back", "front", "left", "right"].includes(side)) return;
  const select = $("studioWallSide");
  if(select) select.value = side;
  studio.selectedCustomWallId = null;
  refreshCustomWallSelection();
  refreshWallControls();
}

function removeSelectedWall(){
  const customWall = selectedCustomWall();
  if(customWall){
    if(!customWall.image) return;
    if(customWall.objectUrl) URL.revokeObjectURL(customWall.objectUrl);
    customWall.texture?.dispose?.();
    customWall.mesh.material?.dispose?.();
    const material = new studio.three.THREE.MeshStandardMaterial({ color: 0xeee9e1, roughness: .9, metalness: 0, side: studio.three.THREE.DoubleSide, transparent: true, opacity: .94 });
    customWall.mesh.material = material;
    Object.assign(customWall, { image: null, objectUrl: null, canvas: null, texture: null, material, fit: "cover", x: 50, y: 50, zoom: 1 });
    $("studioCanvasHost")?.classList.toggle("has-environment", Object.keys(studio.walls).length > 0 || studio.customWalls.some((wall) => wall.image));
    refreshCustomWallSelection();
    refreshWallControls();
    window.catalogNotify?.({ title: "Foto removida", message: `A ${customWall.name.toLowerCase()} foi mantida sem revestimento.`, status: "success" });
    return;
  }
  const side = $("studioWallSide")?.value || "back";
  const entry = studio.walls[side];
  if(!entry) return;
  studio.scene.remove(entry.mesh);
  entry.mesh.geometry.dispose();
  entry.material.dispose();
  entry.texture.dispose();
  URL.revokeObjectURL(entry.objectUrl);
  delete studio.walls[side];
  $("studioCanvasHost")?.classList.toggle("has-environment", Object.keys(studio.walls).length > 0 || studio.customWalls.some((wall) => wall.image));
  refreshWallControls();
  window.catalogNotify?.({ title: "Parede removida", message: "A foto foi retirada deste lado do cenário.", status: "success" });
}

function adjustSelectedWall(action){
  const side = $("studioWallSide")?.value || "back";
  const customWall = selectedCustomWall();
  const entry = customWall || studio.walls[side];
  if(!entry) return;
  if(action === "left") entry.x = Math.max(0, entry.x - 5);
  if(action === "right") entry.x = Math.min(100, entry.x + 5);
  if(action === "up") entry.y = Math.max(0, entry.y - 5);
  if(action === "down") entry.y = Math.min(100, entry.y + 5);
  if(action === "zoom-in") entry.zoom = Math.min(3, entry.zoom + .1);
  if(action === "zoom-out") entry.zoom = Math.max(.5, entry.zoom - .1);
  if(action === "remove"){ removeSelectedWall(); return; }
  const width = customWall?.length || (side === "left" || side === "right" ? studio.roomDepth : studio.roomWidth);
  configureWallTexture(entry, width);
}

function applyEnvironmentView(){
  const host = $("studioCanvasHost");
  if(!host) return;
  host.style.backgroundSize = studio.backgroundFit;
  host.style.backgroundPosition = `${studio.backgroundX}% ${studio.backgroundY}%`;
  document.querySelectorAll("[data-environment-fit]").forEach((button) =>
    button.classList.toggle("active", button.dataset.environmentFit === studio.backgroundFit)
  );
}

function adjustEnvironment(action){
  if(action === "left") studio.backgroundX = Math.max(0, studio.backgroundX - 5);
  if(action === "right") studio.backgroundX = Math.min(100, studio.backgroundX + 5);
  if(action === "up") studio.backgroundY = Math.max(0, studio.backgroundY - 5);
  if(action === "down") studio.backgroundY = Math.min(100, studio.backgroundY + 5);
  applyEnvironmentView();
}

function adjustFloor(action){
  if(!studio.camera || !studio.orbit) return;
  if(action === "lower") studio.orbit.target.y += .2;
  if(action === "raise") studio.orbit.target.y = Math.max(-1, studio.orbit.target.y - .2);
  if(action === "closer" || action === "farther"){
    const factor = action === "closer" ? .9 : 1.1;
    studio.camera.position.sub(studio.orbit.target).multiplyScalar(factor).add(studio.orbit.target);
  }
  studio.orbit.update();
}

function capturePreview(){
  const source = studio.renderer.domElement;
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 1024;
  const context = canvas.getContext("2d");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.fillStyle = "#e9e5de";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const environment = studio.backgroundImage?.image;
  if(environment){
    const scale = studio.backgroundFit === "contain"
      ? Math.min(canvas.width / environment.naturalWidth, canvas.height / environment.naturalHeight)
      : Math.max(canvas.width / environment.naturalWidth, canvas.height / environment.naturalHeight);
    const width = environment.naturalWidth * scale;
    const height = environment.naturalHeight * scale;
    context.globalAlpha = .82;
    context.drawImage(
      environment,
      (canvas.width - width) * (studio.backgroundX / 100),
      (canvas.height - height) * (studio.backgroundY / 100),
      width,
      height
    );
    context.globalAlpha = 1;
  }
  const scale = Math.min(canvas.width / source.width, canvas.height / source.height);
  const width = source.width * scale;
  const height = source.height * scale;
  context.drawImage(source, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  return canvas.toDataURL("image/png");
}

function captureCleanPreview(){
  const helpers = [studio.grid, studio.roomBorder, studio.rulerVisual, studio.wallDrawPreview, ...studio.customWalls.map((wall) => wall.floorLine), ...studio.groupHelpers, studio.cenaModal?.destaque].filter(Boolean);
  const visibility = helpers.map((helper) => helper.visible);
  helpers.forEach((helper) => { helper.visible = false; });
  studio.renderer.render(studio.scene, studio.camera);
  const preview = capturePreview();
  helpers.forEach((helper, index) => { helper.visible = visibility[index]; });
  studio.renderer.render(studio.scene, studio.camera);
  return preview;
}

// Retângulo (em pixels do canvas do renderer) que cobre a composição inteira, vista pela câmera ATUAL — projeta os
// 8 cantos da caixa delimitadora 3D (união de todos os móveis) pro espaço de tela e pega o menor/maior x/y.
// Achado real, reportado pelo usuário com print: sem isso, o quadro capturado é sempre o estúdio inteiro (a sala
// toda que a câmera enxerga pra editar), e a composição em si — geralmente uma fração pequena da cena — sobra
// minúscula no meio de uma folha branca enorme.
//
// **Por que NÃO ler os pixels renderizados pra refinar esse recorte** (tentativa real desta mesma sessão,
// descartada): a ideia óbvia seguinte seria achar o menor retângulo que cobre tudo que "não é fundo branco" nos
// PIXELS de verdade, em vez de confiar só na geometria 3D. Testado com um modelo .glb real e descartado: vários
// móveis trazem uma sombra de contato já DESENHADA na própria textura/malha do modelo (não é iluminação da cena,
// não desliga trocando o piso pra branco nem escondendo luzes) — pra quem só olha pixel, essa sombra é
// visualmente idêntica a "parte do móvel": sólida, densa, sem ser um degradê fraco que dê pra filtrar por
// tolerância de cor ou por densidade de pixel por linha/coluna (as duas formas testadas aqui). Ou seja, não dá
// pra confiar em "o que está pintado na tela" pra decidir onde o móvel termina — só a GEOMETRIA (Box3) sabe isso
// de verdade. Ficou só o recorte por caixa 3D mesmo, com a margem BEM mais apertada abaixo (pedido explícito:
// "tem que ser o formato perfeito mesmo no limite pra funcionar").
function calcularRecorteComposicao(){
  if(!studio.objects.length) return null;
  const { THREE } = studio.three;
  const caixa = new THREE.Box3();
  studio.objects.forEach((objeto) => caixa.expandByObject(objeto));
  if(caixa.isEmpty()) return null;
  const cantos = [];
  for(const x of [caixa.min.x, caixa.max.x]) for(const y of [caixa.min.y, caixa.max.y]) for(const z of [caixa.min.z, caixa.max.z]) cantos.push(new THREE.Vector3(x, y, z));
  const larguraFonte = studio.renderer.domElement.width, alturaFonte = studio.renderer.domElement.height;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  cantos.forEach((canto) => {
    const projetado = canto.project(studio.camera); // espaço normalizado (-1..1)
    minX = Math.min(minX, (projetado.x * .5 + .5) * larguraFonte);
    maxX = Math.max(maxX, (projetado.x * .5 + .5) * larguraFonte);
    minY = Math.min(minY, (1 - (projetado.y * .5 + .5)) * alturaFonte); // eixo Y da tela cresce pra baixo, o de NDC cresce pra cima
    maxY = Math.max(maxY, (1 - (projetado.y * .5 + .5)) * alturaFonte);
  });
  // Respiro proporcional ao tamanho da composição na tela — só o suficiente pra não ficar com o pixel da borda do
  // móvel colado na borda da foto (um recorte LITERALMENTE zero de folga corta a sombra de contato/o anti-
  // serrilhado do próprio 3D). Achado real: 12%/19,2% (a versão original desta função) ainda deixava "muito fundo
  // branco" na opinião do usuário — reduzido bem mais, "no limite" mesmo, é isso que foi pedido explicitamente.
  const margem = Math.max(maxX - minX, maxY - minY) * .035;
  minX -= margem; maxX += margem; minY -= margem; maxY += margem * 1.4;
  minX = Math.max(0, minX); minY = Math.max(0, minY);
  maxX = Math.min(larguraFonte, maxX); maxY = Math.min(alturaFonte, maxY);
  if(maxX - minX <= 1 || maxY - minY <= 1) return null; // composição fora do enquadramento da câmera — nada útil pra recortar
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

// Um único quadro do canvas atual, recortado rente à composição — assume que quem chamou já preparou a cena pra
// captura (piso branco, helpers escondidos) e já posicionou a câmera; só renderiza, recorta e devolve a dataURL.
function capturarQuadroAtual(){
  studio.renderer.render(studio.scene, studio.camera);
  const recorte = calcularRecorteComposicao();
  const source = studio.renderer.domElement;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  context.imageSmoothingEnabled = true; context.imageSmoothingQuality = "high";
  const TAMANHO_MAX = 1400;
  if(recorte){
    // Recortado + ampliado (até 3× o pixel original, nunca mais que isso — evita borrão) pra imagem final ficar
    // "rente ao formato do 3D", não a sala inteira sobrando ao redor de uma composição minúscula.
    const escala = Math.min(TAMANHO_MAX / recorte.width, TAMANHO_MAX / recorte.height, 3);
    canvas.width = Math.max(1, Math.round(recorte.width * escala));
    canvas.height = Math.max(1, Math.round(recorte.height * escala));
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, recorte.x, recorte.y, recorte.width, recorte.height, 0, 0, canvas.width, canvas.height);
  }else{
    // Sem móveis pra enquadrar (não deveria acontecer — já bloqueado antes de chamar) ou fora do enquadramento da
    // câmera: cai pro quadro inteiro, do jeito que já funcionava antes.
    canvas.width = 1536; canvas.height = 1024;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    const scale = Math.min(canvas.width / source.width, canvas.height / source.height);
    const width = source.width * scale, height = source.height * scale;
    context.drawImage(source, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  }
  return canvas.toDataURL("image/png");
}

// "Tirar print" — pedido explícito do usuário: captura INSTANTÂNEA da composição 3D tal como está montada (sem IA,
// sem espera, sem custo de créditos), pra usar como foto da legenda na planta baixa (catalogo-projetos.mjs) no
// lugar da renderização por IA. "no print não aparece o piso 3d, aparece como se o piso fosse branco" — troca o
// material do piso por um branco liso só durante a captura (preserva sombra/contato dos móveis com o chão, só a
// COR/textura do piso muda) e restaura o material de verdade logo depois.
// Pedido explícito numa sessão seguinte: "quando eu tirar print vim 3 versões, quero que venha apenas uma" — a
// versão anterior reposicionava a câmera em 3 ângulos padronizados calculados a partir da caixa delimitadora da
// composição (frente/fundo/diagonal — `calcularAngulosPadronizados()`/`posicaoCameraPadronizada()`, removidas por
// completo, nada mais as usa). Agora captura só o que a câmera já está mostrando na hora do clique, sem mover nada
// — mais simples, e é exatamente o enquadramento que a pessoa escolheu na tela ("a partir da câmera atual", a
// mesma ideia que já valia só pro ângulo diagonal na versão anterior).
// Print limpo da cena como está (piso branco, sem grade/régua/contornos), recortado rente aos móveis. Usado pelo
// "Tirar print" e pelo editor de cena do projeto (cenaEditor.capturar), que troca a foto sozinho depois de uma troca.
function capturarPrintLimpo(){
  const materialOriginal = studio.floor?.material || null;
  const materialBranco = materialOriginal ? new studio.three.THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .96 }) : null;
  if(studio.floor && materialBranco) studio.floor.material = materialBranco;
  const helpers = [studio.grid, studio.roomBorder, studio.rulerVisual, studio.wallDrawPreview, ...studio.customWalls.map((wall) => wall.floorLine), ...studio.groupHelpers, studio.cenaModal?.destaque].filter(Boolean);
  const visibilidade = helpers.map((helper) => helper.visible);
  helpers.forEach((helper) => { helper.visible = false; });
  const foto = capturarQuadroAtual();
  helpers.forEach((helper, index) => { helper.visible = visibilidade[index]; });
  if(studio.floor && materialOriginal) studio.floor.material = materialOriginal;
  materialBranco?.dispose();
  studio.renderer.render(studio.scene, studio.camera); // devolve o piso de verdade pra tela
  return foto;
}

// Captura para a renderização de ESTÚDIO com IA (out/2026, pedido do usuário: fotografia de catálogo de luxo, fundo
// branco infinito, móveis de perto). Não depende só da IA para corrigir uma câmera distante:
//  1. Só os móveis e as luzes ficam visíveis (paredes, fotos de parede, grade, régua e ajudantes somem); o piso vira
//     "só sombra" (ShadowMaterial) sobre fundo branco — sombra de contato real, sem linha entre chão e fundo.
//  2. Câmera própria da captura, sem mexer na da tela: mantém o lado escolhido pela pessoa (o giro em volta da
//     composição), mas com altura levemente elevada (10° a 30°) e lente equivalente a ~50 mm (FOV vertical 27°), a uma
//     distância que enquadra a caixa de todos os móveis.
//  3. Renderiza em alta resolução, recorta rente à composição (caixa 3D projetada na tela) e centraliza num quadro no
//     formato da composição (2160×1440, 1440×2160 ou 1856×1856) ocupando ~84% do lado que limita.
// Devolve { src, largura, altura } ou null se não houver móvel enquadrável.
const FOTO_ESTUDIO_OCUPACAO = .84;
// Menor retângulo com pixel não branco na imagem renderizada (lido numa cópia reduzida, rápido mesmo em 3200 px).
function limitesVisiveis(fonte){
  const passo = Math.max(1, Math.round(fonte.width / 800));
  const w = Math.round(fonte.width / passo), h = Math.round(fonte.height / passo);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(fonte, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for(let y = 0; y < h; y++) for(let x = 0; x < w; x++){
    const i = (y * w + x) * 4;
    if(d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250){
      if(x < minX) minX = x; if(x > maxX) maxX = x; if(y < minY) minY = y; if(y > maxY) maxY = y;
    }
  }
  if(maxX < 0) return null;
  return { minX: minX * passo, minY: minY * passo, maxX: (maxX + 1) * passo, maxY: (maxY + 1) * passo };
}
function capturarFotoEstudio(){
  if(!studio.objects.length || !studio.renderer) return null;
  const { THREE } = studio.three;
  const caixa = new THREE.Box3();
  studio.objects.forEach((objeto) => caixa.expandByObject(objeto));
  if(caixa.isEmpty()) return null;
  const centro = caixa.getCenter(new THREE.Vector3());
  const raio = Math.max(caixa.getBoundingSphere(new THREE.Sphere()).radius, .2);

  // --- prepara a cena (tudo restaurado no finally) ---
  const escondidos = [];
  studio.scene.children.forEach((filho) => {
    if(filho.isLight || filho === studio.floor || studio.objects.includes(filho) || !filho.visible) return;
    filho.visible = false; escondidos.push(filho);
  });
  const materialPiso = studio.floor?.material || null;
  const fundoAntes = studio.scene.background;
  const corAntes = studio.renderer.getClearColor(new THREE.Color()), alfaAntes = studio.renderer.getClearAlpha();
  const pixelAntes = studio.renderer.getPixelRatio();
  const camera = new THREE.PerspectiveCamera(27, 1.5, .01, 500);
  try{
    if(studio.floor) studio.floor.material = studio.shadowFloorMaterial;
    studio.scene.background = new THREE.Color(0xffffff);
    studio.renderer.setClearColor(0xffffff, 1);
    studio.renderer.setPixelRatio(1);

    // Lado escolhido pela pessoa (azimute), altura limitada a uma vista frontal levemente elevada.
    const alvo = studio.orbit?.target || centro;
    const dir = studio.camera.position.clone().sub(alvo);
    const horizontal = Math.hypot(dir.x, dir.z) || 1;
    const azimute = Math.atan2(dir.x, dir.z);
    const elevacao = Math.min(Math.max(Math.atan2(dir.y, horizontal), THREE.MathUtils.degToRad(10)), THREE.MathUtils.degToRad(30));
    const posicionar = (aspecto) => {
      camera.aspect = aspecto;
      const vfov = THREE.MathUtils.degToRad(camera.fov);
      const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspecto);
      const distancia = raio / Math.sin(Math.min(vfov, hfov) / 2) * 1.04;
      camera.position.set(
        centro.x + distancia * Math.cos(elevacao) * Math.sin(azimute),
        centro.y + distancia * Math.sin(elevacao),
        centro.z + distancia * Math.cos(elevacao) * Math.cos(azimute));
      camera.lookAt(centro);
      camera.near = Math.max(.01, distancia - raio * 3); camera.far = distancia + raio * 6;
      camera.updateProjectionMatrix();
    };
    // Retângulo da composição na tela (cantos da caixa 3D projetados), em pixels do quadro largura×altura.
    const projetar = (largura, altura) => {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for(const x of [caixa.min.x, caixa.max.x]) for(const y of [caixa.min.y, caixa.max.y]) for(const z of [caixa.min.z, caixa.max.z]){
        const p = new THREE.Vector3(x, y, z).project(camera);
        const px = (p.x * .5 + .5) * largura, py = (1 - (p.y * .5 + .5)) * altura;
        minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
      }
      return { minX, minY, maxX, maxY };
    };
    // 1ª passada só para saber o formato da composição e escolher o tamanho de saída.
    posicionar(1.5);
    const previa = projetar(1500, 1000);
    const proporcao = (previa.maxX - previa.minX) / Math.max(1, previa.maxY - previa.minY);
    // Tamanhos ~2K aceitos pelo gpt-image-2 (lados múltiplos de 16; o servidor volta para 1536×1024 se a conta recusar).
    const saida = proporcao > 1.25 ? { largura: 2160, altura: 1440 } : proporcao < .8 ? { largura: 1440, altura: 2160 } : { largura: 1856, altura: 1856 };
    const aspecto = saida.largura / saida.altura;
    posicionar(aspecto);
    const larguraRender = 3200, alturaRender = Math.round(larguraRender / aspecto);
    studio.renderer.setSize(larguraRender, alturaRender, false);
    studio.renderer.render(studio.scene, camera);
    // Recorte pelo que APARECE na imagem (móveis + sombras), não pela caixa 3D: com fundo branco puro, todo pixel
    // não branco é móvel ou sombra — e a sombra também deve entrar no quadro. A caixa 3D, vista de lado, sobra bem
    // além dos móveis (teste real: 580 px de margem de um lado e 254 do outro). Sem nenhum pixel encontrado (falha de
    // leitura), cai para a caixa 3D projetada.
    const r = limitesVisiveis(studio.renderer.domElement) || projetar(larguraRender, alturaRender);
    // Folga mínima para o antisserrilhado e o fim da sombra.
    const folga = Math.max(r.maxX - r.minX, r.maxY - r.minY) * .015;
    const rx = Math.max(0, r.minX - folga), ry = Math.max(0, r.minY - folga);
    const rw = Math.min(larguraRender, r.maxX + folga) - rx, rh = Math.min(alturaRender, r.maxY + folga) - ry;
    if(rw <= 2 || rh <= 2) return null;
    const canvas = document.createElement("canvas");
    canvas.width = saida.largura; canvas.height = saida.altura;
    const ctx2d = canvas.getContext("2d");
    ctx2d.imageSmoothingEnabled = true; ctx2d.imageSmoothingQuality = "high";
    ctx2d.fillStyle = "#ffffff"; ctx2d.fillRect(0, 0, canvas.width, canvas.height);
    const escala = Math.min(saida.largura * FOTO_ESTUDIO_OCUPACAO / rw, saida.altura * FOTO_ESTUDIO_OCUPACAO / rh);
    const dw = rw * escala, dh = rh * escala;
    ctx2d.drawImage(studio.renderer.domElement, rx, ry, rw, rh, (saida.largura - dw) / 2, (saida.altura - dh) / 2, dw, dh);
    // JPEG de alta qualidade: com fundo branco fica leve (PNG de 2K passava de 4 MB no envio) e sem perda visível.
    return { src: canvas.toDataURL("image/jpeg", .93), largura: saida.largura, altura: saida.altura, ocupacao: { largura: dw / saida.largura, altura: dh / saida.altura } };
  }finally{
    escondidos.forEach((filho) => { filho.visible = true; });
    if(studio.floor && materialPiso) studio.floor.material = materialPiso;
    studio.scene.background = fundoAntes;
    studio.renderer.setClearColor(corAntes, alfaAntes);
    studio.renderer.setPixelRatio(pixelAntes);
    resize();
    studio.renderer.render(studio.scene, studio.camera);
  }
}

// "Adicionar ao projeto" (substitui o botão "Tirar print", a pedido do usuário: "algo mais bonito e intuitivo pra
// adicionarmos essa composição e esses itens no meu projeto"). Captura a composição como está (mesmo print limpo de
// antes), registra os móveis e a cena (o projeto leva os móveis e reabre essa cena no editor) e abre direto a janela de
// escolher projeto/ambiente com a foto e a lista de móveis — sem a tela intermediária de resultado.
function adicionarComposicaoAoProjeto(){
  if(!studio.renderer || !studio.scene || !studio.camera || !studio.objects.length){
    window.catalogNotify?.({ title: "Composição vazia", message: "Adicione pelo menos um móvel antes de levar ao projeto.", status: "error" });
    return;
  }
  if(typeof window.catalogAddCompositionToProject !== "function"){
    window.catalogNotify?.({ title: "Projetos indisponíveis", message: "Entre com seu acesso exclusivo para montar projetos.", status: "error" });
    return;
  }
  selectObject(null);
  const foto = capturarPrintLimpo();
  const objetos = studio.objects.map((object) => ({ itemId: object.userData.item.id, itemName: object.userData.item.name }));
  window.catalogRegisterRenderItems?.(foto, objetos, { tipo: "print", snapshot: snapshotCena() });
  window.catalogAddCompositionToProject(foto, "3D Livre");
}

function toggleCameraLock(){
  studio.cameraLocked = !studio.cameraLocked;
  if(studio.orbit){
    studio.orbit.enabled = !studio.cameraLocked;
    if(!studio.cameraLocked){
      studio.orbit.enableRotate = true;
      studio.orbit.enablePan = true;
      studio.orbit.enableZoom = true;
      studio.orbit.zoomToCursor = false;
      studio.orbit.screenSpacePanning = true;
      studio.orbit.mouseButtons.LEFT = studio.three.THREE.MOUSE.ROTATE;
      studio.orbit.mouseButtons.RIGHT = studio.three.THREE.MOUSE.PAN;
      studio.orbit.touches.ONE = studio.three.THREE.TOUCH.ROTATE;
      studio.orbit.touches.TWO = studio.three.THREE.TOUCH.DOLLY_PAN;
      studio.orbit.minPolarAngle = 0;
      studio.orbit.maxPolarAngle = Math.PI * .495;
      studio.camera.up.set(0, 1, 0);
      $("studioCanvasHost")?.classList.remove("is-map-view");
      $("studioTopView")?.classList.remove("active");
      $("studioTopView")?.setAttribute("aria-pressed", "false");
      $("studioPerspectiveView")?.classList.add("active");
      $("studioPerspectiveView")?.setAttribute("aria-pressed", "true");
      studio.orbit.update();
    }
  }
  const button = $("studioCameraLock");
  if(button){
    button.setAttribute("aria-pressed", String(studio.cameraLocked));
    button.textContent = studio.cameraLocked ? "Câmera travada" : "Travar câmera";
  }
}

function extractResult(image){
  if(!image) return "";
  if(image.base64) return String(image.base64).startsWith("data:") ? image.base64 : `data:image/png;base64,${image.base64}`;
  return image.url || "";
}

function refreshToolbarSummaries(){
  const space = $("studioSpaceMenuSummary");
  if(space) space.textContent = `${studio.roomWidth} × ${studio.roomDepth} m`;
  const view = $("studioViewMenuSummary");
  if(view){
    const topView = $("studioTopView")?.getAttribute("aria-pressed") === "true";
    view.textContent = topView ? "Superior" : studio.cameraLocked ? "3D travada" : "3D livre";
  }
  refreshWallControls();
}

function closeToolbarMenus(except = null){
  $("studioToolbar")?.querySelectorAll("[data-studio-menu]").forEach((menu) => {
    if(menu === except) return;
    menu.querySelector("[data-studio-menu-panel]")?.setAttribute("hidden", "");
    menu.querySelector("[data-studio-menu-trigger]")?.setAttribute("aria-expanded", "false");
  });
}

function handleToolbarMenuClick(event){
  const trigger = event.target.closest("[data-studio-menu-trigger]");
  if(!trigger) return;
  event.preventDefault();
  event.stopPropagation();
  const menu = trigger.closest("[data-studio-menu]");
  const panel = menu?.querySelector("[data-studio-menu-panel]");
  if(!menu || !panel) return;
  const willOpen = panel.hasAttribute("hidden");
  closeToolbarMenus(menu);
  panel.toggleAttribute("hidden", !willOpen);
  trigger.setAttribute("aria-expanded", String(willOpen));
}


// Pedido da IA montado a partir da cena ATUAL (síncrono: captura na hora). Separado da chamada (executarIA) pra o editor
// de cena do projeto conseguir montar o pedido com a cena editada e só depois devolver o 3D Livre ao estado dele.
// Desde out/2026 a renderização é uma FOTOGRAFIA DE ESTÚDIO de catálogo (fundo branco infinito, móveis de perto) — o
// prompt principal, em inglês, mora no servidor (studio-ai-engine, referencePolicy "furniture_studio_catalog"), pra
// não depender do que o navegador manda; aqui vai só o inventário e o estilo de luz escolhido.
const LUZ_ESTUDIO = {
  suave: "Lighting style: neutral white-balanced soft key and ample fill softboxes, gentle and even, natural localized contact shadows. Preserve each original material's hue, saturation and midtone brightness; do not darken or wash out the furniture.",
  cenica: "Lighting style: refined directional softbox key light from one side with ample neutral fill. Shape only subtle highlights and localized contact shadows, preserving each original material's hue, saturation and midtone brightness. Never use overall darkening, underexposure or cinematic color grading to create contrast.",
};
function montarCorpoIA(renderOptions = { iluminacao: "suave" }){
  const foto = capturarFotoEstudio();
  const preview = foto?.src || captureCleanPreview();
  const objects = studio.objects.map((object) => ({
    itemId: object.userData.item.id,
    itemName: object.userData.item.name,
    dimensions: object.userData.item.dimensions || {},
    position: object.position.toArray(),
    rotation: [object.rotation.x, object.rotation.y, object.rotation.z],
    scale: object.scale.toArray(),
  }));
  const iluminacao = LUZ_ESTUDIO[renderOptions.iluminacao] ? renderOptions.iluminacao : "suave";
  return {
    empresa_id: studio.empresaId,
    catalog_token: sessionStorage.getItem("catalogo_token"),
    prompt: LUZ_ESTUDIO[iluminacao],
    scene: {
      preview, objects,
      camera: { position: studio.camera.position.toArray(), target: studio.orbit.target.toArray(), fov: studio.camera.fov },
      referencePolicy: "furniture_studio_catalog",
      options: { formato: { largura: foto?.largura || 1536, altura: foto?.altura || 1024 }, iluminacao, convidados: "nenhum" },
    },
    provider: "openai", versions: 1,
  };
}

async function executarIA(corpo, {onStart} = {}){
  const { data, error } = await window.CatalogCredits.invoke("studio-ai-engine", { body: corpo, onStart });
  if(error){
    let details = "";
    try{
      const payload = await error.context?.json();
      details = payload?.details || payload?.erro || payload?.error?.message || payload?.error || "";
    }catch{ /* A resposta da função pode não estar em JSON. */ }
    throw new Error(details || error.message || "A função de renderização recusou a solicitação.");
  }
  if(data?.providerStatus !== "ok") throw new Error(data?.error?.message || data?.error?.error?.message || data?.erro || "O Studio IA não conseguiu concluir a imagem.");
  const src = extractResult(data?.images?.[0]);
  if(!src) throw new Error(data?.erro || "A IA não retornou uma imagem.");
  const references = data.catalogReferences;
  if(references && references.used < references.total){
    window.catalogNotify?.({
      title: "Alguns móveis usaram apenas o 3D como referência",
      message: `Foram incluídas fotos reais de ${references.used} dos ${references.total} modelos. Os demais mantiveram a referência 3D porque suas fotos estavam ausentes, indisponíveis ou excederam o limite da renderização.`,
      duration: 15000,
    });
  }
  return src;
}

async function renderWithAI(renderOptions = { iluminacao: "suave" }){
  if($("studioRenderButton").disabled) return;
  if(!studio.objects.length){ alert("Adicione pelo menos um móvel à composição."); return; }
  const button = $("studioRenderButton");
  button.disabled = true; button.textContent = "Preparando…";
  let workingToast = null;
  try{
    selectObject(null);
    // Cena no INÍCIO da renderização (a IA leva minutos e a pessoa pode mexer no 3D enquanto isso): é ela que o projeto
    // reabre quando a imagem salva é clicada (editor de cena).
    const salvarAutomaticamente = studio.pedidoComercial ? await window.catalogPrepararRenderPedido?.() : null;
    const cena = { tipo: "ia", snapshot: snapshotCena() };
    const corpo = montarCorpoIA(renderOptions);
    const objects = corpo.scene.objects;
    button.textContent = "Renderizando…";
    workingToast = window.catalogNotify?.({
      kind: "render",
      title: "Renderização em andamento",
      message: "A IA está combinando a composição 3D com as fotos reais disponíveis dos móveis do catálogo.",
      status: "working",
      duration: 0,
    });
    const src = await executarIA(corpo, {onStart:()=>workingToast?.start?.()});
    // Quais móveis estão nesta imagem — o projeto (catalogo-projetos.mjs) leva os mesmos móveis junto ao salvar a renderização.
    window.catalogRegisterRenderItems?.(src, objects, cena);
    const completedNotice = {
      kind: "render",
      title: "Sua renderização ficou pronta",
      message: "O cenário já pode ser visualizado e baixado.",
      actionLabel: "Ver resultado",
      duration: 0,
      // Pedido explícito do usuário: "quero que a notificação de todos
      // os módulos apareça a imagem, igual é em troca de tecido" — a
      // MESMA imagem já usada no diálogo de resultado, sem gerar nada
      // novo (mesmo padrão de `notify({image:...})` já usado pra "Sob
      // Medida"/tecido em catalogo.mjs).
      image: src,
      onAction: () => {
        // Sempre define tudo explicitamente (nunca confia no que já estava lá) — o mesmo diálogo é reaproveitado
        // por "Tirar print" (ver tirarPrintComposicao()), que troca esses textos/atributos; `__printBatch = null`
        // é defesa extra (o print de hoje já não usa lote nenhum, mas zerar de novo aqui não custa nada e evita
        // qualquer resíduo de uma versão anterior salvar por engano no lugar da foto da IA de verdade).
        const kicker = $("studioResultKicker"), titulo = $("studioResultTitle");
        if(kicker) kicker.textContent = "Renderização IA";
        if(titulo) titulo.textContent = "Sua composição em fotografia de estúdio";
        $("studioResultImage").src = src;
        $("studioResultDownload").href = src;
        $("studioResultDownload").download = "composicao-acervo.png";
        const salvar = $("studioResultDialog")?.querySelector("[data-projeto-save-render]");
        if(salvar){ salvar.dataset.origem = "3D Livre"; salvar.__printBatch = null; }
        $("studioResultDialog").showModal();
      },
    };
    if(workingToast?.complete) await workingToast.complete(completedNotice);
    else { workingToast?.close(); window.catalogNotify?.(completedNotice); }
    if(salvarAutomaticamente){
      try{ await salvarAutomaticamente(src,cena,objects); }
      catch(error){ window.catalogNotify?.({ title:"Imagem pronta; o projeto não foi atualizado", message:error?.message || "Baixe a imagem e tente salvá-la no projeto novamente.", status:"error", duration:0 }); }
    }
  }catch(error){
    console.error("Erro ao renderizar composição:", error);
    if(workingToast?.fail) workingToast.fail(error?.message || "Não foi possível concluir a renderização com IA.");
    else { workingToast?.close(); window.catalogNotify?.({
      title: "Renderização não concluída",
      message: error?.message || "Não foi possível concluir a renderização com IA.",
      status: "error",
      duration: 12000,
    }); }
  }finally{
    button.disabled = false;
    button.textContent = button.dataset.idleLabel || "Renderizar com IA";
  }
}

async function handleToolbarAction(event){
  const button = event.target.closest("[data-studio-toolbar-action]");
  if(!button || !$("studioToolbar")?.contains(button)) return;
  event.preventDefault();
  const action = button.dataset.studioToolbarAction;
  try{
    if(action !== "fullscreen") await ensureScene();
    if(action === "top-view") showTopView();
    else if(action === "perspective-view") showPerspectiveView();
    else if(action === "frame-all") frameCamera();
    else if(action === "frame-selection") frameCamera("selection");
    else if(action === "wall-draw") toggleWallDraw();
    else if(action === "ruler") toggleRuler();
    else if(action === "crop") toggleCrop();
    else if(action === "zoom-out") zoomPlan(1.25);
    else if(action === "zoom-in") zoomPlan(.8);
    else if(action === "grid") toggleGrid();
    else if(action === "camera-lock") toggleCameraLock();
    else if(action === "fullscreen") await toggleStudioFullscreen();
    else if(action === "render"){
      if(!studio.objects.length){ alert("Adicione pelo menos um móvel à composição."); return; }
      $("studioRenderOptions").showModal();
    }
    else if(action === "add-project") adicionarComposicaoAoProjeto();
    refreshToolbarSummaries();
    if(button.closest("[data-studio-menu]")) closeToolbarMenus();
  }catch(error){
    console.error(`Falha no controle ${action}:`, error);
    window.catalogNotify?.({
      title: "Controle indisponível",
      message: error?.message || "Não foi possível executar essa ação.",
      status: "error",
    });
  }
}

export function initCatalogStudio3D({ items, supabase, empresaId, ownerId, token, pedidoComercial = false }){
  studio.pedidoComercial = pedidoComercial;
  if(studio.initialized) return;
  // 15/12/2026: o catálogo junta as cores do mesmo móvel num cartão só (variantGroup), mas aqui cada cor
  // tem o próprio modelo 3D: a biblioteca lista cada cor separada.
  const soltos = [];
  const vistos = new Set();
  (items || []).forEach((item) => (item.variantGroup?.length ? item.variantGroup : [item]).forEach((v) => {
    if(!vistos.has(String(v.id))){ vistos.add(String(v.id)); soltos.push(v); }
  }));
  studio.initialized = true; studio.items = soltos; studio.supabase = supabase; studio.empresaId = empresaId;
  studio.ownerId = ownerId;
  studio.token = token || null;
  $("studioSaveFormatButton")?.addEventListener("click", openSaveFormat);
  $("studioFormatForm")?.addEventListener("submit", saveSelectedFormat);
  $("studioFormatClose")?.addEventListener("click", () => $("studioFormatDialog").close());
  $("studioFormatDialog")?.addEventListener("cancel", event => { if(savingFormat) event.preventDefault(); });
  $("studioFormatCategoryChips")?.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-format-category-chip]");
    if(!chip) return;
    formatCategoryChoice = chip.dataset.formatCategoryChip;
    const custom = $("studioFormatCategoryCustom");
    if(custom) custom.value = "";
    renderFormatCategoryChips();
  });
  $("studioFormatCategoryCustom")?.addEventListener("input", () => renderFormatCategoryChips());
  // Favoritos ficam visíveis desde o carregamento inicial (pedido explícito do usuário: "na barra lateral que
  // já existe hoje onde ficam os formatos, ali eu quero que fique somente os formatos favoritos") — não espera
  // clicar em "Formatos" pra carregar pela 1ª vez.
  loadStudioFormats();
  $("studioSwapItemButton")?.addEventListener("click", openSwapDialog);
  $("studioSwapClose")?.addEventListener("click", () => $("studioSwapDialog")?.close());
  $("studioSwapDialog")?.addEventListener("cancel", event => { if(swappingItem) event.preventDefault(); });
  $("studioSwapSearch")?.addEventListener("input", (event) => renderSwapList(event.target.value));
  $("studioSwapCurrentList")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-swap-target-index]");
    if(!button) return;
    swapTargetIndex = Number(button.dataset.swapTargetIndex);
    studio.selected = swapGroupMembers[swapTargetIndex] || studio.selected;
    renderSwapCurrentList();
    updateSwapDescription();
  });
  $("studioSwapList")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-studio-add]");
    if(!button || button.disabled) return;
    const item = studio.items.find((candidate) => String(candidate.id) === button.dataset.studioAdd);
    const target = swapGroupMembers[swapTargetIndex];
    if(!item || !target) return;
    studio.selected = target;
    button.disabled = true; button.setAttribute("aria-busy", "true");
    swappingItem = true;
    trocarItemSelecionado(item).then((added) => {
      swapGroupMembers[swapTargetIndex] = added;
      renderSwapCurrentList();
      updateSwapDescription();
      button.disabled = false; button.removeAttribute("aria-busy");
    }).catch(() => {
      button.disabled = false; button.removeAttribute("aria-busy");
      window.catalogNotify?.({ title: "Modelo indisponível", message: `Não foi possível trocar por ${item.name}. Tente novamente.`, status: "error" });
    }).finally(() => { swappingItem = false; });
  });
  initStudioLibraryTabs();
  renderLibrary();
  $("studioFloorPlan")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const width = Number($("studioRoomWidth").value);
    const depth = Number($("studioRoomDepth").value);
    if(!Number.isFinite(width) || !Number.isFinite(depth) || width < 1 || depth < 1) return;
    studio.roomWidth = Math.min(width, 500);
    studio.roomDepth = Math.min(depth, 500);
    await ensureScene();
    updateRoomPlan();
    showTopView();
    refreshToolbarSummaries();
    closeToolbarMenus();
  });
  $("studioFloorFinish")?.addEventListener("change", async (event) => {
    try{
      await ensureScene();
      applyFloorFinish(event.target.value, true);
      closeToolbarMenus();
    }catch(error){
      console.error("Falha ao trocar o piso:", error);
      window.catalogNotify?.({ title: "Piso indisponível", message: "Não foi possível aplicar esse acabamento.", status: "error" });
    }
  });
  $("studioToolbar")?.addEventListener("click", handleToolbarMenuClick);
  $("studioToolbar")?.addEventListener("click", handleToolbarAction);
  document.addEventListener("click", (event) => {
    if(!event.target.closest("#studioToolbar")) closeToolbarMenus();
  });
  document.addEventListener("keydown", (event) => {
    if(event.key === "Escape"){
      closeToolbarMenus();
      if(studio.wallDrawActive) setWallDrawActive(false);
    }
  });
  $("studioRulerApply")?.addEventListener("click", calibrateFromRuler);
  $("studioRulerActual")?.addEventListener("keydown", (event) => { if(event.key === "Enter"){ event.preventDefault(); calibrateFromRuler(); } });
  $("studioPlanInput")?.addEventListener("change", async (event) => {
    await loadFloorPlan(event.target.files?.[0]);
    event.target.value = "";
  });
  document.addEventListener("fullscreenchange", () => {
    const active = document.fullscreenElement === $("catalogStudio");
    const button = $("studioFullscreen");
    if(button){ button.textContent = active ? "Sair da tela cheia" : "Tela cheia"; button.setAttribute("aria-pressed", String(active)); }
    refreshToolbarSummaries();
    requestAnimationFrame(resize);
  });
  document.querySelectorAll("[data-studio-preset]").forEach((button) => button.addEventListener("click", () => openPreset(button.dataset.studioPreset)));
  $("studioPresetClose")?.addEventListener("click", () => $("studioPresetDialog").close());
  $("studioPresetForm")?.addEventListener("submit", (event) => { event.preventDefault(); buildPreset(event.currentTarget); });
  $("studioPresetFields")?.addEventListener("input", (event) => {
    const search = event.target.closest("[data-picker-search]");
    if(!search) return;
    const picker = search.closest("[data-picker]");
    const query = normalizeSearch(search.value.trim());
    let visible = 0;
    picker.querySelectorAll("[data-picker-item]").forEach((card) => {
      const match = !query || card.dataset.search.includes(query);
      card.classList.toggle("hidden", !match);
      if(match) visible += 1;
    });
    picker.querySelector(".studio-picker-empty")?.classList.toggle("hidden", visible > 0);
  });
  $("studioPresetFields")?.addEventListener("change", updateLoungeDiagram);
  $("studioLibrarySearch")?.addEventListener("input", (event) => filterLibrary(event.target.value));
  $("studioLibraryList")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-studio-add]");
    if(!button) return;
    const item = studio.items.find((candidate) => String(candidate.id) === button.dataset.studioAdd);
    if(item) addItem(item).catch(() => window.catalogNotify?.({
      title: "Modelo indisponível",
      message: `Não foi possível abrir ${item.name}. Tente novamente.`,
      status: "error",
    }));
  });
  const warmLibraryItem = (event) => {
    const button = event.target.closest("[data-studio-add]");
    if(!button) return;
    const item = studio.items.find((candidate) => String(candidate.id) === button.dataset.studioAdd);
    if(item) warmModel(item);
  };
  $("studioLibraryList")?.addEventListener("pointerover", warmLibraryItem, { passive: true });
  $("studioLibraryList")?.addEventListener("focusin", warmLibraryItem);
  $("studioCanvasHost")?.addEventListener("click", (event) => {
    if(event.target.closest("[data-studio-retry]")) openStudioScene();
    const action = event.target.closest("[data-studio-camera]")?.dataset.studioCamera;
    if(action === "frame-all") frameCamera();
    if(action === "frame-selection") frameCamera("selection");
    if(action === "perspective-view") showPerspectiveView();
    if(action === "top-view") showTopView();
    if(action) refreshToolbarSummaries();
  });
  $("studioEasyControls")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-studio-action]");
    if(button) applyEasyAction(button.dataset.studioAction);
  });
  // ↺/↻: um passo no clique; segurando, repete. Teclado (Enter/Espaço) chega como click sem ponteiro.
  let repetirGiro = null;
  const pararGiro = () => { clearTimeout(repetirGiro?.espera); clearInterval(repetirGiro?.intervalo); repetirGiro = null; };
  document.querySelectorAll("[data-studio-girar]").forEach((botao) => {
    const sentido = Number(botao.dataset.studioGirar);
    botao.addEventListener("pointerdown", (event) => {
      if(event.button !== 0) return;
      event.preventDefault(); botao.setPointerCapture?.(event.pointerId); pararGiro();
      const passo = event.shiftKey ? 90 : PASSO_GIRO;
      passoGiro(sentido, passo);
      repetirGiro = { espera: setTimeout(() => { repetirGiro.intervalo = setInterval(() => passoGiro(sentido, passo), 160); }, 420) };
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((tipo) => botao.addEventListener(tipo, pararGiro));
    botao.addEventListener("click", (event) => { if(event.detail === 0) passoGiro(sentido, event.shiftKey ? 90 : PASSO_GIRO); });
  });
  const campoAngulo = $("studioRotateAngle");
  campoAngulo?.addEventListener("change", () => { definirAnguloSelecionado(Number(campoAngulo.value)); campoAngulo.value = anguloSelecionado(); });
  campoAngulo?.addEventListener("keydown", (event) => {
    if(event.key === "Enter"){ event.preventDefault(); definirAnguloSelecionado(Number(campoAngulo.value)); campoAngulo.value = anguloSelecionado(); campoAngulo.select(); }
    if(event.key === "ArrowUp" || event.key === "ArrowDown"){ event.preventDefault(); passoGiro(event.key === "ArrowUp" ? 1 : -1, event.shiftKey ? 90 : 1); campoAngulo.value = anguloSelecionado(); }
  });
  campoAngulo?.addEventListener("focus", () => campoAngulo.select());
  campoAngulo?.addEventListener("blur", atualizarAnguloGiro);
  // Botões "Selecionar todos" e "Criar formato" na barra da câmera (site e pedido usam o mesmo módulo).
  const barraCamera = document.querySelector(".studio-camera-controls");
  if(barraCamera && !barraCamera.querySelector("[data-studio-selecao]")){
    barraCamera.insertAdjacentHTML("beforeend", '<button type="button" data-studio-selecao="todos" title="Selecionar todos os móveis (Ctrl + A). Ctrl ou Shift + clique junta um por um" disabled>Selecionar todos</button>'
      + '<button type="button" data-studio-selecao="formato" title="Salvar como formato os móveis selecionados, ou todos se nada estiver selecionado" disabled>Criar formato</button>');
    barraCamera.addEventListener("click", (event) => {
      const acao = event.target.closest("[data-studio-selecao]")?.dataset.studioSelecao;
      if(acao === "todos") selecionarTodos();
      if(acao === "formato") criarFormatoDaCena();
    });
  }
  // Ctrl+A seleciona tudo, Ctrl+C copia e Ctrl+V cola os móveis (no Mac, Command).
  document.addEventListener("keydown", (event) => {
    const tecla = event.key.toLowerCase();
    if(!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || !["a", "c", "v"].includes(tecla)) return;
    if($("catalogStudio")?.classList.contains("hidden") || studio.cenaModal || document.querySelector("dialog[open]")) return;
    if(event.target.closest?.("input, textarea, select, [contenteditable=true]")) return;
    if(tecla === "c" && String(window.getSelection?.() || "")) return; // texto selecionado: cópia normal
    if(tecla === "a"){ if(studio.objects.length){ event.preventDefault(); selecionarTodos(); } return; }
    if(tecla === "c"){ if(copiarSelecionados()) event.preventDefault(); return; }
    if(studio.copiados?.length){ event.preventDefault(); if(!event.repeat) colarCopiados(); }
  });
  // Q / E giram o móvel selecionado (Shift = 90°), fora de campos de texto e só com o 3D Livre aberto.
  document.addEventListener("keydown", (event) => {
    const tecla = event.key.toLowerCase();
    if((tecla === "c" || tecla === "f") && !event.ctrlKey && !event.metaKey && !event.altKey
      && !$("catalogStudio")?.classList.contains("hidden") && !document.querySelector("dialog[open]")
      && !event.target.closest?.("input, textarea, select, [contenteditable=true]")){
      event.preventDefault();
      frameCamera(tecla === "f" ? "selection" : "composition");
      return;
    }
    if((tecla !== "q" && tecla !== "e") || event.ctrlKey || event.metaKey || event.altKey) return;
    if(!studio.selected || $("catalogStudio")?.classList.contains("hidden") || document.querySelector("dialog[open]")) return;
    if(event.target.closest?.("input, textarea, select, [contenteditable=true]")) return;
    event.preventDefault();
    passoGiro(tecla === "e" ? 1 : -1, event.shiftKey ? 90 : PASSO_GIRO);
  });
  $("studioGroupButton")?.addEventListener("click", toggleGrouping);
  $("studioGroupingFinish")?.addEventListener("click", toggleGrouping);
  $("studioGroupingCancel")?.addEventListener("click", cancelGrouping);
  $("studioUngroupButton")?.addEventListener("click", ungroupSelected);
  $("studioEnvironmentInput")?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if(!file) return;
    try{
      await ensureScene();
      loadEnvironment(file);
      closeToolbarMenus();
    }catch(error){
      console.error("Falha ao adicionar imagem de fundo:", error);
      window.catalogNotify?.({ title: "Imagem não adicionada", message: "O ambiente 3D não está disponível.", status: "error" });
    }
  });
  $("studioWallSide")?.addEventListener("change", refreshWallControls);
  $("studioWallSelector")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-wall-side]");
    if(button) selectWallSide(button.dataset.wallSide);
  });
  $("studioCustomWallList")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-custom-wall-id]");
    if(button) selectCustomWall(button.dataset.customWallId);
  });
  $("studioCustomWallRemove")?.addEventListener("click", removeSelectedCustomWall);
  $("studioWallDrawFinish")?.addEventListener("click", () => setWallDrawActive(false));
  $("studioEnvironmentControls")?.addEventListener("click", (event) => {
    const fit = event.target.closest("[data-wall-fit]");
    if(fit){
      const entry = selectedWallEntry();
      if(!entry) return;
      entry.fit = fit.dataset.wallFit;
      const side = $("studioWallSide")?.value || "back";
      configureWallTexture(entry, side === "left" || side === "right" ? studio.roomDepth : studio.roomWidth);
      refreshWallControls();
      return;
    }
    const wallAction = event.target.closest("[data-wall-action]");
    if(wallAction){
      adjustSelectedWall(wallAction.dataset.wallAction);
      return;
    }
    const floorAction = event.target.closest("[data-floor-action]");
    if(floorAction) adjustFloor(floorAction.dataset.floorAction);
  });
  $("studioRenderCancel")?.addEventListener("click", () => $("studioRenderOptions").close());
  $("studioRenderForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    $("studioRenderOptions").close();
    renderWithAI(values);
  });
  $("studioResultClose")?.addEventListener("click", () => $("studioResultDialog").close());
  window.addEventListener("catalog-studio-open", openStudioScene, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if(!document.hidden && studio.renderer) requestAnimationFrame(resize);
  });
  refreshToolbarSummaries();
}

// Cenas e imagens salvas pertencem aos projetos no Supabase.
let projectBusy = false;
const savedImageData = new WeakMap();
// jpeg=true: a cena guardada junto das imagens do projeto (snapshotCena) usa JPEG até 1600px — PNG de foto de parede
// deixaria o arquivo da cena com vários MB.
const savedImageJpeg = new WeakMap();
function imageData(image, jpeg = false){
  if(!image) return null;
  const cache = jpeg ? savedImageJpeg : savedImageData;
  if(cache.has(image)) return cache.get(image);
  const canvas = document.createElement('canvas');
  const w = image.naturalWidth || image.width, h = image.naturalHeight || image.height;
  const escala = jpeg ? Math.min(1, 1600 / Math.max(w, h)) : 1;
  canvas.width = Math.max(1, Math.round(w * escala)); canvas.height = Math.max(1, Math.round(h * escala));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  const data=jpeg ? canvas.toDataURL('image/jpeg', .84) : canvas.toDataURL('image/png');cache.set(image,data);return data;
}
function wallData(w, jpeg = false){ return { name:w.name, start:w.start?.toArray(), end:w.end?.toArray(), height:w.height, image:imageData(w.image, jpeg), fit:w.fit, x:w.x, y:w.y, zoom:w.zoom }; }
// Retrato da cena (móveis, posições, giros, sala, paredes com foto, piso, câmera) no mesmo formato que openProject lê,
// sem os dados de "projeto do 3D Livre" (id/nome/dono). Vai junto de cada print/renderização salvos num projeto.
function snapshotCena(jpeg = true){
  return { version:1, roomWidth:studio.roomWidth, roomDepth:studio.roomDepth, wallHeight:studio.wallHeight, floorFinish:studio.floorFinish,
    floorPlanSource:studio.floorPlanSource, gridVisible:studio.gridVisible,
    walls:Object.fromEntries(Object.entries(studio.walls).map(([k,w])=>[k,wallData(w, jpeg)])), customWalls:studio.customWalls.map((w)=>wallData(w, jpeg)),
    objects:studio.objects.map(o=>({itemId:o.userData.item.id, position:o.position.toArray(), rotation:o.rotation.toArray(), scale:o.scale.toArray(), group:o.userData.catalogGroupId})),
    camera:studio.camera ? {position:studio.camera.position.toArray(), target:studio.orbit.target.toArray(), topView:isTopViewActive()} : null };
}
async function restoreWallImage(w, data){
  if(!data.image) return;
  const image = new Image(); image.src = data.image; await image.decode();
  const {THREE}=studio.three;
  w.canvas=document.createElement('canvas'); w.texture=new THREE.CanvasTexture(w.canvas); w.texture.colorSpace=THREE.SRGBColorSpace;
  w.material=new THREE.MeshBasicMaterial({map:w.texture,side:THREE.DoubleSide}); w.mesh.material=w.material;
  Object.assign(w,{image,fit:data.fit,x:data.x,y:data.y,zoom:data.zoom});
}
function cenaValida(data){
  if(data?.version!==1 || !Array.isArray(data.objects) || data.objects.length>1000 || !Number.isFinite(data.roomWidth) || data.roomWidth<1 || data.roomWidth>500 || !Number.isFinite(data.roomDepth) || data.roomDepth<1 || data.roomDepth>500) throw new Error('Arquivo de projeto inválido');
  const validVector=v=>Array.isArray(v)&&v.length>=3&&v.slice(0,3).every(n=>Number.isFinite(n)&&Math.abs(n)<10000);
  if(data.objects.some(o=>!validVector(o.position)||!validVector(o.rotation)||!validVector(o.scale)) || (data.customWalls||[]).some(w=>!validVector(w.start)||!validVector(w.end))) throw new Error('Coordenadas inválidas');
}
// Monta a cena a partir de um retrato (snapshotProject/snapshotCena): limpa móveis e paredes atuais e recria tudo.
// Devolve quantos móveis não puderam ser recriados (item sem modelo 3D ou fora do catálogo).
async function carregarCena(data,{validar=true}={}){
    if(validar) cenaValida(data);
    await ensureScene(); selectObject(null);
    studio.objects.forEach(o=>studio.scene.remove(o)); studio.objects=[];
    for(const w of [...studio.customWalls,...Object.values(studio.walls)]){studio.scene.remove(w.mesh,w.floorLine);w.mesh.geometry.dispose();w.material?.dispose();w.texture?.dispose();}
    studio.customWalls=[];studio.walls={};studio.selectedCustomWallId=null;
    studio.roomWidth=data.roomWidth;studio.roomDepth=data.roomDepth;studio.wallHeight=data.wallHeight || 4;
    if($('studioRoomWidth')) $('studioRoomWidth').value=data.roomWidth;
    if($('studioRoomDepth')) $('studioRoomDepth').value=data.roomDepth;
    studio.floorPlanSource=data.floorPlanSource;
    if(data.floorPlanSource){
      applyFloorPlanTexture(data.floorPlanSource);
      await new Promise((resolve,reject)=>{const image=new Image();image.onload=resolve;image.onerror=()=>reject(new Error("Planta indisponível"));image.src=data.floorPlanSource;});
    }
    applyFloorFinish(data.floorFinish || 'neutral');studio.gridVisible=data.gridVisible!==false;
    const {THREE}=studio.three;
    for(const saved of data.customWalls || []){
      const w=createCustomWall(new THREE.Vector3(...saved.start),new THREE.Vector3(...saved.end));
      if(w){ w.height=saved.height;w.name=saved.name;await restoreWallImage(w,saved);updateCustomWallGeometry(w); }
    }
    for(const [side,saved] of Object.entries(data.walls || {})){
      if(!['back','front','left','right'].includes(side)) continue;
      const w={mesh:new THREE.Mesh(new THREE.PlaneGeometry(1,1)),...saved};
      await restoreWallImage(w,saved);studio.walls[side]=w;studio.scene.add(w.mesh);
    }
    updateRoomPlan(); let missing=0;
    for(const saved of data.objects){
      const item=itemPorId(saved.itemId);
      if(!item?.glb){missing++;continue;}
      try{const o=await addItem(item,0,{position:saved.position});o.position.fromArray(saved.position);o.rotation.fromArray(saved.rotation);o.scale.fromArray(saved.scale);o.userData.catalogGroupId=saved.group;rememberValidTransform(o);}catch{missing++;}
    }
    if(data.camera?.topView) showTopView();
    else showPerspectiveView();
    if(data.camera){studio.cameraFrame=null;studio.camera.position.fromArray(data.camera.position);studio.orbit.target.fromArray(data.camera.target);studio.orbit.update();}
    selectObject(null);updateCount();refreshToolbarSummaries();refreshCustomWallSelection();
    return missing;
}
// Item pelo id, incluindo as variantes de cor (studio.items traz só a principal de cada grupo de variantes).
function itemPorId(id){
  const alvo=String(id);
  for(const item of studio.items){
    if(String(item.id)===alvo) return item;
    const variante=(item.variantGroup||[]).find(v=>String(v.id)===alvo);
    if(variante) return variante;
  }
  return null;
}
function readDesignRules(){
  return Object.fromEntries(['wallGap','furnitureGap','tableGap','aisle','quantity','brief'].map(k=>[k,k==='brief'?$('design-'+k)?.value || '':Number($('design-'+k)?.value ?? ({wallGap:.5,furnitureGap:.4,tableGap:1.2,aisle:1.2,quantity:12}[k]))]));
}
function beginWallDrag(event){
  if(event.button!==0 || studio.wallDrawActive || studio.rulerActive || studio.cropActive || !isTopViewActive()) return false;
  const point=wallPointFromPointer(event);if(!point)return false;
  const threshold=Math.max(.15,studio.camera.position.y*.015);
  let best=null;
  for(const wall of studio.customWalls){
    for(const end of ['start','end']){const distance=point.distanceTo(wall[end]);if(distance<threshold && (!best||distance<best.distance))best={wall,end,distance};}
    const segment=wall.end.clone().sub(wall.start), t=Math.max(0,Math.min(1,point.clone().sub(wall.start).dot(segment)/segment.lengthSq()));
    const distance=point.distanceTo(wall.start.clone().addScaledVector(segment,t));
    if(distance<threshold*.6 && !best)best={wall,end:null,distance};
  }
  if(!best)return false;
  selectCustomWall(best.wall.id);studio.wallDrag={...best,point,start:best.wall.start.clone(),finish:best.wall.end.clone()};
  studio.orbit.enabled=false;studio.renderer.domElement.setPointerCapture(event.pointerId);return true;
}
function moveWallDrag(event){
  const drag=studio.wallDrag;if(!drag)return false;const point=wallPointFromPointer(event);if(!point)return true;
  if(drag.end){if(point.distanceTo(drag.wall[drag.end==='start'?'end':'start'])>=.2)drag.wall[drag.end].copy(point);}
  else{const delta=point.clone().sub(drag.point);delta.x=Math.max(-studio.roomWidth/2-Math.min(drag.start.x,drag.finish.x),Math.min(studio.roomWidth/2-Math.max(drag.start.x,drag.finish.x),delta.x));delta.z=Math.max(-studio.roomDepth/2-Math.min(drag.start.z,drag.finish.z),Math.min(studio.roomDepth/2-Math.max(drag.start.z,drag.finish.z),delta.z));drag.wall.start.copy(drag.start).add(delta);drag.wall.end.copy(drag.finish).add(delta);}
  updateCustomWallGeometry(drag.wall);renderWallDrawPreview(drag.wall.start,drag.wall.end);renderCustomWallList();return true;
}

async function buildDesignedSpace(){
  const button=$('studioDesignBuild'),status=$('studioDesignStatus'),rules=readDesignRules();
  if(['wallGap','furnitureGap','tableGap','aisle'].some(k=>!Number.isFinite(rules[k])||rules[k]<0||rules[k]>10)||!Number.isInteger(rules.quantity)||rules.quantity<1||rules.quantity>100){status.textContent='Confira as distâncias (0 a 10 m) e a quantidade (1 a 100).';return;}
  const chosen=[...document.querySelectorAll('#studioDesignItems input:checked')].map(e=>studio.items.find(i=>String(i.id)===e.value)).filter(Boolean);
  if(!chosen.length){status.textContent='Selecione os modelos que deseja usar.';return;}
  if(chosen.length*rules.quantity>300){status.textContent='Monte até 300 itens por vez.';return;}
  button.disabled=true;let added=0,failed=0;let strategy='Distribuição automática por medidas';
  try{
    await ensureScene();projectBusy=true;
    let requests=chosen.map(i=>({itemId:String(i.id),quantity:rules.quantity,zone:'any'}));
    if(rules.brief.trim()){
      status.textContent='A IA está interpretando suas orientações…';
      try{
        const {data,error}=await window.CatalogCredits.invoke('studio-ai-engine',{body:{action:'plan_layout',empresa_id:studio.empresaId,catalog_token:sessionStorage.getItem('catalogo_token'),prompt:rules.brief,scene:{rules,room:{width:studio.roomWidth,depth:studio.roomDepth},items:chosen.map(i=>({id:String(i.id),name:i.name,dimensions:i.dimensions}))}}});
        if(error||!Array.isArray(data?.plan?.items))throw new Error('Planejamento IA indisponível');
        requests=chosen.map(i=>{const proposal=data.plan.items.find(p=>String(p.itemId)===String(i.id));return {itemId:String(i.id),quantity:rules.quantity,zone:['front','back','left','right','any'].includes(proposal?.zone)?proposal.zone:'any'};});
        strategy='Orientações interpretadas pela IA';
      }catch{strategy='IA indisponível; distribuição por medidas, sem interpretação do texto';}
    }
    const {fitsPlacement}=await import('./studio-layout.mjs');const {THREE}=studio.three;
    const boxOf=o=>{const b=new THREE.Box3().setFromObject(o);return {minX:b.min.x,maxX:b.max.x,minZ:b.min.z,maxZ:b.max.z,table:/mesa/i.test(o.userData.item.name)};};
    const occupied=studio.objects.map(boxOf);
    const existingAisle=occupied.some(b=>rules.aisle>0&&b.minX<rules.aisle/2&&b.maxX>-rules.aisle/2);
    const wallAisle=studio.customWalls.some(w=>Math.min(w.start.x,w.end.x)<rules.aisle/2&&Math.max(w.start.x,w.end.x)>-rules.aisle/2);
    if(existingAisle || (rules.aisle>0&&wallAisle))throw new Error('O corredor central já está ocupado por móveis ou paredes. Libere essa faixa ou ajuste sua largura antes de montar.');
    for(const request of requests){
      const item=chosen.find(i=>String(i.id)===request.itemId);
      for(let n=0;n<request.quantity;n++){
        status.textContent=`Posicionando ${item.name} (${n+1}/${request.quantity})…`;
        let object;try{object=await addItem(item);}catch{failed+=request.quantity-n;break;}
        const initial=boxOf(object),w=initial.maxX-initial.minX,d=initial.maxZ-initial.minZ;
        const offsetX=(initial.maxX+initial.minX)/2-object.position.x,offsetZ=(initial.maxZ+initial.minZ)/2-object.position.z;
        const candidates=[];const step=Math.max(.2,Math.max(studio.roomWidth,studio.roomDepth)/150);
        for(let z=-studio.roomDepth/2+rules.wallGap+d/2;z<=studio.roomDepth/2-rules.wallGap-d/2;z+=step)
          for(let x=-studio.roomWidth/2+rules.wallGap+w/2;x<=studio.roomWidth/2-rules.wallGap-w/2;x+=step)candidates.push({x,z});
        const score=p=>request.zone==='front'?-p.z:request.zone==='back'?p.z:request.zone==='left'?p.x:request.zone==='right'?-p.x:p.z;
        candidates.sort((a,b)=>score(a)-score(b));
        const position=candidates.find(p=>fitsPlacement({minX:p.x-w/2,maxX:p.x+w/2,minZ:p.z-d/2,maxZ:p.z+d/2,table:initial.table},occupied,studio.customWalls,{width:studio.roomWidth,depth:studio.roomDepth},rules));
        if(!position){studio.scene.remove(object);studio.objects.splice(studio.objects.indexOf(object),1);failed+=request.quantity-n;break;}
        object.position.x=position.x-offsetX;object.position.z=position.z-offsetZ;rememberValidTransform(object);occupied.push(boxOf(object));added++;
        await new Promise(resolve=>requestAnimationFrame(resolve));
      }
    }
    selectObject(null);updateCount();showTopView();
    status.textContent=`${strategy}. ${added} itens adicionados.${failed?` ${failed} não couberam ou estavam indisponíveis.`:''} Distâncias verificadas nas bordas dos modelos. Use modelos de cadeiras para considerar sua ocupação.`;
  }catch(e){status.textContent=e.message;}
  finally{projectBusy=false;button.disabled=false;}
}

// ---------------------------------------------------------------------------------------------------------------
// Editor de cena do projeto (pedido do usuário: clicar num print/renderização salvo no projeto abre um modal com o 3D
// daquela composição, onde dá pra TROCAR um móvel por outro — e só isso; o projeto tira do pedido o que saiu e põe o
// que entrou). Reaproveita a MESMA cena/renderer do 3D Livre (mesma escala, luz e modelos do print original): o canvas
// é emprestado pro modal (studio.cenaModal.host), a cena do print é carregada e, ao fechar, o canvas volta pro 3D Livre
// e o estado que a pessoa tinha lá é recarregado (backup em PNG, sem perda). Sem arrastar nem girar móveis: um clique
// (sem arrastar a câmera) seleciona, e cenaEditor.trocar() troca o selecionado mantendo posição e giro.
function cenaModalPointerDown(event){
  if(studio.cenaModal) studio.cenaModal.down = { x: event.clientX, y: event.clientY };
}
function cenaModalPointerUp(event){
  const modal = studio.cenaModal;
  if(!modal?.down || event.button !== 0) return;
  const moveu = Math.hypot(event.clientX - modal.down.x, event.clientY - modal.down.y);
  modal.down = null;
  if(moveu > 6) return; // foi um arrasto de câmera, não um clique
  const { THREE } = studio.three;
  const rect = studio.renderer.domElement.getBoundingClientRect();
  const ponteiro = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  const raio = new THREE.Raycaster(); raio.setFromCamera(ponteiro, studio.camera);
  const acerto = raio.intersectObjects(studio.objects, true)[0];
  let raiz = acerto?.object || null;
  while(raiz && raiz.parent && !studio.objects.includes(raiz)) raiz = raiz.parent;
  cenaModalSelecionar(raiz && studio.objects.includes(raiz) ? raiz : null);
}
function cenaModalSelecionar(objeto){
  const modal = studio.cenaModal;
  if(!modal) return;
  if(modal.destaque){ studio.scene.remove(modal.destaque); modal.destaque.geometry?.dispose(); modal.destaque.material?.dispose(); modal.destaque = null; }
  studio.selected = objeto || null;
  if(objeto){
    modal.destaque = new studio.three.THREE.BoxHelper(objeto, 0xb08a52);
    modal.destaque.material.depthTest = false; modal.destaque.renderOrder = 10;
    studio.scene.add(modal.destaque);
  }
  const item = objeto?.userData.item;
  modal.onSelecionar?.(item ? { id: String(item.id), nome: item.name, foto: item.photo || "", categoria: item.catLabel || "" } : null);
}

let preparandoFotoItem=false;
export const cenaEditor = {
  pronto: () => studio.initialized,
  ocupado: () => Boolean(studio.cenaModal),
  // Móveis que podem entrar na cena: qualquer item do catálogo com modelo 3D (mesma lista da biblioteca do 3D Livre).
  itens: () => studio.items.filter((item) => item.glb).map((item) => ({ id: String(item.id), nome: item.name, foto: item.photo || "", categoria: item.catLabel || "", busca: normalizeSearch(`${item.name} ${item.catLabel || ""}`) })),
  normalizar: normalizeSearch,
  async fotoDoItem(itemId){
    if(studio.cenaModal||projectBusy||preparandoFotoItem)throw Error('Conclua a edição do 3D aberto antes de personalizar este móvel.');
    if(!itemPorId(itemId)?.glb)throw Error('O modelo 3D deste móvel não está disponível.');
    preparandoFotoItem=true;
    const host=document.createElement('div');host.style.cssText='position:fixed;left:-12000px;top:0;width:1200px;height:800px;pointer-events:none';host.setAttribute('aria-hidden','true');document.body.appendChild(host);
    try{
      const resultado=await cenaEditor.abrir(host,{version:1,roomWidth:12,roomDepth:12,wallHeight:4,floorFinish:'neutral',walls:{},customWalls:[],
        objects:[{itemId,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}],camera:{position:[4,2.5,5],target:[0,.6,0]}});
      if(resultado.faltando)throw Error('Não foi possível carregar o modelo 3D deste móvel.');
      const foto=capturarFotoEstudio();
      if(!foto?.src)throw Error('Não foi possível capturar a imagem deste móvel.');
      return foto.src;
    }finally{try{await cenaEditor.fechar();}finally{host.remove();preparandoFotoItem=false;}}
  },
  async abrir(host, snapshot, { onSelecionar } = {}){
    if(studio.cenaModal) await cenaEditor.fechar();
    cenaValida(snapshot);
    await ensureScene();
    selectObject(null);
    const modal = { host, casa: $("studioCanvasHost"), backup: snapshotCena(false), onSelecionar, destaque: null, down: null, carregando: null };
    studio.cenaModal = modal;
    const canvas = studio.renderer.domElement;
    host.appendChild(canvas);
    canvas.addEventListener("pointerdown", cenaModalPointerDown);
    canvas.addEventListener("pointerup", cenaModalPointerUp);
    modal.carregando = carregarCena(snapshot, { validar: false });
    const faltando = await modal.carregando;
    if(studio.cenaModal !== modal) return { faltando };
    if(studio.grid) studio.grid.visible = false;
    if(studio.roomBorder) studio.roomBorder.visible = false;
    studio.transform.detach();
    studio.orbit.enabled = true;
    cenaModalSelecionar(null);
    resize(); requestAnimationFrame(resize);
    return { faltando };
  },
  selecionado(){
    const item = studio.cenaModal && studio.selected?.userData.item;
    return item ? { id: String(item.id), nome: item.name } : null;
  },
  // Troca o móvel selecionado. Devolve { antigo, novo } (ids) pro projeto ajustar o pedido.
  async trocar(novoId){
    if(!studio.cenaModal || !studio.selected) throw new Error("Clique num móvel da cena para trocar.");
    const novo = itemPorId(novoId);
    if(!novo?.glb) throw new Error("Esse item não tem modelo 3D.");
    const antigo = studio.selected.userData.item;
    const colocado = await trocarItemSelecionado(novo);
    studio.transform.detach();
    cenaModalSelecionar(colocado);
    return { antigo: String(antigo.id), novo: String(novo.id) };
  },
  // Print novo (mesmo recorte/piso branco do "Tirar print") + a cena como está agora.
  capturar(){
    const foto = capturarPrintLimpo();
    return { foto, snapshot: snapshotCena() };
  },
  // Pedido da IA com a cena editada (síncrono). A chamada em si (executarIA) pode rodar depois de fechar o modal.
  corpoIA: () => montarCorpoIA(),
  // Assistente comercial (catalogo-assistente.mjs): monta um FORMATO cadastrado do 3D Livre num palco escondido, só com os
  // móveis escolhidos para cada posição (selecao = { chaveDaPosição: itemId }; posição sem móvel fica fora da cena), e
  // devolve o mesmo pedido de "Renderizar com IA" (foto de estúdio) + o retrato da cena. Quem chama fecha com fechar().
  async montarFormato(host, formatoId, selecao = {}){
    if(!availableFormats.length) await loadStudioFormats();
    const format = availableFormats.find((f) => f.key === formatoId);
    if(!format) throw new Error("Esse formato não está mais cadastrado.");
    await cenaEditor.abrir(host, { version: 1, roomWidth: 12, roomDepth: 12, wallHeight: 4, floorFinish: "neutral", walls: {}, customWalls: [], objects: [], camera: null });
    const escolhidos = {};
    for(const role of format.roles){
      const item = selecao[role.key] ? itemPorId(selecao[role.key]) : null;
      if(item?.glb) escolhidos[role.key] = item;
    }
    if(!Object.keys(escolhidos).length) throw new Error("Nenhum dos móveis escolhidos tem modelo 3D.");
    const layout = format.layout(escolhidos.sofa?.dimensions || { width: 1.8, depth: .9 });
    const grupo = crypto.randomUUID();
    for(const role of format.roles){
      const item = escolhidos[role.key];
      if(!item) continue;
      for(const lugar of layout[role.key] || []){
        const objeto = await addItem(item, 0, { position: lugar.position, rotation: lugar.rotation });
        objeto.userData.catalogGroupId = grupo;
      }
    }
    selectObject(null); updateCount();
    return { corpo: montarCorpoIA(), snapshot: snapshotCena(), formato: format.title };
  },
  executarIA,
  async fechar(){
    const modal = studio.cenaModal;
    if(!modal) return;
    try{ await modal.carregando; }catch{ /* cena do print não carregou — ainda assim devolve o 3D Livre */ }
    modal.onSelecionar = null;
    cenaModalSelecionar(null);
    const canvas = studio.renderer.domElement;
    canvas.removeEventListener("pointerdown", cenaModalPointerDown);
    canvas.removeEventListener("pointerup", cenaModalPointerUp);
    studio.cenaModal = null;
    (modal.casa || $("studioCanvasHost"))?.appendChild(canvas);
    try{ await carregarCena(modal.backup, { validar: false }); }catch(error){ console.warn("Não foi possível restaurar o 3D Livre:", error); }
    studio.orbit.enabled = shouldEnableOrbit();
    resize();
  },
};
