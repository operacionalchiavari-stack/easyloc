/* =====================================================
   API – ITENS (SUPABASE)
===================================================== */

const supabase = window.supabaseClient;


let itensCache = [];
window.itensCache = itensCache;

function gerarQrCodeCadastro(){
  return window.EasyLocQR?.generateValue?.()
    || window.crypto?.randomUUID?.()
    || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function colunaQrAusente(error){
  return error?.code === "42703"
    || String(error?.message || "").includes("qr_code does not exist");
}

/* =====================================================
   EMPRESA ATUAL
===================================================== */

export async function getEmpresaAtualId(){

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if(sessionError || !sessionData?.session?.user){
    throw new Error("Usuário não autenticado");
  }

  const userId = sessionData.session.user.id;

  const { data, error } = await supabase
    .from("usuarios_empresas")
    .select("empresa_id")
    .eq("user_id", userId)
    .single();

  if(error || !data?.empresa_id){
    throw new Error("Empresa não encontrada para este usuário");
  }

  return data.empresa_id;
}

/* =====================================================
   CARREGAR ITENS
===================================================== */

export async function carregarItens(){

  try{

    const empresaId = await getEmpresaAtualId();

    // Uma única chamada .select("*") é limitada pelo teto de linhas por
    // requisição da API do projeto Supabase (hoje 1000, sem override — ver
    // Settings > API > Max Rows). Com 1173+ itens cadastrados (empresa já
    // passou desse teto), a chamada cortava silenciosamente o resto, SEM
    // erro nenhum — um item classificado depois da posição 1000 na ordem
    // alfabética por "produto" simplesmente nunca entrava em itensCache,
    // ficando invisível no Cadastro de Itens (mesmo ativo, mesmo aparecendo
    // no Catálogo, que lê por RPC agregada em JSON e não sofre esse corte).
    // Bug real: "Sofá Berlim" (produto="Sofá Berlim") ficava na posição
    // 1060 dessa ordenação. Corrigido paginando até esgotar de verdade.
    const PAGE_SIZE = 1000;
    let todos = [];
    let offset = 0;

    while(true){
      const { data, error } = await supabase
        .from("itens")
        .select("*")
        .eq("empresa_id", empresaId)
        .order("produto",{ascending:true})
        .order("id") // nomes iguais: ordem fixa, senão uma página pode repetir ou pular item
        .range(offset, offset + PAGE_SIZE - 1);

      if(error) throw error;

      todos = todos.concat(data || []);

      if(!data || data.length < PAGE_SIZE) break;

      offset += PAGE_SIZE;
    }

    itensCache = todos;
    window.itensCache = itensCache;

    window.renderTabelaItens?.(itensCache);
    Itens_renderizarStats(itensCache);
    Itens_popularCategorias(itensCache);

  }catch(err){

    console.error("Erro ao carregar itens:",err);

  }

}

function Itens_renderizarStats(lista){
  const set = (id, valor) => {
    const el = document.getElementById(id);
    if(el) el.textContent = valor;
  };

  set("itensStatTotal", lista.length);
  set("itensStatItens", lista.filter(i => i.tipo === "Item").length);
  set("itensStatComponentes", lista.filter(i => i.tipo === "Componente").length);
  set("itensStatKits", lista.filter(i => i.tipo === "Kit").length);
}

function Itens_popularCategorias(lista){
  const select = document.getElementById("itensCategoriaFilter");
  if(!select) return;

  const categorias = [...new Set(
    lista.map(i => i.categoria?.trim()).filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "pt-BR"));

  const valorAtual = select.value;

  select.innerHTML = `<option value="">Todas as categorias</option>` +
    categorias.map(cat => `<option value="${cat.replace(/"/g, "&quot;")}">${cat}</option>`).join("");

  if(categorias.includes(valorAtual)) select.value = valorAtual;
}

/* Deixa em "dados" só o que a pessoa mudou em relação ao que está no banco: salvar a foto não mexe no resto. */
function manterSoAlteracoes(dados, salvo){
  // Lista que não tem a opção gravada (ex.: setor novo) aparece vazia: isso não é apagar.
  [["itensSetor","setor_estoque"],["itensFornecedor","fornecedor_id"]].forEach(([id, coluna]) => {
    const lista = document.getElementById(id);
    if(!dados[coluna] && salvo[coluna] && lista && ![...lista.options].some((o) => o.value === salvo[coluna])) delete dados[coluna];
  });

  Object.keys(dados).forEach((coluna) => {
    const novo = dados[coluna], antes = salvo[coluna];
    if(novo === undefined || coluna === "volume_cubico" || coluna === "descricao_total") return;
    // A tela mostra números com 2 casas: diferença de arredondamento não é alteração.
    const igual = typeof novo === "number"
      ? Math.abs(novo - Number(antes || 0)) < 0.0051
      : (novo ?? "") === (antes ?? "") || String(novo ?? "") === String(antes ?? "").trim();
    if(igual) delete dados[coluna];
  });

  if(!["largura","altura","profundidade"].some((c) => c in dados)) delete dados.volume_cubico;
  if(!["produto","produto_base","material","cor","descricao_complementar","largura","altura","profundidade"].some((c) => c in dados)) delete dados.descricao_total;
  Object.keys(dados).forEach((c) => { if(dados[c] === undefined) delete dados[c]; });
}

/* =====================================================
   SALVAR ITEM
===================================================== */

window.itens_salvar = async function(){
// Kit e item já cadastrado salvam mesmo incompletos (ex.: só trocar a foto). Os campos só são exigidos ao criar.
const semExigencia=!!window.itemAtualId||document.querySelector(".item-tipo-toggle-row .tipo-btn.active")?.textContent.trim()==="Kit";

/* =====================================================
   PEGAR CAMPOS
===================================================== */

const produto = document.getElementById("itensProduto")?.value?.trim();
const produtoBase = document.getElementById("itensProdutoBase")?.value?.trim() || "";
const material = document.getElementById("itensMaterial")?.value?.trim();
const cor = document.getElementById("itensCor")?.value?.trim();
const descricaoComplementar = document.getElementById("itensDescricaoComplementar")?.value?.trim();
const largura = document.getElementById("itensLargura")?.value?.trim();
const altura = document.getElementById("itensAltura")?.value?.trim();
const profundidade = document.getElementById("itensProfundidade")?.value?.trim();
const categoria = document.getElementById("itensCategoria")?.value?.trim();
const setor = document.getElementById("itensSetor")?.value?.trim();
const valorLocacao = document.getElementById("itensValorLocacao")?.value?.trim();
const valorReposicao = document.getElementById("itensValorReposicao")?.value?.trim();

/* =====================================================
   VALIDAÇÃO
===================================================== */

if(!produto){
  alerta("Informe o produto.");
  return false;
}

if((!material)&&!semExigencia){
  alerta("Informe o material.");
  return false;
}

if((!cor)&&!semExigencia){
  alerta("Informe a cor.");
  return false;
}

if((!largura || !altura || !profundidade)&&!semExigencia){
  alerta("Informe todas as dimensões.");
  return false;
}

if((!categoria)&&!semExigencia){
  alerta("Informe a categoria.");
  return false;
}

if((!setor)&&!semExigencia){
  alerta("Informe o setor de estoque.");
  return false;
}

if((!valorLocacao)&&!semExigencia){
  alerta("Informe o valor de locação.");
  return false;
}

if((!valorReposicao)&&!semExigencia){
  alerta("Informe o valor de reposição.");
  return false;
}
try{

  if(!supabase){
    console.error("Supabase não encontrado.");
    return false;
  }
    /* =====================================================
       PEGAR EMPRESA
    ===================================================== */

    const empresaId = await getEmpresaAtualId();

    if(!empresaId){
      console.error("Empresa não encontrada.");
      return false;
    }

    /* =====================================================
       PEGAR CAMPOS
    ===================================================== */

let codigo = document.getElementById("itensCodigo")?.value?.trim();

if(!codigo){
  codigo = Date.now().toString();
  document.getElementById("itensCodigo").value = codigo;
}

    /* =====================================================
   VALIDAR CAMPOS OBRIGATÓRIOS
===================================================== */



const largura = parseFloat(
  document.getElementById("itensLargura")?.value
) || 0;

const altura = parseFloat(
  document.getElementById("itensAltura")?.value
) || 0;

const profundidade = parseFloat(
  document.getElementById("itensProfundidade")?.value
) || 0;
const volumeCubico = Number(
  (largura * altura * profundidade).toFixed(3)
);

    const familia = document.getElementById("itensFamilia")?.value?.trim();
    const categoria = document.getElementById("itensCategoria")?.value?.trim();
    const setor = document.getElementById("itensSetor")?.value;

    const referencia = document.getElementById("itensReferencia")?.value?.trim() || null;
    const marcaModelo = document.getElementById("itensMarcaModelo")?.value?.trim() || "";
    const subcategoria = document.getElementById("itensSubcategoria")?.value?.trim() || "";
    const grupoSeparacao = document.getElementById("itensGrupoSeparacao")?.value?.trim() || "";
    const estilo = document.getElementById("itensEstilo")?.value?.trim() || "";
    // Quantidade em estoque (estoque_total): não é gravada por esta tela (15/11/2026). Ela entra pela importação de
    // implantação e depois por Compras; correções pelo inventário. O banco recusa alteração feita direto pela tela.
    const fornecedorId = document.getElementById("itensFornecedor")?.value || null;


    const exibirSite = document.getElementById("itensExibirSite")?.value === "true";
    const capaCategoria = document.getElementById("itensCapaCategoria")?.value === "true";
    const locarSomenteKit = document.getElementById("itensLocarSomenteKit")?.value === "true";
    const exclusivo = document.getElementById("itensExclusivo")?.value === "true";

    const custo = valorMoeda(document.getElementById("itensCusto")?.value);

    const valorLocacao = valorMoeda(document.getElementById("itensValorLocacao")?.value);

    const valorReposicao = valorMoeda(document.getElementById("itensValorReposicao")?.value);

    /* =====================================================
       STATUS / TIPO
    ===================================================== */

const statusBtn = document.querySelector(".status-btn.active");
const ativo = statusBtn?.dataset?.ativo === "true";

    const tipoBtn = document.querySelector(".tipo-btn.active");
    const tipo = tipoBtn?.innerText || "Item";

/* =====================================================
   FOTO (USAR SISTEMA DE ZOOM DO EDITOR)
===================================================== */

let fotoUrl = null;

const itemId =
  window.itemAtualId ||
  crypto.randomUUID();

const urlFoto =
  await window.itens_processarFoto(itemId);

if(urlFoto){
  fotoUrl = urlFoto;
}
/* =====================================================
   GERAR NOME AUTOMÁTICO DO ITEM
===================================================== */
let nomeGerado = produtoBase ? `${produtoBase} ${produto || ""}`.trim() : (produto || "");

/* material */
if(material && material.length > 0){
  nomeGerado += " " + material;
}

/* cor */
if(cor && cor.length > 0){
  nomeGerado += " " + cor;
}

/* descrição complementar */
if(descricaoComplementar && descricaoComplementar.length > 0){
  nomeGerado += " " + descricaoComplementar;
}

/* dimensões */
if(largura){
  nomeGerado += ` (L) ${Number(largura).toFixed(2)} m`;
}

if(altura){
  nomeGerado += ` (A) ${Number(altura).toFixed(2)} m`;
}

if(profundidade){
  nomeGerado += ` (P) ${Number(profundidade).toFixed(2)} m`;
}

/* =====================================================
   OBJETO ITEM
===================================================== */

const itemData = {
  complexidade: window.CXCadastro?.ler('item'),

  id: itemId,
  empresa_id: empresaId,
  // qr_code: gerado e protegido pelo banco (gatilho itens_qr_protegido); a tela não envia

  codigo,
  produto,
  produto_base: produtoBase,
  material,
  cor,
  descricao_complementar: descricaoComplementar,

  descricao_total: nomeGerado,

  largura,
  altura,
  profundidade,
  volume_cubico: volumeCubico,

  familia,
  categoria,
  setor_estoque: setor,

  referencia,
  marca_modelo: marcaModelo,
  subcategoria,
  grupo_separacao: grupoSeparacao,
  estilo,
  fornecedor_id: fornecedorId,

  custo,
  valor_locacao: valorLocacao,
  valor_reposicao: valorReposicao,

  tipo,
  ativo,
  exibir_no_site: exibirSite,
  capa_categoria: capaCategoria,
  locar_somente_kit: locarSomenteKit,
  exclusivo,

  foto_url: fotoUrl || (window.__itemFotoRemovida ? null : undefined)

};
    /* =====================================================
       UPDATE
    ===================================================== */

    if(window.itemAtualId){
      delete itemData.id;

      const { data: salvo, error: erroLeitura } = await supabase
        .from("itens").select("*").eq("id", window.itemAtualId).maybeSingle();
      if(erroLeitura || !salvo) throw erroLeitura || new Error("Item não encontrado.");
      manterSoAlteracoes(itemData, salvo);

      let { error } = Object.keys(itemData).length
        ? await supabase.from("itens").update(itemData).eq("id", window.itemAtualId)
        : { error: null };

      if(colunaQrAusente(error)){
        delete itemData.qr_code;
        window.itemAtualQrCode = null;
        ({ error } = await supabase
          .from("itens")
          .update(itemData)
          .eq("id", window.itemAtualId));
      }

      if(error){
        console.error("Erro ao atualizar item:", error);
        alerta("Não foi possível salvar o item. Tente de novo.");
        return false;
      }

      console.log("Item atualizado");
      window.itemAtualQrCode = (await supabase.from("itens").select("qr_code").eq("id", window.itemAtualId || itemId).maybeSingle()).data?.qr_code || null;
      const fotosOk = await window.itens_salvarFotosAdicionais?.(window.itemAtualId, empresaId);
      if(fotosOk === false) return false;

    }

    /* =====================================================
       INSERT
    ===================================================== */

    else{

      let { error } = await supabase
        .from("itens")
        .insert(itemData);

      if(colunaQrAusente(error)){
        delete itemData.qr_code;
        window.itemAtualQrCode = null;
        ({ error } = await supabase
          .from("itens")
          .insert(itemData));
      }

      if(error){
        console.error("Erro ao criar item:", error);
        return false;
      }

      console.log("Item criado");
      window.itemAtualQrCode = (await supabase.from("itens").select("qr_code").eq("id", window.itemAtualId || itemId).maybeSingle()).data?.qr_code || null;
      window.itemAtualId = itemId;
      const fotosOk = await window.itens_salvarFotosAdicionais?.(itemId, empresaId);
      if(fotosOk === false) return false;

    }

    /* =====================================================
       RECARREGAR TABELA
    ===================================================== */

    await carregarItens();

    /* =====================================================
       FECHAR MODAL
    ===================================================== */

    window.itens_closeModal?.();
    return true;

  }

  catch(err){

    console.error("Erro ao salvar item:",err);
    alerta("Não foi possível salvar o item. Tente de novo.");
    return false;

  }

};

/* =====================================================
   SALVAR KIT
===================================================== */

window.kits_salvar = async function(){

  console.log("Salvar kit");

};
/* =====================================================
   GERAR CÓDIGO AUTOMÁTICO
===================================================== */

window.itens_gerarCodigo = function(){

  const campo = document.getElementById("itensCodigo");

  if(!campo) return;

  if(!campo.value){
    campo.value = Date.now().toString();
  }

};
/* =====================================================
   GERAR CÓDIGO FORMATADO DO ITEM
===================================================== */

window.itens_gerarCodigoFormatado = function(){

  const numero = Math.floor(Math.random() * 999999) + 1;

  const codigo =
    "ITM-" +
    numero
      .toString()
      .padStart(6,"0");

  return codigo;

};

/* 15/11/2026: custo, locação e reposição aparecem como moeda ("R$ 1.234,50"); aceita também "1234.5". */
export function valorMoeda(v){
  let t=String(v??"").replace(/R\$|\s/g,"").trim();
  if(!t)return 0;
  if(t.includes(","))t=t.replace(/\./g,"").replace(",",".");
  const n=Number(t);return Number.isFinite(n)?n:0;
}
