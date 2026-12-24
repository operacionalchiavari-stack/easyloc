function initCadastroClientes(){
  "use strict";

  // evita listeners duplicados
const root = document.querySelector("#clientTable");
if (!root) return;

if (root.dataset.initialized === "true") return;
root.dataset.initialized = "true";

  /* =====================================================
     UTIL
  ===================================================== */
  function normalizarDataUltimaLocacao(valor) {
    if (!valor) return null;

    if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
      return valor;
    }

    const match = valor.match(/\d+/);
    if (match) {
      const dias = parseInt(match[0], 10);
      const d = new Date();
      d.setDate(d.getDate() - dias);
      return d.toISOString().slice(0, 10);
    }

    return null;
  }

  /* =====================================================
     VALIDAÇÕES - CLIENTE
  ===================================================== */

  // remove tudo que não é número
  function soNumeros(v) {
    return (v || "").replace(/\D/g, "");
  }

  /* ---------- CPF ---------- */
  function validarCPF(cpf) {
    cpf = soNumeros(cpf);

    if (cpf.length !== 11) return false;
    if (/^(\d)\1{10}$/.test(cpf)) return false;

    let soma = 0;
    let resto;

    for (let i = 1; i <= 9; i++) {
      soma += parseInt(cpf.substring(i - 1, i)) * (11 - i);
    }

    resto = (soma * 10) % 11;
    if (resto >= 10) resto = 0;
    if (resto !== parseInt(cpf.substring(9, 10))) return false;

    soma = 0;
    for (let i = 1; i <= 10; i++) {
      soma += parseInt(cpf.substring(i - 1, i)) * (12 - i);
    }

    resto = (soma * 10) % 11;
    if (resto >= 10) resto = 0;
    if (resto !== parseInt(cpf.substring(10, 11))) return false;

    return true;
  }

  /* ---------- EMAIL ---------- */
  function validarEmail(email) {
    if (!email) return false;
    email = email.trim().toLowerCase();

    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
  }

  /* ---------- TELEFONE (BR) ---------- */
  function validarTelefoneBR(tel) {
    tel = soNumeros(tel);

    if (tel.length < 10 || tel.length > 11) return false;
    if (tel[0] === "0") return false;
    if (tel.length === 11 && tel[2] !== "9") return false;

    return true;
  }

  /* ---------- TAGS ---------- */
  function validarTagsObrigatorias() {
    let valido = true;

    document.querySelectorAll(".tag-group").forEach(group => {
      const groupName = group.dataset.group;
      if (!groupName) return;
      if (group.dataset.obrigatoria === "false") return;

      const selecionadas = group.querySelectorAll(".tag.selected");

      if (selecionadas.length === 0) {
        valido = false;
      }
    });

    if (!valido) {
      mostrarAlerta("Selecione pelo menos uma opção em cada grupo de tags.");
      return false;
    }

    return true;
  }

  /* ---------- VALIDAÇÃO COMPLETA DO CLIENTE ---------- */
  function validarClienteCompleto() {
    // Só nome, telefone e e-mail são obrigatórios (nov/2026). O resto é opcional,
    // mas, se for preenchido, precisa estar certo. O aviso lista tudo de uma vez.
    const faltas = [];
    let primeiro = null;
    const marcar = (campo, texto) => { faltas.push(texto); if (!primeiro) primeiro = campo; };
    if (!nome.value.trim()) marcar(nome, "Nome / Razão Social");
    if (!telefone.value.trim()) marcar(telefone, "Telefone");
    else if (!validarTelefoneBR(telefone.value)) marcar(telefone, "Telefone válido (DDD + número)");
    if (!email.value.trim()) marcar(email, "E-mail");
    else if (!validarEmail(email.value)) marcar(email, "E-mail válido");
    const docGuardado = cpfCnpj.dataset.cofreProtegido === "1" && cpfCnpj.dataset.cofreAlterado !== "1";
    if (!docGuardado && cpfCnpj.value.trim() && (tipoPessoa.value === "PF" || tipoPessoa.value === "Pessoa Física") && !validarCPF(cpfCnpj.value)) {
      marcar(cpfCnpj, "CPF válido (ou deixe em branco)");
    }
    if (faltas.length) {
      mostrarAlerta((faltas.length === 1 ? "Falta preencher: " : "Faltam preencher: ") + faltas.join(", ") + ".");
      primeiro?.focus();
      return false;
    }
    return true;
  }
/* =====================================================
   SUPABASE
===================================================== */
if (!window.supabaseClient) {
  console.error("SupabaseClient não encontrado");
  return;
}

const supabase = window.supabaseClient;

/* =====================================================
   AUTH / EMPRESA
===================================================== */
// ⏳ window.aguardarContexto (js/core/context.js) espera window.__CONTEXT
// estar pronto — necessário porque cada módulo agora é um documento próprio
// e pode iniciar antes do contexto terminar de resolver no Supabase.
async function getEmpresaAtualId() {
  const ctx = await window.aguardarContexto();
  return ctx?.empresa_id;
}

/* =====================================================
   ESTADO
===================================================== */
let clienteAtualId = null;
const modal = document.getElementById("modal");
const clientesListaView = document.querySelector(".container.el-page");

function mostrarDetalhesCliente() {
  clientesListaView?.classList.add("hidden");
  modal.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "instant" });
}

function mostrarListaClientes() {
  modal.classList.add("hidden");
  clientesListaView?.classList.remove("hidden");
}

let catalogoLogoFile = null;
let catalogoLogoObjectUrl = "";
let catalogoLogoAtual = "";
let clienteTinhaAcessoCatalogo = false;

/* ESTADO ÚNICO (LOCAL + GLOBAL) */
let clientesCache = [];
window.clientesCache = clientesCache;

function mostrarLogoCatalogo(url = "") {
  const preview = document.getElementById("catalogoLogoPreview");
  if(!preview) return;
  if(url){ preview.src = url; preview.classList.remove("is-empty"); }
  else { preview.removeAttribute("src"); preview.classList.add("is-empty"); }
}

function resetarLogoCatalogo(url = "") {
  if(catalogoLogoObjectUrl) URL.revokeObjectURL(catalogoLogoObjectUrl);
  catalogoLogoObjectUrl = ""; catalogoLogoFile = null; catalogoLogoAtual = url || "";
  const input = document.getElementById("catalogoLogoInput");
  if(input) input.value = "";
  mostrarLogoCatalogo(catalogoLogoAtual);
}

async function uploadLogoCatalogo(file, empresaId, clienteId){
  if(!file) return catalogoLogoAtual || null;
  const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
  const path = `${empresaId}/${clienteId}/logo-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("catalogo-clientes").upload(path, file, { upsert: false, contentType: file.type, cacheControl: "31536000" });
  if(error) throw new Error("Não foi possível enviar a logo do decorador: " + error.message);
  return supabase.storage.from("catalogo-clientes").getPublicUrl(path).data.publicUrl;
}

document.getElementById("catalogoLogoInput")?.addEventListener("change", event => {
  const file = event.target.files?.[0];
  if(!file) return;
  if(file.size > 5 * 1024 * 1024){ mostrarAlerta("A logo deve ter no máximo 5 MB."); event.target.value = ""; return; }
  if(!["image/png","image/jpeg","image/webp","image/svg+xml"].includes(file.type)){ mostrarAlerta("Formato de logo não permitido."); event.target.value = ""; return; }
  if(catalogoLogoObjectUrl) URL.revokeObjectURL(catalogoLogoObjectUrl);
  catalogoLogoFile = file; catalogoLogoObjectUrl = URL.createObjectURL(file); mostrarLogoCatalogo(catalogoLogoObjectUrl);
});

function atualizarEstadoSenhaCatalogo(configurada = false){
  const status = document.getElementById("catalogoSenhaStatus");
  const senha = document.getElementById("catalogoSenha");
  const confirmacao = document.getElementById("catalogoSenhaConfirmacao");
  const ativo = document.getElementById("catalogoAtivo")?.value === "true";
  if(status){
    status.textContent = configurada ? "Senha configurada. Preencha somente para substituí-la." : (ativo ? "Defina uma senha com pelo menos 8 caracteres." : "O acesso ao catálogo está desativado.");
    status.classList.toggle("is-configured", configurada);
  }
  // Acesso desativado: e-mail e senhas ficam cinza e bloqueados (o valor continua guardado).
  [document.getElementById("catalogoEmail"), senha, confirmacao].forEach(campo => {
    if(!campo) return;
    campo.disabled = !ativo;
    campo.closest(".form-group")?.classList.toggle("is-bloqueado", !ativo);
  });
  if(senha) senha.required = ativo && !configurada;
  if(confirmacao) confirmacao.required = ativo && !configurada;
}
document.getElementById("catalogoAtivo")?.addEventListener("change", () => atualizarEstadoSenhaCatalogo(clienteTinhaAcessoCatalogo));
document.getElementById("catalogoSenha")?.addEventListener("input", event => {
  if(event.target.value){
    const ativo = document.getElementById("catalogoAtivo");
    if(ativo) ativo.value = "true";
  }
  atualizarEstadoSenhaCatalogo(clienteTinhaAcessoCatalogo);
});

/* =====================================================
   MODAL
===================================================== */
function clientes_openAdd() {
  clienteAtualId = null;
  const tituloCad = document.querySelector("#modal .modal-header h3"); if (tituloCad) tituloCad.textContent = "Novo cliente";
  window.CXCadastro?.preencher('cliente',{});
  window.ClientesEquipes?.mostrarDoCliente(null);
  clienteTinhaAcessoCatalogo = false;
  resetarLogoCatalogo();

  mostrarDetalhesCliente();

  // REMOVE MODO READONLY DO MODAL
  modal.classList.remove("readonly");

  // cria input limpo
  criarInputEndereco("");

  document
    .querySelectorAll("#modal input, #modal textarea")
    .forEach(e => {
      e.value = "";
      e.readOnly = e.id === "ultimaLocacao";
      e.disabled = false;
    });

  document
    .querySelectorAll("#modal select")
    .forEach(e => (e.disabled = false));

  // LIBERA TAGS
  document.querySelectorAll(".tag").forEach(tag => {
    tag.classList.remove("selected");
    tag.style.pointerEvents = "auto";
    tag.style.opacity = "1";
  });

  window.EasyLocCofre.preparar(cpfCnpj, { protegido: false });
  document.querySelector(".btn-save").style.display = "inline-block";
  document.getElementById("catalogoAtivo").value = "false";
  document.getElementById("siteExclusivo").value = "false";
  document.getElementById("clienteBvRecebe").value = "false";
  document.getElementById("clienteBvPercentual").value = "0";
  sugerirPessoasBv();
  document.getElementById("clienteDescontoAtivo").value = "false";
  document.getElementById("clienteDescontoPercentual").value = "0";
  document.getElementById("clienteDescontoObservacao").value = "";
  const bvVig = document.getElementById('clienteBvVigencia'); if (bvVig) bvVig.textContent = 'A vigência será registrada automaticamente ao salvar.';
  atualizarEstadoSenhaCatalogo(false);

  setTimeout(() => {
    initEnderecoAutocomplete();
  }, 200);
}

function clientes_enableEdit() {
  resetEnderecoAutocomplete();
  setReadOnly(false);

  // endereço vindo do banco é válido
  window.enderecoSelecionadoGoogle = true;

  setTimeout(() => {
    if (window.google?.maps?.places) initEnderecoAutocomplete();
  }, 300);
}

function clientes_closeModal() {
  if(['pedido','central-pedidos'].includes(new URLSearchParams(location.search).get('origem')) && window.parent!==window){
    window.parent.postMessage({tipo:'pedido-cadastro-retorno',id:window.__pedidoCadastroSalvoId||null},location.origin);return;
  }

  mostrarListaClientes();
  if(catalogoLogoObjectUrl) URL.revokeObjectURL(catalogoLogoObjectUrl);
  catalogoLogoObjectUrl = "";
}

function setReadOnly(v) {
  modal.classList.toggle("readonly", v);

  document
    .querySelectorAll("#modal input, #modal textarea")
    .forEach(e => (e.readOnly = v || e.id === "ultimaLocacao"));

  document
    .querySelectorAll("#modal select")
    .forEach(e => (e.disabled = v));
  const logoInput = document.getElementById("catalogoLogoInput");
  if(logoInput) logoInput.disabled = v;

  document.querySelectorAll(".tag").forEach(tag => {
    tag.style.pointerEvents = v ?"none" : "auto";
    tag.style.opacity = v ?0.6 : 1;
  });

  document.querySelector(".btn-save").style.display =
    v ?"none" : "inline-block";

  document.querySelector(".btn-delete").style.display =
    v ?"inline-block" : "none";
}

/* =====================================================
   VALIDAÇÃO
===================================================== */
function mostrarAlerta(msg) {
  try { document.activeElement?.blur(); } catch (e) {}

  const pac = document.querySelector(".pac-container");
  if (pac) pac.style.display = "none";

  if (typeof window.alerta === "function") {
    window.alerta(msg, "Atenção", "aviso");
    return;
  }

  alert(msg);
}

function fecharValidationModal() {
  const modal = document.getElementById("validationModal");
  if (modal) modal.style.display = "none";
}

window.fecharValidationModal = fecharValidationModal;

/* =====================================================
   TAGS
===================================================== */
function coletarTagsSelecionadas() {
  const tags = {};

  document.querySelectorAll(".tag-group").forEach(group => {
    const groupName = group.dataset.group;
    if (!groupName) return;

    const selecionadas = Array.from(
      group.querySelectorAll(".tag.selected")
    ).map(tag => tag.textContent.trim());

    if (group.classList.contains("single")) {
      tags[groupName] = selecionadas[0] || null;
    } else {
      tags[groupName] = selecionadas;
    }
  });

  return tags;
}

/* =====================================================
   DUPLICIDADE
===================================================== */
async function verificarDuplicidadeCliente({
  cpf,
  cpfHash,
  nome,
  empresaId,
  clienteId
}) {
  const cpfLimpo = cpfHash ? "" : soNumeros(cpf);
  if (cpfHash) {
    let query = supabase.from("clientes_empresas").select("id").eq("empresa_id", empresaId).eq("cpf_cnpj_hash", cpfHash);
    if (clienteId) query = query.neq("id", clienteId);
    const { data, error } = await query;
    if (error) return "Erro ao verificar CPF.";
    if (data?.length) return "Já existe um cliente com este CPF cadastrado nesta empresa.";
  }
  const nomeLimpo = nome.trim();

  if (cpfLimpo) {
    let query = supabase
      .from("clientes_empresas")
      .select("id")
      .eq("empresa_id", empresaId)
      .eq("cpf_cnpj", cpfLimpo);

    if (clienteId) query = query.neq("id", clienteId);

    const { data, error } = await query;

    if (error) {
      console.error("Erro CPF duplicado:", error);
      return "Erro ao verificar CPF.";
    }

    if (data?.length) {
      return "Já existe um cliente com este CPF cadastrado nesta empresa.";
    }
  }

  if (nomeLimpo) {
    let query = supabase
      .from("clientes_empresas")
      .select("id")
      .eq("empresa_id", empresaId)
      .ilike("nome_razao", nomeLimpo);

    if (clienteId) query = query.neq("id", clienteId);

    const { data, error } = await query;

    if (error) {
      console.error("Erro nome duplicado:", error);
      return "Erro ao verificar nome.";
    }

    if (data?.length) {
      return "Já existe um cliente com este nome cadastrado nesta empresa.";
    }
  }

  return null;
}
/* =====================================================
   SALVAR
===================================================== */

// Sugestões para "Quem negociou" / "Quem aprovou": as pessoas do Cadastro de Funcionários (pode digitar outro nome).
let pessoasBvCarregadas = false;
async function sugerirPessoasBv() {
  if (pessoasBvCarregadas) return;
  pessoasBvCarregadas = true;
  try {
    const empresaId = await getEmpresaAtualId();
    const { data } = await supabase.from("funcionarios_publico").select("nome,ativo").eq("empresa_id", empresaId);
    const lista = document.getElementById("clienteBvPessoas");
    if (lista) lista.innerHTML = [...new Set((data || []).filter((p) => p.ativo !== false && p.nome).map((p) => p.nome.trim()))].sort((a, b) => a.localeCompare(b, "pt-BR")).map((n) => '<option value="' + n.replace(/"/g, "&quot;") + '">').join("");
  } catch (_) { pessoasBvCarregadas = false; }
}

async function clientes_salvar() {
  const bvRecebe = document.getElementById('clienteBvRecebe').value === 'true';
  const bvCampo = document.getElementById('clienteBvPercentual');
  const bvPercentual = bvRecebe ? bvCampo.valueAsNumber : 0;
  if (bvRecebe && (!Number.isFinite(bvPercentual) || bvPercentual <= 0 || bvPercentual > 100 || !bvCampo.checkValidity())) {
    mostrarAlerta('Informe o percentual de BV entre 0,01% e 100%.');
    bvCampo.focus(); bvCampo.reportValidity(); return;
  }
  // BV não é só um número: precisa da explicação, de quem negociou e de quem aprovou (out/2026)
  const bvObs = document.getElementById('clienteBvObservacao'), bvNeg = document.getElementById('clienteBvNegociadoPor'), bvApr = document.getElementById('clienteBvAprovadoPor');
  if (bvRecebe) {
    const falta = [[bvObs, 'por que o cliente recebe esse BV'], [bvNeg, 'quem negociou'], [bvApr, 'quem aprovou']].find(([c]) => (c?.value || '').trim().length < (c === bvObs ? 10 : 3));
    if (falta) { mostrarAlerta('Para dar BV, informe ' + falta[1] + (falta[0] === bvObs ? ' (pelo menos 10 letras).' : '.')); falta[0].focus(); return; }
  }
  // Desconto fixo (18/11/2026): percentual e motivo obrigatórios quando ligado
  const descAtivo = document.getElementById('clienteDescontoAtivo').value === 'true';
  const descCampo = document.getElementById('clienteDescontoPercentual'), descObs = document.getElementById('clienteDescontoObservacao');
  const descPercentual = descAtivo ? descCampo.valueAsNumber : 0;
  if (descAtivo && (!Number.isFinite(descPercentual) || descPercentual <= 0 || descPercentual > 100)) { mostrarAlerta('Informe o desconto fixo entre 0,01% e 100%.'); descCampo.focus(); return; }
  if (descAtivo && (descObs.value || '').trim().length < 10) { mostrarAlerta('Para dar o desconto fixo, explique por que o cliente tem essa condição (pelo menos 10 letras).'); descObs.focus(); return; }
  if (!validarClienteCompleto()) return;

  const senhaDigitada = document.getElementById("catalogoSenha")?.value || "";
  const acessoAtivo = document.getElementById("catalogoAtivo")?.value === "true" || senhaDigitada.length > 0;
  if(acessoAtivo && document.getElementById("catalogoAtivo")) document.getElementById("catalogoAtivo").value = "true";
  const acessoEmail = document.getElementById("catalogoEmail")?.value.trim() || email.value.trim();
  const acessoSenha = senhaDigitada;
  const acessoSenhaConfirmacao = document.getElementById("catalogoSenhaConfirmacao")?.value || "";
  if(acessoSenha !== acessoSenhaConfirmacao){
    mostrarAlerta("A senha do catálogo e a confirmação não são iguais.");
    return;
  }
  if(acessoAtivo && (!validarEmail(acessoEmail) || (!clienteTinhaAcessoCatalogo && acessoSenha.length < 8))){
    mostrarAlerta("Para ativar o catálogo, informe um e-mail válido e uma senha com pelo menos 8 caracteres.");
    return;
  }
  const saveButton = document.querySelector(".btn-save");
  if(saveButton?.disabled) return;
  if(saveButton) saveButton.disabled = true;

  try {
    const empresaId = await getEmpresaAtualId();

    // CPF/CNPJ vai cifrado (cofre): só quando a pessoa digitou algo no campo.
    let doc = null;
    if (window.EasyLocCofre.mudou(cpfCnpj)) {
      doc = await window.EasyLocCofre.chamar(supabase, "cadastro-protegido", { action: "proteger", tabela: "cliente", empresa_id: empresaId, documento: soNumeros(cpfCnpj.value) });
    }

    // VERIFICA CPF OU NOME JÁ CADASTRADOS
    const existe = await verificarDuplicidadeCliente({
      cpfHash: doc?.cpf_cnpj_hash || null,
      nome: nome.value,
      empresaId,
      clienteId: clienteAtualId // ESSENCIAL
    });

    if (existe) {
      mostrarAlerta(existe);
      return;
    }

    const payload = {
      site_exclusivo: document.getElementById("siteExclusivo").value === "true",
      bv_recebe: bvRecebe,
      bv_percentual: bvPercentual,
      bv_observacao: (bvObs?.value || '').trim() || null,
      bv_negociado_por: (bvNeg?.value || '').trim() || null,
      bv_aprovado_por: (bvApr?.value || '').trim() || null,
      desconto_fixo_ativo: descAtivo,
      desconto_fixo_percentual: descAtivo ? descPercentual : 0,
      desconto_fixo_observacao: (descObs?.value || '').trim() || null,
      nome_razao: nome.value,
      telefone: telefone.value,
      email: email.value,
      endereco: endereco.value,
      numero_endereco: numeroEndereco.value,
      ponto_referencia: pontoReferencia.value,
      status: statusCliente.value,
      ultima_locacao: normalizarDataUltimaLocacao(ultimaLocacao.value),
      tipo_pessoa:
        tipoPessoa.value === "Pessoa Jurídica" ?"PJ" : "PF",
      inscricao_estadual: inscricaoEstadual.value || null,
      empresa_id: empresaId,

      // TAGS (JSON)
      tags: coletarTagsSelecionadas(),
      complexidade: window.CXCadastro?.ler('cliente')
    };
    if (doc) {
      const atual = (clientesCache || []).find((x) => x.id === clienteAtualId);
      payload.cpf_cnpj = doc.cpf_cnpj;
      payload.cpf_cnpj_hash = doc.cpf_cnpj_hash;
      payload.cofre_mascaras = { ...(atual?.cofre_mascaras || {}), cpf_cnpj: doc.mascara || "" };
    }

    let query = supabase.from("clientes_empresas");
    let result;
    const clienteSalvoId = clienteAtualId || crypto.randomUUID();

    if (clienteAtualId) {
      result = await query.update(payload).eq("id", clienteAtualId);
    } else {
      result = await query.insert({ ...payload, id: clienteSalvoId });
    }

    if (result.error) {
      console.error("Erro ao salvar cliente:", result.error);
      mostrarAlerta(`Erro ao salvar cliente: ${result.error.message || "falha não identificada"}`);
      return;
    }
    // A partir daqui o registro existe. Se uma etapa complementar falhar,
    // uma nova tentativa fará update em vez de criar um cliente duplicado.
    clienteAtualId = clienteSalvoId;

    if(catalogoLogoFile){
      const logoUrl = await uploadLogoCatalogo(catalogoLogoFile, empresaId, clienteSalvoId);
      const { error: logoDbError } = await supabase.from("clientes_empresas").update({ catalogo_logo_url: logoUrl }).eq("id", clienteSalvoId);
      if(logoDbError) throw new Error("Logo enviada, mas não foi possível vinculá-la ao cliente: " + logoDbError.message);
      catalogoLogoAtual = logoUrl;
    }
    if(acessoAtivo || clienteTinhaAcessoCatalogo){
      const { error: acessoError } = await supabase.rpc("configurar_acesso_catalogo", { p_cliente_id: clienteSalvoId, p_email: acessoEmail, p_senha: acessoSenha || null, p_ativo: acessoAtivo });
      if(acessoError) throw new Error("Cliente salvo, mas o acesso ao catálogo falhou: " + acessoError.message);
      clienteTinhaAcessoCatalogo = acessoAtivo;
      atualizarEstadoSenhaCatalogo(acessoAtivo);
    }

    window.__pedidoCadastroSalvoId=clienteSalvoId;
    clientes_closeModal();
    if(!["pedido","central-pedidos"].includes(new URLSearchParams(location.search).get("origem")))await carregarClientes(); // garante reload consistente

  } catch (err) {
    mostrarAlerta(err.message || "Erro ao salvar cliente");
  } finally {
    if(saveButton) saveButton.disabled = false;
  }
}

async function abrirDetalhesCliente(cliente) {
  window.CXCadastro?.preencher('cliente',cliente.complexidade);
  document.getElementById('clienteBvRecebe').value = String(Boolean(cliente.bv_recebe));
  document.getElementById('clienteBvPercentual').value = cliente.bv_percentual || 0;
  document.getElementById('clienteBvObservacao').value = cliente.bv_observacao || '';
  document.getElementById('clienteBvNegociadoPor').value = cliente.bv_negociado_por || '';
  document.getElementById('clienteBvAprovadoPor').value = cliente.bv_aprovado_por || '';
  document.getElementById('clienteDescontoAtivo').value = String(Boolean(cliente.desconto_fixo_ativo));
  document.getElementById('clienteDescontoPercentual').value = cliente.desconto_fixo_percentual || 0;
  document.getElementById('clienteDescontoObservacao').value = cliente.desconto_fixo_observacao || '';
  sugerirPessoasBv();
  const bvVig = document.getElementById('clienteBvVigencia'); if (bvVig) bvVig.textContent = cliente.bv_vigente_desde
    ? 'Regra atual registrada em ' + new Date(cliente.bv_vigente_desde).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) + '.'
    : 'BV ainda não habilitado. A vigência começará quando a ativação for salva.';
  clienteAtualId = cliente.id;
  window.ClientesEquipes?.mostrarDoCliente(cliente.id);

  // abre tela de detalhes
  mostrarDetalhesCliente();

  // =============================
  // ENDEREÇO (CRIA INPUT + GOOGLE)
  // =============================
  criarInputEndereco(cliente.endereco || "");

  setTimeout(() => {
    initEnderecoAutocomplete();
  }, 200);

  // =============================
  // PREENCHIMENTO DOS CAMPOS
  // =============================
  tipoPessoa.value =
    cliente.tipo_pessoa === "PJ"
      ?"Pessoa Jurídica"
      : "Pessoa Física";

  cpfCnpj.value = "";
  window.EasyLocCofre.preparar(cpfCnpj, {
    protegido: !!cliente.cpf_cnpj,
    mascara: window.EasyLocCofre.visivel(cliente, "cpf_cnpj"),
    podeRevelar: async () => { await window.EasyLocPermissions?.load?.(); return !!window.EasyLocPermissions?.hasPermission?.("comercial.clientes.dados_sensiveis"); },
    revelar: async () => (await window.EasyLocCofre.chamar(supabase, "cadastro-protegido", { action: "revelar", tabela: "cliente", empresa_id: cliente.empresa_id, id: cliente.id })).documento
  });
  nome.value = cliente.nome_razao || "";
  telefone.value = cliente.telefone || "";
  email.value = cliente.email || "";
  const { data: acesso } = await supabase.rpc("obter_acesso_catalogo", { p_cliente_id: cliente.id });
  clienteTinhaAcessoCatalogo = Boolean(acesso?.senha_configurada);
  document.getElementById("catalogoAtivo").value = acesso?.ativo ? "true" : "false";
  document.getElementById("siteExclusivo").value = cliente.site_exclusivo === true ? "true" : "false";
  document.getElementById("catalogoEmail").value = acesso?.email || cliente.email || "";
  document.getElementById("catalogoSenha").value = "";
  document.getElementById("catalogoSenhaConfirmacao").value = "";
  atualizarEstadoSenhaCatalogo(clienteTinhaAcessoCatalogo);
  resetarLogoCatalogo(cliente.catalogo_logo_url || "");

  inscricaoEstadual.value = cliente.inscricao_estadual || "";
  numeroEndereco.value = cliente.numero_endereco || "";
  pontoReferencia.value = cliente.ponto_referencia || "";
  ultimaLocacao.value = cliente.ultima_locacao || "";
  const tituloCad = document.querySelector("#modal .modal-header h3"); if (tituloCad) tituloCad.textContent = "Detalhes do cliente";
  // Última locação vem dos pedidos (o evento mais recente que não foi cancelado).
  try {
    supabase.from("separacoes_pedidos").select("data_evento").eq("cliente_id", cliente.id).neq("status_comercial", "cancelado")
    .not("data_evento", "is", null).lte("data_evento", new Date().toLocaleDateString("en-CA")).order("data_evento", { ascending: false }).limit(1)
    .then(({ data } = {}) => { if (data?.[0]?.data_evento && clienteAtualId === cliente.id) ultimaLocacao.value = data[0].data_evento; });
  } catch (e) { console.warn("Última locação:", e); }
  statusCliente.value = cliente.status || "";

  // =============================
  // TAGS
  // =============================
  document
    .querySelectorAll(".tag")
    .forEach(tag => tag.classList.remove("selected"));

  if (cliente.tags) {
    document.querySelectorAll(".tag-group").forEach(group => {
      const groupName = group.dataset.group;
      if (!groupName) return;

      const valor = cliente.tags[groupName];
      if (!valor) return;

      const valores = Array.isArray(valor)
        ?valor
        : [valor];

      valores.forEach(v => {
        const tagEl = Array.from(
          group.querySelectorAll(".tag")
        ).find(t => t.textContent.trim() === v);

        (tagEl || window.EasyLocEtiquetas?.criarOpcao(group, v))?.classList.add("selected");
      });
    });
  }

  // =============================
  // MODO VISUALIZAÇÃO
  // =============================
  setReadOnly(true);

  window.enderecoSelecionadoGoogle = true;
}

async function clientes_excluir() {
  if (!clienteAtualId) return;

  const confirmou = await window.confirmarGlobal?.(
    "Deseja realmente excluir este cliente?",
    "Confirmar exclusão",
    { confirmarTexto: "Excluir", tipo: "error" }
  );

  if (!confirmou) return;

  const { error } = await supabase
    .from("clientes_empresas")
    .delete()
    .eq("id", clienteAtualId);

  if (error) {
    mostrarAlerta("Erro ao excluir cliente.");
    return;
  }

  clientes_closeModal();
  await carregarClientes();
}

/* =====================================================
   LISTAGEM
===================================================== */
async function carregarClientes() {
  try {
    const empresaId = await getEmpresaAtualId();

    const { data, error } = await supabase
      .from("clientes_empresas")
      .select("*")
      .eq("empresa_id", empresaId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("❌ Erro ao carregar clientes:", error);
      return;
    }

    clientesCache = (data || []).map(c => {
      if (typeof c.tags === "string") {
        try {
          c.tags = JSON.parse(c.tags);
        } catch {
          c.tags = {};
        }
      }
      return c;
    });

    // SINCRONIZA GLOBAL
    window.clientesCache = clientesCache;

    Clientes_renderizarStats(clientesCache);
    aplicarFiltros();
  } catch (err) {
    console.error("❌ Erro ao carregar clientes:", err);
  }
}

function Clientes_renderizarStats(clientes) {
  const lista = clientes || [];
  const contagem = { Ativo: 0, Morno: 0, Inativo: 0 };

  lista.forEach(c => {
    const status = calcularStatusAutomatico(c);
    if (contagem[status] !== undefined) contagem[status]++;
  });

  const set = (id, valor) => {
    const el = document.getElementById(id);
    if (el) el.textContent = valor;
  };

  const percentAtivos = lista.length ? Math.round((contagem.Ativo / lista.length) * 100) : 0;

  set("clientesStatTotal", lista.length);
  set("clientesStatAtivos", contagem.Ativo);
  set("clientesStatAtivosPercent", `${percentAtivos}% do total`);
  set("clientesStatMornos", contagem.Morno);
  set("clientesStatInativos", contagem.Inativo);
}

async function clientes_abrirDetalhesPorIdOuNome({ id, nome } = {}) {
  const termoNome = String(nome || "").trim().toLowerCase();
  let cliente = (window.clientesCache || clientesCache || []).find((item) => {
    if (id && String(item.id) === String(id)) return true;
    return termoNome && String(item.nome_razao || "").trim().toLowerCase() === termoNome;
  });

  if (!cliente) {
    const empresaId = await getEmpresaAtualId();
    let query = supabase
      .from("clientes_empresas")
      .select("*")
      .eq("empresa_id", empresaId);

    query = id
      ? query.eq("id", id)
      : query.eq("nome_razao", nome);

    const { data, error } = await query.maybeSingle();

    if (error) {
      mostrarAlerta("Nao foi possivel abrir o cadastro do cliente.");
      return;
    }

    cliente = data;
  }

  if (!cliente) {
    mostrarAlerta("Cliente nao encontrado no cadastro.");
    return;
  }

  if (typeof cliente.tags === "string") {
    try {
      cliente.tags = JSON.parse(cliente.tags);
    } catch {
      cliente.tags = {};
    }
  }

  abrirDetalhesCliente(cliente);
}
/* =====================================================
   SEGURANÇA HTML (ANTI XSS)
===================================================== */
function esc(v){
  return String(v || "")
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;");
}
function calcularInatividade(ultimaLocacao) {
  if (!ultimaLocacao) return "-";

  const hoje = new Date();
  const ultima = new Date(ultimaLocacao);

  const diffMs = hoje - ultima;
  const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  return diffDias + " dias";
}

function extrairTag(tags, nomeGrupo) {
  if (!tags) return "-";

  const chave = Object.keys(tags).find(
    k => k.toLowerCase() === nomeGrupo.toLowerCase()
  );

  if (!chave) return "-";

  const valor = tags[chave];

  return Array.isArray(valor) ?valor.join(", ") : valor;
}

function renderizarTagsComoCards(tags, grupo, classe) {
  if (!tags) return "-";

  const normalizar = str =>
    str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  const chave = Object.keys(tags).find(
    k => normalizar(k) === normalizar(grupo)
  );

  if (!chave) return "-";

  const valores = Array.isArray(tags[chave])
    ?tags[chave]
    : [tags[chave]];

  return `
    <div class="table-tags">
      ${valores
        .map(v => `<span class="table-tag ${classe}">${esc(v)}</span>`)
        .join("")}
    </div>
  `;
}

// Foto do cliente na linha da lista (a mesma do cadastro/catálogo); sem foto, as iniciais.
function clienteAvatarHtml(c) {
  const iniciais = String(c.nome_razao || "?").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase() || "?";
  const foto = c.catalogo_logo_url ? '<img src="' + esc(c.catalogo_logo_url) + '" alt="" loading="lazy" onerror="this.remove()">' : "";
  return '<span class="cliente-linha-foto" aria-hidden="true"><span>' + esc(iniciais) + "</span>" + foto + "</span>";
}

function renderizarTabelaClientes(clientes) {
  const tbody = document.getElementById("clientTable");
  if (!tbody) return;

  tbody.innerHTML = "";

const fragment = document.createDocumentFragment();
const paginaClientes = window.EasyLocListPager?.slice(
  "cadastro-clientes",
  clientes,
  renderizarTabelaClientes
) || clientes;

paginaClientes.forEach(c => {

  const tr = document.createElement("tr");
  tr.style.cursor = "pointer";

  tr.innerHTML = `
    <td><span class="cliente-linha-nome">${clienteAvatarHtml(c)}<span>${esc(c.nome_razao)}</span></span></td>
    <td>${esc(window.EasyLocCofre.visivel(c, "cpf_cnpj"))}</td>
    <td>${esc(c.telefone ? (window.EasyLocMascara ? window.EasyLocMascara.formatar("telefone", c.telefone) : c.telefone) : "")}</td>
    <td>${esc(c.email)}</td>

    <td>${renderizarTagsComoCards(c.tags,"Estilo","tag-estilo")}</td>
    <td>${renderizarTagsComoCards(c.tags,"Canal","tag-canal")}</td>
    <td>${renderizarTagsComoCards(c.tags,"Orçamento","tag-orcamento")}</td>

    <td>${calcularInatividade(c.ultima_locacao)}</td>

    <td>
      <span class="status ${calcularStatusAutomatico(c).toLowerCase()}">
        ${calcularStatusAutomatico(c)}
      </span>
    </td>
  `;

  tr.addEventListener("click", () => abrirDetalhesCliente(c));

  fragment.appendChild(tr);
});

tbody.appendChild(fragment);
window.EasyLocListPager?.render(
  "cadastro-clientes",
  tbody,
  clientes,
  renderizarTabelaClientes
);
}

let buscaDocHash = { doc: "", hash: null };
function aplicarFiltros() {
  const texto =
    document.getElementById("searchInput")?.value.toLowerCase() || "";
  const status =
    document.getElementById("statusFilter")?.value || "";
  const inatividade =
    document.getElementById("inactiveFilter")?.value || "";
  const estilo =
    document.getElementById("styleFilter")?.value || "";
  const orcamento =
    document.getElementById("budgetFilter")?.value || "";

  const base =
    window.clientesCache || clientesCache || [];

  let filtrados = [...base];

  // BUSCA (CPF/CNPJ inteiro é procurado pelo índice do cofre)
  const buscaDoc = texto.replace(/\D/g, "");
  if ((buscaDoc.length === 11 || buscaDoc.length === 14) && buscaDocHash.doc !== buscaDoc) {
    buscaDocHash = { doc: buscaDoc, hash: null };
    getEmpresaAtualId().then((empresaId) => window.EasyLocCofre.chamar(supabase, "cadastro-protegido", { action: "indice", tabela: "cliente", empresa_id: empresaId, documento: buscaDoc }))
      .then((r) => { if (buscaDocHash.doc === buscaDoc) { buscaDocHash.hash = r.hash; aplicarFiltros(); } }).catch(() => {});
  }
  if (texto) {
    filtrados = filtrados.filter(c =>
      c.nome_razao?.toLowerCase().includes(texto) ||
      (!String(c.cpf_cnpj || "").startsWith("cofre:") && c.cpf_cnpj?.includes(texto)) ||
      (buscaDocHash.hash && buscaDocHash.doc === buscaDoc && c.cpf_cnpj_hash === buscaDocHash.hash) ||
      c.email?.toLowerCase().includes(texto)
    );
  }

  // STATUS
  if (status) {
    filtrados = filtrados.filter(
      c => calcularStatusAutomatico(c) === status
    );
  }

  //  INATIVIDADE
  if (inatividade) {
    filtrados = filtrados.filter(c => {
      if (!c.ultima_locacao) return false;

      const dias =
        (new Date() - new Date(c.ultima_locacao)) /
        (1000 * 60 * 60 * 24);

      if (inatividade === "30") return dias <= 30;
      if (inatividade === "90") return dias > 30 && dias <= 90;
      if (inatividade === "180") return dias > 90;
      return true;
    });
  }

  // ESTILO
  if (estilo) {
    filtrados = filtrados.filter(c => {
      return [].concat(c.tags?.estilo ?? []).includes(estilo);
    });
  }

  // ORÇAMENTO
  if (orcamento) {
    filtrados = filtrados.filter(c =>
      [].concat(c.tags?.orcamento ?? []).includes(orcamento)
    );
  }

  window.clientesFiltrados = filtrados;
  renderizarTabelaClientes(filtrados);
}

/* =====================================================
   TAGS
===================================================== */
document.addEventListener("click", e => {
  const tag = e.target.closest(".tag");
  if (!tag || tag.closest(".readonly")) return;

  const group = tag.closest(".tag-group");
  if (group?.classList.contains("single")) {
    group
      .querySelectorAll(".tag")
      .forEach(t => t.classList.remove("selected"));
  }

  tag.classList.toggle("selected");
});

/* =====================================================
   EXPORT
===================================================== */
window.clientes_openAdd = clientes_openAdd;
window.clientes_enableEdit = clientes_enableEdit;
window.clientes_closeModal = clientes_closeModal;
window.clientes_salvar = clientes_salvar;
window.clientes_excluir = clientes_excluir;
window.clientes_abrirDetalhesPorIdOuNome = clientes_abrirDetalhesPorIdOuNome;
window.aplicarFiltros = aplicarFiltros;

// inicialização
if(new URLSearchParams(location.search).get('origem')==='central-pedidos'){
  mostrarDetalhesCliente();
  document.querySelector('.back-btn')?.setAttribute('title','Voltar para a Central de Pedidos');
  const parametros=new URLSearchParams(location.search);
  clientes_abrirDetalhesPorIdOuNome({id:parametros.get('id'),nome:parametros.get('nome')}).catch(e=>mostrarAlerta(e.message));
}else if(new URLSearchParams(location.search).get('origem')==='pedido'){
  clientes_openAdd();
  document.getElementById('nome').value=new URLSearchParams(location.search).get('nome')||'';
}else carregarClientes();
// Etiquetas (Estilo, Canal...) vêm de Parâmetros > Comercial; sem cadastro ficam as do HTML.
window.EasyLocEtiquetas?.aplicar("cliente", { filtros: { styleFilter: "estilo", budgetFilter: "orcamento" } });

/* =====================================================
   DESTROY DO MÓDULO CLIENTES (SPA SAFE)
===================================================== */
window.__activeModuleDestroy = function(){

  console.log("destroy Cadastro Clientes");

  // limpa Google Places
  resetEnderecoAutocomplete();

  // libera SPA guard
  const root = document.querySelector("#clientTable");
  if (root) {
    root.dataset.initialized = "false";
  }

};

window.finalizarCarregamentoModulo?.();
}

// SPA guard: expõe init
requestAnimationFrame(() => requestAnimationFrame(initCadastroClientes));
/* =====================================================
   GOOGLE PLACES - AUTOCOMPLETE + VALIDAÇÃO
===================================================== */

// estado global (SPA safe)
window.enderecoAutocomplete = window.enderecoAutocomplete || null;
window.enderecoSelecionadoGoogle = window.enderecoSelecionadoGoogle || false;

function resetEnderecoAutocomplete() {
  if (window.enderecoAutocomplete) {
    try {
      window.enderecoAutocomplete.unbindAll();
    } catch (e) {}
  }
  window.enderecoAutocomplete = null;
  window.enderecoSelecionadoGoogle = false;
}

function initEnderecoAutocomplete() {
  const input = document.getElementById("endereco");

  if (!input) {
    console.warn("Input #endereco ainda não existe");
    return;
  }

  // limpa autocomplete antigo
  if (window.enderecoAutocomplete) {
    try {
      window.enderecoAutocomplete.unbindAll();
    } catch (e) {}
    window.enderecoAutocomplete = null;
  }

  if (!window.google?.maps?.places) {
    window.carregarGooglePlaces?.()
      .then(() => initEnderecoAutocomplete())
      .catch((error) => {
        console.error("Google Places não carregado:", error);
        window.alerta?.("Google Places nao configurado. Verifique a chave do Google Maps.");
      });
    return;
  }

  window.enderecoAutocomplete = new google.maps.places.Autocomplete(input, {
    componentRestrictions: { country: "br" }
  });

  window.enderecoAutocomplete.addListener("place_changed", () => {
    const place = window.enderecoAutocomplete.getPlace();

    if (!place || !place.formatted_address) {
      window.enderecoSelecionadoGoogle = false;
      return;
    }

    window.enderecoSelecionadoGoogle = true;
    input.value = place.formatted_address;
  });

  input.addEventListener("input", () => {
    window.enderecoSelecionadoGoogle = false;
  });

  console.log("Google Places OK");
}

function calcularStatusAutomatico(cliente) {
  if (!cliente || !cliente.ultima_locacao) return "Ativo";

  const hoje = new Date();
  const ultima = new Date(cliente.ultima_locacao);
  const diffDias = Math.floor(
    (hoje - ultima) / (1000 * 60 * 60 * 24)
  );

  if (diffDias > 120) return "Inativo";
  if (diffDias > 90) return "Morno";

  return "Ativo";
}

function clientes_imprimir() {
  const clientes =
    window.clientesFiltrados ||
    window.clientesCache ||
    [];

  if (!clientes.length) {
    window.alerta("Nenhum cliente para imprimir.");
    return;
  }

  const win = window.open("", "_blank");

  win.document.write(`
    <html>
      <head>
        <title>Clientes • Acervo</title>
        <style>
          ${clientes_css_impressao()}
        </style>
      </head>
      <body>
        <h1>Clientes Cadastrados</h1>
        <div class="cards">
          ${clientes.map(c => clientes_card_impressao(c)).join("")}
        </div>
      </body>
    </html>
  `);

  win.document.close();

  win.onload = () => {
    win.focus();
    win.print();
  };
}

function clientes_css_impressao() {
  return `
    @page {
      size: A4;
      margin: 20mm;
    }

    body {
      font-family: 'Inter', Arial, sans-serif;
      color: #1f2937;
      background: #ffffff;
    }

    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 3px solid #2E1F1F;
      padding-bottom: 12px;
      margin-bottom: 20px;
    }

    .logo {
      font-size: 22px;
      font-weight: 800;
      color: #2E1F1F;
    }

    .logo img {
      max-height: 48px;
      display: block;
    }

    .meta {
      font-size: 12px;
      text-align: right;
      color: #374151;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }

    thead {
      background: #2E1F1F;
      color: #ffffff;
    }

    th, td {
      padding: 8px;
      border-bottom: 1px solid #e5e7eb;
      text-align: left;
    }

    tr:nth-child(even) {
      background: #f9fafb;
    }

    .status {
      font-weight: 600;
      color: #2E1F1F;
    }
  `;
}

function clientes_card_impressao(c) {
  return `
    <tr>
<td>${esc(c.nome_razao)}</td>
<td>${esc(window.EasyLocCofre.visivel(c, "cpf_cnpj"))}</td>
<td>${esc(c.telefone ? (window.EasyLocMascara ? window.EasyLocMascara.formatar("telefone", c.telefone) : c.telefone) : "")}</td>
<td>${esc(c.email)}</td>
      <td>${c.endereco || ""} ${c.numero_endereco || ""}</td>
      <td class="status">${calcularStatusAutomatico(c)}</td>
    </tr>
  `;
}

document.addEventListener("keydown", function (e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
    e.preventDefault();
    clientes_imprimir();
  }
});
// =====================
// IMPRESSÃO / PDF
// =====================

window.clientes_imprimir = function () {
  const lista =
    window.clientesFiltrados ||
    window.clientesCache ||
    [];

  if (!lista.length) {
    window.alerta("Nenhum cliente para imprimir.");
    return;
  }

  const iframe = document.getElementById("printFrame");
  if (!iframe || !iframe.contentWindow) {
    window.alerta("Iframe de impressão não encontrado.");
    return;
  }

  const doc = iframe.contentWindow.document;

  doc.open();
  doc.write(`
    <html>
      <head>
        <title>Clientes • Acervo</title>
        <style>
          ${clientes_css_impressao()}
        </style>
      </head>
      <body>
        ${clientes_cabecalho_impressao()}
        ${clientes_filtros_impressao()}

        <table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>CPF / CNPJ</th>
              <th>Telefone</th>
              <th>Email</th>
              <th>Endereço</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${lista.map(c => clientes_card_impressao(c)).join("")}
          </tbody>
        </table>
      </body>
    </html>
  `);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  }, 300);
};

// intercepta CTRL + P
document.addEventListener("keydown", function (e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
    e.preventDefault();
    window.clientes_imprimir();
  }
});

function clientes_cabecalho_impressao() {
  const agora = new Date();
  const dataHora = agora.toLocaleString("pt-BR");

  return `
    <div class="header">
      <div class="logo">
        <img
          src="logo%20nova%20-%20com%20fundo%20branco.png"
          alt="Acervo"
        >
      </div>
      <div class="meta">
        <div><strong>Relatório de Clientes</strong></div>
        <div>Impresso em: ${dataHora}</div>
      </div>
    </div>
  `;
}

function clientes_filtros_impressao() {
  const filtros = [];

  const searchInput = document.getElementById("searchInput");
  const statusFilter = document.getElementById("statusFilter");
  const styleFilter = document.getElementById("styleFilter");
  const budgetFilter = document.getElementById("budgetFilter");
  const inactiveFilter = document.getElementById("inactiveFilter");

  if (searchInput?.value) filtros.push(`Busca: "${searchInput.value}"`);
  if (statusFilter?.value) filtros.push(`Status: ${statusFilter.value}`);
  if (styleFilter?.value) filtros.push(`Estilo: ${styleFilter.value}`);
  if (budgetFilter?.value) filtros.push(`Orçamento: ${budgetFilter.value}`);
  if (inactiveFilter?.value) filtros.push(`Inatividade: ${inactiveFilter.value} dias`);

  if (!filtros.length) {
    filtros.push("Nenhum filtro aplicado");
  }

  return `
    <div class="filters">
      <strong>Filtros aplicados:</strong><br>
      ${filtros.join(" • ")}
    </div>
  `;
}

// ENDEREÇO
// =====================

function criarInputEndereco(valor = "") {
  const wrapper = document.getElementById("endereco-wrapper");
  if (!wrapper) return;

  wrapper.innerHTML = "";

  const input = document.createElement("input");
  input.id = "endereco";
  input.className = "el-input";
  input.type = "text";
  input.placeholder =
    "Pesquise rua, salão, chácara, buffet, ponto conhecido...";
  input.value = valor || "";
  input.autocomplete = "off";

  wrapper.appendChild(input);
}

