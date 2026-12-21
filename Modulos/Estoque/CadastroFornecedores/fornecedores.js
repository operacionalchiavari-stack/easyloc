(async function () {
"use strict";

console.log("📦 cadastro-fornecedores módulo carregado");

/* =====================================================
   CONTEXTO & SUPABASE
===================================================== */

if (!window.supabaseClient) {
  throw new Error("❌ Supabase client não encontrado");
}

// ⏳ window.aguardarContexto (js/core/context.js) espera window.__CONTEXT
// estar pronto — necessário porque cada módulo agora é um documento próprio
// e pode carregar antes do contexto terminar de resolver no Supabase.
const contexto = await window.aguardarContexto();
if (!contexto?.empresa_id) {
  throw new Error("❌ empresa_id não encontrado no contexto");
}
const empresaId = contexto.empresa_id;

const sb = window.supabaseClient;

function mostrarDetalhesFornecedor() {
  document.querySelector(".container-fornecedores")?.classList.add("hidden");
  document.getElementById("modalFornecedor").classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "instant" });
}

function mostrarListaFornecedores() {
  document.getElementById("modalFornecedor").classList.add("hidden");
  document.querySelector(".container-fornecedores")?.classList.remove("hidden");
}

/* =====================================================
   GOOGLE AUTOCOMPLETE
===================================================== */

let autocompleteFornecedor = null;

function iniciarAutocompleteEndereco() {
  const input = document.getElementById("enderecoGoogle");
  if (!input) return;

  if (!window.google?.maps?.places) {
    window.carregarGooglePlaces?.()
      .then(() => iniciarAutocompleteEndereco())
      .catch((error) => {
        console.warn("Google Places nao carregado:", error);
        mostrarAlerta?.("Google Places nao configurado. Verifique a chave do Google Maps.");
      });
    return;
  }

  if (autocompleteFornecedor) return;

  autocompleteFornecedor = new google.maps.places.Autocomplete(input, {
    componentRestrictions: { country: "br" },
    fields: ["address_components", "geometry", "formatted_address", "name"]
  });

  autocompleteFornecedor.addListener("place_changed", () => {
    const place = autocompleteFornecedor.getPlace();
    if (!place.address_components) return;

    const mapa = {};

    place.address_components.forEach(c => {
      c.types.forEach(t => mapa[t] = c.long_name);
    });

    setVal("endLogradouro", mapa.route);
    setVal("endNumero", mapa.street_number);
    setVal("endBairro", mapa.sublocality || mapa.neighborhood);
    setVal("endCidade", mapa.administrative_area_level_2);
    setVal("endEstado", mapa.administrative_area_level_1);
    setVal("endCep", mapa.postal_code);

    if (place.geometry?.location) {
      setVal("endLatitude", place.geometry.location.lat());
      setVal("endLongitude", place.geometry.location.lng());
    }
  });
}
function setVal(id, value) {
  const el = document.getElementById(id);
  if (el && value) el.value = value;
}
/* =====================================================
   CONSULTA AUTOMÁTICA CNPJ
===================================================== */

async function consultarCNPJ(cnpj) {

  const apenasNumeros = (cnpj || "").replace(/\D/g, "");

  if (apenasNumeros.length !== 14) return;

  try {

    const response = await fetch(
      `https://brasilapi.com.br/api/cnpj/v1/${apenasNumeros}`
    );

    if (!response.ok) {
      console.warn("CNPJ não encontrado");
      return;
    }

    const data = await response.json();

    // Preenche automaticamente
document.getElementById("fNome").value = data.razao_social || "";

// Nome fantasia pode vir null, vazio ou nem existir
const fantasia =
  data.nome_fantasia ||
  data.fantasia ||
  data.nome ||
  data.razao_social || "";

document.getElementById("fFantasia").value = fantasia;


    document.getElementById("endLogradouro").value = data.logradouro || "";
    document.getElementById("endNumero").value = data.numero || "";
    document.getElementById("endBairro").value = data.bairro || "";
    document.getElementById("endCidade").value = data.municipio || "";
    document.getElementById("endEstado").value = data.uf || "";
    document.getElementById("endCep").value = data.cep || "";

    document.getElementById("enderecoGoogle").value =
      `${data.logradouro || ""}, ${data.numero || ""} - ${data.municipio || ""} ${data.uf || ""}`;

  } catch (err) {
    console.error("Erro ao consultar CNPJ:", err);
  }
}

/* =====================================================
   LISTAR
===================================================== */

async function carregarFornecedores() {

  const { data, error } = await sb
    .from("fornecedores")
    .select("*")
    .eq("empresa_id", empresaId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("❌ Erro ao buscar:", error);
    return;
  }

  Fornecedores_renderizarStats(data || []);
  fornecedoresLista = data || [];
  filtrarFornecedores();
}

// 15/11/2026: pesquisa na linha do título (nome, fantasia, documento, telefone, e-mail, contato, categoria)
let fornecedoresLista = [];
const semAcento = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const CATEGORIAS_FORNECEDOR = {
  "madeira": "Madeira",
  "metal": "Metal",
  "tecidos": "Tecidos",
  "servicos": "Serviços",
  "limpeza": "Limpeza",
  "locacao_moveis": "Locação de móveis",
  "tintas": "Tintas e pintura",
  "construcao": "Material de construção",
  "embalagens": "Embalagens e stretch",
  "ferramentas": "Ferramentas e ferragens",
  "compressores": "Compressores",
  "lavanderia": "Lavanderia"
};
function filtrarFornecedores() {
  const q = semAcento(document.getElementById("filtroTexto")?.value).trim();
  const digitos = q.replace(/\D/g, "");
  const tipo = document.getElementById("filtroTipo")?.value || "";
  const categoria = document.getElementById("filtroCategoria")?.value || "";
  const lista = fornecedoresLista.filter((f) => {
    if (tipo && f.tipo !== tipo) return false;
    if (categoria && f.categoria !== categoria) return false;
    if (!q) return true;
    const texto = semAcento([f.nome_razao_social, f.nome_fantasia, f.email, f.contato_responsavel, f.categoria, CATEGORIAS_FORNECEDOR[f.categoria], f.tipo, f.cidade, f.observacoes].join(" "));
    if (texto.includes(q)) return true;
    return digitos.length >= 3 && String(f.documento || "").replace(/\D/g, "").concat(" ", String(f.telefone || "").replace(/\D/g, "")).includes(digitos);
  });
  window.EasyLocListPager?.reset?.("cadastro-fornecedores");
  renderizarTabela(lista);
}
document.addEventListener("input", (e) => { if (e.target?.id === "filtroTexto") filtrarFornecedores(); });
document.addEventListener("change", (e) => {
  if (["filtroTipo", "filtroCategoria"].includes(e.target?.id)) filtrarFornecedores();
});

function Fornecedores_renderizarStats(lista) {
  const set = (id, valor) => {
    const el = document.getElementById(id);
    if (el) el.textContent = valor;
  };

  const total = lista.length;
  const ativos = lista.filter(f => f.status === "ativo").length;
  const inativos = lista.filter(f => f.status !== "ativo").length;
  const servicos = lista.filter(f => f.tipo === "servicos" || f.tipo === "ambos").length;
  const percentAtivos = total ? Math.round((ativos / total) * 100) : 0;

  set("fornecedoresStatTotal", total);
  set("fornecedoresStatAtivos", ativos);
  set("fornecedoresStatAtivosPercent", `${percentAtivos}% do total`);
  set("fornecedoresStatInativos", inativos);
  set("fornecedoresStatServicos", servicos);
}

function renderizarTabela(lista) {

  const tabela = document.getElementById("tabelaFornecedores");
  if (!tabela) return;

  tabela.innerHTML = "";

  const paginaFornecedores = window.EasyLocListPager?.slice(
    "cadastro-fornecedores",
    lista,
    renderizarTabela
  ) || lista;

  paginaFornecedores.forEach(f => {

    const tr = document.createElement("tr");
    tr.style.cursor = "pointer";

    // clique na linha abre detalhe (exceto quando clicar nos botões)
    tr.addEventListener("click", (e) => {
      if (e.target.closest(".action-btn")) return;
      abrirModalDetalheFornecedor(f);
    });

    tr.innerHTML = `
      <td><span class="forn-nome-linha"><span class="forn-foto forn-foto-mini">${esc(String(f.nome_fantasia || f.nome_razao_social || "?").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase())}${f.foto_url ? `<img src="${esc(f.foto_url)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</span>${esc(f.nome_razao_social || "-")}</span></td>
      <td>${esc(formatarDocumentoFornecedor(f.documento) || "-")}</td>
      <td>${esc(f.telefone || "-")}</td>
      <td>${esc(f.email || "-")}</td>
      <td><span class="badge tipo">${esc(f.tipo || "-")}</span></td>
      <td><span class="badge categoria">${esc(CATEGORIAS_FORNECEDOR[f.categoria] || f.categoria || "-")}</span></td>
      <td>
        <span class="badge ${esc(f.status || "")}">
          ${f.status === "ativo" ? "Ativo" : "Inativo"}
        </span>
      </td>
    `;

    tabela.appendChild(tr);
  });

  window.EasyLocListPager?.render(
    "cadastro-fornecedores",
    tabela,
    lista,
    renderizarTabela
  );
}

function formatarDocumentoFornecedor(valor) {
  const digitos = String(valor || "").replace(/\D/g, "");
  if (digitos.length === 14) return digitos.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (digitos.length === 11) return digitos.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return String(valor || "");
}

function esc(v) {
  return String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/* =====================================================
   MODAL
===================================================== */

function abrirModalFornecedor() {

  const modal = document.getElementById("modalFornecedor");
  if (!modal) return;

  fornecedorSelecionado = null;
  modoFornecedor = "novo";

  document.getElementById("modalTitulo").innerText = "Novo Fornecedor";

  limparFormulario();

  // 🔥 GARANTE QUE ESTÁ DESBLOQUEADO
  bloquearFormularioFornecedor(false);

  // 🔥 ESCONDE BOTÃO LÁPIS
  mostrarBotaoEditar(false);

  // 🔥 GARANTE BOTÃO SALVAR VISÍVEL
  const btnSalvar = document.getElementById("btnSalvarFornecedor");
  if (btnSalvar) btnSalvar.style.display = "inline-flex";

  mostrarDetalhesFornecedor();

  setTimeout(() => {
    iniciarAutocompleteEndereco();
    initTagsFornecedor();
  }, 200);
}

function fecharModalFornecedor() {
  mostrarListaFornecedores();
}

window.fecharModalFornecedor = fecharModalFornecedor;

/* =====================================================
   LIMPAR FORM
===================================================== */

function limparFormulario() {

  const campos = document.querySelectorAll("#modalFornecedor input, #modalFornecedor select, #modalFornecedor textarea");
  campos.forEach(c => c.value = "");

  document.querySelectorAll(".tag.selected")
    .forEach(t => t.classList.remove("selected"));

  document.getElementById("fStatus").value = "ativo";
  const fech = document.getElementById("fFechamento"); if (fech) fech.checked = false;
  const per = document.getElementById("fFechPeriodo"); if (per) per.value = "mensal";
  pintarPeriodoFechamento();
  fotoForn.arquivo = null; fotoForn.removida = false; pintarFotoFornecedor(null);
  const ativo = document.getElementById("fPortalAtivo"); if (ativo) ativo.checked = true;
  pintarLinkPortal("");
}

/* Período de fechamento (nov/2026; 28/11 como o ciclo do cartão): mensal, quinzenal ou semanal, com o dia em que o período TERMINA.
   Ex.: semanal terminando na segunda = de terça a segunda; um frete na terça já cai no período seguinte. */
const DIAS_FECH = ["", "segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];
function pintarPeriodoFechamento() {
  const per = document.getElementById("fFechPeriodo")?.value || "mensal", semanal = per === "semanal";
  const mes = document.getElementById("fFechDiaMesCampo"), sem = document.getElementById("fFechDiaSemanaCampo");
  if (mes) mes.hidden = per !== "mensal";
  if (sem) sem.hidden = !semanal;
  const r = document.getElementById("fFechResumo"); if (!r) return;
  const ligado = !!document.getElementById("fFechamento")?.checked;
  let t = "";
  if (semanal) { const d = Number(document.getElementById("fFechDiaSemana")?.value) || 0; t = d ? "Período: de " + DIAS_FECH[d % 7 + 1] + " a " + DIAS_FECH[d] + ". O que for feito na " + DIAS_FECH[d % 7 + 1] + " já entra no período seguinte." : "Escolha o dia em que o período termina."; }
  else if (per === "quinzenal") t = "Períodos: do dia 1 ao 15 e do dia 16 ao fim do mês.";
  else { const d = Number(document.getElementById("fFechDia")?.value) || 0; t = d && d < 31 ? "Período: do dia " + (d + 1) + " de um mês ao dia " + d + " do mês seguinte." : "Período: o mês inteiro (do dia 1 ao último dia)."; }
  r.textContent = ligado ? t + " Depois que o período fecha, o Financeiro programa o pagamento em Fechamentos." : "";
}
["fFechDiaSemana", "fFechDia", "fFechamento"].forEach((id) => { const el = document.getElementById(id); el?.addEventListener("change", pintarPeriodoFechamento); el?.addEventListener("input", pintarPeriodoFechamento); });
document.getElementById("fFechPeriodo")?.addEventListener("change", pintarPeriodoFechamento);

/* Foto (logo) do fornecedor (nov/2026): bucket itens, pasta <empresa>/fornecedores/. Obrigatória em Locação de móveis. */
const fotoForn = { arquivo: null, removida: false };
function pintarFotoFornecedor(url) {
  const prev = document.getElementById("fFotoPrev");
  if (!prev) return;
  const nome = (document.getElementById("fFantasia")?.value || document.getElementById("fNome")?.value || "").trim();
  const ini = nome.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase() || "?";
  prev.innerHTML = esc(ini) + (url ? '<img src="' + esc(url) + '" alt="">' : "");
  document.getElementById("fFotoRemover").hidden = !url;
  const obrig = document.getElementById("fCategoria")?.value === "locacao_moveis";
  document.getElementById("fFotoObrig").hidden = !obrig;
}
document.getElementById("fFoto")?.addEventListener("change", (e) => {
  const f = e.target.files?.[0]; if (!f) return;
  if (!/^image\//.test(f.type) || f.size > 15 * 1024 * 1024) { mostrarAlerta("Escolha uma imagem de até 15 MB."); e.target.value = ""; return; }
  fotoForn.arquivo = f; fotoForn.removida = false; pintarFotoFornecedor(URL.createObjectURL(f));
});
document.getElementById("fFotoRemover")?.addEventListener("click", () => {
  fotoForn.arquivo = null; fotoForn.removida = true; document.getElementById("fFoto").value = ""; pintarFotoFornecedor(null);
});
document.getElementById("fCategoria")?.addEventListener("change", () => {
  const atual = fotoForn.arquivo ? URL.createObjectURL(fotoForn.arquivo) : (fotoForn.removida ? null : fornecedorSelecionado?.foto_url || null);
  pintarFotoFornecedor(atual);
});
async function salvarFotoFornecedor(id, anterior) {
  try {
    if (fotoForn.arquivo) {
      const f = fotoForn.arquivo;
      const ext = (f.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      const path = empresaId + "/fornecedores/" + id + "-" + Date.now() + "." + ext;
      const up = await sb.storage.from("itens").upload(path, f, { upsert: true, contentType: f.type });
      if (up.error) throw up.error;
      const url = sb.storage.from("itens").getPublicUrl(path).data.publicUrl;
      const { error } = await sb.from("fornecedores").update({ foto_url: url, foto_path: path }).eq("id", id).eq("empresa_id", empresaId);
      if (error) throw error;
      if (anterior?.foto_path && anterior.foto_path !== path) sb.storage.from("itens").remove([anterior.foto_path]).catch(() => {});
    } else if (fotoForn.removida && anterior?.foto_url) {
      const { error } = await sb.from("fornecedores").update({ foto_url: null, foto_path: null }).eq("id", id).eq("empresa_id", empresaId);
      if (error) throw error;
      if (anterior.foto_path) sb.storage.from("itens").remove([anterior.foto_path]).catch(() => {});
    }
    fotoForn.arquivo = null; fotoForn.removida = false;
    return true;
  } catch (err) {
    mostrarAlerta("Fornecedor salvo, mas a foto não: " + (err.message || err), "Foto do fornecedor");
    return false;
  }
}

/* Acesso da transportadora ao Cadastro de Fretes (out/2026): login e senha gravados pela função do banco
   (a senha nunca volta para a tela; deixar em branco mantém a atual). */
function pintarLinkPortal(login) {
  const el = document.getElementById("fPortalLink");
  if (!el) return;
  const url = new URL("../../Chiavari/Fretes/fretes.html", location.href).href;
  el.hidden = !login;
  const urlParceiro = new URL("../../Comercial/Terceirizacoes/parceiro.html", location.href).href;
  el.innerHTML = login ? 'Link da transportadora: <a href="' + url + '" target="_blank" rel="noopener">' + url + '</a><br>Link do parceiro de sublocação: <a href="' + urlParceiro + '" target="_blank" rel="noopener">' + urlParceiro + '</a> · login <b>' + login + '</b>' : "";
}
async function salvarPortalFornecedor(id, anterior) {
  const login = (document.getElementById("fPortalLogin")?.value || "").trim();
  const senha = document.getElementById("fPortalSenha")?.value || "";
  const ativo = !!document.getElementById("fPortalAtivo")?.checked;
  if (!login && !anterior?.portal_login) return true;
  const mudou = login !== (anterior?.portal_login || "") || senha || ativo !== !!anterior?.portal_ativo;
  if (!mudou) return true;
  const { error } = await sb.rpc("fornecedor_portal_salvar", { p_empresa: empresaId, p_fornecedor: id, p_login: login, p_senha: senha, p_ativo: ativo });
  if (error) { mostrarAlerta("Fornecedor salvo, mas o acesso da transportadora não: " + (error.message || error), "Acesso ao Cadastro de Fretes"); return false; }
  return true;
}

/* =====================================================
   TAGS
===================================================== */

function initTagsFornecedor() {
  document.querySelectorAll(".tag").forEach(tag => {
    tag.onclick = () => tag.classList.toggle("selected");
  });
}

function coletarTagsSelecionadas() {

  const resultado = {};
  document.querySelectorAll(".tag.selected").forEach(tag => {

    const grupo = tag.dataset.group;
    const valor = tag.dataset.value;

    if (!resultado[grupo]) resultado[grupo] = [];
    resultado[grupo].push(valor);
  });

  return resultado;
}

/* =====================================================
   SALVAR
===================================================== */

async function salvarFornecedor() {

  const nome = document.getElementById("fNome").value.trim();
  const fantasia = document.getElementById("fFantasia").value.trim();
  const documento = document.getElementById("fDocumento").value.replace(/\D/g, "");
  const tipo = document.getElementById("fTipo").value;
  const categoria = document.getElementById("fCategoria").value;
  const endereco = document.getElementById("enderecoGoogle").value.trim();
  const email = document.getElementById("fEmail").value.trim();
  const telefone = document.getElementById("fTelefone").value.replace(/\D/g, "");
  const latitude = document.getElementById("endLatitude").value;
  const longitude = document.getElementById("endLongitude").value;

  /* ================= VALIDAÇÕES ================= */

  if (categoria === "locacao_moveis" && !fotoForn.arquivo && (fotoForn.removida || !fornecedorSelecionado?.foto_url)) {
    mostrarAlerta("Empresa de locação de móveis precisa de foto (o logo da empresa).", "Foto obrigatória");
    return;
  }

  if (!nome) {
mostrarAlerta("Razão Social é obrigatória");
    return;
  }

  if (!validarCNPJ(documento)) {
mostrarAlerta("CNPJ inválido");
    return;
  }

  if (!tipo) {
mostrarAlerta("Selecione o tipo do fornecedor");
    return;
  }

if (!latitude || !longitude) {
mostrarAlerta("Selecione o endereço corretamente na lista do Google");

  return;
}


  if (email && !validarEmail(email)) {
mostrarAlerta("E-mail inválido");
    return;
  }

  if (telefone && telefone.length < 10) {
mostrarAlerta("Telefone inválido");
    return;
  }

  const tags = coletarTagsSelecionadas();

  if (!tags.operacional || tags.operacional.length === 0) {
mostrarAlerta("Selecione pelo menos uma tag Operacional");
    return;
  }

  /* ================= BLOQUEIO DUPLICIDADE ================= */
const { data: existente } = await sb
  .from("fornecedores")
  .select("id")
  .eq("empresa_id", empresaId)
  .eq("documento", documento)
  .maybeSingle();

if (existente && existente.id !== fornecedorSelecionado?.id) {
  mostrarAlerta("Já existe fornecedor cadastrado com esse CNPJ");
  return;
}



  if (document.getElementById("fFechamento")?.checked && document.getElementById("fFechPeriodo")?.value === "semanal" && !document.getElementById("fFechDiaSemana")?.value) {
    mostrarAlerta("Escolha em que dia da semana o período de fechamento termina.");
    return;
  }

  /* ================= PAYLOAD ================= */

  const payload = {
    empresa_id: empresaId,
    nome_razao_social: nome,
    nome_fantasia: fantasia,
    documento,
    tipo,
    categoria,
    status: document.getElementById("fStatus").value,
    fechamento_mensal: !!document.getElementById("fFechamento")?.checked,
    fechamento_periodo: ["semanal", "quinzenal"].includes(document.getElementById("fFechPeriodo")?.value) ? document.getElementById("fFechPeriodo").value : "mensal",
    fechamento_dia: document.getElementById("fFechPeriodo")?.value === "mensal" ? (Number(document.getElementById("fFechDia")?.value) || null) : document.getElementById("fFechPeriodo")?.value === "quinzenal" ? 15 : null,
    fechamento_dia_semana: document.getElementById("fFechPeriodo")?.value === "semanal" ? (Number(document.getElementById("fFechDiaSemana")?.value) || null) : null,
    forma_pagamento_padrao: document.getElementById("fFormaPadrao")?.value || null,
    condicao_pagamento_padrao: (document.getElementById("fCondPadrao")?.value || "").trim() || null,
    telefone,
    email,
    contato_responsavel: document.getElementById("fContato").value,
    observacoes: document.getElementById("fObservacoes").value.trim(),
    endereco_google: endereco,
    logradouro: document.getElementById("endLogradouro").value,
    numero: document.getElementById("endNumero").value,
    bairro: document.getElementById("endBairro").value,
    cidade: document.getElementById("endCidade").value,
    estado: document.getElementById("endEstado").value,
    cep: document.getElementById("endCep").value,
    latitude: latitude ? parseFloat(latitude) : null,
    longitude: longitude ? parseFloat(longitude) : null,
    informacoes_adicionais: tags
  };

  let error, salvoId = fornecedorSelecionado?.id || null;

  if (fornecedorSelecionado?.id) {
    ({ error } = await sb
      .from("fornecedores")
      .update(payload)
      .eq("id", fornecedorSelecionado.id)
      .eq("empresa_id", empresaId));
  } else {
    let novo;
    ({ data: novo, error } = await sb
      .from("fornecedores")
      .insert(payload).select("id").single());
    salvoId = novo?.id || null;
  }

  if (error) {
    console.error("❌ Erro ao salvar:", error);
    mostrarAlerta("Erro ao salvar fornecedor", "Erro");
    return;
  }

  if (salvoId && !(await salvarFotoFornecedor(salvoId, fornecedorSelecionado))) { await carregarFornecedores(); return; }
  if (salvoId && !(await salvarPortalFornecedor(salvoId, fornecedorSelecionado))) { await carregarFornecedores(); return; }

  fecharModalFornecedor();
  fornecedorSelecionado = null;
  await carregarFornecedores();
}

/* =====================================================
   INIT SPA SAFE
===================================================== */

function initCadastroFornecedores() {

  console.log("🚀 initCadastroFornecedores");

  /* =====================================
     ANTI DUPLA INICIALIZAÇÃO (SPA SAFE)
  ===================================== */
  if (window.__fornecedores_Eventos) {
    console.log("⚠️ fornecedores já inicializado");
    return;
  }

  window.__fornecedores_Eventos = true;

  /* =====================================
     GARANTE DOM PRESENTE
  ===================================== */
  const tabela = document.getElementById("tabelaFornecedores");
  if (!tabela) {
    console.warn("Tabela fornecedores não encontrada");
    return;
  }

  /* =====================================
     CARREGAMENTO INICIAL
  ===================================== */
  carregarFornecedores();

  /* =====================================
     BOTÃO NOVO FORNECEDOR
  ===================================== */
  const btn = document.getElementById("btnNovoFornecedor");
  if (btn) {
    btn.onclick = abrirModalFornecedor;
  }

  /* =====================================
     CONSULTA AUTOMÁTICA CNPJ
  ===================================== */
  const campoCNPJ = document.getElementById("fDocumento");

  if (campoCNPJ) {
    campoCNPJ.addEventListener("blur", () => {
      consultarCNPJ(campoCNPJ.value);
    });
  }

  /* =====================================
     DESTROY DO MÓDULO (🔥 ESSENCIAL)
  ===================================== */
  window.__activeModuleDestroy = function () {

    console.log("🧹 destroy fornecedores");

    window.__fornecedores_Eventos = false;

    const btn = document.getElementById("btnNovoFornecedor");
    if (btn) btn.onclick = null;

  };

  /* =====================================
     FINALIZA LOADER
  ===================================== */
  window.finalizarCarregamentoModulo?.();
}


/* =====================================
   ESTADO GLOBAL
===================================== */
let fornecedorSelecionado = null;
let modoFornecedor = "novo";

/* =====================================================
   MODAL DETALHE / VISUALIZAÇÃO
===================================================== */

function abrirModalDetalheFornecedor(f) {

  fornecedorSelecionado = f;
  modoFornecedor = "detalhe";

  document.getElementById("modalTitulo").innerText = "Detalhes do Fornecedor";

  preencherFormularioFornecedor(f);

  bloquearFormularioFornecedor(true);

  mostrarBotaoEditar(true);

  mostrarDetalhesFornecedor();
}

/* =====================================================
   EDITAR (ATIVA EDIÇÃO NO MESMO MODAL)
===================================================== */

function prepararEdicaoFornecedor(f) {

  fornecedorSelecionado = f;
  modoFornecedor = "editar";

  document.getElementById("modalTitulo").innerText = "Editar Fornecedor";

  preencherFormularioFornecedor(f);

  bloquearFormularioFornecedor(false);

  mostrarBotaoEditar(false);

  mostrarDetalhesFornecedor();

  setTimeout(() => {
    iniciarAutocompleteEndereco();
    initTagsFornecedor();
  }, 200);
}

/* =====================================================
   PREENCHER FORMULÁRIO
===================================================== */

function preencherFormularioFornecedor(f) {

  document.getElementById("fNome").value = f.nome_razao_social || "";
  document.getElementById("fFantasia").value = f.nome_fantasia || "";
  document.getElementById("fDocumento").value = formatarDocumentoFornecedor(f.documento);
  document.getElementById("fTipo").value = f.tipo || "";
  document.getElementById("fCategoria").value = f.categoria || "";
  fotoForn.arquivo = null; fotoForn.removida = false; pintarFotoFornecedor(f.foto_url || null);
  document.getElementById("fStatus").value = f.status || "ativo";
  document.getElementById("fFechamento").checked = !!f.fechamento_mensal;
  document.getElementById("fFechDia").value = f.fechamento_dia || "";
  document.getElementById("fFechPeriodo").value = ["semanal", "quinzenal"].includes(f.fechamento_periodo) ? f.fechamento_periodo : "mensal";
  document.getElementById("fFechDiaSemana").value = f.fechamento_dia_semana || "";
  pintarPeriodoFechamento();
  document.getElementById("fFormaPadrao").value = f.forma_pagamento_padrao || "";
  document.getElementById("fCondPadrao").value = f.condicao_pagamento_padrao || "";
  document.getElementById("fTelefone").value = f.telefone || "";
  document.getElementById("fEmail").value = f.email || "";
  document.getElementById("fContato").value = f.contato_responsavel || "";
  document.getElementById("fObservacoes").value = f.observacoes || "";

  document.getElementById("enderecoGoogle").value = f.endereco_google || "";
  document.getElementById("endLogradouro").value = f.logradouro || "";
  document.getElementById("endNumero").value = f.numero || "";
  document.getElementById("endBairro").value = f.bairro || "";
  document.getElementById("endCidade").value = f.cidade || "";
  document.getElementById("endEstado").value = f.estado || "";
  document.getElementById("endCep").value = f.cep || "";
  document.getElementById("endLatitude").value = f.latitude ?? "";
  document.getElementById("endLongitude").value = f.longitude ?? "";
  if (document.getElementById("fPortalLogin")) {
    document.getElementById("fPortalLogin").value = f.portal_login || "";
    document.getElementById("fPortalSenha").value = "";
    document.getElementById("fPortalSenha").placeholder = f.portal_login ? "deixe em branco para manter" : "mín. 6 caracteres";
    document.getElementById("fPortalAtivo").checked = f.portal_login ? !!f.portal_ativo : true;
    pintarLinkPortal(f.portal_login || "");
  }

  // limpa tags
  document.querySelectorAll(".tag.selected")
    .forEach(t => t.classList.remove("selected"));

  if (f.informacoes_adicionais && typeof f.informacoes_adicionais === "object") {
    Object.entries(f.informacoes_adicionais).forEach(([grupo, valores]) => {
      (valores || []).forEach(v => {
        const el = document.querySelector(`.tag[data-group="${grupo}"][data-value="${v}"]`);
        if (el) el.classList.add("selected");
      });
    });
  }
}

/* =====================================================
   BLOQUEAR / DESBLOQUEAR FORM
===================================================== */

function bloquearFormularioFornecedor(bloquear) {

  document
    .querySelectorAll("#modalFornecedor input, #modalFornecedor select, #modalFornecedor textarea")
    .forEach(el => el.disabled = bloquear);

  document.querySelectorAll(".tag").forEach(tag => {
    if (bloquear) {
      tag.classList.add("disabled");
      tag.style.pointerEvents = "none";
      tag.style.opacity = "0.6";
    } else {
      tag.classList.remove("disabled");
      tag.style.pointerEvents = "auto";
      tag.style.opacity = "1";
    }
  });

  // botão salvar
  const btnSalvar = document.getElementById("btnSalvarFornecedor");
  if (btnSalvar) {
    btnSalvar.style.display = bloquear ? "none" : "inline-flex";
  }
}

/* =====================================================
   BOTÃO LÁPIS
===================================================== */

function mostrarBotaoEditar(mostrar) {

  let btn = document.getElementById("btnEditarFornecedor");

  if (!btn) {
    btn = document.createElement("button");
    btn.id = "btnEditarFornecedor";
    btn.innerHTML = "✏️";
    btn.className = "btn secondary";
    btn.style.marginLeft = "auto";

    btn.onclick = () => {
      modoFornecedor = "editar";
      bloquearFormularioFornecedor(false);
      mostrarBotaoEditar(false);
    };

    document.querySelector("#modalFornecedor .modal-header")
      .appendChild(btn);
  }

  btn.style.display = mostrar ? "inline-flex" : "none";
}
function validarCNPJ(cnpj) {

  if (!cnpj || cnpj.length !== 14) return false;

  if (/^(\d)\1+$/.test(cnpj)) return false;

  let tamanho = cnpj.length - 2;
  let numeros = cnpj.substring(0, tamanho);
  let digitos = cnpj.substring(tamanho);
  let soma = 0;
  let pos = tamanho - 7;

  for (let i = tamanho; i >= 1; i--) {
    soma += numeros.charAt(tamanho - i) * pos--;
    if (pos < 2) pos = 9;
  }

  let resultado = soma % 11 < 2 ? 0 : 11 - soma % 11;
  if (resultado != digitos.charAt(0)) return false;

  tamanho = tamanho + 1;
  numeros = cnpj.substring(0, tamanho);
  soma = 0;
  pos = tamanho - 7;

  for (let i = tamanho; i >= 1; i--) {
    soma += numeros.charAt(tamanho - i) * pos--;
    if (pos < 2) pos = 9;
  }

  resultado = soma % 11 < 2 ? 0 : 11 - soma % 11;

  return resultado == digitos.charAt(1);
}
function validarEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
function mostrarAlerta(mensagem, titulo = "Atenção") {
  if (typeof window.alerta === "function") {
    window.alerta(mensagem, titulo, titulo === "Erro" ? "erro" : "aviso");
    return;
  }

  alert(mensagem);
}
function fecharModalAlerta() {
  window.fecharAlertaGlobal?.();
}

/* =====================================================
   REGISTRO MODULE LOADER ✅ EASYLOC SPA
===================================================== */

window.addEventListener("fornecedores-atualizar", carregarFornecedores);
window.initCadastroFornecedores = initCadastroFornecedores;
requestAnimationFrame(() => requestAnimationFrame(window.initCadastroFornecedores));

})();
