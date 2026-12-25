import { imagemOriginalProjeto, configurarImagensRender } from "./projeto-imagens.mjs";
import { prepararRevisaoPedido } from './assistente-pedido-revisao.mjs?v=20261215-helena';
import { escolherPersonalizacaoComFotos, chaveEscolha } from './catalogo-personalizacao-modal.mjs?v=20261118-reuso';
import { carregarCenaSalva } from './projeto-cena-salva.mjs';
import { guardarRenderPendente, removerRenderPendente, listarRendersPendentes } from './projeto-render-pendentes.mjs';
// Frete e montagem saíram da lista do pedido e foram para a etapa Financeiro e pagamentos (out/2026).
import { sinalizarDisponibilidade } from "./pedido-disponibilidade-comercial.mjs?v=20261220-contagem";
// Projetos do catálogo (pedido explícito do usuário): o decorador monta, DE DENTRO do catálogo, um projeto pro
// casal — dividido em ambientes com o nome que ele quiser (Cerimônia, Bar, Lounge...), com os móveis escolhidos
// (e quantidades) e as renderizações 3D/IA de cada ambiente — e pode enviar o pedido à Chiavari. Também é onde vive
// a ferramenta de Plantas legendadas (ver seção própria mais abaixo).
//
// Pedido explícito do usuário numa sessão seguinte: "remova o link do projeto, remova os layout do projeto
// também, deixe apenas a planta dentro dessa modalidade" — a apresentação pública com link+senha
// (`projeto.html`/`.css`/`.mjs`, apagados) e o editor de layouts/Designer de IA
// (`catalogo-layouts.mjs`/`.css`, `catalogo-designer.mjs`, `projeto-layout.mjs`, todos apagados) saíram por
// completo. Ambientes/móveis/renderizações/"Enviar pedido" continuam exatamente como estavam — são a base de
// dados que a planta usa pra legendar (cada ponto marcado nela aponta pra um destes ambientes). O banco (RPCs
// projeto_compartilhar/projeto_publico/layout_*, a tabela projeto_layouts, as colunas projetos.slug/pin_hash/
// compartilhar/layout_id) não foi tocado — mesma cautela já documentada neste arquivo pra outras remoções: fica
// órfão, não apagado, sem misturar limpeza de banco não pedida com a mudança pedida.
//
// Módulo self-contido, mesmo padrão de catalogo-biblioteca.mjs: não importa nada de
// catalogo.mjs — recebe o que precisa em initCatalogProjetos(). Três peças de tela:
//   1. o overlay #catalogProjetos (lista de projetos + espaço de trabalho de UM projeto);
//   2. o "dock" #catalogProjetoDock — pílula fixa no canto superior direito (abaixo da busca; no celular, inferior esquerdo) que mostra em qual projeto/ambiente as
//      próximas ações caem ("Ana & Bruno · Bar") e deixa trocar de ambiente sem sair da navegação;
//   3. o botão "＋" de cada item (projetoAddMarkup) que adiciona o item ao ambiente ativo em um toque.
//
// Dados: RPCs projeto_* (migration 20260920000100_projetos.sql), que já decidem sozinhas quem enxerga o quê — o
// decorador (token do catálogo) só vê os PRÓPRIOS projetos; a equipe (login) vê os da empresa. O projeto inteiro
// (ambientes → itens/renders/notas) vive num jsonb só, salvo por projeto_salvar com autosave (debounce). Nada aqui
// mostra ou envia preço: o catálogo nunca teve valores.

import { arquivosDoBucket } from "./catalogo-arquivos.mjs";
import { dadosApresentacao, pedidoPreviewHtml, imprimirPedido, abrirVisualizacaoPedido, layoutPedido, layoutSeletorHtml, ligarSeletorLayout, geralHtml, apresentacaoHtml, imprimirApresentacao, reordenarItens, transferirItens, bindOrdenacao, moverAmbiente, bindOrdenacaoAmbientes, definirPersonalizacoes, opcoesPersonalizacaoDoItem, textoEscolhas, definirAvisosStatus, definirRespostasSublocacao } from './projeto-apresentacao.mjs?v=20261219-parceiro';

const temCena = render => Boolean(render?.cena?.url || render?.cena?.snapshot);
const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[ch]));
const escapeAttr = (value) => escapeHtml(value).replace(/`/g, "&#96;");

// Mesma otimização de imagem de catalogo.mjs (duplicada de propósito — módulo self-contido). `resize=contain` é
// obrigatório: só `width` faz o Storage manter a altura original (foto cortada/esticada).
// Autor das imagens do 3D (nov/2026, Produtividade comercial): o usuário logado da equipe, gravado em cada imagem
// (criado_por) e na renderização com IA (ia_por/ia_em). Decorador (token do catálogo) não tem usuário: fica sem autor.
let AUTOR_3D = null;
function autor3d(){
  if (AUTOR_3D === null) { AUTOR_3D = ""; try { ctx.supabase?.auth?.getSession?.().then((r) => { AUTOR_3D = r?.data?.session?.user?.id || ""; }).catch(() => {}); } catch (_) {} }
  return AUTOR_3D || undefined;
}
function otimizarFoto(url, width, quality = 74){
  if(!url || typeof url !== "string" || !width) return url;
  url = imagemOriginalProjeto(url);
  if(url.includes('/storage/v1/object/public/projetos/')) return url;
  const marcador = "/storage/v1/object/public/";
  const indice = url.indexOf(marcador);
  if(indice === -1) return url;
  const base = url.slice(0, indice);
  const caminho = url.slice(indice + marcador.length);
  const separador = caminho.includes("?") ? "&" : "?";
  return `${base}/storage/v1/render/image/public/${caminho}${separador}width=${width}&quality=${quality}&resize=contain`;
}

const SUGESTOES_AMBIENTE = ["Cerimônia", "Mesa de convidados", "Bar", "Lounge", "Bistrôs", "Recepção", "Pista de dança"];
const STATUS_LABEL = { rascunho: "Rascunho", pedido_enviado: "Pedido enviado", em_analise: "Em análise", convertido: "Convertido em pedido" };
const FOTO_VAZIA = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNDAgMjQwIj48cmVjdCB3aWR0aD0iMjQwIiBoZWlnaHQ9IjI0MCIgZmlsbD0iI2YxZjJmNCIvPjwvc3ZnPg==";

let ctx = null;
// Bucket "projetos": o decorador (sem login) passa pela função catalogo-arquivos — ver catalogo-arquivos.mjs.
function pastaArquivosProjeto(project = S.current){
  const empresa = ctx.getSession().empresa_id;
  if(!ctx.pedidoComercial) return empresa + '/' + project.id;
  project.dados.arquivos_comercial_id ||= crypto.randomUUID();
  return empresa + '/comercial/' + project.dados.arquivos_comercial_id;
}
function arquivosProjeto(){
  const bucket=arquivosDoBucket(ctx.supabase, "projetos", () => ctx.getSession());
  if(!ctx.pedidoComercial) return bucket;
  return {
    upload: (...args) => bucket.upload(...args),
    getPublicUrl: (...args) => bucket.getPublicUrl(...args),
    list: (...args) => bucket.list(...args),
    remove: paths => {
      const prefix=pastaArquivosProjeto() + '/';
      const proprios=paths.filter(path=>String(path).startsWith(prefix));
      return proprios.length ? bucket.remove(proprios) : Promise.resolve({data:[],error:null});
    }
  };
}
const S = {
  enabled: false,
  list: [], listLoaded: false, listError: "",
  current: null,      // projeto aberto/ativo (com dados completos), o mesmo que o dock mostra
  activeAmb: null,    // id do ambiente ativo: onde caem "＋ adicionar" e "salvar renderização"
  view: "list",       // "list" | "work" — só vale com o overlay aberto
  open: false,        // overlay aberto?
  filter: "todos",    // filtro da lista (equipe): "todos" | "pedidos"
  save: "idle", rev: 0, saveTimer: 0, savePromise: null, saveError: "",
  dockHidden: true, dockPop: false,
  // Plantas legendadas (ver seção própria mais abaixo): "workTab" decide se o painel do espaço de trabalho mostra o
  // ambiente ativo (de sempre) ou a aba nova "Plantas"; "activePlanta" é o id da planta aberta dentro dessa aba
  // (null = mostra a grade de plantas do projeto, não uma planta específica).
  workTab: "ambiente", // "ambiente" | "plantas"
  activePlanta: null,
  presentationAmb: null,
};

// ---------------------------------------------------------------------------------------------------------------
// Utilitários
const ambientesDe = (project = S.current) => project?.dados?.ambientes || [];
const ambienteAtivo = () => ambientesDe().find((amb) => amb.id === S.activeAmb) || null;
const plantasDe = (project = S.current) => project?.dados?.plantas || [];
const plantaAtiva = () => plantasDe().find((p) => p.id === S.activePlanta) || null;
const totalItens = (project = S.current) => ambientesDe(project).reduce((sum, amb) => sum + amb.itens.reduce((s, i) => s + (Number(i.quantidade) || 1), 0), 0);
const novoId = (prefixo) => prefixo + Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");

function parseData(iso){
  const [y, m, d] = String(iso || "").slice(0, 10).split("-").map(Number);
  return new Date(y || 1970, (m || 1) - 1, d || 1);
}
const dataLonga = (iso) => parseData(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
function diasAte(iso){
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  return Math.round((parseData(iso) - hoje) / 86400000);
}
function contagemRegressiva(iso){
  const dias = diasAte(iso);
  if(dias === 0) return "É hoje!";
  if(dias === 1) return "Amanhã";
  if(dias > 1) return `Faltam ${dias} dias`;
  return dias === -1 ? "Foi ontem" : `Realizado há ${-dias} dias`;
}
const dataHora = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

function mensagemDe(error){
  const texto = String(error?.message || error || "");
  if(/failed to fetch|network|fetch failed/i.test(texto)) return "Não foi possível conectar. Verifique a internet e tente novamente.";
  if(/expirada|Sess[aã]o/i.test(texto)) return "Sua sessão do catálogo expirou. Entre novamente.";
  return texto || "Algo deu errado. Tente novamente.";
}

function rpcParams(extra){
  const sessao = ctx.getSession() || {};
  return sessao.token ? { p_token: sessao.token, ...extra } : { p_empresa_id: sessao.empresa_id, ...extra };
}
async function rpc(nome, extra = {}){
  if(ctx.pedidoComercial){
    if(nome === 'projeto_salvar'){
      await ctx.salvarPedidoComercial({ ...S.current, id: extra.p_id, noivos: extra.p_noivos, data_evento: extra.p_data_evento, local_evento: extra.p_local_evento, dados: structuredClone(extra.p_dados) });
      return {};
    }
    throw new Error('Esta ação pertence ao projeto do catálogo.');
  }
  const { data, error } = await ctx.supabase.rpc(nome, rpcParams(extra));
  if(error) throw error;
  return data;
}

// 0-1 (proporção da imagem, não pixel) — assim o ponto continua batendo com o desenho não importa o tamanho em que a
// planta é exibida na tela (zoom, celular, impressão).
function faixa01(valor, padrao){
  const n = Number(valor);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : padrao;
}
// Posição MANUAL da legenda (pedido explícito: "quero poder arrastar os blocos pra espalhar melhor") — fração do
// próprio .cpj-planta-frame (não da imagem), null enquanto ninguém arrastou ainda (aí o layout automático decide).
function normalizarPosManual(pos){
  const x = Number(pos?.x), y = Number(pos?.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) } : null;
}
// Tamanho de papel escolhido pra planta (pedido explícito do usuário: "mostre as bordas como se fosse a folha de
// impressão, pra eu saber os espaços que eu posso ocupar com os prints") — chave fixa, nunca texto livre, porque
// tanto o desenho da borda na tela (`PAPEL_MM`/aspect-ratio de `.cpj-planta-stage`) quanto o `@page` de verdade na
// hora de imprimir (`estilosImpressaoPlanta`) dependem de bater com uma das opções conhecidas.
const PAPEIS_PLANTA = ["a4-retrato", "a4-paisagem", "a3-retrato", "a3-paisagem", "carta-retrato", "carta-paisagem"];
function normalizarPapelPlanta(v){ return PAPEIS_PLANTA.includes(v) ? v : "a4-paisagem"; }
// Posição e zoom da imagem dentro do recorte, independentes do tamanho da área na folha.
function normalizarAjustePlanta(a){
  const x = Number(a?.x), y = Number(a?.y);
  return {
    zoom: normarFator(a?.zoom, .1, 5, 1),
    x: Number.isFinite(x) ? Math.max(0, Math.min(100, x)) : 50,
    y: Number.isFinite(y) ? Math.max(0, Math.min(100, y)) : 50,
  };
}
// Tamanho do RETÂNGULO da planta e dos PRINTS (legendas) dentro da folha — pedido explícito: "eu preciso ter a
// opcao de aumentar a planta do cliente e diminuir os prints". São dois controles independentes (a pessoa decide
// o equilíbrio manualmente — nunca um ajusta o outro sozinho, nem os prints encolhem automaticamente pra caber,
// pedido explícito: "eu nao quero ajuste o tamanho das fotos automaticamente").
function normarFator(v, min, max, padrao){
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : padrao;
}
function normalizarPlanta(p){
  return {
    id: p.id || novoId("pl"), nome: p.nome || "Planta", url: p.url || "", path: p.path || "",
    mostrarNomes: p.mostrarNomes !== false, // padrão: com nome
    marcacao: ["ambos", "letras", "setas"].includes(p.marcacao) ? p.marcacao : "ambos",
    papel: normalizarPapelPlanta(p.papel),
    ajuste: normalizarAjustePlanta(p.ajuste),
    tamanhoPlanta: normarFator(p.tamanhoPlanta, .3, 2.5, 2.1),
    tamanhoPrints: normarFator(p.tamanhoPrints, .3, 2.5, 1),
    legendas: Array.isArray(p.legendas) ? p.legendas.map((l) => ({
      id: l.id || novoId("lg"), ambienteId: l.ambienteId || null, renderId: l.renderId || null,
      ponto: { x: faixa01(l.ponto?.x, .5), y: faixa01(l.ponto?.y, .5) },
      pos: normalizarPosManual(l.pos),
      tamanho: normarFator(l.tamanho, .3, 2.5, 1),
    })) : [],
  };
}

function normalizar(project){
  const dados = project.dados && Array.isArray(project.dados.ambientes) ? project.dados : { ambientes: [] };
  dados.ambientes = dados.ambientes.map((amb) => ({
    ...amb, id: amb.id || novoId("a"), nome: amb.nome || "Ambiente",
    itens: Array.isArray(amb.itens) ? amb.itens : [], renders: Array.isArray(amb.renders) ? amb.renders : [], notas: amb.notas || "",
  }));
  dados.plantas = Array.isArray(dados.plantas) ? dados.plantas.map(normalizarPlanta) : [];
  project.dados = dados;
  return project;
}

const TIPOS_EVENTO = ["Casamento", "Pré-wedding", "Noivado", "Bodas", "Aniversário", "15 Anos", "Batizado", "Chá de Bebê", "Formatura", "Corporativo", "Almoço", "Natal", "Réveillon", "Editorial", "Ensaio", "Filmagem"];
function nomePadraoProjeto(noivos, ev, local){
  const n = String(noivos || "").trim();
  if(n) return n;
  const tipo = String(ev?.tipo || "").trim();
  return [tipo ? tipo[0].toUpperCase() + tipo.slice(1) : "", String(local || "").trim()].filter(Boolean).join(" · ") || "Evento";
}
function camposEventoHtml(ev = {}, project = {}){
  const v = (x) => escapeAttr(String(x || ""));
  return `<div class="cpj-field-row">
      <label class="cpj-field"><span>Tipo de evento</span><input name="ev_tipo" list="cpjTiposEvento" maxlength="80" value="${v(ev.tipo)}" placeholder="Ex.: Casamento" autocomplete="off"></label>
      <label class="cpj-field"><span>Nome dos noivos <small>(opcional)</small></span><input name="noivos" maxlength="120" value="${v(project.noivos && project.noivos !== nomePadraoProjeto("", ev, project.local_evento) ? project.noivos : "")}" placeholder="Ex.: Ana &amp; Bruno" autocomplete="off"></label>
    </div>
    <datalist id="cpjTiposEvento">${TIPOS_EVENTO.map((t) => `<option value="${escapeAttr(t)}">`).join("")}</datalist>
    <div class="cpj-field-row">
      <label class="cpj-field"><span>Entrega</span><input type="date" name="ev_data_entrega" value="${v(ev.data_entrega)}"></label>
      <label class="cpj-field"><span>Horário da entrega</span><input type="time" name="ev_hora_entrega" value="${v(ev.hora_entrega)}"></label>
    </div>
    <div class="cpj-field-row">
      <label class="cpj-field"><span>Data do evento <b>*</b></span><input type="date" name="data" required value="${v(String(project.data_evento || "").slice(0, 10))}"></label>
      <label class="cpj-field"><span>Até <small>(se durar vários dias)</small></span><input type="date" name="ev_data_fim" value="${v(ev.data_fim)}"></label>
    </div>
    <div class="cpj-field-row">
      <label class="cpj-field"><span>Coleta</span><input type="date" name="ev_data_coleta" value="${v(ev.data_coleta)}"></label>
      <label class="cpj-field"><span>Horário da coleta</span><input type="time" name="ev_hora_coleta" value="${v(ev.hora_coleta)}"></label>
    </div>
    <label class="cpj-field"><span>Local <b>*</b></span><input name="local" required maxlength="160" value="${v(project.local_evento)}" placeholder="Ex.: Sítio Vale Verde" autocomplete="off"></label>`;
}
// Lê os campos acima; devolve { noivos, data, local, evento } ou lança o erro a mostrar.
function lerCamposEvento(form, eventoAnterior = {}){
  const val = (n) => String(form.elements[n]?.value || "").trim();
  const data = val("data"), local = val("local");
  if(!data){ form.elements.data.focus(); throw new Error("Informe a data do evento."); }
  if(!local){ form.elements.local.focus(); throw new Error("Informe o local do evento."); }
  const ev = { ...eventoAnterior };
  for(const k of ["tipo", "data_entrega", "hora_entrega", "data_fim", "data_coleta", "hora_coleta"]){ const x = val("ev_" + k); if(x) ev[k] = x; else delete ev[k]; }
  if(ev.data_fim && ev.data_fim <= data) delete ev.data_fim;
  if(ev.data_entrega && ev.data_entrega > data) throw new Error("A entrega está depois do evento.");
  if(ev.data_coleta && ev.data_coleta < (ev.data_fim || data)) throw new Error("A coleta está antes do fim do evento.");
  return { noivos: nomePadraoProjeto(val("noivos"), ev, local), data, local, evento: ev };
}

async function copiar(texto){
  try{ await navigator.clipboard.writeText(texto); return true; }catch{}
  const area = document.createElement("textarea");
  area.value = texto; area.style.cssText = "position:fixed;opacity:0";
  document.body.appendChild(area); area.select();
  let ok = false;
  try{ ok = document.execCommand("copy"); }catch{}
  area.remove();
  return ok;
}

// Projeto ativo lembrado entre telas/recarregamentos (por navegador — nunca vai pro banco).
function chaveAtivo(){
  const sessao = ctx.getSession() || {};
  return `catalogo_projeto_ativo:${sessao.empresa_id || ""}:${sessao.cliente_id || "equipe"}`;
}
function lerAtivo(){ try{ return JSON.parse(localStorage.getItem(chaveAtivo()) || "null"); }catch{ return null; } }
function gravarAtivo(){
  if(ctx.pedidoComercial)return;
  try{
    if(S.current) localStorage.setItem(chaveAtivo(), JSON.stringify({ id: S.current.id, amb: S.activeAmb }));
    else localStorage.removeItem(chaveAtivo());
  }catch{}
}

// ---------------------------------------------------------------------------------------------------------------
// Diálogo genérico (criado e removido a cada uso — sem HTML estático). onSubmit(api) devolve o valor que fecha o
// diálogo (qualquer coisa !== undefined) ou lança um erro, que aparece dentro dele sem fechar.
function abrirModal({ titulo, sub = "", corpo = "", confirmar = "Confirmar", cancelar = "Cancelar", extra = "", largo = false, perigo = false, onMount = null, onSubmit = null }){
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = `cpj-modal${largo ? " is-wide" : ""}`;
    dialog.innerHTML = `<form class="cpj-modal-form" novalidate>
      <header><h3>${escapeHtml(titulo)}</h3>${sub ? `<p>${escapeHtml(sub)}</p>` : ""}</header>
      <div class="cpj-modal-body">${corpo}</div>
      <p class="cpj-modal-error" role="alert" hidden></p>
      <footer>${extra}${cancelar ? `<button type="button" class="cpj-btn cpj-btn-ghost" data-cpj-cancel>${escapeHtml(cancelar)}</button>` : ""}${confirmar ? `<button type="submit" class="cpj-btn ${perigo ? "cpj-btn-danger" : "cpj-btn-primary"}">${escapeHtml(confirmar)}</button>` : ""}</footer>
    </form>`;
    document.body.appendChild(dialog);
    let resultado = null;
    const fechar = (valor) => { resultado = valor; if(dialog.open) dialog.close(); };
    dialog.addEventListener("close", () => { dialog.remove(); resolve(resultado); });
    dialog.addEventListener("click", (event) => { if(event.target === dialog) fechar(null); });
    const form = dialog.querySelector("form");
    const erro = dialog.querySelector(".cpj-modal-error");
    const botao = dialog.querySelector('button[type="submit"]');
    const api = {
      dialog, form, fechar,
      erro(mensagem){ erro.textContent = mensagem || ""; erro.hidden = !mensagem; },
      ocupado(valor){ if(botao) botao.disabled = Boolean(valor); },
    };
    dialog.querySelector("[data-cpj-cancel]")?.addEventListener("click", () => fechar(null));
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if(!onSubmit) return fechar(true);
      api.erro(""); api.ocupado(true);
      try{
        const valor = await onSubmit(api);
        if(valor !== undefined) fechar(valor);
      }catch(error){
        api.erro(mensagemDe(error));
      }finally{
        api.ocupado(false);
      }
    });
    onMount?.(api);
    dialog.showModal();
    dialog.querySelector("[autofocus], input:not([type=hidden]), select, textarea")?.focus();
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Carregamento
async function carregarLista(){
  try{
    const lista = await rpc("projeto_listar");
    S.list = Array.isArray(lista) ? lista : [];
    S.listError = "";
  }catch(error){
    S.listError = mensagemDe(error);
  }
  S.listLoaded = true;
}
async function carregarProjeto(id){
  return normalizar(await rpc("projeto_obter", { p_id: id }));
}
function definirAtual(project, ambienteId){
  S.current = project;
  S.activeAmb = ambientesDe(project).some((amb) => amb.id === ambienteId) ? ambienteId : (ambientesDe(project)[0]?.id || null);
  // Entrar num projeto sempre abre a aba "Geral" (pedido do usuário). Continua lembrando o ambiente ativo (S.activeAmb)
  // pro "＋" do catálogo e pro dock.
  S.workTab = "geral"; S.activePlanta = null;
  gravarAtivo(); pintarDock(); atualizarBotoes();
  sinalPresenca(true);
}

// ---------------------------------------------------------------------------------------------------------------
// Autosave: cada edição marca "sujo" e agenda um salvamento; salvamentos nunca se sobrepõem (o seguinte espera o
// anterior) e uma edição feita DURANTE um salvamento deixa o projeto "sujo" de novo (rev) em vez de ser dada como salva.
// Presença do decorador (Central de Pedidos mostra "Montando agora"): sinal a cada minuto com a aba visível e projeto
// ativo, e logo depois de uma edição (no máximo 1 a cada 20 s). Só decorador — a equipe nunca conta como presença.
let presencaUltima = 0;
function sinalPresenca(forcar = false){
  if(!S.current || !ctx || ctx.isStaff() || ctx.pedidoComercial || document.visibilityState !== "visible") return;
  if(!forcar && Date.now() - presencaUltima < 20000) return;
  presencaUltima = Date.now();
  const amb = ambienteAtivo();
  const detalhe = [ctx.ondeEsta?.() || "Catálogo", amb?.nome].filter(Boolean).join(" · ");
  rpc("projeto_presenca", { p_id: S.current.id, p_detalhe: detalhe }).catch(() => {});
}

function marcarSujo(){
  if(!S.current) return;
  sinalPresenca();
  S.rev += 1; S.save = "dirty";
  pintarEstadoSalvo();
  clearTimeout(S.saveTimer);
  S.saveTimer = setTimeout(salvarAgora, 800);
}
async function salvarAgora(){
  clearTimeout(S.saveTimer);
  if(S.savePromise) await S.savePromise;
  if(!S.current || (S.save !== "dirty" && S.save !== "error")) return;
  const project = S.current, rev = S.rev;
  S.save = "saving"; pintarEstadoSalvo();
  S.savePromise = (async () => {
    try{
      const resumo = await rpc("projeto_salvar", { p_id: project.id, p_noivos: project.noivos, p_data_evento: project.data_evento, p_local_evento: project.local_evento, p_dados: project.dados });
      Object.assign(project, resumo);
      S.save = S.rev === rev ? "saved" : "dirty";
      S.saveError = "";
    }catch(error){
      S.save = "error"; S.saveError = mensagemDe(error);
      ctx.notify({ title: "Não foi possível salvar o projeto", message: S.saveError, status: "error" });
    }finally{
      S.savePromise = null;
      pintarEstadoSalvo();
    }
  })();
  await S.savePromise;
}
function pintarEstadoSalvo(){
  const el = document.querySelector("[data-cpj-save-state]");
  if(!el) return;
  const texto = { idle: "", dirty: "Salvando…", saving: "Salvando…", saved: "Salvo ✓", error: "Erro ao salvar" }[S.save] || "";
  el.textContent = texto;
  if(S.save === 'error'){
    const retry=document.createElement('button'); retry.type='button'; retry.className='cpj-btn cpj-btn-ghost';
    retry.textContent='Tentar salvar'; retry.onclick=()=>salvarAgora(); el.append(retry);
  }
  el.dataset.state = S.save;
}

// ---------------------------------------------------------------------------------------------------------------
// Criar projeto (data e local são obrigatórios — o servidor valida de novo; noivos é opcional)
async function fluxoCriarProjeto(){
  let fotoEscolhida = null;
  const chips = SUGESTOES_AMBIENTE.map((nome) => `<button type="button" class="cpj-chip" data-chip aria-pressed="false">${escapeHtml(nome)}</button>`).join("");
  const project = await abrirModal({
    titulo: "Novo projeto", sub: "Informações do evento — usadas na capa da apresentação.", confirmar: "Criar projeto",
    corpo: `
      ${camposEventoHtml()}
      <div class="cpj-field">
        <span>Foto dos noivos <small>(opcional — aparece na capa da apresentação)</small></span>
        <div class="cpj-photo-pick">
          <span class="cpj-photo-preview" data-foto-preview>${ICONE.camera}</span>
          <label class="cpj-btn cpj-btn-ghost">Escolher foto<input type="file" accept="image/jpeg,image/png,image/webp" data-foto-input hidden></label>
          <button type="button" class="cpj-btn cpj-btn-link hidden" data-foto-limpar>Remover</button>
        </div>
      </div>
      ${ctx.semAmbientesNaCriacao ? "" : `<div class="cpj-field">
        <span>Ambientes do evento</span>
        <small>Toque para incluir. Você pode criar outros, com o nome que quiser, quando quiser.</small>
        <div class="cpj-chips" data-chips>${chips}</div>
        <div class="cpj-inline-add"><input data-amb-input maxlength="60" placeholder="Outro ambiente…" autocomplete="off"><button type="button" class="cpj-btn cpj-btn-ghost" data-amb-add>＋ Adicionar</button></div>
      </div>`}`,
    onMount({ dialog }){
      const preview = dialog.querySelector("[data-foto-preview]");
      const limpar = dialog.querySelector("[data-foto-limpar]");
      const vazio = preview.innerHTML;
      dialog.querySelector("[data-foto-input]").addEventListener("change", (event) => {
        const arquivo = event.target.files?.[0];
        event.target.value = "";
        if(!arquivo || !arquivo.type.startsWith("image/")) return;
        fotoEscolhida = arquivo;
        preview.innerHTML = `<img src="${URL.createObjectURL(arquivo)}" alt="">`;
        limpar.classList.remove("hidden");
      });
      limpar.addEventListener("click", () => { fotoEscolhida = null; preview.innerHTML = vazio; limpar.classList.add("hidden"); });
      const host = dialog.querySelector("[data-chips]");
      if(!host) return;
      host.addEventListener("click", (event) => {
        const chip = event.target.closest("[data-chip]");
        if(chip) chip.setAttribute("aria-pressed", chip.getAttribute("aria-pressed") === "true" ? "false" : "true");
      });
      const input = dialog.querySelector("[data-amb-input]");
      const adicionar = () => {
        const nome = input.value.trim();
        if(!nome) return;
        const existente = [...host.children].find((chip) => chip.textContent.trim().toLowerCase() === nome.toLowerCase());
        if(existente) existente.setAttribute("aria-pressed", "true");
        else host.insertAdjacentHTML("beforeend", `<button type="button" class="cpj-chip" data-chip aria-pressed="true">${escapeHtml(nome)}</button>`);
        input.value = "";
      };
      dialog.querySelector("[data-amb-add]").addEventListener("click", adicionar);
      input.addEventListener("keydown", (event) => { if(event.key === "Enter"){ event.preventDefault(); adicionar(); } });
    },
    async onSubmit(api){
      const campo = (nome) => api.form.elements[nome];
      const { noivos, data, local, evento } = lerCamposEvento(api.form);
      const ambientes = [...api.dialog.querySelectorAll('[data-chip][aria-pressed="true"]')].map((chip) => chip.textContent.trim());
      return normalizar(await rpc("projeto_criar", { p_noivos: noivos, p_data_evento: data, p_local_evento: local, p_ambientes: ambientes, p_evento: evento }));
    },
  });
  if(!project) return null;
  await salvarAgora(); // o projeto anterior (se estava sujo) é salvo antes de trocar
  definirAtual(project, null);
  // A foto só pode subir agora: a política do Storage exige que o projeto já exista.
  if(fotoEscolhida) await definirFotoCasal(fotoEscolhida);
  S.list = [];
  S.listLoaded = false;
  return project;
}

// Nome de um ambiente novo (ou renomeado)
async function fluxoAmbiente({ titulo = "Novo ambiente", nomeAtual = "", confirmar = "Criar ambiente" } = {}){
  const existentes = new Set(ambientesDe().map((amb) => amb.nome.toLowerCase()));
  const sugestoes = nomeAtual ? "" : SUGESTOES_AMBIENTE.filter((nome) => !existentes.has(nome.toLowerCase())).map((nome) => `<button type="button" class="cpj-chip" data-sugestao>${escapeHtml(nome)}</button>`).join("");
  return abrirModal({
    titulo, confirmar,
    corpo: `<label class="cpj-field"><span>Nome do ambiente</span><input name="nome" maxlength="60" value="${escapeAttr(nomeAtual)}" placeholder="Ex.: Bar, Cerimônia, Lounge" autocomplete="off" autofocus></label>
      ${sugestoes ? `<div class="cpj-chips" data-sugestoes>${sugestoes}</div>` : ""}`,
    onMount({ dialog, form }){
      dialog.querySelector("[data-sugestoes]")?.addEventListener("click", (event) => {
        const chip = event.target.closest("[data-sugestao]");
        if(!chip) return;
        form.elements.nome.value = chip.textContent.trim();
        form.requestSubmit();
      });
    },
    async onSubmit(api){
      const nome = api.form.elements.nome.value.trim();
      if(!nome) throw new Error("Dê um nome ao ambiente.");
      return nome;
    },
  });
}

async function criarAmbiente(nome){
  const amb = { id: novoId("a"), nome: nome.slice(0, 60), itens: [], renders: [], notas: "" };
  S.current.dados.ambientes.push(amb);
  S.activeAmb = amb.id;
  gravarAtivo(); marcarSujo(); pintarDock(); atualizarBotoes();
  return amb;
}

// Escolhe onde as próximas ações caem: sem projeto ativo, pergunta (ou cria); `sempre` mostra a escolha mesmo com um
// ativo (renderização: o ambiente importa). Devolve true quando há projeto + ambiente ativos.
async function garantirDestino({ titulo, confirmar = "Confirmar", sempre = false, moveis = null, imagem = "", sub = "" } = {}){
  if(!sempre && S.current && ambienteAtivo()) return true;
  // Pedido comercial: o projeto é o próprio pedido — só escolhe o ambiente (out/2026, Módulo 3D dentro do pedido).
  if(ctx.pedidoComercial){
    if(!S.current) return false;
    const escolha = await escolherDestino({ titulo, confirmar, moveis, imagem, sub });
    return Boolean(escolha) && escolha !== "novo";
  }
  await carregarLista();
  if(S.listError){ ctx.notify({ title: "Não foi possível abrir seus projetos", message: S.listError, status: "error" }); return false; }
  if(!S.list.length && !S.current){
    const criado = await fluxoCriarProjeto();
    if(!criado) return false;
    return garantirAmbiente();
  }
  const escolha = await escolherDestino({ titulo, confirmar, moveis, imagem, sub });
  if(escolha === "novo"){
    const criado = await fluxoCriarProjeto();
    if(!criado) return false;
    return garantirAmbiente();
  }
  return Boolean(escolha);
}
async function garantirAmbiente(){
  if(ambienteAtivo()) return true;
  const nome = await fluxoAmbiente({ titulo: "Em qual ambiente?", confirmar: "Criar e usar" });
  if(!nome) return false;
  await criarAmbiente(nome);
  return true;
}

// Atalhos para criar (ou escolher) o ambiente com um clique (pedido do usuário: "opções rápidas pra criar o local").
const AMBIENTES_RAPIDOS = ["Mesa de bolo", "Mesa da família", "Mesa de convidados", "Cerimônia", "Lounge", "Bar", "Bistrôs", "Recepção", "Itens"];
const normalizarNome = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

function escolherDestino({ titulo = "Escolha o projeto", confirmar = "Confirmar", moveis = null, imagem = "", sub = "" }){
  const projetos = S.list.slice();
  if(S.current && !projetos.some((p) => p.id === S.current.id)) projetos.unshift({ id: S.current.id, noivos: S.current.noivos, data_evento: S.current.data_evento });
  const inicial = S.current?.id || projetos[0]?.id;
  return abrirModal({
    titulo, sub: sub || "Onde isto deve ficar salvo?", confirmar, largo: Boolean(imagem),
    extra: ctx.pedidoComercial ? "" : `<button type="button" class="cpj-btn cpj-btn-link" data-cpj-novo>＋ Novo projeto</button>`,
    // com a foto: duas colunas (foto e móveis à esquerda, projeto/ambiente à direita) para não precisar rolar
    corpo: `${imagem ? `<div class="cpj-dest-2col"><div class="cpj-dest-col-foto"><figure class="cpj-dest-preview"><img src="${escapeAttr(imagem)}" alt="Composição do 3D"></figure>${moveis ? moveisDestinoHtml(moveis.lista) : ""}</div><div class="cpj-dest-col-campos">` : ""}<div class="cpj-dest-campos"><label class="cpj-field${S.current ? " hidden" : ""}"><span>Projeto</span><select name="projeto">${projetos.map((p) => `<option value="${escapeAttr(p.id)}"${p.id === inicial ? " selected" : ""}>${escapeHtml(p.noivos)} · ${escapeHtml(dataLonga(p.data_evento))}</option>`).join("")}</select></label>
      <label class="cpj-field hidden"><span>Ambiente</span><select name="ambiente" disabled><option>Carregando…</option></select></label>
      <label class="cpj-field cpj-dest-nome" data-novo-amb><span>Nome do ambiente</span><input name="novoAmbiente" maxlength="60" placeholder="Digite um ambiente novo ou escolha abaixo" autocomplete="off"></label>
      </div><div class="cpj-amb-rapidos" role="group" aria-label="Ambientes já criados" data-amb-existentes hidden></div><div class="cpj-amb-rapidos" role="group" aria-label="Ambientes rápidos" data-amb-rapidos><span>Ambiente rápido</span>${AMBIENTES_RAPIDOS.map((n) => `<button type="button" class="cpj-amb-rapido" data-amb-rapido="${escapeAttr(n)}" aria-pressed="false">${escapeHtml(n)}</button>`).join("")}</div>${imagem ? "</div></div>" : ""}${moveis && !imagem ? (`<label class="cpj-check"><input type="checkbox" name="levarMoveis" checked><span><strong>Levar também os móveis desta composição</strong><small>${escapeHtml(resumoMoveis(moveis.lista))}</small></span></label>`) : ""}`,
    onMount({ dialog, form, fechar }){
      dialog.querySelector("[data-cpj-novo]")?.addEventListener("click", () => fechar("novo"));
      const selProjeto = form.elements.projeto, selAmb = form.elements.ambiente, novo = dialog.querySelector("[data-novo-amb]");
      let ativo = null;
      const carregar = async () => {
        selAmb.disabled = true;
        selAmb.innerHTML = "<option>Carregando…</option>";
        try{
          ativo = selProjeto.value === S.current?.id ? S.current : await carregarProjeto(selProjeto.value);
        }catch(error){
          dialog.querySelector(".cpj-modal-error").textContent = mensagemDe(error);
          dialog.querySelector(".cpj-modal-error").hidden = false;
          return;
        }
        const preferido = ativo.id === S.current?.id ? S.activeAmb : ambientesDe(ativo)[0]?.id;
        selAmb.innerHTML = ambientesDe(ativo).map((amb) => `<option value="${escapeAttr(amb.id)}"${amb.id === preferido ? " selected" : ""}>${escapeHtml(amb.nome)}</option>`).join("") + `<option value="__novo__"${ambientesDe(ativo).length ? "" : " selected"}>＋ Criar novo ambiente…</option>`;
        selAmb.disabled = false;
        // Ambientes que já existem viram atalhos (nov/2026: o modal mostra só o nome do ambiente e os atalhos)
        const exist = dialog.querySelector("[data-amb-existentes]");
        exist.innerHTML = ambientesDe(ativo).length ? `<span>${ctx.pedidoComercial ? "Ambientes do pedido" : "Ambientes do projeto"}</span>` + ambientesDe(ativo).map((amb) => `<button type="button" class="cpj-amb-rapido" data-amb-id="${escapeAttr(amb.id)}" aria-pressed="false">${escapeHtml(amb.nome)}</button>`).join("") : "";
        exist.hidden = !ambientesDe(ativo).length;
        selAmb.dispatchEvent(new Event("change"));
        setTimeout(() => nomeNovo.focus(), 30);
      };
      const nomeNovo = form.elements.novoAmbiente;
      // Marca o atalho que corresponde ao que está escolhido (ambiente existente ou o nome digitado para um novo).
      const marcarRapido = () => {
        const atual = selAmb.value === "__novo__" ? nomeNovo.value : (selAmb.selectedOptions[0]?.textContent || "");
        dialog.querySelectorAll("[data-amb-rapido]").forEach((b) => b.setAttribute("aria-pressed", String(normalizarNome(b.dataset.ambRapido) === normalizarNome(atual))));
        dialog.querySelectorAll("[data-amb-id]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ambId === selAmb.value)));
      };
      selAmb.addEventListener("change", marcarRapido);
      // digitar um nome: se já existe um ambiente com ele, usa o existente; senão cria um novo ao confirmar
      nomeNovo.addEventListener("input", () => {
        const existe = [...selAmb.options].find((o) => o.value !== "__novo__" && normalizarNome(o.textContent) === normalizarNome(nomeNovo.value));
        if(existe) selAmb.value = existe.value; else if(nomeNovo.value.trim()) selAmb.value = "__novo__";
        marcarRapido();
      });
      dialog.querySelector("[data-amb-existentes]").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-amb-id]"); if(!b || selAmb.disabled) return;
        selAmb.value = b.dataset.ambId; nomeNovo.value = ""; marcarRapido();
      });
      dialog.querySelector("[data-amb-rapidos]").addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-amb-rapido]"); if(!b || selAmb.disabled) return;
        const nome = b.dataset.ambRapido;
        // Já existe um ambiente com esse nome: usa ele; senão prepara a criação (o ambiente nasce ao confirmar).
        const existe = [...selAmb.options].find((o) => o.value !== "__novo__" && normalizarNome(o.textContent) === normalizarNome(nome));
        if(existe){ selAmb.value = existe.value; nomeNovo.value = ""; } else { selAmb.value = "__novo__"; nomeNovo.value = nome; }
        selAmb.dispatchEvent(new Event("change"));
      });
      selProjeto.addEventListener("change", carregar);
      // Enter num atalho de ambiente escolhe e já confirma (nov/2026: "Enter pra avançar")
      dialog.addEventListener("keydown", (ev) => {
        const b = ev.target.closest?.("[data-amb-rapido],[data-amb-id]");
        if(ev.key !== "Enter" || !b || ev.altKey || ev.ctrlKey || ev.shiftKey) return;
        ev.preventDefault(); b.click(); form.requestSubmit();
      });
      carregar();
      form.__alvo = () => ativo;
    },
    async onSubmit(api){
      const form = api.form;
      if(moveis) moveis.incluir = Boolean(form.elements.levarMoveis?.checked);
      const alvo = form.__alvo?.();
      if(!alvo) throw new Error("Aguarde o carregamento do projeto.");
      let nomeNovo = "";
      if(form.elements.ambiente.value === "__novo__"){
        nomeNovo = form.elements.novoAmbiente.value.trim();
        if(!nomeNovo){ form.elements.novoAmbiente.focus(); throw new Error("Dê um nome ao ambiente."); }
      }
      if(alvo.id !== S.current?.id){
        await salvarAgora();
        definirAtual(alvo, form.elements.ambiente.value === "__novo__" ? null : form.elements.ambiente.value);
      }else if(form.elements.ambiente.value !== "__novo__"){ S.activeAmb = form.elements.ambiente.value; gravarAtivo(); pintarDock(); atualizarBotoes(); }
      if(nomeNovo) await criarAmbiente(nomeNovo);
      return true;
    },
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Itens: adicionar/alterar quantidade
function itemNome(itemId){ return ctx.findItem(itemId)?.name || "Item"; }

async function fluxoTransferirItem(origem, itemId, terceiro=null){
  if(itensTravados()) return;
  const projeto = S.current;
  const destinos = ambientesDe().filter(a => a.id !== origem.id);
  const total = terceiro ? Number(terceiro.quantidade) : origem.itens.filter(i => String(i.item_id) === String(itemId)).reduce((s,i) => s + Number(i.quantidade ?? 1),0);
  const nome = terceiro?.nome || itemNome(itemId);
  if(!destinos.length || !total) return;
  await abrirModal({
    titulo:'Transferir de ambiente', sub:`${nome} · ${total} un. em ${origem.nome}`, confirmar:'Transferir',
    corpo:`<div class="cpj-amb-rapidos" role="radiogroup" aria-label="Ambiente de destino"><span>Para qual ambiente?</span>${destinos.map((a,i) => `<button type="button" class="cpj-amb-rapido" role="radio" data-destino="${escapeAttr(a.id)}" aria-pressed="${i===0}" aria-checked="${i===0}">${escapeHtml(a.nome)}</button>`).join('')}</div>
      <input type="hidden" name="destino" value="${escapeAttr(destinos[0].id)}">
      <label class="cpj-field"><span>Quantidade (de ${total})</span><input type="number" name="quantidade" min="1" max="${total}" step="1" value="${total}"></label>`,
    // setas escolhem o ambiente, Enter transfere (nov/2026)
    onMount({dialog,form}){
      const marcar = b => { form.elements.destino.value = b.dataset.destino; dialog.querySelectorAll('[data-destino]').forEach(x => { x.setAttribute('aria-pressed', String(x===b)); x.setAttribute('aria-checked', String(x===b)); }); };
      dialog.querySelectorAll('[data-destino]').forEach(b => {
        b.addEventListener('click', () => marcar(b));
        b.addEventListener('keydown', e => { if(e.key==='Enter'){ e.preventDefault(); marcar(b); form.requestSubmit(); } });
        b.addEventListener('focus', () => marcar(b));
      });
      setTimeout(() => dialog.querySelector('[data-destino]')?.focus(), 30);
    },
    onSubmit:({form}) => {
      if(S.current !== projeto || itensTravados()) throw Error('Não é possível alterar este pedido agora.');
      const destinoId = form.elements.destino.value, q = Number(form.elements.quantidade.value);
      const destino = ambientesDe().find(a => a.id === destinoId);
      const existente = destino?.itens.filter(i => String(i.item_id) === String(itemId)).reduce((s,i) => s + Number(i.quantidade ?? 1),0) || 0;
      if(terceiro){
        if(!destino || !Number.isInteger(q) || q<1 || q>Number(terceiro.quantidade)) throw Error(`Informe uma quantidade inteira entre 1 e ${total}.`);
        if(q===Number(terceiro.quantidade)) terceiro.ambiente_id=destinoId;
        else {terceiro.quantidade-=q;terceirizadosDe().push({...terceiro,id:crypto.randomUUID(),ambiente_id:destinoId,quantidade:q});}
      }else{
        if(existente + q > 999) throw Error('O ambiente de destino pode ter até 999 unidades deste item.');
        if(!transferirItens(ambientesDe(),origem.id,destinoId,itemId,q)) throw Error(`Informe uma quantidade inteira entre 1 e ${total}.`);
      }
      marcarSujo(); pintarNavegacao(); pintarPainel(); pintarDock(); atualizarBotoes();
      ctx.notify({title:'Item transferido',message:`${q}× ${nome}: ${origem.nome} → ${destino.nome}`,status:'done'});
      return true;
    },
  });
}

// Pedido do usuário: "eu quero que isso nem chegue a entrar no pedido" — antes de AUMENTAR a quantidade, confere se
// há peças livres para a data/período. Dentro do pedido comercial usa a mesma conta do salvar (kit aberto nos
// componentes, todos os ambientes, o próprio pedido fora); no projeto do decorador, o "Disponível" do catálogo.
// Devolve a frase do bloqueio, ou null (liberado ou sem como conferir: o salvar confere de novo).
async function faltaDisponivel(ambienteId, itemId, nova){
  const ambs = ambientesDe();
  const amb = ambs.find((a) => a.id === ambienteId);
  const atual = Number(amb?.itens.find((i) => String(i.item_id) === String(itemId))?.quantidade) || 0;
  if(!amb || nova <= atual) return null;
  const projetadas = ambs.flatMap((a) => {
    const linhas = (a.itens || []).filter((i) => !(a.id === ambienteId && String(i.item_id) === String(itemId))).map((i) => ({ item_id: String(i.item_id), quantidade_solicitada: Number(i.quantidade) || 1 }));
    if(a.id === ambienteId) linhas.push({ item_id: String(itemId), quantidade_solicitada: nova });
    return linhas;
  });
  const numero = (v) => Number(v).toLocaleString("pt-BR");
  try{
    const bloqueio = (await window.catalogMapaEstoque?.())?.[String(itemId)]?.[2];
    if(bloqueio) return `${itemNome(itemId)}: bloqueado até a contagem geral em Estoque > Gestão do acervo (teve divergência de contagem num evento).`;
    if(ctx.pedidoComercial){
      const pai = window.parent, campo = (id) => pai.document.getElementById(id)?.value;
      const inicio = campo("dataEntrega") || campo("dataEvento"), fim = campo("dataColeta") || campo("dataEventoFim") || campo("dataEvento");
      if(!inicio || !fim || fim < inicio) return null;
      const { data, error } = await ctx.supabase.rpc("pedido_disponibilidade_comercial", { p_empresa: ctx.getSession().empresa_id, p_pedido: pai.__PEDIDO_ATUAL_ID || null, p_itens: projetadas, p_inicio: inicio, p_fim: fim });
      if(error) return null;
      const falta = (data || []).find((a) => (a.origens || []).map(String).includes(String(itemId)));
      if(!falta) return null;
      return `${falta.descricao}: disponível ${numero(falta.disponivel)} no período, você pediu ${numero(falta.necessario)}.`;
    }
    const mapa = await window.catalogMapaEstoque?.();
    const livre = mapa?.[String(itemId)]?.[1];
    if(livre == null) return null;
    const total = projetadas.filter((l) => l.item_id === String(itemId)).reduce((s, l) => s + l.quantidade_solicitada, 0);
    return total > livre ? `${itemNome(itemId)}: ${livre ? `só ${numero(livre)} disponível(is)` : "esgotado"} na data do evento, você pediu ${numero(total)}.` : null;
  }catch{ return null; }
}
function avisarSemEstoque(texto){ ctx.notify({ title: "Sem disponibilidade", message: texto, status: "error", duration: 6000 }); }
// mudarQuantidade com a conferência acima: devolve false (e avisa) quando não há peças
// Importação de pedidos (21/12/2026): pedidos do sistema anterior entram mesmo sem estoque; aqui só avisa.
const naImportacao = () => { try{ return Boolean(ctx?.pedidoComercial && window.parent.__pedidoImportacao); }catch{ return false; } };
async function mudarSeDisponivel(ambienteId, itemId, nova){
  const falta = await faltaDisponivel(ambienteId, itemId, nova);
  if(falta && !naImportacao()){ avisarSemEstoque(falta); return false; }
  if(falta) ctx.notify({ title: "Vai faltar no estoque", message: falta, status: "error" });
  mudarQuantidade(ambienteId, itemId, 0, { definir: nova });
  return true;
}

// Itens escolhidos no site entram pelo mesmo destino, disponibilidade e autosave do catálogo.
export async function adicionarItensAoProjeto(linhas, { importacao } = {}){
  if(!linhas?.length) return false;
  if(!(await garantirDestino({ titulo: "Adicionar ao pedido", confirmar: "Adicionar", sempre: true }))) return false;
  if(itensTravados()) return false;
  const amb = ambienteAtivo();
  if(!amb) return false;
  if(!importacao || !(S.current.dados.site_importacoes || []).includes(importacao)){
    const quantidades = new Map();
    for(const linha of linhas){
      const id = String(linha.item_id || "");
      if(!ctx.findItem(id)) throw new Error("Uma peça selecionada não está mais disponível no catálogo.");
      quantidades.set(id, (quantidades.get(id) || 0) + Math.max(1, Math.min(9999, Math.floor(Number(linha.quantidade) || 1))));
    }
    for(const [id,qtd] of quantidades){
      const atual = Number(amb.itens.find(i => String(i.item_id) === id)?.quantidade) || 0;
      if(atual + qtd > 999) throw new Error("O limite é de 999 unidades por peça no ambiente. Divida a quantidade entre ambientes.");
      const falta = await faltaDisponivel(amb.id,id,atual + qtd);
      if(falta){ avisarSemEstoque(falta); return false; }
    }
    for(const [id,qtd] of quantidades){
      const atual = Number(amb.itens.find(i => String(i.item_id) === id)?.quantidade) || 0;
      mudarQuantidade(amb.id,id,0,{definir:atual + qtd});
    }
    if(importacao){ (S.current.dados.site_importacoes ||= []).push(importacao); marcarSujo(); }
  }
  await salvarAgora();
  if(S.save === "error" || S.save === "dirty") throw new Error(S.saveError || "Não foi possível salvar as peças. Tente novamente.");
  S.listLoaded = false;
  ctx.openProjetos({view:"work"});
  return true;
}

async function adicionarItem(itemId){
  if(!(await garantirDestino({ titulo: "Adicionar ao projeto", confirmar: "Adicionar" }))) return;
  const amb = ambienteAtivo();
  if(!amb) return;
  const atualAdd = Number(amb.itens.find((i) => String(i.item_id) === String(itemId))?.quantidade) || 0;
  if(!(await mudarSeDisponivel(amb.id, itemId, atualAdd + 1))) return;
  ctx.notify({
    title: "Adicionado ao projeto", message: `${itemNome(itemId)} → ${amb.nome} · ${S.current.noivos}`, status: "done", duration: 3200,
    actionLabel: "Desfazer", onAction: () => mudarQuantidade(amb.id, itemId, -1),
  });
}

// "−" ao lado do "＋" (pedido do usuário: "tem botão de mais só que não tem botão de menos pra tirar"): tira 1 do
// ambiente ativo; chegando a 0 o item sai da lista. Aviso com "Desfazer", como no "＋".
function removerItem(itemId){
  const amb = ambienteAtivo();
  if(!amb) return;
  const atual = Number(amb.itens.find((i) => String(i.item_id) === String(itemId))?.quantidade) || 0;
  if(!atual) return;
  mudarQuantidade(amb.id, itemId, -1);
  ctx.notify({
    title: atual > 1 ? "Quantidade no projeto" : "Removido do projeto",
    message: atual > 1 ? `${atual - 1}× ${itemNome(itemId)} → ${amb.nome}` : `${itemNome(itemId)} saiu de ${amb.nome}`,
    status: "done", duration: 3200, actionLabel: "Desfazer", onAction: () => mudarQuantidade(amb.id, itemId, 0, { definir: atual }),
  });
}

// Digitar a quantidade (pedido do usuário: "imagina que são 30 itens do mesmo" — clicar 30 vezes no "＋" não dá).
// Clicar no "＋" continua somando 1; clicar no número do chip (ou em "Quantidade" na página do item) abre um campo
// pequeno junto do botão: digita, Enter salva (0 tira do ambiente), Esc cancela. O campo mora no <body> — o chip
// fica DENTRO do <button> do card, e um <input> dentro de um <button> é HTML inválido (nem recebe foco em todo navegador).
let qtdPop = null;
function fecharQtdPop(){
  if(!qtdPop) return;
  qtdPop.el.remove();
  document.removeEventListener("pointerdown", qtdPop.fora, true);
  window.removeEventListener("resize", fecharQtdPop);
  window.removeEventListener("scroll", qtdPop.fora, true);
  const volta = qtdPop.ancora; qtdPop = null;
  if(volta?.isConnected) volta.focus?.({ preventScroll: true });
}
async function abrirQtdPop(ancora, itemId){
  fecharQtdPop();
  if(!(await garantirDestino({ titulo: "Adicionar ao projeto", confirmar: "Continuar" }))) return;
  const amb = ambienteAtivo();
  if(!amb || !ancora.isConnected) return;
  const atual = Number(amb.itens.find((i) => String(i.item_id) === String(itemId))?.quantidade) || 0;
  const el = document.createElement("div");
  el.className = "cpj-qty-pop"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Quantidade no projeto");
  el.innerHTML = `<p class="cpj-qty-pop-title">${escapeHtml(itemNome(itemId))}</p>
    <p class="cpj-qty-pop-sub">Quantidade em ${escapeHtml(amb.nome)}</p>
    <div class="cpj-qty-pop-row">
      <button type="button" data-qty-step="-1" aria-label="Diminuir">−</button>
      <input type="number" inputmode="numeric" min="0" max="999" step="1" value="${atual || 1}" aria-label="Quantidade">
      <button type="button" data-qty-step="1" aria-label="Aumentar">＋</button>
    </div>
    <p class="cpj-qty-pop-falta" role="alert" hidden></p>
    <button type="button" class="cpj-qty-pop-ok" data-qty-ok>${atual ? "Salvar" : "Adicionar"}</button>
    <small class="cpj-qty-pop-hint">Enter salva · 0 tira do ambiente</small>`;
  document.body.append(el);
  const input = el.querySelector("input");
  const r = ancora.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  const left = Math.min(Math.max(8, r.right - w), innerWidth - w - 8);
  let top = r.bottom + 8; if(top + h > innerHeight - 8) top = Math.max(8, r.top - h - 8);
  el.style.left = left + "px"; el.style.top = top + "px";
  const ler = () => Math.max(0, Math.min(999, Math.round(Number(String(input.value).replace(",", ".")) || 0)));
  const desfazer = () => mudarQuantidade(amb.id, itemId, 0, { definir: atual });
  const salvar = async () => {
    const nova = ler();
    if(nova === atual){ fecharQtdPop(); return; }
    const ok = el.querySelector("[data-qty-ok]"), aviso = el.querySelector(".cpj-qty-pop-falta");
    ok.disabled = true;
    const falta = await faltaDisponivel(amb.id, itemId, nova);
    if(!el.isConnected) return;
    ok.disabled = false;
    if(falta){ aviso.textContent = falta; aviso.hidden = false; input.focus(); input.select(); return; }
    fecharQtdPop();
    mudarQuantidade(amb.id, itemId, 0, { definir: nova });
    ctx.notify(nova
      ? { title: "Quantidade no projeto", message: `${nova}× ${itemNome(itemId)} → ${amb.nome}`, status: "done", duration: 3200, actionLabel: "Desfazer", onAction: desfazer }
      : { title: "Removido do projeto", message: `${itemNome(itemId)} saiu de ${amb.nome}`, status: "done", duration: 3200, actionLabel: "Desfazer", onAction: desfazer });
  };
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    const passo = event.target.closest("[data-qty-step]");
    if(passo){ input.value = String(Math.max(0, Math.min(999, ler() + Number(passo.dataset.qtyStep)))); el.querySelector(".cpj-qty-pop-falta").hidden = true; input.focus(); input.select(); return; }
    if(event.target.closest("[data-qty-ok]")) salvar();
  });
  el.addEventListener("keydown", (event) => {
    if(event.key === "Enter"){ event.preventDefault(); salvar(); }
    else if(event.key === "Escape"){ event.preventDefault(); event.stopPropagation(); fecharQtdPop(); }
  });
  const fora = (event) => { if(!el.contains(event.target)) fecharQtdPop(); };
  qtdPop = { el, ancora: ancora.closest?.("[data-tab-so-eu]") || ancora, fora }; // ao fechar, o cursor volta para o card (teclado)
  document.addEventListener("pointerdown", fora, true);
  window.addEventListener("resize", fecharQtdPop);
  window.addEventListener("scroll", fora, true);
  input.focus(); input.select();
}

// delta positivo/negativo; zerar remove a linha. Atualiza a tela aberta sem re-renderizar tudo.
// Pedido com o operacional: os itens ficam travados até a Triagem liberar; o resto do pedido continua livre.
const pedidoComOperacional = () => Boolean(ctx?.pedidoComercial && window.parent.__PEDIDO_BLOQUEADO_SEPARACAO);
// A tela do pedido avisa quando a trava muda (abriu, salvou, Triagem liberou): a Lista Completa é refeita.
let travaPintada = null;
window.atualizarTravaItensPedido = () => { if(pedidoComOperacional() !== travaPintada && ctx?.pedidoComercial && S.open && S.view === "work" && S.workTab === "geral") pintarPainel(); };
function itensTravados(){
  if(!pedidoComOperacional()) return false;
  ctx.notify({ title: "Itens travados", message: "Este pedido está com o operacional. Para alterar itens, solicite a liberação pela Triagem.", status: "error", centro: true });
  return true;
}
function mudarQuantidade(ambienteId, itemId, delta, { definir = null } = {}){
  if(itensTravados()) return;
  const amb = ambientesDe().find((a) => a.id === ambienteId);
  if(!amb) return;
  const linha = amb.itens.find((i) => String(i.item_id) === String(itemId));
  const atual = linha ? Number(linha.quantidade) || 1 : 0;
  const nova = Math.max(0, Math.min(999, definir !== null ? definir : atual + delta));
  if(nova === atual) return;
  if(!nova) amb.itens = amb.itens.filter((i) => String(i.item_id) !== String(itemId));
  else if(linha) linha.quantidade = nova;
  else amb.itens.push({ item_id: String(itemId), quantidade: nova });
  marcarSujo(); atualizarBotoes(); pintarDock();
  if(S.open && S.view === "work"){ pintarNavegacao(); pintarPainel(); }
}

// ---------------------------------------------------------------------------------------------------------------
// Renderizações: leva o resultado de IA (3D Livre / tecido) pro ambiente do projeto.
async function paraJpeg(src, ladoMax = 2400, qualidade = 0.88){
  const resposta = await fetch(src);
  if(!resposta.ok) throw new Error("Nao foi possivel carregar a imagem para salvar.");
  const blob = await resposta.blob();
  const bitmap = await createImageBitmap(blob);
  const escala = Math.min(1, ladoMax / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * escala));
  canvas.height = Math.max(1, Math.round(bitmap.height * escala));
  const c2d = canvas.getContext("2d");
  c2d.fillStyle = "#ffffff"; c2d.fillRect(0, 0, canvas.width, canvas.height);
  c2d.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolve, reject) => canvas.toBlob((saida) => saida ? resolve(saida) : reject(new Error("Não foi possível preparar a imagem.")), "image/jpeg", qualidade));
}

// Composição (3D Livre) que gerou cada renderização: quando a IA devolve a imagem, o módulo de origem
// registra aqui a lista de móveis da cena NAQUELE momento (window.catalogRegisterRenderItems). Fica atrelada à imagem,
// não ao estado atual do 3D — dá pra mexer na composição depois e ainda salvar o resultado antigo com os móveis certos.
const composicoes = [];
function registrarItensDaRenderizacao(src, objetos, cena = null){
  if(!src || !Array.isArray(objetos)) return;
  const contagem = new Map();
  objetos.forEach((objeto) => {
    if(objeto?.itemId === undefined || objeto?.itemId === null || objeto.itemId === "") return;
    const id = String(objeto.itemId);
    const entrada = contagem.get(id) || { id, nome: objeto.itemName || "", quantidade: 0 };
    entrada.quantidade += 1;
    contagem.set(id, entrada);
  });
  // cena = { tipo: "print"|"ia", snapshot }: a cena 3D daquela imagem — vai pro Storage junto com a imagem salva, e é o
  // que o editor de cena (abrirEditorCena) reabre quando a imagem é clicada no projeto.
  composicoes.unshift({ src, itens: [...contagem.values()], cena: cena?.snapshot ? cena : null });
  composicoes.length = Math.min(composicoes.length, 8);
}
const chaveDeImagem = (src) => { try{ return src.startsWith("data:") ? src : new URL(src, location.href).href; }catch{ return src; } };
const composicaoDaImagem = (src) => composicoes.find((c) => c.src === src || chaveDeImagem(c.src) === chaveDeImagem(src)) || null;
// Móveis da composição, com foto e quantidade, na janela "Adicionar ao projeto" do 3D Livre.
function moveisDestinoHtml(lista){
  const total = lista.reduce((soma, m) => soma + (Number(m.quantidade) || 1), 0);
  return `<section class="cpj-dest-moveis"><label class="cpj-check"><input type="checkbox" name="levarMoveis" checked><span><strong>Adicionar também os móveis ao pedido</strong><small>${total} ${total === 1 ? "peça" : "peças"} desta composição</small></span></label>
    <ul>${lista.map((m) => { const item = ctx.findItem(m.id); return `<li><img src="${escapeAttr(otimizarFoto(item?.photo || "", 120))}" alt="" loading="lazy"><span>${escapeHtml(item?.name || m.nome || "Item")}</span><b>${m.quantidade}×</b></li>`; }).join("")}</ul></section>`;
}
const resumoMoveis = (lista) => lista.map((m) => `${m.quantidade}× ${ctx.findItem(m.id)?.name || m.nome || "Item"}`).join(", ");

// Devolve quantos móveis entraram/subiram de quantidade no ambiente.
function levarMoveisParaAmbiente(amb, lista){
  let alterados = 0;
  if(itensTravados()) return alterados;
  lista.forEach(({ id, quantidade }) => {
    const linha = amb.itens.find((i) => String(i.item_id) === String(id));
    const atual = linha ? Number(linha.quantidade) || 1 : 0;
    if(quantidade <= atual) return;
    if(linha) linha.quantidade = Math.min(999, quantidade);
    else amb.itens.push({ item_id: String(id), quantidade: Math.min(999, quantidade) });
    alterados += 1;
  });
  return alterados;
}

// Sobe uma imagem pro bucket "projetos" e já empurra a entrada em amb.renders (sem salvar/notificar — isso fica
// por conta de quem chama, que pode estar subindo só uma imagem ou um lote de várias de uma vez).
async function subirImagemRender(project, src){
  const blob = src instanceof Blob ? src : await paraJpeg(src);
  const path = `${pastaArquivosProjeto(project)}/renders/${crypto.randomUUID()}.jpg`;
  const { error } = await arquivosProjeto().upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if(error) throw error;
  return { url: arquivosProjeto().getPublicUrl(path).data.publicUrl, path };
}
// A cena 3D da imagem vira um .json em <empresa>/<projeto>/cenas/ (mesma política de upload das imagens). Fica fora de
// projetos.dados de propósito: pode ter fotos de parede embutidas (alguns MB) e o autosave manda "dados" inteiro a cada edição.
async function subirCena(project, cena){
  const path = `${pastaArquivosProjeto(project)}/cenas/${crypto.randomUUID()}.json`;
  const blob = new Blob([JSON.stringify(cena.snapshot)], { type: "application/json" });
  const { error } = await arquivosProjeto().upload(path, blob, { contentType: "application/json", upsert: false });
  if(error) throw error;
  return { url: arquivosProjeto().getPublicUrl(path).data.publicUrl, path, tipo: cena.tipo === "ia" ? "ia" : "print", snapshot: structuredClone(cena.snapshot) };
}
async function uploadRenderPara(amb, project, src, origem, cena = null){
  const imagem = await subirImagemRender(project, src);
  // Sem a cena a imagem continua salva normalmente — só não dá pra reabrir o 3D dela depois.
  let cenaSalva = null;
  if(cena?.snapshot){
    try{ cenaSalva = await subirCena(project, cena); }
    catch(error){
      // O retrato no pedido mantém o 3D reabrível mesmo durante uma falha do Storage.
      cenaSalva = { tipo: cena.tipo === 'ia' ? 'ia' : 'print', snapshot: structuredClone(cena.snapshot) };
      console.warn('Cena preservada nos dados do pedido; upload indisponível:', error);
    }
  }
  amb.renders.push({ id: novoId("r"), url: imagem.url, path: imagem.path, origem: origem || "Renderização", criado_em: new Date().toISOString(), criado_por: autor3d(), ...(/IA/i.test(origem || "") ? { ia_por: autor3d(), ia_em: new Date().toISOString() } : {}), ...(cenaSalva ? { cena: cenaSalva } : {}) });
}

// Jogos da composição (pedido do usuário, out/2026): o número no canto da renderização é quantos conjuntos daquela
// composição vão no pedido. Mudar de 1 para 3 soma 2× cada móvel da foto no ambiente (e baixar devolve), sem mexer no
// resto da lista. Os móveis de 1 jogo ficam em render.moveis; imagem salva antes disto (ou trocada no editor de cena)
// tem a lista refeita a partir da cena 3D guardada com ela.
// Devolve null quando não dá para saber os móveis da foto (cena 3D ausente no Storage ou imagem sem cena).
async function moveisDoRender(render){
  if(Array.isArray(render.moveis) && render.moveis.length) return render.moveis;
  if(!render.cena?.url && !render.cena?.snapshot) return null;
  let cena;
  try{
    cena = await carregarCenaSalva(render.cena, { supabase: ctx.supabase });
  }catch{ return null; }
  const contagem = new Map();
  (cena?.objects || []).forEach((o) => {
    if(o?.itemId === undefined || o?.itemId === null || o.itemId === "") return;
    const id = String(o.itemId);
    contagem.set(id, (contagem.get(id) || 0) + 1);
  });
  if(!contagem.size) return null;
  render.moveis = [...contagem].map(([id, quantidade]) => ({ id, quantidade }));
  return render.moveis;
}
// Sem a cena da foto: oferece usar os móveis que estão hoje no ambiente como a composição (divididos pelos jogos atuais).
async function moveisDoAmbienteComoJogo(amb, render, jogosAtuais){
  const base = amb.itens.map((i) => ({ id: String(i.item_id), quantidade: Math.max(1, Math.round((Number(i.quantidade) || 1) / jogosAtuais)) }));
  if(!base.length) return null;
  const lista = base.map((m) => `<li>${m.quantidade}× ${escapeHtml(ctx.findItem(m.id)?.name || "Item")}</li>`).join("");
  const ok = await abrirModal({ titulo: "Não encontrei a composição desta foto", sub: "A cena 3D desta imagem não está mais guardada, então não dá para saber quais móveis aparecem nela.",
    corpo: `<p>Usar os móveis deste ambiente como <b>1 jogo</b> da composição?</p><ul class="cpj-jogos-lista">${lista}</ul>`, confirmar: "Usar estes móveis", cancelar: "Cancelar" });
  if(!ok) return null;
  render.moveis = base;
  return base;
}
async function aplicarJogos(amb, render, campo){
  if(campo.dataset.ocupado) return; // a mesma mudança pode chegar duas vezes (Enter e sair do campo)
  const antes = Math.max(1, Number(render.jogos) || 1);
  if(itensTravados()){ campo.value = antes; return; }
  const novo = Math.max(1, Math.min(99, Math.round(Number(campo.value)) || 1));
  campo.value = novo;
  if(novo === antes) return;
  campo.dataset.ocupado = "1"; campo.disabled = true;
  try{
    const moveis = (await moveisDoRender(render)) || (await moveisDoAmbienteComoJogo(amb, render, antes));
    if(!moveis){ campo.value = antes; return; }
    const diferenca = novo - antes;
    moveis.forEach(({ id, quantidade }) => {
      const linha = amb.itens.find((i) => String(i.item_id) === String(id));
      const atual = linha ? Number(linha.quantidade) || 0 : 0;
      mudarQuantidade(amb.id, id, 0, { definir: Math.max(0, Math.min(999, atual + quantidade * diferenca)) });
    });
    render.jogos = novo;
    marcarSujo(); pintarPainel(); pintarDock();
    ctx.notify({ title: `${novo} ${novo === 1 ? "jogo" : "jogos"} desta composição`, message: `${amb.nome}: as quantidades dos móveis da foto foram ajustadas.`, status: "done" });
  }catch(error){
    campo.value = antes;
    ctx.notify({ title: "Não foi possível mudar a quantidade de jogos", message: mensagemDe(error), status: "error" });
  }finally{ delete campo.dataset.ocupado; if(campo.isConnected) campo.disabled = false; }
}

async function salvarRender({ src, origem, botao, titulo = "Salvar renderização", confirmar = "Salvar aqui", sub = "", comImagem = false }){
  if(!src) return;
  const rotulo = botao?.textContent;
  if(botao){ botao.disabled = true; botao.textContent = "Salvando…"; }
  try{
    const composicao = composicaoDaImagem(src);
    const moveis = composicao?.itens.length ? { lista: composicao.itens, incluir: true } : null;
    if(!(await garantirDestino({ titulo, confirmar, sempre: true, moveis, sub, imagem: comImagem ? src : "" }))) return;
    const project = S.current, amb = ambienteAtivo();
    await uploadRenderPara(amb, project, src, origem, composicao?.cena || null);
    if(composicao?.itens.length) Object.assign(amb.renders[amb.renders.length - 1], { jogos: 1, moveis: composicao.itens.map(({ id, quantidade }) => ({ id: String(id), quantidade })) });
    // Os móveis da composição entram no MESMO ambiente. Quantidade = a da composição, sem somar com o que já estava lá
    // (salvar 2 ângulos da mesma composição não pode dobrar os móveis; e 24 cadeiras já no ambiente não viram 2).
    const trazidos = moveis && moveis.incluir ? levarMoveisParaAmbiente(amb, moveis.lista) : 0;
    marcarSujo(); pintarDock(); atualizarBotoes();
    if(S.open && S.view === "work"){ pintarNavegacao(); pintarPainel(); }
    await salvarAgora();
    if(S.save==='error')throw Error(S.saveError || 'Não foi possível guardar a composição no projeto.');
    await gravarNoPedidoComercial();
    if(botao) botao.textContent = "Salvo no projeto ✓";
    ctx.notify({ title: comImagem ? (trazidos ? "Composição e móveis no projeto" : "Composição no projeto") : trazidos ? "Renderização e móveis salvos no projeto" : "Renderização salva no projeto", image: comImagem ? src : undefined, message: `${trazidos ? `${trazidos} ${trazidos === 1 ? "móvel" : "móveis"} · ` : ""}${amb.nome} · ${project.noivos}`, status: "done", actionLabel: "Ver projeto", onAction: () => ctx.openProjetos({ view: "work" }) });
    setTimeout(() => { if(botao){ botao.textContent = rotulo; botao.disabled = false; } }, 2400);
    return;
  }catch(error){
    ctx.notify({ title: comImagem ? "Não foi possível adicionar a composição" : "Não foi possível salvar a renderização", message: mensagemDe(error), status: "error" });
  }
  if(botao){ botao.textContent = rotulo; botao.disabled = false; }
}

// ---------------------------------------------------------------------------------------------------------------
// Editor de cena (pedido do usuário): clicar num print/renderização do ambiente que tenha a cena 3D guardada abre um
// modal com aquele 3D, onde a pessoa só TROCA móveis (qualquer item do catálogo com modelo 3D). Cada troca tira 1
// unidade do móvel que saiu da cena e põe 1 do que entrou, no pedido desse ambiente, na hora. Ao fechar, a imagem é
// substituída sozinha: print → print novo na hora; renderização de IA → print novo na hora e, em segundo plano, uma
// renderização de IA nova da cena editada, que toma o lugar do print quando fica pronta. A cena usa o motor do 3D Livre
// (ctx.cenaEditor, catalogo-studio3d.mjs). No pedido comercial, a edição só atualiza o print; a IA fica para o botão
// Renderizar com IA, quando a pessoa concluir a composição.
async function abrirEditorCena(amb, render){
  if(renderizandoProjeto || recuperandoFoto3D || document.querySelector('.cpj-cena-modal[open]')){ ctx.notify({title:'3D em uso',message:'Conclua a cena aberta ou aguarde a preparação das imagens terminar.',status:'error'}); return; }
  if(itensTravados()) return;
  const editor = ctx.cenaEditor;
  if(!editor?.pronto?.()){ ctx.notify({ title: "3D indisponível", message: "Abra o catálogo de novo e tente outra vez.", status: "error" }); return; }
  const project = S.current;
  const dialog = document.createElement("dialog");
  dialog.className = "cpj-modal cpj-cena-modal";
  dialog.setAttribute("aria-label", `Trocar móveis de ${amb.nome} no 3D`);
  dialog.innerHTML = `<div class="cpj-cena">
    <header class="cpj-cena-head"><div><h3>${escapeHtml(amb.nome)} · trocar móveis</h3><p>Clique num móvel do 3D e escolha ao lado o que entra no lugar. O pedido é atualizado a cada troca.</p></div>
      <button type="button" class="cpj-btn cpj-btn-primary" data-cena-concluir>Concluir</button></header>
    <div class="cpj-cena-body">
      <div class="cpj-cena-palco" data-cena-host><div class="cpj-cena-carregando" data-cena-carregando>Carregando o 3D…</div></div>
      <aside class="cpj-cena-lado">
        <section class="cpj-cena-trocas" data-cena-trocas aria-live="polite" aria-label="Alterações no pedido"></section>
        <div class="cpj-cena-sel" data-cena-sel><p class="cpj-cena-dica">Nenhum móvel selecionado. Clique num móvel do 3D.</p></div>
        <input type="search" class="cpj-cena-busca" data-cena-busca placeholder="Buscar móvel do catálogo" aria-label="Buscar móvel do catálogo" disabled>
        <div class="cpj-cena-lista" data-cena-lista role="list"></div>
      </aside>
    </div></div>`;
  document.body.appendChild(dialog);
  const $d = (sel) => dialog.querySelector(sel);
  const itens = editor.itens();
  const trocas = [];
  let selecionado = null, ocupado = false, fechando = false, carregou = false;
  const nomeDe = (id) => ctx.findItem(id)?.name || itens.find((i) => i.id === String(id))?.nome || "Item";

  const pintarLista = () => {
    const termo = editor.normalizar($d("[data-cena-busca]").value.trim());
    const lista = selecionado ? itens.filter((i) => !termo || i.busca.includes(termo)).slice(0, 80) : [];
    $d("[data-cena-lista]").innerHTML = !selecionado ? "" : lista.length ? lista.map((i) => `<button type="button" class="cpj-cena-item${i.id === selecionado.id ? " is-atual" : ""}" data-cena-item="${escapeAttr(i.id)}" role="listitem"${i.id === selecionado.id || ocupado ? " disabled" : ""}>
      <img src="${escapeAttr(otimizarFoto(i.foto, 120))}" alt="" loading="lazy"><span><strong>${escapeHtml(i.nome)}</strong>${i.categoria ? `<small>${escapeHtml(i.categoria)}</small>` : ""}</span></button>`).join("") : '<p class="cpj-cena-dica">Nenhum móvel encontrado.</p>';
  };
  const pintarSelecao = (item) => {
    selecionado = item;
    $d("[data-cena-busca]").disabled = !item;
    $d("[data-cena-sel]").innerHTML = item
      ? `<small>Selecionado</small><div class="cpj-cena-sel-item"><img src="${escapeAttr(otimizarFoto(item.foto, 120))}" alt=""><strong>${escapeHtml(item.nome)}</strong></div><small>Trocar por:</small>`
      : '<p class="cpj-cena-dica">Nenhum móvel selecionado. Clique num móvel do 3D.</p>';
    pintarLista();
  };
  // "Alterações no pedido" é a informação mais importante do modal (pedido do usuário): fica em destaque no topo da coluna,
  // sempre visível, com foto e nome de cada móvel que SAI e que ENTRA.
  const fotoDe = (id) => ctx.findItem(id)?.photo || itens.find((i) => i.id === String(id))?.foto || "";
  const linhaTroca = (tipo, id) => `<span class="cpj-cena-troca is-${tipo}"><b>${tipo === "sai" ? "− 1" : "+ 1"}</b><img src="${escapeAttr(otimizarFoto(fotoDe(id), 96))}" alt=""><span><small>${tipo === "sai" ? "Sai do pedido" : "Entra no pedido"}</small>${escapeHtml(nomeDe(id))}</span></span>`;
  const pintarTrocas = () => {
    const n = trocas.length;
    $d("[data-cena-trocas]").innerHTML = `<header><strong>Alterações no pedido</strong>${n ? `<span>${n} ${n === 1 ? "troca" : "trocas"}</span>` : ""}</header>`
      + (n ? `<ol>${trocas.map((t) => `<li>${linhaTroca("sai", t.antigo)}${linhaTroca("entra", t.novo)}</li>`).join("")}</ol>`
        : '<p>Nenhuma alteração ainda. Cada troca feita no 3D aparece aqui e já vale para o pedido.</p>');
    const lista = $d("[data-cena-trocas] ol");
    if(lista) lista.scrollTop = lista.scrollHeight;
  };

  const fechar = async () => {
    if(fechando || ocupado) return;
    fechando = true;
    const botao = $d("[data-cena-concluir]");
    botao.disabled = true; botao.textContent = trocas.length ? "Atualizando imagem…" : "Fechando…";
    let captura = null, corpoIA = null;
    if(carregou && trocas.length){
      try{
        captura = editor.capturar();
        if(!ctx.pedidoComercial && render.cena?.tipo === "ia") corpoIA = editor.corpoIA();
      }catch(error){ console.error("Captura da cena editada falhou:", error); }
    }
    await editor.fechar();
    dialog.close(); dialog.remove();
    if(captura) substituirImagemDaCena(project, amb.id, render.id, captura, corpoIA);
  };

  dialog.addEventListener("cancel", (event) => { event.preventDefault(); fechar(); });
  $d("[data-cena-concluir]").addEventListener("click", fechar);
  $d("[data-cena-busca]").addEventListener("input", pintarLista);
  $d("[data-cena-lista]").addEventListener("click", async (event) => {
    const botao = event.target.closest("[data-cena-item]");
    if(!botao || ocupado || !selecionado || botao.dataset.cenaItem === selecionado.id) return;
    ocupado = true; pintarLista();
    try{
      const troca = await editor.trocar(botao.dataset.cenaItem);
      if(troca.antigo !== troca.novo){
        // "só retire aquilo que sair do 3D": 1 unidade sai, 1 entra.
        // cada troca vale para todos os jogos da composição (número no canto da foto)
        const jogos = Math.max(1, Number(render.jogos) || 1);
        mudarQuantidade(amb.id, troca.antigo, -jogos);
        mudarQuantidade(amb.id, troca.novo, jogos);
        trocas.push(troca); pintarTrocas();
      }
    }catch(error){
      ctx.notify({ title: "Não foi possível trocar o móvel", message: mensagemDe(error), status: "error" });
    }finally{
      ocupado = false; pintarLista();
    }
  });

  pintarTrocas();
  dialog.showModal();
  try{
    const cena = await carregarCenaSalva(render.cena, { supabase: ctx.supabase });
    const { faltando } = await editor.abrir($d("[data-cena-host]"), cena, { onSelecionar: pintarSelecao });
    carregou = true;
    $d("[data-cena-carregando]")?.remove();
    if(faltando) ctx.notify({ title: "Alguns móveis não apareceram", message: `${faltando} ${faltando === 1 ? "móvel não está mais disponível" : "móveis não estão mais disponíveis"} em 3D no catálogo.`, status: "error" });
  }catch(error){
    console.error("Editor de cena:", error);
    const aviso = $d("[data-cena-carregando]");
    if(aviso){ aviso.textContent = "Não foi possível abrir o 3D desta imagem. " + mensagemDe(error); aviso.classList.add("is-erro"); }
  }
}

// Recupera prints cujos arquivos antigos foram removidos, usando a cena preservada.
let recuperandoFoto3D=false;
async function recuperarFoto3D(renderId){
  if(recuperandoFoto3D)throw Error('Aguarde a recuperacao da outra imagem.');
  const project=S.current;
  const render=ambientesDe(project).flatMap(a=>a.renders || []).find(r=>r.id===renderId);
  const editor=ctx.cenaEditor;
  if(!temCena(render) || !editor?.pronto?.())throw Error('A cena 3D desta imagem nao esta disponivel.');
  recuperandoFoto3D=true;
  const palco=document.createElement('div');
  palco.style.cssText='position:fixed;left:-12000px;top:0;width:1200px;height:800px;pointer-events:none';
  palco.setAttribute('aria-hidden','true');document.body.appendChild(palco);
  let abriu=false;
  try{
    const snapshot=await carregarCenaSalva(render.cena, { supabase: ctx.supabase });
    abriu=true;
    const resultado=await editor.abrir(palco,snapshot);
    if(resultado.faltando)throw Error('Alguns modelos 3D estao indisponiveis. A imagem original foi preservada.');
    const captura=editor.capturar();
    await editor.fechar();abriu=false;
    const imagem=await subirImagemRender(project,captura.foto);
    if(S.current!==project)throw Error('O pedido aberto mudou durante a recuperacao. Volte ao pedido e tente novamente.');
    Object.assign(render,{url:imagem.url,path:imagem.path,atualizado_em:new Date().toISOString()});
    marcarSujo();await salvarAgora();
    if(S.save==='error' || S.save==='dirty')throw Error(S.saveError || 'Nao foi possivel salvar a imagem recuperada.');
    await gravarNoPedidoComercial(project);
    pintarPainel();
  }finally{
    if(abriu)await editor.fechar().catch(()=>{});
    palco.remove();recuperandoFoto3D=false;
  }
}

// Substitui a imagem do ambiente depois da edição: sobe o print novo + a cena nova no lugar dos antigos (mesma posição
// na lista). No pedido comercial a imagem fica como print: a IA só é acionada ao clicar em Renderizar com IA.
// Nos projetos do catálogo, uma imagem que já era de IA pode ser renderizada novamente em segundo plano.
async function substituirImagemDaCena(project, ambId, renderId, captura, corpoIA){
  const localizar = () => {
    const alvo = S.current?.id === project.id ? S.current : project;
    const amb = ambientesDe(alvo).find((a) => a.id === ambId);
    return { alvo, amb, render: amb?.renders.find((r) => r.id === renderId) };
  };
  const persistir = async (alvo) => {
    const render = ambientesDe(alvo).find(a=>a.id===ambId)?.renders.find(r=>r.id===renderId);
    const chave = prefixoRenderPendente(alvo)+renderId;
    if(render)await guardarRenderPendente({chave,ambId,render});
    if(alvo === S.current){ marcarSujo(); if(S.open && S.view === "work"){ pintarNavegacao(); pintarPainel(); } await salvarAgora(); if(S.save === 'error' || S.save === 'dirty')throw Error(S.saveError || 'O projeto ainda não foi salvo.'); await gravarNoPedidoComercial(alvo); }
    else { await rpc("projeto_salvar", { p_id: alvo.id, p_noivos: alvo.noivos, p_data_evento: alvo.data_evento, p_local_evento: alvo.local_evento, p_dados: alvo.dados }); await gravarNoPedidoComercial(alvo); }
    if(render)await removerRenderPendente(chave);
  };
  try{
    const [imagem, cena] = await Promise.all([subirImagemRender(project, captura.foto), subirCena(project, { tipo: corpoIA ? "ia" : "print", snapshot: captura.snapshot })]);
    const { alvo, render } = localizar();
    if(!render){ arquivosProjeto().remove([imagem.path, cena.path]).catch(() => {}); return; }
    const antigos = [render.path, render.cena?.path].filter(Boolean);
    Object.assign(render, { url: imagem.url, path: imagem.path, cena, origem: corpoIA ? 'Renderização IA' : '3D Livre', atualizado_em: new Date().toISOString() });
    delete render.moveis; // os móveis de 1 jogo mudaram com a troca: são refeitos a partir da cena nova quando preciso
    await persistir(alvo);
    // Pedido comercial: a tela do pedido e o catálogo dentro dela guardam cópias do projeto; uma cópia antiga ainda pode
    // apontar para estes arquivos e gravar por cima (já aconteceu: a cena 3D da foto sumiu e os jogos/editor pararam).
    // Por isso, ali os arquivos antigos ficam no Storage.
    if(antigos.length && !ctx.pedidoComercial) arquivosProjeto().remove(antigos).catch(() => {});
    if(!corpoIA) ctx.notify({ title: "Pedido e imagem atualizados", message: "A imagem do ambiente já mostra os móveis novos.", status: "done", image: imagem.url });
  }catch(error){
    ctx.notify({ title: "O pedido foi atualizado, mas a imagem não", message: mensagemDe(error), status: "error" });
    return;
  }
  if(!corpoIA) return;
  const aguarde = ctx.notify({ title: "Renderizando a cena com os móveis novos", message: "A imagem de IA do ambiente será trocada quando ficar pronta.", status: "working", duration: 0 });
  try{
    const src = await ctx.cenaEditor.executarIA(corpoIA);
    const imagem = await subirImagemRender(project, src);
    const { alvo, render } = localizar();
    aguarde?.close?.();
    if(!render){ arquivosProjeto().remove([imagem.path]).catch(() => {}); return; }
    const printProvisorio = render.path;
    Object.assign(render, { url: imagem.url, path: imagem.path, atualizado_em: new Date().toISOString() });
    await persistir(alvo);
    if(printProvisorio && !ctx.pedidoComercial) arquivosProjeto().remove([printProvisorio]).catch(() => {});
    ctx.notify({ title: "Renderização atualizada", message: "A imagem de IA do ambiente já mostra os móveis novos.", status: "done", image: imagem.url });
  }catch(error){
    aguarde?.close?.();
    ctx.notify({ title: "A renderização de IA não foi concluída", message: `${mensagemDe(error)} A imagem ficou com o print do 3D com os móveis novos.`, status: "error" });
  }
}

// "Renderizar projeto com IA" (pedido do usuário, out/2026: "a IA vai pegar todos os prints 3D que eu fiz e vai renderizar
// eles como se eu tivesse renderizando dentro do 3D"). Para cada imagem do projeto que é um PRINT do 3D com a cena guardada
// (render.cena.tipo === "print"): carrega a cena no motor do 3D Livre num palco escondido, monta o MESMO pedido de IA do botão
// "Renderizar com IA" (foto de estúdio, montarCorpoIA) e, quando a IA devolve, troca a imagem no MESMO lugar do ambiente
// Imagens já de IA também podem ser refeitas a partir da cena 3D original; prints antigos sem cena ficam de fora.
function printsParaRenderizar(project, { incluirIA = false } = {}){
  const alvos = []; let semCena = 0;
  for(const amb of ambientesDe(project)) for(const render of amb.renders || []){
    if(render.cena?.tipo === "ia" && !incluirIA) continue;
    if(temCena(render)) alvos.push({ ambId: amb.id, renderId: render.id, cenaUrl: render.cena.url });
    else semCena++;
  }
  return { alvos, semCena };
}
let renderizandoProjeto = false;
let preparandoRenderProjeto = false;
let progressoRenderProjeto = '';
function modoRenderizarProjeto(project){
  const novas = printsParaRenderizar(project).alvos.length;
  const todas = printsParaRenderizar(project,{incluirIA:true}).alvos.length;
  return {quantidade:novas || todas,refazer:!novas && todas>0};
}
function botaoRenderizarProjetoHtml({pedido=false}={}){
  const {quantidade,refazer}=modoRenderizarProjeto(S.current);
  const ocupado=preparandoRenderProjeto || renderizandoProjeto;
  const rotulo=ocupado ? progressoRenderProjeto || 'Preparando as cenas…' : `${refazer ? 'Renderizar novamente com IA' : 'Renderizar com IA'}${quantidade ? ` (${quantidade} ${quantidade===1?'imagem':'imagens'})` : ''}`;
  const titulo=quantidade ? (refazer ? 'Gerar novas imagens usando as cenas 3D originais e substituir as renderizações atuais.' : 'Renderizar as composições 3D que ainda não foram renderizadas.') : 'Adicione uma composição do 3D ao projeto para renderizar com IA. Imagens sem cena 3D salva não podem ser renderizadas.';
  return `<button type="button" class="cpj-btn cpj-btn-ghost" ${pedido?'data-pedido-renderizar':'data-cpj="renderizar-projeto"'}${ocupado || !quantidade?' disabled':''} title="${escapeAttr(titulo)}">${rotulo}</button>`;
}
async function executarRenderizacaoProjeto(){
  if(preparandoRenderProjeto || renderizandoProjeto || !S.current)return;
  const project=S.current,{refazer,quantidade}=modoRenderizarProjeto(project);
  if(!quantidade)return;
  preparandoRenderProjeto=true;progressoRenderProjeto='Preparando as cenas…';
  const atualizarBotoes=()=>document.querySelectorAll('[data-cpj="renderizar-projeto"],[data-pedido-renderizar]').forEach(b=>{b.disabled=true;b.textContent=progressoRenderProjeto;});
  atualizarBotoes();
  try{
    await renderizarProjetoComIA(project,{
      incluirIA:refazer,
      aoProgresso:(feitas,total)=>{progressoRenderProjeto=`Renderizando ${feitas} de ${total}…`;atualizarBotoes();},
    });
  }catch(error){ctx.notify({title:'Não foi possível renderizar o projeto',message:mensagemDe(error),status:'error'});}
  finally{
    preparandoRenderProjeto=false;progressoRenderProjeto='';
    if(S.current===project && S.open){pintarNavegacao();pintarPainel();}
  }
}
const prefixoRenderPendente = project => `${ctx.getSession().empresa_id}:${project.id}:`;
// Pedido comercial: depois de uma renderização com IA ou de trocar móveis no 3D, grava o projeto direto no pedido salvo
// (sem esperar "Salvar pedido"). Pedido ainda não salvo: fica só na tela até salvar, como antes.
async function gravarNoPedidoComercial(project = S.current){
  if(!ctx.pedidoComercial) return;
  // O pedido novo permanece no rascunho da tela até a pessoa clicar em Salvar.
  if(!window.parent.__PEDIDO_ATUAL_ID) return;
  const snapshot=structuredClone(project);
  const salvo = await window.parent.__pedidoGravarProjetoComercial?.(snapshot);
  if(!salvo) throw Error('A imagem ainda não foi gravada no pedido. Salve o pedido e tente novamente.');
  if(typeof window.parent.__pedidoLinkPlantas==='function'){
    const plantas=await plantasDoPedido(snapshot);
    if(JSON.stringify(project.dados)!==JSON.stringify(snapshot.dados))return;
    await window.parent.__pedidoLinkPlantas(plantas);
  }
}
async function renderizarProjetoComIA(project, { incluirIA = false, aoProgresso = () => {}, aoAtualizar = () => {} } = {}){
  const editor = ctx.cenaEditor;
  if(renderizandoProjeto) return 0;
  if(editor?.ocupado?.() || document.querySelector('.cpj-cena-modal[open]')){ctx.notify({title:'3D em uso',message:'Conclua a edição da cena antes de renderizar o projeto.',status:'error'});return 0;}
  if(!editor?.pronto?.()){ ctx.notify({ title: "3D indisponível", message: "Abra o catálogo de novo e tente outra vez.", status: "error" }); return 0; }
  if(ctx.pedidoComercial && !window.parent.__PEDIDO_ATUAL_ID){
    const salvo = await window.parent.__salvarPedidoOperacional?.({silencioso:true});
    if(!salvo){ctx.notify({title:'Salve o pedido antes de renderizar',message:'Preencha os dados obrigatórios e salve para guardar as imagens com segurança.',status:'error'});return 0;}
  }
  const { alvos, semCena } = printsParaRenderizar(project,{incluirIA});
  if(!alvos.length){
    ctx.notify({ title: "Nada para renderizar", message: semCena ? "As imagens deste projeto foram salvas antes do 3D guardar a cena. Gere de novo no 3D Livre." : "Todas as imagens do projeto já estão renderizadas.", status: "error" });
    return 0;
  }
  renderizandoProjeto = true;
  const total = alvos.length; let prontas = 0; const falhas = [];
  const titulo = () => `Renderizando o projeto (${prontas + falhas.length} de ${total})`;
  const aviso = ctx.notify({ title: titulo(), message: "Cada imagem do projeto é trocada quando fica pronta. Pode continuar usando o sistema.", status: "working", duration: 0 });
  const progresso = () => { aoProgresso(prontas + falhas.length, total); aviso?.update?.({ title: titulo(), status: "working" }); };
  const localizar = (alvo) => {
    const dono = S.current?.id === project.id ? S.current : project;
    return { dono, render: ambientesDe(dono).find((a) => a.id === alvo.ambId)?.renders.find((r) => r.id === alvo.renderId) };
  };
  let gravando = Promise.resolve();
  const persistir = (dono) => (gravando = gravando.catch(() => {}).then(async () => {
    if(dono === S.current){ marcarSujo(); if(S.open && S.view === "work"){ pintarNavegacao(); pintarPainel(); } await salvarAgora(); if(S.save === 'error' || S.save === 'dirty')throw Error(S.saveError || 'O projeto ainda não foi salvo.'); await gravarNoPedidoComercial(dono); }
    else { await rpc("projeto_salvar", { p_id: dono.id, p_noivos: dono.noivos, p_data_evento: dono.data_evento, p_local_evento: dono.local_evento, p_dados: dono.dados }); await gravarNoPedidoComercial(dono); }
  }));
  // 1) Um por vez no 3D (só existe um motor): carrega a cena do print e monta o pedido da IA.
  const pedidos = [];
  const palco = document.createElement("div");
  palco.setAttribute("aria-hidden", "true");
  palco.style.cssText = "position:fixed;left:-12000px;top:0;width:1200px;height:800px;overflow:hidden;pointer-events:none";
  document.body.appendChild(palco);
  try{
    for(const alvo of alvos){
      try{
        const render = localizar(alvo).render;
        if(!render)throw Error('A imagem foi removida do projeto.');
        const snapshot = await carregarCenaSalva(render.cena, { supabase: ctx.supabase });
        const resultado = await editor.abrir(palco, snapshot);
        if(resultado?.faltando)throw Error('Há móveis cujo modelo 3D não carregou. A imagem original foi preservada; tente novamente após conferir os modelos.');
        pedidos.push({ alvo, corpo: editor.corpoIA() });
      }catch(error){ falhas.push({ alvo, error }); progresso(); }
    }
  }finally{
    await editor.fechar().catch(() => {});
    palco.remove();
  }
  // 2) Chamadas à IA, duas por vez; cada imagem troca no projeto assim que fica pronta.
  const fila = [...pedidos];
  const trabalhar = async () => {
    for(let p = fila.shift(); p; p = fila.shift()){
      try{
        const src = await editor.executarIA(p.corpo);
        const { dono, render } = localizar(p.alvo);
        if(!render)throw new Error("A imagem foi removida do projeto enquanto renderizava.");
        const blob = await paraJpeg(src);
        const chave = prefixoRenderPendente(dono) + render.id;
        await guardarRenderPendente({chave,ambId:p.alvo.ambId,imagemPendente:true,imagemBlob:blob,render:{...render,url:src,origem:'Renderização IA',atualizado_em:new Date().toISOString(),ia_por:autor3d(),ia_em:new Date().toISOString(),cena:{...render.cena,tipo:'ia'}}});
        const imagem = await subirImagemRender(project, blob);
        const antigo = render.path;
        const novoRender = { ...render, url: imagem.url, path: imagem.path, origem: "Renderização IA", atualizado_em: new Date().toISOString(), ia_por: autor3d(), ia_em: new Date().toISOString(), cena: { ...render.cena, tipo: "ia" } };
        await guardarRenderPendente({ chave, ambId:p.alvo.ambId, render:novoRender });
        Object.assign(render, novoRender);
        await persistir(dono);
        await removerRenderPendente(chave);
        if(antigo && !ctx.pedidoComercial) arquivosProjeto().remove([antigo]).catch(() => {}); // pedido comercial: o arquivo antigo fica (outra cópia do pedido pode apontar para ele)
        prontas++; aoAtualizar(dono);
      }catch(error){ falhas.push({ alvo: p.alvo, error }); }
      progresso();
    }
  };
  try{ await Promise.all([trabalhar(), trabalhar()]); }
  finally{ renderizandoProjeto = false; aviso?.close?.(); }
  const ultima = localizar(alvos.at(-1)).render?.url;
  if(prontas) ctx.notify({ title: `Projeto renderizado: ${prontas} de ${total} ${total === 1 ? "imagem" : "imagens"}`,
    message: falhas.length ? `${falhas.length} não ${falhas.length === 1 ? "foi concluída" : "foram concluídas"}: ${mensagemDe(falhas[0].error)}` : "As imagens do projeto já foram trocadas pelas renderizações.",
    status: falhas.length ? "error" : "done", image: ultima });
  else ctx.notify({ title: "A renderização não foi concluída", message: mensagemDe(falhas[0]?.error), status: "error" });
  if(semCena) ctx.notify({ title: `${semCena} ${semCena === 1 ? "imagem ficou" : "imagens ficaram"} como estava`, message: "Foram salvas antes do 3D guardar a cena. Gere de novo no 3D Livre para poder renderizar.", status: "error" });
  return prontas;
}

// ---------------------------------------------------------------------------------------------------------------
// Foto dos noivos (opcional): vive em dados.foto_casal = {url, path} e aparece no cabeçalho do projeto, no cartão da lista
// e na capa da apresentação. Sobe no bucket "projetos" em <empresa>/<projeto>/casal/<uuid>.jpg (a mesma política de
// upload das renderizações). Mantém a proporção original (até 1600px) — o enquadramento em círculo é do CSS.
const fotoCasalDe = (project = S.current) => project?.dados?.foto_casal?.url || "";

async function definirFotoCasal(file){
  const project = S.current;
  if(!project || !file) return false;
  if(!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 20 * 1024 * 1024){
    ctx.notify({ title: "Não foi possível usar essa foto", message: "Envie uma imagem JPG, PNG ou WebP de até 20 MB.", status: "error" });
    return false;
  }
  try{
    const local = URL.createObjectURL(file);
    let blob;
    try{ blob = await paraJpeg(local, 1600, 0.88); }finally{ URL.revokeObjectURL(local); }
    const path = `${pastaArquivosProjeto(project)}/casal/${crypto.randomUUID()}.jpg`;
    const { error } = await arquivosProjeto().upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if(error) throw error;
    const { data } = arquivosProjeto().getPublicUrl(path);
    const antigo = project.dados.foto_casal?.path;
    project.dados.foto_casal = { url: data.publicUrl, path };
    marcarSujo(); pintarCabecalho();
    await salvarAgora();
    if(antigo) arquivosProjeto().remove([antigo]).catch(() => {});
    return true;
  }catch(error){
    ctx.notify({ title: "Não foi possível enviar a foto", message: mensagemDe(error), status: "error" });
    return false;
  }
}

function removerFotoCasal(){
  const project = S.current;
  const antigo = project?.dados?.foto_casal?.path;
  if(!project || !project.dados.foto_casal) return;
  delete project.dados.foto_casal;
  marcarSujo(); pintarCabecalho();
  if(antigo) arquivosProjeto().remove([antigo]).catch(() => {});
}

// ---------------------------------------------------------------------------------------------------------------
// Enviar pedido
// "Fotos no final" / "Horizontal" nas janelas de pedido do catálogo: o seletor entra antes do papel e o troca ao mudar.
function seletorLayoutNoModal(dialog, gerar){
  const papel = dialog.querySelector(".cpj-order-paper");
  if(!papel) return;
  papel.insertAdjacentHTML("beforebegin", layoutSeletorHtml(layoutPedido()));
  ligarSeletorLayout(dialog, () => { const atual = dialog.querySelector(".cpj-order-paper"); if(atual) atual.outerHTML = gerar(); });
}

// Condições de pagamento do catálogo (nov/2026): cadastradas em Parâmetros > Comercial. O decorador escolhe uma ao
// enviar; fica em dados.pagamento e o Comercial aplica no Financeiro do pedido (aba "Catálogo" da Central).
const FORMA_NOME = { PIX: "PIX", Boleto: "Boleto", Cartao: "Cartão", Transferencia: "Transferência", Dinheiro: "Dinheiro" };
export function resumoCondicao(c){
  if(!c) return "";
  const e = Number(c.entrada_pct) || 0, n = Number(c.parcelas) || 0;
  let t = e >= 100 ? "À vista" : (e > 0 ? e + "% de entrada + " : "") + (n === 1 ? (e > 0 ? "saldo em 1 parcela" : "1 parcela") : n + " parcelas mensais");
  if(c.quitar_dias_antes != null && e < 100) t += ", quitado até " + c.quitar_dias_antes + " dia(s) antes do evento";
  return t + " · " + (FORMA_NOME[c.forma] || c.forma || "");
}
// Título de seção no mesmo desenho da "Lista Completa" (nov/2026: Plantas e Condições de pagamento).
const tituloSecao = (a, b = "") => `<header class="cpj-geral-title cpj-secao-titulo"><span class="cpj-geral-title-orn" aria-hidden="true"></span><h2>${escapeHtml(a)}${b ? ` <em>${escapeHtml(b)}</em>` : ""}</h2><span class="cpj-geral-title-orn" aria-hidden="true"></span></header>`;
// Observações de entrega e de coleta na tela do projeto, abaixo das plantas (nov/2026; antes era um campo único na
// janela de enviar o pedido). Ficam em dados.evento.obs_entrega / obs_coleta (as mesmas chaves que a Helena usa).
function observacoesNaListaHtml(){
  const ev = S.current?.dados?.evento || {};
  const campo = (k, rotulo, dica) => `<label class="cpj-obs-campo"><span>${rotulo}</span><textarea data-cpj-obs="${k}" rows="4" maxlength="800" placeholder="${escapeAttr(dica)}">${escapeHtml(ev[k] || "")}</textarea></label>`;
  return `<div class="cpj-obs-grade">${campo("obs_entrega", "Observações de entrega", "Ex.: deixar os móveis no salão de cima, procurar o Carlos na portaria, cuidado com o piso de madeira…")}${campo("obs_coleta", "Observações de coleta", "Ex.: móveis ficam guardados na garagem, pedir a chave na recepção, retirar pela entrada de serviço…")}</div>`;
}
function ligarObservacoesLista(host){
  host.querySelectorAll("[data-cpj-obs]").forEach((t) => t.addEventListener("input", () => {
    const p = S.current; if(!p) return;
    p.dados = p.dados || {}; const ev = p.dados.evento = { ...(p.dados.evento || {}) };
    const v = t.value.trim(); if(v) ev[t.dataset.cpjObs] = t.value; else delete ev[t.dataset.cpjObs];
    marcarSujo();
  }));
}
// Condições de pagamento na própria tela do projeto, abaixo das plantas (antes ficavam na janela de enviar o pedido).
function pagamentoNaListaHtml(){
  if(!S.condicoes) return `<p class="cpj-cond-ajuda">Carregando as condições de pagamento…</p>`;
  if(!S.condicoes.length) return `<p class="cpj-cond-ajuda">Nenhuma condição de pagamento cadastrada. A equipe comercial combina com você.</p>`;
  const atual = S.current?.dados?.pagamento?.id || "";
  return `<p class="cpj-cond-ajuda">Escolha uma das condições da Chiavari. A equipe comercial confirma os valores e as datas ao receber o pedido.</p>
    <div class="cpj-cond-lista" role="radiogroup" aria-label="Condição de pagamento">${S.condicoes.map((c) => `<label class="cpj-cond-op"><input type="radio" name="cpj-condicao" value="${escapeAttr(c.id)}" ${atual === c.id ? "checked" : ""}><span><b>${escapeHtml(c.nome)}</b><small>${escapeHtml(resumoCondicao(c))}${c.observacao ? " · " + escapeHtml(c.observacao) : ""}</small></span></label>`).join("")}</div>`;
}
async function carregarCondicoesPagamento(host){
  const ligar = () => {
    const box = host.querySelector("[data-cpj-pagamento]"); if(!box) return;
    box.innerHTML = pagamentoNaListaHtml();
    box.querySelectorAll('input[name="cpj-condicao"]').forEach((r) => r.addEventListener("change", () => {
      const c = (S.condicoes || []).find((x) => x.id === r.value); if(!c || !S.current) return;
      S.current.dados = { ...(S.current.dados || {}), pagamento: { ...c, resumo: resumoCondicao(c), escolhido_em: new Date().toISOString() } };
      marcarSujo();
    }));
  };
  if(S.condicoes){ ligar(); return; }
  try{ S.condicoes = (await rpc("catalogo_condicoes_pagamento")) || []; }catch{ S.condicoes = []; }
  ligar();
}
function condicoesHtml(condicoes, atual){
  if(!condicoes.length) return "";
  return `<fieldset class="cpj-cond"><legend>Forma de pagamento</legend><p class="cpj-cond-ajuda">Escolha uma das condições da Chiavari. A equipe comercial confirma os valores e as datas ao receber o pedido.</p>
    ${condicoes.map((c) => `<label class="cpj-cond-op"><input type="radio" name="condicao" value="${escapeAttr(c.id)}" ${atual === c.id ? "checked" : ""} required><span><b>${escapeHtml(c.nome)}</b><small>${escapeHtml(resumoCondicao(c))}${c.observacao ? " · " + escapeHtml(c.observacao) : ""}</small></span></label>`).join("")}</fieldset>`;
}

async function fluxoEnviarPedido(){
  const project = S.current;
  if(!project) return;
  await salvarAgora();
  const total = totalItens(project);
  const reenvio = project.status !== "rascunho";
  let condicoes = [];
  try{ condicoes = (await rpc("catalogo_condicoes_pagamento")) || []; }catch{ condicoes = []; }
  const condAtual = project.dados?.pagamento?.id || "";

  const enviado = await abrirModal({
    largo: true,
    extra: total ? '<button type="button" class="cpj-btn cpj-btn-ghost cpj-btn-link" data-cpj-pedido-pdf>Baixar PDF</button>' : '',
    onMount({dialog,form,erro}){
      if(total){ dialog.classList.add("cpj-order-preview"); seletorLayoutNoModal(dialog, () => pedidoPreviewHtml(dadosApresentacao(project, ctx.findItem), { decorador: ctx.getDecorator?.(), empresa: ctx.getCompany?.() })); }
      dialog.querySelector('[data-cpj-pedido-pdf]')?.addEventListener('click',async (event)=>{
        const botao = event.currentTarget;
        botao.disabled = true; botao.textContent = 'Preparando PDF…'; erro('');
        try {
          await imprimirPedido(dadosApresentacao(project,ctx.findItem),{decorador:ctx.getDecorator?.(),empresa:ctx.getCompany?.(),observacao:[project.dados?.evento?.obs_entrega ? "Entrega: " + project.dados.evento.obs_entrega : "", project.dados?.evento?.obs_coleta ? "Coleta: " + project.dados.evento.obs_coleta : ""].filter(Boolean).join("\n")});
        } catch(error){ erro(mensagemDe(error)); }
        finally { botao.disabled = false; botao.textContent = 'Baixar PDF'; }
      });
    },
    titulo: reenvio ? "Reenviar pedido à Chiavari" : "Enviar pedido à Chiavari",
    sub: total ? "A equipe recebe os itens e as quantidades de cada ambiente." : "",
    confirmar: total ? (reenvio ? "Reenviar pedido" : "Enviar pedido") : null,
    corpo: total
      ? `${pedidoPreviewHtml(dadosApresentacao(project, ctx.findItem), { decorador: ctx.getDecorator?.(), empresa: ctx.getCompany?.() })}
`
      : `<p class="cpj-share-text">Adicione ao menos um móvel a um ambiente antes de enviar o pedido.</p>`,
    async onSubmit(api){
      // A condição de pagamento é escolhida na própria tela, abaixo das plantas (nov/2026).
      if(condicoes.length && !condicoes.some((c) => c.id === project.dados?.pagamento?.id)){ api.erro("Escolha a condição de pagamento na tela do projeto, abaixo das plantas."); return; }
      await salvarAgora();
      const evo = project.dados?.evento || {};
      const obsTexto = [evo.obs_entrega ? "Entrega: " + evo.obs_entrega.trim() : "", evo.obs_coleta ? "Coleta: " + evo.obs_coleta.trim() : ""].filter(Boolean).join("\n");
      const resumoNovo = await rpc("projeto_enviar_pedido", { p_id: project.id, p_observacao: obsTexto || null });
      Object.assign(project, resumoNovo);
      return true;
    },
  });
  if(!enviado) return;
  try{
    const atualizado = await carregarProjeto(project.id);
    definirAtual(atualizado, S.activeAmb);
  }catch{}
  pintarCabecalho();
  ctx.notify({ title: "Pedido enviado à Chiavari", message: `${project.noivos} · ${total} ${total === 1 ? "item" : "itens"}`, status: "done" });
}

// Muda o status de UM projeto específico (não necessariamente S.current — "Ver pedido" pode ser aberto direto da
// lista, sem passar pelo espaço de trabalho). Sincroniza S.current só se for o mesmo projeto já aberto.
async function atualizarStatus(project, status){
  try{
    Object.assign(project, await rpc("projeto_atualizar_status", { p_id: project.id, p_status: status }));
    if(S.current?.id === project.id){ Object.assign(S.current, project); pintarCabecalho(); }
    ctx.notify({ title: "Status atualizado", message: STATUS_LABEL[status], status: "done", duration: 2500 });
    return true;
  }catch(error){
    ctx.notify({ title: "Não foi possível atualizar", message: mensagemDe(error), status: "error" });
    return false;
  }
}

// "Ver pedido": mesma prévia bonita (com foto e renderizações) que já existe em "Enviar/Reenviar pedido" —
// pedido explícito do usuário pra não inventar uma segunda forma de mostrar a mesma coisa. Abre a partir da linha
// do projeto na lista, sem precisar entrar no espaço de trabalho; busca os dados na hora (carregarProjeto), já
// que a lista só guarda um resumo. Status atual/observação/aviso de "alterado depois do envio" ficam num bloco no
// topo do diálogo (staff pode mudar o status ali mesmo) — sem o resumo de texto cru que existia antes (o "Ver o
// que foi enviado" da caixa que ficava dentro do projeto); a prévia com foto já mostra isso de um jeito melhor.
function pedidoStatusHtml(project, staff){
  const alterado = project.pedido_snapshot?.ambientes && assinatura(project.pedido_snapshot.ambientes) !== assinatura(ambientesDe(project));
  return `<div class="cpj-banner is-${escapeAttr(project.status)}">
    <div class="cpj-banner-main">
      <span class="cpj-status is-${escapeAttr(project.status)}">${escapeHtml(STATUS_LABEL[project.status])}</span>
      <span>Pedido enviado em ${escapeHtml(dataHora(project.pedido_enviado_em))}${project.pedido_snapshot?.total_itens ? ` · ${project.pedido_snapshot.total_itens} ${project.pedido_snapshot.total_itens === 1 ? "item" : "itens"}` : ""}</span>
      ${staff ? `<span class="cpj-banner-status" role="group" aria-label="Mudar status do pedido">${["pedido_enviado", "em_analise", "convertido"].map((status) => `<button type="button" class="cpj-chip" aria-pressed="${project.status === status}" data-cpj-ver-status="${status}">${escapeHtml(STATUS_LABEL[status])}</button>`).join("")}</span>` : ""}
    </div>
    ${project.pedido_observacao ? `<p class="cpj-banner-obs">“${escapeHtml(project.pedido_observacao)}”</p>` : ""}
    ${alterado ? `<p class="cpj-banner-warn">O projeto foi alterado depois do envio. Abra o projeto e use “Reenviar pedido” para atualizar o que a equipe recebeu.</p>` : ""}
  </div>`;
}

// Congelamento (16/12/2026): o pedido já enviado mostra o preço de quando foi enviado (pedido_snapshot);
// item colocado depois do envio usa o preço de hoje.
function achadorEnviado(project){
  const mapa = new Map();
  (project?.pedido_snapshot?.ambientes || []).forEach((a) => (a.itens || []).forEach((i) => { if(i?.item_id && !mapa.has(String(i.item_id))) mapa.set(String(i.item_id), i); }));
  if(!mapa.size) return ctx.findItem;
  const num = (v) => v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
  return (id) => { const item = ctx.findItem(id); const g = mapa.get(String(id)); if(!item || !g) return item;
    return { ...item, rentalPrice: num(g.valor_locacao) ?? item.rentalPrice, replacementPrice: num(g.valor_reposicao) ?? item.replacementPrice }; };
}
async function fluxoVerPedido(id){
  let project;
  try{
    project = await carregarProjeto(id);
  }catch(error){
    ctx.notify({ title: "Não foi possível abrir o pedido", message: mensagemDe(error), status: "error" });
    return;
  }
  const staff = ctx.isStaff();
  await abrirModal({
    largo: true,
    titulo: project.noivos,
    confirmar: null,
    cancelar: "Fechar",
    extra: '<button type="button" class="cpj-btn cpj-btn-ghost cpj-btn-link" data-cpj-pedido-pdf>Baixar PDF</button>',
    corpo: `<div data-cpj-pedido-status>${pedidoStatusHtml(project, staff)}</div>${pedidoPreviewHtml(dadosApresentacao(project, achadorEnviado(project)), { decorador: ctx.getDecorator?.(), empresa: ctx.getCompany?.() })}`,
    onMount({ dialog, erro }){
      dialog.classList.add("cpj-order-preview");
      seletorLayoutNoModal(dialog, () => pedidoPreviewHtml(dadosApresentacao(project, achadorEnviado(project)), { decorador: ctx.getDecorator?.(), empresa: ctx.getCompany?.() }));
      dialog.querySelector('[data-cpj-pedido-pdf]')?.addEventListener('click', async (event) => {
        const botao = event.currentTarget;
        botao.disabled = true; botao.textContent = 'Preparando PDF…'; erro('');
        try{
          await imprimirPedido(dadosApresentacao(project, achadorEnviado(project)), { decorador: ctx.getDecorator?.(), empresa: ctx.getCompany?.(), observacao: project.pedido_observacao || '' });
        }catch(error){ erro(mensagemDe(error)); }
        finally{ botao.disabled = false; botao.textContent = 'Baixar PDF'; }
      });
      if(!staff) return;
      const status = dialog.querySelector('[data-cpj-pedido-status]');
      status.addEventListener('click', async (event) => {
        const botao = event.target.closest('[data-cpj-ver-status]');
        if(!botao || botao.dataset.cpjVerStatus === project.status) return;
        const grupo = botao.closest('.cpj-banner-status');
        grupo?.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        const ok = await atualizarStatus(project, botao.dataset.cpjVerStatus);
        if(ok){
          status.innerHTML = pedidoStatusHtml(project, staff);
          const entrada = S.list.find((item) => item.id === project.id);
          if(entrada) entrada.status = project.status;
          pintarLista();
        }else{
          grupo?.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        }
      });
    },
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Editar dados do evento / excluir / abrir
async function fluxoEditarInfo(){
  const project = S.current;
  const feito = await abrirModal({
    titulo: "Dados do evento", confirmar: "Salvar",
    corpo: camposEventoHtml(project.dados?.evento || {}, project),
    async onSubmit(api){
      const { noivos, data, local, evento } = lerCamposEvento(api.form, project.dados?.evento || {});
      project.noivos = noivos; project.data_evento = data; project.local_evento = local;
      project.dados.evento = evento;
      return true;
    },
  });
  if(!feito) return;
  marcarSujo(); pintarCabecalho(); pintarDock();
}

async function fluxoExcluirProjeto(id, noivos){
  const ok = await abrirModal({
    titulo: "Excluir projeto?", sub: `“${noivos}” será apagado, com os ambientes e as renderizações salvas. Isso não pode ser desfeito.`,
    confirmar: "Excluir projeto", perigo: true, corpo: "",
  });
  if(!ok) return;
  try{
    // Apaga as renderizações do Storage ANTES de excluir a linha: a política de remoção só vale enquanto o projeto existe.
    try{
      const empresaId = ctx.getSession().empresa_id;
      for(const nome of ["renders", "casal", "cenas"]){
        const pasta = `${empresaId}/${id}/${nome}`;
        const { data } = await arquivosProjeto().list(pasta, { limit: 500 });
        if(data?.length) await arquivosProjeto().remove(data.map((arquivo) => `${pasta}/${arquivo.name}`));
      }
    }catch{}
    await rpc("projeto_excluir", { p_id: id });
    if(S.current?.id === id){ S.current = null; S.activeAmb = null; gravarAtivo(); pintarDock(); atualizarBotoes(); }
    S.list = S.list.filter((p) => p.id !== id);
    pintarLista();
    ctx.notify({ title: "Projeto excluído", message: noivos, status: "done", duration: 2500 });
  }catch(error){
    ctx.notify({ title: "Não foi possível excluir", message: mensagemDe(error), status: "error" });
  }
}

async function abrirProjeto(id){
  try{
    await salvarAgora();
    if(S.save==='error') return;
    const project = await carregarProjeto(id);
    definirAtual(project, S.current?.id === id ? S.activeAmb : lerAtivo()?.id === id ? lerAtivo().amb : null);
    S.view = "work";
    pintarTela();
  }catch(error){
    ctx.notify({ title: "Não foi possível abrir o projeto", message: mensagemDe(error), status: "error" });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Telas do overlay
const ICONE = {
  historico: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v4h4"/><path d="M12 7v5l3 2"/></svg>`,
  pin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.5h3l1.5-2.5h7L17 8.5h3v10H4z"/><circle cx="12" cy="13" r="3.4"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/></svg>`,
  layers: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>`,
  planta: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><path d="M3.5 14h7v6.5M14 3.5v6.5h6.5"/></svg>`,
};

// ---------------------------------------------------------------------------------------------------------------
// Histórico do projeto (out/2026): cada salvamento é comparado com o anterior no banco (gatilho projeto_hist_gatilho)
// e cada mudança vira uma linha — itens, quantidades, ambientes, imagens, observações, dados do evento, plantas, link,
// pedido e status — com quem fez e quando. Mudanças seguidas do mesmo item pela mesma pessoa viram uma linha só.
const HIST_FILTROS = [["", "Tudo"], ["item", "Itens"], ["ambiente", "Ambientes"], ["imagem", "Imagens"], ["evento", "Evento e pedido"]];
const histGrupo = (tipo) => ({ item: "item", ordem: "item", ambiente: "ambiente", ambiente_nome: "ambiente", notas: "ambiente", imagem: "imagem", planta: "imagem", foto: "imagem" }[tipo] || "evento");
async function pintarHistorico(host){
  const projeto = S.current;
  host.innerHTML = `<div class="cpj-amb-head"><div><h3>Histórico</h3><p>Todas as alterações feitas neste projeto, com quem fez e quando.</p></div></div><p class="cpj-hist-carregando">Carregando…</p>`;
  try{ await salvarAgora(); }catch{}
  let linhas;
  try{ linhas = await rpc("projeto_historico", { p_id: projeto.id }); }
  catch(error){
    if(S.current !== projeto || S.workTab !== "historico") return;
    host.querySelector(".cpj-hist-carregando").textContent = "Não foi possível carregar o histórico: " + mensagemDe(error);
    return;
  }
  if(S.current !== projeto || S.workTab !== "historico") return;
  S.historico = Array.isArray(linhas) ? linhas : [];
  S.historicoFiltro = S.historicoFiltro || "";
  desenharHistorico(host);
}
function desenharHistorico(host){
  const todas = S.historico || [];
  const lista = S.historicoFiltro ? todas.filter((h) => histGrupo(h.tipo) === S.historicoFiltro) : todas;
  const fuso = { timeZone: "America/Sao_Paulo" };
  const dia = (d) => new Date(d).toLocaleDateString("en-CA", fuso);
  const hoje = dia(Date.now()), ontem = dia(Date.now() - 86400000);
  const nomeDia = (d) => d === hoje ? "Hoje" : d === ontem ? "Ontem" : new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const grupos = new Map();
  lista.forEach((h) => { const d = dia(h.quando); if(!grupos.has(d)) grupos.set(d, []); grupos.get(d).push(h); });
  // Foto de quem fez (nov/2026): decorador = foto do catálogo; equipe = avatar da conta (avatares/<empresa>/<usuário>.jpg). Sem foto, iniciais.
  const fotoAutor = (h) => {
    if(h.foto) return h.foto;
    if(h.autor_tipo !== "equipe" || !h.autor_usuario) return "";
    try { return ctx.supabase.storage.from("avatares").getPublicUrl(`${ctx.getSession().empresa_id}/${h.autor_usuario}.jpg`).data?.publicUrl || ""; } catch(_) { return ""; }
  };
  const quem = (h) => {
    const nome = h.autor || "Sistema", url = fotoAutor(h);
    const ini = nome.trim().split(/\s+/).slice(0, 2).map((x) => x[0] || "").join("").toUpperCase();
    return `<span class="cpj-hist-autor is-${escapeHtml(h.autor_tipo)}"><span class="cpj-hist-foto" aria-hidden="true"><span>${escapeHtml(ini)}</span>${url ? `<img src="${escapeAttr(url)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</span>${escapeHtml(nome)}${h.autor_tipo === "decorador" ? " · decorador" : h.autor_tipo === "equipe" ? " · equipe" : ""}</span>`;
  };
  host.innerHTML = `<div class="cpj-amb-head"><div><h3>Histórico</h3><p>Todas as alterações feitas neste projeto, com quem fez e quando.</p></div></div>
    <div class="cpj-hist-filtros" role="group" aria-label="Filtrar o histórico">${HIST_FILTROS.map(([v, t]) => `<button type="button" class="cpj-hist-filtro${S.historicoFiltro === v ? " is-active" : ""}" data-cpj-hist-filtro="${v}" aria-pressed="${S.historicoFiltro === v}">${t}</button>`).join("")}</div>
    ${lista.length ? [...grupos].map(([d, hs]) => `<section class="cpj-hist-dia"><h4>${escapeHtml(nomeDia(d))}</h4><ol>${hs.map((h) =>
      `<li class="cpj-hist-linha is-${escapeHtml(histGrupo(h.tipo))}"><time datetime="${escapeHtml(h.quando)}">${new Date(h.quando).toLocaleTimeString("pt-BR", { ...fuso, hour: "2-digit", minute: "2-digit" })}</time><span class="cpj-hist-ponto" aria-hidden="true"></span><div><p>${escapeHtml(h.descricao)}</p>${quem(h)}</div></li>`).join("")}</ol></section>`).join("")
      : `<p class="cpj-hist-vazio">${todas.length ? "Nada com esse filtro." : "Nenhuma alteração registrada ainda. A partir de agora, tudo o que mudar neste projeto aparece aqui."}</p>`}`;
  host.querySelectorAll("[data-cpj-hist-filtro]").forEach((b) => b.addEventListener("click", () => { S.historicoFiltro = b.dataset.cpjHistFiltro; desenharHistorico(host); }));
}

function pintarTela(){
  const root = $("catalogProjetos");
  if(!root || !S.open) return;
  if(S.view !== "work" || !(S.workTab === "plantas" || (S.workTab === "geral" && plantaInline() && plantasDe().length))) limparPlantaListeners(); // saindo do espaço de trabalho/da aba Plantas — não deixa o listener de resize vazando
  if(S.view === "work" && S.current){
    root.innerHTML = `<div class="cpj-wrap cpj-work cpj-work-comercial${ctx.pedidoComercial ? "" : " cpj-work-projeto"}">
      <header class="cpj-work-head" data-cpj-head></header>
      <div class="cpj-work-body">
        <nav class="cpj-amb-nav" data-cpj-nav aria-label="Ambientes"></nav>
        <section class="cpj-amb-panel" data-cpj-panel></section>
      </div>
    </div>`;
    pintarCabecalho(); pintarNavegacao(); pintarPainel();
  }else{
    S.view = "list";
    root.innerHTML = `<div class="cpj-wrap cpj-listing" data-cpj-lista></div>`;
    pintarLista();
    if(!S.listLoaded) carregarLista().then(() => { if(S.open && S.view === "list") pintarLista(); });
  }
}

// Lista de pedidos (nov/2026, pedido do usuário): título "Pedidos" e tabela no formato da Central de Pedidos.
function dataCurta(v){ const d = v ? parseData(v) : null; return d && !isNaN(d) ? d.toLocaleDateString("pt-BR") : "—"; }
function linhaProjeto(p){
  const staff = ctx.isStaff();
  const passado = diasAte(p.data_evento) < 0;
  const ev = p.evento || {};
  const ini = String(p.noivos || "?").trim().split(/\s+/).slice(0, 2).map((x) => x[0] || "").join("").toUpperCase();
  const status = p.status === "rascunho"
    ? `<span class="cpj-status is-${escapeAttr(p.status)}">${escapeHtml(STATUS_LABEL[p.status] || p.status)}</span>`
    : `<button type="button" class="cpj-status is-${escapeAttr(p.status)}" data-cpj-ver-pedido="${escapeAttr(p.id)}" title="Ver o pedido enviado">${escapeHtml(STATUS_LABEL[p.status] || p.status)}</button>`;
  return `<tr class="cpj-ped-linha${passado ? " is-past" : ""}" data-cpj-open="${escapeAttr(p.id)}" tabindex="0" role="button" aria-label="Abrir pedido ${escapeAttr(p.noivos)}">
    <td><div class="cpj-ped-evento"><span class="cpj-ped-foto">${p.foto_casal_url ? `<img src="${escapeAttr(otimizarFoto(p.foto_casal_url, 120))}" alt="" loading="lazy">` : `<span>${escapeHtml(ini)}</span>`}</span>
      <span class="cpj-ped-txt"><strong>${escapeHtml(p.noivos)}</strong><small>${ev.tipo ? escapeHtml(ev.tipo) + " · " : ""}${p.ambientes} ${p.ambientes === 1 ? "ambiente" : "ambientes"} · ${p.itens} ${p.itens === 1 ? "item" : "itens"}${p.renders ? ` · ${p.renders} ${p.renders === 1 ? "imagem" : "imagens"}` : ""}</small></span></div></td>
    ${staff ? `<td class="cpj-ped-dono">${p.dono === "Equipe" ? "Equipe" : escapeHtml(p.dono || "—")}</td>` : ""}
    <td class="cpj-ped-local">${escapeHtml(p.local_evento || "—")}</td>
    <td class="cpj-ped-data">${dataCurta(p.data_evento)}<small>${escapeHtml(contagemRegressiva(p.data_evento))}</small></td>
    <td class="cpj-ped-data">${dataCurta(ev.data_entrega)}</td>
    <td class="cpj-ped-data">${dataCurta(ev.data_coleta)}</td>
    <td>${status}</td>
    <td class="cpj-ped-acoes"><button type="button" class="cpj-icon-btn" data-cpj-delete="${escapeAttr(p.id)}" data-noivos="${escapeAttr(p.noivos)}" aria-label="Excluir pedido" title="Excluir pedido">${ICONE.trash}</button></td>
  </tr>`;
}

function pintarLista(){
  const host = document.querySelector("[data-cpj-lista]");
  if(!host) return;
  const staff = ctx.isStaff();
  let projetos = S.list.slice();
  if(staff && S.filter === "pedidos") projetos = projetos.filter((p) => p.status !== "rascunho");
  const hoje = projetos.filter((p) => diasAte(p.data_evento) >= 0).sort((a, b) => String(a.data_evento).localeCompare(String(b.data_evento)));
  const passados = projetos.filter((p) => diasAte(p.data_evento) < 0).sort((a, b) => String(b.data_evento).localeCompare(String(a.data_evento)));
  const pedidos = S.list.filter((p) => p.status !== "rascunho").length;
  const cols = staff ? 8 : 7;
  const cab = `<tr><th>Evento</th>${staff ? "<th>Decorador</th>" : ""}<th>Local</th><th>Data do evento</th><th>Entrega</th><th>Coleta</th><th>Situação</th><th>Ações</th></tr>`;
  host.innerHTML = `${ctx.renderAberturaPedidos?.({projetos,proximos:hoje,rotulos:STATUS_LABEL,carregado:S.listLoaded,erro:S.listError}) || ""}<header class="cpj-head cpj-ped-head">
      ${staff ? `<nav class="cpj-ped-abas el-tabs" role="tablist" aria-label="Filtrar pedidos"><button type="button" role="tab" aria-selected="${S.filter !== "pedidos"}" data-cpj-filter="todos">Todos</button><button type="button" role="tab" aria-selected="${S.filter === "pedidos"}" data-cpj-filter="pedidos">Pedidos recebidos${pedidos ? `<b class="cpj-ped-bolinha">${pedidos}</b>` : ""}</button></nav>` : "<span></span>"}
      <div class="cpj-work-actions"><button type="button" class="cpj-btn cpj-btn-primary" data-cpj="novo">＋ Novo pedido</button></div>
    </header>
    ${!S.listLoaded ? `<p class="cpj-empty">Carregando pedidos…</p>`
      : S.listError ? `<p class="cpj-empty">${escapeHtml(S.listError)} <button type="button" class="cpj-btn cpj-btn-link" data-cpj="recarregar">Tentar novamente</button></p>`
      : !projetos.length ? `<div class="cpj-empty cpj-empty-big">${ICONE.layers}<strong>${S.filter === "pedidos" ? "Nenhum pedido recebido ainda" : "Nenhum pedido ainda"}</strong><span>${S.filter === "pedidos" ? "Quando um decorador enviar um pedido, ele aparece aqui." : "Crie o primeiro: informe o evento, escolha os ambientes e comece a adicionar os móveis."}</span>${S.filter === "pedidos" ? "" : `<button type="button" class="cpj-btn cpj-btn-primary" data-cpj="novo">＋ Novo pedido</button>`}</div>`
      : `<div class="cpj-ped-wrap"><table class="cpj-ped-tabela"><thead>${cab}</thead><tbody>${hoje.map(linhaProjeto).join("")}${passados.length ? `<tr class="cpj-ped-sep"><td colspan="${cols}">Eventos já realizados</td></tr>${passados.map(linhaProjeto).join("")}` : ""}</tbody></table></div>`}${S.listLoaded && !S.listError ? ctx.renderInspiracoesPedidos?.() || "" : ""}`;
}

// Dados do evento direto na tela do projeto (nov/2026, pedido do usuário: sem a janela "Dados do evento"). Mesmos
// campos e mesmas regras da janela (camposEventoHtml/lerCamposEvento): mudou um campo, salva sozinho.
function dadosEventoSiteHtml(p){
  const ev = p.dados?.evento || {}, v = x => escapeAttr(String(x || ""));
  const coordenadas = ev.lat != null && ev.lng != null && Number.isFinite(Number(ev.lat)) && Number.isFinite(Number(ev.lng)) && Math.abs(Number(ev.lat)) <= 90 && Math.abs(Number(ev.lng)) <= 180;
  const destino = coordenadas ? `${Number(ev.lat)},${Number(ev.lng)}` : String(ev.endereco || p.local_evento || "").trim();
  const consulta = encodeURIComponent(destino);
  const campo = (nome,rotulo,tipo,valor,limite="") => `<label class="cpj-site-campo"><span>${rotulo}</span><input type="${tipo}" name="${nome}" value="${v(valor)}" ${limite}></label>`;
  return `<div class="cpj-work-datas cpj-site-dados" data-cpj-wd-form role="group" aria-label="Dados do evento">
    <section class="cpj-site-painel cpj-site-evento" aria-label="O evento">
      <header class="cpj-site-painel-titulo"><span aria-hidden="true">01</span><div><h3>O evento</h3><p>Uma boa experiência começa pelos detalhes.</p></div></header>
      ${nomeEditavelHtml(p,"evento")}
      <div class="cpj-site-logistica"><fieldset><legend>Entrega</legend><div>${campo("ev_data_entrega","Data","date",ev.data_entrega,`max="${v(String(p.data_evento || "").slice(0,10))}"`)}${campo("ev_hora_entrega","Horário","time",String(ev.hora_entrega || "").slice(0,5))}</div></fieldset>
      <fieldset><legend>Coleta</legend><div>${campo("ev_data_coleta","Data","date",ev.data_coleta,`min="${v(String(ev.data_fim || p.data_evento || "").slice(0,10))}"`)}${campo("ev_hora_coleta","Horário","time",String(ev.hora_coleta || "").slice(0,5))}</div></fieldset></div>
      ${observacoesNaListaHtml()}
    </section>
    <section class="cpj-site-painel cpj-site-cenario" aria-label="O cenário">
      <header class="cpj-site-painel-titulo cpj-site-cenario-titulo"><span aria-hidden="true">02</span><div><h3>O cenário</h3><p>Onde vamos transformar este projeto em realidade.</p></div><div class="cpj-site-tipo">${nomeEditavelHtml(p,"tipo")}</div></header>
      <div class="cpj-site-local-busca"><label class="cpj-site-campo"><span>Local do evento</span><input name="local" required maxlength="160" value="${v(p.local_evento)}" placeholder="Busque o local do evento" aria-label="Local do evento (buscar no cadastro de locais)" autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list"></label><ul class="cpj-wd-sugestoes" role="listbox" hidden></ul></div>
      <div class="cpj-site-endereco"><span>Endereço do evento</span><p>${escapeHtml(ev.endereco || "Selecione um local cadastrado para consultar o endereço.")}</p></div>
      ${localInfoHtml(ev)}
      <div class="cpj-local-mapa">${destino ? `<iframe title="Mapa do local do evento" src="https://www.google.com/maps?q=${consulta}&amp;z=15&amp;output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe><a href="https://www.google.com/maps/search/?api=1&amp;query=${consulta}" target="_blank" rel="noopener noreferrer">Abrir no Google Maps ↗</a>` : '<p>Escolha o local do evento para visualizar o mapa.</p>'}</div>
    </section>
  </div>`;
}
function datasCabecalhoHtml(p){
  if(ctx.pedidoComercial) return "";
  if(ctx.cabecalhoCompacto) return dadosEventoSiteHtml(p);
  const ev = (p.dados && p.dados.evento) || {};
  const v = (x) => escapeAttr(String(x || ""));
  const noivos = p.noivos && p.noivos !== nomePadraoProjeto("", ev, p.local_evento) ? p.noivos : "";
  const campo = (rotulo, html, cls = "") => `<label class="${cls}"><small>${rotulo}</small>${html}</label>`;
  const periodo = Boolean(ev.data_fim) || S.wdPeriodo === p.id;
  return `<div class="cpj-work-datas" role="group" aria-label="Dados do evento" data-cpj-wd-form>
      <div class="cpj-wd-card cpj-wd-local"><span class="cpj-wd-tit">Local</span>
        <div class="cpj-wd-local-linha"><label><input name="local" required maxlength="160" value="${v(p.local_evento)}" placeholder="Digite o nome do local" aria-label="Local do evento (buscar no cadastro de locais)" autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list"></label>${ev.endereco ? `<p class="cpj-wd-endereco">${escapeHtml(ev.endereco)}</p>` : ""}</div>
        ${localInfoHtml(ev)}
        <ul class="cpj-wd-sugestoes" role="listbox" hidden></ul></div>
      ${ctx.cabecalhoCompacto ? "" : `<div class="cpj-wd-card cpj-wd-data${periodo ? " is-periodo" : ""}"><span class="cpj-wd-tit">Evento<span class="cpj-wd-modo" role="group" aria-label="Duração"><button type="button" data-cpj-wd-modo="um" class="${periodo ? "" : "is-ativo"}">Um dia</button><button type="button" data-cpj-wd-modo="varios" class="${periodo ? "is-ativo" : ""}">Vários dias</button></span></span>
        ${campo(periodo ? "Primeiro dia" : "Data", `<input type="date" name="data" required value="${v(String(p.data_evento || "").slice(0, 10))}">`)}
        ${campo("Até", `<input type="date" name="ev_data_fim" value="${v(ev.data_fim)}" min="${v(String(p.data_evento || "").slice(0, 10))}">`, "cpj-wd-ate")}</div>`}
      <div class="cpj-wd-card"><span class="cpj-wd-tit">Entrega</span>
        ${campo("Data", `<input type="date" name="ev_data_entrega" value="${v(ev.data_entrega)}" max="${v(String(p.data_evento || "").slice(0, 10))}">`)}
        ${campo("Horário", `<input type="time" name="ev_hora_entrega" value="${v(String(ev.hora_entrega || "").slice(0, 5))}">`)}</div>
      <div class="cpj-wd-card"><span class="cpj-wd-tit">Coleta</span>
        ${campo("Data", `<input type="date" name="ev_data_coleta" value="${v(ev.data_coleta)}" min="${v(String(ev.data_fim || p.data_evento || "").slice(0, 10))}">`)}
        ${campo("Horário", `<input type="time" name="ev_hora_coleta" value="${v(String(ev.hora_coleta || "").slice(0, 5))}">`)}</div>
    </div>`;
}
// O que sabemos do local escolhido (do Cadastro de Locais): endereço, tipo, distância do galpão, referência e as
// observações (baldeação, escada…) em pílulas, como nos dados do pedido.
function localInfoHtml(ev){
  const i = ev.local_info || {};
  const meta = [i.tipo, i.distancia ? `${i.distancia} do galpão` : "", i.referencia ? `Ref.: ${i.referencia}` : ""].filter(Boolean);
  if(!meta.length && !(i.observacoes || []).length) return "";
  return `<div class="cpj-wd-local-info">
    ${meta.length ? `<p class="cpj-wd-local-meta">${meta.map(escapeHtml).join(" · ")}</p>` : ""}
    ${(i.observacoes || []).length ? `<div class="cpj-wd-local-tags">${i.observacoes.map((o) => `<span>${escapeHtml(o)}</span>`).join("")}</div>` : ""}
  </div>`;
}
// Local do evento só do Cadastro de Locais (igual ao pedido): digitar busca, escolher grava nome, endereço e coordenadas.
function ligarBuscaLocal(grupo, input){
  const lista = grupo.querySelector(".cpj-wd-sugestoes");
  if(!input || !lista) return;
  let achados = [], timer = 0, ordem = 0, escolhendo = false;
  const fechar = () => { lista.hidden = true; input.setAttribute("aria-expanded", "false"); };
  const desenhar = (txt) => {
    lista.innerHTML = achados.length
      ? achados.map((l, i) => `<li role="option" data-i="${i}"><strong>${escapeHtml(l.nome)}</strong>${l.endereco ? `<small>${escapeHtml(l.endereco)}</small>` : ""}</li>`).join("")
      : `<li class="is-vazio">${escapeHtml(txt)}</li>`;
    lista.hidden = false; input.setAttribute("aria-expanded", "true");
  };
  const escolher = (l) => {
    const p = S.current; if(!p || !l) return;
    escolhendo = true;
    p.local_evento = l.nome;
    p.dados = p.dados || {};
    const ev = p.dados.evento = { ...(p.dados.evento || {}) };
    ev.local_id = l.id; if(l.endereco) ev.endereco = l.endereco; else delete ev.endereco;
    if(l.lat != null && l.lng != null){ ev.lat = Number(l.lat); ev.lng = Number(l.lng); } else { delete ev.lat; delete ev.lng; }
    delete ev.place_id;
    const info = { tipo: l.tipo || "", distancia: l.distancia || "", referencia: l.referencia || "", observacoes: Array.isArray(l.observacoes) ? l.observacoes.filter(Boolean) : [] };
    if(info.tipo || info.distancia || info.referencia || info.observacoes.length) ev.local_info = info; else delete ev.local_info;
    p.noivos = nomePadraoProjeto(grupo.closest('[data-cpj-head]')?.querySelector('input[name="noivos"]')?.value ?? p.noivos ?? "", ev, l.nome);
    fechar(); marcarSujo(); pintarCabecalho(); pintarDock();
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const t = input.value.trim();
    if(t.length < 2){ achados = []; fechar(); return; }
    timer = setTimeout(async () => {
      const n = ++ordem;
      try{ achados = await rpc("projeto_locais_buscar", { p_termo: t }) || []; }
      catch(erro){ achados = []; }
      if(n === ordem) desenhar("Nenhum local encontrado no cadastro.");
    }, 250);
  });
  input.addEventListener("keydown", (event) => {
    if(event.key === "Enter"){ event.preventDefault(); if(achados[0] && !lista.hidden) escolher(achados[0]); }
    else if(event.key === "Escape"){ input.value = S.current?.local_evento || ""; fechar(); }
  });
  lista.addEventListener("mousedown", (event) => { const li = event.target.closest("[data-i]"); if(li){ event.preventDefault(); escolher(achados[Number(li.dataset.i)]); } });
  input.addEventListener("blur", () => setTimeout(() => {
    if(escolhendo || !S.current) return;
    if(input.value.trim() !== (S.current.local_evento || "")){
      input.value = S.current.local_evento || "";
      ctx.notify({ title: "Local não alterado", message: "Escolha um local da lista do cadastro de locais.", status: "error" });
    }
    fechar();
  }, 150));
}
// Linha do nome do projeto (nov/2026): "Casamento  Ana e Bruno" — o tipo do evento e o nome dos noivos são campos
// editáveis ali mesmo (substituíram o card "Evento" com Tipo/Noivos).
function nomeEditavelHtml(p, parte=""){
  const ev = (p.dados && p.dados.evento) || {};
  const noivos = p.noivos && p.noivos !== nomePadraoProjeto("", ev, p.local_evento) ? p.noivos : "";
  const campo = (rotulo, input) => ctx.cabecalhoCompacto ? `<label class="cpj-nome-campo"><span>${rotulo}</span>${input}</label>` : input;
  const nome = campo("Nome dos noivos (opcional)", `<input name="noivos" maxlength="120" value="${escapeAttr(noivos)}" placeholder="Nome dos noivos" aria-label="Nome dos noivos (opcional)" size="${Math.max(8, (noivos || "Nome dos noivos").length)}">`);
  if(ctx.cabecalhoCompacto && !parte) return "";
  return `<div class="cpj-work-nome">
    ${ctx.cabecalhoCompacto && parte === "evento" ? nome : ""}
    ${parte !== "evento" ? campo("Tipo de evento", `<input name="ev_tipo" list="cpjTiposEventoTela" maxlength="80" value="${escapeAttr(ev.tipo || "")}" placeholder="Tipo do evento" aria-label="Tipo do evento" autocomplete="off" size="${Math.max(6, (ev.tipo || "Tipo do evento").length)}">`) : ""}
    ${ctx.cabecalhoCompacto ? (parte === "evento" ? `<div class="cpj-nome-datas"><div class="cpj-nome-data-titulo"><span>Data do evento</span><span class="cpj-wd-modo" role="group" aria-label="Duração"><button type="button" data-cpj-wd-modo="um" class="${ev.data_fim || S.wdPeriodo === p.id ? "" : "is-ativo"}">Um dia</button><button type="button" data-cpj-wd-modo="varios" class="${ev.data_fim || S.wdPeriodo === p.id ? "is-ativo" : ""}">Vários dias</button></span></div><div class="cpj-nome-datas-campos">${campo(ev.data_fim || S.wdPeriodo === p.id ? "Primeiro dia" : "Data", `<input type="date" name="data" required aria-label="Data do evento" value="${escapeAttr(String(p.data_evento || "").slice(0,10))}">`)}${ev.data_fim || S.wdPeriodo === p.id ? campo("Até", `<input type="date" name="ev_data_fim" aria-label="Último dia do evento" value="${escapeAttr(ev.data_fim || "")}" min="${escapeAttr(String(p.data_evento || "").slice(0,10))}">`) : ""}</div></div>` : "") : nome}
    ${parte !== "evento" ? `<datalist id="cpjTiposEventoTela">${TIPOS_EVENTO.map((t) => `<option value="${escapeAttr(t)}">`).join("")}</datalist>` : ""}
  </div>`;
}
function ligarDatasCabecalho(host){
  const grupo = host.querySelector("[data-cpj-wd-form]");
  if(!grupo) return;
  const elements = {};
  grupo.querySelectorAll("input[name]").forEach((i) => { elements[i.name] = i; });
  host.querySelectorAll(".cpj-work-nome input[name]").forEach((i) => {
    elements[i.name] = i;
    i.addEventListener("input", () => { i.size = Math.max(i.name === "ev_tipo" ? 6 : 8, (i.value || i.placeholder).length); });
    if(!grupo.contains(i)) i.addEventListener("change", () => grupo.dispatchEvent(new CustomEvent("cpj-campo", { detail: i })));
  });
  const aoModo = (event) => {
    const b = event.target.closest("[data-cpj-wd-modo]"); if(!b || !S.current) return;
    if(b.dataset.cpjWdModo === "varios"){ S.wdPeriodo = S.current.id; pintarCabecalho(); host.querySelector('input[name="ev_data_fim"]')?.focus(); return; }
    S.wdPeriodo = null;
    if(elements.ev_data_fim?.value){ elements.ev_data_fim.value = ""; elements.ev_data_fim.dispatchEvent(new Event("change", { bubbles: true })); }
    pintarCabecalho();
  };
  grupo.addEventListener("click", aoModo);
  host.querySelectorAll(".cpj-work-nome").forEach(nome=>{if(!grupo.contains(nome)) nome.addEventListener("click",aoModo);});
  ligarBuscaLocal(grupo, elements.local);
  const aoMudar = (alvo) => {
    if(!alvo.matches("input[name]") || alvo.name === "local") return;
    const p = S.current; if(!p) return;
    let r;
    try{ r = lerCamposEvento({ elements }, p.dados?.evento || {}); }
    catch(erro){ ctx.notify({ title: "Não alterado", message: mensagemDe(erro), status: "error" }); pintarCabecalho(); return; }
    p.noivos = r.noivos; p.data_evento = r.data; p.local_evento = r.local;
    p.dados = p.dados || {}; p.dados.evento = r.evento;
    // Sem redesenhar o cabeçalho (o cursor continua onde a pessoa está): só o nome e os limites das datas.
    const h2 = host.querySelector(".cpj-work-title h2"); if(h2) h2.textContent = p.noivos;
    const ev = r.evento;
    if(elements.ev_data_fim) elements.ev_data_fim.min = r.data;
    if(elements.ev_data_entrega) elements.ev_data_entrega.max = r.data;
    if(elements.ev_data_coleta) elements.ev_data_coleta.min = ev.data_fim || r.data;
    if(!ev.data_fim && elements.ev_data_fim) elements.ev_data_fim.value = "";
    marcarSujo(); pintarDock();
  };
  grupo.addEventListener("change", (event) => aoMudar(event.target));
  grupo.addEventListener("cpj-campo", (event) => aoMudar(event.detail));
}

// Número do pedido gerado a partir deste projeto (vermelho, como na Central de Pedidos), ao lado do Histórico.
async function carregarNumeroPedido(host, p){
  if(ctx.pedidoComercial || !p?.id || p.status === "rascunho") return;
  S.numPedido = S.numPedido || {};
  if(!(p.id in S.numPedido)){
    S.numPedido[p.id] = "";
    try{ S.numPedido[p.id] = (await rpc("projeto_numero_pedido", { p_id: p.id })) || ""; }catch{ S.numPedido[p.id] = ""; }
  }
  const el = host.querySelector("[data-cpj-num-pedido]");
  if(el && S.numPedido[p.id]){ el.textContent = S.numPedido[p.id]; el.title = "Pedido " + S.numPedido[p.id]; el.hidden = false; }
}
function pintarCabecalho(){
  const host = document.querySelector("[data-cpj-head]");
  const p = S.current;
  if(!host || !p) return;
  host.innerHTML = `
    <div class="cpj-work-id">
      <div class="cpj-avatar-wrap">
        <label class="cpj-avatar${fotoCasalDe(p) ? " has-photo" : ""}" title="${fotoCasalDe(p) ? "Trocar a foto dos noivos" : "Adicionar a foto dos noivos"}">
          ${fotoCasalDe(p) ? `<img src="${escapeAttr(otimizarFoto(fotoCasalDe(p), 260))}" alt="Foto dos noivos">` : `<span>${ICONE.camera}<small>Foto dos noivos</small></span>`}
          <input type="file" accept="image/jpeg,image/png,image/webp" data-cpj-foto-input hidden>
        </label>
        ${fotoCasalDe(p) ? `<button type="button" class="cpj-avatar-x" data-cpj="foto-remover" aria-label="Remover a foto dos noivos" title="Remover foto">×</button>` : ""}
      </div>
      <div class="cpj-work-title">
        <div class="cpj-work-title-row">
          ${ctx.pedidoComercial ? `<h2>${escapeHtml(p.noivos)}</h2>` : nomeEditavelHtml(p)}
          ${p.status === "rascunho" ? "" : `<button type="button" class="cpj-status is-${escapeAttr(p.status)}" data-cpj-ver-pedido="${escapeAttr(p.id)}" title="Ver o pedido enviado">${escapeHtml(STATUS_LABEL[p.status] || p.status)}</button>`}
        </div>
        ${ctx.pedidoComercial ? `<p>${escapeHtml(dataLonga(p.data_evento))} · ${escapeHtml(p.local_evento)} <button type="button" class="cpj-btn cpj-btn-link" data-cpj="editar-info">Editar</button></p>` : ""}
      </div>
    </div>
    ${datasCabecalhoHtml(p)}
    <div class="cpj-work-actions">
      <span class="cpj-save-state" data-cpj-save-state aria-live="polite"></span>
      ${ctx.pedidoComercial ? "" : `<span class="cpj-num-pedido" data-cpj-num-pedido${S.numPedido?.[p.id] ? "" : " hidden"}>${escapeHtml(S.numPedido?.[p.id] || "")}</span>`}
      ${ctx.pedidoComercial ? "" : `<button type="button" class="cpj-btn cpj-btn-ghost cpj-btn-historico" data-cpj-worktab="historico">${ICONE.historico}<span>Histórico</span></button>`}
    </div>`;
  if(ctx.cabecalhoCompacto){
    const titulo = host.querySelector(".cpj-site-evento .cpj-site-painel-titulo");
    const identidade = host.querySelector(".cpj-work-id");
    const foto = identidade?.querySelector(".cpj-avatar-wrap"), status = identidade?.querySelector(".cpj-status");
    if(foto) host.querySelector(".cpj-site-evento > .cpj-work-nome")?.prepend(foto);
    if(status) titulo?.append(status);
    const acoes = host.querySelector(".cpj-work-actions");
    if(acoes) titulo?.append(acoes);
    identidade?.remove();
  }
  pintarEstadoSalvo();
  ligarDatasCabecalho(host);
  if(ctx.cabecalhoCompacto) ligarObservacoesLista(host);
  carregarNumeroPedido(host, p);
}

// Assinatura do que está no projeto vs. no que foi enviado — só pra avisar "você mudou depois de enviar" (usada
// por pedidoStatusHtml, dentro do diálogo "Ver pedido" — ver função mais acima, perto de fluxoEnviarPedido).
const assinatura = (ambientes) => JSON.stringify((ambientes || []).map((amb) => [amb.nome ?? amb.ambiente, (amb.itens || []).map((i) => [String(i.item_id), Number(i.quantidade) || 1])]));

// Pedido comercial (out/2026, pedido do usuário): sem as abas Geral/ambientes — tudo fica na Lista Completa (itens,
// renderizações, renomear/excluir ambiente). Os botões ficam na linha do título, ao lado do decorador solicitante.
function botoesPedidoComercial(){
  // O Catálogo virou uma etapa da barra do pedido (logo depois de Dados do pedido) — sem botão aqui (out/2026). F2 continua.
  // ＋ Ambiente fica ao lado do decorador solicitante (nov/2026, ver cpj-geral-esq).
  return `<button type="button" class="cpj-btn cpj-btn-ghost" data-cpj="sublocacao">Subloca&#231;&#227;o</button>`
    + (ambientesDe().length ? `<button type="button" class="cpj-btn cpj-btn-ghost" data-cpj="add-componente">＋ Componente</button><button type="button" class="cpj-btn cpj-btn-ghost" data-cpj="add-servico">＋ Serviço</button>` : "")
    + botaoRenderizarProjetoHtml();
}

// Projeto do decorador/equipe (nov/2026, pedido do usuário): mesma tela da "Ambientes e lista" do pedido comercial —
// sem a coluna de abas; Plantas e Histórico viram botões na linha do título.
function botoesProjeto(){
  return botaoRenderizarProjetoHtml();
}
function pintarNavegacao(){
  const host = document.querySelector("[data-cpj-nav]");
  if(!host || !S.current) return;
  if(true){
    host.innerHTML = ""; host.hidden = true;
    const botoes = document.querySelector(".cpj-geral-botoes");
    if(botoes) botoes.innerHTML = ctx.pedidoComercial ? botoesPedidoComercial() : botoesProjeto();
    return;
  }
  host.innerHTML = `<button type="button" class="cpj-amb-tab${S.workTab === "geral" ? " is-active" : ""}" data-cpj-worktab="geral">Geral</button>` + ambientesDe().map((amb) => {
    const qtd = amb.itens.reduce((s, i) => s + (Number(i.quantidade) || 1), 0);
    const ativo = S.workTab === "ambiente" && amb.id === S.activeAmb;
    return `<div class="cpj-amb-nav-entry"><button type="button" class="cpj-amb-tab${ativo ? " is-active" : ""}" data-cpj-amb="${escapeAttr(amb.id)}"><span>${escapeHtml(amb.nome)}</span><b>${qtd}</b></button>${ativo ? `<div class="cpj-amb-actions">
      <button type="button" class="cpj-amb-icon" data-cpj="renomear" data-cpj-target-amb="${escapeAttr(amb.id)}" aria-label="Renomear ${escapeAttr(amb.nome)}" title="Renomear ambiente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 3 5 5L8 21H3v-5L16 3Z M13 6l5 5"/></svg></button>
      <button type="button" class="cpj-amb-icon cpj-btn-danger-text" data-cpj="excluir-ambiente" data-cpj-target-amb="${escapeAttr(amb.id)}" aria-label="Excluir ${escapeAttr(amb.nome)}" title="Excluir ambiente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7"/></svg></button>
    </div>` : ""}</div>`;
  }).join("")
    + `<button type="button" class="cpj-amb-tab cpj-amb-new" data-cpj="novo-ambiente">＋ Ambiente</button>`
    // Pedido comercial: "＋ Componente" no fim da linha dos ambientes, à direita (pedido do usuário) — entra no
    // ambiente aberto (ou no último usado, se estiver na Geral).
    + (ctx.pedidoComercial && ambientesDe().length ? `<button type="button" class="cpj-btn cpj-btn-ghost cpj-nav-componente cpj-nav-catalogo" data-cpj="ir-catalogo-pedido" title="Voltar ao catálogo (F2)" aria-keyshortcuts="F2">Catálogo <kbd class="cpj-kbd">F2</kbd></button><button type="button" class="cpj-btn cpj-btn-ghost" data-cpj="add-componente">＋ Componente</button><button type="button" class="cpj-btn cpj-btn-ghost" data-cpj="add-servico">＋ Serviço</button>` : "")
    // Pedido explícito do usuário: o projeto virou uma ferramenta de legendar a planta baixa (feita no AutoCAD) pra
    // equipe de montagem, além de continuar servindo pra apresentação. "Plantas" não é mais um ambiente (não tem
    // móveis/renders/notas próprios — cada legenda dela APONTA pra um ambiente já existente), então é uma aba FIXA à
    // parte, sempre por último, nunca uma das abas dinâmicas de ambiente.
    + (ctx.pedidoComercial ? "" : `<button type="button" class="cpj-amb-tab cpj-amb-tab-plantas${S.workTab === "plantas" ? " is-active" : ""}" data-cpj-worktab="plantas">${ICONE.planta}<span>Plantas</span><b>${plantasDe().length || ""}</b></button>`)
    // Histórico de todas as alterações do projeto (pedido do usuário, out/2026) — gravado no banco a cada salvamento.
    + (ctx.pedidoComercial ? "" : `<button type="button" class="cpj-amb-tab cpj-amb-tab-plantas${S.workTab === "historico" ? " is-active" : ""}" data-cpj-worktab="historico">${ICONE.historico}<span>Histórico</span></button>`);
}

// Exibe somente as renderiza??es salvas com imagem, com a primeira em destaque.
function rendersMapaHtml(amb){
  const reais = amb.renders.filter((r) => r.url);
  if(!reais.length) return "";
  const ambientes = ambientesDe();
  const ambCapa = ambientes.find((a) => a.renders.some((r) => r.url)) || ambientes[0];
  const naCapa = ambCapa?.id === amb.id;
  // Todas as renderizações com o mesmo tamanho (pedido do usuário, out/2026): sem "destaque" maior na primeira.
  const nota = (n) => n === 1 && naCapa && !ctx.pedidoComercial ? "Também é a foto da capa" : "";
  const travado = pedidoComOperacional(); // com o operacional: jogos só como texto, sem trocar móveis
  const figuras = reais.map((r, i) => `<figure class="cpj-render" data-cpj-render="${escapeAttr(r.id)}">${(temCena(r) || r.moveis?.length) ? travado ? `<span class="cpj-jogos cpj-badge is-travado">${Math.max(1, Number(r.jogos) || 1)} ${Number(r.jogos) > 1 ? "jogos" : "jogo"}</span>` : `<label class="cpj-jogos cpj-badge" title="Quantos jogos desta composição vão no pedido"><input type="number" min="1" max="99" value="${Math.max(1, Number(r.jogos) || 1)}" data-cpj-jogos aria-label="Quantidade de jogos da composição ${i + 1} de ${escapeAttr(amb.nome)}"><span>${Math.max(1, Number(r.jogos) || 1) === 1 ? "jogo" : "jogos"}</span></label>` : `<span class="cpj-slot-num cpj-badge">${i + 1}</span>`}<img src="${escapeAttr(otimizarFoto(r.url, i === 0 ? 960 : 640))}" data-cpj-imagem-cena="${escapeAttr(r.cena?.url || "")}" data-cpj-imagem-original="${escapeAttr(imagemOriginalProjeto(r.url))}" alt="${temCena(r) ? `Trocar móveis de ${escapeAttr(amb.nome)} no 3D` : `Renderização de ${escapeAttr(amb.nome)}`}" loading="lazy" decoding="async" data-cpj="render-ver" tabindex="0" role="button">${temCena(r) && !travado ? '<span class="cpj-render-3d cpj-badge" aria-hidden="true">Trocar móveis no 3D</span>' : ""}<figcaption>${escapeHtml(r.origem || "Renderização")}${nota(i + 1) ? ` · ${escapeHtml(nota(i + 1))}` : ""}</figcaption><button type="button" class="cpj-icon-btn" data-cpj="render-remover" aria-label="Remover renderização" title="Remover">×</button></figure>`).join("");
  return `<div class="cpj-renders cpj-renders-map" data-modo="grade">${figuras}</div>`;
}

// Lista Completa do pedido comercial: renomear/excluir no título de cada ambiente e as renderizações logo abaixo dele.
function acoesAmbienteLista(amb){
  return `<span class="pa-ambiente-acoes" data-cpj-target-amb="${escapeAttr(amb.id)}">`
    + `<button type="button" class="cpj-amb-icon" data-cpj="renomear" aria-label="Renomear ${escapeAttr(amb.nome)}" title="Renomear ambiente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 3 5 5L8 21H3v-5L16 3Z M13 6l5 5"/></svg></button>`
    + (pedidoComOperacional() && amb.itens?.length ? "</span>" : `<button type="button" class="cpj-amb-icon cpj-btn-danger-text" data-cpj="excluir-ambiente" aria-label="Excluir ${escapeAttr(amb.nome)}" title="Excluir ambiente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7"/></svg></button></span>`);
}
function rendersDaLista(ambModel){
  const amb = ambientesDe().find((a) => a.id === ambModel.id);
  const html = amb ? rendersMapaHtml(amb) : "";
  return html ? `<div class="pa-ambiente-renders" data-cpj-target-amb="${escapeAttr(amb.id)}">${html}</div>` : "";
}

function vincularOrdemLista(host){
    host.querySelectorAll('[data-cpj-item-observacao]').forEach(campo => {
      campo.style.height = 'auto'; campo.style.height = `${campo.scrollHeight}px`;
    });
    bindOrdenacaoAmbientes(host.querySelector('.pa-geral'), async (origem, destino, depois) => {
      if(!moverAmbiente(ambientesDe(), origem, destino, depois)) return;
      marcarSujo(); pintarNavegacao(); pintarPainel();
      host.querySelector(`[data-pa-grupo="${CSS.escape(origem)}"] [data-pa-drag-amb]`)?.focus({ preventScroll: true });
      const anuncio = host.querySelector('[data-pa-anuncio]'); if(anuncio) anuncio.textContent = 'Ambiente movido. Salvando…';
      await salvarAgora();
      if(anuncio?.isConnected) anuncio.textContent = S.save === 'error' ? 'Não foi possível salvar. Use Tentar salvar.' : 'Ordem dos ambientes salva.';
    });
    bindOrdenacao(host.querySelector('.pa-geral'), async (ambienteId,origem,destino)=>{
      const amb=ambientesDe().find(a=>a.id===ambienteId);
      if(!amb || !reordenarItens(amb,origem,destino)) return;
      marcarSujo(); pintarPainel();
      const row=[...host.querySelectorAll('[data-pa-item]')].find(r=>r.dataset.paAmb===ambienteId && r.dataset.paItem===origem);
      row?.querySelector('button')?.focus({preventScroll:true});
      const anuncio=host.querySelector('[data-pa-anuncio]'); if(anuncio) anuncio.textContent='Ordem atualizada. Salvando…';
      await salvarAgora();
      if(anuncio?.isConnected) anuncio.textContent=S.save==='error'?'Não foi possível salvar. Use Tentar salvar.':'Ordem salva.';
    }, async (origemId,itemId,destinoId,tercId)=>{
      // soltou o item em outro ambiente: leva todas as unidades dele
      if(tercId){ // item sublocado
        const t=terceirizadosDe().find(x=>x.id===tercId), destino=ambientesDe().find(a=>a.id===destinoId), origem=ambientesDe().find(a=>a.id===origemId);
        if(!t||!destino) return;
        t.ambiente_id=destinoId; marcarSujo(); pintarNavegacao(); pintarPainel(); pintarDock(); atualizarBotoes();
        ctx.notify({title:'Item transferido',message:`${t.quantidade}× ${t.nome||'item sublocado'}: ${origem?.nome||''} → ${destino.nome}`,status:'done'});
        return;
      }
      if(itensTravados()) return;
      const origem=ambientesDe().find(a=>a.id===origemId), destino=ambientesDe().find(a=>a.id===destinoId);
      const total=origem?.itens.filter(i=>String(i.item_id)===String(itemId)).reduce((s,i)=>s+Number(i.quantidade??1),0)||0;
      const existente=destino?.itens.filter(i=>String(i.item_id)===String(itemId)).reduce((s,i)=>s+Number(i.quantidade??1),0)||0;
      if(!origem||!destino||!total) return;
      if(existente+total>999){ctx.notify({title:'Não foi possível transferir',message:'O ambiente de destino pode ter até 999 unidades deste item.',status:'error'});return;}
      if(!transferirItens(ambientesDe(),origemId,destinoId,itemId,total)) return;
      marcarSujo(); pintarNavegacao(); pintarPainel(); pintarDock(); atualizarBotoes();
      ctx.notify({title:'Item transferido',message:`${total}× ${itemNome(itemId)}: ${origem.nome} → ${destino.nome}`,status:'done'});
    });
}

// No pedido comercial, a decoradora solicitante (cliente escolhida na tela do pedido) aparece acima da lista (out/2026).
// ---------------------------------------------------------------------------------------------------------------
// Pedido comercial (out/2026): componentes por ambiente e serviços adicionais do pedido.
// Componente: peça que não aparece no catálogo (só compõe kits), mas pode ser locada avulsa num pedido — reserva estoque
// e passa pela separação como qualquer item (entra em amb.itens). Serviço: fica em dados.servicos (nome, quantidade, valor);
// a tela do pedido soma no total e no financeiro (locação) e a prévia/PDF mostram numa seção própria.
const servicosDe = () => (Array.isArray(S.current?.dados?.servicos) ? S.current.dados.servicos : (S.current.dados.servicos = []));
const dinheiroBR = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
// Serviço operacional (montagem extra, desmontagem extra…): o cadastro do serviço diz em qual etapa do cronograma ele
// entra (servicos_adicionais.etapa_operacao). No pedido ele precisa de data e horário — vira uma etapa no cronograma.
const ETAPA_NOME = { montagem: "Montagem", desmontagem: "Desmontagem", carregamento: "Carregamento", descarregamento: "Descarregamento", triagem_ida: "Triagem (ida)", triagem_volta: "Triagem (volta)", outra: "Etapa" };
let etapasServicos = null, etapasServicosCarregando = false;
async function carregarEtapasServicos(){
  if(etapasServicos || etapasServicosCarregando || !ctx?.supabase) return;
  etapasServicosCarregando = true;
  try{
    const { data } = await ctx.supabase.from("servicos_adicionais").select("id,etapa_operacao").eq("empresa_id", ctx.getSession()?.empresa_id);
    etapasServicos = new Map((data || []).map((s) => [String(s.id), s.etapa_operacao || null]));
    let mudou = false;
    servicosDe().forEach((s) => { const e = etapasServicos.get(String(s.servico_id)) ?? null; if((s.etapa || null) !== e){ if(e) s.etapa = e; else delete s.etapa; mudou = true; } });
    if(mudou){ marcarSujo(); pintarPainel(); }
  }catch{} finally { etapasServicosCarregando = false; }
}
const servicoOperacional = (s) => Boolean(s.etapa);
// Nov/2026 (pedido do usuário): a tabela de serviços termina onde terminam as linhas dos itens (antes da coluna da foto).
function larguraServicos(host){
  const ajustar = () => {
    const tab = host.querySelector(".cpj-servicos-tabela"), col = host.querySelector(".pa-itens th.pa-foto-ambiente-col"), itens = host.querySelector("table.pa-itens");
    if(!tab) return;
    if(!col || !itens){ tab.style.width = ""; return; }
    const w = col.getBoundingClientRect().left - itens.getBoundingClientRect().left;
    tab.style.width = w > 300 ? w + "px" : "";
  };
  ajustar();
  if(!larguraServicos.ligado){ larguraServicos.ligado = true; window.addEventListener("resize", () => { const h = document.querySelector("[data-cpj-panel]"); if(h) larguraServicos.aj?.(); }); }
  larguraServicos.aj = ajustar;
}
function servicosHtml(){
  carregarEtapasServicos();
  const lista = servicosDe();
  const total = lista.reduce((s, x) => s + (Number(x.quantidade) || 0) * (Number(x.valor) || 0), 0);
  return `<section class="cpj-servicos" aria-label="Serviços adicionais">
    <div class="cpj-block-head cpj-block-head-center"><h4>Serviços adicionais</h4></div>
    ${lista.length ? `<table class="cpj-servicos-tabela"><thead><tr><th>Serviço</th><th>Qtd.</th><th>Valor un.</th><th>Total</th><th><span class="pa-sr">Remover</span></th></tr></thead><tbody>${lista.map((s) => `<tr class="cpj-linha-servico" data-servico-id="${escapeAttr(s.id)}">
      <td><div class="cpj-servico-linha${servicoOperacional(s) && !(s.data && s.hora) ? " is-faltando" : ""}"${servicoOperacional(s) ? ` title="Entra no cronograma como ${escapeAttr(ETAPA_NOME[s.etapa] || "etapa")}"` : ""}><strong>${escapeHtml(s.nome)}</strong>${servicoOperacional(s) ? `
        <span class="cpj-servico-agenda"><label>Data<input type="date" value="${escapeAttr(s.data || "")}" data-servico-campo="data" required></label>
        <label>Horário<input type="time" value="${escapeAttr(s.hora || "")}" data-servico-campo="hora" required></label></span>
        ${s.data && s.hora ? "" : '<small>Informe data e horário: sem eles o pedido não salva.</small>'}` : ""}</div></td>
      <td><input type="number" min="1" max="999" step="1" value="${escapeAttr(s.quantidade)}" data-servico-campo="quantidade" aria-label="Quantidade de ${escapeAttr(s.nome)}"></td>
      <td><input type="number" min="0" step="0.01" value="${escapeAttr(Number(s.valor || 0).toFixed(2))}" data-servico-campo="valor" aria-label="Valor de ${escapeAttr(s.nome)}"></td>
      <td><b>${dinheiroBR.format((Number(s.quantidade) || 0) * (Number(s.valor) || 0))}</b></td>
      <td><button type="button" class="cpj-icon-btn" data-cpj="servico-remover" aria-label="Remover ${escapeAttr(s.nome)}" title="Remover">×</button></td>
    </tr>`).join("")}</tbody><tfoot><tr><td colspan="3">Total dos serviços</td><td><b>${dinheiroBR.format(total)}</b></td><td></td></tr></tfoot></table>`
      : '<p class="cpj-empty">Nenhum serviço adicionado. Use ＋ Serviço para incluir montagem especial, limpeza, hora extra…</p>'}
  </section>`;
}
async function fluxoAdicionarServico(){
  const { data, error } = await ctx.supabase.from("servicos_adicionais").select("id,nome,valor_fixo,valor_mao_obra,etapa_operacao").eq("empresa_id", ctx.getSession()?.empresa_id).eq("ativo", true).order("nome");
  if(error){ ctx.notify({ title: "Não foi possível carregar os serviços", message: mensagemDe(error), status: "error" }); return; }
  if(!data?.length){ ctx.notify({ title: "Nenhum serviço cadastrado", message: "Cadastre os serviços adicionais antes de usar no pedido.", status: "error" }); return; }
  const valorPadrao = (s) => Math.round(((Number(s.valor_fixo) || 0) + (Number(s.valor_mao_obra) || 0)) * 100) / 100;
  const escolhido = await abrirModal({
    titulo: "Adicionar serviço", sub: "O valor pode ser ajustado depois, na própria linha.", confirmar: "Adicionar",
    corpo: `<div class="cpj-escolha-lista">${data.map((s, i) => `<label class="cpj-escolha"><input type="radio" name="servico" value="${escapeAttr(s.id)}" data-etapa="${escapeAttr(s.etapa_operacao || "")}"${i ? "" : " checked"}><span>${escapeHtml(s.nome)}${s.etapa_operacao ? `<small class="cpj-escolha-etapa">Entra no cronograma · ${escapeHtml(ETAPA_NOME[s.etapa_operacao] || "etapa")}</small>` : ""}</span><b>${dinheiroBR.format(valorPadrao(s))}</b></label>`).join("")}</div>
      <label class="cpj-campo-curto"><span>Quantidade</span><input type="number" name="quantidade" min="1" max="999" value="1"></label>
      <div class="cpj-servico-quando" data-servico-quando hidden><p>Este serviço entra no cronograma: informe quando ele acontece.</p>
        <label class="cpj-campo-curto"><span>Data</span><input type="date" name="data"></label><label class="cpj-campo-curto"><span>Horário</span><input type="time" name="hora"></label></div>`,
    onMount: ({ form }) => {
      const quando = form.querySelector("[data-servico-quando]");
      const sync = () => { quando.hidden = !form.querySelector("input[name=servico]:checked")?.dataset.etapa; };
      form.addEventListener("change", sync); sync();
    },
    onSubmit: ({ form }) => {
      const id = form.querySelector("input[name=servico]:checked")?.value;
      const s = data.find((x) => x.id === id);
      if(!s) throw new Error("Escolha um serviço.");
      const dataSv = form.querySelector("input[name=data]").value, horaSv = form.querySelector("input[name=hora]").value;
      if(s.etapa_operacao && (!dataSv || !horaSv)) throw new Error("Informe a data e o horário: este serviço entra no cronograma.");
      return { servico: s, quantidade: Math.max(1, Math.min(999, parseInt(form.querySelector("input[name=quantidade]").value, 10) || 1)), data: dataSv, hora: horaSv };
    },
  });
  if(!escolhido) return;
  const linhaServico = { id: crypto.randomUUID(), servico_id: escolhido.servico.id, nome: escolhido.servico.nome, quantidade: escolhido.quantidade, valor: valorPadrao(escolhido.servico) };
  if(escolhido.servico.etapa_operacao) Object.assign(linhaServico, { etapa: escolhido.servico.etapa_operacao, data: escolhido.data, hora: escolhido.hora });
  servicosDe().push(linhaServico);
  marcarSujo(); pintarPainel();
  ctx.notify({ title: "Serviço adicionado", message: escolhido.servico.nome, status: "done" });
}
// ---------------------------------------------------------------------------------------------------------------
// Itens terceirizados (nov/2026): itens de outras empresas (Comercial > Sublocações) que entram no pedido como
// linhas próprias, com o preço ao cliente. Ficam em dados.terceirizados [{id, terceirizado_id, nome, foto, medidas,
// codigo, fornecedor_id, fornecedor_nome, ambiente_id, quantidade, valor, custo}]. Não reservam o nosso estoque nem
// passam pela separação; a quantidade da empresa é só referência (mostra quantos já estão em outros pedidos no período).
const terceirizadosDe = () => (Array.isArray(S.current?.dados?.terceirizados) ? S.current.dados.terceirizados : (S.current.dados.terceirizados = []));
// Resposta do parceiro por item sublocado (Central do parceiro, 19/12/2026): relida a cada 30 s com a Lista aberta.
let respTerc = {}, respTercPedido = "", respTercEm = 0;
async function carregarRespostasTerc(){
  const id = ctx?.pedidoComercial ? window.parent.__PEDIDO_ATUAL_ID : null;
  if(!id || (respTercPedido === id && Date.now() - respTercEm < 30000)) return;
  respTercPedido = id; respTercEm = Date.now();
  try{
    const { data, error } = await ctx.supabase.rpc("sublocacao_respostas_pedido", { p_empresa: ctx.getSession()?.empresa_id, p_pedido: id });
    if(error) return;
    const novo = data || {};
    if(JSON.stringify(novo) === JSON.stringify(respTerc)) return;
    respTerc = novo; definirRespostasSublocacao(respTerc);
    if(S.open && S.view === "work" && S.workTab === "geral") pintarPainel();
  }catch{}
}
let tercCadastro = null, tercEmpresas = [], tercOcupacao = {}, tercOcupacaoChave = "";
async function carregarTerceirizados(forcar = false){
  if(tercCadastro && !forcar) return tercCadastro;
  const { data, error } = await ctx.supabase.from("terceirizacao_itens").select("*").eq("empresa_id", ctx.getSession()?.empresa_id).eq("ativo", true).order("produto");
  if(error) throw error;
  const { data: emp } = await ctx.supabase.rpc("terceirizacao_empresas", { p_empresa: ctx.getSession()?.empresa_id });
  const nomes = new Map((emp || []).map((e) => [String(e.id), e.nome]));
  tercCadastro = (data || []).map((i) => ({ ...i, fornecedor_nome: nomes.get(String(i.fornecedor_id)) || "Empresa" }));
  tercEmpresas = (emp || []).filter((e) => e.terceirizacao !== false && (tercCadastro.some((i) => String(i.fornecedor_id) === String(e.id))));
  return tercCadastro;
}
function periodoPedidoPai(){
  const pai = window.parent, campo = (id) => pai.document?.getElementById(id)?.value;
  const inicio = campo("dataEntrega") || campo("dataEvento"), fim = campo("dataColeta") || campo("dataEventoFim") || campo("dataEvento");
  return inicio && fim && fim >= inicio ? { inicio, fim } : null;
}
async function carregarOcupacaoTerc(){
  const p = periodoPedidoPai();
  const chave = p ? p.inicio + "|" + p.fim : "";
  if(chave === tercOcupacaoChave) return tercOcupacao;
  tercOcupacaoChave = chave;
  if(!p){ tercOcupacao = {}; return tercOcupacao; }
  try{
    const { data } = await ctx.supabase.rpc("terceirizacao_ocupacao", { p_empresa: ctx.getSession()?.empresa_id, p_inicio: p.inicio, p_fim: p.fim, p_pedido: window.parent.__PEDIDO_ATUAL_ID || null });
    tercOcupacao = data || {};
  }catch{ tercOcupacao = {}; }
  return tercOcupacao;
}
const medidasTerc = (i) => [i.largura, i.altura, i.profundidade].some((x) => Number(x) > 0)
  ? ["L", "A", "P"].map((l, k) => `(${l}) ${String(Number([i.largura, i.altura, i.profundidade][k]) || 0).replace(".", ",")} m`).join(" ") : "";
// "A empresa tem N · M em outros pedidos no período": só informação (a confirmação é sempre com a empresa).
function infoTerc(terceirizadoId, nestePedido){
  const cad = (tercCadastro || []).find((i) => String(i.id) === String(terceirizadoId));
  const outros = Number(tercOcupacao?.[terceirizadoId]?.quantidade || 0);
  if(!cad) return outros ? `${outros} em outros pedidos no período` : "";
  const manut = Number(cad.qtd_manutencao) || 0, tem = Math.max((Number(cad.quantidade) || 0) - manut, 0);
  const passa = outros + (Number(nestePedido) || 0) > tem;
  return `<span class="cpj-terc-info${passa ? " is-alerta" : ""}">A empresa tem ${tem} disponíveis${manut ? ` (${manut} em manutenção)` : ""} · ${outros} em outros pedidos no período${passa ? " · confirme com a empresa" : ""}</span>`;
}
function terceirizadosHtml(){
  const lista = terceirizadosDe();
  if(!lista.length) return "";
  if(!tercCadastro) carregarTerceirizados().then(() => pintarPainel()).catch(() => {});
  const chaveAntes = tercOcupacaoChave;
  carregarOcupacaoTerc().then(() => { if(tercOcupacaoChave !== chaveAntes) pintarPainel(); });
  const ambs = ambientesDe();
  const total = lista.reduce((s, x) => s + (Number(x.quantidade) || 0) * (Number(x.valor) || 0), 0);
  return `<section class="cpj-terceirizados" aria-label="Itens sublocados">
    <div class="cpj-block-head cpj-block-head-center"><h4>Itens sublocados</h4></div>
    <table class="cpj-servicos-tabela cpj-terc-tabela"><thead><tr><th>Item</th><th>Ambiente</th><th>Qtd.</th><th>Valor un.</th><th>Total</th><th><span class="pa-sr">Remover</span></th></tr></thead><tbody>${lista.map((t) => `<tr class="cpj-linha-terc" data-terc-id="${escapeAttr(t.id)}">
      <td><div class="cpj-terc-item"><span class="cpj-terc-foto">${t.foto ? `<img src="${escapeAttr(t.foto)}" alt="" loading="lazy">` : ""}</span><div><strong>${escapeHtml(t.nome)}</strong>${t.medidas ? `<small>${escapeHtml(t.medidas)}</small>` : ""}<small class="cpj-terc-empresa">Sublocado · ${escapeHtml(t.fornecedor_nome || "")}</small>${infoTerc(t.terceirizado_id, t.quantidade)}</div></div></td>
      <td><select data-terc-campo="ambiente_id" aria-label="Ambiente de ${escapeAttr(t.nome)}">${ambs.map((a) => `<option value="${escapeAttr(a.id)}"${a.id === t.ambiente_id ? " selected" : ""}>${escapeHtml(a.nome)}</option>`).join("")}</select></td>
      <td><input type="number" min="1" max="9999" step="1" value="${escapeAttr(t.quantidade)}" data-terc-campo="quantidade" aria-label="Quantidade de ${escapeAttr(t.nome)}"></td>
      <td><input type="number" min="0" step="0.01" value="${escapeAttr(Number(t.valor || 0).toFixed(2))}" data-terc-campo="valor" aria-label="Valor de ${escapeAttr(t.nome)}"></td>
      <td><b>${dinheiroBR.format((Number(t.quantidade) || 0) * (Number(t.valor) || 0))}</b></td>
      <td><button type="button" class="cpj-icon-btn" data-cpj="terc-remover" aria-label="Remover ${escapeAttr(t.nome)}" title="Remover">×</button></td>
    </tr>`).join("")}</tbody><tfoot><tr><td colspan="4">Total dos itens sublocados</td><td><b>${dinheiroBR.format(total)}</b></td><td></td></tr></tfoot></table>
  </section>`;
}
// Botão "Sublocação" do pedido: busca os itens terceirizados e escolhe ambiente e quantidade.
async function fluxoSublocacao(){
  let cadastro;
  try{ cadastro = await carregarTerceirizados(true); }
  catch(error){ ctx.notify({ title: "Não foi possível carregar os itens de sublocação", message: mensagemDe(error), status: "error" }); return; }
  await carregarOcupacaoTerc();
  const ambs = ambientesDe();
  if(!ambs.length){ ctx.notify({ title: "Crie um ambiente primeiro", message: "O item sublocado entra num ambiente do pedido.", status: "error" }); return; }
  // Nov/2026: primeiro a empresa parceira (cartões com foto), depois os itens dela e a pesquisa.
  let escolhido = null, empresa = tercEmpresas.length === 1 ? String(tercEmpresas[0].id) : "";
  const iniciais = (n) => String(n || "?").trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const empresasHtml = () => tercEmpresas.length ? tercEmpresas.map((e) => `<button type="button" class="cpj-terc-emp${empresa === String(e.id) ? " is-escolhida" : ""}" data-terc-empresa="${escapeAttr(e.id)}" aria-pressed="${empresa === String(e.id)}">
      <span class="cpj-terc-emp-foto">${e.foto_url ? `<img src="${escapeAttr(e.foto_url)}" alt="" loading="lazy">` : escapeHtml(iniciais(e.nome))}</span>
      <span class="cpj-terc-emp-nome">${escapeHtml(e.nome)}</span><small>${Number(e.itens) || 0} ${Number(e.itens) === 1 ? "item" : "itens"}</small></button>`).join("")
    : '<p class="cpj-empty">Nenhuma empresa parceira com itens. Cadastre em Comercial > Sublocações.</p>';
  const desenhar = (host, busca) => {
    const b = String(busca || "").trim().toLowerCase();
    if(!empresa){ host.innerHTML = '<p class="cpj-empty">Escolha a empresa acima para ver os itens dela.</p>'; return; }
    const lista = cadastro.filter((i) => String(i.fornecedor_id) === empresa && (!b || [i.produto, i.descricao, i.categoria, i.codigo, i.material, i.cor].join(" ").toLowerCase().includes(b))).slice(0, 80);
    host.innerHTML = lista.length ? lista.map((i) => `<button type="button" class="cpj-comp${escolhido?.id === i.id ? " is-escolhido" : ""}" data-terc-escolher="${escapeAttr(i.id)}">
        <img src="${escapeAttr(i.foto_url || "")}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
        <span><strong>${escapeHtml(i.produto)}</strong><small>${escapeHtml([medidasTerc(i), i.codigo ? "Cód. " + i.codigo : ""].filter(Boolean).join(" · "))}</small><small>${infoTerc(i.id, 0)}</small></span>
        <b>${dinheiroBR.format(Number(i.valor_locacao) || 0)}</b></button>`).join("")
      : `<p class="cpj-empty">${b ? "Nenhum item com essa pesquisa." : "Esta empresa não tem itens ativos."}</p>`;
  };
  const ambAtivo = ambienteAtivo()?.id || ambs[0].id;
  const r = await abrirModal({
    titulo: "Sublocação", sub: "Escolha a empresa parceira e depois o item. A disponibilidade é confirmada com a empresa.", confirmar: "Adicionar ao pedido", largo: true,
    corpo: `<div class="cpj-terc-emps" data-terc-emps role="group" aria-label="Empresas parceiras">${empresasHtml()}</div>
      <label class="cpj-busca-comp" data-terc-busca-rotulo${empresa ? "" : " hidden"}><input type="search" data-terc-busca placeholder="Pesquisar nos itens desta empresa (nome ou código)" autocomplete="off" data-lpignore="true"></label>
      <div class="cpj-comp-lista" data-terc-lista></div>
      <div class="cpj-comp-destino cpj-terc-escolha"><label class="cpj-campo-curto"><span>Ambiente</span><select name="ambiente">${ambs.map((a) => `<option value="${escapeAttr(a.id)}"${a.id === ambAtivo ? " selected" : ""}>${escapeHtml(a.nome)}</option>`).join("")}</select></label>
      <label class="cpj-campo-curto"><span>Quantidade</span><input type="number" name="quantidade" min="1" max="9999" value="1"></label></div>
      <p class="cpj-terc-antigo"><button type="button" class="cpj-link" data-terc-antigo>Cobrir a falta de um item do nosso estoque (sublocação antiga)</button></p>`,
    onMount: ({ form }) => {
      const host = form.querySelector("[data-terc-lista]"), busca = form.querySelector("[data-terc-busca]"), emps = form.querySelector("[data-terc-emps]");
      desenhar(host, "");
      emps.addEventListener("click", (e) => { const b = e.target.closest("[data-terc-empresa]"); if(!b) return; empresa = b.dataset.tercEmpresa; escolhido = null; busca.value = "";
        emps.innerHTML = empresasHtml(); form.querySelector("[data-terc-busca-rotulo]").hidden = false; desenhar(host, ""); busca.focus(); });
      busca.addEventListener("input", () => desenhar(host, busca.value));
      host.addEventListener("click", (e) => { const b = e.target.closest("[data-terc-escolher]"); if(!b) return; escolhido = cadastro.find((i) => String(i.id) === b.dataset.tercEscolher) || null; desenhar(host, busca.value); });
      form.querySelector("[data-terc-antigo]").addEventListener("click", () => { form.closest("dialog")?.close(); window.parent.Sublocacoes?.abrir("atual"); });
    },
    onSubmit: ({ form }) => {
      if(!escolhido) throw new Error("Escolha um item da lista.");
      return { item: escolhido, ambiente: form.querySelector("select[name=ambiente]").value, quantidade: Math.max(1, Math.min(9999, parseInt(form.querySelector("input[name=quantidade]").value, 10) || 1)) };
    },
  });
  if(!r) return;
  const i = r.item;
  terceirizadosDe().push({ id: crypto.randomUUID(), terceirizado_id: i.id, nome: i.produto, nome_fornecedor: i.nome_fornecedor || "", foto: i.foto_url || "", medidas: medidasTerc(i), codigo: i.codigo || "",
    fornecedor_id: i.fornecedor_id, fornecedor_nome: i.fornecedor_nome, ambiente_id: r.ambiente, quantidade: r.quantidade, valor: Number(i.valor_locacao) || 0, valor_reposicao: Number(i.valor_reposicao) || 0, custo: Number(i.custo) || 0 });
  marcarSujo(); pintarPainel();
  ctx.notify({ title: "Item sublocado adicionado", message: `${r.quantidade}× ${i.produto}`, status: "done" });
}
async function fluxoAdicionarComponente(amb){
  if(typeof ctx.buscarComponentes !== "function") return;
  let lista = [];
  let mapaEstoque = null;
  const estoqueHtml = c => {
    const dados = mapaEstoque?.[String(c.id)];
    if(!dados) return '<small class="cpj-comp-estoque">Disponibilidade não informada</small>';
    const [total, disponivel, bloqueado, reservado] = dados;
    const n = v => Number(v).toLocaleString('pt-BR');
    return `<span class="cpj-comp-estoque" data-stock-item="${escapeAttr(c.id)}">${total != null ? `<span class="is-estoque">Estoque <b>${n(total)}</b></span>` : ''}${bloqueado ? '<span class="is-esgotado">Bloqueado · em contagem</span>' : disponivel != null ? `<span class="${disponivel > 0 ? 'is-livre' : 'is-esgotado'}">Disponível <b>${n(disponivel)}</b></span>` : ''}</span>${reservado != null ? `<small class="cpj-comp-reservado">Reservado no período: <b>${n(reservado)}</b></small>` : ''}`;
  };
  const desenhar = (host) => {
    host.innerHTML = lista.length ? lista.map((c) => `<button type="button" class="cpj-comp${host.dataset.escolhido === String(c.id) ? ' is-escolhido' : ''}" data-comp-id="${escapeAttr(c.id)}">
        <img src="${escapeAttr(c.photo || "")}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
        <span><strong>${escapeHtml(c.name)}</strong><small>${escapeHtml([c.dims, c.referencia ? "Cód. " + c.referencia : ""].filter(Boolean).join(" · "))}</small>${estoqueHtml(c)}</span>
        <b>${Number.isFinite(c.rentalPrice) ? dinheiroBR.format(c.rentalPrice) : "Sob consulta"}</b></button>`).join("")
      : '<p class="cpj-empty">Nenhum componente encontrado.</p>';
  };
  const escolhido = await abrirModal({
    titulo: "Adicionar componente", sub: ambientesDe().length > 1 ? "Peças avulsas que não aparecem no catálogo. Reservam estoque como os móveis." : `Peças avulsas que não aparecem no catálogo. Entram em "${amb.nome}" e reservam estoque como os móveis.`,
    confirmar: "Adicionar", largo: true,
    // Sem as abas de ambiente no pedido comercial, a janela pergunta em qual ambiente entra (começa no último usado).
    corpo: `<label class="cpj-busca-comp"><input type="search" name="busca" placeholder="Nome, código ou referência" autocomplete="off"></label>
      <div class="cpj-comp-lista" data-comp-lista><p class="cpj-empty">Carregando…</p></div>
      <div class="cpj-comp-destino">${ambientesDe().length > 1 ? `<label class="cpj-campo-curto"><span>Ambiente</span><select name="ambiente">${ambientesDe().map((a) => `<option value="${escapeAttr(a.id)}"${a.id === amb.id ? " selected" : ""}>${escapeHtml(a.nome)}</option>`).join("")}</select></label>` : ""}
      <label class="cpj-campo-curto"><span>Quantidade</span><input type="number" name="quantidade" min="1" max="999" value="1"></label></div>`,
    onMount: ({ dialog }) => {
      const host = dialog.querySelector("[data-comp-lista]"), busca = dialog.querySelector("input[name=busca]");
      let timer = null, pedido = 0;
      const carregar = async () => {
        const n = ++pedido;
        try {
          const [r, mapa] = await Promise.all([ctx.buscarComponentes(busca.value),window.catalogMapaEstoque?.()]);
          if(n !== pedido || !dialog.open) return;
          lista = r; mapaEstoque = mapa;
          if(!lista.some(c => String(c.id) === host.dataset.escolhido)) delete host.dataset.escolhido;
          desenhar(host);
        }
        catch(error){ if(n === pedido && dialog.open){ delete host.dataset.escolhido; host.innerHTML = '<p class="cpj-empty">Não foi possível buscar: ' + escapeHtml(mensagemDe(error)) + '</p>'; } }
      };
      busca.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(carregar, 300); });
      host.addEventListener("click", (event) => {
        const b = event.target.closest("[data-comp-id]"); if(!b) return;
        host.querySelectorAll(".is-escolhido").forEach((x) => x.classList.remove("is-escolhido"));
        b.classList.add("is-escolhido"); host.dataset.escolhido = b.dataset.compId;
      });
      carregar(); setTimeout(() => busca.focus(), 50);
      dialog.addEventListener('close', () => {clearTimeout(timer); ++pedido;}, {once:true});
    },
    onSubmit: ({ dialog, form }) => {
      const id = dialog.querySelector("[data-comp-lista]").dataset.escolhido;
      if(!id) throw new Error("Escolha um componente da lista.");
      return { id, ambiente: form.querySelector("select[name=ambiente]")?.value || amb.id, quantidade: Math.max(1, Math.min(999, parseInt(form.querySelector("input[name=quantidade]").value, 10) || 1)) };
    },
  });
  if(!escolhido) return;
  amb = ambientesDe().find((a) => a.id === escolhido.ambiente) || amb;
  const linha = amb.itens.find((i) => String(i.item_id) === String(escolhido.id));
  if(!(await mudarSeDisponivel(amb.id, escolhido.id, (Number(linha?.quantidade) || 0) + escolhido.quantidade))) return;
  ctx.notify({ title: "Componente adicionado", message: `${escolhido.quantidade}× ${ctx.findItem(escolhido.id)?.name || "Componente"} em ${amb.nome}`, status: "done" });
}

// Importação de pedidos (21/12/2026): a conferência abre as mesmas janelas do pedido ("+ Incluir componente",
// "+ Incluir item sublocado") e o catálogo já no ambiente escolhido.
window.catalogImportacaoAcao = async (acao, ambId) => {
  if(!ctx?.pedidoComercial || !S.current) return false;
  const amb = ambientesDe().find((a) => a.id === ambId) || ambientesDe()[0];
  if(amb && S.activeAmb !== amb.id){ S.activeAmb = amb.id; gravarAtivo(); pintarDock(); atualizarBotoes(); }
  if(acao === "componente" && amb) await fluxoAdicionarComponente(amb);
  else if(acao === "sublocado") await fluxoSublocacao();
  await salvarAgora();
  return true;
};
function solicitanteHtml(){
  if(!ctx.pedidoComercial) return "";
  const d = ctx.decoradoraPedido?.();
  if(!d?.nome) return "";
  const inicial = (d.nome.trim()[0] || "?").toUpperCase();
  const foto = d.foto ? `<img src="${escapeAttr(d.foto)}" alt="" data-inicial="${escapeAttr(inicial)}" onerror="this.parentNode.textContent=this.dataset.inicial">` : escapeHtml(inicial);
  return `<div class="cpj-solicitante"><div class="cpj-solicitante-foto">${foto}</div><div class="cpj-solicitante-txt"><small>Decorador solicitante</small><strong>${escapeHtml(d.nome)}</strong></div></div>`;
}
// Personalizações cadastradas (Estoque > Personalizações), no projeto do decorador e no pedido comercial: a Lista Completa
// mostra "Personalizar" nos itens que têm alguma. A escolhida vai na linha do projeto (personalizacao_id, _nome, _escolhas
// com a opção da cartela e _valor por unidade) — é ela que reserva os materiais do Almoxarifado (almox_reservas_personalizacao,
// só a opção escolhida). Preço: o servidor calcula (personalizacao_cartelas/_precos); no pedido comercial sempre vem.
let personalizacoesCarregando = null;
let personalizacoesRevalidadas = null;
async function rpcPers(nome, extra = {}){
  const { data, error } = await ctx.supabase.rpc(nome, { ...rpcParams(extra), p_pedido: Boolean(ctx.pedidoComercial) });
  if(error) throw error;
  return data;
}
// Frases do aviso de Orçamento/Pré-reserva no documento do pedido (Parâmetros > Comercial). Sem login da equipe ficam as padrão.
let avisosCarregados = false;
function carregarAvisosStatus(){
  if(avisosCarregados) return; avisosCarregados = true;
  const emp = (ctx.getSession() || {}).empresa_id;
  if(!emp) return;
  Promise.resolve(ctx.supabase.rpc("comercial_avisos_pedido_ler", { p_empresa: emp })).then(({ data }) => { if(data){ definirAvisosStatus(data); if(S.workTab === "pedido") pintarPainel(); } }).catch(() => {});
}
function carregarPersonalizacoes(){
  carregarAvisosStatus();
  if(personalizacoesCarregando) return personalizacoesCarregando;
  personalizacoesCarregando = (async () => {
    let lista;
    try{ lista = await rpcPers("personalizacao_lista"); }
    catch(error){ console.error("Personalizações:", error); personalizacoesCarregando = null; return; }
    definirPersonalizacoes((lista || []).map((p) => ({ id: p.id, vinculo_id: p.vinculo_id, nome: p.tipo || "Personalização", descricao: p.descricao || "",
      preco_base: p.preco_base, tipos_cartela: p.tipos_cartela })));
    await revalidarPrecosPersonalizacao();
    pintarPainel();
    document.dispatchEvent(new CustomEvent("catalog-personalizacoes"));
  })();
  return personalizacoesCarregando;
}
// No pedido comercial o valor da personalização entra no total: confere com o servidor ao abrir (o preço da cartela pode ter mudado).
async function revalidarPrecosPersonalizacao(){
  if(!ctx.pedidoComercial || !S.current || personalizacoesRevalidadas === S.current.id) return;
  personalizacoesRevalidadas = S.current.id;
  const linhas = ambientesDe().flatMap((a) => a.itens).filter((l) => l.personalizacao_id && !l.personalizacao_importada);
  if(!linhas.length) return;
  try{
    const valores = await rpcPers("personalizacao_precos", { p_linhas: linhas.map((l) => ({ personalizacao_id: l.personalizacao_id,
      escolhas: Object.fromEntries(Object.entries(l.personalizacao_escolhas || {}).map(([t, o]) => [t, { opcao_id: o?.opcao_id }])) })) });
    let mudou = false;
    linhas.forEach((l, i) => { const v = valores?.[i]; if(v !== null && v !== undefined && Number(v) !== Number(l.personalizacao_valor)){ l.personalizacao_valor = Number(v); mudou = true; } });
    if(mudou) marcarSujo();
  }catch(error){ console.error("Preço das personalizações:", error); }
}
function linhasDoItemNoAmbiente(row){
  const ambiente = ambientesDe().find((a) => a.id === row?.dataset.paAmb);
  return (ambiente?.itens || []).filter((l) => String(l.item_id) === row?.dataset.paItem);
}
function tirarPersonalizacao(row){
  for(const l of linhasDoItemNoAmbiente(row)){ delete l.personalizacao_id; delete l.personalizacao_nome; delete l.personalizacao_escolhas; delete l.personalizacao_valor; delete l.personalizacao_foto; delete l.personalizacao_imagem_id; delete l.personalizacao_importada; delete l.personalizacao_descricao; }
  marcarSujo(); pintarPainel();
}
async function abrirPersonalizar(row){
  const linhas = linhasDoItemNoAmbiente(row);
  if(!linhas.length || !opcoesPersonalizacaoDoItem(row?.dataset.paItem).length) return;
  const escolha = await escolherPersonalizacao(row.dataset.paItem, linhas.find((l) => l.personalizacao_id) || {});
  if(!escolha) return;
  aplicarPersonalizacaoNasLinhas(linhas, escolha);
  marcarSujo(); pintarPainel();
}
function aplicarPersonalizacaoNasLinhas(linhas, escolha){
  for(const l of linhas){
    delete l.personalizacao_importada; delete l.personalizacao_descricao;
    const anterior = chavePersonalizacao({persId:l.personalizacao_id,escolhas:l.personalizacao_escolhas});
    if(anterior !== chavePersonalizacao(escolha)){ delete l.personalizacao_foto; delete l.personalizacao_imagem_id; }
    l.personalizacao_id = escolha.persId; l.personalizacao_nome = escolha.nome; l.personalizacao_escolhas = escolha.escolhas;
    if(escolha.valor === null) delete l.personalizacao_valor; else l.personalizacao_valor = escolha.valor;
    if(escolha.resultado){l.personalizacao_foto=escolha.resultado.url;l.personalizacao_imagem_id=escolha.resultado.id;}
  }
}
// Janela das cartelas (tecidos, tintas…): devolve { acao, persId, nome, escolhas, valor } ou null.
// acao = "aplicar" (botão principal) ou "ia" (botão "Ver como fica com IA", só quando há opcoes.aoIA).
export async function buscarPersonalizacoesGeradas(itemId){
  const {data,error}=await ctx.supabase.rpc('personalizacao_ia_do_item',{...rpcParams({}),p_item:itemId});
  if(error)throw error;
  const fotos=Array.isArray(data)?data:[];
  fotos.forEach(foto=>registrarPersonalizacaoGerada(itemId,foto));
  return fotos;
}
async function escolherPersonalizacao(itemId, atual = {}, { confirmar = "Aplicar personalização", aoIA = null, infoIA = null } = {}){
  const opcoes=opcoesPersonalizacaoDoItem(itemId);
  if(!opcoes.length)return null;
  const item=ctx.findItem(itemId);
  return escolherPersonalizacaoComFotos({item:{...item,name:semMedidasNome(item?.fullName || item?.name)},opcoes,atual,abrirModal,
    carregarCartela:id=>rpcPers('personalizacao_cartelas',{p_personalizacao:id}),
    carregarRenders:()=>buscarPersonalizacoesGeradas(itemId),confirmar,aoIA,infoIA,escapeHtml,escapeAttr,dinheiroBR,textoEscolhas});
}

// Página do item (pedido do usuário, out/2026): "Personalizar" abre a cartela (tecidos/tintas com código) no lugar
// do envio de foto do tecido; dali a pessoa põe no projeto já personalizado ou vê como fica com IA.
const ultimaEscolhaPorItem = new Map();
const imagensPersonalizadas = new Map();
const chavePersonalizacao = chaveEscolha;
export function registrarPersonalizacaoGerada(itemId, resultado){
  imagensPersonalizadas.set(String(itemId)+'|'+chavePersonalizacao(resultado.personalizacao?.escolha), resultado);
}
// A foto e a escolha pertencem à linha deste ambiente, nunca ao cadastro do acervo.
export async function adicionarPersonalizacaoAoProjeto(resultado, {botao=null, escolherDestino=true}={}){
  const dados=resultado?.personalizacao, itemId=String(dados?.item_id || '');
  if(!itemId || !resultado.url || itensTravados())return false;
  const texto=botao?.textContent;
  if(botao){botao.disabled=true;botao.textContent='Adicionando…';}
  try{
    if(!(await garantirDestino({titulo:'Adicionar ao projeto',confirmar:'Adicionar ao projeto',sempre:escolherDestino,imagem:resultado.url,sub:'O item será incluído com a foto personalizada. Depois você pode ajustar a quantidade.'})))return false;
    if(itensTravados())return false;
    const project=S.current, amb=ambienteAtivo();
    if(!amb)return false;
    if(!amb.itens.some(l=>String(l.item_id)===itemId)){
      const falta=await faltaDisponivel(amb.id,itemId,1);
      if(falta){avisarSemEstoque(falta);return false;}
    }
    // Resultados salvos em Personalizações IA já têm URL durável.
    const imagem=resultado.id ? {url:resultado.url} : await subirImagemRender(project,resultado.url);
    if(!amb.itens.some(l=>String(l.item_id)===itemId))amb.itens.push({item_id:itemId,quantidade:1});
    const linhas=amb.itens.filter(l=>String(l.item_id)===itemId);
    if(dados.escolha)aplicarPersonalizacaoNasLinhas(linhas,dados.escolha);
    for(const linha of linhas){linha.personalizacao_foto=imagem.url;linha.personalizacao_imagem_id=resultado.id || imagem.path;}
    const chave=resultado.id || imagem.path;
    if(!amb.renders.some(r=>r.personalizacao_imagem_id===chave))amb.renders.push({id:novoId('r'),...imagem,origem:dados.tipo==='tinta'?'Tinta personalizada':'Tecido personalizado',item_id:itemId,personalizacao_imagem_id:chave,criado_em:new Date().toISOString(),criado_por:autor3d()});
    marcarSujo();pintarPainel();pintarDock();atualizarBotoes();
    await salvarAgora();
    if(S.save==='error')return false;
    await gravarNoPedidoComercial(project);
    ctx.notify({title:'Item personalizado adicionado',message:`${itemNome(itemId)} → ${amb.nome}. Ajuste a quantidade na lista.`,status:'done'});
    return true;
  }catch(error){
    ctx.notify({title:'Não foi possível adicionar o item personalizado',message:mensagemDe(error),status:'error'});
    return false;
  }finally{if(botao){botao.disabled=false;botao.textContent=texto;}}
}
export const personalizacoesDoItem = (itemId) => opcoesPersonalizacaoDoItem(itemId);
export async function abrirPersonalizarItem(itemId, { aoIA = null, infoIA = null } = {}){
  const amb = S.current ? ambienteAtivo() : null;
  const linhasAtuais = amb ? amb.itens.filter((l) => String(l.item_id) === String(itemId)) : [];
  const atual = linhasAtuais.find((l) => l.personalizacao_id) || ultimaEscolhaPorItem.get(String(itemId)) || {};
  const escolha = await escolherPersonalizacao(itemId, atual, { confirmar: "Adicionar ao projeto", aoIA, infoIA });
  if(!escolha) return;
  ultimaEscolhaPorItem.set(String(itemId), { personalizacao_id: escolha.persId, personalizacao_escolhas: escolha.escolhas });
  if(escolha.acao === "ia"){ aoIA?.(escolha); return; }
  const resultado=escolha.resultado || imagensPersonalizadas.get(String(itemId)+'|'+chavePersonalizacao(escolha));
  if(resultado){await adicionarPersonalizacaoAoProjeto({...resultado,personalizacao:{...resultado.personalizacao,escolha:{persId:escolha.persId,nome:escolha.nome,escolhas:escolha.escolhas,valor:escolha.valor}}},{escolherDestino:false});return;}
  if(itensTravados())return;
  if(!(await garantirDestino({ titulo: "Adicionar ao projeto", confirmar: "Adicionar" }))) return;
  const destino = ambienteAtivo();
  if(!destino) return;
  if(!destino.itens.some((l) => String(l.item_id) === String(itemId)) && !(await mudarSeDisponivel(destino.id,itemId,1)))return;
  aplicarPersonalizacaoNasLinhas(destino.itens.filter((l) => String(l.item_id) === String(itemId)), escolha);
  marcarSujo(); pintarPainel(); atualizarBotoes();
  ctx.notify({ title: "Adicionado ao projeto", message: `${itemNome(itemId)} · ${textoEscolhas(escolha.escolhas)} → ${destino.nome}`, status: "done", duration: 4200 });
}
const semMedidasNome = (nome) => String(nome || "").replace(/\s*\((?:L|A|P)\)\s*[\d.,]+\s*m\b/gi, "").replace(/\s{2,}/g, " ").trim();
function pintarPainel(){
  const host = document.querySelector("[data-cpj-panel]");
  if(!host || !S.current) return;
  carregarPersonalizacoes();
  if(ctx.pedidoComercial && S.workTab === "geral") carregarRespostasTerc();
  host.closest(".cpj-work-comercial")?.classList.toggle("is-plantas", S.workTab === "plantas" || S.workTab === "historico");
  if(ctx.pedidoComercial ? !["apresentacao", "plantas", "pedido"].includes(S.workTab) : !["apresentacao", "plantas", "historico"].includes(S.workTab) || (S.workTab === "plantas" && plantaInline())) S.workTab = "geral"; // pedido comercial: sem abas, sempre a Lista Completa
  if(!(S.workTab === "plantas" || (S.workTab === "geral" && plantaInline() && plantasDe().length))) limparPlantaListeners(); // saindo da aba Plantas (ou nem chegando a entrar) — desliga o listener de resize se algum ficou de uma visita anterior
  if(S.workTab === "geral"){
    travaPintada = pedidoComOperacional();
    // Título da aba Geral (pedido do usuário: "um título bem bonito escrito Lista Completa").
    // Pedido comercial: decorador solicitante à esquerda, na MESMA linha do título (pedido do usuário, out/2026).
    const solicitante = solicitanteHtml();
    const titulo = `<header class="cpj-geral-title"><span class="cpj-geral-title-orn" aria-hidden="true"></span><h2>Lista <em>Completa</em></h2><span class="cpj-geral-title-orn" aria-hidden="true"></span></header>`;
    // Pedido comercial: decorador solicitante, título e os botões (Catálogo, Ambiente, Componente, Serviço) na mesma linha.
    host.innerHTML = (ctx.pedidoComercial ? `<div class="cpj-geral-topo cpj-geral-topo-comercial"><div class="cpj-geral-esq">${solicitante || ""}<button type="button" class="cpj-btn cpj-btn-ghost" data-cpj="novo-ambiente">＋ Ambiente</button></div>${titulo}<div class="cpj-geral-botoes" role="toolbar" aria-label="Ações do pedido">${botoesPedidoComercial()}</div></div>` : `<div class="cpj-geral-topo cpj-geral-topo-comercial"><div class="cpj-geral-esq">${solicitante || ""}<button type="button" class="cpj-btn cpj-btn-ghost" data-cpj="novo-ambiente">＋ Ambiente</button></div>${titulo}<div class="cpj-geral-botoes" role="toolbar" aria-label="Ações do projeto">${botoesProjeto()}</div></div>`)
      // Quantidade editável e ambientes que se arrastam inteiros (pedido do usuário, out/2026).
      + geralHtml(dadosApresentacao(S.current,ctx.findItem), { editar: Boolean(ctx.pedidoComercial), quantidade: true, moverAmbientes: true, vazios: ctx.pedidoComercial ? true : 'Nenhum móvel neste ambiente ainda. Adicione pelo ＋ dos itens do catálogo.', acoesAmbiente: acoesAmbienteLista, fotoLado: rendersDaLista, ...(ctx.pedidoComercial ? { sublocados: true, travado: pedidoComOperacional() } : {}) })

      + (ctx.pedidoComercial ? servicosHtml() : "")
      // Pedido comercial: sem rodapé (o Salvar fica no topo do pedido e a prévia/PDF na aba Pedido) — out/2026.
      // Projeto: as plantas ficam logo abaixo da Lista Completa (pedido do usuário, nov/2026); abrir uma vai para o editor.
      + (ctx.pedidoComercial ? '' : `<section class="cpj-plantas-na-lista">${tituloSecao("Plantas")}${plantasNaListaHtml()}</section>${ctx.cabecalhoCompacto ? "" : `<section class="cpj-obs-na-lista">${tituloSecao("Observações")}${observacoesNaListaHtml()}</section>`}<section class="cpj-pagamento-na-lista">${tituloSecao("Condições de", "Pagamento")}<div data-cpj-pagamento>${pagamentoNaListaHtml()}</div></section>`)
      + (ctx.pedidoComercial ? '' : `<footer class="pa-geral-footer"><button type="button" class="cpj-btn cpj-btn-primary" data-cpj="enviar">${S.current.status === "rascunho" ? "Enviar pedido à Chiavari" : "Reenviar pedido"}</button></footer>`);

    vincularOrdemLista(host);
    if(!ctx.pedidoComercial){ carregarCondicoesPagamento(host); ligarObservacoesLista(host); }
    if(plantaInline() && plantaAtiva()){ const pl = plantaAtiva(); requestAnimationFrame(() => bindPlantaEditor(pl)); }
    sinalizarDisponibilidade(host, S.current, ctx);
    if(ctx.pedidoComercial) larguraServicos(host);
    return;
  }
  if(S.workTab === "apresentacao"){
    host.innerHTML=apresentacaoHtml(dadosApresentacao(S.current,ctx.findItem),S.presentationAmb); return;
  }
  if(S.workTab === "plantas"){ pintarPlantas(host); return; }
  if(S.workTab === "pedido"){ pintarAbaPedido(host); return; }
  if(S.workTab === "historico"){ pintarHistorico(host); return; }
  const amb = ambienteAtivo();
  if(!amb){
    host.innerHTML = `<div class="cpj-empty cpj-empty-big">${ICONE.layers}<strong>Crie o primeiro ambiente</strong><span>Cerimônia, mesa de convidados, bar, lounge… escolha o nome que quiser e adicione os móveis dentro dele.</span><button type="button" class="cpj-btn cpj-btn-primary" data-cpj="novo-ambiente">＋ Criar ambiente</button></div>`;
    return;
  }
  // Sem título do ambiente em cima (pedido do usuário: o nome já está marcado na coluna de ambientes).
  host.innerHTML = `
    <!-- Renderizações 3D primeiro, móveis embaixo (pedido do usuário). -->
    <section class="cpj-block">
      <div class="cpj-block-head cpj-block-head-center"><h4>Renderizações</h4>${ctx.pedidoComercial ? "" : '<span class="cpj-block-actions"><button type="button" class="cpj-btn cpj-btn-ghost" data-cpj="ir-estudio">3D Livre</button></span>'}</div>
      <div data-cpj-renders>${rendersMapaHtml(amb)}</div>
    </section>
    <section class="cpj-block">
      <div class="cpj-block-head cpj-block-head-center"><h4>Móveis</h4></div>
      ${amb.itens.length ? `${geralHtml({ ambientes: dadosApresentacao(S.current,ctx.findItem).ambientes.filter(a=>a.id===amb.id) }, { editar: true, titulos: false })}` : `<p class="cpj-empty">Nenhum móvel neste ambiente ainda. Abra o catálogo e toque em ＋ nos itens que quiser.</p>`}
    </section>
    <section class="cpj-block">
      <div class="cpj-block-head"><h4>Observações do ambiente</h4></div>
      <textarea class="cpj-notes" data-cpj-notas rows="3" maxlength="1000" placeholder="Aparece na apresentação, abaixo do ambiente. Ex.: clima, cores, detalhes de montagem…">${escapeHtml(amb.notas)}</textarea>
    </section>`;
  if(amb.itens.length) vincularOrdemLista(host);
  sinalizarDisponibilidade(host, S.current, ctx);
}

// ---------------------------------------------------------------------------------------------------------------
// Plantas legendadas — pedido explícito do usuário, depois de ouvir de uma cliente real que o projeto (do jeito que
// era, uma apresentação completa pros noivos) nunca dava pra ENVIAR de verdade: sem almofada/flor/outros detalhes
// de decoração (fora do catálogo), a apresentação ficava incompleta e ela tinha que montar outra do zero de
// qualquer forma. A partir daqui o projeto GANHA (não substitui nada — apresentação, layouts, renders e "enviar
// pedido" continuam intactos) uma ferramenta pra uso interno: a decoradora sobe a planta baixa 2D que ela já monta
// no AutoCAD, marca áreas nela arrastando o mouse, liga cada área a um AMBIENTE já cadastrado neste projeto (não é
// um formato novo — reaproveita a mesma lista de itens que "Móveis" já mantém), e o sistema desenha sozinho uma
// linha saindo daquele ponto até fora da planta, terminando numa legenda com as fotos (e opcionalmente o nome) dos
// itens daquele ambiente — pra equipe de montagem identificar o que vai em cada lugar. Um projeto pode ter várias
// plantas; cada planta tem seu próprio interruptor "mostrar nomes".
//
// Marcação por CLIQUE, não arrasto (pedido explícito do usuário, corrigindo a 1ª versão desta tela): antes era
// clicar-e-arrastar pra desenhar um retângulo, que ficava marcado na planta. Achou confuso/desnecessário — o que
// importa é DE ONDE a linha sai, não uma área inteira destacada. Agora é um clique só: marca um PONTO (não uma
// área), a linha nasce exatamente no centro desse ponto. Nem o ponto nem um número ficam "pintados" sobre a planta
// (pedido explícito numa rodada seguinte: "não quero que apareça número na planta, quero que seja somente a
// linha") — o marcador só aparece discreto no hover/foco, pra continuar editável na tela sem sobrar nada visível na
// planta impressa além da própria linha.
//
// As legendas ARRASTÁVEIS (pedido explícito depois de ver uma planta real: "quero poder arrastar os blocos pra
// espalhar melhor") — o layout automático (empilhar por lado mais próximo) continua sendo o ponto de partida, mas
// qualquer legenda pode ser puxada pra qualquer lugar do quadro; a posição escolhida fica salva por legenda
// (`legenda.pos`) e, a partir daí, essa legenda específica não entra mais no cálculo automático — só as que
// ninguém tocou ainda. A margem VERTICAL (cima/baixo) também parou de ser um valor fixo generoso: virou dinâmica,
// calculada a partir de quantas legendas (e a altura delas) realmente caem em cada lado — um lado sem nenhuma
// legenda encolhe pra um respiro mínimo, em vez de reservar sempre a margem inteira à toa (achado real, reportado
// pelo usuário com print mostrando um vão enorme acima da planta). A margem LATERAL continua fixa de propósito —
// muda só o tamanho do RETÂNGULO da planta dentro dela (`tamanhoPlanta`/`larguraPlanta`, abaixo), não a margem.
const MARGEM_PLANTA_DESKTOP = 280;
// Tamanhos "1×" — o valor real de cada planta é isso × `planta.tamanhoPlanta`/`tamanhoPrints` (pedido explícito:
// "aumentar a planta do cliente e diminuir os prints", dois controles independentes e manuais).
const LARGURA_PLANTA_BASE = 480, LABEL_PLANTA_LARGURA_BASE = 260;
function larguraPlanta(planta){ return Math.round(LARGURA_PLANTA_BASE * (planta.tamanhoPlanta ?? 1)); }
function larguraLabel(planta, legenda){ return Math.round(LABEL_PLANTA_LARGURA_BASE * (planta.tamanhoPrints ?? 1) * (legenda?.tamanho ?? 1)); }
const MARGEM_VAZIA_PLANTA_DESKTOP = 48;
let pontoPendente = null;       // ponto clicado enquanto o diálogo "qual ambiente" está aberto — nunca persiste
let arrastoLabel = null;        // sessão de arrasto de uma legenda em andamento — nunca persiste
let suprimirProximoClique = false; // um arrasto de verdade ainda dispara um "click" nativo logo depois do soltar; essa flag faz esse click ser ignorado, pra não reabrir "trocar ambiente" por engano
let plantaListenersCleanup = null; // desliga o listener de resize/beforeprint/clique da planta aberta — chamado sempre que o painel troca de conteúdo
let fotosPlantaRaf = 0; // debounce do recálculo disparado quando uma foto de renderização termina de carregar (ver comentário em recalcularPlanta)
// Ajuste (zoom/posição) da PLANTA BAIXA dentro da folha — modo dedicado (igual "Ajustar imagem" do Módulo Lounge):
// enquanto ativo, arrastar na planta reposiciona a imagem em vez de marcar um ponto novo.
let ajustandoPlanta = false;
let arrastoPlanta = null; // sessão de arrasto do ajuste de planta em andamento — nunca persiste

// Achado real construindo o modo "Ajustar planta": `bindPlantaEditor()` precisa desligar/religar os listeners
// TODA vez que a planta é repintada — inclusive num repintura causada pelo PRÓPRIO botão que liga o modo
// (`pintarPainel()` depois de `ajustandoPlanta = true`, que agenda um `bindPlantaEditor()` novo via RAF). Se essa
// religada resetasse `ajustandoPlanta`, o próprio clique que liga o modo o desligaria de novo um instante depois,
// silenciosamente — o botão/CSS ainda mostrariam "ligado" (já renderizados antes desse reset), mas o arrasto real
// nunca funcionaria (bug real, achado testando). Por isso duas funções, não uma: `pararListenersPlanta()` só
// desliga os listeners de DOM (usada tanto ao religar a MESMA planta quanto ao sair de verdade) — nunca mexe no
// modo. `limparPlantaListeners()` é a saída de VERDADE do editor (trocar de aba, fechar o projeto, voltar pra
// grade de plantas) — essa sim reseta tudo, inclusive o modo, porque não faria sentido "Ajustar planta" continuar
// ligado depois de sair da tela onde ele se aplica.
function pararListenersPlanta(){
  if(plantaListenersCleanup){ plantaListenersCleanup(); plantaListenersCleanup = null; }
  cancelAnimationFrame(fotosPlantaRaf);
  pontoPendente = null;
  arrastoLabel = null;
  suprimirProximoClique = false;
}
function limparPlantaListeners(){
  pararListenersPlanta();
  ajustandoPlanta = false;
  arrastoPlanta = null;
}

// Tamanho de cada papel em mm (retrato — a orientação "paisagem" só inverte largura/altura na hora de usar).
const PAPEL_MM = { a4: [210, 297], a3: [297, 420], carta: [215.9, 279.4] };
function papelDimensoes(chave){
  const [base, orientacao] = String(chave || "a4-retrato").split("-");
  const [w, h] = PAPEL_MM[base] || PAPEL_MM.a4;
  return orientacao === "paisagem" ? { w: h, h: w } : { w, h };
}
// 1 CSS px = 1/96in (definição da própria spec, é o que a impressão do navegador usa) — 96/25.4 converte mm pra
// esse px. Achado real, reportado pelo usuário ("a marcacao da folha a4 nao condiz com a folha de impressao"):
// `.cpj-planta-pagina` (abaixo) usava `frame.getBoundingClientRect().width` como largura — o espaço que SOBRAVA
// NA TELA, que não tem NENHUMA relação com o tamanho FÍSICO real de uma folha A4 (varia com a largura da janela/
// painel lateral do navegador de cada um). A folha impressa é sempre o MESMO tamanho físico não importa a janela
// — só calculando em mm reais (`PX_POR_MM`) a linha de referência passa a corresponder de verdade à folha impressa.
const PX_POR_MM = 96 / 25.4;
const PAPEL_ROTULOS = { a4: "A4", a3: "A3", carta: "Carta" };
function papelRotulo(chave){
  const [base, orientacao] = String(chave || "a4-retrato").split("-");
  return `${PAPEL_ROTULOS[base] || "A4"} ${orientacao === "paisagem" ? "paisagem" : "retrato"}`;
}
// Regra @page de verdade pra impressão bater com o formato mostrado na tela (nome exato que a CSS spec aceita em
// `size:`, ex. "A4"/"A3"/"letter" — diferente da chave interna PAPEL_MM/PAPEL_ROTULOS).
const PAPEL_CSS = { a4: "A4", a3: "A3", carta: "letter" };
function estilosImpressaoPlanta(planta){
  const [base, orientacao] = String(planta.papel || "a4-retrato").split("-");
  return `@page{size:${PAPEL_CSS[base] || "A4"} ${orientacao === "paisagem" ? "landscape" : "portrait"};margin:0}`;
}

// Ponto do RETÂNGULO (a caixa da legenda) mais próximo de um alvo (o ponto marcado na planta) — a linha sempre
// aponta pro ponto mais curto possível até a caixa, em vez de uma borda fixa (esquerda/direita/cima/baixo); assim
// continua parecendo natural mesmo quando a legenda foi arrastada pra um lugar qualquer, não só empilhada num lado.
function letraMarcacao(indice){
  let letra = "";
  for(let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) letra = String.fromCharCode(65 + (n - 1) % 26) + letra;
  return letra;
}

function detalhesConexao(origem, destino){
  const dx = destino.x - origem.x, dy = destino.y - origem.y;
  const comprimento = Math.hypot(dx, dy);
  const ux = comprimento ? dx / comprimento : 1, uy = comprimento ? dy / comprimento : 0;
  const ponto = (base, recuo, lateral) => ({ x: base.x - ux * recuo - uy * lateral, y: base.y - uy * recuo + ux * lateral });
  const a = ponto(destino, 8, 4), b = ponto(destino, 8, -4);
  return {
    seta: `M ${a.x} ${a.y} L ${destino.x} ${destino.y} L ${b.x} ${b.y}`,
    saida: ponto(origem, 0, 12), chegada: ponto(destino, 12, 12),
  };
}

function atualizarDetalhesConexao(linha, origem, destino){
  const grupo = linha.parentElement, detalhes = detalhesConexao(origem, destino);
  grupo.querySelector(".cpj-planta-seta")?.setAttribute("d", detalhes.seta);
  for(const nome of ["saida", "chegada"]){
    const texto = grupo.querySelector(`[data-extremidade="${nome}"]`);
    texto?.setAttribute("x", detalhes[nome].x);
    texto?.setAttribute("y", detalhes[nome].y);
  }
}

function pontoMaisProximoRetangulo(box, alvo){
  return {
    x: Math.max(box.left, Math.min(box.left + box.width, alvo.x)),
    y: Math.max(box.top, Math.min(box.top + box.height, alvo.y)),
  };
}

function plantasGridHtml(){
  const plantas = plantasDe();
  return `<div class="cpj-amb-head"><div><h3>Plantas</h3><p>${ctx.pedidoComercial ? "Suba a planta baixa e clique em cada ponto para escolher o formato (foto renderizada) daquele lugar — a legenda sai com as fotos, pra equipe de montagem saber o que vai em cada lugar." : "Suba a planta baixa (exportada do AutoCAD) e clique nos pontos — o sistema gera sozinho a legenda com fotos dos móveis, pra equipe de montagem saber o que vai em cada lugar."}</p></div></div>
    <div class="cpj-plantas-grid">
      ${plantas.map((p) => `<button type="button" class="cpj-planta-card" data-cpj="planta-abrir" data-planta="${escapeAttr(p.id)}">
        <img src="${escapeAttr(otimizarFoto(p.url, 420))}" alt="" loading="lazy">
        <strong>${escapeHtml(p.nome)}</strong>
        <small>${p.legendas.length} ${p.legendas.length === 1 ? "ponto marcado" : "pontos marcados"}</small>
      </button>`).join("")}
      <label class="cpj-planta-card cpj-planta-nova">${ICONE.planta}<strong>＋ Nova planta</strong><small>Imagem (PNG ou JPEG) da planta baixa</small><input type="file" accept="image/png,image/jpeg,image/webp" data-cpj-planta-nova-input hidden></label>
    </div>`;
}

// Pedido explícito do usuário: "eu quero que voce mostre as bordas como se fosse a folha de impressao, pra eu
// saber os espacos que eu posso ocupar com os prints". Duas linhas DIFERENTES, não uma: `.cpj-planta-stage` é só
// o retângulo da PLANTA em si (proporção do papel, mas TAMANHO ajustável — ver `larguraPlanta`/"Aumentar/Diminuir
// a planta"); `.cpj-planta-pagina` (nova) é a folha de VERDADE, por FORA de tudo — planta e prints das legendas
// juntos. Pedido explícito, numa rodada seguinte, depois de ver a tela real: "por fora ali dos ambientes 3d
// precisaria ter uma outra linha que representa de fato a pagina que sera impressa" — a de cima só mostrava o
// espaço da planta, não da folha inteira. A folha é uma LINHA DE REFERÊNCIA, não um limite rígido (pedido
// explícito: "a linha sera referencia... eu nao quero que ajuste o tamanho das fotos automaticamente") — quem
// ultrapassar ela (planta ou alguma legenda) fica com o contorno VERMELHO (`recalcularPlanta()` decide isso lendo
// os retângulos de verdade depois de posicionar tudo), mas nada encolhe sozinho; a pessoa ajusta manualmente pelos
// controles de tamanho.
// Projeto (não pedido comercial): a planta abre dentro da tela, logo abaixo da Lista Completa (nov/2026).
// Sem ctx: a folha está sendo montada só para leitura, fora do catálogo (Entregas e Coletas, pedido ao lado da escala).
const plantaInline = () => Boolean(ctx) && !ctx.pedidoComercial;
// Projeto: a planta fica SEMPRE aberta embaixo da lista (pedido do usuário). Com mais de uma, abas para trocar; sem
// nenhuma, só o cartão de subir a primeira.
function plantasNaListaHtml(){
  const plantas = plantasDe();
  if(!plantas.length) return plantasGridHtml();
  if(!plantaAtiva()) S.activePlanta = plantas[0].id;
  const abas = `<div class="cpj-plantas-abas" role="tablist" aria-label="Plantas">${plantas.map((pl) => `<button type="button" role="tab" class="cpj-plantas-aba${pl.id === S.activePlanta ? " is-ativa" : ""}" aria-selected="${pl.id === S.activePlanta}" data-cpj="planta-abrir" data-planta="${escapeAttr(pl.id)}">${escapeHtml(pl.nome)}</button>`).join("")}<label class="cpj-plantas-aba cpj-plantas-aba-nova">＋ Nova planta<input type="file" accept="image/png,image/jpeg,image/webp" data-cpj-planta-nova-input hidden></label><button type="button" class="cpj-plantas-excluir" data-cpj="planta-excluir" title="Excluir esta planta" aria-label="Excluir ${escapeAttr(plantaAtiva().nome)}">${ICONE.trash}</button></div>`;
  return abas + plantaEditorHtml(plantaAtiva());
}
function plantaEditorHtml(planta){
  const { w: papelW, h: papelH } = papelDimensoes(planta.papel);
  const opcoesPapel = PAPEIS_PLANTA.map((chave) => `<option value="${chave}"${chave === planta.papel ? " selected" : ""}>${papelRotulo(chave)}</option>`).join("");
  // Controles numa coluna estreita à esquerda e a planta ocupando o resto da tela (pedido do usuário, out/2026: "coloque os
  // botões nas laterais pra planta ocupar um espaço maior... algo com menos botões, mais prático e simples").
  const passo = (rotulo, menos, mais, meio = "<span></span>") => `<div class="cpj-planta-passo"><span>${rotulo}</span><button type="button" class="cpj-icon-btn" data-cpj="${menos}" aria-label="Diminuir: ${rotulo}" title="Diminuir">−</button>${meio}<button type="button" class="cpj-icon-btn" data-cpj="${mais}" aria-label="Aumentar: ${rotulo}" title="Aumentar">+</button></div>`;
  const icone = (acao, titulo, svg, extra = "") => `<button type="button" class="cpj-planta-icone${extra}" data-cpj="${acao}" title="${titulo}" aria-label="${titulo}">${svg}</button>`;
  return `<div class="cpj-planta-editor${plantaInline() ? " cpj-planta-inline" : ""}">
    <aside class="cpj-planta-toolbar" aria-label="Controles da planta">
      <button type="button" class="cpj-back" data-cpj="plantas-voltar" aria-label="${!plantaInline() ? "Voltar para as plantas" : "Fechar a planta"}">${!plantaInline() ? "← Plantas" : "✕ Fechar planta"}</button>
      <input type="text" class="cpj-planta-nome-input" data-cpj-planta-nome maxlength="60" value="${escapeAttr(planta.nome)}" aria-label="Nome da planta">
      <p class="cpj-planta-dica">Clique na planta para marcar um ponto e escolher o formato daquele lugar.</p>
      <div class="cpj-planta-secao">
        <span class="cpj-planta-secao-titulo">Folha</span>
        <select class="cpj-planta-papel-select" data-cpj-planta-papel aria-label="Tamanho da folha de impressão">${opcoesPapel}</select>
        <select class="cpj-planta-papel-select" data-cpj-planta-marcacao aria-label="Exibir marcações">
          ${[["ambos", "Setas e letras"], ["letras", "Só letras"], ["setas", "Só setas"]].map(([valor, texto]) => `<option value="${valor}"${(planta.marcacao || "ambos") === valor ? " selected" : ""}>${texto}</option>`).join("")}
        </select>
        <label class="cpj-planta-toggle"><input type="checkbox" data-cpj-planta-nomes${planta.mostrarNomes ? " checked" : ""}><span>Nomes nas legendas</span></label>
      </div>
      <div class="cpj-planta-secao">
        <span class="cpj-planta-secao-titulo">Tamanho</span>
        ${passo("Planta", "planta-tamanho-menos", "planta-tamanho-mais")}
        ${passo("Imagem", "planta-zoom-menos", "planta-zoom-mais", `<output data-cpj-planta-zoom>${Math.round((planta.ajuste?.zoom ?? 1) * 100)}%</output>`)}
        ${passo("Fotos", "planta-prints-menos", "planta-prints-mais")}
        <button type="button" class="cpj-btn cpj-btn-ghost cpj-planta-ajuste-btn${ajustandoPlanta ? " is-active" : ""}" data-cpj="planta-ajuste-toggle" data-cpj-planta-ajuste-btn>${ajustandoPlanta ? "Concluir ajuste" : "Mover a planta"}</button>
      </div>
      <div class="cpj-planta-icones">
        ${icone("planta-trocar-imagem", "Trocar imagem", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="m4 16 5-5 4 4 3-3 4 4"/><circle cx="15.5" cy="9" r="1.4"/></svg>')}
        ${icone("planta-baixar", "Baixar planta", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/></svg>')}
        ${icone("planta-excluir", "Excluir planta", ICONE.trash, " is-perigo")}
        <input type="file" accept="image/png,image/jpeg,image/webp" data-cpj-planta-trocar-input hidden>
      </div>
      <p class="cpj-empty" data-cpj-planta-vazio${planta.legendas.length ? " hidden" : ""}>Nenhum ponto marcado ainda.</p>
    </aside>
    <div class="cpj-planta-viewport" data-cpj-planta-viewport aria-label="Folha inteira">
    <div class="cpj-planta-frame" data-cpj-planta-frame>
      <div class="cpj-planta-pagina" data-cpj-planta-pagina style="aspect-ratio:${papelW}/${papelH}"><span class="cpj-planta-pagina-rotulo">Folha (${papelRotulo(planta.papel)})</span></div>
      <div class="cpj-planta-stage${ajustandoPlanta ? " is-ajustando" : ""}" data-cpj-planta-stage style="aspect-ratio:${papelW}/${papelH};width:${larguraPlanta(planta)}px">
        <img class="cpj-planta-img" src="${escapeAttr(planta.url)}" alt="${escapeAttr(planta.nome)}" data-cpj-planta-img draggable="false">
      </div>
      <svg class="cpj-planta-lines" data-cpj-planta-lines></svg>
      <div class="cpj-planta-points" data-cpj-planta-points></div>
      <div class="cpj-planta-labels" data-cpj-planta-labels></div>
    </div>
    </div>
  </div>`;
}

// Pedido explícito do usuário, vendo a tela real: "aqui precisa os prints e nao as fotos dos itens separadas" — a
// capa de cada card, tanto no diálogo "qual é esse ponto da planta?" quanto na grade de ambientes reaproveitada
// noutros lugares, mostra a MESMA renderização (print) que a legenda da própria planta usa
// (`renderAtualDoAmbiente()`, ver `legendaLabelHtml`), não mais um mosaico de fotos soltas por item —
// evita mostrar duas coisas diferentes pro mesmo ambiente (a foto que a pessoa escolhe aqui vs. a que aparece na
// legenda depois). Ambiente sem nenhuma renderização ainda cai no mesmo estado vazio de sempre.
// Imagem que representa o ambiente na planta (legenda e cartão): a atualizada por último. Uma imagem nova entra no fim
// da lista, então sem edição continua sendo a última, como sempre; mas quando os móveis são trocados no 3D (editor de
// cena), a imagem editada ganha atualizado_em e passa a ser a da legenda, junto com o pedido (pedido do usuário: "quando
// eu alterar no 3D eu altero o pedido e a legenda automaticamente"). Empate/sem data: vale a ordem da lista.
function renderAtualDoAmbiente(amb){
  const lista = (amb?.renders || []).filter((r) => r.url);
  let escolhido = null, maior = -Infinity;
  lista.forEach((r, i) => {
    const t = Date.parse(r.atualizado_em || r.criado_em || "") || 0;
    const chave = t * 1000 + i;
    if(chave >= maior){ maior = chave; escolhido = r; }
  });
  return escolhido;
}
function ambienteMosaicoHtml(amb){
  const render = renderAtualDoAmbiente(amb);
  if(!render) return `<div class="cpj-planta-amb-mosaico is-vazio">${ICONE.layers}</div>`;
  return `<div class="cpj-planta-amb-mosaico is-print"><img src="${escapeAttr(otimizarFoto(render.url, 320))}" alt="" loading="lazy"></div>`;
}

// Escolher a QUE ambiente deste projeto um ponto marcado se refere — nunca cria ambiente novo aqui de propósito
// (isso já tem um fluxo próprio, "＋ Ambiente"; misturar os dois complicaria sem necessidade). Clique direto no
// cartão resolve a promessa — sem botão "Confirmar" separado, mais rápido pra quem vai marcar vários pontos seguidos.
function escolherAmbientePlanta(atualId){
  const ambientes = ambientesDe();
  if(!ambientes.length){
    return abrirModal({ titulo: "Nenhum ambiente neste projeto ainda", sub: "Crie um ambiente (aba anterior, “＋ Ambiente”) com os móveis daquele ponto antes de legendar a planta.", confirmar: null, cancelar: "Entendi" });
  }
  return abrirModal({
    titulo: "Qual é esse ponto da planta?", sub: "Escolha o ambiente deste projeto que fica nesse espaço — a legenda mostra as fotos dos itens dele.",
    confirmar: null, largo: true,
    corpo: `<div class="cpj-planta-amb-grid">${ambientes.map((amb) => {
      const qtd = amb.itens.reduce((s, i) => s + (Number(i.quantidade) || 1), 0);
      return `<button type="button" class="cpj-planta-amb-card${amb.id === atualId ? " is-active" : ""}" data-amb="${escapeAttr(amb.id)}">${ambienteMosaicoHtml(amb)}<strong>${escapeHtml(amb.nome)}</strong><small>${qtd} ${qtd === 1 ? "item" : "itens"}</small></button>`;
    }).join("")}</div>`,
    onMount({ dialog, fechar }){
      dialog.querySelectorAll("[data-amb]").forEach((btn) => btn.addEventListener("click", () => fechar(btn.dataset.amb)));
    },
  });
}

// Pedido comercial (out/2026): "eu clico e seleciono qual é o formato daquela localidade" — o ponto da planta
// recebe uma das FOTOS RENDERIZADAS do pedido (cada ambiente pode ter várias composições), não só o ambiente.
// Ambiente sem nenhuma foto ainda aparece como cartão simples (a legenda avisa que falta a renderização).
// Devolve { ambienteId, renderId } ou null (cancelou). Fora do pedido continua escolhendo só o ambiente.
async function escolherFormatoPlanta(legenda){
  if(!ctx.pedidoComercial){
    const ambienteId = await escolherAmbientePlanta(legenda?.ambienteId || null);
    return ambienteId ? { ambienteId, renderId: null } : null;
  }
  const ambientes = ambientesDe();
  if(!ambientes.length){
    await abrirModal({ titulo: "Nenhum ambiente neste pedido ainda", sub: "Crie os ambientes e as composições em “Ambientes e lista” antes de legendar a planta.", confirmar: null, cancelar: "Entendi" });
    return null;
  }
  const atualAmb = legenda?.ambienteId || null, atualRender = legenda?.renderId || null;
  const blocos = ambientes.map((amb) => {
    const fotos = (amb.renders || []).filter((r) => r.url);
    const ativoAmb = amb.id === atualAmb;
    const cards = fotos.length
      ? fotos.map((r, i) => {
        const ativo = ativoAmb && (atualRender ? r.id === atualRender : r === renderAtualDoAmbiente(amb));
        const jogos = Number(r.jogos) > 1 ? ` · ${Number(r.jogos)} jogos` : "";
        return `<button type="button" class="cpj-planta-formato${ativo ? " is-active" : ""}" data-amb="${escapeAttr(amb.id)}" data-render="${escapeAttr(r.id)}" aria-label="${escapeAttr(`${amb.nome} · formato ${i + 1}`)}"><img src="${escapeAttr(otimizarFoto(r.url, 520))}" alt="" loading="lazy"><small>Formato ${i + 1}${jogos}</small></button>`;
      }).join("")
      : `<button type="button" class="cpj-planta-formato is-sem-foto${ativoAmb ? " is-active" : ""}" data-amb="${escapeAttr(amb.id)}" data-render=""><span>Sem foto renderizada</span><small>Gere a composição no 3D</small></button>`;
    return `<section class="cpj-planta-formatos-amb"><h4>${escapeHtml(amb.nome)}</h4><div class="cpj-planta-formatos-grid">${cards}</div></section>`;
  }).join("");
  return abrirModal({
    titulo: "Qual é o formato desse ponto?", sub: "Escolha a foto renderizada que vai nesse lugar da planta — ela entra na legenda.",
    confirmar: null, largo: true,
    corpo: `<div class="cpj-planta-formatos">${blocos}</div>`,
    onMount({ dialog, fechar }){
      dialog.querySelectorAll("[data-amb]").forEach((btn) => btn.addEventListener("click", () => fechar({ ambienteId: btn.dataset.amb, renderId: btn.dataset.render || null })));
    },
  });
}

// Fotos GRANDES, sem nenhum card envolvendo o grupo (pedido explícito do usuário, olhando uma planta real já
// impressa: "as fotos precisam ser maiores e precisam ficar fora de qualquer card pra ganhar espaço") — só um
// cabeçalho simples (número + nome do ambiente + remover) com uma linha fina embaixo, e as fotos soltas depois,
// cada uma com um contorno bem discreto (não é uma "caixa", é só a moldura da própria foto). `data-legenda` no
// elemento RAIZ é o que `recalcularPlanta()` usa pra medir a altura de verdade de cada legenda antes de posicionar
// (a quantidade de fotos varia por ambiente, então a altura não é a mesma pra todas).
// Pedido explícito do usuário, com uma foto de referência (uma composição de lounge renderizada em 3D): "eu não
// quero que apareça a fotos os itens soltas, quero que apareça a montagem... isso o próprio sistema registrou em
// 3D" — a legenda passou a mostrar a ÚLTIMA renderização do ambiente (a mesma imagem já salva em `amb.renders` pelo
// 3D Livre, "Renderizar com IA"), não mais um mosaico de fotos avulsas por item. Fallback claro quando
// o ambiente ainda não tem nenhuma renderização — nunca volta a mostrar fotos soltas (foi pedido explicitamente pra
// tirar isso). A lista de nomes (controlada por "Nomes nas legendas") virou texto simples abaixo da imagem, em vez
// de legenda por foto — mesma informação, formato adaptado ao novo layout.
// Sem cabeçalho/card nenhum em volta da foto (pedido explícito: "retire o card em volta da foto, e retire a
// descrição também... bar, lounge, bistros... nosso objetivo é ganhar espaço") — o nome do ambiente não aparece
// mais na legenda, só a foto (e a lista de itens, se "Nomes nas legendas" estiver ligado). O "×" de remover, que
// morava dentro desse cabeçalho, virou um botão flutuando sobre o canto da própria foto (mesmo `.cpj-planta-point-x`
// já usado nos pontos da planta — aparece só no hover, `.cpj-planta-label:hover .cpj-planta-point-x` já cobria
// esse caso). `amb?.nome` continua sendo lido só pro `aria-label` do botão (acessibilidade) e como chave dos dados
// (render/itens), nunca mais impresso na tela.
function legendaLabelHtml(entrada, planta){
  const amb = ambientesDe(planta.projetoLeitura || S.current).find((a) => a.id === entrada.legenda.ambienteId);
  // Foto escolhida para esse ponto (pedido comercial, out/2026); sem escolha ou se ela foi apagada, a mais recente do ambiente.
  const render = (entrada.legenda.renderId && (amb?.renders || []).find((r) => r.id === entrada.legenda.renderId && r.url)) || renderAtualDoAmbiente(amb);
  const itensTexto = (amb?.itens || []).map((linha) => {
    const item = (planta.itemLeitura || ctx.findItem)(linha.item_id);
    const qtd = Number(linha.quantidade) || 1;
    return `${qtd > 1 ? `${qtd}× ` : ""}${escapeHtml(item?.name || "Indisponível")}`;
  }).join(", ");
  return `<div class="cpj-planta-label" data-cpj="planta-legenda-trocar" data-legenda="${escapeAttr(entrada.legenda.id)}" style="width:${larguraLabel(planta, entrada.legenda)}px">
    <button type="button" class="cpj-planta-point-x" data-cpj="planta-legenda-remover" data-legenda="${escapeAttr(entrada.legenda.id)}" aria-label="Remover a legenda de ${escapeAttr(amb?.nome || "ambiente removido")}" title="Remover">×</button>
    <span class="cpj-planta-foto-tamanho"><button type="button" data-cpj="planta-foto-menos" data-legenda="${escapeAttr(entrada.legenda.id)}" aria-label="Diminuir esta foto">\u2212</button><button type="button" data-cpj="planta-foto-mais" data-legenda="${escapeAttr(entrada.legenda.id)}" aria-label="Aumentar esta foto">+</button></span>
    ${render
      ? `<img class="cpj-planta-label-render" src="${escapeAttr(otimizarFoto(render.url, 700))}" alt="" draggable="false">`
      : `<p class="cpj-planta-label-vazio">Sem renderização deste ambiente ainda — gere uma composição no 3D Livre.</p>`}
    ${planta.mostrarNomes && itensTexto ? `<p class="cpj-planta-label-itens">${itensTexto}</p>` : ""}
  </div>`;
}

// Tamanho/posição da PLANTA BAIXA dentro do palco (que agora tem o formato da folha escolhida — ver
// `plantaEditorHtml`). "Cover" — a planta sempre preenche o retângulo inteiro sem sobrar vão, igual object-
// fit:cover — + a posição que a pessoa arrastar (`planta.ajuste`). Não dá pra fazer isso só com CSS (`object-fit`)
// porque o arrasto do usuário precisa compor por CIMA do "cover" — por isso o tamanho final vira pixel calculado
// aqui, não porcentagem do palco.
//
// MIN_PLANTA_OVERSCAN: mesma lição já aprendida noutro ajuste de foto de fundo desta sessão (bug real: "cover"
// puro deixa o eixo mais "apertado" (o que precisou de MENOS
// escala pra cobrir) sem NENHUMA folga pra arrastar; uma planta baixa bem mais larga que alta, numa folha em pé
// (retrato), é exatamente esse caso. Escalar um pouco além do "cover" mínimo garante folga real nos dois eixos
// sempre.
const MIN_PLANTA_OVERSCAN = 1;
function posicionarPlantaImg(planta){
  const stage = document.querySelector("[data-cpj-planta-stage]");
  const img = document.querySelector("[data-cpj-planta-img]");
  if(!stage || !img || !img.naturalWidth || !img.naturalHeight) return;
  const stageRect = { width: stage.offsetWidth, height: stage.offsetHeight };
  if(!stageRect.width || !stageRect.height) return;
  const ajuste = planta.ajuste || { x: 50, y: 50 };
  const escala = Math.min(stageRect.width / img.naturalWidth, stageRect.height / img.naturalHeight) * MIN_PLANTA_OVERSCAN * (ajuste.zoom ?? 1);
  const larguraFinal = img.naturalWidth * escala, alturaFinal = img.naturalHeight * escala;
  // Clampa x/y pro intervalo em que a imagem AINDA cobre o palco inteiro dos dois lados — sem isso, arrastar
  // revelaria uma faixa de fundo vazio além da borda da imagem, já que left/top sozinhos aceitariam qualquer
  // valor 0-100% sem saber se ainda sobra imagem pra cobrir ali. Matemática: com left:{x}%;transform:
  // translate(-50%,-50%), a borda esquerda da imagem fica em (x/100)*larguraPalco - larguraImagem/2 — precisa ser
  // <=0 (cobre até a borda esquerda do palco) e o mesmo espelhado do lado direito; isso dá um intervalo válido
  // `[50-folga,50+folga]` em volta do centro, onde `folga` cresce com o quanto a imagem excede o palco (zero
  // exatamente no "cover" mínimo, sem o overscan de folga).
  // Abaixo do tamanho do recorte, permite mover a imagem dentro dele;
  // acima, limita o arrasto para manter o recorte coberto.
  const folgaX = 50 * Math.abs(larguraFinal / stageRect.width - 1);
  const folgaY = 50 * Math.abs(alturaFinal / stageRect.height - 1);
  ajuste.x = Math.max(50 - folgaX, Math.min(50 + folgaX, ajuste.x));
  ajuste.y = Math.max(50 - folgaY, Math.min(50 + folgaY, ajuste.y));
  img.style.width = `${larguraFinal}px`;
  img.style.height = `${alturaFinal}px`;
  img.style.left = `${ajuste.x}%`;
  img.style.top = `${ajuste.y}%`;
}

// Tamanho do RETÂNGULO da planta e dos PRINTS — por BOTÃO, nunca pela roda do mouse (mesma decisão já tomada, e
// corrigida a pedido do usuário, pro ajuste da foto de fundo do Módulo Lounge). Os dois recalculam a planta
// inteira (não só reposicionam a imagem como o arrasto) porque mudam o TAMANHO do retângulo/das legendas, que
// afeta o empilhamento de todo mundo ao redor — diferente do arrasto, que só move a imagem dentro do MESMO
// retângulo. Faixa BEM larga de propósito (pedido explícito: "quero poder ajustar o tamanho que eu quiser") — de
// quase 1/3 do tamanho original até 2,5× maior, pros dois controles (não só a planta) — mesmos limites de
// `normarFator()` em `normalizarPlanta()`, só repetidos aqui porque o clamp acontece a cada clique, não só na
// hora de carregar/salvar.
function ampliarImagemPlanta(planta, direcao){
  const ajuste = planta.ajuste = normalizarAjustePlanta(planta.ajuste);
  const anterior = ajuste.zoom;
  ajuste.zoom = Math.max(.1, Math.min(5, Math.round((anterior + direcao * .01) * 100) / 100));
  // Amplia ao redor do centro do recorte, preservando o ponto observado após arrastar.
  ajuste.x = Math.max(0, Math.min(100, 50 + (ajuste.x - 50) * ajuste.zoom / anterior));
  ajuste.y = Math.max(0, Math.min(100, 50 + (ajuste.y - 50) * ajuste.zoom / anterior));
  posicionarPlantaImg(planta);
  const rotulo = document.querySelector("[data-cpj-planta-zoom]");
  if(rotulo) rotulo.textContent = `${Math.round(ajuste.zoom * 100)}%`;
  marcarSujo();
}

function redimensionarPlanta(planta, direcao){
  planta.tamanhoPlanta = Math.max(.3, Math.min(2.5, (planta.tamanhoPlanta ?? 1) + direcao * .15));
  marcarSujo();
  recalcularPlanta(planta);
}
function redimensionarPrints(planta, direcao){
  planta.tamanhoPrints = Math.max(.3, Math.min(2.5, (planta.tamanhoPrints ?? 1) + direcao * .15));
  marcarSujo();
  recalcularPlanta(planta);
}

// Único ponto que desenha pontos+linhas+legendas — chamado sempre que algo muda (marcar/apagar/trocar um ponto,
// redimensionar a janela). Posiciona TUDO em pixels relativos a .cpj-planta-frame (não em % da imagem) pra poder
// colocar as legendas FORA da própria planta, na margem ao redor — o ponto em si continua guardado em 0-1
// (proporção da imagem), só a exibição vira pixel na hora de desenhar.
//
// As legendas são medidas de verdade antes de posicionar (2 passos, não 1): a quantidade de fotos de cada ambiente
// varia, então a ALTURA de cada legenda varia — posicionar todas assumindo uma altura fixa faria legendas grandes
// (muitos móveis) sobrepor a vizinha. 1º passo: pinta todas sem posição (só a largura é fixa, `larguraLabel(planta)`),
// deixando o navegador calcular a altura real de cada uma. 2º passo: lê `offsetHeight` de cada uma e só depois
// decide onde cada uma entra, empilhando pela altura medida — sem re-pintar HTML de novo, só ajustando left/top de
// cada elemento já existente. Também é o único lugar que liga/desliga o aviso "nenhum ponto marcado ainda" —
// `plantaEditorHtml()` só desenha esse texto UMA vez, então precisa de alguém atualizando o `hidden` dele sempre
// que a contagem de legendas mudar (criar o 1º ponto, remover o último), não só quando o painel inteiro é refeito.
function escalaVisualPlanta(frame){
  return Number(frame.dataset.escalaVisual) || 1;
}

function enquadrarPlanta(){
  const viewport = document.querySelector("[data-cpj-planta-viewport]");
  const frame = viewport?.querySelector("[data-cpj-planta-frame]");
  if(!frame || !frame.offsetWidth || document.body.classList.contains("cpj-imprimindo-planta")) return;
  const rect = viewport.getBoundingClientRect();
  const altura = rect.height;
  const escala = Math.min(1, Math.max(1, rect.width - 24) / frame.offsetWidth, Math.max(1, altura - 24) / frame.offsetHeight);
  frame.dataset.escalaVisual = String(escala);
  frame.style.left = `${(rect.width - frame.offsetWidth * escala) / 2}px`;
  frame.style.top = `${(altura - frame.offsetHeight * escala) / 2}px`;
  frame.style.transform = `scale(${escala})`;
}

function recalcularPlanta(planta){
  const frame = document.querySelector("[data-cpj-planta-frame]");
  const stage = document.querySelector("[data-cpj-planta-stage]");
  const pointsHost = document.querySelector("[data-cpj-planta-points]");
  const labelsHost = document.querySelector("[data-cpj-planta-labels]");
  const linesHost = document.querySelector("[data-cpj-planta-lines]");
  const paginaEl = document.querySelector("[data-cpj-planta-pagina]");
  if(!frame || !stage || !pointsHost || !labelsHost || !linesHost) return;
  const larguraLabelAtual = larguraLabel(planta);
  // O documento tem coordenadas fixas. Apenas a visualizacao se adapta a tela.
  frame.style.transform = "none";
  const margemLateral = MARGEM_PLANTA_DESKTOP;
  const margemVaziaBase = MARGEM_VAZIA_PLANTA_DESKTOP;
  const { w: papelW } = papelDimensoes(planta.papel);
  const larguraPaginaPx = papelW * PX_POR_MM;
  if(paginaEl) paginaEl.style.width = `${larguraPaginaPx}px`;
  const larguraDesejada = larguraPlanta(planta);
  frame.style.width = `${Math.max(larguraDesejada + margemLateral * 2, larguraPaginaPx)}px`;
  stage.style.width = `${larguraDesejada}px`;
  posicionarPlantaImg(planta);
  // 1ª pintura: margem vertical provisória, só pra descobrir o tamanho da própria imagem — a LARGURA nunca depende
  // do valor vertical (só da margem lateral, fixa), então essa 1ª medição já é definitiva pro eixo horizontal.
  frame.style.padding = `${margemVaziaBase}px ${margemLateral}px`;
  let frameRect = frame.getBoundingClientRect();
  let stageRect = stage.getBoundingClientRect();
  if(!frameRect.width || !stageRect.width) return; // planta ainda não tem layout (imagem não carregou/painel escondido)
  let origem = { left: stageRect.left - frameRect.left, top: stageRect.top - frameRect.top, width: stageRect.width, height: stageRect.height };
  const pxPonto = (ponto) => ({ x: origem.left + ponto.x * origem.width, y: origem.top + ponto.y * origem.height });

  // `<div>`, não `<button>` — precisa aninhar o × de remover, e um botão não pode conter outro elemento interativo
  // (mesma razão já documentada nos blocos do Portal); o × em si é um `<button>` de verdade, focável.
  const entradas = planta.legendas.map((legenda) => ({ legenda, ponto: pxPonto(legenda.ponto) }));

  // Só as SEM posição manual entram no cálculo automático — as arrastadas já sabem onde vão (ver comentário da
  // seção acima).
  const automaticas = entradas.filter((entrada) => !entrada.legenda.pos);
  const manuais = entradas.filter((entrada) => entrada.legenda.pos);

  // Cada legenda automática sai pelo lado da planta mais perto do PONTO clicado (esquerda/direita/cima/baixo).
  const lados = { esquerda: [], direita: [], cima: [], baixo: [] };
  automaticas.forEach((entrada) => {
    const distancias = { esquerda: entrada.ponto.x - origem.left, direita: origem.left + origem.width - entrada.ponto.x, cima: entrada.ponto.y - origem.top, baixo: origem.top + origem.height - entrada.ponto.y };
    const lado = Object.entries(distancias).sort((a, b) => a[1] - b[1])[0][0];
    lados[lado].push(entrada);
  });
  lados.esquerda.sort((a, b) => a.ponto.y - b.ponto.y);
  lados.direita.sort((a, b) => a.ponto.y - b.ponto.y);
  lados.cima.sort((a, b) => a.ponto.x - b.ponto.x);
  lados.baixo.sort((a, b) => a.ponto.x - b.ponto.x);

  // 1º passo: pinta todas (automáticas e manuais) sem posição ainda, só pra medir a altura real de cada uma — ver
  // comentário da função acima.
  labelsHost.innerHTML = entradas.map((entrada) => legendaLabelHtml(entrada, planta)).join("");
  const els = new Map();
  labelsHost.querySelectorAll('[data-cpj="planta-legenda-trocar"]').forEach((el) => els.set(el.dataset.legenda, el));

  // Achado real (usuário reportou a linha "parando antes de encostar na foto"): a foto de cada legenda
  // (`.cpj-planta-label-render`) é uma imagem de rede de verdade (a renderização salva pelo 3D Livre),
  // que leva um tempo real pra carregar — MUITO diferente do resto da planta, que já está tudo pronto na hora. A
  // medição de altura acima (`offsetHeight`) roda na MESMA hora que o HTML é criado, ou seja, ANTES de qualquer
  // foto ter terminado de carregar: um `<img>` sem `width`/`height`/`aspect-ratio` some pra altura ZERO enquanto
  // não carrega (`height:auto` sem nada pra calcular em cima) — a legenda inteira é medida como se fosse só o
  // texto dos itens embaixo, bem mais baixa do que vai ficar de verdade. Como NADA reagia ao carregamento
  // individual de cada foto (só a imagem da PLANTA em si tinha um listener de `load`), a linha e a posição da
  // legenda ficavam PRESAS nessa medição errada pro resto da sessão — mesmo depois da foto aparecer e a legenda
  // crescer na tela, a régua continuava mirando o tamanho antigo. Corrigido re-rodando `recalcularPlanta()`
  // assim que QUALQUER foto ainda não carregada termina (sucesso ou erro, senão uma foto quebrada travaria a
  // régua pra sempre) — debounced num único `requestAnimationFrame` (`fotosPlantaRaf`) pra várias fotos
  // terminando perto uma da outra não disparar um recálculo por cada uma. Uma foto já em cache (comum: a mesma
  // renderização já apareceu no mosaico do diálogo "qual é esse ponto da planta?") never dispara isso —
  // `img.complete` já vem `true` na hora, sem esperar nada.
  labelsHost.querySelectorAll(".cpj-planta-label-render").forEach((img) => {
    if(img.complete) return;
    // Nunca recalcula EM CIMA de um arrasto em andamento — recalcularPlanta() reescreve todo o labelsHost,
    // destruindo o próprio elemento sendo arrastado (mesmo raciocínio já documentado no soltar/arrastar acima).
    // Se uma foto termina de carregar bem nesse meio-tempo, o recálculo só fica adiado (tentando de novo a cada
    // frame) até o arrasto terminar — nunca é perdido, só atrasado.
    const aoCarregar = () => {
      cancelAnimationFrame(fotosPlantaRaf);
      const tentar = () => { if(arrastoLabel){ fotosPlantaRaf = requestAnimationFrame(tentar); return; } recalcularPlanta(planta); };
      fotosPlantaRaf = requestAnimationFrame(tentar);
    };
    img.addEventListener("load", aoCarregar, { once: true });
    img.addEventListener("error", aoCarregar, { once: true });
  });

  // Mede o espaço das composições automáticas antes de reservar margens simétricas.
  // As posições manuais continuam independentes desse empilhamento.
  const alturaNecessaria = (lista) => lista.length ? Math.max(...lista.map((entrada) => els.get(entrada.legenda.id)?.offsetHeight || 110)) + 40 : margemVaziaBase;
  // Planta e folha compartilham o mesmo centro, independentemente do zoom e
  // da quantidade de composições em cada lado. Reserva espaço para a folha inteira.
  const alturaPagina = paginaEl?.getBoundingClientRect().height || 0;
  const margemCentralizada = Math.max(alturaNecessaria(lados.cima), alturaNecessaria(lados.baixo), (alturaPagina - stageRect.height) / 2);
  const margemCima = margemCentralizada;
  const margemBaixo = margemCentralizada;
  frame.style.padding = `${margemCima}px ${margemLateral}px ${margemBaixo}px ${margemLateral}px`;

  // Com a margem final aplicada, remede o frame (só a ALTURA muda — a largura já era definitiva) e recalcula os
  // pontos com a origem atualizada.
  frameRect = frame.getBoundingClientRect();
  stageRect = stage.getBoundingClientRect();
  origem = { left: stageRect.left - frameRect.left, top: stageRect.top - frameRect.top, width: stageRect.width, height: stageRect.height };
  const larguraFrame = frameRect.width, alturaFrame = frameRect.height;
  if(paginaEl){
    const paginaRect = paginaEl.getBoundingClientRect();
    paginaEl.style.left = `${(larguraFrame - paginaRect.width) / 2}px`;
    paginaEl.style.top = `${(alturaFrame - paginaRect.height) / 2}px`;
  }
  entradas.forEach((entrada) => { entrada.ponto = pxPonto(entrada.legenda.ponto); });

  // Sem número nenhum (pedido explícito: "não quero que apareça número na planta, quero que seja somente a
  // linha") — o marcador em si fica invisível por padrão (só a LINHA aparece, inclusive na impressão), revelando um
  // pontinho discreto só no hover/foco, pra ainda dar pra clicar nele no editor sem "pintar" nada na planta.
  let pontosHtml = entradas.map(({ legenda, ponto }) => `<div class="cpj-planta-point" data-cpj="planta-legenda-trocar" data-legenda="${escapeAttr(legenda.id)}" style="left:${ponto.x}px;top:${ponto.y}px"><button type="button" class="cpj-planta-point-x" data-cpj="planta-legenda-remover" data-legenda="${escapeAttr(legenda.id)}" aria-label="Remover este ponto" title="Remover">×</button></div>`).join("");
  if(pontoPendente){
    const p = pxPonto(pontoPendente);
    pontosHtml += `<span class="cpj-planta-point is-pendente" style="left:${p.x}px;top:${p.y}px" aria-hidden="true"></span>`;
  }
  pointsHost.innerHTML = pontosHtml;

  // 2º passo: agora que já sabe a altura de cada uma e a margem final, empilha de verdade (sem sobrepor) e desenha
  // a linha do PONTO exato até o canto/borda mais próximo da legenda — "a linha sai do centro da marcação", pedido
  // explícito (nunca uma borda fixa, pra continuar parecendo natural também nas legendas arrastadas).
  let linhasHtml = "";
  const GAP = 14;
  const linhaPara = (entrada, box) => {
    const alvo = pontoMaisProximoRetangulo(box, entrada.ponto);
    const letra = letraMarcacao(planta.legendas.indexOf(entrada.legenda));
    const detalhes = detalhesConexao(entrada.ponto, alvo);
    linhasHtml += `<g class="cpj-planta-conexao" aria-label="Marcação ${letra}">
      <line data-legenda="${escapeAttr(entrada.legenda.id)}" x1="${entrada.ponto.x}" y1="${entrada.ponto.y}" x2="${alvo.x}" y2="${alvo.y}"/>
      <path class="cpj-planta-seta" d="${detalhes.seta}"/>
      <text class="cpj-planta-letra" data-extremidade="saida" x="${detalhes.saida.x}" y="${detalhes.saida.y}">${letra}</text>
      <text class="cpj-planta-letra" data-extremidade="chegada" x="${detalhes.chegada.x}" y="${detalhes.chegada.y}">${letra}</text>
    </g>`;
  };
  const posicionarLateral = (lista, ladoX) => {
    const alturas = lista.map((entrada) => els.get(entrada.legenda.id)?.offsetHeight || 110);
    const total = alturas.reduce((s, h) => s + h, 0) + GAP * Math.max(0, lista.length - 1);
    let y = Math.max(4, origem.top + origem.height / 2 - total / 2);
    lista.forEach((entrada, i) => {
      const h = alturas[i];
      const top = Math.max(4, Math.min(alturaFrame - h - 4, y));
      const largura = el?.offsetWidth || larguraLabelAtual;
      const left = ladoX === "esquerda" ? 6 : larguraFrame - largura - 6;
      const el = els.get(entrada.legenda.id);
      if(el){ el.style.left = `${left}px`; el.style.top = `${top}px`; }
      linhaPara(entrada, { left, top, width: el?.offsetWidth || larguraLabelAtual, height: h });
      y += h + GAP;
    });
  };
  const posicionarTopoBase = (lista, ladoY) => {
    const total = lista.reduce((t,e)=>t+(els.get(e.legenda.id)?.offsetWidth || larguraLabelAtual),0) + GAP * Math.max(0, lista.length - 1);
    let x = Math.max(4, origem.left + origem.width / 2 - total / 2);
    lista.forEach((entrada) => {
      const el = els.get(entrada.legenda.id);
      const h = el?.offsetHeight || 110;
      const left = Math.max(4, Math.min(larguraFrame - (el?.offsetWidth || larguraLabelAtual) - 4, x));
      const top = ladoY === "cima" ? 4 : Math.max(4, alturaFrame - h - 4);
      if(el){ el.style.left = `${left}px`; el.style.top = `${top}px`; }
      linhaPara(entrada, { left, top, width: el?.offsetWidth || larguraLabelAtual, height: h });
      x += (el?.offsetWidth || larguraLabelAtual) + GAP;
    });
  };
  posicionarLateral(lados.esquerda, "esquerda");
  posicionarLateral(lados.direita, "direita");
  posicionarTopoBase(lados.cima, "cima");
  posicionarTopoBase(lados.baixo, "baixo");

  // Manuais: direto na posição salva (fração do frame) — nunca entram no empilhamento automático.
  manuais.forEach((entrada) => {
    const el = els.get(entrada.legenda.id);
    const left = entrada.legenda.pos.x * larguraFrame, top = entrada.legenda.pos.y * alturaFrame;
    const h = el?.offsetHeight || 110;
    if(el){ el.style.left = `${left}px`; el.style.top = `${top}px`; }
    linhaPara(entrada, { left, top, width: el?.offsetWidth || larguraLabelAtual, height: h });
  });

  linesHost.setAttribute("viewBox", `0 0 ${larguraFrame} ${alturaFrame}`);
  linesHost.innerHTML = linhasHtml;
  linesHost.dataset.modo = planta.marcacao || "ambos";

  const vazio = document.querySelector("[data-cpj-planta-vazio]");
  if(vazio) vazio.hidden = planta.legendas.length > 0;

  // Achado real, reportado pelo usuário vendo a tela publicada: a linha da folha é só REFERÊNCIA (pedido
  // explícito: "a linha sera referencia... eu nao quero que ajuste o tamanho das fotos automaticamente") — nada
  // aqui encolhe/reposiciona sozinho. Em vez disso, quem ultrapassa a folha (a planta ou alguma legenda) fica com
  // contorno VERMELHO, pra pessoa perceber e ajustar manualmente pelos controles de tamanho (Planta/Prints).
  // Comparação em coordenadas de TELA (getBoundingClientRect), não de frame — mais simples e já é exatamente o que
  // "cabe visualmente dentro da folha" significa.
  if(paginaEl){
    const paginaRect = paginaEl.getBoundingClientRect();
    const cabeDentro = (rect) => Boolean(rect.width) && Boolean(paginaRect.width)
      && rect.left >= paginaRect.left - .5 && rect.top >= paginaRect.top - .5
      && rect.right <= paginaRect.right + .5 && rect.bottom <= paginaRect.bottom + .5;
    stage.classList.toggle("is-fora-da-folha", !cabeDentro(stage.getBoundingClientRect()));
    els.forEach((el) => el.classList.toggle("is-fora-da-folha", !cabeDentro(el.getBoundingClientRect())));
  }
  enquadrarPlanta();
}

// Clicar na planta marca um PONTO (não mais arrastar um retângulo — pedido explícito do usuário: "eu dou um clique
// no local de onde eu quero que a linha saia"). Ligado à própria imagem (.cpj-planta-stage): o overlay dos pontos
// fica ACIMA dela na pilha (mesmo empilhamento visual de antes), mas só os pontinhos em si capturam ponteiro — o
// resto tem pointer-events:none — então um clique numa área VAZIA da planta sempre alcança este handler, e um
// clique num ponto JÁ marcado vai pro handler dele (trocar/remover, via `aoClicarOverlay`), nunca os dois ao mesmo
// tempo.
function bindPlantaEditor(planta){
  pararListenersPlanta(); // religando pra ESTA MESMA planta — nunca reseta o modo "Ajustar planta" (ver comentário acima)
  const frame = document.querySelector("[data-cpj-planta-frame]");
  const stage = document.querySelector("[data-cpj-planta-stage]");
  const img = document.querySelector("[data-cpj-planta-img]");
  const labelsHost = document.querySelector("[data-cpj-planta-labels]");
  const linesHost = document.querySelector("[data-cpj-planta-lines]");
  if(!frame || !stage || !img || !labelsHost || !linesHost) return;

  const recalc = () => recalcularPlanta(planta);
  if(img.complete) recalc(); else img.addEventListener("load", recalc, { once: true });

  let resizeRaf = 0;
  const onResize = () => { cancelAnimationFrame(resizeRaf); resizeRaf = requestAnimationFrame(recalc); };
  window.addEventListener("resize", onResize);
  window.visualViewport?.addEventListener("resize", onResize);
  const observer = new ResizeObserver(() => enquadrarPlanta());
  observer.observe(frame.parentElement);
  observer.observe(frame.closest(".cpj-planta-editor").querySelector(".cpj-planta-toolbar"));
  const prepararImpressao = () => prepararImpressaoPlanta(planta);
  window.addEventListener("beforeprint", prepararImpressao);
  window.addEventListener("afterprint", limparImpressaoPlanta);

  const onStageClick = async (event) => {
    if(ajustandoPlanta) return; // nesse modo o clique/arrasto na planta reposiciona a IMAGEM, nunca marca ponto
    const rect = stage.getBoundingClientRect();
    const ponto = { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) };
    pontoPendente = ponto;
    recalcularPlanta(planta); // mostra o ponto marcado enquanto o diálogo de escolher ambiente está aberto (o backdrop é translúcido, dá pra ver por trás) — só limpa "pontoPendente" depois de decidir
    const escolha = await escolherFormatoPlanta(null);
    pontoPendente = null;
    if(escolha?.ambienteId){
      planta.legendas.push({ id: novoId("lg"), ambienteId: escolha.ambienteId, renderId: escolha.renderId, ponto });
      marcarSujo();
    }
    recalcularPlanta(planta);
  };
  stage.addEventListener("click", onStageClick);

  // Modo "Ajustar planta (arrastar)" — pedido explícito do usuário: "eu quero que tenha a opção de eu aumentar ou
  // diminuir o pdf que o decorador enviar dentro desse espaço da folha". Arrastar dentro do palco SEMPRE conflitaria
  // com o clique-pra-marcar-ponto de cima (o mesmo elemento, o mesmo gesto) se não fosse um modo dedicado — mesma
  // solução já usada no ajuste da foto de fundo do Lounge. Só ajusta a IMAGEM, nunca mexe em ponto/legenda nenhum,
  // então não precisa (nem deve) chamar recalcularPlanta() a cada frame do arrasto — só reposiciona a imagem.
  const onStagePointerDown = (event) => {
    if(!ajustandoPlanta || event.button) return;
    event.preventDefault();
    arrastoPlanta = { pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY };
    stage.setPointerCapture(event.pointerId);
    stage.classList.add("is-arrastando-planta");
  };
  const onStagePointerMove = (event) => {
    if(!arrastoPlanta || arrastoPlanta.pointerId !== event.pointerId) return;
    const rect = stage.getBoundingClientRect();
    const dx = event.clientX - arrastoPlanta.lastX, dy = event.clientY - arrastoPlanta.lastY;
    arrastoPlanta.lastX = event.clientX; arrastoPlanta.lastY = event.clientY;
    planta.ajuste.x = Math.max(0, Math.min(100, planta.ajuste.x + (dx / rect.width) * 100));
    planta.ajuste.y = Math.max(0, Math.min(100, planta.ajuste.y + (dy / rect.height) * 100));
    posicionarPlantaImg(planta);
  };
  const onStagePointerUp = (event) => {
    if(!arrastoPlanta || arrastoPlanta.pointerId !== event.pointerId) return;
    arrastoPlanta = null;
    stage.classList.remove("is-arrastando-planta");
    marcarSujo();
  };
  stage.addEventListener("pointerdown", onStagePointerDown);
  stage.addEventListener("pointermove", onStagePointerMove);
  stage.addEventListener("pointerup", onStagePointerUp);
  stage.addEventListener("pointercancel", onStagePointerUp);

  // Arrastar uma legenda (pedido explícito: "quero poder arrastar os blocos pra espalhar melhor"). Delegado no
  // HOST (não em cada `.cpj-planta-label`) porque os elementos são recriados a cada `recalcularPlanta()` — um
  // listener direto neles morreria junto. Durante o arrasto NUNCA chama `recalcularPlanta()` (que destruiria o
  // próprio elemento sendo arrastado) — só move ESSE elemento e SUA linha diretamente; o recálculo completo (que
  // grava a posição definitiva) só roda no soltar.
  const origemAtual = () => {
    const frameRect = frame.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const escala = escalaVisualPlanta(frame);
    return { left: (stageRect.left - frameRect.left) / escala, top: (stageRect.top - frameRect.top) / escala, width: stageRect.width / escala, height: stageRect.height / escala };
  };
  const onLabelsPointerDown = (event) => {
    if(event.button) return;
    const label = event.target.closest(".cpj-planta-label");
    if(!label || event.target.closest(".cpj-planta-point-x, .cpj-planta-foto-tamanho")) return; // clicar no × não inicia arrasto
    const legenda = planta.legendas.find((l) => l.id === label.dataset.legenda);
    if(!legenda) return;
    const labelRect = label.getBoundingClientRect();
    arrastoLabel = { legenda, elemento: label, offsetX: event.clientX - labelRect.left, offsetY: event.clientY - labelRect.top, moveu: false, pointerId: event.pointerId };
    label.setPointerCapture(event.pointerId);
  };
  const onLabelsPointerMove = (event) => {
    if(!arrastoLabel || arrastoLabel.pointerId !== event.pointerId) return;
    const frameRect = frame.getBoundingClientRect();
    const escala = escalaVisualPlanta(frame);
    const left = (event.clientX - frameRect.left - arrastoLabel.offsetX) / escala;
    const top = (event.clientY - frameRect.top - arrastoLabel.offsetY) / escala;
    arrastoLabel.moveu = true;
    arrastoLabel.elemento.style.left = `${left}px`;
    arrastoLabel.elemento.style.top = `${top}px`;
    arrastoLabel.elemento.classList.add("is-arrastando");
    const linha = linesHost.querySelector(`line[data-legenda="${arrastoLabel.legenda.id}"]`);
    if(linha){
      const o = origemAtual();
      const origemPonto = { x: o.left + arrastoLabel.legenda.ponto.x * o.width, y: o.top + arrastoLabel.legenda.ponto.y * o.height };
      const alvo = pontoMaisProximoRetangulo({ left, top, width: arrastoLabel.elemento.offsetWidth, height: arrastoLabel.elemento.offsetHeight }, origemPonto);
      linha.setAttribute("x2", alvo.x); linha.setAttribute("y2", alvo.y);
      atualizarDetalhesConexao(linha, origemPonto, alvo);
    }
  };
  const onLabelsPointerUp = (event) => {
    if(!arrastoLabel || arrastoLabel.pointerId !== event.pointerId) return;
    const { legenda, elemento, moveu } = arrastoLabel;
    arrastoLabel = null;
    elemento.classList.remove("is-arrastando");
    if(moveu){
      legenda.pos = {
        x: Math.max(0, Math.min(1, parseFloat(elemento.style.left) / frame.offsetWidth)),
        y: Math.max(0, Math.min(1, parseFloat(elemento.style.top) / frame.offsetHeight)),
      };
      marcarSujo();
      suprimirProximoClique = true; // um arrasto de verdade ainda dispara um "click" nativo logo depois — sem isso reabriria "trocar ambiente"
      // Adiado pro próximo tick de propósito: recalcularPlanta() reescreve o innerHTML de labelsHost, destruindo o
      // PRÓPRIO elemento que acabou de ser solto — se isso rodasse síncrono aqui dentro, o "click" nativo que o
      // navegador ainda vai disparar por causa deste mesmo gesto (pointerup) não teria mais em cima de quê disparar,
      // e "suprimirProximoClique" nunca seria consumido — ficaria preso em `true` e engoliria o PRÓXIMO clique de
      // verdade da pessoa por engano (achado testando: o clique seguinte simplesmente não abria mais o diálogo).
      setTimeout(() => recalcularPlanta(planta), 0);
    }
  };
  const onLabelsPointerCancel = () => {
    if(!arrastoLabel) return;
    arrastoLabel.elemento.classList.remove("is-arrastando");
    arrastoLabel = null;
    recalcularPlanta(planta);
  };
  const onLabelsClickCapture = (event) => {
    if(suprimirProximoClique){ suprimirProximoClique = false; event.stopPropagation(); event.preventDefault(); }
  };
  labelsHost.addEventListener("pointerdown", onLabelsPointerDown);
  labelsHost.addEventListener("pointermove", onLabelsPointerMove);
  labelsHost.addEventListener("pointerup", onLabelsPointerUp);
  labelsHost.addEventListener("pointercancel", onLabelsPointerCancel);
  labelsHost.addEventListener("click", onLabelsClickCapture, true);

  plantaListenersCleanup = () => {
    window.removeEventListener("resize", onResize);
    window.visualViewport?.removeEventListener("resize", onResize);
    observer.disconnect();
    window.removeEventListener("beforeprint", prepararImpressao);
    window.removeEventListener("afterprint", limparImpressaoPlanta);
    limparImpressaoPlanta();
    cancelAnimationFrame(resizeRaf);
    stage.removeEventListener("click", onStageClick);
    stage.removeEventListener("pointerdown", onStagePointerDown);
    stage.removeEventListener("pointermove", onStagePointerMove);
    stage.removeEventListener("pointerup", onStagePointerUp);
    stage.removeEventListener("pointercancel", onStagePointerUp);
    labelsHost.removeEventListener("pointerdown", onLabelsPointerDown);
    labelsHost.removeEventListener("pointermove", onLabelsPointerMove);
    labelsHost.removeEventListener("pointerup", onLabelsPointerUp);
    labelsHost.removeEventListener("pointercancel", onLabelsPointerCancel);
    labelsHost.removeEventListener("click", onLabelsClickCapture, true);
  };
}

function pintarPlantas(host){
  const planta = plantaAtiva();
  if(!planta){
    limparPlantaListeners(); // saindo do editor de verdade (voltou pra grade) — reseta tudo, inclusive o modo "Ajustar planta"
    host.innerHTML = plantasGridHtml();
    return;
  }
  host.innerHTML = plantaEditorHtml(planta);
  requestAnimationFrame(() => bindPlantaEditor(planta));
}

// Preparo da imagem da planta: PNG (nunca JPEG) — a planta é um desenho de linhas/texto do AutoCAD, e compressão
// com perdas borraria exatamente o que a equipe de montagem precisa ler. Só limita o lado maior (evita subir um
// arquivo gigante do CAD sem necessidade), mantendo a nitidez.
async function prepararImagemPlanta(file, ladoMax = 3000){
  const bitmap = await createImageBitmap(file);
  const escala = Math.min(1, ladoMax / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * escala));
  canvas.height = Math.max(1, Math.round(bitmap.height * escala));
  const c2d = canvas.getContext("2d");
  c2d.fillStyle = "#ffffff"; c2d.fillRect(0, 0, canvas.width, canvas.height);
  c2d.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolve, reject) => canvas.toBlob((saida) => saida ? resolve(saida) : reject(new Error("Não foi possível preparar a imagem.")), "image/png"));
}

async function enviarPlanta(file){
  if(!file || !S.current) return;
  if(!/^image\//.test(file.type)){ ctx.notify({ title: "Arquivo inválido", message: "Envie uma imagem (PNG ou JPEG) exportada da planta.", status: "error" }); return; }
  try{
    const blob = await prepararImagemPlanta(file);
    const empresaId = ctx.getSession().empresa_id;
    const path = `${pastaArquivosProjeto()}/plantas/${crypto.randomUUID()}.png`;
    const { error } = await arquivosProjeto().upload(path, blob, { contentType: "image/png", upsert: false });
    if(error) throw error;
    const { data } = arquivosProjeto().getPublicUrl(path);
    const planta = normalizarPlanta({ nome: `Planta ${plantasDe().length + 1}`, url: data.publicUrl, path });
    S.current.dados.plantas.push(planta);
    S.activePlanta = planta.id;
    if(plantaInline()) S.workTab = "geral";
    marcarSujo(); pintarNavegacao(); pintarPainel();
    if(plantaInline()) document.querySelector(".cpj-plantas-na-lista")?.scrollIntoView({ block: "start" });
  }catch(error){
    ctx.notify({ title: "Não foi possível subir a planta", message: mensagemDe(error), status: "error" });
  }
}

async function trocarImagemPlanta(planta, file){
  if(!file) return;
  if(!/^image\//.test(file.type)){ ctx.notify({ title: "Arquivo inválido", message: "Envie uma imagem (PNG ou JPEG).", status: "error" }); return; }
  try{
    const blob = await prepararImagemPlanta(file);
    const empresaId = ctx.getSession().empresa_id;
    const pathAntigo = planta.path;
    const path = `${pastaArquivosProjeto()}/plantas/${crypto.randomUUID()}.png`;
    const { error } = await arquivosProjeto().upload(path, blob, { contentType: "image/png", upsert: false });
    if(error) throw error;
    const { data } = arquivosProjeto().getPublicUrl(path);
    planta.url = data.publicUrl; planta.path = path;
    marcarSujo(); pintarPainel();
    if(pathAntigo) arquivosProjeto().remove([pathAntigo]).catch(() => {});
  }catch(error){
    ctx.notify({ title: "Não foi possível trocar a imagem", message: mensagemDe(error), status: "error" });
  }
}

async function excluirPlanta(planta){
  const ok = await abrirModal({ titulo: `Excluir “${planta.nome}”?`, sub: "As legendas desta planta somem junto. Os ambientes em si (e os móveis deles) continuam no projeto normalmente.", confirmar: "Excluir planta", perigo: true });
  if(!ok) return;
  S.current.dados.plantas = plantasDe().filter((p) => p.id !== planta.id);
  if(S.activePlanta === planta.id) S.activePlanta = null;
  marcarSujo(); pintarNavegacao(); pintarPainel();
  if(planta.path) arquivosProjeto().remove([planta.path]).catch(() => {});
}

// PDF/imagem = impressão do navegador (mesmo padrão já usado no resto do catálogo, sem gerador de PDF próprio) —
// ver @media print em catalogo-projetos.css, que esconde tudo menos a própria planta com as legendas. O `@page`
// (tamanho/orientação de verdade da folha impressa) é injetado aqui, na hora — precisa bater com o formato que já
// aparece na tela (`planta.papel`/o contorno do palco), senão a pessoa via o contorno certo mas o PDF saía com
// outro tamanho de página.
function limparImpressaoPlanta(){
  document.getElementById("cpjPlantaImpressao")?.remove();
  document.getElementById("cpjPlantaPagina")?.remove();
  document.body.classList.remove("cpj-imprimindo-planta");
}

// Congela o layout visível: a impressão recorta exatamente a referência da folha,
// sem recalcular posições dentro do painel ou encolher conteúdos que ultrapassem a borda.
function prepararImpressaoPlanta(planta){
  if(document.getElementById("cpjPlantaImpressao")) return;
  const r = clonarPlantaFolha(planta);
  if(!r) return;
  const { copia, w, h } = r;
  const impressao = document.createElement("div");
  impressao.id = "cpjPlantaImpressao";
  impressao.style.width = `${w}mm`;
  impressao.style.height = `${h}mm`;
  impressao.appendChild(copia);
  const paginaStyle = document.createElement("style");
  paginaStyle.id = "cpjPlantaPagina";
  paginaStyle.textContent = estilosImpressaoPlanta(planta);
  document.head.appendChild(paginaStyle);
  document.body.appendChild(impressao);
  document.body.classList.add("cpj-imprimindo-planta");
}
// Cópia estática da planta (planta + legendas + linhas) com os estilos copiados, posicionada em relação à folha e
// escalada para o tamanho dela em mm. Usada no "Baixar planta" e dentro do pedido.
// A referência é sempre a folha: as fotos e linhas também podem ocupar a área branca fora da planta central.
function clonarPlantaFolha(planta){
  const frame = document.querySelector("[data-cpj-planta-frame]");
  const pagina = frame?.querySelector("[data-cpj-planta-pagina]");
  if(!frame || !pagina) return;
  const transformTela = frame.style.transform;
  frame.style.transform = "none";
  const folha = pagina.getBoundingClientRect(), quadro = frame.getBoundingClientRect();
  if(!folha.width || !folha.height){ frame.style.transform = transformTela; return; }
  const { w, h } = papelDimensoes(planta.papel);
  const copia = frame.cloneNode(true);
  const originais = [frame, ...frame.querySelectorAll("*")];
  const clones = [copia, ...copia.querySelectorAll("*")];
  originais.forEach((original, i) => {
    const clone = clones[i], estilo = getComputedStyle(original);
    for(const nome of estilo) clone.style.setProperty(nome, estilo.getPropertyValue(nome));
    for(const atributo of [...clone.attributes]){
      if(atributo.name === "id" || atributo.name.startsWith("data-")) clone.removeAttribute(atributo.name);
    }
  });
  // As propriedades lógicas (inset-inline-start, margin-inline…) copiadas do estilo calculado vencem o left/top/margin
  // aplicados abaixo e deixavam a cópia deslocada da folha: tiradas antes.
  const semLogicas = (el) => ["inset", "inset-inline", "inset-block", "inset-inline-start", "inset-inline-end", "inset-block-start", "inset-block-end", "margin-inline", "margin-block", "margin-inline-start", "margin-inline-end", "margin-block-start", "margin-block-end"].forEach((n) => el.style.removeProperty(n));
  semLogicas(copia); semLogicas(copia.querySelector(".cpj-planta-stage"));
  const palco = frame.querySelector(".cpj-planta-stage").getBoundingClientRect();
  Object.assign(copia.querySelector(".cpj-planta-stage").style, {
    position: "absolute", margin: "0", left: `${palco.left - quadro.left}px`, top: `${palco.top - quadro.top}px`,
    width: `${palco.width}px`, height: `${palco.height}px`, boxSizing: "border-box",
  });
  copia.querySelectorAll(".cpj-planta-pagina, .cpj-planta-points, .cpj-planta-point-x, .cpj-planta-foto-tamanho").forEach((el) => el.remove());
  copia.querySelectorAll(".is-fora-da-folha, .cpj-planta-label-render, .cpj-planta-label-vazio").forEach((el) => {
    el.classList.remove("is-fora-da-folha"); el.style.outline = "none";
  });
  Object.assign(copia.style, {
    position: "absolute", margin: "0", left: `${quadro.left - folha.left}px`, top: `${quadro.top - folha.top}px`,
    width: `${quadro.width}px`, height: `${quadro.height}px`, boxSizing: "border-box",
    transformOrigin: `${folha.left - quadro.left}px ${folha.top - quadro.top}px`,
    transform: `scale(${w * PX_POR_MM / folha.width})`,
  });
  frame.style.transform = transformTela;
  return { copia, w, h };
}

async function baixarPlanta(planta){
  const imgs = [...document.querySelectorAll(".cpj-planta-frame img")];
  await Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((resolve) => {
    img.addEventListener("load", resolve, { once: true }); img.addEventListener("error", resolve, { once: true });
  })));
  recalcularPlanta(planta);
  prepararImpressaoPlanta(planta);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    try { window.print(); } finally { limparImpressaoPlanta(); }
  }));
}

// ---------------------------------------------------------------------------------------------------------------
// Aba "Pedido" do pedido comercial (out/2026): só a prévia do pedido, impressão e PDF. A planta (quando houver) entra no
// layout antes do resumo e das parcelas.
// Modelo do pedido com os dados ao vivo da tela do pedido (datas, local, número, status, resumo e parcelas).
function modeloPedidoComercial(dono){
  const campoPai = (id) => window.parent.document.getElementById(id)?.value || "";
  const m = dadosApresentacao(dono, ctx.findItem);
  return { ...m, local: campoPai("localInput") || m.local,
    evento: { ...(m.evento || {}), data_entrega: campoPai("dataEntrega") || m.evento?.data_entrega, hora_entrega: campoPai("horaEntrega") || m.evento?.hora_entrega, data_coleta: campoPai("dataColeta") || m.evento?.data_coleta, hora_coleta: campoPai("horaColeta") || m.evento?.hora_coleta },
    financeiro: window.parent.__pedidoFinanceiroResumo?.() || null, semAviso: true,
    contrato: window.parent.__pedidoContratoAnexado?.() || '',
    numero: window.parent.document.getElementById("orcamentoNumero")?.textContent.trim() || "",
    statusPedido: { chave: campoPai("pedidoStatusComercial") || "orcamento", ate: campoPai("preReservaAte") },
    localEndereco: window.parent.__pedidoLocalAtual?.nome === campoPai("localInput") ? window.parent.__pedidoLocalAtual.endereco : "" };
}
// Desenha a planta (com as legendas e as fotos) numa cópia estática, do tamanho da folha, para entrar no pedido e no PDF.
// Monta o editor fora da tela, espera as imagens, posiciona as legendas e copia com os estilos (mesma técnica do "Baixar planta").
async function plantaFolhaPedido(planta){
  if(!planta?.url) return null;
  const host = document.createElement("div");
  host.className = "cpj-planta-offscreen";
  // A copia nunca fica visivel, mesmo antes do CSS do catalogo carregar.
  host.style.cssText = "position:fixed;left:-30000px;top:0;width:1400px;height:900px;overflow:hidden;pointer-events:none;opacity:0;contain:layout paint";
  host.setAttribute("aria-hidden", "true");
  host.innerHTML = plantaEditorHtml(planta);
  const editor = host.querySelector(".cpj-planta-editor");
  if (editor) editor.style.cssText = "position:absolute;inset:auto;left:0;top:0;width:1400px;height:900px";
  document.body.appendChild(host);
  const espera = (img) => !img || img.complete ? Promise.resolve() : new Promise((ok) => { img.addEventListener("load", ok, { once: true }); img.addEventListener("error", ok, { once: true }); setTimeout(ok, 10000); });
  try{
    await espera(host.querySelector("[data-cpj-planta-img]"));
    recalcularPlanta(planta);
    await Promise.all([...host.querySelectorAll(".cpj-planta-frame img")].map(espera));
    recalcularPlanta(planta);
    const copia = clonarPlantaFolha(planta);
    return copia ? { nome: planta.nome, w: copia.w, h: copia.h, html: copia.copia.outerHTML } : null;
  }catch(error){ console.warn("Planta no pedido:", error); return null; }
  finally{ host.remove(); }
}
let filaPlantasLeitura=Promise.resolve();
export function plantasPedidoLeitura(project,findItem){
  const trabalho=filaPlantasLeitura.then(async()=>{
    const resultado=[];
    for(const origem of project?.dados?.plantas||[]){
      if(!/^https?:\/\//i.test(origem.url||''))continue;
      const planta=normalizarPlanta(structuredClone(origem));planta.projetoLeitura=project;planta.itemLeitura=findItem;
      const folha=await plantaFolhaPedido(planta);if(folha)resultado.push(folha);
    }
    return resultado;
  });
  filaPlantasLeitura=trabalho.catch(()=>[]);return trabalho;
}
const cachePlantasPedido = new Map();
function plantasDoPedido(project){
  const plantas = (project?.dados?.plantas || []).filter((p) => p.url);
  const renders = ambientesDe(project).map((a) => [a.id,a.nome,a.itens,(a.renders || []).map((r) => [r.id,r.url])]);
  const chave = JSON.stringify([plantas, renders]);
  if(!cachePlantasPedido.has(chave)){
    cachePlantasPedido.clear();
    cachePlantasPedido.set(chave,plantasPedidoLeitura(structuredClone(project),ctx.findItem));
  }
  return cachePlantasPedido.get(chave);
}
function opcoesPedidoImpresso(gravar){
  if(gravar){ try{ localStorage.setItem("pedido_mostrar", JSON.stringify(gravar)); }catch{} return gravar; }
  try{ const v = JSON.parse(localStorage.getItem("pedido_mostrar") || "{}"); return { renders: v.renders !== false, planta: v.planta !== false }; }catch{ return { renders: true, planta: true }; }
}
function pintarAbaPedido(host){
  const project = S.current;
  const assinaturaProjeto=JSON.stringify(project.dados);
  const d = ctx.decoradoraPedido?.();
  const decorador = d?.nome ? { nome: d.nome, logo_url: d.foto || "" } : null;
  // empresa congelada no pedido quando ele saiu do orçamento (observacoes.empresa_snapshot)
  let empresa = ctx.getCompany?.();
  try { empresa = window.parent?.__PEDIDO_DADOS_ATUAL?.observacoes?.empresa_snapshot || empresa; } catch (_) {}
  const temPlanta = (project.dados?.plantas || []).some((p) => p.url);
  let model = { ...modeloPedidoComercial(project), plantas: [] };
  // O que entra no pedido impresso (18/11/2026): renderizações e planta podem ficar de fora. Lembrado no navegador.
  const opc = opcoesPedidoImpresso();
  const visivel = () => ({ ...model, plantas: opc.planta ? model.plantas : [], ambientes: opc.renders ? model.ambientes : (model.ambientes || []).map((a) => ({ ...a, imagens: [] })) });
  host.innerHTML = `<section class="cpj-aba-pedido">
    <header class="cpj-aba-pedido-topo">
      ${layoutSeletorHtml(layoutPedido())}
      <fieldset class="cpj-pedido-mostrar"><legend>Mostrar no pedido</legend>
        <label><input type="checkbox" data-pedido-mostrar="renders"${opc.renders ? " checked" : ""}><span>Renderizações</span></label>
        <label><input type="checkbox" data-pedido-mostrar="planta"${opc.planta ? " checked" : ""}><span>Planta</span></label>
      </fieldset>
      <p class="cpj-aba-pedido-status" data-cpj-pedido-status>${temPlanta ? "Preparando a planta…" : ""}</p>
      <div class="cpj-aba-pedido-acoes">
        ${botaoRenderizarProjetoHtml({pedido:true})}
        <button type="button" class="cpj-btn cpj-btn-ghost" data-pedido-imprimir>Imprimir</button>
        <button type="button" class="cpj-btn cpj-btn-primary" data-pedido-pdf>Gerar PDF</button>
        ${typeof window.parent.__pedidoAbrirLink === "function" ? `<button type="button" class="cpj-btn cpj-btn-ghost cpj-btn-link-pedido" data-pedido-link title="Pedido digital: o cliente vê o pedido e paga pelo mesmo link"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/></svg>Link do pedido</button>` : ""}
      </div>
    </header>
    <p class="cpj-modal-error" role="alert" hidden></p>
    <div class="cpj-aba-pedido-papel" data-cpj-pedido-papel>${pedidoPreviewHtml(visivel(), { decorador, empresa })}</div>
  </section>`;
  const redesenhar = () => { const papel = host.querySelector("[data-cpj-pedido-papel]"); if(papel) papel.innerHTML = pedidoPreviewHtml(visivel(), { decorador, empresa }); };
  // O documento acompanha a tela do pedido ao vivo (25/12/2026): mudou a situação, as datas, o local ou o financeiro,
  // o documento muda junto, sem precisar salvar.
  try{
    const docPai = window.parent.document;
    let espera = 0;
    const aoMudar = () => {
      if(!host.isConnected || S.workTab !== "pedido" || S.current !== project){ docPai.removeEventListener("change", aoMudar, true); docPai.removeEventListener("input", aoMudar, true); return; }
      clearTimeout(espera);
      espera = setTimeout(() => {
        if(!host.isConnected || S.workTab !== "pedido") return;
        model = { ...modeloPedidoComercial(project), plantas: model.plantas, pagamentoLink: model.pagamentoLink };
        redesenhar();
      }, 250);
    };
    if(docPai && docPai !== document){
      if(S.pedidoVivo){ docPai.removeEventListener("change", S.pedidoVivo, true); docPai.removeEventListener("input", S.pedidoVivo, true); }
      S.pedidoVivo = aoMudar;
      docPai.addEventListener("change", aoMudar, true); docPai.addEventListener("input", aoMudar, true);
    }
  }catch(_){}
  ligarSeletorLayout(host, redesenhar);
  host.querySelectorAll("[data-pedido-mostrar]").forEach((caixa) => caixa.addEventListener("change", () => { opc[caixa.dataset.pedidoMostrar] = caixa.checked; opcoesPedidoImpresso(opc); redesenhar(); }));
  const acoes=host.querySelector('.cpj-aba-pedido-acoes');
  const link=acoes.querySelector('[data-pedido-link]'),renderizar=acoes.querySelector('[data-pedido-renderizar]');
  if(link)acoes.prepend(link);if(renderizar)acoes.append(renderizar);

  const erro = host.querySelector(".cpj-modal-error");
  const plantasProntas = plantasDoPedido(project).then(async (lista) => {
    if(S.current!==project || assinaturaProjeto!==JSON.stringify(project.dados))return;
    model = { ...model, plantas: lista };
    await window.parent.__pedidoLinkPlantas?.(lista);
    if(!host.isConnected || S.workTab !== "pedido") return;
    redesenhar();
    const st = host.querySelector("[data-cpj-pedido-status]"); if(st) st.textContent = "";
  }).catch(error=>{console.warn('Planta no link:',mensagemDe(error));});
  // QR do link de pagamento no fim do pedido (só existe com contas a receber: pedido reservado e salvo)
  const linkPronto = Promise.resolve(window.parent.__pedidoLinkPagamento?.()).catch(() => null).then((link) => {
    if(!link) return;
    model = { ...model, pagamentoLink: link };
    if(host.isConnected && S.workTab === "pedido") redesenhar();
  });
  const imprimir = async (botao, texto) => {
    botao.disabled = true; botao.textContent = "Preparando…"; erro.hidden = true;
    try{ await Promise.all([plantasProntas, linkPronto]); await imprimirPedido(visivel(), { decorador, empresa }); }
    catch(e){ erro.textContent = e?.message || "Não foi possível gerar o pedido."; erro.hidden = false; }
    finally{ botao.disabled = false; botao.textContent = texto; }
  };
  host.querySelector("[data-pedido-imprimir]").addEventListener("click", (e) => imprimir(e.currentTarget, "Imprimir"));
  host.querySelector("[data-pedido-pdf]").addEventListener("click", (e) => imprimir(e.currentTarget, "Gerar PDF"));
  // Link do pedido (pedido digital + pagamento): a janela é a da tela do pedido (pedido.html), por cima de tudo
  host.querySelector("[data-pedido-link]")?.addEventListener("click", async event => {
    const botao=event.currentTarget;botao.disabled=true;erro.hidden=true;
    try{
      await window.parent.__pedidoAbrirLink?.({preparar:async()=>{
        await salvarAgora();
        if(S.save==='error' || S.save==='dirty')throw Error(S.saveError || 'O projeto ainda não foi salvo.');
        await gravarNoPedidoComercial(project);
      }});
    }catch(e){erro.textContent=mensagemDe(e);erro.hidden=false;}
    finally{botao.disabled=false;}
  });
  const botao = host.querySelector("[data-pedido-renderizar]");
  botao?.addEventListener("click", executarRenderizacaoProjeto);
}

// ---------------------------------------------------------------------------------------------------------------
// Dock (pílula fixa) e botões "＋"
function pintarDock(){
  const dock = $("catalogProjetoDock");
  if(!dock) return;
  const p = S.current;
  if(!S.enabled || !p || S.dockHidden){ dock.classList.add("hidden"); dock.innerHTML = ""; delete dock.dataset.html; medirDock(); return; }
  const amb = ambienteAtivo();
  const total = totalItens(p);
  // Animação no contador quando o total muda (mesmo projeto): o número novo sobe no lugar e o selo dá um pulso
  // com um halo suave. Trocar de projeto não anima (não é "adicionei um item").
  const anterior = S.dockCount;
  S.dockCount = { id: p.id, total };
  const mudou = anterior && anterior.id === p.id && anterior.total !== total;
  const dir = mudou ? (total > anterior.total ? "up" : "down") : "";
  dock.classList.remove("hidden");
  // Pedido comercial (nov/2026): só o ambiente, sem o "Projeto" (o pedido já está na barra de cima), para os itens subirem.
  const html = `${ctx.pedidoComercial ? "" : `<button type="button" class="cpj-dock-main" data-cpj-dock="abrir" title="Abrir o projeto">${fotoCasalDe(p) ? `<span class="cpj-dock-foto"><img src="${escapeAttr(fotoCasalDe(p))}" alt=""></span>` : `<span class="cpj-dock-icon">${ICONE.layers}</span>`}<span class="cpj-dock-text"><small>Projeto</small><strong>${escapeHtml(p.noivos)}</strong></span></button>`}
    <button type="button" class="cpj-dock-amb" data-cpj-dock="ambiente" aria-expanded="${S.dockPop}" aria-haspopup="listbox"><span class="cpj-dock-text"><small>Ambiente</small><strong>${escapeHtml(amb?.nome || "Escolher…")}</strong></span><b class="cpj-dock-count${mudou ? " is-bump" : ""}" data-dir="${dir}" aria-label="${total} itens no projeto"><span>${total}</span></b><i aria-hidden="true">▾</i></button>
    ${S.dockPop ? `<div class="cpj-dock-pop" role="listbox" aria-label="Ambientes do projeto">${ambientesDe(p).map((a) => `<button type="button" role="option" aria-selected="${a.id === S.activeAmb}" class="${a.id === S.activeAmb ? "is-active" : ""}" data-cpj-dock-amb="${escapeAttr(a.id)}"><span>${escapeHtml(a.nome)}</span><b>${a.itens.reduce((s, i) => s + (Number(i.quantidade) || 1), 0)}</b></button>`).join("")}<button type="button" data-cpj-dock="novo-ambiente">＋ Novo ambiente</button>${ctx.pedidoComercial ? "" : `<button type="button" data-cpj-dock="trocar">Trocar de projeto</button>`}</div>` : ""}`;
  // Repintar com o mesmo conteúdo (ex.: salvamento automático logo depois de adicionar) não recria o dock —
  // senão a animação do contador seria cortada no meio.
  const chave = html.replace(" is-bump", "").replace(/ data-dir="\w*"/, "");
  if(!mudou && dock.dataset.html === chave && dock.childElementCount) return;
  dock.dataset.html = chave;
  dock.innerHTML = html;
  medirDock();
}

// A busca do catálogo fica logo abaixo do cabeçalho, à esquerda do dock (pedido do usuário: "coloque esse campo de
// pesquisa do lado de Projeto"). O dock tem largura variável (nome dos noivos/ambiente), então a largura real dele vai
// pra --cpj-dock-w, que o CSS usa como recuo da busca. Sem dock, 0 — a busca vai pro canto direito.
function medirDock(){
  const dock = $("catalogProjetoDock");
  const largura = dock && !dock.classList.contains("hidden") ? Math.ceil(dock.getBoundingClientRect().width) + 12 : 0;
  document.documentElement.style.setProperty("--cpj-dock-w", `${largura}px`);
}

export function setProjetoDockVisible(visivel){
  S.dockHidden = !visivel;
  if(!visivel) S.dockPop = false;
  pintarDock();
}

export function projetoAddMarkup(itemId, tipo = "chip"){
  if(!S.enabled) return "";
  if(tipo === "page"){
    return `<span class="cpj-add-page-wrap"><span class="cpj-add-page-step"><button type="button" class="cpj-add-page-minus" data-projeto-remove hidden aria-label="Tirar 1 do projeto" title="Tirar 1 do projeto">−</button><button type="button" class="cpj-add-page" data-projeto-add><span class="cpj-add-plus" aria-hidden="true">＋</span><span class="cpj-add-label">Adicionar ao projeto</span></button></span><button type="button" class="cpj-add-page-qty" data-projeto-qty title="Digitar a quantidade">Quantidade</button></span>`;
  }
  return `<span class="cpj-add-chip" role="button" tabindex="0" data-projeto-add="${escapeAttr(itemId)}" aria-label="Adicionar ao projeto" title="Adicionar ao projeto"><span class="cpj-add-minus" role="button" tabindex="0" data-projeto-remove hidden aria-label="Tirar 1 do projeto" title="Tirar 1 do projeto">−</span><span class="cpj-add-plus" aria-hidden="true">＋</span><b class="cpj-add-count" role="button" tabindex="0" data-projeto-qty aria-label="Digitar a quantidade" title="Digitar a quantidade">Qtd.</b></span>`;
}

const idDoBotao = (el) => el.dataset.projetoAdd || el.closest("[data-projeto-add]")?.dataset.projetoAdd || el.closest(".cpj-add-chip")?.dataset.projetoAdd || el.closest("[data-product-id]")?.dataset.productId || "";

export function atualizarBotoes(raiz = document){
  if(!S.enabled) return;
  const amb = ambienteAtivo();
  raiz.querySelectorAll("[data-projeto-add]").forEach((el) => {
    const qtd = Number(amb?.itens.find((i) => String(i.item_id) === String(idDoBotao(el)))?.quantidade) || 0;
    el.classList.toggle("is-added", qtd > 0);
    const contador = el.querySelector(".cpj-add-count");
    const textoQtd = qtd ? String(qtd) : "Qtd.";
    if(contador && contador.textContent !== textoQtd) contador.textContent = textoQtd;
    if(contador) contador.setAttribute("aria-label", qtd ? `${qtd} no projeto — digitar a quantidade` : "Digitar a quantidade");
    const rotulo = el.querySelector(".cpj-add-label");
    const texto = qtd ? `No projeto · ${qtd} em ${amb.nome}` : "Adicionar ao projeto";
    if(rotulo && rotulo.textContent !== texto) rotulo.textContent = texto;
  });
  // "−" (tirar 1): só aparece quando o item já está no ambiente.
  raiz.querySelectorAll("[data-projeto-remove]").forEach((el) => {
    const qtd = Number(amb?.itens.find((i) => String(i.item_id) === String(idDoBotao(el)))?.quantidade) || 0;
    el.hidden = !qtd;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Eventos do overlay e do dock
async function aoClicarOverlay(event){
  const pagina=event.target.closest('[data-pa-page]');
  if(pagina){ S.presentationAmb=pagina.dataset.paPage || null; pintarPainel(); document.querySelector('[data-cpj-panel]')?.scrollIntoView({block:'start'}); return; }
  const abrir = event.target.closest("[data-cpj-open]");
  const excluir = event.target.closest("[data-cpj-delete]");
  if(excluir){ event.stopPropagation(); fluxoExcluirProjeto(excluir.dataset.cpjDelete, excluir.dataset.noivos); return; }
  if(event.target.closest("[data-cpj-personalizar],[data-cpj-personalizar-tirar]") && itensTravados()) return;
  const personalizar = event.target.closest("[data-cpj-personalizar]");
  if(personalizar){ event.stopPropagation(); abrirPersonalizar(personalizar.closest("[data-pa-item]")); return; }
  const tirarPers = event.target.closest("[data-cpj-personalizar-tirar]");
  if(tirarPers){ event.stopPropagation(); tirarPersonalizacao(tirarPers.closest("[data-pa-item]")); return; }
  const verPedido = event.target.closest("[data-cpj-ver-pedido]");
  if(verPedido){ event.stopPropagation(); fluxoVerPedido(verPedido.dataset.cpjVerPedido); return; }
  const filtro = event.target.closest("[data-cpj-filter]");
  if(filtro){ S.filter = filtro.dataset.cpjFilter; pintarLista(); return; }
  const aba = event.target.closest("[data-cpj-amb]");
  if(aba){ S.workTab = "ambiente"; S.activeAmb = aba.dataset.cpjAmb; gravarAtivo(); pintarNavegacao(); pintarPainel(); pintarDock(); atualizarBotoes(); return; }
  const worktab = event.target.closest("[data-cpj-worktab]");
  if(worktab){ S.workTab = worktab.dataset.cpjWorktab; pintarNavegacao(); pintarPainel(); pintarDock(); atualizarBotoes(); return; }
  const acao = event.target.closest("[data-cpj]");
  if(acao){
    const tipo = acao.dataset.cpj;
    const linha = acao.closest("[data-cpj-item]");
    const ambId = acao.closest("[data-cpj-target-amb]")?.dataset.cpjTargetAmb || linha?.dataset.paAmb;
    const amb = ambId ? ambientesDe().find(a => a.id === ambId) : ambienteAtivo();
    const itemId = linha?.dataset.cpjItem;
    if(tipo === "apresentacao"){
      await salvarAgora(); S.workTab="apresentacao"; S.presentationAmb=null; pintarNavegacao(); pintarPainel();
    }else if(tipo === "apresentacao-voltar"){
      S.workTab="plantas"; pintarNavegacao(); pintarPainel();
    }else if(tipo === "apresentacao-pdf"){
      acao.disabled=true; acao.textContent='Preparando PDF…';
      try { await salvarAgora(); await imprimirApresentacao(dadosApresentacao(S.current,ctx.findItem)); }
      catch(error){ ctx.notify({title:'Não foi possível gerar o PDF',message:mensagemDe(error),status:'error'}); }
      finally { acao.disabled=false; acao.textContent='Exportar PDF'; }
    }else if(tipo === "novo"){
      const criado = await fluxoCriarProjeto();
      if(criado){ S.view = "work"; pintarTela(); }
    }else if(tipo === "recarregar"){ S.listLoaded = false; pintarLista(); carregarLista().then(pintarLista); }
    else if(tipo === "voltar"){ await salvarAgora(); S.view = "list"; pintarTela(); carregarLista().then(() => { if(S.open && S.view === "list") pintarLista(); }); }
    else if(tipo === "editar-info"){if(ctx.pedidoComercial)ctx.editarPedidoComercial();else fluxoEditarInfo();}
    else if(tipo === "renderizar-projeto"){await executarRenderizacaoProjeto();}
    else if(tipo === "foto-remover"){ event.preventDefault?.(); removerFotoCasal(); }
    else if(tipo === "sublocacao"){ await fluxoSublocacao(); }
    else if(tipo === "terc-remover"){
      const id = acao.closest("[data-terc-id]")?.dataset.tercId;
      S.current.dados.terceirizados = terceirizadosDe().filter((t) => t.id !== id);
      marcarSujo(); pintarPainel();
    }
    else if(tipo === "ir-catalogo-pedido"){ (window.parent.__pedidoAtalho || window.parent.__pedidoIrPara)?.("catalogo"); }
    else if(tipo === "item-transferir" && amb && itemId){ await fluxoTransferirItem(amb,itemId); }
    else if(tipo === "terc-transferir"){
      const linha=acao.closest('[data-terc-id]'),terceiro=terceirizadosDe().find(t=>t.id===linha?.dataset.tercId);
      const origem=ambientesDe().find(a=>a.id===terceiro?.ambiente_id);
      if(origem && terceiro) await fluxoTransferirItem(origem,null,terceiro);
    }
    else if(tipo === "add-componente"){ if(amb && !itensTravados()) fluxoAdicionarComponente(amb); }
    else if(tipo === "add-servico"){ fluxoAdicionarServico(); }
    else if(tipo === "servico-remover"){
      const id = acao.closest("[data-servico-id]")?.dataset.servicoId;
      S.current.dados.servicos = servicosDe().filter((s) => s.id !== id);
      marcarSujo(); pintarPainel();
    }
    else if(tipo === "ver-pedido-comercial"){
      // A prévia do pedido virou a aba "Pedido" (depois de Contrato) — out/2026.
      await salvarAgora(); window.parent.__pedidoIrPara?.("pedido");
    }
    else if(tipo === "enviar"){
      if(ctx.pedidoComercial){if(await beforeLeaveProjetos())await ctx.finalizarPedidoComercial();}
      else fluxoEnviarPedido();
    }
    else if(tipo === "novo-ambiente"){
      const nome = await fluxoAmbiente();
      if(nome){ await criarAmbiente(nome); pintarNavegacao(); pintarPainel(); }
    }else if(tipo === "renomear" && amb){
      const nome = await fluxoAmbiente({ titulo: "Renomear ambiente", nomeAtual: amb.nome, confirmar: "Salvar" });
      if(nome){ amb.nome = nome.slice(0, 60); marcarSujo(); pintarNavegacao(); pintarPainel(); pintarDock(); }
    }else if(tipo === "excluir-ambiente" && amb){
      if(amb.itens?.length && itensTravados()) return;
      const ok = await abrirModal({ titulo: `Excluir “${amb.nome}”?`, sub: "Os móveis e as renderizações deste ambiente saem do projeto.", confirmar: "Excluir ambiente", perigo: true });
      if(ok){
        S.current.dados.ambientes = ambientesDe().filter((a) => a.id !== amb.id);
        if(S.activeAmb === amb.id) S.activeAmb = ambientesDe()[0]?.id || null;
        gravarAtivo(); marcarSujo(); pintarNavegacao(); pintarPainel(); pintarDock(); atualizarBotoes();
      }
    }else if(tipo === "ir-catalogo") ctx.goCatalog();
    else if(tipo === "ir-estudio") ctx.goStudio();
    else if(tipo === "qtd-mais" && amb) mudarSeDisponivel(amb.id, itemId, (Number(amb.itens.find((i) => String(i.item_id) === String(itemId))?.quantidade) || 0) + 1);
    else if(tipo === "qtd-menos" && amb) mudarQuantidade(amb.id, itemId, -1);
    else if(tipo === "item-remover" && amb){
      const nome = ctx.findItem(itemId)?.name || linha?.querySelector('.pa-descricao strong')?.textContent || 'este item';
      const projeto = S.current;
      const ok = await abrirModal({ titulo: 'Excluir item da lista?', sub: `Deseja excluir ${nome} do ambiente ${amb.nome}?`, confirmar: 'Excluir item', cancelar: 'Cancelar', perigo: true });
      if(ok && S.current === projeto) mudarQuantidade(amb.id, itemId, 0, { definir: 0 });
    }
    else if(tipo === "render-ver"){
      const render = amb?.renders.find((r) => r.id === acao.closest("[data-cpj-render]")?.dataset.cpjRender);
      if(temCena(render)) abrirEditorCena(amb, render);
      // Imagem salva antes do editor de cena existir: não tem a cena guardada, só a foto.
      else if(render) abrirModal({ titulo: amb.nome, sub: render.origem, corpo: `<p class="cpj-cena-aviso">Esta imagem foi salva antes da troca de móveis no 3D existir. Para trocar os móveis por aqui, gere a imagem de novo no 3D Livre e salve no projeto.</p><img class="cpj-lightbox" src="${escapeAttr(otimizarFoto(render.url, 1600, 82))}" alt="">`, confirmar: null, cancelar: "Fechar", largo: true });
    }else if(tipo === "render-remover" && amb){
      const projeto=S.current;
      const id = acao.closest("[data-cpj-render]")?.dataset.cpjRender;
      const render = amb.renders.find((r) => r.id === id);
      if(!render) return;
      amb.renders = amb.renders.filter((r) => r.id !== id);
      marcarSujo(); pintarNavegacao(); pintarPainel(); pintarDock();
      try{
        await salvarAgora();
        if(S.save==='error' || S.save==='dirty')throw Error(S.saveError || 'Não foi possível salvar a remoção da imagem.');
        if(ctx.pedidoComercial && window.parent.__PEDIDO_ATUAL_ID)await gravarNoPedidoComercial(projeto);
      }catch(error){ctx.notify({title:'Não foi possível atualizar as imagens do pedido',message:mensagemDe(error),status:'error'});return;}
      const arquivos = [render.path, render.cena?.path].filter(Boolean);
      if(arquivos.length && !ctx.pedidoComercial) arquivosProjeto().remove(arquivos).catch(() => {});
    }else if(tipo === "plantas-voltar"){ S.activePlanta = null; if(plantaInline()) S.workTab = "geral"; pintarPainel(); if(plantaInline()) document.querySelector(".cpj-plantas-na-lista")?.scrollIntoView({ block: "start" }); }
    else if(tipo === "planta-abrir"){ S.activePlanta = acao.dataset.planta; if(plantaInline()) S.workTab = "geral"; pintarPainel(); if(plantaInline()) document.querySelector(".cpj-plantas-na-lista")?.scrollIntoView({ block: "start" }); }
    else if(tipo === "planta-trocar-imagem") document.querySelector("[data-cpj-planta-trocar-input]")?.click();
    else if(tipo === "planta-baixar"){ const planta = plantaAtiva(); if(planta) baixarPlanta(planta); }
    else if(tipo === "planta-excluir"){ const planta = plantaAtiva(); if(planta) excluirPlanta(planta); }
    else if(tipo === "planta-ajuste-toggle"){ ajustandoPlanta = !ajustandoPlanta; pintarPainel(); }
    else if(tipo === "planta-tamanho-mais"){ const planta = plantaAtiva(); if(planta) redimensionarPlanta(planta, 1); }
    else if(tipo === "planta-tamanho-menos"){ const planta = plantaAtiva(); if(planta) redimensionarPlanta(planta, -1); }
    else if(tipo === "planta-zoom-mais"){ const planta = plantaAtiva(); if(planta) ampliarImagemPlanta(planta, 1); }
    else if(tipo === "planta-zoom-menos"){ const planta = plantaAtiva(); if(planta) ampliarImagemPlanta(planta, -1); }
    else if(tipo === "planta-foto-mais" || tipo === "planta-foto-menos"){
      const planta=plantaAtiva(),legenda=planta?.legendas.find(l=>l.id===acao.dataset.legenda);
      if(legenda){legenda.tamanho=normarFator((legenda.tamanho??1)+(tipo === 'planta-foto-mais' ? .1 : -.1),.3,2.5,1);marcarSujo();recalcularPlanta(planta);}
    }
    else if(tipo === "planta-prints-mais"){ const planta = plantaAtiva(); if(planta) redimensionarPrints(planta, 1); }
    else if(tipo === "planta-prints-menos"){ const planta = plantaAtiva(); if(planta) redimensionarPrints(planta, -1); }
    else if(tipo === "planta-legenda-remover"){
      const planta = plantaAtiva();
      if(planta){
        planta.legendas = planta.legendas.filter((l) => l.id !== acao.dataset.legenda);
        marcarSujo(); pintarNavegacao(); recalcularPlanta(planta);
      }
    }else if(tipo === "planta-legenda-trocar"){
      const planta = plantaAtiva();
      const legenda = planta?.legendas.find((l) => l.id === acao.dataset.legenda);
      if(planta && legenda){
        const escolha = await escolherFormatoPlanta(legenda);
        if(escolha?.ambienteId){ legenda.ambienteId = escolha.ambienteId; legenda.renderId = escolha.renderId; marcarSujo(); recalcularPlanta(planta); }
      }
    }
    return;
  }
  if(abrir) abrirProjeto(abrir.dataset.cpjOpen);
}

function aoAlterarOverlay(event){
  // Quantidade de jogos da composição da foto (número no canto da renderização).
  const campoJogos = event.target.closest("[data-cpj-jogos]");
  if(campoJogos){
    const ambId = campoJogos.closest("[data-cpj-target-amb]")?.dataset.cpjTargetAmb;
    const amb = ambId ? ambientesDe().find((a) => a.id === ambId) : ambienteAtivo();
    const render = amb?.renders.find((r) => r.id === campoJogos.closest("[data-cpj-render]")?.dataset.cpjRender);
    if(render) aplicarJogos(amb, render, campoJogos);
    return;
  }
  // Item terceirizado: ambiente, quantidade e valor editáveis na própria linha.
  const campoTerc = event.target.closest("[data-terc-campo]");
  if(campoTerc){
    const t = terceirizadosDe().find((x) => x.id === campoTerc.closest("[data-terc-id]")?.dataset.tercId);
    if(t){
      const campo = campoTerc.dataset.tercCampo, n = Number(String(campoTerc.value).replace(",", "."));
      if(campo === "quantidade") t.quantidade = Math.max(1, Math.min(9999, Math.round(n) || 1));
      if(campo === "valor") t.valor = Math.max(0, Math.round((Number.isFinite(n) ? n : 0) * 100) / 100);
      if(campo === "ambiente_id") t.ambiente_id = campoTerc.value;
      marcarSujo(); pintarPainel();
    }
    return;
  }
  // Serviço adicional: quantidade e valor editáveis na própria linha.
  const campoServico = event.target.closest("[data-servico-campo]");
  if(campoServico){
    const servico = servicosDe().find((s) => s.id === campoServico.closest("[data-servico-id]")?.dataset.servicoId);
    if(servico){
      const campo = campoServico.dataset.servicoCampo;
      const n = Number(String(campoServico.value).replace(",", "."));
      if(campo === "quantidade") servico.quantidade = Math.max(1, Math.min(999, Math.round(n) || 1));
      if(campo === "valor") servico.valor = Math.max(0, Math.round((Number.isFinite(n) ? n : 0) * 100) / 100);
      if(campo === "data" || campo === "hora") servico[campo] = campoServico.value;
      marcarSujo(); pintarPainel();
    }
    return;
  }
  const foto = event.target.closest("[data-cpj-foto-input]");
  if(foto){
    const arquivo = foto.files?.[0];
    foto.value = "";
    if(arquivo) definirFotoCasal(arquivo);
    return;
  }
  const plantaNova = event.target.closest("[data-cpj-planta-nova-input]");
  if(plantaNova){
    const arquivo = plantaNova.files?.[0];
    plantaNova.value = "";
    if(arquivo) enviarPlanta(arquivo);
    return;
  }
  const plantaTrocar = event.target.closest("[data-cpj-planta-trocar-input]");
  if(plantaTrocar){
    const arquivo = plantaTrocar.files?.[0];
    plantaTrocar.value = "";
    const planta = plantaAtiva();
    if(arquivo && planta) trocarImagemPlanta(planta, arquivo);
    return;
  }
  const plantaMarcacao = event.target.closest("[data-cpj-planta-marcacao]");
  if(plantaMarcacao){
    const planta = plantaAtiva();
    if(planta){ planta.marcacao = plantaMarcacao.value; marcarSujo(); recalcularPlanta(planta); }
    return;
  }
  const plantaNomes = event.target.closest("[data-cpj-planta-nomes]");
  if(plantaNomes){
    const planta = plantaAtiva();
    if(planta){ planta.mostrarNomes = plantaNomes.checked; marcarSujo(); recalcularPlanta(planta); }
    return;
  }
  const plantaPapel = event.target.closest("[data-cpj-planta-papel]");
  if(plantaPapel){
    const planta = plantaAtiva();
    // Muda o formato do palco (aspect-ratio) — precisa repintar o painel inteiro (não só recalcularPlanta) porque
    // `plantaEditorHtml()` é quem escreve o `style="aspect-ratio:…"` no palco; um recálculo sozinho não mudaria
    // isso, só reposicionaria pontos/legendas dentro do mesmo formato de antes.
    if(planta){ planta.papel = normalizarPapelPlanta(plantaPapel.value); marcarSujo(); pintarPainel(); }
    return;
  }
  const amb = ambienteAtivo();
  const entrada = event.target.closest("[data-cpj-qtd-input]");
  // Na aba Geral cada linha diz o seu ambiente (data-pa-amb); dentro de um ambiente, é o ativo.
  const ambId = entrada?.closest("[data-pa-amb]")?.dataset.paAmb || amb?.id;
  if(entrada && ambId){
    const itemId = entrada.closest("[data-cpj-item]")?.dataset.cpjItem;
    const valor = Math.max(1, Math.min(999, parseInt(entrada.value, 10) || 1));
    const antes = Number(ambientesDe().find((a) => a.id === ambId)?.itens.find((i) => String(i.item_id) === String(itemId))?.quantidade) || 1;
    entrada.value = String(valor);
    mudarSeDisponivel(ambId, itemId, valor).then((ok) => { if(!ok && entrada.isConnected) entrada.value = String(antes); });
  }
}
function aoDigitarOverlay(event){
  const observacao = event.target.closest('[data-cpj-item-observacao]');
  if(observacao){
    const row = observacao.closest('[data-pa-item]');
    const ambiente = ambientesDe().find(a => a.id === row?.dataset.paAmb);
    const item = ambiente?.itens.find(i => String(i.item_id) === row?.dataset.paItem);
    if(item){
      item.observacao = observacao.value.slice(0,1000);
      observacao.style.height = 'auto';
      observacao.style.height = `${observacao.scrollHeight}px`;
      marcarSujo();
    }
    return;
  }
  const notas = event.target.closest("[data-cpj-notas]");
  const amb = ambienteAtivo();
  if(notas && amb){ amb.notas = notas.value.slice(0, 1000); marcarSujo(); return; }
  const plantaNome = event.target.closest("[data-cpj-planta-nome]");
  if(plantaNome){
    const planta = plantaAtiva();
    if(planta){ planta.nome = plantaNome.value.slice(0, 60); marcarSujo(); }
  }
}

async function aoClicarDock(event){
  const ambiente = event.target.closest("[data-cpj-dock-amb]");
  if(ambiente){ S.activeAmb = ambiente.dataset.cpjDockAmb; S.dockPop = false; gravarAtivo(); pintarDock(); atualizarBotoes(); return; }
  const acao = event.target.closest("[data-cpj-dock]")?.dataset.cpjDock;
  if(!acao) return;
  if(acao === "abrir"){ S.dockPop = false; pintarDock(); ctx.openProjetos({ view: "work" }); }
  else if(acao === "ambiente"){ S.dockPop = !S.dockPop; pintarDock(); }
  else if(acao === "novo-ambiente"){
    S.dockPop = false; pintarDock();
    const nome = await fluxoAmbiente();
    if(nome) await criarAmbiente(nome);
  }else if(acao === "trocar"){ S.dockPop = false; pintarDock(); ctx.openProjetos({ view: "list" }); }
}

// ---------------------------------------------------------------------------------------------------------------
// API pública
export async function escolherProjetoNaEntrada(){
  if(ctx.isStaff() || document.querySelector(".cpj-entry")) return;
  const dialog = document.createElement("section");
  dialog.className = "cpj-entry";
  dialog.setAttribute("aria-labelledby", "cpjEntryTitle");
  dialog.innerHTML = `<div class="cpj-entry-shell">
    <div class="cpj-entry-intro"><h1 id="cpjEntryTitle">Qual história vamos<br><em>criar hoje?</em></h1></div>
    <span class="cpj-entry-rule" aria-hidden="true"></span>
    <div class="cpj-entry-shortcuts">
      <button type="button" class="cpj-entry-action is-primary" data-entry-new><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Novo projeto</button>
      <button type="button" class="cpj-entry-action" data-entry-without><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="13" height="13" rx="2"/><rect x="28" y="7" width="13" height="13" rx="2"/><rect x="7" y="28" width="13" height="13" rx="2"/><path d="M28 34.5h13m-6-6 6 6-6 6"/></svg>Entrar sem projeto</button>
    </div>
    <p class="cpj-entry-error" role="alert"></p>
    <div class="cpj-entry-section"><h2 class="cpj-entry-section-title">Seus projetos</h2>
      <div class="cpj-entry-list" aria-live="polite"><p>Carregando seus projetos…</p></div></div>
  </div>`;
  $("catalogGrid").before(dialog);
  const list = dialog.querySelector(".cpj-entry-list");
  const errorHost = dialog.querySelector(".cpj-entry-error");
  let busy = false;
  const carregar = async () => {
    list.innerHTML = '<p>Carregando seus projetos…</p>';
    await carregarLista();
    if(S.listError){
      list.innerHTML = '<p>Não foi possível carregar seus projetos. <button type="button" data-entry-retry>Tentar novamente</button></p>';
      return;
    }
    list.innerHTML = S.list.length ? S.list.map((p) => `<button type="button" class="cpj-entry-card" data-entry-project="${escapeAttr(p.id)}" aria-label="${escapeAttr(p.noivos)}">
      <span class="cpj-entry-portrait">${p.foto_casal_url ? `<img src="${escapeAttr(otimizarFoto(p.foto_casal_url, 360))}" alt="" loading="lazy">` : `<span aria-hidden="true">${escapeHtml(String(p.noivos || "").trim().slice(0, 1))}</span>`}</span>
      <span class="cpj-entry-meta">${escapeHtml(p.data_evento ? dataLonga(p.data_evento) : "")}${p.local_evento ? `<br>${escapeHtml(p.local_evento)}` : ""}</span>
    </button>`).join("") : '<p class="cpj-entry-empty">Você ainda não tem projetos. Comece um novo acima.</p>';
  };
  dialog.addEventListener("error", event => {
    if(event.target.tagName === "IMG") event.target.replaceWith(document.createTextNode("♡"));
  }, true);
    dialog.addEventListener("click", async event => {
      if(busy) return;
      const projectButton = event.target.closest("[data-entry-project]");
      const retry = event.target.closest("[data-entry-retry]");
      const create = event.target.closest("[data-entry-new]");
      const without = event.target.closest("[data-entry-without]");
      if(!projectButton && !retry && !create && !without) return;
      busy = true;
      errorHost.textContent = "";
      dialog.setAttribute("aria-busy", "true");
      dialog.querySelectorAll("button").forEach(button => button.disabled = true);
      try{
        if(retry){ await carregar(); return; }
        await salvarAgora();
        if(S.save === "error" || S.save === "dirty") throw new Error("Salve as alterações do projeto atual antes de trocar.");
        if(without){
          S.current = null; S.activeAmb = null; S.dockPop = false;
          gravarAtivo(); pintarDock(); atualizarBotoes();
        }else if(create){
          if(!await fluxoCriarProjeto()) return;
        }else{
          const project = await carregarProjeto(projectButton.dataset.entryProject);
          if(!dialog.isConnected) return;
          const previous = lerAtivo();
          definirAtual(project, previous?.id === project.id ? previous.amb : null);
        }
        if(!dialog.isConnected) return;
        ctx.goCatalog();
        dialog.remove();
      }catch(error){ errorHost.textContent = mensagemDe(error); }
      finally{
        busy = false;
        dialog.removeAttribute("aria-busy");
        dialog.querySelectorAll("button").forEach(button => button.disabled = false);
      }
    });
    await carregar();
}

export async function openCatalogProjetos({ view = "list", workTab = null } = {}){
  if(ctx.pedidoComercial && ["geral", "plantas", "pedido"].includes(workTab)){S.workTab=workTab;S.activePlanta=null;}
  S.open = true;
  S.dockPop = false;
  S.view = (view === "work" || ctx.pedidoComercial) && S.current ? "work" : "list";
  pintarTela();
}

export function closeCatalogProjetos(){
  S.open = false;
  limparPlantaListeners();
  salvarAgora();
}

export async function beforeLeaveProjetos(){
  await salvarAgora();
  return S.save !== 'error' && S.save !== 'dirty';
}

export async function backCatalogProjetos(){
  if(!S.open || S.view!=='work') return false;
  if(!(await beforeLeaveProjetos())) return true;
  if(ctx.pedidoComercial){ctx.goCatalog();return true;}
  if(S.workTab==='apresentacao'){
    if(S.presentationAmb) S.presentationAmb=null;
    else S.workTab='geral'; // as plantas ficam embaixo da Lista Completa
  }else if(S.workTab==='plantas' && S.activePlanta){ S.activePlanta=null; S.workTab='geral'; }
  else if(S.workTab!=='geral') S.workTab='geral'; // Geral é a aba de entrada: voltar de qualquer outra cai nela, e dela sai pra lista
  else { S.view='list'; pintarTela(); return true; }
  pintarNavegacao(); pintarPainel(); return true;
}

export function initCatalogProjetos(contexto){
  ctx = contexto; autor3d();
  S.enabled = true;
  carregarPersonalizacoes(); // o botão "Personalizar" da página do item precisa saber quais itens têm cartela
  const overlay = $("catalogProjetos");
  if(overlay) configurarImagensRender(overlay, { recuperar: recuperarFoto3D });
  overlay?.addEventListener("click", aoClicarOverlay);
  overlay?.addEventListener("keydown", (event) => {
    if((event.key === "Enter" || event.key === " ") && event.target.matches?.("[data-cpj-open]")){ event.preventDefault(); aoClicarOverlay({ target: event.target, stopPropagation(){}, preventDefault(){} }); }
  });
  overlay?.addEventListener("change", aoAlterarOverlay);
  overlay?.addEventListener("input", aoDigitarOverlay);
  overlay?.addEventListener('error',event=>{
    // Renderizações (.cpj-render) têm tratamento próprio (nova tentativa e "Tentar novamente", configurarImagensRender) —
    // desde que entraram na Lista Completa do pedido, este aviso genérico não pode trocá-las antes.
    if(event.target.tagName!=='IMG' || !event.target.closest('.pa-geral,.pa-apresentacao') || event.target.closest('.cpj-render')) return;
    const vazio=document.createElement('span'); vazio.className='pa-vazio'; vazio.textContent='Imagem indisponível';
    event.target.replaceWith(vazio);
  },true);
  window.addEventListener('beforeunload',event=>{
    if(renderizandoProjeto || recuperandoFoto3D || ['dirty','saving','error'].includes(S.save) || document.getElementById('studioRenderButton')?.disabled){ event.preventDefault(); event.returnValue=''; }
  });
  $("catalogProjetoDock")?.addEventListener("click", aoClicarDock);
  document.addEventListener("click", (event) => {
    // composedPath() (e não target.closest): o clique no próprio dock já re-desenhou o HTML dele, então o elemento
    // clicado pode ter saído do documento antes deste listener rodar — e aí "fora do dock" seria um falso positivo.
    if(S.dockPop && !event.composedPath().some((el) => el.id === "catalogProjetoDock")){ S.dockPop = false; pintarDock(); }
  });

  // "＋" dos itens (grade, mosaico, página do item): capturado ANTES do clique do card/seção inteira.
  document.addEventListener("click", (event) => {
    const menos = event.target.closest("[data-projeto-remove]");
    if(menos){
      event.preventDefault(); event.stopPropagation();
      const id = idDoBotao(menos);
      if(id) removerItem(id);
      return;
    }
    const qtd = event.target.closest("[data-projeto-qty]");
    if(qtd){
      event.preventDefault(); event.stopPropagation();
      const id = idDoBotao(qtd);
      if(id) abrirQtdPop(qtd.closest(".cpj-add-chip") || qtd, id);
      return;
    }
    const botao = event.target.closest("[data-projeto-add]");
    if(!botao) return;
    event.preventDefault(); event.stopPropagation();
    const id = idDoBotao(botao);
    if(id) adicionarItem(id);
  }, true);
  document.addEventListener("keydown", (event) => {
    if((event.key === "Enter" || event.key === " ") && event.target.matches?.("[data-projeto-add],[data-projeto-qty],[data-projeto-remove]") && event.target.tagName !== "BUTTON"){
      event.preventDefault(); event.target.click();
    }
  }, true);
  // "Salvar no projeto" dos diálogos de resultado de IA (3D Livre, tecido) — e do "Tirar print" do 3D
  // Livre, que reaproveita o MESMO diálogo/botão com uma imagem só (ver tirarPrintComposicao()).
  document.addEventListener("click", (event) => {
    const botao = event.target.closest("[data-projeto-save-render]");
    if(!botao) return;
    event.preventDefault();
    const img = $(botao.dataset.img);
    salvarRender({ src: img?.currentSrc || img?.src, origem: botao.dataset.origem, botao });
  });
  window.catalogRegisterRenderItems = registrarItensDaRenderizacao;
  window.catalogPrepararRenderPedido = async () => {
    if(!ctx.pedidoComercial)return null;
    if(!window.parent.__PEDIDO_ATUAL_ID && !await window.parent.__salvarPedidoOperacional?.({silencioso:true}))throw Error('Salve o pedido antes de renderizar.');
    const project=S.current, amb=ambienteAtivo();
    if(!project || !amb)throw Error('Selecione um ambiente do pedido antes de renderizar.');
    return async (src,cena,objects) => {
      const id=novoId('r'),chave=prefixoRenderPendente(project)+id;
      const render={id,url:src,origem:'Renderização IA',cena:{tipo:'ia',snapshot:structuredClone(cena.snapshot)},criado_em:new Date().toISOString(),atualizado_em:new Date().toISOString(),criado_por:autor3d(),ia_por:autor3d(),ia_em:new Date().toISOString()};
      const blob=await paraJpeg(src);
      await guardarRenderPendente({chave,ambId:amb.id,render,automatico:true,imagemPendente:true,imagemBlob:blob});
      const imagem=await subirImagemRender(project,blob);Object.assign(render,imagem);
      await guardarRenderPendente({chave,ambId:amb.id,render,automatico:true});
      amb.renders.push(render);
      const contagem=new Map();
      for(const o of objects || []){const item=String(o.itemId || o.id || '');if(item)contagem.set(item,(contagem.get(item)||0)+1);}
      levarMoveisParaAmbiente(amb,[...contagem].map(([id,quantidade])=>({id,quantidade})));
      await ctx.salvarPedidoComercial(project);await gravarNoPedidoComercial(project);
      await removerRenderPendente(chave);
      if(S.current===project){pintarDock();atualizarBotoes();}
    };
  };
  // "Adicionar ao projeto" do 3D Livre (substitui o antigo "Tirar print"): a foto da composição + os móveis dela vão
  // direto pra janela de escolher projeto/ambiente, sem a tela intermediária de resultado.
  window.catalogAddCompositionToProject = (src, origem = "3D Livre") => salvarRender({ src, origem, titulo: "Adicionar ao projeto", confirmar: "Adicionar ao projeto", sub: "Escolha o projeto e o ambiente desta composição.", comImagem: true });
  document.addEventListener("visibilitychange", () => { if(document.visibilityState === "hidden") salvarAgora(); else sinalPresenca(true); });
  setInterval(() => sinalPresenca(true), 60000);
  window.catalogAssistenteProjeto = assistenteProjeto;
  // Tecla + no catálogo cria um ambiente (nov/2026): sem projeto aberto, primeiro escolhe/cria o projeto.
  window.catalogNovoAmbiente = async () => {
    if(!S.current){ await garantirDestino({ titulo: "Adicionar ao projeto", confirmar: "Continuar", sempre: true }); return; }
    const nome = await fluxoAmbiente();
    if(!nome) return;
    await criarAmbiente(nome);
    if(S.open && S.view === "work"){ pintarNavegacao(); pintarPainel(); }
    ctx.notify?.({ title: "Ambiente criado", message: nome + " · os próximos itens entram nele", status: "done" });
  };

  // Os "＋" são desenhados junto com o HTML dos cards; quando o conteúdo do catálogo troca, marca os já adicionados.
  const grade = $("catalogGrid");
  if(grade){
    let agendado = false;
    new MutationObserver(() => {
      if(agendado) return;
      agendado = true;
      requestAnimationFrame(() => { agendado = false; atualizarBotoes(grade); });
    }).observe(grade, { childList: true, subtree: true });
  }

  // Retoma o projeto em que a pessoa estava (segundo plano — nunca atrasa o catálogo).
  const ativo = lerAtivo();
  if(!ctx.pedidoComercial && (ctx.isStaff() || ctx.restaurarAtivo) && ativo?.id){
    carregarProjeto(ativo.id).then((project) => definirAtual(project, ativo.amb)).catch(() => { try{ localStorage.removeItem(chaveAtivo()); }catch{} });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Ponte com a assistente comercial (catalogo-assistente.mjs): ela lê o projeto aberto e devolve "ações" que caem aqui,
// pelos MESMOS caminhos do "＋"/quantidade (mudarQuantidade → autosave). Nada é gravado por fora do autosave.
const assistenteProjeto = {
  baseRevisao(){
    return {projeto:structuredClone(S.current),pai:window.parent.__pedidoHelenaEstado?.()};
  },
  prepararRevisao(acoes,base){
    if(!ctx.pedidoComercial || itensTravados())throw Error('Este pedido não está disponível para alterações pela Helena.');
    if(JSON.stringify(S.current)!==JSON.stringify(base?.projeto))throw Error('O pedido mudou durante a análise. Peça à Helena para revisar novamente.');
    return {...prepararRevisaoPedido(S.current,acoes,id=>ctx.findItem(id)),pai:base.pai};
  },
  async salvarRevisao(revisao,evidencia){
    if(!ctx.pedidoComercial || itensTravados())throw Error('O pedido não está disponível para alterar os itens.');
    if(JSON.stringify(S.current)!==revisao.base)throw Error('O pedido mudou depois da análise. Peça uma nova revisão.');
    if(typeof window.parent.__pedidoSalvarRevisaoHelena!=='function')throw Error('Recarregue o pedido para habilitar a revisão da Helena.');
    clearTimeout(S.saveTimer);if(S.savePromise)await S.savePromise;
    const r=await window.parent.__pedidoSalvarRevisaoHelena(revisao,evidencia);
    S.current=normalizar(revisao.projeto);S.save='saved';S.saveError='';
    pintarDock();atualizarBotoes();pintarEstadoSalvo();if(S.open && S.view==='work')pintarPainel();
    return r;
  },
  retrato(){
    const p = S.current;
    if(!p) return null;
    const decorador=ctx.pedidoComercial?ctx.decoradoraPedido?.():ctx.getDecorator?.();
    return { id: p.id, noivos: p.noivos, data_evento: p.data_evento, local_evento: p.local_evento, evento: p.dados?.evento || {}, status: p.status, ambiente_ativo: S.activeAmb,decorador:decorador||null,
      ambientes: ambientesDe(p).map((amb) => ({ id: amb.id, nome: amb.nome, itens: amb.itens.map((i) => {
        const item=ctx.findItem(String(i.item_id)),preco=Number.isFinite(item?.rentalPrice)?item.rentalPrice:null;
        return { item_id: String(i.item_id), quantidade: Number(i.quantidade) || 1,valor_unitario:preco===null?null:preco+(i.personalizacao_id?(Number(i.personalizacao_valor)||0):0),foto_url:i.personalizacao_foto||item?.photo||'' };
      }) })) };
  },
  async montarPlanta(acao){
    if(!S.current || itensTravados())throw Error('O pedido não está disponível para alterar os itens.');
    const project=structuredClone(S.current);
    const chave=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
    for(const area of acao.ambientes||[]){
      let amb=project.dados.ambientes.find(a=>chave(a.nome)===chave(area.nome));
      if(!amb){amb={id:novoId('a'),nome:area.nome,itens:[],renders:[],notas:''};project.dados.ambientes.push(amb);}
      for(const linha of area.itens){
        if(!ctx.findItem(linha.item_id) || !Number.isInteger(linha.quantidade) || linha.quantidade<1 || linha.quantidade>999)throw Error('A montagem contém um item inválido.');
        const item=amb.itens.find(i=>String(i.item_id)===String(linha.item_id));
        if(item)item.quantidade=linha.quantidade;
        else amb.itens.push({item_id:linha.item_id,quantidade:linha.quantidade});
      }
    }
    project.dados.montagem_planta={ambientes:acao.ambientes,observacoes:acao.observacoes,atualizado_em:new Date().toISOString()};
    S.current=normalizar(project);marcarSujo();await salvarAgora();
    if(S.save!=='saved')throw Error(S.saveError || 'A lista aguarda salvamento.');
    if(ctx.pedidoComercial){
      if(!window.parent.__PEDIDO_ATUAL_ID && !await window.parent.__salvarPedidoOperacional?.({silencioso:true}))throw Error('A lista foi montada, mas faltam dados obrigatórios para salvar o pedido.');
      await gravarNoPedidoComercial(S.current);
    }
    pintarDock();atualizarBotoes();if(S.open && S.view==='work')pintarPainel();
    return {ok:true};
  },
  async quantidade({ item_id, quantidade, ambiente }){
    if(!S.current) throw new Error("Abra ou crie um projeto primeiro.");
    const nome = String(ambiente || "").trim();
    let amb = nome ? ambientesDe().find((a) => a.nome.trim().toLowerCase() === nome.toLowerCase()) : ambienteAtivo();
    if(!amb && nome) amb = await criarAmbiente(nome);
    if(!amb) throw new Error("O projeto não tem ambientes.");
    if(S.activeAmb !== amb.id){ S.activeAmb = amb.id; gravarAtivo(); pintarDock(); atualizarBotoes(); }
    const antes = Number(amb.itens.find((i) => String(i.item_id) === String(item_id))?.quantidade) || 0;
    mudarQuantidade(amb.id, item_id, 0, { definir: Math.max(0, Math.min(999, Number(quantidade) || 0)) });
    return { ambiente: amb.nome, antes, desfazer: () => mudarQuantidade(amb.id, item_id, 0, { definir: antes }) };
  },
  async usarProjeto(id){
    if(S.current?.id === id) return;
    await salvarAgora();
    definirAtual(await carregarProjeto(id), null);
    S.list = []; S.listLoaded = false;
  },
  enviarPedido(){ return S.current ? fluxoEnviarPedido() : null; },
  // Ambiente vazio criado pela Helena (out/2026: ela punha uma mesa "da cabeça dela" pra conseguir criar o espaço).
  async criarAmbiente(nome){
    if(!S.current) throw new Error("Abra ou crie um projeto primeiro.");
    const n = String(nome || "").trim().slice(0, 60);
    if(!n) return null;
    let amb = ambientesDe().find((a) => a.nome.trim().toLowerCase() === n.toLowerCase());
    const novo = !amb;
    if(!amb) amb = await criarAmbiente(n);
    else if(S.activeAmb !== amb.id){ S.activeAmb = amb.id; gravarAtivo(); pintarDock(); atualizarBotoes(); }
    if(S.view === "work" && $("catalogProjetos")?.querySelector("[data-cpj-nav]")){ pintarNavegacao(); pintarPainel(); }
    return { ambiente: amb.nome, novo };
  },
  // A Helena abre e fecha a VERSÃO FINAL do pedido (a mesma prévia do "Ver pedido e PDF": fotos, renderizações e valores).
  async verPedido(abrir, { naConversa = false } = {}){
    if(!abrir){ S.previaHelena?.close(); S.previaHelena = null; document.querySelectorAll("dialog.cpj-order-preview.is-flutuante[open]").forEach((d) => d.close()); return true; }
    const project = S.current;
    if(!project) return false;
    document.querySelectorAll("dialog.cpj-order-preview.is-flutuante[open]").forEach((d) => d.close());
    const d = ctx.pedidoComercial ? ctx.decoradoraPedido?.() : null;
    const model = ctx.pedidoComercial ? modeloPedidoComercial(project) : dadosApresentacao(project, ctx.findItem);
    model.plantas = await plantasDoPedido(project);
    if(S.current !== project) return false;
    if(ctx.pedidoComercial) model.pagamentoLink = await Promise.resolve(window.parent.__pedidoLinkPagamento?.()).catch(() => null);
    const opc = opcoesPedidoImpresso();
    if(!opc.planta) model.plantas = [];
    if(!opc.renders) model.ambientes = model.ambientes.map(a => ({ ...a, imagens: [] }));
    if(S.current !== project) return false;
    S.previaHelena?.close();
    S.previaHelena = abrirVisualizacaoPedido({ titulo: project.noivos || "Pedido", model,
      decorador: d?.nome ? { nome: d.nome, logo_url: d.foto || "" } : ctx.getDecorator?.(), empresa: ctx.getCompany?.(), flutuante: !naConversa,
      onMount: naConversa ? ({dialog}) => dialog.classList.add('cpj-order-helena') : null });
    return true;
  },
  async atualizarEvento({ data_evento, local_evento, evento, noivos }){
    const p = S.current;
    if(!p) throw new Error("Abra um projeto primeiro.");
    if(data_evento) p.data_evento = data_evento;
    if(local_evento) p.local_evento = local_evento;
    if(evento) p.dados.evento = evento;
    if(noivos !== undefined) p.noivos = nomePadraoProjeto(noivos, p.dados.evento, p.local_evento);
    marcarSujo(); pintarCabecalho(); pintarDock();
    await salvarAgora();
  },
};

export async function definirProjetoComercialPedido(project){
  const semReposicao=(project.dados?.terceirizados||[]).filter(t=>t.valor_reposicao==null&&t.terceirizado_id);
  if(semReposicao.length){
    const {data,error}=await ctx.supabase.from('terceirizacao_itens').select('id,valor_reposicao').eq('empresa_id',ctx.getSession()?.empresa_id).in('id',semReposicao.map(t=>t.terceirizado_id));
    if(error)throw error;
    semReposicao.forEach(t=>{const item=(data||[]).find(i=>String(i.id)===String(t.terceirizado_id));if(item)t.valor_reposicao=Number(item.valor_reposicao)||0;});
  }
  definirAtual(normalizar(project));
  try{
    const pendentes=await listarRendersPendentes(prefixoRenderPendente(project));
    if(!pendentes.length)return;
    for(const pendente of pendentes){
      const amb=ambientesDe(project).find(a=>a.id===pendente.ambId);
      if(!amb)continue;
      if(pendente.imagemPendente)Object.assign(pendente.render,await subirImagemRender(project,pendente.imagemBlob || pendente.render.url));
      const render=amb.renders.find(r=>r.id===pendente.render.id);
      if(render && (!render.atualizado_em || render.atualizado_em<=pendente.render.atualizado_em))Object.assign(render,pendente.render);
      else if(!render)amb.renders.push(pendente.render);
      if(pendente.automatico){
        const contagem=new Map();
        for(const objeto of pendente.render.cena?.snapshot?.objects || []){const id=String(objeto.itemId || '');if(id)contagem.set(id,(contagem.get(id)||0)+1);}
        levarMoveisParaAmbiente(amb,[...contagem].map(([id,quantidade])=>({id,quantidade})));
      }
    }
    marcarSujo();await salvarAgora();
    if(S.save!=='saved')throw Error(S.saveError || 'Salvamento pendente.');
    await gravarNoPedidoComercial(project);
    for(const pendente of pendentes)await removerRenderPendente(pendente.chave);
  }catch(error){ctx.notify({title:'Renderizações aguardando confirmação',message:mensagemDe(error),status:'error'});}
}
export async function sincronizarProjetoComercialPedido(meta = {}){
  await salvarAgora();
  if(S.save === 'error' || S.save === 'dirty')throw new Error(S.saveError || 'Não foi possível atualizar os itens do pedido.');
  if(S.current) Object.assign(S.current, meta);
  return S.current;
}
