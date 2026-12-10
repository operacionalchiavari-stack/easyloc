/* =====================================================================
   IMPORTAR ITENS — área de importação (09/12/2026)
   O arquivo vira um RASCUNHO salvo no banco (itens_importacao_lotes /
   itens_importacao_linhas). A equipe confere e completa numa tabela
   parecida com o Excel (células vermelhas = o que impede a linha de entrar)
   e só então importa as linhas prontas. As que ainda têm pendência ficam no
   rascunho para depois. A gravação no cadastro é a de sempre
   (importar-gravar.mjs); as regras ficam no núcleo (importar-itens-core.mjs).
===================================================================== */
import { getEmpresaAtualId } from "../../Estoque/CadastroItens/itens.api.mjs";
import { buscarTodos } from "../../../js/core/buscarTodos.mjs?v=20261008";
import {
  CAMPOS_ITEM, COLUNAS_IGNORADAS, ORDEM_GRADE,
  detectarLinhaCabecalho, detectarColunasDePreco, mapearColunas,
  linhaParaDados, validarRascunho, montarValidacao, campoPorChave,
  lerColagem, escreverColagem, parseNumeroBR, normalizeMatch,
} from "./importar-itens-core.mjs?v=20261210-colunas";
import {
  carregarReferenciasExistentes, carregarFornecedores, gravarLinhas, encontrarComponentesOrfaos,
} from "./importar-gravar.mjs?v=20261209-rascunho";

const supabase = window.supabaseClient;
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const avisar = (msg, tipo = "aviso") => window.alerta?.(msg, "Importar Itens", tipo);

/* =====================================================================
   AJUDA / MODELO (iguais aos de antes)
===================================================================== */
function formatoDoCampo(campo) {
  if (campo.tipo === "kit") return 'ITEM / COMPONENTE / KIT + linhas "quantidade|referencia" (vazio = Item)';
  if (campo.tipo === "numero" || campo.tipo === "numero-nao-negativo") return "número (ex.: 1.200,50 ou 1200.5)";
  if (campo.tipo === "inteiro") return "número inteiro (vazio = sem ordem)";
  if (campo.tipo === "inteiro-nao-negativo") return "quantidade em estoque: número inteiro a partir de 0 (implantação; depois a quantidade entra por Compras)";
  if (campo.tipo === "booleano") return "Sim/Não, S/N, 1/0, Verdadeiro/Falso, True/False, X";
  return "texto livre";
}
function tile(n, nome, obrig, formato) {
  return `<div class="import-col-tile"><div class="import-col-tile-head"><span class="import-col-num">${n}</span>
    <span class="import-col-name">${esc(nome)}</span>${obrig ? '<span class="import-col-required">Sim</span>' : '<span class="import-col-optional">Não</span>'}</div>
    <div class="import-col-format">${esc(formato)}</div></div>`;
}
function renderColunasInfo() {
  const tiles = CAMPOS_ITEM.map((c, i) => tile(i + 1, c.header, c.required, formatoDoCampo(c)));
  tiles.push(tile(CAMPOS_ITEM.length + 1, '"Val Unitário Locação" (1 ou mais colunas)', true, "número — vira uma tabela de preço (nome lido do cabeçalho acima da coluna)"));
  $("colunasInfoBody").innerHTML = tiles.join("");
  $("colunasIgnoradasBody").innerHTML = COLUNAS_IGNORADAS.map((c) => `<tr><td>${esc(c.header)}</td><td>${esc(c.motivo)}</td></tr>`).join("");
}
function baixarModelo() {
  const headers = CAMPOS_ITEM.map((c) => c.header);
  const idx = headers.length;
  headers.push("Val Unitário Locação");
  const grupo = new Array(idx).fill(""); grupo.push("TABELA 2026 Padrão");
  const exemplo = ["APA001", "Aparador", "Aparador Clássico P", "Madeira", "—", "Castanho Médio", "Tampo em vidro", "Aparadores",
    "Aparadores Clássicos", "Sala de Estar", "Aparadores", 0.84, 0.78, 0.42, "Araras", 1400, 2, 2800, 170, "Sim", "Não", "Não", "Sim", "Não", "ITEM", 288.75];
  const sheet = window.XLSX.utils.aoa_to_sheet([grupo, headers, exemplo]);
  sheet["!cols"] = headers.map((h) => ({ wch: Math.max(14, String(h).length + 2) }));
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, sheet, "Itens");
  window.XLSX.writeFile(wb, "modelo-importacao-catalogo.xlsx");
}

/* =====================================================================
   ESTADO
===================================================================== */
const S = {
  empresaId: null,
  lote: null,          // linha de itens_importacao_lotes
  linhas: [],          // [{id, ordem, dados, situacao, erro, _tmp}]
  validacao: [],       // resultado de validarRascunho (mesma ordem de S.linhas)
  existentes: new Map(),
  fornecedores: [],
  colunas: [],         // [{chave, titulo, campo|preco}]
  vista: [],           // índices de S.linhas visíveis (na ordem da tela)
  filtro: "todas",
  busca: "",
  sel: { r: 0, c: 0 }, ancora: null,
  editando: null,      // {r, c, el}
  desfazer: [],
  pendentes: new Map(), // id da linha -> timer de salvar
  salvando: 0,
};

/* =====================================================================
   LISTA DE IMPORTAÇÕES
===================================================================== */
function quando(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

async function carregarLista() {
  const alvo = $("listaLotes");
  const { data: lotes, error } = await supabase.from("itens_importacao_lotes")
    .select("id,nome,arquivo,status,criado_por_nome,criado_em,atualizado_em,importado_em")
    .eq("empresa_id", S.empresaId).neq("status", "arquivado").order("atualizado_em", { ascending: false });
  if (error) { alvo.innerHTML = `<p class="import-hint">Não foi possível carregar as importações: ${esc(error.message)}</p>`; return; }
  if (!lotes?.length) { alvo.innerHTML = '<p class="import-hint">Nenhuma importação ainda. Arraste uma planilha acima para começar.</p>'; return; }
  const contagens = new Map();
  await Promise.all(lotes.map(async (l) => {
    const [{ count: total }, { count: feitas }] = await Promise.all([
      supabase.from("itens_importacao_linhas").select("id", { count: "exact", head: true }).eq("lote_id", l.id),
      supabase.from("itens_importacao_linhas").select("id", { count: "exact", head: true }).eq("lote_id", l.id).eq("situacao", "importada"),
    ]);
    contagens.set(l.id, { total: total || 0, feitas: feitas || 0 });
  }));
  alvo.innerHTML = `<table class="imp-lotes-tabela"><thead><tr><th>Importação</th><th>Linhas</th><th>Importadas</th><th>Situação</th><th>Criada</th><th>Última alteração</th><th></th></tr></thead><tbody>
    ${lotes.map((l) => {
      const c = contagens.get(l.id);
      const pct = c.total ? Math.round((c.feitas / c.total) * 100) : 0;
      const sit = l.status === "importado" ? '<span class="imp-selo ok">Importada</span>' : (c.feitas ? `<span class="imp-selo parcial">Em andamento · ${pct}%</span>` : '<span class="imp-selo">Rascunho</span>');
      return `<tr data-abrir-lote="${l.id}" tabindex="0">
        <td><strong>${esc(l.nome)}</strong>${l.arquivo ? `<small>${esc(l.arquivo)}</small>` : ""}</td>
        <td>${c.total}</td><td>${c.feitas}</td><td>${sit}</td>
        <td>${esc(quando(l.criado_em))}${l.criado_por_nome ? `<small>${esc(l.criado_por_nome)}</small>` : ""}</td>
        <td>${esc(quando(l.atualizado_em))}</td>
        <td class="imp-lotes-acoes"><button class="btn secondary" type="button" data-abrir-lote="${l.id}">Abrir</button>
          <button class="btn-icon" type="button" data-excluir-lote="${l.id}" title="Excluir esta importação"><i data-lucide="trash-2"></i></button></td>
      </tr>`;
    }).join("")}</tbody></table>`;
  window.lucide?.createIcons?.();
}

async function excluirLote(id) {
  const ok = await window.confirmarGlobal?.("Excluir esta importação? Os itens que já foram importados continuam no cadastro; só o rascunho é apagado.", "Excluir importação");
  if (!ok) return;
  const { error } = await supabase.from("itens_importacao_lotes").delete().eq("id", id);
  if (error) return avisar(`Não foi possível excluir: ${error.message}`, "erro");
  carregarLista();
}

/* =====================================================================
   NOVA IMPORTAÇÃO (arquivo -> rascunho)
===================================================================== */
function lerArquivo(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = (e) => {
      try {
        const wb = window.XLSX.read(e.target.result, { type: "array" });
        const sh = wb.Sheets[wb.SheetNames[0]];
        // Planilhas com formatação até a coluna 16.000 (comum no Excel) deixam a leitura muito lenta: só as primeiras 150 colunas importam.
        if (sh["!ref"]) { const f = window.XLSX.utils.decode_range(sh["!ref"]); if (f.e.c > 150) { f.e.c = 150; sh["!ref"] = window.XLSX.utils.encode_range(f); } }
        resolve(window.XLSX.utils.sheet_to_json(sh, { header: 1, defval: "", raw: true, blankrows: false }));
      } catch (err) { reject(err); }
    };
    r.onerror = () => reject(r.error || new Error("Falha ao ler o arquivo."));
    r.readAsArrayBuffer(file);
  });
}

async function nomeDoUsuario() {
  const c = await window.aguardarContexto?.().catch(() => null);
  return c?.usuario_nome || window.__CONTEXT?.usuario_nome || sessionStorage.getItem("usuario_nome") || null;
}

async function criarRascunho(file) {
  if (!file) return;
  let brutas;
  try { brutas = await lerArquivo(file); } catch (e) { return avisar(`Não foi possível ler o arquivo: ${e.message}`, "erro"); }
  if (!brutas.length) return avisar("A planilha está vazia.");
  const h = detectarLinhaCabecalho(brutas);
  const header = brutas[h];
  const grupo = h > 0 ? brutas[h - 1] : null;
  const { indices, faltando } = mapearColunas(header, grupo);
  if (indices.referencia == null && indices.produto == null) {
    return avisar('Não achei as colunas "Código" nem "ESPECIFICAÇÃO" no cabeçalho. Baixe o modelo para ver os nomes das colunas.', "erro");
  }
  const precos = detectarColunasDePreco(header, grupo);
  const meta = precos.map((p, i) => ({ chave: `p${i}`, nomeTabela: p.nomeTabela, ano: p.ano }));
  const linhas = brutas.slice(h + 1)
    .map((arr, i) => ({ dados: linhaParaDados(arr, indices, precos), origem: h + i + 2 }))
    .filter((l) => Object.keys(l.dados).length);
  if (!linhas.length) return avisar("Nenhuma linha de dados abaixo do cabeçalho.");

  $("dropzone").classList.add("is-busy");
  const { data: lote, error } = await supabase.from("itens_importacao_lotes").insert({
    empresa_id: S.empresaId, nome: file.name.replace(/\.(xlsx|xls|csv)$/i, ""), arquivo: file.name,
    colunas_preco: meta, criado_por_nome: await nomeDoUsuario(),
  }).select("*").single();
  if (error) { $("dropzone").classList.remove("is-busy"); return avisar(`Não foi possível criar o rascunho: ${error.message}`, "erro"); }
  for (let i = 0; i < linhas.length; i += 400) {
    const { error: e2 } = await supabase.from("itens_importacao_linhas").insert(linhas.slice(i, i + 400).map((l, j) => ({
      lote_id: lote.id, empresa_id: S.empresaId, ordem: i + j + 1, linha_origem: l.origem, dados: l.dados,
    })));
    if (e2) { $("dropzone").classList.remove("is-busy"); await supabase.from("itens_importacao_lotes").delete().eq("id", lote.id); return avisar(`Não foi possível gravar as linhas: ${e2.message}`, "erro"); }
  }
  $("dropzone").classList.remove("is-busy");
  $("importFileInput").value = "";
  const semColuna = faltando.filter((f) => !["Código", "ESPECIFICAÇÃO"].includes(f));
  if (semColuna.length) avisar(`Colunas que não estavam no arquivo e ficaram em branco para preencher: ${semColuna.join(", ")}.`);
  abrirLote(lote.id);
}

/* =====================================================================
   ABRIR RASCUNHO
===================================================================== */
function mostrar(qual) {
  const grade = qual === "grade";
  $("dropSection").classList.toggle("hidden", qual !== "lista");
  $("listaSection").classList.toggle("hidden", qual !== "lista");
  $("gradeSection").classList.toggle("hidden", !grade);
  $("resultSection").classList.toggle("hidden", qual !== "resultado");
  document.body.classList.toggle("imp-em-grade", grade);
}

async function abrirLote(id) {
  mostrar("grade");
  raizGrade().getElementById("conteudo").innerHTML = '<p class="imp-vazio">Carregando…</p>';
  const [{ data: lote, error }, { data: linhas }, existentes, fornecedores] = await Promise.all([
    supabase.from("itens_importacao_lotes").select("*").eq("id", id).single(),
    buscarTodos(() => supabase.from("itens_importacao_linhas").select("id,ordem,linha_origem,dados,situacao,erro,item_id").eq("lote_id", id).order("ordem")),
    carregarReferenciasExistentes(S.empresaId),
    carregarFornecedores(S.empresaId),
  ]);
  if (error || !lote) { avisar("Não foi possível abrir a importação.", "erro"); mostrar("lista"); return; }
  S.lote = lote;
  S.linhas = linhas || [];
  S.existentes = existentes;
  S.fornecedores = fornecedores;
  S.desfazer = [];
  S.filtro = "todas"; S.busca = ""; $("buscaGrade").value = "";
  S.sel = { r: 0, c: 0 }; S.ancora = null;
  $("loteNome").value = lote.nome;
  montarColunas();
  validar();
  aplicarFiltro();
  history.replaceState(null, "", `?lote=${id}`);
}

function montarColunas() {
  const cols = [];
  for (const chave of ORDEM_GRADE) {
    if (chave === "@precos") {
      (S.lote.colunas_preco || []).forEach((p) => cols.push({ chave: p.chave, titulo: p.nomeTabela || "Preço de locação", preco: p, tipo: "numero" }));
      continue;
    }
    const c = campoPorChave(chave);
    if (c) cols.push({ chave, titulo: tituloCurto(c), campo: c, tipo: c.tipo });
  }
  S.colunas = cols;
}
function tituloCurto(c) {
  return ({ referencia: "Código", produto_base: "Produto", produto: "Especificação (nome)", kit_raw: "Tipo / KIT", estoque_total: "Qt",
    descricao_complementar_origem: "Descrição complementar", grupo_separacao: "Setor separação", largura: "Largura / Diâmetro",
    fornecedor_nome: "Fornecedor", custo: "Valor de compra", valor_reposicao: "Reposição", ordem_exposicao_site: "Ordem no site",
    exibir_no_site: "Exibir no site", destaque_site: "Destaque", locar_somente_kit: "Só em kit", ativo: "Ativo", exclusivo: "Exclusivo",
    marca_modelo: "Marca / modelo", subcategoria: "Subcategoria", categoria: "Categoria", material: "Material", cor: "Cor", familia: "Família",
    altura: "Altura", profundidade: "Profundidade" })[c.key] || c.header;
}

function validar() {
  const t = performance.now();
  S.validacao = validarRascunho(S.linhas, S.lote.colunas_preco || [], { referenciasExistentes: new Set(S.existentes.keys()), fornecedores: S.fornecedores });
  S.tempoValidar = performance.now() - t;
}
window.__importacao = S;

/* =====================================================================
   FILTROS E DESENHO DA TABELA
===================================================================== */
function contar() {
  const c = { todas: S.linhas.length, pendente: 0, pronta: 0, importada: 0 };
  S.validacao.forEach((v) => { c[v.status]++; });
  return c;
}
function desenharFiltros() {
  const c = contar();
  const abas = [["todas", "Todas"], ["pendente", "Com pendência"], ["pronta", "Prontas"], ["importada", "Importadas"]];
  $("filtros").innerHTML = abas.map(([k, r]) => `<button type="button" role="tab" class="imp-filtro f-${k}${S.filtro === k ? " ativo" : ""}" aria-selected="${S.filtro === k}" data-filtro="${k}">${r}<b>${c[k]}</b></button>`).join("");
  const prontas = c.pronta;
  const btn = $("btnImportarProntas");
  btn.disabled = !prontas;
  btn.textContent = prontas ? `Importar ${prontas} linha${prontas === 1 ? "" : "s"} pronta${prontas === 1 ? "" : "s"}` : "Nenhuma linha pronta";
}

function aplicarFiltro() {
  const q = normalizeMatch(S.busca);
  S.vista = [];
  S.linhas.forEach((l, i) => {
    const v = S.validacao[i];
    if (S.filtro !== "todas" && v.status !== S.filtro) return;
    if (q) {
      const t = normalizeMatch(`${l.dados.referencia ?? ""} ${l.dados.produto_base ?? ""} ${l.dados.produto ?? ""}`);
      if (!t.includes(q)) return;
    }
    S.vista.push(i);
  });
  if (S.sel.r >= S.vista.length) S.sel.r = Math.max(0, S.vista.length - 1);
  S.ancora = null;
  desenharFiltros();
  desenharGrade();
}

const FORMATO_NUMERO = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
function textoCelula(col, valor) {
  if (valor == null || valor === "") return "";
  if (typeof valor === "number") return FORMATO_NUMERO.format(valor);
  return String(valor);
}

function celulaHtml(i, r, c) {
  const col = S.colunas[c];
  const linha = S.linhas[i];
  const v = S.validacao[i];
  const valor = linha.dados[col.chave];
  const marcas = v.celulas[col.chave] || [];
  const cls = ["imp-c"];
  if (marcas.some((m) => m.tipo === "erro")) cls.push("erro"); else if (marcas.length) cls.push("aviso");
  if (col.tipo === "numero" || col.tipo === "numero-nao-negativo" || col.tipo === "inteiro" || col.tipo === "inteiro-nao-negativo") cls.push("num");
  if (v.importada) cls.push("travada");
  let txt = textoCelula(col, valor);
  let mostrar = esc(txt);
  if (col.chave === "kit_raw" && txt.includes("\n")) {
    const ls = txt.split("\n").map((x) => x.trim()).filter(Boolean);
    mostrar = `${esc(ls[0])} <span class="imp-kit-n">${ls.length - 1} peça${ls.length - 1 === 1 ? "" : "s"}</span>`;
  }
  const dica = [txt, ...marcas.map((m) => (m.tipo === "erro" ? "⚠ " : "• ") + m.msg)].filter(Boolean).join("\n");
  return `<td class="${cls.join(" ")}" data-r="${r}" data-c="${c}"${dica ? ` title="${esc(dica)}"` : ""}>${mostrar}</td>`;
}

function situacaoHtml(i) {
  const v = S.validacao[i];
  if (v.status === "importada") return '<span class="imp-sit importada">Importada</span>';
  if (v.status === "pronta") return `<span class="imp-sit pronta">${v.jaExiste ? "Pronta · atualiza" : "Pronta"}</span>`;
  const n = v.erros.length;
  return `<span class="imp-sit pendente">${n} pendência${n === 1 ? "" : "s"}</span>`;
}

function linhaHtml(i, r) {
  const l = S.linhas[i];
  const erroGrav = l.situacao === "erro_gravacao" && l.erro ? ` title="Erro ao gravar: ${esc(l.erro)}"` : "";
  return `<tr data-i="${i}" class="${S.validacao[i].status}">
    <th class="imp-n" data-linha="${r}"${erroGrav}>${l.ordem}${l.situacao === "erro_gravacao" ? ' <span class="imp-errgrav">!</span>' : ""}</th>
    <td class="imp-s">${situacaoHtml(i)}</td>
    ${S.colunas.map((_, c) => celulaHtml(i, r, c)).join("")}</tr>`;
}

/* A tabela desenha só as linhas que aparecem na tela (mais uma folga); ao rolar, troca as linhas.
   Assim um rascunho de milhares de linhas continua leve para editar. Toda linha tem a mesma altura (ALTURA_LINHA). */
const ALTURA_LINHA = 30, FOLGA = 15;
function largura(col) {
  return col.chave === "referencia" ? 150 : col.chave === "produto" ? 240 : col.chave === "kit_raw" ? 200
    : col.chave === "descricao_complementar_origem" ? 200
    : ["produto_base", "categoria", "subcategoria", "material", "cor", "fornecedor_nome", "familia", "grupo_separacao", "marca_modelo"].includes(col.chave) ? 150
    : col.preco ? 120 : 100;
}
const LARG_FIXA = 54 + 150; // # + Situação

// A tabela fica num Shadow DOM, com o próprio CSS (importar-grade.css): ver o comentário do arquivo.
function raizGrade() {
  const host = $("grade");
  if (!host.shadowRoot) {
    const raiz = host.attachShadow({ mode: "open" });
    raiz.innerHTML = '<link rel="stylesheet" href="importar-grade.css?v=20261209-rascunho"><div id="conteudo"></div>';
  }
  return host.shadowRoot;
}
function desenharGrade() {
  const grade = $("grade");
  const raiz = raizGrade();
  const conteudo = raiz.getElementById("conteudo");
  if (!S.vista.length) {
    conteudo.innerHTML = `<p class="imp-vazio">${S.linhas.length ? "Nenhuma linha neste filtro." : "Rascunho vazio."}</p>`;
    S.janela = null;
    return;
  }
  const total = LARG_FIXA + S.colunas.reduce((s2, col) => s2 + largura(col), 0);
  const topo = grade.scrollTop, esq = grade.scrollLeft;
  conteudo.innerHTML = `<table class="imp-tabela" style="width:${total}px"><colgroup><col style="width:54px"><col style="width:150px">${S.colunas.map((col) => `<col style="width:${largura(col)}px">`).join("")}</colgroup><thead><tr><th class="imp-n">#</th><th class="imp-s">Situação</th>
    ${S.colunas.map((col, c) => `<th data-hc="${c}" class="${col.preco ? "preco" : ""}${col.campo?.required ? " obrig" : ""}" title="${esc(col.preco ? "Tabela de preço — clique para renomear" : (col.campo?.header || ""))}">${esc(col.titulo)}${col.campo?.required ? " *" : ""}</th>`).join("")}
    </tr></thead><tbody></tbody></table>`;
  S.janela = null;
  grade.scrollTop = Math.min(topo, S.vista.length * ALTURA_LINHA); grade.scrollLeft = esq;
  renderJanela(true);
  marcarSelecao();
}

function renderJanela(forcar = false) {
  const grade = $("grade");
  const tbody = raizGrade().querySelector("tbody");
  if (!tbody) return;
  const cab = raizGrade().querySelector("thead")?.offsetHeight || 32;
  const ini = Math.max(0, Math.floor((grade.scrollTop - cab) / ALTURA_LINHA) - FOLGA);
  const qtd = Math.ceil(grade.clientHeight / ALTURA_LINHA) + FOLGA * 2;
  const fim = Math.min(S.vista.length, ini + qtd);
  if (!forcar && S.janela && S.janela.ini === ini && S.janela.fim === fim) return;
  S.janela = { ini, fim };
  const cols = S.colunas.length + 2;
  const linhas = [];
  for (let r = ini; r < fim; r++) linhas.push(linhaHtml(S.vista[r], r));
  tbody.innerHTML = `<tr class="imp-espaco-v" style="height:${ini * ALTURA_LINHA}px"><td colspan="${cols}"></td></tr>${linhas.join("")}<tr class="imp-espaco-v" style="height:${(S.vista.length - fim) * ALTURA_LINHA}px"><td colspan="${cols}"></td></tr>`;
  pintarSelecao();
}

function tdDe(r, c) { return raizGrade().querySelector(`td[data-r="${r}"][data-c="${c}"]`); }

function faixa() {
  const a = S.ancora || S.sel;
  return { r1: Math.min(a.r, S.sel.r), r2: Math.max(a.r, S.sel.r), c1: Math.min(a.c, S.sel.c), c2: Math.max(a.c, S.sel.c) };
}

// pinta a seleção só nas células desenhadas
function pintarSelecao() {
  raizGrade().querySelectorAll("td.sel, td.faixa").forEach((td) => td.classList.remove("sel", "faixa"));
  const f = faixa();
  const j = S.janela || { ini: 0, fim: 0 };
  if (S.ancora) {
    for (let r = Math.max(f.r1, j.ini); r <= Math.min(f.r2, j.fim - 1); r++) for (let c = f.c1; c <= f.c2; c++) tdDe(r, c)?.classList.add("faixa");
  }
  tdDe(S.sel.r, S.sel.c)?.classList.add("sel");
}

function marcarSelecao() {
  garantirVisivel();
  renderJanela();
  pintarSelecao();
  atualizarRodape();
}

// rola para a célula selecionada usando a posição calculada (a linha pode nem estar desenhada)
function garantirVisivel() {
  const g = $("grade");
  if (!raizGrade().querySelector("tbody")) return;
  const cab = raizGrade().querySelector("thead")?.offsetHeight || 32;
  const topo = cab + S.sel.r * ALTURA_LINHA;
  if (topo - cab < g.scrollTop) g.scrollTop = topo - cab;
  else if (topo + ALTURA_LINHA > g.scrollTop + g.clientHeight - 2) g.scrollTop = topo + ALTURA_LINHA - g.clientHeight + 2;
  if (S.sel.c === 0) return; // a coluna Código fica presa à esquerda
  let esq = LARG_FIXA;
  for (let c = 0; c < S.sel.c; c++) esq += largura(S.colunas[c]);
  const dir = esq + largura(S.colunas[S.sel.c]);
  const fixa = LARG_FIXA + largura(S.colunas[0]);
  if (esq < g.scrollLeft + fixa) g.scrollLeft = esq - fixa;
  else if (dir > g.scrollLeft + g.clientWidth - 2) g.scrollLeft = dir - g.clientWidth + 2;
}

function atualizarRodape() {
  const i = S.vista[S.sel.r];
  const el = $("rodapeCelula");
  if (i == null) { el.textContent = ""; return; }
  const col = S.colunas[S.sel.c];
  const v = S.validacao[i];
  const marcas = v.celulas[col.chave] || [];
  const outras = v.erros.length - marcas.filter((m) => m.tipo === "erro").length;
  const f = faixa();
  const n = (f.r2 - f.r1 + 1) * (f.c2 - f.c1 + 1);
  el.innerHTML = `<b>Linha ${S.linhas[i].ordem}</b> · ${esc(col.campo?.header || col.titulo)}${n > 1 ? ` · ${n} células selecionadas` : ""}
    ${marcas.length ? marcas.map((m) => `<span class="imp-msg ${m.tipo}">${esc(m.msg)}</span>`).join("") : ""}
    ${!marcas.length && outras > 0 ? `<span class="imp-msg">Esta linha tem ${outras} pendência(s) em outras colunas</span>` : ""}
    ${S.linhas[i].situacao === "erro_gravacao" && S.linhas[i].erro ? `<span class="imp-msg erro">Erro ao gravar: ${esc(S.linhas[i].erro)}</span>` : ""}`;
}

/* Depois de mudar dados: revalida tudo (as regras olham o rascunho inteiro) e redesenha as linhas da tela. */
function revalidarEAtualizar() {
  validar();
  renderJanela(true);
  desenharFiltros();
  atualizarRodape();
}

/* =====================================================================
   EDIÇÃO
===================================================================== */
function podeEditar(i) { return S.linhas[i] && S.linhas[i].situacao !== "importada"; }

function normalizarEntrada(col, texto) {
  const t = String(texto ?? "").replace(/\r\n?/g, "\n");
  if (col.chave === "kit_raw") return t.split("\n").map((x) => x.trim()).filter(Boolean).join("\n");
  return t.trim();
}

// muda várias células: [{i, chave, valor}] — registra para desfazer e salva
function mudar(mudancas, registrar = true) {
  const feitas = [];
  for (const m of mudancas) {
    const l = S.linhas[m.i];
    if (!l || !podeEditar(m.i)) continue;
    const antes = l.dados[m.chave] ?? "";
    const depois = m.valor ?? "";
    if (String(antes) === String(depois)) continue;
    if (depois === "") delete l.dados[m.chave]; else l.dados[m.chave] = depois;
    feitas.push({ i: m.i, chave: m.chave, antes, depois });
    agendarSalvar(m.i);
  }
  if (!feitas.length) return;
  if (registrar) { S.desfazer.push(feitas); if (S.desfazer.length > 200) S.desfazer.shift(); }
  revalidarEAtualizar();
}

function desfazer() {
  const ultimo = S.desfazer.pop();
  if (!ultimo) return;
  mudar(ultimo.map((f) => ({ i: f.i, chave: f.chave, valor: f.antes })), false);
}

function iniciarEdicao(manterValor, primeiraTecla) {
  const i = S.vista[S.sel.r];
  if (i == null) return;
  if (!podeEditar(i)) { avisar("Esta linha já foi importada. Mude pelo Cadastro de Itens."); return; }
  garantirVisivel(); renderJanela();
  const td = tdDe(S.sel.r, S.sel.c);
  if (!td) return;
  const col = S.colunas[S.sel.c];
  const valor = S.linhas[i].dados[col.chave];
  const ed = document.createElement("textarea");
  ed.className = "imp-editor" + (col.chave === "kit_raw" ? " kit" : "");
  ed.value = manterValor ? textoCelula(col, valor) : (primeiraTecla || "");
  const g = $("grade");
  const gr = g.getBoundingClientRect(), tr = td.getBoundingClientRect();
  ed.style.left = `${tr.left - gr.left + g.scrollLeft}px`;
  ed.style.top = `${tr.top - gr.top + g.scrollTop}px`;
  ed.style.minWidth = `${Math.max(tr.width, col.chave === "kit_raw" ? 300 : 160)}px`;
  ed.style.minHeight = `${tr.height}px`;
  raizGrade().appendChild(ed);
  ed.focus();
  ed.setSelectionRange(ed.value.length, ed.value.length);
  S.editando = { i, c: S.sel.c, el: ed };
  ajustarAltura(ed);
  ed.addEventListener("input", () => ajustarAltura(ed));
  ed.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); fecharEdicao(false); return; }
    if (e.key === "Enter" && !(e.shiftKey || e.altKey)) { e.preventDefault(); fecharEdicao(true); mover(1, 0); return; }
    if (e.key === "Tab") { e.preventDefault(); fecharEdicao(true); mover(0, e.shiftKey ? -1 : 1); return; }
  });
  ed.addEventListener("blur", () => { if (S.editando?.el === ed) fecharEdicao(true); });
}
function ajustarAltura(ed) { ed.style.height = "auto"; ed.style.height = `${Math.min(260, ed.scrollHeight + 2)}px`; }

function fecharEdicao(salvar) {
  const e = S.editando;
  if (!e) return;
  S.editando = null;
  const col = S.colunas[e.c];
  const valor = normalizarEntrada(col, e.el.value);
  e.el.remove();
  if (salvar) mudar([{ i: e.i, chave: col.chave, valor }]);
  $("grade").focus({ preventScroll: true });
}

function mover(dr, dc, estender = false) {
  if (!S.vista.length) return;
  if (estender) { if (!S.ancora) S.ancora = { ...S.sel }; } else S.ancora = null;
  S.sel.r = Math.min(S.vista.length - 1, Math.max(0, S.sel.r + dr));
  S.sel.c = Math.min(S.colunas.length - 1, Math.max(0, S.sel.c + dc));
  marcarSelecao();
}

function celulasDaFaixa() {
  const f = faixa(), lista = [];
  for (let r = f.r1; r <= f.r2; r++) for (let c = f.c1; c <= f.c2; c++) lista.push({ i: S.vista[r], chave: S.colunas[c].chave, r, c });
  return lista;
}

function limparFaixa() { mudar(celulasDaFaixa().map((x) => ({ i: x.i, chave: x.chave, valor: "" }))); }

function preencherParaBaixo() {
  const f = faixa();
  if (f.r2 === f.r1) return;
  const m = [];
  for (let c = f.c1; c <= f.c2; c++) {
    const chave = S.colunas[c].chave;
    const valor = S.linhas[S.vista[f.r1]].dados[chave] ?? "";
    for (let r = f.r1 + 1; r <= f.r2; r++) m.push({ i: S.vista[r], chave, valor });
  }
  mudar(m);
}

function copiar(e) {
  const f = faixa();
  const matriz = [];
  for (let r = f.r1; r <= f.r2; r++) {
    const linha = [];
    for (let c = f.c1; c <= f.c2; c++) {
      const v = S.linhas[S.vista[r]].dados[S.colunas[c].chave];
      linha.push(typeof v === "number" ? textoCelula(S.colunas[c], v) : (v ?? ""));
    }
    matriz.push(linha);
  }
  e.clipboardData.setData("text/plain", escreverColagem(matriz));
  e.preventDefault();
}

function colar(e) {
  const texto = e.clipboardData.getData("text/plain");
  if (texto == null) return;
  e.preventDefault();
  const m = lerColagem(texto);
  if (!m.length) return;
  const f = faixa();
  const lista = [];
  if (m.length === 1 && m[0].length === 1 && (f.r2 > f.r1 || f.c2 > f.c1)) {
    for (const x of celulasDaFaixa()) lista.push({ i: x.i, chave: x.chave, valor: normalizarEntrada(S.colunas[x.c], m[0][0]) });
  } else {
    m.forEach((linha, dr) => linha.forEach((valor, dc) => {
      const r = f.r1 + dr, c = f.c1 + dc;
      if (r >= S.vista.length || c >= S.colunas.length) return;
      lista.push({ i: S.vista[r], chave: S.colunas[c].chave, valor: normalizarEntrada(S.colunas[c], valor) });
    }));
    S.ancora = { r: f.r1, c: f.c1 };
    S.sel = { r: Math.min(S.vista.length - 1, f.r1 + m.length - 1), c: Math.min(S.colunas.length - 1, f.c1 + Math.max(...m.map((l) => l.length)) - 1) };
  }
  mudar(lista);
}

/* =====================================================================
   SALVAR (sozinho, por linha)
===================================================================== */
function statusSalvo() {
  const n = S.pendentes.size + S.salvando;
  const el = $("statusSalvo");
  el.textContent = n ? "Salvando…" : "Tudo salvo";
  el.classList.toggle("salvando", !!n);
}
function agendarSalvar(i) {
  const l = S.linhas[i];
  if (!l?.id) return;
  clearTimeout(S.pendentes.get(l.id));
  S.pendentes.set(l.id, setTimeout(() => salvarLinha(l), 600));
  statusSalvo();
}
async function salvarLinha(l) {
  S.pendentes.delete(l.id);
  S.salvando++; statusSalvo();
  const { error } = await supabase.from("itens_importacao_linhas").update({ dados: l.dados }).eq("id", l.id);
  S.salvando--; statusSalvo();
  if (error) avisar(`Não foi possível salvar a linha ${l.ordem}: ${error.message}`, "erro");
}
async function salvarTudoAgora() {
  const ids = [...S.pendentes.keys()];
  ids.forEach((id) => clearTimeout(S.pendentes.get(id)));
  await Promise.all(ids.map((id) => salvarLinha(S.linhas.find((l) => l.id === id))));
}

async function adicionarLinha() {
  const ordem = (S.linhas.reduce((m, l) => Math.max(m, l.ordem), 0) || 0) + 1;
  const { data, error } = await supabase.from("itens_importacao_linhas")
    .insert({ lote_id: S.lote.id, empresa_id: S.empresaId, ordem, dados: {} }).select("id,ordem,linha_origem,dados,situacao,erro,item_id").single();
  if (error) return avisar(`Não foi possível criar a linha: ${error.message}`, "erro");
  S.linhas.push(data);
  validar();
  S.filtro = "todas"; S.busca = ""; $("buscaGrade").value = "";
  aplicarFiltro();
  S.sel = { r: S.vista.length - 1, c: 0 };
  marcarSelecao();
  $("grade").focus();
}

async function excluirLinhas() {
  const f = faixa();
  const alvo = [];
  for (let r = f.r1; r <= f.r2; r++) alvo.push(S.vista[r]);
  const ids = alvo.map((i) => S.linhas[i]).filter((l) => l && l.situacao !== "importada").map((l) => l.id);
  if (!ids.length) return avisar("Selecione as linhas que quer excluir (linhas já importadas não podem ser excluídas daqui).");
  const ok = await window.confirmarGlobal?.(`Excluir ${ids.length} linha(s) do rascunho?`, "Excluir linhas");
  if (!ok) return;
  for (const id of ids) clearTimeout(S.pendentes.get(id)), S.pendentes.delete(id);
  const { error } = await supabase.from("itens_importacao_linhas").delete().in("id", ids);
  if (error) return avisar(`Não foi possível excluir: ${error.message}`, "erro");
  const set = new Set(ids);
  S.linhas = S.linhas.filter((l) => !set.has(l.id));
  S.desfazer = [];
  validar();
  aplicarFiltro();
}

async function renomearPreco(c) {
  const col = S.colunas[c];
  if (!col?.preco) return;
  const nome = window.prompt("Nome da tabela de preço (ex.: TABELA 2027):", col.preco.nomeTabela || "");
  if (nome == null) return;
  const meta = (S.lote.colunas_preco || []).map((p) => p.chave === col.chave ? { ...p, nomeTabela: nome.trim() || null, ano: Number((nome.match(/\b(20\d{2})\b/) || [])[1]) || null } : p);
  const { error } = await supabase.from("itens_importacao_lotes").update({ colunas_preco: meta }).eq("id", S.lote.id);
  if (error) return avisar(`Não foi possível renomear: ${error.message}`, "erro");
  S.lote.colunas_preco = meta;
  montarColunas(); validar(); desenharGrade();
}

/* =====================================================================
   BAIXAR O RASCUNHO COMO PLANILHA
===================================================================== */
function baixarRascunho() {
  const meta = S.lote.colunas_preco || [];
  const headers = [...CAMPOS_ITEM.map((c) => c.header), ...meta.map(() => "Val Unitário Locação"), "Situação no rascunho"];
  const grupo = [...CAMPOS_ITEM.map(() => ""), ...meta.map((p) => p.nomeTabela || ""), ""];
  const linhas = S.linhas.map((l, i) => [...CAMPOS_ITEM.map((c) => l.dados[c.key] ?? ""), ...meta.map((p) => l.dados[p.chave] ?? ""),
    S.validacao[i].status === "pendente" ? S.validacao[i].erros.join(" | ") : S.validacao[i].status === "importada" ? "Importada" : "Pronta"]);
  const sheet = window.XLSX.utils.aoa_to_sheet([grupo, headers, ...linhas]);
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, sheet, "Itens");
  window.XLSX.writeFile(wb, `${S.lote.nome}.xlsx`);
}

/* =====================================================================
   IMPORTAR AS LINHAS PRONTAS
===================================================================== */
function abrirImportar() {
  const prontas = S.validacao.map((v, i) => ({ v, i })).filter((x) => x.v.status === "pronta");
  if (!prontas.length) return;
  const novos = prontas.filter((x) => !x.v.jaExiste && x.v.valores.tipo !== "Kit").length;
  const atualiza = prontas.filter((x) => x.v.jaExiste).length;
  const kits = prontas.filter((x) => x.v.valores.tipo === "Kit" && !x.v.jaExiste).length;
  const pend = S.validacao.filter((v) => v.status === "pendente").length;
  $("importarResumo").innerHTML = `<p><b>${prontas.length}</b> linha(s) pronta(s) vão para o cadastro:</p>
    <ul class="imp-resumo"><li>${novos} item(ns) / componente(s) novo(s)</li><li>${kits} kit(s) novo(s)</li><li>${atualiza} já existe(m) no cadastro e será(ão) atualizado(s)</li></ul>
    ${pend ? `<p class="import-hint">${pend} linha(s) com pendência continuam no rascunho para depois.</p>` : ""}`;
  $("chkAtualizarQt").checked = false;
  $("importarModal").classList.add("is-open");
}

async function confirmarImportar() {
  $("importarModal").classList.remove("is-open");
  await salvarTudoAgora();
  const { colunasPreco } = montarValidacao(S.lote.colunas_preco || []);
  const prontas = S.validacao.map((v, i) => ({ v, i })).filter((x) => x.v.status === "pronta")
    .map((x) => ({ chave: x.i, valores: x.v.valores, precos: x.v.precos, fornecedorMatch: x.v.fornecedorMatch }));
  const barra = $("impProgresso"), fill = $("impProgressoBarra"), txt = $("impProgressoTexto");
  barra.classList.remove("hidden");
  $("btnImportarProntas").disabled = true;
  const atualizacoes = new Map();
  const r = await gravarLinhas(prontas, {
    empresaId: S.empresaId, colunasPreco, existentes: S.existentes, atualizarQt: $("chkAtualizarQt").checked,
    onProgresso: (pct) => { fill.style.width = `${pct}%`; txt.textContent = `Importando… ${pct}%`; },
    onLinha: (i, ok, erro, itemId) => {
      const l = S.linhas[i];
      l.situacao = ok ? "importada" : "erro_gravacao";
      l.erro = ok ? null : erro;
      if (itemId) l.item_id = itemId;
      if (ok && itemId && l.dados.referencia) S.existentes.set(String(l.dados.referencia).trim(), itemId);
      atualizacoes.set(l.id, l);
    },
  }).catch((e) => ({ itensGravados: 0, kitsGravados: 0, erros: [e.message || String(e)] }));
  const lista = [...atualizacoes.values()].map((l) => ({ id: l.id, lote_id: S.lote.id, empresa_id: S.empresaId, ordem: l.ordem, dados: l.dados, situacao: l.situacao, erro: l.erro, item_id: l.item_id }));
  for (let k = 0; k < lista.length; k += 300) {
    const { error } = await supabase.from("itens_importacao_linhas").upsert(lista.slice(k, k + 300));
    if (error) r.erros.push(`Não foi possível marcar as linhas como importadas: ${error.message}`);
  }
  const tudo = S.linhas.every((l) => l.situacao === "importada");
  await supabase.from("itens_importacao_lotes").update({
    status: tudo ? "importado" : "rascunho", importado_em: new Date().toISOString(), importado_por: (await supabase.auth.getUser()).data?.user?.id || null,
    resultado: { itens: r.itensGravados, kits: r.kitsGravados, erros: r.erros.slice(0, 200) },
  }).eq("id", S.lote.id);
  barra.classList.add("hidden");
  validar(); aplicarFiltro();
  mostrarResultado(r);
}

async function mostrarResultado(r) {
  const total = r.itensGravados + r.kitsGravados;
  const icone = $("resultIcon");
  icone.classList.toggle("erro", !!r.erros.length);
  icone.innerHTML = `<i data-lucide="${r.erros.length ? "alert-triangle" : "check-circle-2"}"></i>`;
  $("resultTitle").textContent = r.erros.length ? (total ? "Importação parcial" : "Falha na importação") : "Importação concluída";
  const pend = S.validacao.filter((v) => v.status === "pendente").length;
  $("resultDetail").innerHTML = `${total} linha(s) gravada(s) (${r.itensGravados} itens/componentes, ${r.kitsGravados} kits).`
    + (pend ? `<br>${pend} linha(s) com pendência continuam no rascunho.` : "")
    + (r.erros.length ? `<br><br>Problemas:<br>${r.erros.slice(0, 50).map(esc).join("<br>")}` : "");
  const orfaos = await encontrarComponentesOrfaos(S.empresaId).catch(() => []);
  const box = $("resultOrfaos");
  if (orfaos.length) {
    box.innerHTML = `<strong>⚠ ${orfaos.length} componente(s) sem nenhum kit vinculado</strong> — a peça existe no cadastro, mas não está em nenhum kit. Confira em Cadastro de Itens (filtro "Componente").`;
    box.classList.remove("hidden");
  } else box.classList.add("hidden");
  window.lucide?.createIcons?.();
  mostrar("resultado");
}

/* =====================================================================
   EVENTOS
===================================================================== */
function ligarGrade() {
  const g = $("grade");
  let quadro = 0;
  g.addEventListener("scroll", () => { if (S.editando) return; cancelAnimationFrame(quadro); quadro = requestAnimationFrame(() => renderJanela()); });
  const sombra = raizGrade();
  sombra.addEventListener("mousedown", (e) => {
    const td = e.target.closest("td.imp-c");
    const th = e.target.closest("th[data-linha]");
    if (S.editando && e.target === S.editando.el) return;
    if (td) {
      if (S.editando) fecharEdicao(true);
      const r = +td.dataset.r, c = +td.dataset.c;
      if (e.shiftKey) { if (!S.ancora) S.ancora = { ...S.sel }; } else S.ancora = null;
      S.sel = { r, c };
      marcarSelecao();
      e.preventDefault();
      g.focus({ preventScroll: true });
    } else if (th) {
      if (S.editando) fecharEdicao(true);
      const r = +th.dataset.linha;
      if (e.shiftKey) { if (!S.ancora) S.ancora = { r: S.sel.r, c: 0 }; S.sel = { r, c: S.colunas.length - 1 }; }
      else { S.ancora = { r, c: 0 }; S.sel = { r, c: S.colunas.length - 1 }; }
      marcarSelecao();
      e.preventDefault();
      g.focus({ preventScroll: true });
    }
  });
  sombra.addEventListener("mouseover", (e) => {
    if (!(e.buttons & 1) || S.editando) return;
    const td = e.target.closest("td.imp-c");
    if (!td) return;
    if (!S.ancora) S.ancora = { ...S.sel };
    S.sel = { r: +td.dataset.r, c: +td.dataset.c };
    marcarSelecao();
  });
  sombra.addEventListener("dblclick", (e) => { if (e.target.closest("td.imp-c")) iniciarEdicao(true); });
  sombra.addEventListener("click", (e) => { const th = e.target.closest("th[data-hc]"); if (th) renomearPreco(+th.dataset.hc); });
  g.addEventListener("keydown", (e) => {
    if (S.editando) return;
    const k = e.key, ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && k.toLowerCase() === "z") { e.preventDefault(); desfazer(); return; }
    if (ctrl && k.toLowerCase() === "d") { e.preventDefault(); preencherParaBaixo(); return; }
    if (ctrl && k.toLowerCase() === "a") { e.preventDefault(); S.ancora = { r: 0, c: 0 }; S.sel = { r: S.vista.length - 1, c: S.colunas.length - 1 }; marcarSelecao(); return; }
    if (ctrl) return; // Ctrl+C / Ctrl+V vão pelos eventos copy/paste
    const setas = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (setas[k]) { e.preventDefault(); mover(...setas[k], e.shiftKey); return; }
    if (k === "Tab") { e.preventDefault(); mover(0, e.shiftKey ? -1 : 1); return; }
    if (k === "Enter") { e.preventDefault(); if (e.shiftKey) mover(-1, 0); else iniciarEdicao(true); return; }
    if (k === "F2") { e.preventDefault(); iniciarEdicao(true); return; }
    if (k === "Delete" || k === "Backspace") { e.preventDefault(); limparFaixa(); return; }
    if (k === "PageDown") { e.preventDefault(); mover(20, 0, e.shiftKey); return; }
    if (k === "PageUp") { e.preventDefault(); mover(-20, 0, e.shiftKey); return; }
    if (k === "Home") { e.preventDefault(); S.ancora = null; S.sel.c = 0; marcarSelecao(); return; }
    if (k === "End") { e.preventDefault(); S.ancora = null; S.sel.c = S.colunas.length - 1; marcarSelecao(); return; }
    if (k.length === 1 && !e.altKey) { e.preventDefault(); S.ancora = null; iniciarEdicao(false, k); }
  });
  g.addEventListener("copy", (e) => { if (!S.editando) copiar(e); });
  g.addEventListener("paste", (e) => { if (!S.editando) colar(e); });
}

async function init() {
  renderColunasInfo();
  $("btnBaixarModelo").addEventListener("click", baixarModelo);
  const dz = $("dropzone"), input = $("importFileInput");
  input.addEventListener("change", (e) => criarRascunho(e.target.files?.[0]));
  ["dragenter", "dragover"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("is-dragover"); }));
  ["dragleave", "dragend"].forEach((ev) => dz.addEventListener(ev, () => dz.classList.remove("is-dragover")));
  dz.addEventListener("drop", (e) => { e.preventDefault(); dz.classList.remove("is-dragover"); criarRascunho(e.dataTransfer?.files?.[0]); });

  $("listaLotes").addEventListener("click", (e) => {
    const ex = e.target.closest("[data-excluir-lote]");
    if (ex) { e.stopPropagation(); excluirLote(ex.dataset.excluirLote); return; }
    const ab = e.target.closest("[data-abrir-lote]");
    if (ab) abrirLote(ab.dataset.abrirLote);
  });
  $("listaLotes").addEventListener("keydown", (e) => { const tr = e.target.closest("tr[data-abrir-lote]"); if (tr && e.key === "Enter") abrirLote(tr.dataset.abrirLote); });

  const voltar = async () => { await salvarTudoAgora(); history.replaceState(null, "", location.pathname); mostrar("lista"); carregarLista(); };
  $("btnVoltarLista").addEventListener("click", voltar);
  $("btnNovaImportacao").addEventListener("click", voltar);
  $("loteNome").addEventListener("change", async (e) => {
    const nome = e.target.value.trim() || S.lote.nome;
    e.target.value = nome;
    const { error } = await supabase.from("itens_importacao_lotes").update({ nome }).eq("id", S.lote.id);
    if (error) avisar(`Não foi possível renomear: ${error.message}`, "erro"); else S.lote.nome = nome;
  });
  $("filtros").addEventListener("click", (e) => { const b = e.target.closest("[data-filtro]"); if (b) { S.filtro = b.dataset.filtro; S.sel = { r: 0, c: S.sel.c }; aplicarFiltro(); } });
  let t;
  $("buscaGrade").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { S.busca = e.target.value; S.sel = { r: 0, c: S.sel.c }; aplicarFiltro(); }, 200); });
  $("btnAddLinha").addEventListener("click", adicionarLinha);
  $("btnExcluirLinhas").addEventListener("click", excluirLinhas);
  $("btnBaixarRascunho").addEventListener("click", baixarRascunho);
  $("btnImportarProntas").addEventListener("click", abrirImportar);
  $("btnConfirmarImportacao").addEventListener("click", confirmarImportar);
  document.querySelectorAll("[data-fechar-importar]").forEach((b) => b.addEventListener("click", () => $("importarModal").classList.remove("is-open")));
  $("btnAtalhosGrade").addEventListener("click", () => $("atalhosModal").classList.add("is-open"));
  document.querySelectorAll("[data-fechar-atalhos]").forEach((b) => b.addEventListener("click", () => $("atalhosModal").classList.remove("is-open")));
  $("btnAjudaImportacao").addEventListener("click", () => $("ajudaImportacaoModal").classList.add("is-open"));
  $("btnFecharAjudaImportacao").addEventListener("click", () => $("ajudaImportacaoModal").classList.remove("is-open"));
  ["ajudaImportacaoModal", "importarModal", "atalhosModal"].forEach((id) => $(id).addEventListener("click", (e) => { if (e.target.id === id) $(id).classList.remove("is-open"); }));
  window.addEventListener("beforeunload", (e) => { if (S.pendentes.size || S.salvando) { salvarTudoAgora(); e.preventDefault(); } });
  ligarGrade();

  const ctx = await window.aguardarContexto?.();
  S.empresaId = ctx?.empresa_id || await getEmpresaAtualId();
  const id = new URLSearchParams(location.search).get("lote");
  if (id) abrirLote(id); else { mostrar("lista"); carregarLista(); }
}

init();
