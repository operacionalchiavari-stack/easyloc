/* =====================================================
   EQUIPE E VEÍCULOS DO EVENTO (dez/2026)
   O cliente (ou o local do evento) pede ao Comercial quem vai trabalhar e as placas dos caminhões. O Comercial abre
   este documento na Central de Pedidos, no mesmo visual do pedido (faixa com logo, decorador solicitante, nº do pedido),
   e envia: Baixar PDF ou Copiar para o WhatsApp.
   Os dados vêm da escala do Painel Logístico no momento em que o documento é aberto (RPC pedido_equipe_evento):
   mudou na Logística, o próximo documento já sai com a equipe nova.
   Entrega = pessoas da etapa de Montagem (sem montagem, as do Carregamento) + caminhões do Carregamento e da Montagem.
   Coleta  = pessoas da Desmontagem (sem ela, as do Descarregamento) + caminhões da Desmontagem e do Descarregamento.
   Serviços adicionais com etapa (ex.: Montagem extra) entram como seção própria.
   Fotos: funcionário = foto do Cadastro de Funcionários (bucket privado, link assinado), senão a da conta (avatares),
   senão as iniciais; freelancer = foto do cadastro dele; caminhão = foto do cadastro do caminhão.
===================================================== */
import { imprimirDocumento } from "../Catalogo/projeto-apresentacao.mjs?v=20261219-um-clique";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const dataBr = (d) => (d ? new Date(String(d).slice(0, 10) + "T12:00:00").toLocaleDateString("pt-BR") : "");
const diaSemana = (d) => (d ? new Date(String(d).slice(0, 10) + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long" }) : "");
const iniciais = (n) => String(n || "").replace(/\(.*?\)/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase() || "?";
const nomeLimpo = (n) => String(n || "").replace(/\s*\((?:responsavel|responsável)[^)]*\)\s*$/i, "").trim();
const placaFmt = (p) => { const t = String(p || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); return t.length === 7 ? t.slice(0, 3) + "-" + t.slice(3) : t; };
const TIPO_SERVICO = { montagem: "Montagem", desmontagem: "Desmontagem", carregamento: "Carregamento", descarregamento: "Descarregamento", outra: "Serviço" };

function carregaImagem(url) {
  if (!url) return Promise.resolve(false);
  return new Promise((ok) => { const i = new Image(); const t = setTimeout(() => ok(false), 8000); i.onload = () => { clearTimeout(t); ok(true); }; i.onerror = () => { clearTimeout(t); ok(false); }; i.src = url; });
}

// junta as etapas no documento: entrega, coleta e os serviços com etapa
function montarSecoes(etapas) {
  const normais = etapas.filter((e) => !e.servico), servicos = etapas.filter((e) => e.servico);
  const doTipo = (t) => normais.filter((e) => e.tipo === t);
  const unir = (lista, campo, chave) => { const m = new Map(); lista.forEach((e) => (e[campo] || []).forEach((x) => { const k = chave(x); if (!m.has(k)) m.set(k, x); else if (x.papel === "responsavel") m.set(k, x); })); return [...m.values()]; };
  const pessoaChave = (p) => p.funcionario_id || "n:" + nomeLimpo(p.nome).toLowerCase();
  const camChave = (c) => c.placa || c.codigo || c.modelo;
  function secao(titulo, subtitulo, trabalho, transporte) {
    const base = trabalho.length ? trabalho : transporte;
    if (!base.length) return null;
    const ref = trabalho[0] || transporte[0];
    const pessoas = unir(trabalho.length ? trabalho : transporte, "pessoas", pessoaChave).sort((a, b) => (b.papel === "responsavel") - (a.papel === "responsavel"));
    return { titulo, subtitulo, data: ref.data, hora: ref.hora, pessoas, caminhoes: unir([...transporte, ...trabalho], "caminhoes", camChave) };
  }
  return [
    secao("Entrega e montagem", "Equipe que vai ao local montar o evento", doTipo("montagem"), doTipo("carregamento")),
    secao("Coleta e desmontagem", "Equipe que vai ao local desmontar e recolher", doTipo("desmontagem"), doTipo("descarregamento")),
    ...servicos.map((e) => secao(e.nome || TIPO_SERVICO[e.tipo] || "Serviço", "Serviço adicional · " + (TIPO_SERVICO[e.tipo] || "Serviço"), [e], []))
  ].filter(Boolean);
}

// resolve a foto de cada pessoa antes de desenhar (o PDF não pode ficar com imagem quebrada)
async function resolverFotos(sb, empresaId, secoes) {
  const pessoas = secoes.flatMap((s) => s.pessoas), paths = [...new Set(pessoas.map((p) => p.foto_path).filter(Boolean))];
  const assinadas = new Map();
  if (paths.length) {
    try { const { data } = await sb.storage.from("funcionarios-fotos").createSignedUrls(paths, 3600); (data || []).forEach((f) => { if (f.signedUrl) assinadas.set(f.path, f.signedUrl); }); } catch (_) { /* sem acesso: cai na foto da conta */ }
  }
  const cache = new Map();
  const escolher = async (p) => {
    const candidatos = [p.foto_url, p.foto_path && assinadas.get(p.foto_path), p.funcionario_id && sb.storage.from("avatares").getPublicUrl(empresaId + "/" + p.funcionario_id + ".jpg").data?.publicUrl].filter(Boolean);
    for (const u of candidatos) { if (!cache.has(u)) cache.set(u, carregaImagem(u)); if (await cache.get(u)) return u; }
    return "";
  };
  await Promise.all(pessoas.map(async (p) => { p.foto = await escolher(p); }));
  await Promise.all(secoes.flatMap((s) => s.caminhoes).map(async (c) => { c.foto = (await carregaImagem(c.foto_url)) ? c.foto_url : ""; }));
}

function pessoaHtml(p) {
  const resp = p.papel === "responsavel";
  return `<li class="eqv-pessoa${resp ? " is-resp" : ""}"><span class="eqv-foto">${p.foto ? `<img src="${esc(p.foto)}" alt="">` : `<i>${esc(iniciais(nomeLimpo(p.nome)))}</i>`}</span><span class="eqv-pessoa-txt"><strong>${esc(nomeLimpo(p.nome))}</strong><small>${resp ? "Responsável" : esc(p.funcao || "Equipe")}</small></span></li>`;
}
function caminhaoHtml(c) {
  return `<li class="eqv-caminhao"><span class="eqv-cam-foto">${c.foto ? `<img src="${esc(c.foto)}" alt="">` : `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17h2l1-4h9l2 4h4v-4l-3-4h-4"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/><path d="M6 13V7h9v6"/></svg>`}</span>
    <div class="eqv-cam-info"><strong>${esc(c.modelo || "Caminhão")}</strong>${c.terceirizado ? `<small>Terceirizado${c.empresa ? " · " + esc(c.empresa) : ""}</small>` : ""}</div><span class="eqv-placa">${c.placa ? esc(placaFmt(c.placa)) : "Sem placa"}</span></li>`;
}
function secaoHtml(s) {
  const quando = [s.data ? diaSemana(s.data).replace(/^./, (x) => x.toUpperCase()).replace(/-feira$/, "") + ", " + dataBr(s.data).slice(0, 5) : "", s.hora ? "chegada " + s.hora : ""].filter(Boolean).join(" · ");
  return `<section class="eqv-secao"><header class="eqv-secao-cab"><h3>${esc(s.titulo)}</h3>${quando ? `<span class="eqv-quando">${esc(quando)}</span>` : ""}</header>
    <h4>Equipe <span>${s.pessoas.length} ${s.pessoas.length === 1 ? "pessoa" : "pessoas"}</span></h4>
    ${s.pessoas.length ? `<ul class="eqv-pessoas">${s.pessoas.map(pessoaHtml).join("")}</ul>` : `<p class="eqv-vazio">Equipe ainda não definida.</p>`}
    <h4>Veículos <span>${s.caminhoes.length} ${s.caminhoes.length === 1 ? "veículo" : "veículos"}</span></h4>
    ${s.caminhoes.length ? `<ul class="eqv-caminhoes">${s.caminhoes.map(caminhaoHtml).join("")}</ul>` : `<p class="eqv-vazio">Veículo ainda não definido.</p>`}</section>`;
}

// Duas colunas: a 1ª seção (Entrega) numa, a 2ª (Coleta) na outra, e cada serviço extra na coluna mais curta
// (peso = linhas de pessoas + veículos), para a folha não ficar com vão e caber numa página.
function colunas(secoes) {
  if (secoes.length < 2) return [secoes];
  const peso = (s) => 3 + Math.max(1, Math.ceil(s.pessoas.length / 2)) + Math.max(1, s.caminhoes.length);
  const cols = [[secoes[0]], [secoes[1]]], soma = [peso(secoes[0]), peso(secoes[1])];
  secoes.slice(2).forEach((s) => { const i = soma[0] <= soma[1] ? 0 : 1; cols[i].push(s); soma[i] += peso(s); });
  return cols;
}

// Topo e bloco do local próprios (dez/2026, "alinhe e deixe mais bonito"): a faixa encosta nas bordas do papel, logo à
// esquerda, decorador no meio e o tipo do documento à direita; o local numa linha larga com as três datas ao lado.
function topoHtml(empresa, decorador, numero) {
  const nome = empresa?.nome || "Chiavari";
  const logo = empresa?.logo_url
    ? `<img class="eqv-logo" src="${esc(empresa.logo_url)}" alt="${esc(nome)}" onload="if(this.naturalWidth&amp;&amp;this.naturalWidth/this.naturalHeight&lt;1.6)this.classList.add('is-quadrada')">`
    : `<strong class="eqv-marca">${esc(nome)}</strong>`;
  const dec = decorador?.nome
    ? `<div class="eqv-decorador">${decorador.logo_url ? `<img src="${esc(decorador.logo_url)}" alt="">` : `<i>${esc(iniciais(decorador.nome))}</i>`}<div><span>Decorador solicitante</span><strong>${esc(decorador.nome)}</strong></div></div>`
    : "<div></div>";
  return `<header class="eqv-topo"><div class="eqv-topo-logo">${logo}</div>${dec}<div class="eqv-topo-doc"><span>Equipe e veículos</span><strong>Pedido Nº ${esc(numero || "—")}</strong></div></header>`;
}

export function documentoEquipeHtml(dados, { empresa = null, decorador = null } = {}) {
  const p = dados.pedido || {}, secoes = dados.secoes || [];
  const dataEvento = [p.data_evento, p.data_evento_fim].filter(Boolean).map(dataBr).join(" a ");
  const agora = new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  const quando = (d, h) => esc([dataBr(d), h].filter(Boolean).join(" às ") || "—");
  return `<article class="eqv-paper" aria-label="Equipe e veículos do evento">${topoHtml(empresa, decorador, p.numero)}
    <section class="eqv-evento">
      <div class="eqv-local"><span>Local do evento</span><h2>${esc(p.local_nome || "Não informado")}</h2>${p.endereco ? `<p>${esc(p.endereco)}</p>` : ""}</div>
      <dl class="eqv-datas"><div><dt>Evento</dt><dd>${esc(dataEvento || "—")}</dd></div><div><dt>Entrega</dt><dd>${quando(p.data_entrega, p.horario_entrega)}</dd></div><div><dt>Coleta</dt><dd>${quando(p.data_coleta, p.horario_coleta)}</dd></div></dl>
    </section>
    ${secoes.length ? `<div class="eqv-secoes" style="--eqv-n:${Math.min(secoes.length, 2)}">${colunas(secoes).map((c) => `<div class="eqv-coluna">${c.map(secaoHtml).join("")}</div>`).join("")}</div>` : `<p class="eqv-vazio eqv-vazio-geral">A equipe e os veículos deste evento ainda não foram definidos pela nossa logística.</p>`}
    <p class="eqv-rodape">Equipe e veículos que vão ao local do evento, para a liberação de acesso. Gerado em ${esc(agora)}; em caso de alteração, enviaremos a versão atualizada.</p>
  </article>`;
}

function textoWhatsapp(dados) {
  const p = dados.pedido || {}, linhas = [`*Equipe e veículos · Pedido ${p.numero || ""}*`, [p.local_nome, [p.data_evento, p.data_evento_fim].filter(Boolean).map(dataBr).join(" a ")].filter(Boolean).join(" · ")];
  for (const s of dados.secoes || []) {
    linhas.push("", `*${s.titulo}*${s.data ? " — " + dataBr(s.data) + (s.hora ? " às " + s.hora : "") : ""}`);
    linhas.push(...(s.pessoas.length ? s.pessoas.map((x) => "• " + nomeLimpo(x.nome) + (x.papel === "responsavel" ? " (responsável)" : "")) : ["• Equipe ainda não definida"]));
    if (s.caminhoes.length) linhas.push(...s.caminhoes.map((c) => "🚚 " + (c.placa ? placaFmt(c.placa) : "placa não cadastrada") + (c.modelo ? " · " + c.modelo : "")));
  }
  if (!(dados.secoes || []).length) linhas.push("", "A equipe ainda não foi definida pela logística.");
  return linhas.join("\n");
}

async function carregar(sb, empresaId, pedidoId) {
  const [{ data, error }, { data: empresa }] = await Promise.all([
    sb.rpc("pedido_equipe_evento", { p_empresa: empresaId, p_pedido: pedidoId }),
    sb.from("empresas").select("nome,logo_url").eq("id", empresaId).maybeSingle()
  ]);
  if (error) throw error;
  const dados = { pedido: data?.pedido || {}, secoes: montarSecoes(data?.etapas || []) };
  await resolverFotos(sb, empresaId, dados.secoes);
  const foto = String(dados.pedido.cliente_foto || "");
  const decorador = dados.pedido.cliente_nome ? { nome: dados.pedido.cliente_nome, logo_url: /^https?:/i.test(foto) && (await carregaImagem(foto)) ? foto : "" } : null;
  return { dados, empresa: empresa || null, decorador };
}

export async function abrirEquipeEvento({ sb, empresaId, pedidoId }) {
  const dialog = document.createElement("dialog");
  dialog.className = "cpj-modal is-wide cpj-order-preview is-so-documento eqv-dialog";
  dialog.setAttribute("aria-label", "Equipe e veículos do evento");
  dialog.innerHTML = `<form class="cpj-modal-form" method="dialog" novalidate>
    <div class="cpj-modal-body"><p class="eqv-carregando">Buscando a escala da logística…</p></div><p class="cpj-modal-error" role="alert" hidden></p>
    <footer><span class="eqv-status" role="status"></span><button type="button" class="cpj-btn cpj-btn-ghost" data-eqv-whats disabled>Copiar para o WhatsApp</button><button type="button" class="cpj-btn cpj-btn-ghost cpj-btn-link" data-eqv-pdf disabled>Baixar PDF</button><button type="button" class="cpj-btn cpj-btn-ghost" data-eqv-fechar>Fechar</button></footer></form>`;
  document.body.appendChild(dialog);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  dialog.querySelector("[data-eqv-fechar]").addEventListener("click", () => dialog.close());
  dialog.showModal();
  const erro = dialog.querySelector(".cpj-modal-error"), status = dialog.querySelector(".eqv-status");
  let atual;
  try {
    atual = await carregar(sb, empresaId, pedidoId);
    dialog.querySelector(".cpj-modal-body").innerHTML = documentoEquipeHtml(atual.dados, atual);
    dialog.querySelectorAll("[data-eqv-whats],[data-eqv-pdf]").forEach((b) => { b.disabled = false; });
  } catch (e) {
    dialog.querySelector(".cpj-modal-body").innerHTML = "";
    erro.textContent = "Não foi possível montar o documento: " + (e?.message || e); erro.hidden = false;
    return dialog;
  }
  dialog.querySelector("[data-eqv-whats]").addEventListener("click", async () => {
    const t = textoWhatsapp(atual.dados);
    try { await navigator.clipboard.writeText(t); } catch (_) { const a = document.createElement("textarea"); a.value = t; document.body.append(a); a.select(); document.execCommand("copy"); a.remove(); }
    status.textContent = "Texto copiado. Cole na conversa com o cliente.";
  });
  dialog.querySelector("[data-eqv-pdf]").addEventListener("click", async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Preparando PDF…"; erro.hidden = true;
    try {
      const css = new URL("equipe-evento.css?v=20261202-bonito", import.meta.url).href;
      const tema = window.__COMPANY_THEME || {}, cor = (v, f) => (/^#[0-9a-f]{6}$/i.test(v || "") ? v : f);
      const p = atual.dados.pedido;
      await imprimirDocumento(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Equipe e veículos — Pedido ${esc(p.numero || "")}</title><link rel="stylesheet" href="${esc(css)}"><style>:root{--color-sidebar:${cor(tema.cor_sidebar, "#5a5a55")};--el-button-primary-bg:${cor(tema.cor_destaque, "#7d603d")}}</style></head><body class="eqv-impressao">${documentoEquipeHtml(atual.dados, atual)}</body></html>`);
    } catch (err) { erro.textContent = err?.message || "Não foi possível gerar o PDF."; erro.hidden = false; }
    finally { b.disabled = false; b.textContent = "Baixar PDF"; }
  });
  return dialog;
}
