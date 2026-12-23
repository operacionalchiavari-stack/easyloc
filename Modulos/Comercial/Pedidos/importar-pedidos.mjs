// Importação dos pedidos do sistema anterior (dez/2026): PDF → Helena lê (pedido-importador) → uma pessoa confere com o
// PDF ao lado → OK → pedido_importacao_confirmar cria o pedido e registra quem conferiu. Sem o OK nada vira pedido.
import * as C from "./importar-core.mjs?v=20261222-zerado";
import { paginasDoPdf, hashDoArquivo, mostrarPdf } from "./importar-pdf.mjs?v=20261221-lupa";
import { buscarTodos } from "../../../js/core/buscarTodos.mjs";
import { abrirCadastroDoPedido } from "../../../js/pedido/pedido.cadastro.mjs";
import { abrirCatalogoImportacao } from "./importar-catalogo.mjs?v=20261221-catalogo";

const $ = (id) => document.getElementById(id), sb = window.supabaseClient;
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dia = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
const quando = (d) => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const hoje = () => new Date().toLocaleDateString("sv-SE");
const avisar = (m, tipo = "erro") => window.alerta(m, "Importar pedidos", tipo);
const uuid = () => crypto.randomUUID();
const S = { empresa: "", lista: [], aba: "conferir", itens: [], porId: new Map(), sublocados: [], sublocadosPorId: new Map(), clientes: [], locais: [], codigos: {}, numeros: new Set(), x: null, c: null, principal: null, estoqueHtml: "", pdfUrl: "", timer: 0, lendo: new Set(), fila: [], ativos: 0 };
const ABAS = [["conferir", "Para conferir"], ["lendo", "Lendo"], ["abastecido", "No sistema"], ["descartado", "Descartados"]];
const VAZIO = { conferir: "Nenhum pedido esperando conferência.", lendo: "Nenhum arquivo sendo lido.", abastecido: "Nenhum pedido importado ainda.", descartado: "Nada descartado." };
const grupo = (x) => (x.status === "erro" ? "lendo" : x.status);

// ---------------------------------------------------------------- fila
async function carregarLista() {
  const { data, error } = await buscarTodos(() => sb.from("pedido_importacoes")
    .select("id,arquivo_nome,arquivo_path,status,erro,numero_origem,pedido_id,enviado_por,enviado_por_nome,enviado_em,conferido_por_nome,conferido_em,descartado_por_nome,descartado_motivo,comentario,comentario_por,comentario_nome,comentario_em,cliente:leitura->>cliente,data_evento:leitura->>data_evento,local:leitura->entrega->>local_nome,total:leitura->valor_total,divergencias:leitura->divergencias")
    .eq("empresa_id", S.empresa).order("enviado_em").order("id"));
  if (error) { avisar("Não foi possível carregar a fila. " + error.message); return; }
  S.lista = data;
  S.travas = window.EasyLocTrava ? await window.EasyLocTrava.ativas(S.empresa, "importacao") : new Map();
  pintarLista();
}
function travadoPorOutro(id) { const t = S.travas?.get(id); return t && t.usuario_id !== window.__CONTEXT?.usuario_id ? t : null; }
function enviadoPorHtml(x) {
  const nome = x.enviado_por_nome || "Usuário", iniciais = nome.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  let foto = "";
  try { if (x.enviado_por) foto = sb.storage.from("avatares").getPublicUrl(`${S.empresa}/${x.enviado_por}.jpg`).data?.publicUrl || ""; } catch (_) {}
  return `<div class="ip-usuario"><span class="ip-avatar" aria-hidden="true">${esc(iniciais)}${foto ? `<img src="${esc(foto)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</span><span>${esc(nome)}<small>${quando(x.enviado_em)}</small></span></div>`;
}
function comQuemHtml(x) {
  const t = S.travas?.get(x.id); if (!t) return '<span class="ip-livre">Livre</span>';
  const eu = t.usuario_id === window.__CONTEXT?.usuario_id, nome = eu ? "Você" : t.nome || "Outra pessoa";
  const iniciais = String(t.nome || "?").trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  let foto = ""; try { foto = sb.storage.from("avatares").getPublicUrl(`${S.empresa}/${t.usuario_id}.jpg`).data?.publicUrl || ""; } catch (_) {}
  return `<div class="ip-usuario ip-com${eu ? " eu" : ""}" title="${esc(t.nome)} está com este pedido aberto"><span class="ip-avatar" aria-hidden="true">${esc(iniciais)}${foto ? `<img src="${esc(foto)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</span><span>${esc(nome)}<small>conferindo desde ${new Date(t.desde).toDateString() === new Date().toDateString() ? new Date(t.desde).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : quando(t.desde)}</small></span></div>`;
}
function linhaLista(x) {
  const parado = x.status === "erro" || (x.status === "lendo" && !S.lendo.has(x.id) && Date.now() - new Date(x.enviado_em) > 240000);
  const doNome = C.lerNomeArquivo(x.arquivo_nome), num = C.numeroBase(x.numero_origem) || doNome?.numero || "";
  const repetido = x.status === "conferir" && num && S.lista.some((y) => y.id !== x.id && ["conferir", "abastecido"].includes(y.status) && C.numeroBase(y.numero_origem) === num);
  const sit = x.status === "abastecido" ? `<b>${esc(x.conferido_por_nome)}</b><small>${quando(x.conferido_em)}</small>`
    : x.status === "descartado" ? `${esc(x.descartado_motivo)}<small>${esc(x.descartado_por_nome)}</small>`
    : x.status === "erro" ? `<span class="ip-s e">${esc(x.erro || "Não foi possível ler")}</span>`
    : x.status === "lendo" ? `<span class="ip-s l">${parado ? "Leitura interrompida" : S.fila.some((f) => f.id === x.id) ? "Na fila" : "A Helena está lendo…"}</span>`
    : repetido ? `<span class="ip-s r">O pedido ${esc(num)} apareceu mais de uma vez: confira um e descarte o outro</span>`
    : x.divergencias?.length ? '<span class="ip-s v">Os valores não fecharam: confira com atenção</span>' : '<span class="ip-s c">Aguardando conferência</span>';
  const com = x.status === "conferir" ? travadoPorOutro(x.id) : null;
  const acao = x.status === "abastecido" && x.pedido_id ? `<a class="ip-b" href="pedido.html?pedido=${x.pedido_id}&modo=editar">Abrir pedido</a>`
    : parado ? `<button type="button" class="ip-b" data-reler="${x.id}">Ler de novo</button>` : "";
  const clica = x.status === "conferir" ? ` class="ip-linha-abre" data-conferir="${x.id}" tabindex="0" title="Abrir para conferir"` : "";
  const com_ = window.FinanceiroComentarios ? window.FinanceiroComentarios.botao(x, "importacao") : "";
  return `<tr${clica}><td class="ip-td-num">${com_}<span class="ip-num">${esc(num || "—")}</span></td><td>${esc(x.cliente || doNome?.cliente || x.arquivo_nome)}</td><td>${dia(x.data_evento || doNome?.data)}</td><td>${esc(x.local || doNome?.local || "—")}</td><td class="d">${x.total ? brl(x.total) : "—"}</td><td>${enviadoPorHtml(x)}</td>${S.aba === "conferir" ? `<td>${comQuemHtml(x)}</td>` : ""}<td>${sit}</td>${S.aba === "conferir" ? "" : `<td class="d">${acao}</td>`}</tr>`;
}
function pintarLista(forcar) {
  // Com uma observação sendo escrita na lista, a atualização automática espera (senão apagaria o texto).
  if (!forcar && $("ipTabela").querySelector(".fin-com-ed")) return;
  const n = (k) => S.lista.filter((x) => grupo(x) === k).length;
  $("ipAbas").innerHTML = ABAS.map(([k, r]) => `<button type="button" role="tab" aria-selected="${S.aba === k}" data-aba="${k}">${r}${n(k) ? ` <i class="ip-n">${n(k)}</i>` : ""}</button>`).join("");
  const linhas = S.lista.filter((x) => grupo(x) === S.aba);
  if (S.aba === "abastecido") linhas.reverse();
  $("ipTabela").innerHTML = !linhas.length ? `<p class="ip-vazio">${VAZIO[S.aba]}</p>`
    : `<table class="ip-tab"><thead><tr><th>Nº</th><th>Cliente</th><th>Evento</th><th>Local</th><th class="d">Total</th><th>Enviado por</th>${S.aba === "conferir" ? "<th>Com quem está</th>" : ""}<th>${S.aba === "abastecido" ? "Conferido por" : "Situação"}</th>${S.aba === "conferir" ? "" : "<th></th>"}</tr></thead><tbody>${linhas.map(linhaLista).join("")}</tbody></table>`;
}

// ---------------------------------------------------------------- envio e leitura (2 por vez)
async function receber(arquivos) {
  const todos = [...arquivos], pdfs = todos.filter((f) => /\.pdf$/i.test(f.name)), erros = [];
  if (pdfs.length < todos.length) erros.push(`${todos.length - pdfs.length} arquivo(s) não são PDF`);
  $("ipArquivos").value = "";
  let n = 0;
  for (const f of pdfs) {
    $("ipEnvio").hidden = false; $("ipEnvio").textContent = `Enviando ${++n} de ${pdfs.length}: ${f.name}`;
    try {
      if (f.size > 20 * 1024 * 1024) throw new Error("passa de 20 MB");
      const path = `${S.empresa}/${uuid()}.pdf`, hash = await hashDoArquivo(f);
      const { data: ja } = await sb.from("pedido_importacoes").select("enviado_por_nome").eq("empresa_id", S.empresa).eq("arquivo_hash", hash).neq("status", "descartado").limit(1);
      if (ja?.length) throw new Error(`já foi enviado por ${ja[0].enviado_por_nome}`);
      const up = await sb.storage.from("pedidos-importados").upload(path, f, { contentType: "application/pdf" }); if (up.error) throw up.error;
      const { data: id, error } = await sb.rpc("pedido_importacao_criar", { p_empresa: S.empresa, p_nome: f.name, p_path: path, p_hash: hash }); if (error) throw error;
      S.lendo.add(id); S.fila.push({ id, arquivo: f }); S.aba = "lendo"; bombear();
    } catch (e) { erros.push(`${f.name}: ${e.message}`); }
  }
  $("ipEnvio").hidden = true;
  await carregarLista();
  if (erros.length) avisar(erros.slice(0, 8).join("\n") + (erros.length > 8 ? `\n… e mais ${erros.length - 8}` : ""), "aviso");
}
function bombear() {
  while (S.ativos < 2 && S.fila.length) {
    const t = S.fila.shift(); S.ativos++;
    ler(t).finally(async () => {
      S.ativos--; S.lendo.delete(t.id); bombear();
      if (!S.ativos && S.aba === "lendo") S.aba = "conferir";
      await carregarLista();
    });
  }
}
async function ler({ id, arquivo }) {
  try {
    const paginas = await paginasDoPdf(arquivo);
    const { error } = await sb.functions.invoke("pedido-importador", { body: { empresa_id: S.empresa, id, paginas } });
    if (error) console.warn("[Importar] leitura:", error); // o motivo fica gravado na linha (status "erro")
  } catch (e) { avisar(`${arquivo.name}: ${e.message}`); }
}
async function reler(id) {
  const x = S.lista.find((l) => l.id === id), { data, error } = await sb.storage.from("pedidos-importados").download(x.arquivo_path);
  if (error) return avisar("Não foi possível abrir o arquivo.");
  S.lendo.add(id); S.fila.push({ id, arquivo: new File([data], x.arquivo_nome) }); x.status = "lendo"; bombear(); pintarLista();
}

// ---------------------------------------------------------------- conferência
async function carregarCadastros() {
  const e = S.empresa, tudo = async (q) => { const { data, error } = await buscarTodos(q); if (error) throw error; return data; };
  const [itens, clientes, locais, codigos, peds, feitos, servicos, sublocados, empresas, kitItens] = await Promise.all([
    tudo(() => sb.from("itens").select("id,tipo,codigo,referencia,produto,descricao_total,ativo,foto_url,valor_locacao,valor_reposicao,volume_cubico").eq("empresa_id", e).order("id")),
    tudo(() => sb.from("clientes_empresas").select("id,nome_razao,telefone").eq("empresa_id", e).order("id")),
    tudo(() => sb.from("locais_empresas").select("id,nome_razao,endereco,numero_endereco,distancia_galpao_km,distancia_galpao_texto").eq("empresa_id", e).order("id")),
    tudo(() => sb.from("pedido_importacao_codigos").select("codigo,item_id").eq("empresa_id", e).order("codigo")),
    tudo(() => sb.from("separacoes_pedidos").select("id,numero_pedido").eq("empresa_id", e).order("id")),
    tudo(() => sb.from("pedido_importacoes").select("id,nome:leitura->>cliente,local:leitura->entrega->>local_nome,endereco:leitura->entrega->>endereco,cliente_id:conferencia->>cliente_id,local_id:conferencia->>local_id").eq("empresa_id", e).eq("status", "abastecido").order("conferido_em").order("id")),
    tudo(() => sb.from("servicos_adicionais").select("id,nome,etapa_operacao").eq("empresa_id", e).eq("ativo", true).order("nome").order("id")),
    tudo(() => sb.from("terceirizacao_itens").select("*").eq("empresa_id", e).eq("ativo", true).order("id")),
    sb.rpc("terceirizacao_empresas", { p_empresa: e }).then(({ data, error }) => { if (error) throw error; return data || []; }),
    tudo(() => sb.from("kit_itens").select("id,kit_id,item_id,quantidade").eq("empresa_id", e).order("id")),
  ]);
  S.itens = C.prepararItens(itens); S.porId = new Map(S.itens.map((i) => [i.id, i])); S.clientes = clientes; S.locais = locais;
  S.servicos = servicos;
  S.componentes = new Map();
  for (const k of kitItens) { const comp = S.porId.get(k.item_id); if (!comp) continue; if (!S.componentes.has(k.kit_id)) S.componentes.set(k.kit_id, []); S.componentes.get(k.kit_id).push({ item: comp, qtd: Number(k.quantidade) || 1 }); }
  const fornecedores = new Map(empresas.map((i) => [String(i.id), i.nome]));
  S.sublocados = C.prepararSublocados(sublocados.map((i) => ({ ...i, fornecedor_nome: fornecedores.get(String(i.fornecedor_id)) || "" })));
  S.sublocadosPorId = new Map(S.sublocados.map((i) => [i.id, i]));
  S.vinculos = { cliente: {}, local: {} };
  for (const f of feitos) { const c = C.chaveVinculo(f.nome), l = C.chaveVinculo(f.local, f.endereco); if (c) S.vinculos.cliente[c] = f.cliente_id; if (l) S.vinculos.local[l] = f.local_id; }
  S.codigos = Object.fromEntries(codigos.map((c) => [c.codigo, c.item_id])); S.numeros = new Set(peds.map((p) => String(p.numero_pedido)));
}
async function abrir(id) {
  if (window.EasyLocTrava) {
    const r = await window.EasyLocTrava.travar({ empresa: S.empresa, recurso: "importacao", id, aoPerder: (dono) => {
      window.EasyLocTrava.ocupado(dono, { empresa: S.empresa, titulo: "Pedido aberto com outra pessoa", texto: "Você ficou mais de 30 minutos sem mexer e o pedido foi liberado. O que você preencheu até alguns segundos antes ficou guardado.", botao: "Voltar para a lista", aoVoltar: () => { clearTimeout(S.timer); S.timer = 0; fechar(); } });
    } });
    if (!r.ok) {
      if (S.x) { S.x = S.c = null; $("ipConferir").hidden = true; $("ipConferir").innerHTML = ""; $("ipLista").hidden = false; }
      window.EasyLocTrava.ocupado(r.dono, { empresa: S.empresa, titulo: "Pedido em conferência", texto: "Para duas pessoas não conferirem o mesmo pedido, ele só abre quando for fechado. Se ficar 30 minutos sem uso, é liberado sozinho.", botao: "Voltar para a lista" });
      return carregarLista();
    }
  }
  const tela = $("ipConferir"); $("ipLista").hidden = true; tela.hidden = false; tela.innerHTML = '<p class="ip-vazio">Abrindo o pedido…</p>'; scrollTo(0, 0);
  try {
    const [{ data: x, error }] = await Promise.all([sb.from("pedido_importacoes").select("*").eq("id", id).single(), carregarCadastros()]);
    if (error) throw error;
    if (x.status !== "conferir") { avisar(x.status === "abastecido" ? `Este pedido já foi conferido por ${x.conferido_por_nome}.` : "Este pedido não está mais na fila.", "aviso"); return fechar(); }
    const pdf = await sb.storage.from("pedidos-importados").download(x.arquivo_path);
    if (S.pdfUrl) URL.revokeObjectURL(S.pdfUrl);
    S.pdfUrl = pdf.data ? URL.createObjectURL(new Blob([pdf.data], { type: "application/pdf" })) : "";
    S.x = x; S.c = x.conferencia || C.montarConferencia(x.leitura, { itens: S.itens, codigos: S.codigos, clientes: S.clientes, locais: S.locais, hoje: hoje(), arquivo: x.arquivo_nome, vinculos: S.vinculos, servicos: S.servicos, sublocados: S.sublocados });
    C.completarPersonalizacoes(S.c);
    if (S.c.tipo_evento) S.c.tipo_evento = C.tipoEventoNome(S.c.tipo_evento);
    if (S.c.versao == null) S.c.versao = C.versaoDoPedido(x.leitura, x.arquivo_nome);
    if (S.c.obs_financeiro == null) S.c.obs_financeiro = x.leitura?.condicoes_pagamento || "";
    S.principal = S.c.extra ? await buscarPrincipal(S.c.numero) : null;
    if (S.principal) copiarDoPrincipal(S.c, S.principal);
    tela.innerHTML = `<div class="ip-cab"><button type="button" class="ip-b" data-voltar>← Voltar</button><div><strong class="ip-titulo">Conferir pedido ${esc(S.c.numero)}</strong><span>${esc(x.arquivo_nome)} · enviado por ${esc(x.enviado_por_nome)}</span></div><button type="button" class="ip-b" data-descartar>Descartar</button></div>
      <div class="ip-duas"><div class="ip-pdf"><div class="ip-pdf-barra"><div class="ip-zoom" role="group" aria-label="Zoom do PDF"><button type="button" data-zoom="-1" aria-label="Diminuir o PDF" title="Diminuir">−</button><span data-zoom-n>${Math.round(zoomPdf() * 100)}%</span><button type="button" data-zoom="1" aria-label="Aumentar o PDF" title="Aumentar">+</button><button type="button" data-zoom="0" class="ip-zoom-txt" title="Voltar ao tamanho da coluna">Ajustar</button></div><a class="ip-l" href="${S.pdfUrl}" target="_blank">Abrir o PDF em outra aba</a></div><div id="ipPaginas" tabindex="0" aria-label="PDF original" style="--ip-zoom:${zoomPdf()}"><p class="ip-vazio">${S.pdfUrl ? "Abrindo o PDF…" : "Não foi possível abrir o PDF."}</p></div></div><div class="ip-form" id="ipForm"></div></div>
      <div class="ip-rodape"><div id="ipPend" role="status"></div><button type="button" class="ip-b p g" id="ipOk">Está certo, criar o pedido</button></div>`;
    pintarForm();
    if (pdf.data) mostrarPdf(pdf.data, $("ipPaginas")).catch((e) => { console.warn("[Importar] PDF:", e); $("ipPaginas").textContent = "Não foi possível mostrar o PDF aqui. Use o link acima."; });
  } catch (e) { avisar("Não foi possível abrir: " + e.message); fechar(); }
}
// Zoom do PDF da conferência (21/12/2026): 50% a 300%, lembrado no navegador. Mantém o mesmo ponto do PDF no meio da tela.
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const zoomPdf = () => { const z = Number(localStorage.getItem("importar_zoom_pdf")); return ZOOMS.includes(z) ? z : 1; };
function mudarZoomPdf(passo) {
  const caixa = $("ipPaginas"); if (!caixa) return;
  const antes = zoomPdf(), i = ZOOMS.indexOf(antes), novo = passo === 0 ? 1 : ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + passo))];
  const cx = (caixa.scrollLeft + caixa.clientWidth / 2) / (caixa.scrollWidth || 1), cy = (caixa.scrollTop + caixa.clientHeight / 2) / (caixa.scrollHeight || 1);
  localStorage.setItem("importar_zoom_pdf", String(novo));
  caixa.style.setProperty("--ip-zoom", novo);
  document.querySelector("[data-zoom-n]").textContent = Math.round(novo * 100) + "%";
  caixa.scrollLeft = cx * caixa.scrollWidth - caixa.clientWidth / 2; caixa.scrollTop = cy * caixa.scrollHeight - caixa.clientHeight / 2;
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-zoom]"); if (b && b.closest(".ip-pdf")) mudarZoomPdf(Number(b.dataset.zoom)); });
function fechar() { salvarRascunho(); window.EasyLocTrava?.soltar(); S.x = S.c = S.principal = null; S.estoqueHtml = ""; $("ipConferir").hidden = true; $("ipConferir").innerHTML = ""; $("ipLista").hidden = false; carregarLista(); }

const opt = (v, atual, r = v) => `<option value="${esc(v)}"${v === atual ? " selected" : ""}>${esc(r)}</option>`;
const campo = (k, rot, tipo = "text", extra = "") => `<label><span>${rot}</span><input type="${tipo}" data-c="${k}" value="${esc(S.c[k] ?? "")}" ${extra}></label>`;
const CONFERI = { dados: "os dados", itens: "todos os itens e quantidades", valores: "os valores e pagamentos" };
const secao = (k, titulo, corpo) => `<section class="ip-sec${S.c.conferido[k] ? " ok" : ""}" data-sec="${k}"><h3>${titulo}</h3>${corpo}<label class="ip-check"><input type="checkbox" data-conferi="${k}"${S.c.conferido[k] ? " checked" : ""}> Conferi ${CONFERI[k]} com o PDF</label></section>`;
const sugestoes = (tipo) => { const l = S.x.leitura, cli = tipo === "cliente"; return C.parecidos(cli ? l.cliente : l.entrega?.local_nome || C.lerNomeArquivo(S.x.arquivo_nome)?.local, cli ? S.clientes : S.locais, cli ? { telefone: l.telefone } : { endereco: l.entrega?.endereco }); };
// Vinculado: mostra o cadastro. Sem vínculo: "Parece ser" com os cadastros parecidos, um clique vincula (como nas respostas dos Brindes).
function escolha(tipo, reg, lido) {
  const cli = tipo === "cliente", extra = (r) => (cli ? r.telefone : r.endereco) || "";
  if (reg && S.c[tipo + "_certo"]) return `<div class="ip-esc certa"><small>No PDF: ${esc(lido || "—")}</small><b>✓ ${esc(reg.nome_razao)}</b>${extra(reg) ? `<small>${esc(extra(reg))}</small>` : ""}<span><button type="button" class="ip-l" data-picar="${tipo}">Trocar</button><button type="button" class="ip-l" data-novo="${tipo}">Cadastrar novo</button></span></div>`;
  const lista = sugestoes(tipo); if (reg && !lista.includes(reg)) lista.unshift(reg);
  return `<div class="ip-esc ${lista.length ? "duvida" : "falta"}"><small>No PDF</small><b>${esc(lido || "—")}</b>
    <span class="ip-parece">${lista.length ? "Parece ser:" : `Não achei ${cli ? "cliente" : "local"} parecido no cadastro.`}${lista.map((r) => `<button type="button" class="ip-b ip-vinc" data-vincular="${tipo}" data-id="${r.id}"><strong>${esc(r.nome_razao)}</strong>${extra(r) ? `<small>${esc(extra(r))}</small>` : ""}</button>`).join("")}</span>
    <span><button type="button" class="ip-b" data-picar="${tipo}">Escolher outro ${cli ? "cliente" : "local"}…</button><button type="button" class="ip-b" data-novo="${tipo}">Cadastrar como novo</button></span></div>`;
}
function itemHtml(i, ia, k) {
  const c = S.c, it = i.terceirizado_id ? S.sublocadosPorId.get(i.terceirizado_id) : S.porId.get(i.item_id), cls = i.servico ? "servico" : !it ? "falta" : i.certo ? "certa" : "duvida";
  const comps = !i.servico && !i.terceirizado_id && it?.tipo === "Kit" ? S.componentes?.get(it.id) || [] : [];
  const foto = it?.foto_url || comps.find((x) => x.item.foto_url)?.item.foto_url || "";
  const compsHtml = comps.length ? `<ul class="ip-comps" aria-label="Componentes do kit">${comps.map((x) => `<li>${x.item.foto_url ? `<img src="${esc(x.item.foto_url)}" alt="" loading="lazy">` : '<i class="ip-semfoto"></i>'}<b>${x.qtd * (Number(i.quantidade) || 1)}×</b><span>${esc(x.item.descricao_total || x.item.produto)}</span></li>`).join("")}</ul>` : "";
  return `<div class="ip-item ${cls}" data-ref="${ia}.${k}"><span class="ip-mover"><button type="button" class="ip-seta" data-subir title="Subir uma posição" aria-label="Subir uma posição">▲</button><span class="ip-alca" data-alca title="Arraste para mudar a ordem ou o ambiente" aria-label="Arrastar item">⠿</span><button type="button" class="ip-seta" data-descer title="Descer uma posição" aria-label="Descer uma posição">▼</button></span><input type="number" min="1" step="1" data-q value="${i.quantidade}" aria-label="Quantidade">${foto && !i.servico ? `<img src="${esc(foto)}" alt="" loading="lazy">` : '<i class="ip-semfoto"></i>'}
    <div>${i.incluido ? '<small class="ip-incluido">Incluído na conferência (não estava no PDF)</small>' : `<small>No PDF: ${esc(i.descricao)}${i.codigo ? ` (${esc(i.codigo)})` : ""}</small>`}${i.observacao ? `<small class="obs">${esc(i.observacao)}</small>` : ""}<strong>${i.servico ? "Só o valor, sem reservar móvel" : it ? esc((it.descricao_total || it.produto) + (i.terceirizado_id ? ` | Sublocado | ${it.fornecedor_nome}` : "")) : "Escolha o item"}</strong>${!i.certo && !i.servico && i.motivo ? `<em>${esc(i.motivo)}</em>` : ""}${compsHtml}${!i.servico && !i.terceirizado_id ? `<details class="ip-pers"${i.personalizacao?.nome ? " open" : ""}><summary>Personalização${i.personalizacao?.nome ? ": " + esc(i.personalizacao.nome) : " (adicionar)"}</summary><label>Nome<input type="text" maxlength="300" data-pers="nome" value="${esc(i.personalizacao?.nome || "")}"></label><label>Valor por unidade<input type="number" min="0" step="0.01" data-pers="valor" value="${i.personalizacao?.valor || 0}"></label><small>O valor já faz parte do preço acima. Sem valor no PDF: R$ 0,00.</small></details>` : ""}
    <span>${it && !i.certo && !i.servico ? '<button type="button" class="ip-b" data-item-certo>✓ É este</button>' : ""}<button type="button" class="ip-l" data-picar="item">${it || i.servico ? "Trocar" : "Procurar item"}</button><button type="button" class="ip-l" data-picar="sublocado">Escolher item sublocado</button>${!it && !i.servico ? '<button type="button" class="ip-l" data-servico>Não temos: lançar só o valor</button>' : ""}${c.ambientes.length > 1 ? `<select data-mover aria-label="Ambiente">${c.ambientes.map((b, n) => opt(String(n), String(ia), b.nome)).join("")}</select>` : ""}<button type="button" class="ip-l ip-tirar" data-tirar>✕ Tirar do pedido</button></span></div>
    <div class="ip-vals"><input type="number" min="0" step="0.01" data-v value="${i.valor_unitario}" aria-label="Valor unitário"><b>${brl(totalLinha(i))}</b>${!i.servico && C.diariasDe(S.c) > 1 ? `<small class="ip-dica">${C.diariasDe(S.c)} diárias</small>` : ""}</div></div>`;
}
// Serviço do PDF: montagem/desmontagem extra entra no cronograma e pede data e horário.
function servicoHtml(s, n) {
  const falta = s.etapa && !(s.data && s.hora);
  return `<div class="ip-serv ${falta ? "falta" : "certa"}" data-s="${n}"><input type="number" min="1" step="1" data-sv="quantidade" value="${s.quantidade}" aria-label="Quantidade"><label>Serviço no PDF<input type="text" data-sv="nome" value="${esc(s.nome)}"></label><label>Valor unitário<input type="number" min="0" step="0.01" data-sv="valor" value="${s.valor}"></label><button type="button" class="ip-l ip-tirar ip-tirar-serv" data-tirar-serv title="Tirar este serviço do pedido">✕ Tirar</button>
    <label class="tipo">Tipo de serviço<select data-sv="servico_id">${opt("", s.servico_id, "Outro (só o valor)")}${S.servicos.map((x) => opt(x.id, s.servico_id, x.nome + (x.etapa_operacao ? " · entra no cronograma" : ""))).join("")}</select></label>${s.etapa ? `<label>Data<input type="date" data-sv="data" value="${s.data}"></label><label>Horário<input type="time" data-sv="hora" value="${s.hora}"></label>` : ""}</div>`;
}
// Pedido extra (21/12/2026): o PDF é marcado como extra do pedido que já está no sistema com o mesmo número.
// Cliente, local, evento e coleta vêm do principal (o banco copia de novo ao criar).
async function buscarPrincipal(numero) {
  if (!numero) return null;
  const { data, error } = await sb.from("separacoes_pedidos").select("id,numero_pedido,status_comercial,pedido_origem_id,cliente_id,cliente_nome,local_id,local_nome,tipo_evento,data_evento,data_evento_fim,data_coleta,hora_coleta:observacoes->>horario_coleta")
    .eq("empresa_id", S.empresa).eq("numero_pedido", String(numero)).limit(1);
  if (error) { console.warn("[Importar] principal:", error); return null; }
  return data?.[0] || null;
}
function copiarDoPrincipal(c, pr) {
  Object.assign(c, { cliente_id: pr.cliente_id || c.cliente_id, cliente_certo: !!pr.cliente_id, local_id: pr.local_id || c.local_id, local_certo: !!pr.local_id,
    tipo_evento: C.tipoEventoNome(pr.tipo_evento || c.tipo_evento), data_evento: pr.data_evento || "", data_evento_fim: pr.data_evento_fim || "", data_coleta: pr.data_coleta || "", hora_coleta: pr.hora_coleta || c.hora_coleta || "" });
}
const ST_PEDIDO = { orcamento: "Orçamento", pre_reserva: "Pré-reserva", aprovado: "Reservado", finalizado: "Reservado", enviado: "Reservado", cancelado: "Cancelado" };
function extraHtml(c) {
  const mostrar = c.extra || S.numeros.has(c.numero) || Number(c.versao) > 1;
  if (!mostrar) return "";
  const pr = S.principal, dia = (d) => (d ? d.split("-").reverse().join("/") : "—");
  const info = c.extra ? (pr ? `<div class="ip-extra-info"><div><b>Vem do pedido ${esc(pr.numero_pedido)}</b> <span class="ip-extra-st">${esc(ST_PEDIDO[pr.status_comercial] || pr.status_comercial || "")}</span></div>
      <small>${esc(pr.cliente_nome || "")} · ${esc(pr.local_nome || "")} · ${esc(C.tipoEventoNome(pr.tipo_evento) || "")} · evento ${dia(pr.data_evento)}${pr.data_evento_fim && pr.data_evento_fim !== pr.data_evento ? " a " + dia(pr.data_evento_fim) : ""} · coleta ${dia(pr.data_coleta)}${pr.hora_coleta ? " às " + esc(pr.hora_coleta) : ""}</small>
      <small>Cliente, local, evento e coleta são os do pedido principal. Este PDF vira o pedido ${esc(pr.numero_pedido)}/2 (ou o próximo número de extra), com itens, entrega e pagamentos próprios.</small></div>`
      : `<div class="ip-extra-info falta"><b>O pedido ${esc(c.numero)} ainda não está no sistema.</b><small>Importe primeiro o pedido principal; depois este PDF entra como extra dele.</small></div>`) : "";
  return `<div class="larga ip-extra${c.extra ? " ligado" : ""}"><label class="ip-extra-marca"><input type="checkbox" data-extra${c.extra ? " checked" : ""}><span>Este PDF é um <b>pedido extra</b> do pedido ${esc(c.numero || "")}</span></label>${info}</div>`;
}
// Estoque (21/12/2026): pedidos importados entram mesmo faltando peça (pedido já fechado no sistema anterior). A
// conferência só avisa, em amarelo, o que vai faltar nessas datas; o estoque vê em Gestão do acervo > Próximas saídas.
let estoqueTimer = 0, estoqueSeq = 0;
function conferirEstoque() {
  clearTimeout(estoqueTimer);
  estoqueTimer = setTimeout(async () => {
    const c = S.c; if (!c) return;
    const inicio = c.data_entrega || c.data_evento, fim = c.data_coleta || c.data_evento_fim || c.data_evento;
    const soma = new Map();
    for (const a of c.ambientes) for (const i of a.itens) if (i.item_id && !i.servico && !i.terceirizado_id && i.quantidade > 0) soma.set(i.item_id, (soma.get(i.item_id) || 0) + Number(i.quantidade));
    const pintar = (html) => { S.estoqueHtml = html; const box = $("ipEstoqueAl"); if (box) box.innerHTML = html; };
    if (!inicio || !fim || fim < inicio || !soma.size) return pintar("");
    const seq = ++estoqueSeq;
    const { data, error } = await sb.rpc("pedido_disponibilidade_comercial", { p_empresa: S.empresa, p_pedido: null, p_itens: [...soma].map(([item_id, q]) => ({ item_id, quantidade_solicitada: q })), p_inicio: inicio, p_fim: fim });
    if (seq !== estoqueSeq || S.c !== c) return;
    if (error) { console.warn("[Importar] estoque:", error); return pintar(""); }
    const faltas = Array.isArray(data) ? data : [];
    pintar(faltas.length ? `<div class="ip-estoque-al"><b>Faltam peças no estoque nessas datas.</b> O pedido entra mesmo assim (já estava fechado no sistema anterior); o estoque vê a falta em Gestão do acervo › Próximas saídas.<ul>${faltas.map((f) => `<li>${esc(f.descricao)}: precisa de ${Number(f.necessario)}, ${f.aguardando_contagem ? "aguardando contagem no estoque" : `${Number(f.disponivel)} livre(s) · faltam ${Number(f.faltante)}`}</li>`).join("")}</ul></div>` : "");
  }, 700);
}
// total da linha na conferência: locação × diárias (serviço do PDF não multiplica)
const totalLinha = (i) => i.quantidade * i.valor_unitario * (i.servico ? 1 : C.diariasDe(S.c));
function pintarForm() {
  const c = S.c, l = S.x.leitura, doNome = C.lerNomeArquivo(S.x.arquivo_nome);
  const alerta = (k, ruim, txt) => (ruim && !c.alertas?.[k] ? `<p class="ip-al">${txt} <button type="button" class="ip-b" data-alerta="${k}">Conferi, está certo</button></p>` : "");
  const dica = (v) => (v ? ` <small class="ip-dica">no PDF: ${esc(v)}</small>` : "");
  const dados = `<div class="ip-grade">
      ${c.extra ? "" : `<div class="larga"><h4>Cliente</h4>${escolha("cliente", S.clientes.find((x) => x.id === c.cliente_id), [l.cliente, l.telefone].filter(Boolean).join(" · "))}</div>
      <div class="larga"><h4>Local</h4>${escolha("local", S.locais.find((x) => x.id === c.local_id), [l.entrega?.local_nome, l.entrega?.endereco].filter(Boolean).join(" · "))}</div>`}
      ${campo("numero", "Número do pedido")}<label><span>Situação${dica(l.situacao)}</span><select data-c="status">${opt("orcamento", c.status, "Orçamento")}${opt("pre_reserva", c.status, "Pré-reserva")}${opt("aprovado", c.status, "Reservado")}</select></label>
      ${c.status === "pre_reserva" ? campo("pre_reserva_ate", "Reserva até", "date") : ""}${campo("telefone", "Telefone")}
      ${extraHtml(c)}
      ${c.extra ? "" : `<label>Versão do pedido${dica(C.versaoDoPedido(l, S.x.arquivo_nome) ? "nº " + l.numero : "")}<input type="text" inputmode="numeric" data-c="versao" value="${esc(c.versao ?? "")}" placeholder="Ex.: 3"></label>
      <label>Tipo de evento<select data-c="tipo_evento">${["", ...C.TIPOS_EVENTO].map((t) => opt(t, C.tipoEventoNome(c.tipo_evento), t || "Escolha")).join("")}</select></label>
      ${campo("data_evento", "Data do evento", "date")}${campo("data_evento_fim", "Último dia (se houver)", "date")}`}
      <label>Diárias<small class="ip-dica">${C.diariasAuto(c) > 1 ? ` pelas datas: ${C.diariasAuto(c)}` : " evento de um dia"}</small><input type="number" min="1" max="365" step="1" inputmode="numeric" data-c="diarias" value="${C.diariasDe(c)}" title="A locação dos móveis é cobrada por diária. Vem das datas do evento; pode ser mudado."></label>
      ${campo("data_entrega", "Entrega", "date")}${campo("hora_entrega", "Horário da entrega" + dica(l.entrega?.periodo), "time")}${c.extra ? "" : campo("data_coleta", "Coleta", "date") + campo("hora_coleta", "Horário da coleta" + dica(l.coleta?.periodo), "time")}
      <label class="larga">Observações de entrega<textarea rows="2" data-c="observacoes_entrega">${esc(c.observacoes_entrega)}</textarea></label>
      <label class="larga">Observações do PDF<textarea rows="2" data-c="observacoes">${esc(c.observacoes)}</textarea></label></div>
      ${alerta("cancelado", /cancelad/i.test(l.situacao), "No PDF este pedido está <b>cancelado</b>. Se não for para entrar no sistema, use Descartar.")}${alerta("data", doNome && c.data_evento && doNome.data !== c.data_evento, `O nome do arquivo diz ${dia(doNome?.data)}, mas a data aqui é ${dia(c.data_evento)}.`)}${alerta("numero", doNome && c.numero && doNome.numero !== c.numero, `O nome do arquivo diz pedido ${esc(doNome?.numero)}.`)}`;
  const itens = c.ambientes.map((a, ia) => `<div class="ip-amb" data-amb-n="${ia}"><div class="ip-amb-topo"><input type="text" class="ip-amb-nome" data-amb="${ia}" value="${esc(a.nome)}" aria-label="Nome do ambiente">${!a.itens.length ? '<button type="button" class="ip-l ip-tirar" data-tirar-amb>✕ Tirar ambiente</button>' : ""}</div>${a.itens.map((i, k) => itemHtml(i, ia, k)).join("")}${!a.itens.length ? '<p class="ip-amb-vazio">Ambiente sem itens.</p>' : ""}<div class="ip-incluir"><button type="button" class="ip-b" data-incluir="item">+ Incluir item</button><button type="button" class="ip-b" data-incluir="componente">+ Incluir componente</button><button type="button" class="ip-b" data-incluir="sublocado">+ Incluir item sublocado</button></div></div>`).join("") + '<button type="button" class="ip-b ip-novo-amb" data-novo-amb>+ Novo ambiente</button>' + (c.servicos?.length ? `<div class="ip-amb"><h4>Serviços <small>${l.servicos?.length ? "no PDF já estavam somados na montagem; aqui ficam separados e o total não muda" : "cobrados à parte no PDF"}</small></h4>${c.servicos.map(servicoHtml).join("")}</div>` : "");
  const valores = `<div class="ip-grade">${campo("frete", "Frete", "number", 'step="0.01" min="0"')}${campo("montagem", "Montagem", "number", 'step="0.01" min="0"')}${campo("desconto", "Desconto", "number", 'step="0.01" min="0"')}</div>
    <div id="ipTotais"></div><div id="ipTotAl"></div><h4>Pagamentos <small>No PDF: ${esc(l.condicoes_pagamento || "—")} · as datas são sugestão, ajuste se precisar</small></h4>
    ${c.parcelas.map((p, n) => `<div class="ip-parc" data-p="${n}"><input type="date" data-pd value="${p.vencimento}" aria-label="Vencimento"><input type="number" step="0.01" min="0" data-pv value="${p.valor}" aria-label="Valor"><select data-pm aria-label="Forma">${["PIX", "Transferencia", "Boleto", "Cartao", "Dinheiro"].map((m) => opt(m, p.metodo, { Transferencia: "Transferência", Cartao: "Cartão" }[m] || m)).join("")}</select><button type="button" class="ip-l" data-px aria-label="Tirar pagamento">✕</button></div>`).join("")}<button type="button" class="ip-l" data-pmais>+ Pagamento</button>
    <label class="larga ip-obs-fin">Observação para o Financeiro<textarea rows="3" data-c="obs_financeiro" placeholder="Ex.: entrada paga em dinheiro; cliente pediu boleto para a última parcela…">${esc(c.obs_financeiro ?? "")}</textarea></label>`;
  const avisos = l.divergencias?.length ? `<div class="ip-al"><b>A leitura não fechou os valores. Confira no PDF:</b>${l.divergencias.map((d) => `<br>• ${esc(typeof d === "string" ? d : d.texto)}`).join("")}</div>` : "";
  $("ipForm").innerHTML = avisos + secao("dados", "Dados do pedido", dados) + secao("itens", `Itens <small>${c.ambientes.reduce((n, a) => n + a.itens.length, 0)} linhas em ${c.ambientes.length} ambiente(s)</small>`, '<div id="ipEstoqueAl" aria-live="polite">' + (S.estoqueHtml || "") + "</div>" + itens) + secao("valores", "Valores e pagamento", valores);
  pintarPend();
  conferirEstoque();
}
const pend = () => C.pendencias(S.c, S.x.leitura, { hoje: hoje(), numeros: S.numeros, arquivo: S.x.arquivo_nome, principal: S.principal });
function pintarPend() {
  const l = S.x.leitura, t = C.totais(S.c), p = pend(), doPdf = (S.c.servicos || []).reduce((s, x) => s + x.quantidade * x.valor, 0), porFora = C.outrosSemRepetir(l).reduce((s, o) => s + o.valor, 0);
  const linha = (r, meu, pdf) => `<tr class="${Math.abs(meu - pdf) < 0.06 ? "ok" : "dif"}"><td>${r}</td><td>${brl(meu)}</td><td>${brl(pdf)}</td></tr>`;
  $("ipTotais").innerHTML = `<table class="ip-tot"><thead><tr><th></th><th>Aqui</th><th>No PDF</th></tr></thead><tbody>${linha("Locação", t.locacao + t.servicos - doPdf, l.valor_locacao)}${linha(doPdf ? "Montagem + serviços" : "Montagem", S.c.montagem + doPdf, l.valor_montagem + porFora)}${linha("Frete", S.c.frete, l.valor_frete)}${linha("Total", t.total, l.valor_total)}</tbody></table>`;
  const dif = l.valor_total && Math.abs(t.total - l.valor_total) > 0.05, pagDif = Math.abs(t.parcelas - t.total) > 0.009;
  $("ipTotAl").innerHTML = (dif && !S.c.alertas?.total ? `<p class="ip-al">O total aqui (${brl(t.total)}) está diferente do PDF (${brl(l.valor_total)}). Se a diferença vem de itens que você incluiu, tirou ou mudou, confirme. <button type="button" class="ip-b" data-alerta="total">Conferi, o total é este</button></p>` : "")
    + (pagDif ? `<p class="ip-al">Os pagamentos somam ${brl(t.parcelas)} e o total é ${brl(t.total)}. <button type="button" class="ip-b" data-ajustar-pag>Ajustar os pagamentos ao total</button></p>` : "");
  $("ipPend").innerHTML = p.length ? `<b>Para criar o pedido, falta:</b>${p.slice(0, 4).map((x) => `<button type="button" class="ip-b" data-ir="${x.secao}"${/^Marque/.test(x.texto) ? " data-caixa" : ""}>${esc(x.texto)}</button>`).join("")}${p.length > 4 ? `<span>e mais ${p.length - 4}</span>` : ""}` : `<b class="ok">Tudo conferido</b> · ${brl(t.total)}`;
  $("ipOk").disabled = p.length > 0;
}
function salvarRascunho() {
  if (!S.timer) return; clearTimeout(S.timer); S.timer = 0;
  sb.rpc("pedido_importacao_rascunho", { p_id: S.x.id, p_conferencia: S.c }).then(({ error }) => error && console.warn("[Importar] rascunho:", error));
}
// Mexeu numa seção já marcada: ela precisa ser conferida de novo.
function mudou(redesenhar, secaoMexida = "") {
  if (S.c.conferido[secaoMexida]) { S.c.conferido[secaoMexida] = false; const el = document.querySelector(`[data-conferi="${secaoMexida}"]`); el.checked = false; el.closest(".ip-sec").classList.remove("ok"); }
  if (redesenhar) pintarForm(); else { pintarPend(); conferirEstoque(); }
  clearTimeout(S.timer); S.timer = setTimeout(salvarRascunho, 1000);
}

// janelinha de busca (item, cliente, local)
function picar(tipo, lido, opcoes, aoEscolher) {
  const base = tipo === "item" ? S.itens : tipo === "sublocado" ? S.sublocados : tipo === "cliente" ? S.clientes : S.locais, nome = (x) => (x.descricao_total || x.nome_razao || x.produto) + (tipo === "sublocado" ? " " + C.medidasSublocado(x) : "");
  const d = document.createElement("dialog"); d.className = "ip-dialogo";
  d.innerHTML = `<form method="dialog"><b>${{ item: "Escolha o item", sublocado: "Escolha o item sublocado", cliente: "Escolha o cliente", local: "Escolha o local" }[tipo]}</b><small>No PDF: ${esc(lido || "—")}</small><input type="text" placeholder="Digite para procurar" autocomplete="off" data-busca><div class="ip-res"></div><div class="ip-dial-acoes">${tipo === "cliente" || tipo === "local" ? `<button type="button" class="ip-b" data-cadastrar>+ Cadastrar ${tipo === "cliente" ? "novo cliente" : "novo local"}</button>` : ""}<button type="button" class="ip-b" data-fechar>Fechar</button></div></form>`;
  const pintar = () => {
    const ps = C.limpar(d.querySelector("[data-busca]").value).split(" ").filter(Boolean);
    const achados = ps.length ? base.filter((x) => { const t = C.limpar([nome(x), x.codigo, x.referencia, x.endereco, x.fornecedor_nome].join(" ")); return ps.every((p) => t.includes(p)); }).slice(0, 40) : opcoes;
    d.querySelector(".ip-res").innerHTML = achados.length ? achados.map((x) => `<button type="button" data-id="${x.id}">${(tipo === "item" || tipo === "sublocado") ? (x.foto_url ? `<img src="${esc(x.foto_url)}" alt="">` : '<i class="ip-semfoto"></i>') : ""}<span>${esc(nome(x))}<small>${esc((tipo === "item" || tipo === "sublocado") ? [x.codigo, x.tipo, x.fornecedor_nome, x.ativo === false ? "INATIVO" : ""].filter(Boolean).join(" · ") : x.endereco || x.telefone || "")}</small></span></button>`).join("") : `<p>${ps.length ? "Nada encontrado." : "Digite para procurar."}</p>`;
  };
  d.addEventListener("input", pintar); d.addEventListener("close", () => d.remove()); d.addEventListener("submit", (e) => e.preventDefault());
  d.addEventListener("click", (e) => { if (e.target.closest("[data-fechar]")) return d.close(); if (e.target.closest("[data-cadastrar]")) { d.close(); document.querySelector(`#ipForm [data-novo="${tipo}"]`)?.click(); return; } const b = e.target.closest("[data-id]"); if (b) { d.close(); aoEscolher(base.find((x) => x.id === b.dataset.id)); } });
  document.body.append(d); pintar(); d.showModal(); d.querySelector("[data-busca]").focus();
}
function confirmarAcao(texto, sim) {
  if (typeof window.confirmarGlobal === "function") return Promise.resolve(window.confirmarGlobal(texto, "Conferência")).then((ok) => ok && sim());
  if (window.confirm(texto)) sim();
}
const linhaDe = (el) => { const [a, k] = el.closest("[data-ref]").dataset.ref.split(".").map(Number); return { a, k, i: S.c.ambientes[a].itens[k] }; };
const definir = (tipo, reg) => { S.c[tipo + "_id"] = reg.id; S.c[tipo + "_certo"] = true; if (tipo === "cliente" && reg.telefone) S.c.telefone = reg.telefone; mudou(true, "dados"); };

$("ipConferir").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const c = S.c, d = b.dataset, l = S.x?.leitura;
  if ("voltar" in d) return fechar();
  if (b.id === "ipOk") return confirmar(b);
  if ("descartar" in d) return descartar();
  if (d.ir) { const s = `[data-sec="${d.ir}"]`; return (!("caixa" in d) && document.querySelector(`${s} .falta, ${s} .duvida, ${s} .ip-al`) || document.querySelector(`${s} .ip-check`)).scrollIntoView({ behavior: "smooth", block: "center" }); }
  if (d.alerta) { (c.alertas ||= {})[d.alerta] = true; return mudou(true); }
  if (d.vincular) return definir(d.vincular, S[d.vincular === "cliente" ? "clientes" : "locais"].find((r) => r.id === d.id));
  if (d.novo) {
    const cli = d.novo === "cliente";
    if (!cli && l.entrega?.endereco) navigator.clipboard?.writeText(l.entrega.endereco).then(() => avisar("O endereço do PDF foi copiado. Cole em \"Endereço completo\" e escolha na lista do Google.", "info"), () => {});
    return abrirCadastroDoPedido({ tipo: d.novo, supabase: sb, nome: cli ? l.cliente : l.entrega?.local_nome || C.lerNomeArquivo(S.x.arquivo_nome)?.local || "", aoSelecionar: (reg) => { if (!S.c) return; S[cli ? "clientes" : "locais"].push(reg); definir(d.novo, reg); } });
  }
  if ("subir" in d || "descer" in d) {
    const { a, k, i } = linhaDe(b), sobe = "subir" in d, lista = c.ambientes[a].itens;
    let destino = a;
    if (sobe && k > 0) [lista[k - 1], lista[k]] = [lista[k], lista[k - 1]];
    else if (!sobe && k < lista.length - 1) [lista[k + 1], lista[k]] = [lista[k], lista[k + 1]];
    else if (sobe && a > 0) { lista.splice(k, 1); c.ambientes[a - 1].itens.push(i); destino = a - 1; }
    else if (!sobe && a < c.ambientes.length - 1) { lista.splice(k, 1); c.ambientes[a + 1].itens.unshift(i); destino = a + 1; }
    else return;
    const y = b.getBoundingClientRect().top;
    mudou(true, "itens");
    // Mantém o botão debaixo do mouse para poder clicar de novo.
    const itens = c.ambientes[destino].itens, n = itens.indexOf(i), novo = document.querySelector(`[data-ref="${destino}.${n}"] [data-${sobe ? "subir" : "descer"}]`);
    if (novo) { scrollBy(0, novo.getBoundingClientRect().top - y); novo.focus({ preventScroll: true }); }
    return;
  }
  if ("tirar" in d) {
    const { a, k, i } = linhaDe(b), nome = i.item_id ? (S.porId.get(i.item_id)?.descricao_total || i.descricao) : i.descricao;
    return confirmarAcao(`Tirar "${nome}" (${i.quantidade} un.) do pedido?`, () => { c.ambientes[a].itens.splice(k, 1); delete (c.alertas ||= {}).total; mudou(true, "itens"); });
  }
  if ("tirarServ" in d) {
    const n = Number(b.closest("[data-s]").dataset.s), sv = c.servicos[n], naMont = sv.na_montagem ?? Boolean(S.x.leitura?.servicos?.length);
    return confirmarAcao(`Tirar "${sv.nome}" do pedido?${naMont ? " O valor volta para a montagem e o total continua igual ao PDF." : " O total do pedido diminui."}`, () => { C.tirarServico(c, n, S.x.leitura); mudou(true, "itens"); });
  }
  if ("tirarAmb" in d) { c.ambientes.splice(Number(b.closest("[data-amb-n]").dataset.ambN), 1); return mudou(true, "itens"); }
  if ("novoAmb" in d) { c.ambientes.push({ nome: "Novo ambiente", itens: [] }); mudou(true, "itens"); const campos = document.querySelectorAll(".ip-amb-nome"); const ultimo = campos[campos.length - 1]; ultimo?.focus(); ultimo?.select(); return; }
  if (d.incluir) {
    const ia = Number(b.closest("[data-amb-n]").dataset.ambN);
    b.disabled = true;
    return abrirCatalogoImportacao(d.incluir, ia, c, {
      sb, empresa: S.empresa, porId: S.porId, avisar,
      clienteNome: () => S.clientes.find((x) => x.id === c.cliente_id)?.nome_razao || S.x.leitura?.cliente || "",
      localNome: () => S.locais.find((x) => x.id === c.local_id)?.nome_razao || S.x.leitura?.entrega?.local_nome || "",
    }).then((mudouAlgo) => { b.disabled = false; if (mudouAlgo) { delete (c.alertas ||= {}).total; mudou(true, "itens"); } });
  }
  if ("ajustarPag" in d) {
    const t = C.totais(c), soma = t.parcelas || 0;
    if (!c.parcelas.length) c.parcelas.push({ valor: t.total, metodo: "PIX", vencimento: "" });
    else { let resto = t.total; c.parcelas.forEach((x, n) => { x.valor = n === c.parcelas.length - 1 ? C.r2(resto) : C.r2(soma ? (x.valor / soma) * t.total : t.total / c.parcelas.length); resto -= x.valor; }); }
    return mudou(true, "valores");
  }
  if (d.picar === "sublocado") { const { i } = linhaDe(b); return picar("sublocado", i.descricao, C.casarLinha(i, [], S.sublocados).opcoes, (it) => { Object.assign(i, { terceirizado_id: it.id, item_id: "", certo: true, servico: false, motivo: "" }); mudou(true, "itens"); }); }
  if (d.picar === "item") { const { i } = linhaDe(b); return picar("item", i.descricao, C.casarItem(i, S.itens, S.codigos).opcoes, (it) => { Object.assign(i, { item_id: it.id, terceirizado_id: "", certo: true, servico: false, motivo: "" }); mudou(true, "itens"); }); }
  if (d.picar) { const lido = d.picar === "cliente" ? l.cliente : l.entrega?.local_nome; return picar(d.picar, lido, sugestoes(d.picar), (r) => definir(d.picar, r)); }
  if ("itemCerto" in d) { linhaDe(b).i.certo = true; return mudou(true, "itens"); }
  if ("servico" in d) { Object.assign(linhaDe(b).i, { servico: true, item_id: "", terceirizado_id: "" }); return mudou(true, "itens"); }
  if ("px" in d) { c.parcelas.splice(Number(b.closest("[data-p]").dataset.p), 1); return mudou(true, "valores"); }
  if ("pmais" in d) { const t = C.totais(c); c.parcelas.push({ valor: Math.max(0, C.r2(t.total - t.parcelas)), metodo: c.parcelas[0]?.metodo || "PIX", vencimento: "" }); return mudou(true, "valores"); }
});
// Arrastar itens: muda a ordem dentro do ambiente ou leva para outro ambiente (21/12/2026).
{
  const tela = $("ipConferir"); let arrastando = null;
  const limparMarcas = () => tela.querySelectorAll(".ip-solta-antes,.ip-solta-depois,.ip-amb-alvo").forEach((el) => el.classList.remove("ip-solta-antes", "ip-solta-depois", "ip-amb-alvo"));
  tela.addEventListener("pointerdown", (e) => { const al = e.target.closest("[data-alca]"); if (al) al.closest(".ip-item").draggable = true; });
  tela.addEventListener("dragstart", (e) => {
    const item = e.target.closest?.(".ip-item"); if (!item || !item.draggable) return;
    arrastando = item.dataset.ref; item.classList.add("ip-arrastando"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", arrastando);
    // Etiqueta pequena no lugar da "foto" do item inteiro (kits com componentes cobriam a tela).
    const fantasma = document.createElement("div"); fantasma.className = "ip-fantasma";
    fantasma.textContent = "⠿ " + (item.querySelector("strong")?.textContent || "Item").slice(0, 60);
    document.body.appendChild(fantasma); e.dataTransfer.setDragImage(fantasma, 14, 14); setTimeout(() => fantasma.remove(), 0);
    rolarAoArrastar(true);
  });
  // Rola a página sozinha quando o arraste chega perto do topo ou do fim da tela.
  let yArraste = -1, rolando = 0;
  addEventListener("dragover", (e) => { if (arrastando) yArraste = e.clientY; }, true);
  function rolarAoArrastar(ligar) {
    cancelAnimationFrame(rolando); if (!ligar) { yArraste = -1; return; }
    const passo = () => {
      if (!arrastando) return;
      const borda = 110, h = innerHeight;
      if (yArraste >= 0 && yArraste < borda) scrollBy(0, -Math.ceil((borda - yArraste) / 5));
      else if (yArraste > h - borda) scrollBy(0, Math.ceil((yArraste - (h - borda)) / 5));
      rolando = requestAnimationFrame(passo);
    };
    rolando = requestAnimationFrame(passo);
  }
  tela.addEventListener("dragend", (e) => { rolarAoArrastar(false); tela.querySelectorAll(".ip-item[draggable]").forEach((el) => { el.draggable = false; el.classList.remove("ip-arrastando"); }); limparMarcas(); arrastando = null; });
  tela.addEventListener("dragover", (e) => {
    if (!arrastando) return; const amb = e.target.closest(".ip-amb[data-amb-n]"); if (!amb) return;
    e.preventDefault(); limparMarcas();
    const alvo = e.target.closest(".ip-item");
    if (alvo && alvo.dataset.ref !== arrastando) { const r = alvo.getBoundingClientRect(); alvo.classList.add(e.clientY < r.top + r.height / 2 ? "ip-solta-antes" : "ip-solta-depois"); }
    else if (!alvo) amb.classList.add("ip-amb-alvo");
  });
  tela.addEventListener("drop", (e) => {
    if (!arrastando || !S.c) return; const amb = e.target.closest(".ip-amb[data-amb-n]"); if (!amb) return;
    e.preventDefault();
    const [a0, k0] = arrastando.split(".").map(Number), destino = Number(amb.dataset.ambN), alvo = e.target.closest(".ip-item");
    let pos = S.c.ambientes[destino].itens.length;
    if (alvo) { const [, k1] = alvo.dataset.ref.split(".").map(Number), r = alvo.getBoundingClientRect(); pos = k1 + (e.clientY < r.top + r.height / 2 ? 0 : 1); }
    const [item] = S.c.ambientes[a0].itens.splice(k0, 1);
    if (a0 === destino && k0 < pos) pos--;
    S.c.ambientes[destino].itens.splice(pos, 0, item);
    limparMarcas(); arrastando = null; mudou(true, "itens");
  });
}
$("ipConferir").addEventListener("change", async (e) => {
  const el = e.target, d = el.dataset, c = S.c; if (!c) return;
  if (d.conferi) { c.conferido[d.conferi] = el.checked; el.closest(".ip-sec").classList.toggle("ok", el.checked); return mudou(); }
  if ("extra" in d) {
    c.extra = el.checked;
    if (c.extra) { S.principal = await buscarPrincipal(c.numero); if (S.principal) copiarDoPrincipal(c, S.principal); } else S.principal = null;
    if (!S.c) return; return mudou(true, "dados");
  }
  if (d.c === "obs_financeiro") { c.obs_financeiro = el.value.trim(); return mudou(false); }
  if (d.c === "numero" && c.extra) { c.numero = el.value.trim(); S.principal = await buscarPrincipal(c.numero); if (!S.c) return; if (S.principal) copiarDoPrincipal(c, S.principal); return mudou(true, "dados"); }
  if (d.c) { const valor = ["frete", "montagem", "desconto"].includes(d.c); c[d.c] = valor ? C.r2(el.value) : el.value.trim(); return mudou(["status", "data_evento", "data_evento_fim", "diarias", "numero"].includes(d.c), valor ? "valores" : "dados"); }
  if ("amb" in d) { c.ambientes[Number(d.amb)].nome = el.value.trim() || "Evento"; return mudou(true, "itens"); }
  if (d.pers) {
    const { i } = linhaDe(el); i.personalizacao ||= { nome: "", valor: 0 };
    i.personalizacao[d.pers] = d.pers === "valor" ? C.r2(el.value) : el.value.trim();
    return mudou(true, "itens");
  }
  if ("q" in d || "v" in d) {
    const { i } = linhaDe(el);
    if ("q" in d) el.value = i.quantidade = Math.max(1, Math.round(Number(el.value) || 1)); else i.valor_unitario = C.r2(el.value);
    el.closest(".ip-item").querySelector(".ip-vals b").textContent = brl(totalLinha(i));
    delete (c.alertas ||= {}).total;
    return mudou(false, "itens");
  }
  if ("mover" in d) { const { a, k, i } = linhaDe(el); c.ambientes[a].itens.splice(k, 1); c.ambientes[Number(el.value)].itens.push(i); if (!c.ambientes[a].itens.length) c.ambientes.splice(a, 1); return mudou(true, "itens"); }
  if (d.sv) {
    const s = c.servicos[Number(el.closest("[data-s]").dataset.s)];
    if (d.sv === "quantidade") s.quantidade = Math.max(1, Math.round(Number(el.value) || 1)); else if (d.sv === "valor") s.valor = C.r2(el.value);
    else if (d.sv === "servico_id") { s.servico_id = el.value; s.etapa = S.servicos.find((x) => x.id === el.value)?.etapa_operacao || ""; if (!s.etapa) s.data = s.hora = ""; } else s[d.sv] = el.value.trim();
    if (d.sv === "servico_id") return mudou(true, "itens");
    el.closest(".ip-serv").className = `ip-serv ${s.etapa && !(s.data && s.hora) ? "falta" : "certa"}`; return mudou(false, "itens");
  }
  const p = el.closest("[data-p]");
  if (p) { const x = c.parcelas[Number(p.dataset.p)]; if ("pd" in d) x.vencimento = el.value; if ("pv" in d) x.valor = C.r2(el.value); if ("pm" in d) x.metodo = el.value; mudou(false, "valores"); }
});

async function confirmar(botao) {
  const { x, c } = S; if (pend().length) return pintarPend();
  botao.disabled = true; botao.textContent = "Criando o pedido…"; clearTimeout(S.timer); S.timer = 0;
  let payload;
  try { payload = C.montarPedido(c, x.leitura, { empresa: S.empresa, porId: S.porId, cliente: S.clientes.find((y) => y.id === c.cliente_id), local: S.locais.find((y) => y.id === c.local_id), uuid, sublocadosPorId: S.sublocadosPorId, principal: S.principal }); }
  catch (error) { botao.disabled = false; botao.textContent = "Criar o pedido"; return avisar(error.message); }
  const { pedido, itens, codigos } = payload;
  const temPersonalizacao = pedido.observacoes.projeto_comercial.dados.ambientes.some((a) => a.itens.some((i) => i.personalizacao_importada));
  const { data, error } = await sb.rpc(temPersonalizacao ? "pedido_importacao_confirmar_personalizacoes" : "pedido_importacao_confirmar", { p_id: x.id, p_pedido: pedido, p_itens: itens, p_codigos: codigos, p_conferencia: c });
  if (error) { botao.disabled = false; botao.textContent = "Está certo, criar o pedido"; return avisar("O pedido não foi criado.\n" + error.message); }
  avisar(`${c.extra ? "Pedido extra do " + c.numero : "Pedido " + c.numero} criado. Conferido por ${data.conferido_por}.`, "sucesso");
  await carregarLista();
  const proximo = S.lista.find((y) => y.status === "conferir");
  if (proximo) abrir(proximo.id); else { S.aba = "abastecido"; fechar(); }
}
function descartar() {
  const d = document.createElement("dialog"), id = S.x.id; d.className = "ip-dialogo";
  d.innerHTML = '<form method="dialog"><b>Descartar este arquivo?</b><small>Ele sai da fila e nenhum pedido é criado.</small><input type="text" required minlength="3" maxlength="200" placeholder="Motivo (ex.: versão antiga)"><button class="ip-b p" value="sim">Descartar</button><button class="ip-b" value="nao" formnovalidate>Cancelar</button></form>';
  document.body.append(d); d.showModal();
  d.addEventListener("close", async () => {
    const motivo = d.querySelector("input").value; d.remove(); if (d.returnValue !== "sim") return;
    clearTimeout(S.timer); S.timer = 0;
    const { error } = await sb.rpc("pedido_importacao_descartar", { p_id: id, p_motivo: motivo }); if (error) return avisar(error.message); fechar();
  });
}

// ---------------------------------------------------------------- início
$("ipLista").addEventListener("keydown", (e) => { if (e.target.closest?.("button, a, textarea, .fin-com-ed")) return; const linha = e.target.closest?.("tr[data-conferir]"); if (linha && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); abrir(linha.dataset.conferir); } });
$("ipLista").addEventListener("click", (e) => {
  const linha = e.target.closest("tr[data-conferir]");
  if (linha && !e.target.closest("button, a")) return abrir(linha.dataset.conferir);
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.aba) { S.aba = b.dataset.aba; pintarLista(true); }
  if (b.dataset.conferir) abrir(b.dataset.conferir);
  if (b.dataset.reler) reler(b.dataset.reler);
  if (b.id === "ipVoltar") location.href = "CentralPedidos.html";
});
$("ipArquivos").addEventListener("change", (e) => e.target.files.length && receber(e.target.files));
for (const ev of ["dragover", "dragleave", "drop"]) $("ipSolte").addEventListener(ev, (e) => { e.preventDefault(); $("ipSolte").classList.toggle("sobre", ev === "dragover"); if (ev === "drop" && e.dataTransfer.files.length) receber(e.dataTransfer.files); });
addEventListener("beforeunload", (e) => { if (S.ativos || S.fila.length) e.preventDefault(); });
(async () => {
  await window.aguardarContexto(); S.empresa = window.__CONTEXT.empresa_id; await carregarLista();
  window.FinanceiroComentarios?.ligar($("ipTabela"), {
    contexto: async () => ({ sb, empresa: S.empresa }),
    obter: (tipo, id) => (tipo === "importacao" ? S.lista.find((x) => x.id === id) || null : null),
    salvar: async (ctx, tipo, id, texto, versao) => {
      const res = await ctx.sb.rpc("pedido_importacao_comentar", { p_id: id, p_texto: texto, p_versao: versao });
      // Depois de o editor fechar, redesenha a fila para a observação aparecer (ou sumir) na linha.
      if (!res.error) { const x = S.lista.find((y) => y.id === id); if (x) Object.assign(x, res.data); setTimeout(() => pintarLista(true), 0); }
      return res;
    },
  });
  window.EasyLocTrava?.vigiar(S.empresa, "importacao", () => { if (!S.x) carregarLista(); });
  setInterval(() => { if (!S.x && document.visibilityState === "visible") carregarLista(); }, 20000);
})();
