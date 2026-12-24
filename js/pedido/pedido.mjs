import '../core/imagens.js';
const fotoLeve = (url, width = 192) => globalThis.AcervoImagens.exibicao(url, width);
import { iniciarLogisticaManual, restaurarLogisticaManual, validarObservacoesLogisticaManual } from './pedido.logistica-manual.mjs?v=20261118-descontos';
import {instalarProtecaoSaida} from './pedido.saida.mjs?v=20261108-sair-sem-salvar';
import {iniciarRevisaoHelena} from './pedido.helena-revisao.mjs?v=20261215-helena';
console.log("✅ pedido.mjs carregado");
import { pendenciaCubagemFrete } from './pedido.prontidao.mjs?v=20261130-implantacao-comercial';

import { getEls, bindDiasSemana } from "./pedido.utils.mjs";
import { initAutocompleteClientes } from "./pedido.clientes.mjs?v=20261118-cadastrar-cliente";
import { initEquipePedido } from "./pedido.equipe.mjs?v=20261219-dados-travados";
import { initClientesFinais } from "./pedido.clientes-finais.mjs?v=20261121-no-contrato";
import { initBvPedido } from "./pedido.bv.mjs?v=20261118-varios";
import {iniciarExibicaoFinanceira,aplicarExibicaoFinanceira} from './pedido.exibicao-financeiro.mjs?v=20261118-fixo';
import {linhasDescontoComercial} from './pedido.desconto-area.mjs?v=20261118-resumo-areas';
import { initAutocompleteLocaisEKm } from "./pedido.locais-km.mjs?v=20261202-midia-obs";
import { initItens } from "./pedido.itens.mjs?v=20261219-dados-travados";
import { initFrete } from "./pedido.frete.mjs?v=20261216-congelamento";
import { initServicos } from "./pedido.servicos.mjs";
import { carregarLogoEmpresa, imprimirPedido, abrirModalAvisoFrete } from "./pedido.misc.mjs?v=20261108-identidade-global";
import { dadosNovoExtra, prepararPedidoExtra } from "./pedido.extra.mjs?v=20261105-extra-botao";
import { initPagamento } from "./pedido.pagamento.mjs?v=20261130-implantacao-comercial";
import { initContratoPedido, destroyContratoPedido } from "./pedido.contratos.mjs?v=20261130-implantacao-comercial";

/* =====================================================
   ESTADO VINDO DA URL (documento proprio / navegacao real)
   Preenche os globals so se ainda nao vieram da CentralPedidos
   (que ainda roda no mesmo documento na transicao antiga).
===================================================== */
(function seedEstadoPedidoDaUrl(){
  const params = new URLSearchParams(window.location.search);
  const pedidoIdUrl = params.get("pedido");
  const modoUrl = params.get("modo");

  if (!window.__PEDIDO_ATUAL_ID && pedidoIdUrl) {
    window.__PEDIDO_ATUAL_ID = pedidoIdUrl;
  }
  if (!window.__PEDIDO_MODO_ABERTURA && modoUrl) {
    window.__PEDIDO_MODO_ABERTURA = modoUrl;
  }
})();

export async function initPedido(){

  console.log("✅ initPedido executou");

  /* =====================================================
     SPA GUARD (EASYLOC SPA SAFE)
  ===================================================== */
  if (window.__pedidoModuleLoaded) {
    console.log("⚠️ Pedido já inicializado");
    return;
  }
  window.__pedidoModuleLoaded = true;

  /* =====================================================
     CONTEXTO
  ===================================================== */
  const supabase = window.supabaseClient;
  await window.aguardarContexto?.();
  if(!window.__CONTEXT?.empresa_id){
    window.__pedidoModuleLoaded=false;
    document.querySelector(".pedido-screen")?.classList.add("pedido-falhou");
    window.alerta?.('Não foi possível identificar a empresa. Recarregue para abrir o pedido.','Carregar pedido','erro');
    return;
  }

  /* =====================================================
     UMA PESSOA POR VEZ (21/12/2026): o pedido (ou o projeto do catálogo) fica travado com quem abriu.
  ===================================================== */
  const voltarCentral = () => { window.location.href = "CentralPedidos.html"; };
  async function travarPedido(recurso, id){
    if(!window.EasyLocTrava || !id) return { ok: true };
    return window.EasyLocTrava.travar({ empresa: window.__CONTEXT.empresa_id, recurso, id, aoPerder: (dono) => {
      document.querySelector(".pedido-screen")?.setAttribute("inert", "");
      window.EasyLocTrava.ocupado(dono, { empresa: window.__CONTEXT.empresa_id, titulo: "Pedido aberto com outra pessoa",
        texto: "Você ficou mais de 30 minutos sem mexer e o pedido foi liberado. As alterações não salvas ficaram guardadas neste navegador.",
        botao: "Voltar à Central de Pedidos", aoVoltar: voltarCentral });
    } });
  }
  window.__pedidoTravar = travarPedido;
  {
    const qs = new URLSearchParams(location.search);
    const alvo = qs.get("pedido") ? ["pedido", qs.get("pedido")] : qs.get("projeto") ? ["projeto", qs.get("projeto")] : null;
    if(alvo){
      const r = await travarPedido(alvo[0], alvo[1]);
      if(!r.ok){
        document.querySelector(".pedido-screen")?.setAttribute("inert", "");
        window.EasyLocTrava.ocupado(r.dono, { empresa: window.__CONTEXT.empresa_id, titulo: "Pedido em uso",
          texto: "Para duas pessoas não mexerem no mesmo pedido ao mesmo tempo, ele só abre quando for fechado. Se ficar 30 minutos sem uso, é liberado sozinho.",
          botao: "Voltar à Central de Pedidos", aoVoltar: voltarCentral });
        return;
      }
    }
  }

  /* =====================================================
     CARREGAR CONFIGURAÇÃO FINANCEIRA (ABSORÇÃO FRETE/MONTAGEM)
  ===================================================== */
  async function carregarFinanceiro(){

    const empresaId = window.__CONTEXT?.empresa_id;

    if(!empresaId){
      window.__ABS_FRETE_PERCENT = 0;
      window.__ABS_MONTAGEM_PERCENT = 0;
      return;
    }

    window.__FINANCEIRO_CACHE = window.__FINANCEIRO_CACHE || {};

    if(window.__FINANCEIRO_CACHE[empresaId]){
      window.__ABS_FRETE_PERCENT = window.__FINANCEIRO_CACHE[empresaId].frete;
      window.__ABS_MONTAGEM_PERCENT = window.__FINANCEIRO_CACHE[empresaId].montagem;
      return;
    }

    const { data, error } = await supabase
      .from("empresa_financeiro")
      .select("absorcao_frete_percent, absorcao_montagem_percent")
      .eq("empresa_id", empresaId)
      .single();

    if(error){
      console.error("❌ Erro ao buscar empresa_financeiro:", error);
      window.__ABS_FRETE_PERCENT = 0;
      window.__ABS_MONTAGEM_PERCENT = 0;
      return;
    }

    const frete = Number(data?.absorcao_frete_percent || 0);
    const montagem = Number(data?.absorcao_montagem_percent || 0);

    window.__FINANCEIRO_CACHE[empresaId] = {
      frete,
      montagem
    };

    window.__ABS_FRETE_PERCENT = frete;
    window.__ABS_MONTAGEM_PERCENT = montagem;
    Object.assign(window.__regrasLogisticaAtuais ||= {}, { abs_frete: frete, abs_montagem: montagem });

    console.log("💰 Financeiro carregado:", {
      frete: window.__ABS_FRETE_PERCENT,
      montagem: window.__ABS_MONTAGEM_PERCENT
    });
  }

  await carregarFinanceiro();
  await iniciarLogisticaManual();
  // Dados da empresa no documento: congelados no pedido quando ele sai do orçamento (observacoes.empresa_snapshot).
  supabase.from("empresas").select("nome,logo_url").eq("id", window.__CONTEXT.empresa_id).maybeSingle()
    .then(({ data }) => { if(data) window.__empresaDocumento = { nome: data.nome || "", logo_url: data.logo_url || "" }; });

  const els = getEls();

  if (!els.tbody || !els.addItemBtn) {
    console.warn("⚠️ Pedido: elementos ainda não estão no DOM.");
    return;
  }

  /* =====================================================
     EXPÕE FUNÇÕES GLOBAIS QUE O HTML PODE CHAMAR
  ===================================================== */
  window.imprimirPedido = imprimirPedido;
  window.abrirModalAvisoFrete = abrirModalAvisoFrete;

  /* =====================================================
     DIAS DA SEMANA
  ===================================================== */
  bindDiasSemana(els);

  /* =====================================================
     FRETE + MONTAGEM (cria window.renderizarFreteCard e window.calcularFreteInteligente)
  ===================================================== */
  initFrete({ supabase });

  /* =====================================================
     AUTOCOMPLETE CLIENTES
  ===================================================== */
  initAutocompleteClientes({
    supabase,
    clienteInput: els.clienteInput,
    clienteLista: els.clienteLista,
    clienteIdHidden: els.clienteIdHidden,
    telefoneInput: els.telefoneInput,
    responsavelInput: els.responsavelInput,
  });

  /* =====================================================
     AUTOCOMPLETE LOCAIS + KM (ao selecionar local, calcula KM e dispara frete)
  ===================================================== */
  initAutocompleteLocaisEKm({
    supabase,
    localInput: els.localInput,
    localLista: els.localLista,
    localIdHidden: els.localIdHidden,
    obsDiv: els.localObservacoes,
  });

  /* =====================================================
     ITENS (tabela, espaços, componentes, volume, resumo)
  ===================================================== */
initItens({ supabase, els });
initEquipePedido({ supabase });
initClientesFinais();
iniciarExibicaoFinanceira();
initBvPedido({ supabase });

/* =====================================================
   SERVIÇOS
===================================================== */
initServicos({ supabase, els });

/* =====================================================
   PAGAMENTO 🔥
===================================================== */
initPagamento();
await setupPedidoWorkspace({ supabase });

/* =====================================================
   PRÉ RESERVA
===================================================== */

const btnPreReserva = document.getElementById("btnPreReserva");
const preReservaBox = document.getElementById("preReservaBox");
const preReservaData = document.getElementById("preReservaData");
const alertaReserva = document.getElementById("alertaReserva");
const btnCancelarPreReserva = document.getElementById("btnCancelarPreReserva");
const cancelarWrapper = document.getElementById("cancelarPreReservaWrapper");

/* GARANTE QUE O BOTÃO CANCELAR COMEÇA ESCONDIDO */

cancelarWrapper?.classList.add("hidden");

/* MOSTRAR CAMPO DATA */

btnPreReserva?.addEventListener("click", () => {

  if(!preReservaBox) return;

  preReservaBox.classList.remove("hidden");

});

/* DEFINIR DATA DA PRÉ RESERVA */

preReservaData?.addEventListener("change", () => {

  const data = preReservaData.value;

  if(!data) return;

  window.preReservaData = data;

  /* FORMATAR DATA */

  const partes = data.split("-");
  const dataFormatada =
    partes[2] + "/" + partes[1] + "/" + partes[0];

  if(alertaReserva){

    alertaReserva.innerText =
      `Pré-reserva válida até ${dataFormatada}`;

    alertaReserva.classList.add("pre-reserva-ativa");

  }

  /* MOSTRAR BOTÃO CANCELAR */

  cancelarWrapper?.classList.remove("hidden");

  console.log("📦 Pré-reserva definida até:", data);

});

/* CANCELAR PRÉ RESERVA */

btnCancelarPreReserva?.addEventListener("click", () => {

  window.preReservaData = null;

  if(alertaReserva){

    alertaReserva.innerText =
      "Este orçamento não gera reserva de material";

    alertaReserva.classList.remove("pre-reserva-ativa");

  }

  if(preReservaBox){
    preReservaBox.classList.add("hidden");
  }

  if(preReservaData){
    preReservaData.value = "";
  }

  cancelarWrapper?.classList.add("hidden");

  console.log("❌ Pré-reserva cancelada");

});

/* DEFINIR DATA */

preReservaData?.addEventListener("change", () => {

  const data = preReservaData.value;

  if(!data) return;

  window.preReservaData = data;

  /* FORMATAR DATA */

  const partes = data.split("-");
  const dataFormatada =
    partes[2] + "/" + partes[1] + "/" + partes[0];

  if(alertaReserva){

    alertaReserva.innerText =
      `Pré-reserva válida até ${dataFormatada}`;

    alertaReserva.classList.add("pre-reserva-ativa");

  }

cancelarWrapper?.classList.remove("hidden");

  console.log("📦 Pré-reserva definida até:", data);

});

/* CANCELAR PRÉ RESERVA */

btnCancelarPreReserva?.addEventListener("click", () => {

  window.preReservaData = null;

  if(alertaReserva){

    alertaReserva.innerText =
      "Este orçamento não gera reserva de material";

    alertaReserva.classList.remove("pre-reserva-ativa");

  }

  if(preReservaBox){
    preReservaBox.classList.add("hidden");
  }

  if(preReservaData){
    preReservaData.value = "";
  }

cancelarWrapper?.classList.add("hidden");

  console.log("❌ Pré-reserva cancelada");

});
  /* =====================================================
     INICIAR (logo + loader)
  ===================================================== */
  carregarLogoEmpresa();

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.finalizarCarregamentoModulo?.();
    });
  });

}

/* =====================================================
   DESTROY DO MÓDULO PEDIDO (SPA SAFE)
===================================================== */
export function destroyPedido(){

  console.log("🧹 destroy Pedido");

  window.__pedidoModuleLoaded = false;
  window.__pedidoWorkspaceObserver?.disconnect?.();
  delete window.__pedidoWorkspaceObserver;
  window.__pedidoOrderObserver?.disconnect?.();
  delete window.__pedidoOrderObserver;
  if(window.__pedidoAtalhosHandler){
    document.removeEventListener("keydown", window.__pedidoAtalhosHandler);
    delete window.__pedidoAtalhosHandler;
  }
  if(window.__pedidoPixHandler){
    window.removeEventListener("easyloc:pix-atualizado", window.__pedidoPixHandler);
    window.removeEventListener("easyloc:pedido-financeiro-atualizado", window.__pedidoPixHandler);
    delete window.__pedidoPixHandler;
  }
  if(window.__pedidoRealtimeChannel && window.supabaseClient?.removeChannel){
    window.supabaseClient.removeChannel(window.__pedidoRealtimeChannel);
    delete window.__pedidoRealtimeChannel;
    delete window.__pedidoRealtimeId;
  }
  destroyContratoPedido();
  delete window.__pedidoContratoInitPromise;
  delete window.__restaurarItensPedido;
  delete window.__PEDIDO_DADOS_ATUAL;

  document
    .querySelectorAll(".autocomplete-list")
    .forEach(el => el.remove());

  document
    .querySelectorAll(".item-autocomplete-list")
    .forEach(el => { el.innerHTML = ""; el.style.display = "none"; });

  const root = document.getElementById("modal-root");
  if (root) root.innerHTML = "";
}

/* =====================================================
   COMPAT: EasyLoc loader pode chamar window.__moduleInit
===================================================== */
window.initPedido = initPedido;
window.__activeModuleDestroy = destroyPedido;
requestAnimationFrame(() => requestAnimationFrame(() => Promise.resolve().then(initPedido).catch(error => {
  console.error("[Pedido] não abriu:", error);
  document.querySelector(".pedido-screen")?.classList.add("pedido-falhou");
})));

async function setupPedidoWorkspace({ supabase }){
  const avisar = (mensagem, titulo = "Pedido", tipo = "info") => {
    if(typeof window.alerta === "function"){
      window.alerta(mensagem, titulo, tipo);
      return;
    }
    alert(mensagem);
  };

  const statusBloqueiaComercial = pedido => Boolean(pedido && ((pedido.status && pedido.status!=='pendente'&&!pedido.reducao_liberada_em)||pedido.status_operacional||pedido.operacao?.carregamento?.iniciado_em));

  const aplicarBloqueioComercialSeparacao = (pedido) => {
    // Com o operacional ficam travados os itens, a situação comercial e os Dados do pedido (19/12/2026);
    // plantas, financeiro e contrato continuam livres (pedido_salvar_sem_itens).
    const bloqueado = statusBloqueiaComercial(pedido);
    window.__PEDIDO_BLOQUEADO_SEPARACAO = bloqueado;
    document.querySelectorAll("iframe").forEach((f) => { try { f.contentWindow?.atualizarTravaItensPedido?.(); } catch {} });
    ["pedidoStatusComercial", "preReservaAte"].forEach((id) => { const c = document.getElementById(id); if (c) c.disabled = bloqueado; });
    travarDadosPedido(bloqueado);
    const btnSalvar = document.getElementById("btnSalvarPedido");
    if (btnSalvar) {
      btnSalvar.dataset.separacaoBloqueada = bloqueado ? "1" : "0";
      btnSalvar.title = bloqueado
        ? "Pedido com o operacional: itens e dados do pedido travados; financeiro, plantas e contrato podem ser alterados."
        : "";
      let aviso = document.getElementById("pedidoRegraOperacional");
      if(!aviso){
        aviso = document.createElement("p"); aviso.id="pedidoRegraOperacional"; aviso.setAttribute("role","status");
        btnSalvar.parentElement?.appendChild(aviso);
      }
      aviso.textContent = bloqueado ? "Pedido com o operacional: itens e dados do pedido travados. Para alterar, solicite a liberação pela Triagem." :
        pedido?.reducao_liberada_em ? "Pedido devolvido ao Comercial. Ao salvar a revisão, ele volta para Aguardando triagem." : "";
      aviso.hidden = !aviso.textContent;
    }
  };

  // Dados do pedido só para leitura com o operacional (19/12/2026, pedido do usuário: "igual em Ambientes e lista").
  // Ficam livres: mapa, fotos do local e o "+ Pedido extra".
  const LIVRES_DADOS = ".pedido-mini-map-card,#pedidoExtraMini,[data-midia-local]";
  let vigiaDados = null;
  const aplicarTravaDados = () => {
    const info = document.querySelector(".pedido-info-card");
    if(!info) return;
    info.querySelectorAll("input,select,textarea,button").forEach((el) => {
      if(el.closest(LIVRES_DADOS) || el.type === "hidden") return;
      if(!el.disabled){ el.disabled = true; el.dataset.travaOp = "1"; }
    });
  };
  function travarDadosPedido(bloqueado){
    const info = document.querySelector(".pedido-info-card");
    if(!info) return;
    info.classList.toggle("dados-travados", !!bloqueado);
    if(bloqueado){
      aplicarTravaDados();
      if(!vigiaDados){
        vigiaDados = new MutationObserver(() => { if(window.__PEDIDO_BLOQUEADO_SEPARACAO) aplicarTravaDados(); });
        vigiaDados.observe(info, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled"] });
      }
    } else {
      vigiaDados?.disconnect(); vigiaDados = null;
      info.querySelectorAll("[data-trava-op]").forEach((el) => { el.disabled = false; delete el.dataset.travaOp; });
      window.__pedidoSincronizarDatas?.();
    }
  }

  window.__PEDIDO_BLOQUEADO_SEPARACAO = false;

  const abrirCentral = () => {
    window.location.href = "CentralPedidos.html";
  };

  const moedaParaNumero = (valor) => {
    const limpo = String(valor || "")
      .replace(/[^\d,.-]/g, "")
      .replace(/\./g, "")
      .replace(",", ".");
    return Number(limpo || 0);
  };

  const dataParaISO = (valor) => {
    const texto = String(valor || "").trim();
    if(!texto) return null;
    if(/^\d{4}-\d{2}-\d{2}/.test(texto)) return texto.slice(0, 10);
    const match = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if(match) return `${match[3]}-${match[2]}-${match[1]}`;
    const data = new Date(texto);
    return Number.isNaN(data.getTime()) ? null : data.toISOString().slice(0, 10);
  };

  const statusComercialAtual = () => {
    return window.__PEDIDO_STATUS_ATUAL
      || document.querySelector(".timeline-step.active")?.dataset?.status
      || "orcamento";
  };

  const coletarItensParaReserva = () => {
    return Array.from(document.querySelectorAll("#listaItens tr.item-row"))
      .map((row) => {
        const itemId = row.dataset.itemId;
        if(!itemId) return null;

        const quantidadeTexto = row.querySelector(".qtd")?.value
          || row.querySelector(".qtd")?.innerText
          || "0";
        const quantidade = Number(String(quantidadeTexto).replace(",", ".") || 0);
        if(!quantidade) return null;

        return {
          item_id: itemId,
          item_nome: row.querySelector(".nome-item")?.innerText?.trim() || "Item",
          codigo_item: row.dataset.codigoItem || "",
          foto_url: globalThis.AcervoImagens.original(row.querySelector(".foto-item img")?.getAttribute("src")) || "",
          quantidade_solicitada: quantidade,
          valor_locacao: Number(row.dataset.valorUnitario || 0),
          valor_reposicao: Number(row.dataset.valorReposicao || 0),
          volume_cubico: Number(row.dataset.volume || 0),
          quantidade_separada: 0,
          tipo_controle: "quantidade",
          status: "pendente"
        };
      })
      .filter(Boolean);
  };

  const observacaoOperacionalDaLinha = (row, index = 0) => {
    const textoLegado = (row?.dataset?.obsTexto || "").trim();
    const separacaoTexto = (row?.dataset?.obsSeparacaoTexto || (row?.dataset?.obsSeparacao !== "0" ? textoLegado : "")).trim();
    const entregaTexto = (row?.dataset?.obsEntregaTexto || (row?.dataset?.obsEntrega === "1" ? textoLegado : "")).trim();
    if(!separacaoTexto && !entregaTexto) return null;

    return {
      index,
      item_id: row.dataset.itemId || "",
      codigo_item: row.dataset.codigoItem || "",
      item_nome: row.querySelector(".nome-item")?.innerText?.trim()
        || row.querySelector(".nome-item")?.value?.trim()
        || "Item",
      texto: separacaoTexto || entregaTexto,
      observacoes: {
        separacao: separacaoTexto,
        entrega: entregaTexto
      },
      destinos: {
        separacao: Boolean(separacaoTexto),
        entrega: Boolean(entregaTexto)
      },
      atualizado_em: new Date().toISOString()
    };
  };

  const coletarObservacoesItensOperacionais = () => {
    return Array.from(document.querySelectorAll("#listaItens tr.item-row"))
      .map((row, index) => observacaoOperacionalDaLinha(row, index))
      .filter(Boolean);
  };

  const encontrarObservacaoItem = (observacoes = [], item = {}, index = 0) => {
    if(!Array.isArray(observacoes) || !observacoes.length) return null;
    const itemId = String(item.item_id || item.id || "");
    const codigo = String(item.codigo_item || item.codigo || "");
    const nome = String(item.item_nome || item.produto || item.descricao_total || "").trim();
    return observacoes.find((obs) => {
      if(itemId && String(obs.item_id || "") === itemId) return true;
      if(codigo && String(obs.codigo_item || "") === codigo) return true;
      if(nome && String(obs.item_nome || "").trim() === nome) return true;
      return Number(obs.index) === Number(index);
    }) || null;
  };

  async function obterProximoNumeroPedido(){
    const { data, error } = await supabase
      .from("separacoes_pedidos")
      .select("numero_pedido, observacoes")
      .eq("empresa_id", window.__CONTEXT.empresa_id);

    if(error) throw error;

    // Numeração própria do sistema, começando do 1 (out/2026): o maior número já usado + 1.
    // O cronograma separa estes pedidos dos antigos de mesmo número pelo código interno.
    // Pedidos de teste (observacoes.teste_cronograma / teste_ia / demo_lote) têm número de 4 dígitos e não entram na conta.
    const usados = new Set((data || []).map((row) => String(row.numero_pedido || "").trim()));
    const ehTeste = (row) => { const o = row && row.observacoes; return !!(o && typeof o === "object" && (o.teste_cronograma || o.teste_ia || o.demo_lote)); };
    const reais = (data || []).filter((row) => !ehTeste(row)).map((row) => String(row.numero_pedido || "").trim());
    // Projeto aberto do catálogo já tem o número do pedido que vai virar (mesma sequência, dez/2026).
    const reservado = String(window.__pedidoNumeroReservado || "").trim();
    if(reservado && !usados.has(reservado)) return reservado;
    // Os números dos projetos do catálogo também contam: cada um é o número do pedido que ele vai gerar.
    const { data: ultimoProjeto } = await supabase.from("projetos").select("numero_catalogo")
      .eq("empresa_id", window.__CONTEXT.empresa_id).not("numero_catalogo", "is", null)
      .order("numero_catalogo", { ascending: false }).limit(1);
    const maiorProjeto = Number(ultimoProjeto?.[0]?.numero_catalogo) || 0;
    let proximo = Math.max(maiorProjeto, ...reais.map((n) => /^\d+$/.test(n) ? Number(n) : 0)) + 1;
    while(usados.has(String(proximo)) || usados.has(String(proximo).padStart(3, "0"))) proximo += 1;
    return String(proximo);
  }

  if(!window.__PEDIDO_ATUAL_ID && !new URLSearchParams(location.search).has('pedido') && !new URLSearchParams(location.search).has('extra_de') && !new URLSearchParams(location.search).has('projeto')){
    obterProximoNumeroPedido().then(numero=>{
      if(!window.__PEDIDO_ATUAL_ID)setTextValue('orcamentoNumero',numero);
    }).catch(()=>setTextValue('orcamentoNumero','Novo'));
  }

  const coletarParcelasFinanceiras = () => {
    return Array.from(document.querySelectorAll("#cronogramaParcelas tr.pg-linha"))
      .map((row, index) => {
        const tipo = row.querySelector(".pg-parcela-label")?.textContent?.trim() || `Parcela ${index + 1}`;
        const numero = row.querySelector(".pg-numero")?.textContent?.trim() || String(index + 1);
        const vencimento = dataParaISO(row.querySelector(".pg-vencimento")?.value || "");
        const valor = moedaParaNumero(row.querySelector(".pg-valor")?.innerText || row.querySelector(".pg-valor")?.textContent || "");
        const recebido = moedaParaNumero(row.querySelector(".pg-recebido")?.innerText || row.querySelector(".pg-recebido")?.textContent || "");
        const metodo = row.querySelector(".pg-metodo")?.value
          || row.querySelector(".pg-metodo-text")?.textContent?.trim()
          || document.getElementById("pagamentoMetodo")?.value
          || "A combinar";
        const status = row.querySelector(".pg-status")?.value
          || row.querySelector(".pg-status-badge")?.textContent?.trim()
          || "Programado";

        if(!valor) return null;
        return {
          numero,
          tipo,
          vencimento,
          valor,
          recebido,
          metodo,
          status,
          componente: row.dataset.componente || "pedido",
          ...(row.dataset.finParcela ? { fin_parcela: Number(row.dataset.finParcela) } : {})
        };
      })
      .filter(Boolean);
  };

  const textById = (id) => document.getElementById(id)?.textContent?.trim() || "";

  // Resumo do pedido e programação de pagamento para a prévia/PDF do pedido (pedido do usuário, out/2026): os mesmos
  // valores do cartão "Resumo do pedido" e as parcelas da etapa Financeiro e pagamentos.
  window.__pedidoFinanceiroResumo = () => {
    const valor = (id) => moedaParaNumero(textById(id));
    const resumo = [
      ["Valor de locação", Number(window.__PEDIDO_VALORES?.locacao_bv??valor("resumoLocacaoBruto"))],
      ["Desconto", -Math.abs(Number(window.__PEDIDO_VALORES?.locacao_desconto)||0)],
      ["Customizações", valor("resumoCustomizacoes")],
      ["Itens sublocados", valor("resumoTerceirizados")],
      ["Serviços adicionais", valor("resumoServicos")],
      ["Frete", Number(window.__PEDIDO_VALORES?.frete ?? valor("resumoFreteBruto"))],
      ["Montagem", Number(window.__PEDIDO_VALORES?.montagem ?? valor("resumoMontagemBruto"))]
    ].map(([rotulo, v]) => ({ rotulo, valor: v }));
    resumo.push(...linhasDescontoComercial(window.__pedidoColetarPagamentoConfig?.()));
    for(const [rotulo,id] of [['BV aplicado','resumoAbatimentoBV'],['Crédito aplicado','resumoAbatimentoCredito']]){
      const abatimento=valor(id);if(abatimento)resumo.push({rotulo,valor:abatimento});
    }
    const bvConvertido=Number(window.__pedidoBVDesconto?.())||0;
    if(bvConvertido)resumo.push({rotulo:'Desconto especial',valor:-bvConvertido,tipo:'bv_convertido'});
    return aplicarExibicaoFinanceira({resumo,total:valor('resumoTotalGeral'),parcelas:coletarParcelasFinanceiras()},window.__PEDIDO_VALORES,{...window.__pedidoColetarExibicaoFinanceira?.(),tem_fixo:!!window.__pedidoColetarPagamentoConfig?.()?.descontoFixo});
  };

  const coletarLogisticaSnapshot = () => ({
    km: Number(window.kmPedido || 0),
    volume: textById("freteVolumeTotal"),
    distancia: textById("freteDistanciaKm"),
    totalOperacao: textById("logisticaTotalOperacao"),
    descontoCaminhao: textById("logisticaDescontoCaminhao"),
    resumoFrete: textById("resumoFreteBruto"),
    resumoMontagem: textById("resumoMontagemBruto"),
    descontoMontagem: textById("resumoMontagemDesconto")
  });

  const aplicarLogisticaSnapshot = (snapshot = null) => {
    if(!snapshot || typeof snapshot !== "object") return;

    if(Number(snapshot.km)) window.kmPedido = Number(snapshot.km);

    const valores = {
      freteVolumeTotal: snapshot.volume,
      freteDistanciaKm: snapshot.distancia,
      logisticaTotalOperacao: snapshot.totalOperacao,
      logisticaDescontoCaminhao: snapshot.descontoCaminhao,
      resumoFreteBruto: snapshot.resumoFrete,
      resumoMontagemBruto: snapshot.resumoMontagem,
      resumoMontagemDesconto: snapshot.descontoMontagem
    };

    Object.entries(valores).forEach(([id, value]) => {
      if(value) setTextValue(id, value);
    });
  };

  const setInputValue = (id, value = "") => {
    const el = document.getElementById(id);
    if(el) el.value = value || "";
  };

  const setTextValue = (id, value = "") => {
    const el = document.getElementById(id);
    if(el) el.textContent = value || "";
  };

  const horaParaInput = (value = "") => {
    const texto = String(value || "").trim();
    const match = texto.match(/(?:T|\s)(\d{2}:\d{2})/);
    return match?.[1] || "";
  };

  const listaParcelasFinanceiras = (value) => {
    if(Array.isArray(value)) return value;
    if(value && typeof value === "object"){
      return Object.values(value).filter((item) => item && typeof item === "object");
    }
    return [];
  };

  const extrairParcelasFinanceiras = (observacoes = {}, pedido = {}) => {
    const obs = observacoes && typeof observacoes === "object" ? observacoes : {};
    const candidatos = [
      obs.parcelas_financeiras,
      obs.financeiro?.parcelas_financeiras,
      obs.financeiro?.parcelas,
      obs.pagamento?.parcelas_financeiras,
      obs.pagamento?.parcelas,
      obs.pix?.parcelas,
      pedido.parcelas_financeiras,
      pedido.parcelas_pagamento
    ];

    for(const candidato of candidatos){
      const lista = listaParcelasFinanceiras(candidato);
      if(lista.length) return lista;
    }

    return [];
  };

  const selecionarOpcaoPorTexto = (id, texto = "") => {
    const select = document.getElementById(id);
    if(!select) return;
    const chave = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
    const alvo = chave(texto);
    const option = Array.from(select.options).find((opt) => {
      return opt.value === texto || (alvo && (chave(opt.textContent) === alvo || chave(opt.value) === alvo));
    });
    if(option) select.value = option.value;
  };

  const aplicarStatusVisual = (status = "orcamento") => {
    const labels = {
      orcamento: "Or\u00e7amento",
      pre_reserva: "Pr\u00e9-reserva",
      aprovado: "Reservado",
      cancelado: "Cancelado"
    };
    document.querySelectorAll(".timeline-step").forEach((step) => {
      step.classList.toggle("active", step.dataset.status === status);
    });
    setTextValue("pedidoStatus", labels[status] || status);
    window.__PEDIDO_STATUS_ATUAL = status;
  };

  const renderizarParcelasSalvas = (parcelas = []) => {
    const tbody = document.getElementById("cronogramaParcelas");
    if(!tbody || !Array.isArray(parcelas) || !parcelas.length) return;
    const metodos = ["PIX", "Cartao", "Transferencia", "Boleto", "Dinheiro", "A combinar"];
    const statuses = ["Programado", "Pago", "Pendente", "Cancelado"];
    const normalizar = (value = "") => String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
    const normalizarMetodo = (value = "") => {
      const key = normalizar(value);
      if(key.includes("pix")) return "PIX";
      if(key.includes("cartao") || key.includes("credito")) return "Cartao";
      if(key.includes("boleto")) return "Boleto";
      if(key.includes("transferencia")) return "Transferencia";
      if(key.includes("dinheiro")) return "Dinheiro";
      return "A combinar";
    };
    const metodoLabel = (value = "") => ({
      PIX: "PIX",
      Cartao: "Cartão de crédito",
      Boleto: "Boleto",
      Transferencia: "Transferência",
      Dinheiro: "Dinheiro",
      "A combinar": "A combinar"
    })[normalizarMetodo(value)] || "A combinar";
    const metodoIcon = (value = "") => ({
      PIX: "qr-code",
      Cartao: "credit-card",
      Boleto: "barcode",
      Transferencia: "banknote",
      Dinheiro: "wallet",
      "A combinar": "circle-ellipsis"
    })[normalizarMetodo(value)] || "qr-code";
    const metodoClass = (value = "") => normalizarMetodo(value).toLowerCase().replace(/\s+/g, "-");

    tbody.innerHTML = parcelas.map((parcela, index) => {
      const data = dataParaISO(parcela.vencimento);
      const status = parcela.status || "Programado";
      const recebido = Number(parcela.recebido || parcela.valor_recebido || 0);
      const valor = Number(parcela.valor || 0);
      const metodo = normalizarMetodo(parcela.metodo || "PIX");
      const normalizado = normalizar(status);
      const pago = normalizado.includes("pago") || (valor > 0 && recebido >= valor);
      const venc = data ? new Date(`${data}T00:00:00`) : null;
      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);
      const atrasado = !pago && venc && !Number.isNaN(venc.getTime()) && venc < hoje;
      const statusKey = pago ? "paid" : atrasado ? "overdue" : "programmed";
      const statusLabel = pago ? "Pago" : atrasado ? "Atrasado" : "Em dia";
      return `
        <tr class="is-${statusKey}">
          <td>
            <strong class="pg-parcela-label">${parcela.tipo || `Parcela ${index + 1}`}</strong>
            <span class="pg-numero sr-only">${parcela.numero || index + 1}</span>
            <small class="pg-parcela-pos">${index + 1} de ${parcelas.length}</small>
          </td>
          <td><input class="el-input pg-vencimento" type="date" value="${data || ""}"></td>
          <td contenteditable="true" class="pg-valor">${valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
          <td>
            <span class="pg-status-badge ${statusKey}">${statusLabel}</span>
            <select class="pg-status sr-only">
              ${statuses.map((option) => `<option ${option === status || (option === "Pago" && pago) ? "selected" : ""}>${option}</option>`).join("")}
            </select>
          </td>
          <td>
            <select class="pg-metodo pagamento-metodo-select" aria-label="Forma de pagamento da parcela">
              ${metodos.map((option) => `<option value="${option}" ${option === metodo ? "selected" : ""}>${metodoLabel(option)}</option>`).join("")}
            </select>
            <span class="pg-metodo-text sr-only">${metodoLabel(metodo)}</span>
            <span class="pg-recebido sr-only">${Number(recebido).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
          </td>
          <td>
            <button type="button" class="pedido-cobranca-btn ${metodoClass(metodo)}" data-cobranca-parcela title="Cobrança via ${metodoLabel(metodo)}" aria-label="Cobrança via ${metodoLabel(metodo)}">
              <i data-lucide="${metodoIcon(metodo)}"></i>
            </button>
          </td>
          <td>
            <div class="pg-row-actions">
              <button type="button" class="pg-action-btn" data-pg-action="edit" title="Editar parcela" aria-label="Editar parcela"><i data-lucide="pencil"></i></button>
              <button type="button" class="pg-action-btn danger" data-pg-action="remove" title="Remover parcela" aria-label="Remover parcela"><i data-lucide="trash-2"></i></button>
              <button type="button" class="pg-action-btn muted" data-pg-action="more" title="Mais opções" aria-label="Mais opções"><i data-lucide="grip-vertical"></i></button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
    window.lucide?.createIcons?.();
  };

  function setupPedidoRealtime(pedidoId){
    if(!pedidoId || !supabase?.channel || !window.__CONTEXT?.empresa_id) return;
    if(window.__pedidoRealtimeId === pedidoId && window.__pedidoRealtimeChannel) return;

    if(window.__pedidoRealtimeChannel && supabase.removeChannel){
      supabase.removeChannel(window.__pedidoRealtimeChannel);
      window.__pedidoRealtimeChannel = null;
    }

    window.__pedidoRealtimeId = pedidoId;
    window.__pedidoRealtimeChannel = supabase
      .channel(`pedido-${pedidoId}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "separacoes_pedidos",
        filter: `id=eq.${pedidoId}`
      }, (payload) => {
        if(payload?.new?.empresa_id && String(payload.new.empresa_id) !== String(window.__CONTEXT.empresa_id)) return;
        carregarPedidoSalvoSeNecessario();
      })
      .subscribe();
  }

  // rascunho = pedido guardado pelo salvamento automático (mesmo formato da linha do banco): aplica na tela sem ler o banco
  async function carregarPedidoSalvoSeNecessario(rascunho = null){
    const pedidoId = window.__PEDIDO_ATUAL_ID;
    if(!rascunho && (!pedidoId || !supabase || !window.__CONTEXT?.empresa_id)) return;

    let pedido = rascunho, error = null;
    if(!rascunho) ({ data: pedido, error } = await supabase
      .from("separacoes_pedidos")
      .select("*")
      .eq("empresa_id", window.__CONTEXT.empresa_id)
      .eq("id", pedidoId)
      .single());

    if(error || !pedido){
      console.error("Erro ao carregar pedido salvo:", error);
      avisar("Nao foi possivel carregar os dados deste pedido.", "Editar pedido", "erro");
      return;
    }

    if(!rascunho && pedido.reducao_liberada_em && !['visualizar','imprimir'].includes(window.__PEDIDO_MODO_ABERTURA)){
      const assumido=await supabase.rpc('pedido_assumir_revisao',{p_pedido:pedido.id});
      if(assumido.error){avisar(assumido.error.message,'Editar pedido','erro');return;}
      pedido=assumido.data;
    }
    const observacoesPedido = pedido.observacoes && typeof pedido.observacoes === "object"
      ? pedido.observacoes
      : {};
    const parcelasFinanceiras = extrairParcelasFinanceiras(observacoesPedido, pedido);

    const anterior = window.__PEDIDO_DADOS_ATUAL || {};
    window.__PEDIDO_DADOS_ATUAL = rascunho
      ? { ...anterior, ...pedido, id: anterior.id, revisao: anterior.revisao, atualizado_em: anterior.atualizado_em, observacoes: observacoesPedido }
      : { ...pedido, observacoes: observacoesPedido };
    if(pedidoId) setupPedidoRealtime(pedidoId);
    if(pedido?.id && !rascunho) window.__pedidoMostrarUltimoEmail?.(pedido.id);
    aplicarBloqueioComercialSeparacao(pedido);

    setTextValue("orcamentoNumero", pedido.numero_pedido || "");
    setInputValue("clienteInput", pedido.cliente_nome || "");
    setInputValue("clienteIdHidden", pedido.cliente_id || "");
    setInputValue("telefoneInput", pedido.contato_cliente || "");
    const atualizarIdentidade=cliente=>document.getElementById('clienteInput')?.dispatchEvent(new CustomEvent('cliente-selecionado',{detail:cliente}));
    atualizarIdentidade({nome_razao:pedido.cliente_nome || 'Cliente',telefone:pedido.contato_cliente || ''});
    if(pedido.cliente_id){
      supabase.from('clientes_empresas').select('id,nome_razao,telefone,catalogo_logo_url,tags')
        .eq('empresa_id',window.__CONTEXT.empresa_id).eq('id',pedido.cliente_id).maybeSingle()
        .then(({data})=>{if(data && document.getElementById('clienteIdHidden')?.value===pedido.cliente_id)atualizarIdentidade(data);})
        .catch(()=>{});
    }
    selecionarOpcaoPorTexto("tipoEventoSelect", pedido.tipo_evento || "");
    setInputValue('observacoesEntrega', observacoesPedido.observacoes_entrega || '');
    setInputValue('observacoesColeta', observacoesPedido.observacoes_coleta || '');
    setInputValue('observacoesSeparacao', observacoesPedido.observacoes_separacao || '');
    setInputValue("localInput", pedido.local_nome || "");
    setInputValue("localIdHidden", pedido.local_id || "");
    setInputValue("dataEntrega", dataParaISO(pedido.data_entrega));
    setInputValue("dataEvento", dataParaISO(pedido.data_evento || pedido.data_hora));
    setInputValue("dataEventoFim", pedido.data_evento_fim ? dataParaISO(pedido.data_evento_fim) : "");
    window.__definirModoEvento?.(pedido.data_evento_fim ? "periodo" : "dia");
    window.__pedidoAplicarDiarias?.(observacoesPedido.diarias || null);
    setInputValue("dataColeta", dataParaISO(pedido.data_coleta));
    const horariosPedido = observacoesPedido.horarios_pedido || observacoesPedido.horarios || {};
    setInputValue(
      "horaEntrega",
      observacoesPedido.horario_entrega || horariosPedido.entrega || horaParaInput(pedido.data_entrega)
    );
    setInputValue(
      "horaColeta",
      observacoesPedido.horario_coleta || horariosPedido.coleta || horaParaInput(pedido.data_coleta)
    );
    setInputValue("pagamentoObservacaoFinanceira", typeof observacoesPedido.financeiro === "string" ? observacoesPedido.financeiro : "");
    if(observacoesPedido.local_html && document.getElementById("localObservacoes")){
      document.getElementById("localObservacoes").innerHTML = observacoesPedido.local_html;
    }
    if(observacoesPedido.local_tags_html && document.getElementById("localTagsInline")){
      document.getElementById("localTagsInline").innerHTML = observacoesPedido.local_tags_html;
    }
    if(pedido.local_id){
      const { data: localSalvo } = await supabase
        .from("locais_empresas")
        .select("id,nome_razao,endereco,numero_endereco,ponto_referencia,particularidades,midia_acesso,latitude,longitude,distancia_galpao_km,distancia_galpao_texto,google_place_id,tags")
        .eq("empresa_id", window.__CONTEXT.empresa_id)
        .eq("id", pedido.local_id)
        .maybeSingle();
      if(localSalvo){
        if(typeof window.__pedidoRenderizarLocalEvento === "function"){
          window.__pedidoRenderizarLocalEvento(localSalvo);
        }else{
          if(!observacoesPedido.local_html && document.getElementById("localObservacoes")){
            document.getElementById("localObservacoes").innerHTML = `
              ${localSalvo.endereco ? `<div style="margin-bottom:4px;"><strong>Endereço:</strong> <span>${localSalvo.endereco}${localSalvo.numero_endereco && !new RegExp(`(^|[^0-9])${String(localSalvo.numero_endereco).trim()}([^0-9]|$)`).test(localSalvo.endereco) ? ", " + localSalvo.numero_endereco : ""}</span></div>` : ""}
              ${localSalvo.ponto_referencia ? `<div style="margin-bottom:4px;"><strong>Referencia:</strong> <span>${localSalvo.ponto_referencia}</span></div>` : ""}
            `;
          }
          if(!observacoesPedido.local_tags_html && document.getElementById("localTagsInline")){
            const tags = getTagsOperacionaisLocal(localSalvo.tags || {});
            document.getElementById("localTagsInline").innerHTML = tags
              .map((tag) => `<span class="local-tag-real">${tag}</span>`)
              .join("");
          }
        }
      }
    }
    aplicarStatusVisual(pedido.status_comercial || "orcamento");
    if(document.getElementById("preReservaAte")) document.getElementById("preReservaAte").value = pedido.pre_reserva_ate || "";
    if(window.__pedidoAplicarPagamentoConfig){
      window.__pedidoAplicarExibicaoFinanceira?.(observacoesPedido.exibicao_financeiro);
      window.__pedidoAplicarPagamentoConfig(
        observacoesPedido.pagamento_config || {},
        parcelasFinanceiras
      );
    }else{
      renderizarParcelasSalvas(parcelasFinanceiras);
    }
    aplicarLogisticaSnapshot(observacoesPedido.logistica_snapshot || null);
    restaurarLogisticaManual(observacoesPedido.logistica_manual);
    // Congelamento (16/12/2026): a partir de Pré-reserva/Reservado o pedido usa os preços e as regras de frete e montagem
    // gravados nele (observacoes.itens_comerciais / regras_logistica). Orçamento acompanha a tabela do ano do evento.
    const congelado = String(pedido.status_comercial || "orcamento") !== "orcamento";
    window.__pedidoCongelado = congelado;
    window.__regrasLogisticaCongeladas = congelado && observacoesPedido.regras_logistica && typeof observacoesPedido.regras_logistica === "object" ? observacoesPedido.regras_logistica : null;
    const rl = window.__regrasLogisticaCongeladas;
    if(rl && Number.isFinite(Number(rl.abs_frete))) window.__ABS_FRETE_PERCENT = Number(rl.abs_frete);
    if(rl && Number.isFinite(Number(rl.abs_montagem))) window.__ABS_MONTAGEM_PERCENT = Number(rl.abs_montagem);

    const { data: itens, error: itensError } = rascunho ? { data: [], error: null } : await supabase
      .from("separacoes_itens")
      .select("*, itens:item_id(id,codigo,produto,descricao_total,foto_url,valor_locacao,valor_reposicao,volume_cubico)")
      .eq("empresa_id", window.__CONTEXT.empresa_id)
      .eq("separacao_pedido_id", pedidoId)
      .order("created_at", { ascending: true });

    if(itensError){
      console.error("Erro ao carregar itens do pedido:", itensError);
      avisar("Pedido carregado, mas os itens nao foram encontrados.", "Itens do pedido", "aviso");
    }else{
      const observacoesItens = Array.isArray(observacoesPedido.itens_operacionais)
        ? observacoesPedido.itens_operacionais
        : [];
      const itensOrigem = itens?.length ? itens : (observacoesPedido.itens_comerciais || []);
      // separacoes_itens não guarda preço: vale o combinado no pedido (itens_comerciais), nunca o preço de hoje do cadastro
      const combinado = new Map((observacoesPedido.itens_comerciais || []).map((i) => [String(i.item_id), i]));
      const itensTela = itensOrigem.map((item, index) => ({
        item_id: item.item_id,
        codigo_item: item.codigo_item || item.itens?.codigo || "",
        item_nome: item.item_nome || item.itens?.descricao_total || item.itens?.produto || "Item",
        foto_url: item.foto_url || item.itens?.foto_url || "",
        quantidade_solicitada: item.quantidade_solicitada || 1,
        valor_locacao: item.valor_locacao ?? combinado.get(String(item.item_id))?.valor_locacao ?? item.itens?.valor_locacao ?? 0,
        valor_reposicao: item.valor_reposicao ?? combinado.get(String(item.item_id))?.valor_reposicao ?? item.itens?.valor_reposicao ?? 0,
        volume_cubico: item.volume_cubico ?? item.itens?.volume_cubico ?? 0,
        observacao_operacional: encontrarObservacaoItem(observacoesItens, item, index)
      }));
      window.__restaurarItensPedido?.(itensTela);
      // Orçamento acompanha a tabela: ao abrir, as linhas pegam o preço de hoje da tabela do ano do evento.
      if(!congelado && !rascunho) await window.__pedidoRepricarTabela?.().catch((e) => console.warn("Preços do orçamento:", e));
    }

    document.getElementById("tipoEventoSelect")?.dispatchEvent(new Event("change"));
    document.getElementById("localInput")?.dispatchEvent(new Event("change", { bubbles: true }));
    window.atualizarResumoGlobal?.();
    await window.__pedidoContratoRecarregar?.();
    window.__ocultarAutocompleteClientePedido?.();

    if(["visualizar", "imprimir"].includes(window.__PEDIDO_MODO_ABERTURA)){
      setTimeout(() => window.imprimirPedido?.(), 350);
    }
  }

  function getTagsOperacionaisLocal(tags){
    const observacoes = Array.isArray(tags?.observacoes) ? tags.observacoes.filter(Boolean) : [];
    const normalizar = (value) => String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    const entradas = [
      ...Object.entries(tags || {}).filter(([, value]) => value === true).map(([key]) => key),
      ...Object.values(tags || {}).filter((value) => typeof value === "string")
    ].map(normalizar);
    const tem = (...nomes) => nomes.some((nome) => entradas.some((entrada) => entrada.includes(normalizar(nome))));
    const inferidas = [
      tem("baldeacao", "baldeacao necessaria") ? "Necessita Baldeação" : "",
      tem("escada") ? "Tem escadas" : "",
      tem("elevador") ? "Tem Elevador" : "",
      tem("caminhao perto", "caminhao_proximo", "caminhao proximo") ? "Caminhão para perto" : ""
    ].filter(Boolean);
    return [...new Set([...observacoes, ...inferidas])];
  }

  function addDaysISO(dateValue, days) {
    if (!dateValue) return null;
    const [year, month, day] = String(dateValue).slice(0, 10).split("-").map(Number);
    if (!year || !month || !day) return null;
    const date = new Date(year, month - 1, day);
    date.setDate(date.getDate() + Number(days || 0));
    return date.toISOString().slice(0, 10);
  }


  // O cronograma é abastecido pelo pedido (out/2026): o próprio banco cria/atualiza as etapas ao salvar
  // (gatilho operacao_pedido_sincronizar → operacao_sincronizar_pedido, conforme o status escolhido em
  // Parâmetros, e já preenche a escala automática). Não depende mais do servidor da Vercel.
  async function sincronizarCronogramaDoPedido(pedidoId) {
    return pedidoId ? { sucesso: true } : null;
  }

  function montarPayloadPedido({ numeroPedido, clienteNome, clienteId, localId, localNome, dataEvento, dataEventoFim, dataEntrega, dataColeta, valorTotal, statusComercial, preReservaAte, observacoesAtuais, horaEntrega, horaColeta }){
    return {
      empresa_id: window.__CONTEXT.empresa_id,
      numero_pedido: numeroPedido,
      cliente_id: clienteId || null,
      cliente_nome: clienteNome,
      contato_cliente: document.getElementById("telefoneInput")?.value?.trim() || "",
      tipo_evento: document.getElementById("tipoEventoSelect")?.selectedOptions?.[0]?.textContent?.trim() || "",
      local_id: localId || null,
      local_nome: localNome,
      data_evento: dataEvento,
      data_evento_fim: dataEventoFim,
      data_entrega: dataEntrega,
      data_coleta: dataColeta,
      data_hora: dataEvento ? `${dataEvento}T12:00:00` : null,
      // O banco recebe a base do pedido; os abatimentos são gravados separadamente na configuração.
      valor_total: Number.isFinite(window.__TOTAL_PEDIDO) ? window.__TOTAL_PEDIDO : valorTotal,
      status_comercial: statusComercial,
      pre_reserva_ate: preReservaAte || null,
      // pedido extra: o banco numera ("1/2") e copia cliente, local, evento e coleta do principal
      pedido_origem_id: window.__pedidoExtra?.principalId || null,
      observacoes: {
        ...observacoesAtuais,
        projeto_comercial: window.__pedidoProjetoComercial || observacoesAtuais.projeto_comercial || null,
        // equipe do Cadastro de Clientes que a pessoa representa neste pedido (pedido.equipe.mjs)
        ...(window.__pedidoEquipe ? window.__pedidoEquipe() : {}),
        // clientes finais (quem contrata; o contrato sai no nome deles) — pedido.clientes-finais.mjs
        clientes_finais: window.__pedidoClientesFinais ? window.__pedidoClientesFinais() : (observacoesAtuais.clientes_finais || []),
        tem_contrato: window.__pedidoTemContrato ? window.__pedidoTemContrato() : (observacoesAtuais.tem_contrato !== false),
        // BV dividido / negociado neste pedido (pedido.bv.mjs); undefined = a tela não carregou, mantém o gravado
        bv: window.__pedidoBV?.() === undefined ? (observacoesAtuais.bv ?? null) : window.__pedidoBV(),
        observacoes_entrega: document.getElementById('observacoesEntrega')?.value.trim() || '',
        observacoes_coleta: document.getElementById('observacoesColeta')?.value.trim() || '',
        observacoes_separacao: document.getElementById('observacoesSeparacao')?.value.trim() || '',
        financeiro: document.getElementById("pagamentoObservacaoFinanceira")?.value || "",
        diarias: window.__pedidoDiariasInfo ? window.__pedidoDiariasInfo() : (observacoesAtuais.diarias || null),
        parcelas_financeiras: coletarParcelasFinanceiras(),
        pagamento_config: window.__pedidoColetarPagamentoConfig?.() || null,
        exibicao_financeiro: window.__pedidoColetarExibicaoFinanceira?.() || observacoesAtuais.exibicao_financeiro || null,
        itens_operacionais: coletarObservacoesItensOperacionais(),
        itens_comerciais: coletarItensParaReserva(),
        logistica_snapshot: coletarLogisticaSnapshot(),
        // regras usadas no frete/montagem (vira a "foto" quando o pedido sai do orçamento; congelado = mantém a gravada)
        regras_logistica: window.__regrasLogisticaCongeladas || (window.__regrasLogisticaAtuais ? { ...(observacoesAtuais.regras_logistica || {}), ...window.__regrasLogisticaAtuais, em: new Date().toISOString() } : (observacoesAtuais.regras_logistica || null)),
        empresa_snapshot: statusComercial === "orcamento" ? null : (observacoesAtuais.empresa_snapshot || window.__empresaDocumento || null),
        logistica_manual: window.__PEDIDO_LOGISTICA_MANUAL || {},
        valores: window.__PEDIDO_VALORES || observacoesAtuais.valores || null,
        cancelamento: window.__PEDIDO_CANCELAMENTO || ((window.__PEDIDO_STATUS_ATUAL || "") === "cancelado" ? observacoesAtuais.cancelamento || null : null),
        local_html: document.getElementById("localObservacoes")?.innerHTML || "",
        local_tags_html: document.getElementById("localTagsInline")?.innerHTML || "",
        horario_entrega: horaEntrega,
        horario_coleta: horaColeta,
        horarios_pedido: {
          entrega: horaEntrega,
          coleta: horaColeta
        },
        origem: "pedido"
      },
      atualizado_em: new Date().toISOString()
    };
  }

  /* Salvamento automático (out/2026, pedido do usuário: "o pedido precisa ter salvamento automático, pra pessoa nunca
     perder o que ela fez"). O Salvar exige o pedido completo (dados, financeiro distribuído), então a cada alteração a
     tela guarda um RASCUNHO no navegador (no mesmo formato de um pedido salvo) e, ao abrir de novo o mesmo pedido (ou
     um pedido novo), oferece recuperar. O rascunho some ao salvar ou ao recusar a recuperação. */
  const RASCUNHO_PREFIXO = "pedido_rascunho:";
  const chaveRascunho = (id = window.__PEDIDO_ATUAL_ID) => `${RASCUNHO_PREFIXO}${window.__CONTEXT?.empresa_id || "?"}:${id || (window.__pedidoExtra ? "extra-" + window.__pedidoExtra.principalId : "novo")}`;
  function montarRascunho(){
    const statusComercial = statusComercialAtual();
    const eventoEmPeriodo = document.querySelector(".evento-fim-item") && !document.querySelector(".evento-fim-item").hidden;
    const v = (id) => document.getElementById(id)?.value || "";
    const observacoesAtuais = window.__PEDIDO_DADOS_ATUAL?.observacoes && typeof window.__PEDIDO_DADOS_ATUAL.observacoes === "object" ? { ...window.__PEDIDO_DADOS_ATUAL.observacoes } : {};
    const pedido = montarPayloadPedido({
      numeroPedido: document.getElementById("orcamentoNumero")?.textContent?.trim() || "",
      clienteNome: v("clienteInput").trim(), clienteId: v("clienteIdHidden") || null, localId: v("localIdHidden") || null, localNome: v("localInput").trim(),
      dataEvento: v("dataEvento") || null, dataEventoFim: eventoEmPeriodo ? (v("dataEventoFim") || null) : null,
      dataEntrega: v("dataEntrega") || null, dataColeta: v("dataColeta") || null,
      valorTotal: moedaParaNumero(document.getElementById("resumoTotalGeral")?.textContent), statusComercial,
      preReservaAte: statusComercial === "pre_reserva" ? v("preReservaAte") : "", observacoesAtuais,
      horaEntrega: v("horaEntrega"), horaColeta: v("horaColeta")
    });
    delete pedido.atualizado_em;
    return pedido;
  }
  // só guarda depois de uma alteração de verdade (digitar/escolher, ou o catálogo mexer no projeto): o recálculo do frete
  // e das parcelas ao abrir não pode virar "alterações não salvas".
  let rascunhoBase = "", rascunhoLigado = false, rascunhoTimer = null, houveEdicao = false;
  window.__pedidoHouveEdicao = () => { houveEdicao = true; agendarRascunho(); };
  function assinaturaRascunho(){ try{ return JSON.stringify(montarRascunho()); }catch{ return ""; } }
  function marcarPedidoComoSalvo(){
    rascunhoBase = assinaturaRascunho(); houveEdicao = false;
    try{ localStorage.removeItem(chaveRascunho()); localStorage.removeItem(chaveRascunho(null)); }catch{}
  }
  function gravarRascunho(){
    if(!rascunhoLigado || !houveEdicao) return;
    if(["visualizar", "imprimir"].includes(window.__PEDIDO_MODO_ABERTURA)) return;
    const atual = assinaturaRascunho();
    if(!atual) return;
    try{
      if(atual === rascunhoBase){ localStorage.removeItem(chaveRascunho()); return; }
      localStorage.setItem(chaveRascunho(), JSON.stringify({ salvo_em: new Date().toISOString(), pedido: JSON.parse(atual) }));
    }catch{}
  }
  window.__pedidoGravarRascunho = gravarRascunho;
  function agendarRascunho(event){ if(event?.isTrusted) houveEdicao = true; clearTimeout(rascunhoTimer); rascunhoTimer = setTimeout(gravarRascunho, 1200); }
  async function iniciarRascunho(){
    let guardado = null;
    try{ guardado = JSON.parse(localStorage.getItem(chaveRascunho()) || "null"); }catch{}
    const salvoNoBanco = window.__PEDIDO_DADOS_ATUAL?.atualizado_em || window.__PEDIDO_DADOS_ATUAL?.updated_at || "";
    if(!houveEdicao)rascunhoBase = assinaturaRascunho();
    if(!houveEdicao && guardado?.pedido && (!salvoNoBanco || String(guardado.salvo_em) > String(salvoNoBanco)) && JSON.stringify(guardado.pedido) !== rascunhoBase){
      const quando = new Date(guardado.salvo_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
      const texto = `Encontramos alterações deste pedido que não foram salvas (${quando}). Quer recuperar o que você estava fazendo?`;
      const sim = window.confirmarGlobal ? await window.confirmarGlobal(texto, "Recuperar alterações") : window.confirm(texto);
      if(sim){
        if(guardado.pedido.observacoes?.projeto_comercial) window.__pedidoProjetoComercial = guardado.pedido.observacoes.projeto_comercial;
        await carregarPedidoSalvoSeNecessario(guardado.pedido);
        if(!window.__PEDIDO_ATUAL_ID) await window.__pedidoIrPara?.("dados");
        houveEdicao = true;
        avisar("Alterações recuperadas. Lembre de salvar o pedido.", "Pedido", "sucesso");
      }else{
        try{ localStorage.removeItem(chaveRascunho()); }catch{}
      }
    }
    rascunhoLigado = true;
    setInterval(gravarRascunho, 5000); // pega o que muda por código (itens do catálogo, parcelas, frete)
    window.addEventListener("pagehide", gravarRascunho);
    document.addEventListener("visibilitychange", () => { if(document.visibilityState === "hidden") gravarRascunho(); });
  }

  // Devolve true quando gravou. opts.silencioso: sem o aviso de sucesso (o cancelamento mostra o próprio aviso).
  let salvamentoComercialEmCurso;
  function salvarPedidoOperacional(opts = {}){
    if(salvamentoComercialEmCurso)return salvamentoComercialEmCurso;
    window.__comercialOperacaoAtual=window.ComercialProdutividade?.uuid?.() || String(Date.now())+'-'+Math.random().toString(36).slice(2);
    salvamentoComercialEmCurso=salvarPedidoOperacionalInterno(opts).finally(()=>{
      window.__comercialOperacaoAtual=null;salvamentoComercialEmCurso=null;
    });
    return salvamentoComercialEmCurso;
  }
  async function salvarPedidoOperacionalInterno(opts = {}){
    await window.__pedidoStatusPendente?.catch?.(() => null); // troca de situação ainda em andamento (confere o contrato)
    const erroObservacaoManual = validarObservacoesLogisticaManual();
    if (erroObservacaoManual) {
      avisar(erroObservacaoManual, 'Ajuste manual', 'aviso');
      return;
    }
    if(!supabase || !window.__CONTEXT?.empresa_id){
      avisar("Sessão ou empresa não encontrada para salvar o pedido.", "Salvar pedido", "erro");
      return;
    }

    const statusComercial = statusComercialAtual();
    // Nov/2026 (teste do usuário final, item 2): sem a distância o frete sai R$ 0,00. Para reservar, o frete precisa
    // estar calculado ou ajustado à mão (com observação), por exemplo quando o cliente retira no galpão.
    if(["pre_reserva", "aprovado", "finalizado", "enviado"].includes(statusComercial)){
      const itensFrete = [...document.querySelectorAll('tr.item-row[data-item-id]')]
        .map(tr => ({ nome: tr.querySelector('.nome-item')?.textContent, volume: tr.dataset.volume }));
      const temItens = itensFrete.length > 0;
      const freteManual = window.__PEDIDO_LOGISTICA_MANUAL?.frete != null;
      const erroCubagem = pendenciaCubagemFrete(itensFrete, freteManual);
      if(erroCubagem){
        avisar(erroCubagem, 'Volume para o frete', 'aviso');
        window.__pedidoIrPara?.('financeiro');return;
      }
      if(temItens && !freteManual && !(Number(window.kmPedido || 0) > 0)){
        avisar("O frete não foi calculado porque a distância do local é desconhecida. No card Frete, clique em \"Distância\" e informe os km, ou use \"Ajustar\" se o frete for outro valor.", "Frete não calculado", "aviso");
        window.__pedidoIrPara?.("financeiro");
        return;
      }
    }
    if(["aprovado", "finalizado", "enviado"].includes(statusComercial)){
      await window.__pedidoContratoInitPromise?.catch?.(() => null);
      if(window.__pedidoTemContrato?.() !== false && typeof window.__pedidoContratoPodeSalvarStatus === "function"){
        const contratoOk = await window.__pedidoContratoPodeSalvarStatus(statusComercial);
        if(!contratoOk) return;
      }
    }

    // Pré-reserva precisa de validade (out/2026); o banco também confere.
    const campoPreReserva = document.getElementById("preReservaAte");
    const preReservaAte = statusComercial === "pre_reserva" ? (campoPreReserva?.value || "") : "";
    if(statusComercial === "pre_reserva"){
      const hoje = new Date().toLocaleDateString("sv-SE");
      const anterior = window.__PEDIDO_DADOS_ATUAL?.pre_reserva_ate || "";
      if(!preReservaAte || (preReservaAte < hoje && preReservaAte !== anterior)){
        avisar(!preReservaAte ? "Informe até quando vale a pré-reserva (campo \"até\" ao lado do status)." : "A validade da pré-reserva não pode ser uma data que já passou.", "Pré-reserva", "aviso");
        campoPreReserva?.focus();
        try{ campoPreReserva?.showPicker?.(); }catch{}
        return;
      }
    }

    // Dados obrigatórios (cliente, local, datas de entrega/evento/coleta em ordem) — ver validarDados em pedido.entrada.mjs.
    // Ao salvar, todos os dados são obrigatórios (menos as observações) e a programação de pagamento não pode ter pendência.
    const erroDados = window.__pedidoValidarDados?.({ completo: true });
    if(erroDados){
      if(typeof window.__pedidoIrPara === "function") await window.__pedidoIrPara("dados");
      window.__pedidoValidarDados?.({ completo: true }); // marca o campo de novo, já na tela dos dados
      avisar(erroDados, "Dados do pedido", "aviso");
      return;
    }
    const erroClientesFinais = window.__pedidoValidarClientesFinais?.({ exigir: ["aprovado", "finalizado", "enviado"].includes(statusComercialAtual()) });
    if(erroClientesFinais){
      if(typeof window.__pedidoIrPara === "function") await window.__pedidoIrPara("contrato");
      window.__pedidoValidarClientesFinais?.({ exigir: ["aprovado", "finalizado", "enviado"].includes(statusComercialAtual()) });
      avisar(erroClientesFinais, "Contrato", "aviso");
      return;
    }
    const erroEquipe = window.__pedidoValidarEquipe?.();
    if(erroEquipe){
      if(typeof window.__pedidoIrPara === "function") await window.__pedidoIrPara("dados");
      window.__pedidoValidarEquipe?.();
      avisar(erroEquipe, "Dados do pedido", "aviso");
      return;
    }
    // Pedido cancelado não precisa da data dos serviços nem do financeiro distribuído (não vai acontecer).
    const cancelando = statusComercialAtual() === "cancelado";
    if(!cancelando){
      try { await window.__pedidoGarantirPrecosEvento?.(); }
      catch(error){ avisar(error.message, 'Tabela de preços', 'aviso'); return; }
    }
    const servicoSemData = cancelando ? null : (window.__pedidoProjetoComercial?.dados?.servicos || []).find((s) => s.etapa && (!s.data || !s.hora));
    if(servicoSemData){
      if(typeof window.__pedidoIrPara === "function") await window.__pedidoIrPara("lista");
      avisar(`Informe a data e o horário do serviço "${servicoSemData.nome}": ele entra no cronograma.`, "Serviços adicionais", "aviso");
      return;
    }
    const erroBv = cancelando ? null : window.__pedidoValidarBV?.();
    if(erroBv){
      if(typeof window.__pedidoIrPara === "function") await window.__pedidoIrPara("financeiro");
      avisar(erroBv, "Comissão do decorador (BV)", "aviso");
      return;
    }
    const erroFinanceiro = cancelando ? null : window.__pedidoPendenciaFinanceiro?.();
    if(erroFinanceiro){
      if(typeof window.__pedidoIrPara === "function") await window.__pedidoIrPara("financeiro");
      avisar(erroFinanceiro, "Financeiro e pagamentos", "aviso");
      return;
    }
    // valor mínimo por distância (Parâmetros › Comercial): abaixo dele pede confirmação para reservar (dez/2026)
    if(!cancelando && !opts.silencioso && window.__pedidoMinimoKm && !(await window.__pedidoMinimoKm.conferirAoSalvar(statusComercial))){
      if(typeof window.__pedidoIrPara === "function") await window.__pedidoIrPara("financeiro");
      return;
    }

    let numeroPedido = document.getElementById("orcamentoNumero")?.textContent?.trim() || "";
    const clienteNome = document.getElementById("clienteInput")?.value?.trim() || "Cliente nao informado";
    const clienteId = document.getElementById("clienteIdHidden")?.value || null;
    const localId = document.getElementById("localIdHidden")?.value || null;
    const localNome = document.getElementById("localInput")?.value?.trim() || "";
    const dataEvento = document.getElementById("dataEvento")?.value || null;
    // Evento de mais de um dia: o fim só vale no modo "Vários dias" (out/2026).
    const eventoEmPeriodo = document.querySelector(".evento-fim-item") && !document.querySelector(".evento-fim-item").hidden;
    const dataEventoFim = eventoEmPeriodo ? (document.getElementById("dataEventoFim")?.value || null) : null;
    if(dataEventoFim && (!dataEvento || dataEventoFim <= dataEvento)){
      avisar("O último dia do evento precisa ser depois do primeiro.", "Data do evento", "aviso");
      return;
    }
    const dataEntrega = document.getElementById("dataEntrega")?.value || null;
    const dataColeta = document.getElementById("dataColeta")?.value || null;
    const horaEntrega = document.getElementById("horaEntrega")?.value || "";
    const horaColeta = document.getElementById("horaColeta")?.value || "";
    const valorTotal = moedaParaNumero(document.getElementById("resumoTotalGeral")?.textContent);
    const deveReservar = ["pre_reserva", "aprovado", "enviado", "finalizado"].includes(statusComercial);
    const itensReserva = deveReservar ? coletarItensParaReserva() : [];

    if(deveReservar && !itensReserva.length){
      avisar("Adicione itens cadastrados antes de criar uma reserva.", "Reserva sem itens", "aviso");
      return;
    }

    const observacoesAtuais = window.__PEDIDO_DADOS_ATUAL?.observacoes
      && typeof window.__PEDIDO_DADOS_ATUAL.observacoes === "object"
      ? { ...window.__PEDIDO_DADOS_ATUAL.observacoes }
      : {};

    const payloadPedido = montarPayloadPedido({ numeroPedido, clienteNome, clienteId, localId, localNome, dataEvento, dataEventoFim, dataEntrega, dataColeta, valorTotal, statusComercial, preReservaAte, observacoesAtuais, horaEntrega, horaColeta });

    let pedidoId = window.__PEDIDO_ATUAL_ID || null;
    let result;

    if(!pedidoId){
      numeroPedido = await obterProximoNumeroPedido();
      payloadPedido.numero_pedido = numeroPedido;
      setTextValue("orcamentoNumero", numeroPedido);
    }
    const gravar = () => supabase.rpc(opts.evidenciaHelena ? "pedido_salvar_revisao_helena" : "pedido_salvar_integrado", {
      p_id: pedidoId, p_pedido: payloadPedido, p_itens: itensReserva,
      p_revisao: pedidoId ? (window.__PEDIDO_DADOS_ATUAL?.revisao ?? 0) : null,
      ...(opts.evidenciaHelena ? {p_evidencia:opts.evidenciaHelena} : {})
    });
    result = await gravar();
    if(!pedidoId && result.error?.code === "23505"){
      payloadPedido.numero_pedido = await obterProximoNumeroPedido();
      setTextValue("orcamentoNumero", payloadPedido.numero_pedido);
      result = await gravar();
    }
    if(result.error){
      console.error("Erro ao salvar pedido:", result.error);
      const mensagemErro = /pre_reserva_com_data/.test(result.error.message || "") ? "Informe até quando vale a pré-reserva." : result.error.message;
      avisar(mensagemErro || "Nao foi possivel salvar o pedido.", "Salvar pedido", "erro");
      return;
    }

    if(opts.evidenciaHelena)opts.helenaResultado=result.data;
    const eraNovo = !window.__PEDIDO_ATUAL_ID;
    pedidoId = result.data?.id || pedidoId;
    window.__PEDIDO_ATUAL_ID = pedidoId;
    // Projeto do catálogo virou pedido: marca o projeto e troca o endereço (recarregar abre o pedido, não o projeto).
    const projetoCatalogoId = payloadPedido.observacoes?.projeto_catalogo_id;
    if(projetoCatalogoId && eraNovo){
      const { error: statusError } = await supabase.rpc("projeto_atualizar_status", {
        p_empresa_id: window.__CONTEXT.empresa_id, p_id: projetoCatalogoId, p_status: "convertido"
      });
      if(statusError) console.error("Erro ao marcar o projeto do catálogo como convertido:", statusError);
      history.replaceState(null, "", `pedido.html?pedido=${encodeURIComponent(pedidoId)}&modo=editar`);
    }
    // pedido extra novo: o número ("1/2") vem do banco
    if(eraNovo && window.__pedidoExtra){
      const { data: salvo } = await supabase.from("separacoes_pedidos").select("numero_pedido").eq("id", pedidoId).maybeSingle();
      if(salvo?.numero_pedido){ payloadPedido.numero_pedido = salvo.numero_pedido; setTextValue("orcamentoNumero", salvo.numero_pedido); }
      payloadPedido.pedido_origem_id = window.__pedidoExtra.principalId;
      history.replaceState(null, "", `pedido.html?pedido=${encodeURIComponent(pedidoId)}&modo=editar`);
    }
    setupPedidoRealtime(pedidoId);
    if(eraNovo) window.__pedidoTravar?.("pedido", pedidoId); // travarPedido fica em outro escopo deste arquivo
    window.__PEDIDO_DADOS_ATUAL = {
      ...(window.__PEDIDO_DADOS_ATUAL || {}),
      id: pedidoId,
      ...payloadPedido
    };

    window.__PEDIDO_DADOS_ATUAL.revisao = result.data?.revisao ?? 0;
    await window.__pedidoAtualizarSaldoCliente?.();
    window.__PEDIDO_DADOS_ATUAL.reducao_liberada_em = null;
    aplicarBloqueioComercialSeparacao(window.__PEDIDO_DADOS_ATUAL);
    const cronograma = await sincronizarCronogramaDoPedido(pedidoId);
    await window.__pedidoContratoInitPromise;

    if(window.__pedidoTemContrato?.() === false){ /* pedido sem contrato: nada a gravar */ }
    else if(["aprovado", "finalizado", "enviado"].includes(statusComercial)){
      const contratoSalvo = typeof window.__pedidoSalvarContratoFinal === "function"
        ? await window.__pedidoSalvarContratoFinal(pedidoId, statusComercial)
        : false;
      if(!contratoSalvo){
        avisar("Pedido salvo, mas o contrato final não foi gravado. Revise o modelo padrão e tente salvar novamente.", "Contrato", "aviso");
        return;
      }
    }else if(await window.__pedidoSalvarContratoRascunho?.(pedidoId) === false){
      avisar("Pedido salvo, mas o contrato não foi gravado. Revise o texto e tente salvar novamente.", "Contrato", "aviso");
      return;
    }

    marcarPedidoComoSalvo();
    await perguntarEmailPedido(pedidoId);
    if(opts.silencioso) return true;
    avisar(
      (deveReservar
        ? "Pedido salvo e disponibilidade atualizada."
        : "Orçamento salvo sem reservar estoque.")
        + (cronograma?.noCronograma ? " Cronograma atualizado." : cronograma?.removidas ? " Etapas retiradas do cronograma." : ""),
      "Salvar pedido",
      "sucesso"
    );
    return true;
  }

  // E-mail para o cliente (16/12/2026): depois de salvar, pergunta se manda o e-mail de confirmação (modelo da situação,
  // com o que mudou desde o último e-mail). Configuração em Gestão › Integrações › E-mail e Parâmetros › Comercial.
  async function perguntarEmailPedido(pedidoId){
    const empresaId = window.__CONTEXT?.empresa_id;
    if(!pedidoId || !empresaId ) return;
    try{
      const chamar = async (action, extra) => {
        const { data, error } = await supabase.functions.invoke("email-envio", { body: { action, empresa_id: empresaId, pedido_id: pedidoId, ...extra } });
        if(error){ let m = error.message; try{ const j = await error.context?.json?.(); if(j?.error) m = j.error; }catch(_){} throw new Error(m); }
        if(data?.error) throw new Error(data.error);
        return data;
      };
      const previa = await chamar("previa");
      if(!previa?.enviar) return;
      const NOMES = { criado: "Pedido criado", pre_reserva: "Pré-reserva", reservado: "Pedido reservado", alterado: "Pedido alterado", cancelado: "Pedido cancelado" };
      const linhas = [`Para: ${previa.cliente ? previa.cliente + " · " : ""}${previa.para}`, `Assunto: ${previa.assunto}`];
      if((previa.alteracoes || []).length) linhas.push("", "O que mudou desde o último e-mail:", ...previa.alteracoes.slice(0, 12).map((x) => "• " + x), ...(previa.alteracoes.length > 12 ? [`• e mais ${previa.alteracoes.length - 12}`] : []));
      if(previa.verificado === false) linhas.push("", "Atenção: o domínio do e-mail ainda não foi confirmado em Gestão › Integrações › E-mail; o envio pode não chegar ao cliente.");
      const pergunta = window.confirmarGlobal?.(linhas.join("\n"), `Deseja enviar um e-mail de confirmação? (${NOMES[previa.tipo] || "Pedido"})`, { tipo: "info", confirmarTexto: "Enviar e-mail", cancelarTexto: "Não enviar" });
      setTimeout(() => { const p = document.querySelector(".el-alert-confirm #el-confirm-message"); if(p) p.style.whiteSpace = "pre-line"; }, 0);
      if(!(await pergunta)) return;
      const r = await chamar("enviar");
      avisar(`E-mail enviado para ${r.para}.`, "E-mail", "sucesso");
      window.__pedidoMostrarUltimoEmail?.(pedidoId);
    }catch(e){
      avisar("Pedido salvo, mas o e-mail não foi enviado: " + (e?.message || e), "E-mail", "aviso");
    }
  }

  // "Último e-mail" ao lado do número do pedido, na barra de cima.
  window.__pedidoMostrarUltimoEmail = async (pedidoId) => {
    const empresaId = window.__CONTEXT?.empresa_id;
    if(!pedidoId || !empresaId) return;
    let data = null; try{ ({ data } = await supabase.rpc("pedido_email_ultimo", { p_empresa: empresaId, p_pedido: pedidoId })); }catch(_){}
    const numero = document.querySelector(".comercial-trilha .ct-numero");
    if(!numero || !data) return;
    let el = numero.parentElement.querySelector(".ct-email");
    if(!el){ el = document.createElement("span"); el.className = "ct-email"; numero.after(el); }
    const quando = new Date(data.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    el.textContent = (data.status === "erro" ? "✉ falhou " : "✉ ") + quando;
    el.title = `Último e-mail ao cliente: ${quando} · ${data.para}${data.por ? " · enviado por " + data.por : ""}${data.status === "erro" ? " (não foi entregue)" : ""}`;
    el.classList.toggle("is-erro", data.status === "erro");
  };

  window.__salvarPedidoOperacional = salvarPedidoOperacional;
  iniciarRevisaoHelena({salvar:salvarPedidoOperacional,estaSalvando:()=>Boolean(salvamentoComercialEmCurso)});

  function isCampoDigitavel(target){
    const tag = target?.tagName?.toLowerCase();
    return target?.isContentEditable || ["input", "textarea", "select"].includes(tag);
  }

  function setupAtalhosPedido(){
    const atalhos = {
      // F2 e F4 ficaram para o Catálogo e a pesquisa (pedido.entrada.mjs, out/2026).
      // F3 saiu (23/out/2026, pedido do usuário): adicionar componente só pelo botão "+ Componente".
      F8: { id: "addPersonalizacaoBtn", label: "Adicionar personalizacao" },
      F9: { id: "addServicoBtn", label: "Adicionar servico" }
    };

    Object.entries(atalhos).forEach(([key, config]) => {
      const button = document.getElementById(config.id);
      if(button && !button.dataset.shortcutBound){
        button.dataset.shortcutBound = "1";
        button.title = `${config.label} (${key})`;
        button.setAttribute("aria-keyshortcuts", key);
      }
    });

    if(window.__pedidoAtalhosHandler){
      document.removeEventListener("keydown", window.__pedidoAtalhosHandler);
    }

    window.__pedidoAtalhosHandler = function(event){
      const config = atalhos[event.key];
      if(!config || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if(isCampoDigitavel(event.target)) return;

      const button = document.getElementById(config.id);
      if(!button) return;

      event.preventDefault();
      button.click();
    };

    document.addEventListener("keydown", window.__pedidoAtalhosHandler);
  }

  document.getElementById("btnVoltarCentralPedidos")?.addEventListener("click",async()=>{if(await window.appBeforeLeave?.()!==false)abrirCentral();});

  document.getElementById("btnSalvarPedido")?.addEventListener("click", salvarPedidoOperacional);

  document.getElementById("btnDuplicarPedido")?.addEventListener("click", () => {
    avisar("Duplicacao preparada para reaproveitar os dados do pedido atual.", "Duplicar pedido", "info");
  });

  document.getElementById("btnHistoricoPedido")?.addEventListener("click", () => {
    window.__pedidoIrPara?.('historico');
  });

  document.getElementById("btnAddDropItem")?.addEventListener("click", () => {
    document.getElementById("addItemBtn")?.click();
  });

  setupAtalhosPedido();

  const converterContrato = () => {
    document.querySelector(".contrato")?.scrollIntoView({ behavior: "smooth", block: "start" });
    avisar("Contrato exibido para revisao.", "Contrato", "sucesso");
  };

  document.getElementById("btnConverterContrato")?.addEventListener("click", converterContrato);

  setupMaisOpcoes({ converterContrato });
  setupCardsOperacionais();

  const clienteInput = document.getElementById("clienteInput");
  const tipoEventoSelect = document.getElementById("tipoEventoSelect");
  const tituloEvento = document.getElementById("pedidoEventoTitulo");
  const comercialInput = document.getElementById("comercialResponsavelInput");
  const dataCriacao = document.getElementById("pedidoDataCriacao");

  if(dataCriacao){
    dataCriacao.textContent = new Date().toLocaleDateString("pt-BR");
  }

  if(comercialInput && !comercialInput.value){
    comercialInput.value = window.__CONTEXT?.usuario_nome || "";
  }

  function atualizarTituloEvento(){
    if(!tituloEvento) return;
    const cliente = (clienteInput?.value || "").trim();
    const evento = tipoEventoSelect?.selectedOptions?.[0]?.textContent?.trim();
    tituloEvento.textContent = [evento && evento !== "Selecione" ? evento : "Evento", cliente].filter(Boolean).join(" - ");
  }

  clienteInput?.addEventListener("input", atualizarTituloEvento);
  tipoEventoSelect?.addEventListener("change", atualizarTituloEvento);
  atualizarTituloEvento();

  window.__pedidoContratoInitPromise = initContratoPedido({ supabase, avisar });
  setupTimelinePedido({ avisar });

  setupComunicacoes();
  setupOndeEsta({ supabase });
  enhanceItemActions();
  setupOrdenacaoPedido();
  if(window.__pedidoPixHandler){
    window.removeEventListener("easyloc:pix-atualizado", window.__pedidoPixHandler);
    window.removeEventListener("easyloc:pedido-financeiro-atualizado", window.__pedidoPixHandler);
  }
  window.__pedidoPixHandler = (event) => {
    const pedidoId = event?.detail?.pedido_id || event?.detail?.pedidoId || "";
    if(pedidoId && window.__PEDIDO_ATUAL_ID && String(pedidoId) !== String(window.__PEDIDO_ATUAL_ID)) return;
    carregarPedidoSalvoSeNecessario();
  };
  window.addEventListener("easyloc:pix-atualizado", window.__pedidoPixHandler);
  window.addEventListener("easyloc:pedido-financeiro-atualizado", window.__pedidoPixHandler);
  await carregarPedidoSalvoSeNecessario();
  await carregarProjetoCatalogoSeNecessario();
  await carregarPedidoExtraSeNecessario();
  window.__pedidoMostrarCondicaoCatalogo?.(); // condição de pagamento escolhida pelo decorador (nov/2026)
  if(window.__PEDIDO_DADOS_ATUAL?.pedido_origem_id && !window.__pedidoExtra) window.__pedidoExtra = { principalId: window.__PEDIDO_DADOS_ATUAL.pedido_origem_id, principalNumero: String(window.__PEDIDO_DADOS_ATUAL.numero_pedido || "").split("/")[0] };
  prepararPedidoExtra({ supabase }).catch((e) => console.warn("[Pedido] extra:", e));
  rascunhoBase=assinaturaRascunho();
  window.__pedidoAtualizarTabelaPrecos?.();
  instalarProtecaoSaida({temAlteracoes:()=>!['visualizar','imprimir'].includes(window.__PEDIDO_MODO_ABERTURA)&&houveEdicao&&assinaturaRascunho()!==rascunhoBase,salvar:()=>salvarPedidoOperacional(),rascunho:gravarRascunho});
  const telaRascunho=document.querySelector('.pedido-screen')||document.body;
  telaRascunho.addEventListener('input',agendarRascunho,true);telaRascunho.addEventListener('change',agendarRascunho,true);
  setTimeout(() => iniciarRascunho().catch((e) => console.warn("[Pedido] rascunho:", e)), 1500); // depois de a tela terminar de preencher (frete, parcelas)
  // Catálogo carregado escondido depois que o pedido terminou de abrir (out/2026): o 1º clique em Catálogo/Lista não
  // espera mais o catálogo inteiro carregar (~5 s). Só agora, porque o catálogo lê o projeto do pedido ao iniciar.
  const preCarregarCatalogo = () => { const f = document.querySelector("iframe.pedido-catalogo-real"); if(document.getElementById('dataEvento')?.value && f && !f.getAttribute("src") && f.dataset.src) f.src = f.dataset.src; };
  // (dez/2026) Com internet fraca (ou economia de dados) não carrega o catálogo escondido: ele disputava a conexão com o
  // próprio pedido. Ele carrega quando a pessoa abre a etapa Catálogo. Com internet boa, espera o pedido terminar de abrir.
  const conexao = navigator.connection || {};
  const internetFraca = conexao.saveData || /(^|-)(2g|3g)$/.test(conexao.effectiveType || "") || (conexao.downlink && conexao.downlink < 3) || window.AcervoPerformance?.economy;
  if(!internetFraca){ if(window.requestIdleCallback) requestIdleCallback(preCarregarCatalogo, { timeout: 6000 }); else setTimeout(preCarregarCatalogo, 3000); }

  // "+ Pedido extra" (out/2026): pedido.html?extra_de=<principal> abre um pedido novo com os dados do principal
  async function carregarPedidoExtraSeNecessario(){
    const principalId = new URLSearchParams(location.search).get("extra_de");
    if(!principalId || window.__PEDIDO_ATUAL_ID) return;
    try{
      const { principal, pedido } = await dadosNovoExtra(supabase, window.__CONTEXT.empresa_id, principalId);
      window.__pedidoExtra = { principalId: principal.id, principalNumero: principal.numero_pedido };
      await carregarPedidoSalvoSeNecessario(pedido);
      setTextValue("orcamentoNumero", `${principal.numero_pedido}/…`);
    }catch(e){
      console.error("Erro ao abrir pedido extra:", e);
      avisar(e.message || "Nao foi possivel abrir o pedido extra.", "Pedido extra", "erro");
    }
  }

  // Projeto montado pelo decorador no catálogo (Central de Pedidos → "Veio do catálogo", out/2026): abre nesta
  // mesma tela, já preenchida (cliente, evento, local, itens, ambientes e imagens). Nada é gravado até "Salvar":
  // aí vira um pedido normal (orçamento, sem reservar estoque) e o projeto fica marcado como "Convertido em pedido".
  async function carregarProjetoCatalogoSeNecessario(){
    const projetoId = new URLSearchParams(location.search).get("projeto");
    if(!projetoId || window.__PEDIDO_ATUAL_ID) return;
    const empresaId = window.__CONTEXT.empresa_id;
    const { data: projeto, error } = await supabase.from("projetos").select("*")
      .eq("empresa_id", empresaId).eq("id", projetoId).maybeSingle();
    if(error || !projeto){
      console.error("Erro ao carregar projeto do catálogo:", error);
      avisar("Nao foi possivel carregar o projeto do catalogo.", "Abrir pedido", "erro");
      return;
    }
    const dados = projeto.dados && typeof projeto.dados === "object" ? projeto.dados : {};
    const evento = dados.evento && typeof dados.evento === "object" ? dados.evento : {};
    const ambientes = Array.isArray(dados.ambientes) ? dados.ambientes : [];

    window.__PEDIDO_DADOS_ATUAL = { observacoes: { projeto_catalogo_id: projeto.id, origem_catalogo: true } };
    if(projeto.numero_catalogo){
      window.__pedidoNumeroReservado = String(projeto.numero_catalogo);
      setTextValue("orcamentoNumero", window.__pedidoNumeroReservado);
    }
    window.__pedidoProjetoComercial = {
      ...structuredClone(projeto),
      data_evento_fim: evento.data_fim || null,
      dados: { ...structuredClone(dados), ambientes, plantas: Array.isArray(dados.plantas) ? dados.plantas : [] }
    };

    if(projeto.cliente_id){
      const { data: cliente } = await supabase.from("clientes_empresas").select("id,nome_razao,telefone,catalogo_logo_url,tags")
        .eq("empresa_id", empresaId).eq("id", projeto.cliente_id).maybeSingle();
      if(cliente){
        setInputValue("clienteInput", cliente.nome_razao || "");
        setInputValue("clienteIdHidden", cliente.id);
        setInputValue("telefoneInput", cliente.telefone || "");
        document.getElementById("clienteInput")?.dispatchEvent(new CustomEvent("cliente-selecionado", { detail: cliente }));
      }
    }
    if(evento.tipo) selecionarOpcaoPorTexto("tipoEventoSelect", evento.tipo);
    setInputValue("dataEvento", dataParaISO(projeto.data_evento));
    setInputValue("dataEventoFim", evento.data_fim ? dataParaISO(evento.data_fim) : "");
    window.__definirModoEvento?.(evento.data_fim ? "periodo" : "dia");
    setInputValue("dataEntrega", evento.data_entrega ? dataParaISO(evento.data_entrega) : "");
    setInputValue("dataColeta", evento.data_coleta ? dataParaISO(evento.data_coleta) : "");
    setInputValue("horaEntrega", evento.hora_entrega || "");
    setInputValue("horaColeta", evento.hora_coleta || "");
    setInputValue("observacoesEntrega", evento.obs_entrega || "");
    setInputValue("observacoesColeta", evento.obs_coleta || "");
    setInputValue("observacoesSeparacao", evento.obs_separacao || "");

    let localCadastro = null;
    if(evento.local_id){
      const { data } = await supabase.from("locais_empresas")
        .select("id,nome_razao,endereco,numero_endereco,ponto_referencia,particularidades,midia_acesso,latitude,longitude,distancia_galpao_km,distancia_galpao_texto,google_place_id,tags")
        .eq("empresa_id", empresaId).eq("id", evento.local_id).maybeSingle();
      localCadastro = data || null;
    }
    setInputValue("localInput", localCadastro?.nome_razao || projeto.local_evento || "");
    setInputValue("localIdHidden", localCadastro?.id || "");
    if(localCadastro) window.__pedidoRenderizarLocalEvento?.(localCadastro);

    // Mesma peça em ambientes diferentes vira uma linha só (quantidades somadas), como faz o catálogo do pedido.
    const quantidades = new Map();
    ambientes.forEach((amb) => (amb.itens || []).forEach((linha) => {
      const qtd = Number(linha.quantidade);
      if(!linha.item_id || !Number.isFinite(qtd) || qtd <= 0) return;
      quantidades.set(String(linha.item_id), (quantidades.get(String(linha.item_id)) || 0) + qtd);
    }));
    const ids = [...quantidades.keys()];
    const cadastro = new Map();
    for(let i = 0; i < ids.length; i += 150){
      const { data } = await supabase.from("itens")
        .select("id,codigo,produto,descricao_total,foto_url,valor_locacao,valor_reposicao,volume_cubico")
        .eq("empresa_id", empresaId).in("id", ids.slice(i, i + 150));
      const precificados = await window.pedidoItensComPrecosEvento(data || []);
      precificados.forEach((row) => cadastro.set(String(row.id), row));
    }
    window.__restaurarItensPedido?.(ids.filter((id) => cadastro.has(id)).map((id) => {
      const it = cadastro.get(id);
      return {
        item_id: id, codigo_item: it.codigo || "", item_nome: it.descricao_total || it.produto || "Item",
        foto_url: it.foto_url || "", quantidade_solicitada: quantidades.get(id),
        valor_locacao: it.valor_locacao || 0, valor_reposicao: it.valor_reposicao || 0, volume_cubico: it.volume_cubico || 0
      };
    }));

    document.getElementById("tipoEventoSelect")?.dispatchEvent(new Event("change"));
    document.getElementById("localInput")?.dispatchEvent(new Event("change", { bubbles: true }));
    window.atualizarResumoGlobal?.();
    window.__ocultarAutocompleteClientePedido?.();
    avisar("Projeto do catálogo carregado. Revise e salve para virar um pedido.", "Projeto do catálogo", "sucesso");
  }
}

function setupTimelinePedido({ avisar }){
  const statusEl = document.getElementById("pedidoStatus");
  const modalCancelamento = document.getElementById("modalCancelarOrcamento");
  const motivoInput = document.getElementById("motivoCancelamentoPedido");
  // Motivos vêm de Parâmetros > Comercial (comercial_motivos_cancelamento, só os ativos, na ordem de lá).
  // Sem resposta do banco ficam os cartões que já estão no HTML.
  let motivoCards = document.querySelectorAll(".cancelamento-motivo-card");
  let motivoSelecionado = "", motivoIdSelecionado = null, motivosCarregados = false;
  const escMotivo = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  async function carregarMotivosCancelamento(){
    if(motivosCarregados) return;
    try{
      await window.aguardarContexto?.();
      const empresa = window.__CONTEXT?.empresa_id || sessionStorage.getItem("empresa_id");
      const { data, error } = await window.supabaseClient.from("comercial_motivos_cancelamento").select("id,nome,descricao").eq("empresa_id", empresa).eq("ativo", true).order("ordem").order("nome");
      if(error || !data?.length) return;
      const caixa = document.getElementById("cancelamentoMotivos");
      caixa.innerHTML = data.map((m) => '<button type="button" class="cancelamento-motivo-card" data-motivo="' + escMotivo(m.nome) + '" data-motivo-id="' + m.id + '"><strong>' + escMotivo(m.nome) + "</strong><span>" + escMotivo(m.descricao || "") + "</span></button>").join("");
      motivoCards = caixa.querySelectorAll(".cancelamento-motivo-card");
      ligarCartoesMotivo();
      motivosCarregados = true;
    }catch(erro){ console.warn("[pedido] motivos de cancelamento:", erro); }
  }
  const fecharCancelamento = () => modalCancelamento?.classList.add("hidden");
  const statusLabels = {
    orcamento: "Or\u00e7amento",
    pre_reserva: "Pr\u00e9-reserva",
    aprovado: "Reservado",
    cancelado: "Cancelado"
  };
  const statusEditaveis = new Set(["orcamento", "pre_reserva", "aprovado"]);

  function aplicarStatus(status){
    document.querySelectorAll(".timeline-step").forEach((step) => {
      step.classList.toggle("active", step.dataset.status === status);
    });

    if(statusEl) statusEl.textContent = statusLabels[status] || status;
    window.__PEDIDO_STATUS_ATUAL = status;
  }

  document.querySelectorAll(".timeline-step").forEach((button) => {
    button.addEventListener("click", () => { window.__pedidoStatusPendente = trocarStatus(button); });
  });
  async function trocarStatus(button){
    {
      const status = button.dataset.status || "";

      if(status === "cancelado"){
        if(motivoInput) motivoInput.value = "";
        motivoSelecionado = ""; motivoIdSelecionado = null;
        motivoCards.forEach((card) => card.classList.remove("active"));
        modalCancelamento?.classList.remove("hidden");
        carregarMotivosCancelamento();
        return;
      }

      if(!statusEditaveis.has(status)){
        avisar("Esta etapa sera atualizada automaticamente pelo operacional.", "Etapa bloqueada", "info");
        return;
      }

      await window.__pedidoContratoInitPromise?.catch?.(() => null);
      if(typeof window.__pedidoPodeAlterarStatus === "function"){
        const permitido = await window.__pedidoPodeAlterarStatus(status);
        if(!permitido) return;
      }

      aplicarStatus(status);
    }
  }

  document.getElementById("btnFecharCancelarOrcamento")?.addEventListener("click", fecharCancelamento);
  document.getElementById("btnCancelarCancelamento")?.addEventListener("click", fecharCancelamento);
  if(new URLSearchParams(location.search).get('cancelar') === '1'){
    document.querySelector('.timeline-step[data-status="cancelado"]')?.click();
  }
  modalCancelamento?.addEventListener("click", (event) => {
    if(event.target === modalCancelamento) fecharCancelamento();
  });

  function ligarCartoesMotivo(){
    motivoCards.forEach((card) => {
      card.addEventListener("click", () => {
        motivoSelecionado = card.dataset.motivo || "";
        motivoIdSelecionado = card.dataset.motivoId || null;
        motivoCards.forEach((item) => item.classList.remove("active"));
        card.classList.add("active");
        motivoInput?.focus?.();
      });
    });
  }
  ligarCartoesMotivo();

  document.getElementById("btnConfirmarCancelamentoPedido")?.addEventListener("click", async () => {
    const observacao = (motivoInput?.value || "").trim();

    if(!motivoSelecionado){
      avisar("Selecione um motivo do cancelamento para continuar.", "Motivo obrigatorio", "aviso");
      return;
    }

    if(/outro/i.test(motivoSelecionado) && observacao.length < 5){
      avisar("Explique o motivo na observação do cancelamento.", "Observação obrigatória", "aviso");
      motivoInput?.focus?.();
      return;
    }

    const payloadCancelamento = {
      motivo: motivoSelecionado,
      motivo_id: motivoIdSelecionado,
      status_anterior: window.__PEDIDO_STATUS_ATUAL || "orcamento",
      usuario: window.__CONTEXT?.usuario_nome || sessionStorage.getItem("usuario_nome") || "",
      observacao,
      data: new Date().toISOString()
    };

    window.__PEDIDO_CANCELAMENTO_MOTIVO = motivoSelecionado;
    window.__PEDIDO_CANCELAMENTO_OBSERVACAO = observacao;
    window.__PEDIDO_CANCELAMENTO = payloadCancelamento;
    try{
      localStorage.setItem("easyloc:pedido:cancelamento", JSON.stringify(payloadCancelamento));
      localStorage.setItem("easyloc:pedido:motivo-cancelamento", motivoSelecionado);
    }catch{}

    const anterior = window.__PEDIDO_STATUS_ATUAL || "orcamento";
    const cancelamentoAnterior = window.__PEDIDO_CANCELAMENTO_ANTERIOR ?? null;
    aplicarStatus("cancelado");
    fecharCancelamento();
    const gravou = await window.__salvarPedidoOperacional?.({ silencioso: true });
    if(gravou === true){
      avisar("Pedido cancelado com o motivo registrado.", "Cancelamento", "sucesso");
    }else{
      // não gravou (dado faltando, sem conexão…): o pedido continua como estava
      aplicarStatus(anterior);
      window.__PEDIDO_CANCELAMENTO = cancelamentoAnterior;
    }
  });
}

function setupMaisOpcoes({ converterContrato }){
  const modal = document.getElementById("modalMaisOpcoesPedido");
  const openBtn = document.getElementById("btnMaisOpcoesPedido");
  const closeBtn = document.getElementById("btnFecharMaisOpcoes");

  openBtn?.addEventListener("click", () => modal?.classList.remove("hidden"));
  closeBtn?.addEventListener("click", () => modal?.classList.add("hidden"));
  modal?.addEventListener("click", (event) => {
    if(event.target === modal) modal.classList.add("hidden");
  });

  document.getElementById("btnMaisOpcoesComunicacoes")?.addEventListener("click", () => {
    modal?.classList.add("hidden");
    document.getElementById("modalComunicacoesPedido")?.classList.remove("hidden");
  });

  document.getElementById("btnMaisOpcoesContrato")?.addEventListener("click", () => {
    modal?.classList.add("hidden");
    converterContrato();
  });

  document.getElementById("btnMaisOpcoesEnviar")?.addEventListener("click", () => {
    modal?.classList.add("hidden");
    if(typeof window.alerta === "function"){
      window.alerta("Envio preparado para conectar e-mail ou WhatsApp ao pedido atual.", "Enviar pedido", "info");
      return;
    }
    alert("Envio preparado para conectar e-mail ou WhatsApp ao pedido atual.");
  });
}

function setupCardsOperacionais(){
  document.querySelectorAll(".btn-editar-operacional").forEach((button) => {
    button.addEventListener("click", () => {
      const target = document.getElementById(button.dataset.target || "");
      target?.focus?.();
    });
  });
}

function setupComunicacoes(){
  const modal = document.getElementById("modalComunicacoesPedido");
  const closeBtn = document.getElementById("btnFecharComunicacoes");
  const storageKey = "easyloc:pedido:comunicacoes";
  const map = {
    entrega: document.getElementById("comEntrega"),
    separacao: document.getElementById("comSeparacao"),
    coleta: document.getElementById("comColeta"),
    financeiro: document.getElementById("comFinanceiro")
  };

  try{
    const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
    Object.entries(map).forEach(([key, el]) => {
      if(el) el.value = saved[key] || "";
    });
  }catch{
    // localStorage indisponivel: comunicacoes seguem editaveis na sessao.
  }

  const persistir = () => {
    const payload = {};
    Object.entries(map).forEach(([key, el]) => {
      payload[key] = el?.value || "";
    });
    try{ localStorage.setItem(storageKey, JSON.stringify(payload)); }catch{}
  };

  Object.values(map).forEach((el) => el?.addEventListener("input", persistir));

  closeBtn?.addEventListener("click", () => modal?.classList.add("hidden"));
  modal?.addEventListener("click", (event) => {
    if(event.target === modal) modal.classList.add("hidden");
  });

  document.querySelectorAll(".comunicacoes-tabs button").forEach((button) => {
    button.addEventListener("click", () => {
      const tab = button.dataset.comTab;
      document.querySelectorAll(".comunicacoes-tabs button").forEach((btn) => btn.classList.remove("active"));
      document.querySelectorAll(".comunicacao-text").forEach((text) => text.classList.remove("active"));
      button.classList.add("active");
      map[tab]?.classList.add("active");
    });
  });
}

function enhanceItemActions(){
  const tbody = document.getElementById("listaItens");
  if(!tbody) return;
  const modal = document.getElementById("modalObservacaoItem");
  const titulo = document.getElementById("itemObservacaoTitulo");
  const textarea = document.getElementById("itemObservacaoTexto");
  const tabButtons = Array.from(document.querySelectorAll("[data-item-observacao-tab]"));
  const btnFechar = document.getElementById("btnFecharObservacaoItem");
  const btnLimpar = document.getElementById("btnLimparObservacaoItem");
  const btnSalvar = document.getElementById("btnSalvarObservacaoItem");
  let linhaObservacaoAtual = null;
  let abaObservacaoAtual = "separacao";
  let observacaoDraft = { separacao: "", entrega: "" };

  const nomeLinha = (row) => row?.querySelector(".nome-item")?.innerText?.trim()
    || row?.querySelector(".nome-item")?.value?.trim()
    || "Item";

  const aplicarEstadoObservacao = (row) => {
    if(!row) return;
    const temTexto = Boolean(
      (row.dataset.obsSeparacaoTexto || "").trim()
      || (row.dataset.obsEntregaTexto || "").trim()
      || (row.dataset.obsTexto || "").trim()
    );
    row.classList.toggle("has-operational-note", temTexto);
    const button = row.querySelector(".btn-editar-item");
    if(button){
      const label = temTexto ? "Editar observação do item" : "Adicionar observação do item";
      button.title = label;
      button.dataset.tooltip = label;
      button.setAttribute("aria-label", label);
    }
  };

  const fecharModal = () => {
    modal?.classList.add("hidden");
    linhaObservacaoAtual = null;
  };

  const obterObservacoesLinha = (row) => {
    const textoLegado = (row?.dataset?.obsTexto || "").trim();
    return {
      separacao: (row?.dataset?.obsSeparacaoTexto || (row?.dataset?.obsSeparacao !== "0" ? textoLegado : "")).trim(),
      entrega: (row?.dataset?.obsEntregaTexto || (row?.dataset?.obsEntrega === "1" ? textoLegado : "")).trim()
    };
  };

  const atualizarAbaModal = (tab = "separacao") => {
    abaObservacaoAtual = tab === "entrega" ? "entrega" : "separacao";
    tabButtons.forEach((button) => {
      const active = button.dataset.itemObservacaoTab === abaObservacaoAtual;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    });
    if(textarea){
      textarea.value = observacaoDraft[abaObservacaoAtual] || "";
      textarea.placeholder = abaObservacaoAtual === "entrega"
        ? "Ex.: entregar montado, conferir acesso, orientar motorista..."
        : "Ex.: separar com cuidado, conferir acabamento...";
    }
  };

  const guardarTextoAbaAtual = () => {
    if(!textarea) return;
    observacaoDraft[abaObservacaoAtual] = textarea.value || "";
  };

  const abrirModal = (row) => {
    if(!modal || !row) return;
    linhaObservacaoAtual = row;
    observacaoDraft = obterObservacoesLinha(row);
    if(titulo) titulo.textContent = nomeLinha(row);
    atualizarAbaModal("separacao");
    modal.classList.remove("hidden");
    window.lucide?.createIcons?.();
    setTimeout(() => textarea?.focus?.(), 40);
  };

  if(modal && !modal.dataset.bound){
    modal.dataset.bound = "1";
    btnFechar?.addEventListener("click", fecharModal);
    modal.addEventListener("click", (event) => {
      if(event.target === modal) fecharModal();
    });
    btnLimpar?.addEventListener("click", () => {
      if(!linhaObservacaoAtual) return;
      observacaoDraft[abaObservacaoAtual] = "";
      if(textarea) textarea.value = "";
    });
    btnSalvar?.addEventListener("click", () => {
      if(!linhaObservacaoAtual) return;
      guardarTextoAbaAtual();
      linhaObservacaoAtual.dataset.obsSeparacaoTexto = (observacaoDraft.separacao || "").trim();
      linhaObservacaoAtual.dataset.obsEntregaTexto = (observacaoDraft.entrega || "").trim();
      linhaObservacaoAtual.dataset.obsTexto = linhaObservacaoAtual.dataset.obsSeparacaoTexto || linhaObservacaoAtual.dataset.obsEntregaTexto;
      linhaObservacaoAtual.dataset.obsSeparacao = linhaObservacaoAtual.dataset.obsSeparacaoTexto ? "1" : "0";
      linhaObservacaoAtual.dataset.obsEntrega = linhaObservacaoAtual.dataset.obsEntregaTexto ? "1" : "0";
      aplicarEstadoObservacao(linhaObservacaoAtual);
      fecharModal();
    });
    tabButtons.forEach((button) => {
      button.addEventListener("click", () => {
        guardarTextoAbaAtual();
        atualizarAbaModal(button.dataset.itemObservacaoTab);
        textarea?.focus?.();
      });
    });
  }

  const definirTooltip = (button, label) => {
    if(!button) return;
    if(button.title !== label) button.title = label;
    if(button.dataset.tooltip !== label) button.dataset.tooltip = label;
    if(button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
  };

  const definirTextoBotao = (button, text) => {
    if(button && button.textContent !== text) button.textContent = text;
  };

  const apply = () => {
    tbody.querySelectorAll("tr.item-row .acoes-linha").forEach((actions) => {
      const remover = actions.querySelector(".btn-remover-item");
      let edit = actions.querySelector(".btn-editar-item");
      let onde = actions.querySelector(".btn-onde-esta");

      if(!edit){
        edit = document.createElement("button");
        edit.type = "button";
        edit.className = "btn-editar-item";
        edit.textContent = "O";
        actions.insertBefore(edit, remover || null);
      }

      if(!onde){
        onde = document.createElement("button");
        onde.type = "button";
        onde.className = "btn-onde-esta";
        onde.textContent = "C";
        actions.insertBefore(onde, remover || null);
      }

      definirTextoBotao(edit, "O");
      definirTextoBotao(onde, "C");
      definirTooltip(edit, "Observação do item");
      definirTooltip(onde, "Consultar disponibilidade");
      definirTooltip(remover, "Excluir item");
    });
    tbody.querySelectorAll("tr.item-row").forEach(aplicarEstadoObservacao);
  };

  apply();

  const observer = new MutationObserver(apply);
  observer.observe(tbody, { childList: true, subtree: true });
  window.__pedidoWorkspaceObserver = observer;

  tbody.addEventListener("click", (event) => {
    const edit = event.target.closest(".btn-editar-item");
    if(!edit) return;

    const row = edit.closest("tr.item-row");
    abrirModal(row);
  });
}

function setupOndeEsta({ supabase }){
  const panel = document.getElementById("ondeEstaPanel");
  const closeBtn = document.getElementById("btnFecharOndeEsta");
  const titulo = document.getElementById("ondeEstaTitulo");
  const itemNome = document.getElementById("ondeItemNome");
  const itemCodigo = document.getElementById("ondeItemCodigo");
  const itemFoto = document.getElementById("ondeItemFoto");
  const buscaInput = document.getElementById("ondeBuscaItem");
  const buscaLista = document.getElementById("ondeBuscaLista");
  const disponivel = document.getElementById("ondeQtdDisponivel");
  const reservada = document.getElementById("ondeQtdReservada");
  const totalEl = document.getElementById("ondeQtdTotal");
  const manutencaoEl = document.getElementById("ondeQtdManutencao");
  const conflitos = document.getElementById("ondeConflitos");
  const lista = document.getElementById("ondePedidosLista");
  const empresaId = () => window.__CONTEXT?.empresa_id;

  const escapeHtml = (value = "") => String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

  const fotoDoItem = (item = {}) => item.foto_url || "";

  const nomeDoItem = (item = {}, fallback = "Item") => item.descricao_total
    || item.produto
    || fallback
    || "Item";

  const toDateOnly = (value) => {
    if(!value) return "";
    const date = new Date(value);
    if(Number.isNaN(date.getTime())) return "";
    return date.toISOString().slice(0, 10);
  };

  const formatDate = (value) => {
    const normalized = toDateOnly(value);
    if(!normalized) return "";
    const [year, month, day] = normalized.split("-");
    return `${day}/${month}/${year}`;
  };

  const selectedDate = () => document.getElementById("dataEvento")?.value
    || document.getElementById("dataEntrega")?.value
    || "";

  const isDateInsidePedido = (pedido = {}) => {
    const base = selectedDate();
    if(!base) return true;
    const alvo = toDateOnly(base);
    const inicio = toDateOnly(pedido.data_entrega || pedido.data_evento || pedido.data_hora);
    const fim = toDateOnly(pedido.data_coleta || pedido.data_evento || pedido.data_hora);
    if(!inicio && !fim) return true;
    return alvo >= (inicio || fim) && alvo <= (fim || inicio);
  };

  const isReservaAtiva = (pedido = {}) => {
    if(pedido.encerrado_operacional_em) return false;
    const comercial = String(pedido.status_comercial || "").toLowerCase();
    const operacional = String(pedido.status || "").toLowerCase();
    return !["orcamento", "cancelado"].includes(comercial) && operacional !== "cancelado";
  };

  const setLoading = (nome = "Item") => {
    if(titulo) titulo.textContent = nome;
    if(itemNome) itemNome.textContent = nome;
    if(itemCodigo) itemCodigo.textContent = "-";
    if(itemFoto) itemFoto.textContent = "Sem foto";
    if(disponivel) disponivel.textContent = "...";
    if(reservada) reservada.textContent = "...";
    if(totalEl) totalEl.textContent = "...";
    if(manutencaoEl) manutencaoEl.textContent = "...";
    if(conflitos) conflitos.textContent = "Consultando disponibilidade na data selecionada.";
    if(lista) lista.textContent = "Buscando pedidos relacionados...";
  };

  const setItemVisual = (item = {}, fallback = "Item") => {
    const nome = nomeDoItem(item, fallback);
    const codigo = item.codigo || item.id || "-";
    const foto = fotoDoItem(item);
    if(titulo) titulo.textContent = nome;
    if(itemNome) itemNome.textContent = nome;
    if(itemCodigo) itemCodigo.textContent = `Codigo: ${codigo}`;
    if(itemFoto){
      itemFoto.innerHTML = foto
        ? `<img src="${escapeHtml(fotoLeve(foto))}" loading="lazy" decoding="async" alt="${escapeHtml(nome)}">`
        : "Sem foto";
    }
  };

  const periodoPedido = (pedido = {}) => {
    const inicio = formatDate(pedido.data_entrega || pedido.data_evento || pedido.data_hora);
    const fim = formatDate(pedido.data_coleta);
    if(inicio && fim && inicio !== fim) return `${inicio} ate ${fim}`;
    return inicio || "Sem data";
  };

  const consultarItem = async (itemId, fallbackName = "Item") => {
    panel?.classList.add("open");
    panel?.setAttribute("aria-hidden", "false");
    setLoading(fallbackName);

    if(!itemId || !supabase || !empresaId()){
      if(conflitos) conflitos.textContent = "Sem item cadastrado selecionado.";
      if(lista) lista.textContent = "Escolha um item do cadastro para consultar disponibilidade e conflitos.";
      return;
    }

    try{
      const [{ data: itemEstoque, error: estoqueError }, { data, error }, bloqueios] = await Promise.all([
        supabase
          .from("itens")
          .select("id,codigo,produto,descricao_total,foto_url,estoque_total,estoque_manutencao,estoque_indisponivel,categoria")
          .eq("empresa_id", empresaId())
          .eq("id", itemId)
          .maybeSingle(),
        supabase
          .from("separacoes_itens")
          .select("quantidade_solicitada, separacoes_pedidos(numero_pedido, cliente_nome, tipo_evento, data_evento, data_hora, data_entrega, data_coleta, local_nome, status,status_comercial,encerrado_operacional_em)")
          .eq("empresa_id", empresaId())
          .eq("item_id", itemId)
          .limit(1000),
        supabase.rpc("operacao_indisponiveis", { p_empresa: empresaId(), p_data: selectedDate() })
      ]);

      if(error) throw error;
      if(bloqueios.error) throw bloqueios.error;
      if(estoqueError) console.warn("Estoque do item indisponivel:", estoqueError);

      setItemVisual(itemEstoque || { id: itemId }, fallbackName);

      const reservasDaData = (data || [])
        .filter((item) => isReservaAtiva(item.separacoes_pedidos || {}))
        .filter((item) => isDateInsidePedido(item.separacoes_pedidos || {}));

      const totalReservado = reservasDaData.reduce((acc, item) => acc + Number(item.quantidade_solicitada || 0), 0);
      const totalEstoque = Number(itemEstoque?.estoque_total || 0);
      const totalManutencao = Number(itemEstoque?.estoque_manutencao || itemEstoque?.estoque_indisponivel || 0)
        + Number((bloqueios.data || []).find(r => r.item_id === itemId)?.quantidade || 0);
      const totalDisponivel = Math.max(0, totalEstoque - totalReservado - totalManutencao);

      if(reservada) reservada.textContent = String(totalReservado);
      if(disponivel) disponivel.textContent = String(totalDisponivel);
      if(totalEl) totalEl.textContent = String(totalEstoque);
      if(manutencaoEl) manutencaoEl.textContent = String(totalManutencao);
      if(conflitos){
        conflitos.textContent = reservasDaData.length
          ? `${reservasDaData.length} pedido(s) usando este item na data selecionada.`
          : "Nenhum pedido ativo usando este item na data selecionada.";
      }

      if(lista){
        lista.innerHTML = reservasDaData.length
          ? reservasDaData.map((item) => {
              const pedido = item.separacoes_pedidos || {};
              const qtd = Number(item.quantidade_solicitada || 0);
              return `
                <div class="onde-pedido">
                  <div class="onde-pedido-top">
                    <strong>Pedido ${escapeHtml(pedido.numero_pedido || "-")}</strong>
                    <span class="onde-pedido-qtd">Qtd ${qtd}</span>
                  </div>
                  <span>${escapeHtml(pedido.cliente_nome || "Cliente")} - ${escapeHtml(pedido.tipo_evento || "Evento")}</span>
                  <div class="onde-pedido-meta">
                    <span>${escapeHtml(periodoPedido(pedido))}</span>
                    <span>${escapeHtml(pedido.local_nome || "Local nao informado")}</span>
                  </div>
                </div>
              `;
            }).join("")
          : "Nenhum pedido usando este item foi encontrado para a data selecionada.";
      }
    }catch(err){
      console.warn("Consulta Onde Esta indisponivel:", err);
      if(conflitos) conflitos.textContent = "Consulta indisponivel.";
      if(lista) lista.textContent = "Nao foi possivel consultar a disponibilidade neste momento.";
    }
  };

  const fecharSugestoes = () => {
    buscaLista?.classList.remove("open");
    if(buscaLista) buscaLista.innerHTML = "";
  };

  closeBtn?.addEventListener("click", () => {
    panel?.classList.remove("open");
    panel?.setAttribute("aria-hidden", "true");
    fecharSugestoes();
  });

  document.getElementById("listaItens")?.addEventListener("click", (event) => {
    const btn = event.target.closest(".btn-onde-esta");
    if(!btn) return;

    const row = btn.closest("tr.item-row");
    const nome = row?.querySelector(".nome-item")?.innerText?.trim() || "Item";
    const itemId = row?.dataset?.itemId;
    consultarItem(itemId, nome);
  });

  let searchTimer = null;
  buscaInput?.addEventListener("input", () => {
    clearTimeout(searchTimer);
    const termo = buscaInput.value.trim();
    if(termo.length < 2){
      fecharSugestoes();
      return;
    }

    searchTimer = setTimeout(async () => {
      if(!supabase || !empresaId()) return;
      try{
        const busca = termo.replace(/[%_,()]/g, " ").replace(/\s+/g, " ").trim();
        const { data, error } = await supabase
          .from("itens")
          .select("id,codigo,produto,descricao_total,foto_url")
          .eq("empresa_id", empresaId())
          .or(`descricao_total.ilike.%${busca}%,produto.ilike.%${busca}%,codigo.ilike.%${busca}%`)
          .limit(8);
        if(error) throw error;

        if(!data?.length){
          if(buscaLista){
            buscaLista.innerHTML = `<div class="onde-busca-vazio">Nenhum item encontrado.</div>`;
            buscaLista.classList.add("open");
          }
          return;
        }

        if(buscaLista){
          buscaLista.innerHTML = data.map((item) => {
            const nome = nomeDoItem(item);
            const foto = fotoDoItem(item);
            return `
              <button type="button" class="onde-busca-opcao" data-item-id="${escapeHtml(item.id)}" data-item-nome="${escapeHtml(nome)}">
                ${foto ? `<img src="${escapeHtml(foto)}" alt="${escapeHtml(nome)}">` : `<span class="onde-busca-thumb">Sem foto</span>`}
                <span>
                  <strong>${escapeHtml(nome)}</strong>
                  <span>${escapeHtml(item.codigo || item.id || "-")}</span>
                </span>
              </button>
            `;
          }).join("");
          buscaLista.classList.add("open");
        }
      }catch(err){
        console.warn("Busca de item no Onde Esta indisponivel:", err);
      }
    }, 250);
  });

  buscaLista?.addEventListener("click", (event) => {
    const option = event.target.closest(".onde-busca-opcao");
    if(!option) return;
    const itemId = option.dataset.itemId;
    const nome = option.dataset.itemNome || "Item";
    if(buscaInput) buscaInput.value = "";
    fecharSugestoes();
    consultarItem(itemId, nome);
  });
}

function setupOrdenacaoPedido(){
  const tbody = document.getElementById("listaItens");
  if(!tbody) return;
  let applyingOrder = false;

  const storageKey = () => {
    const pedidoId = window.__PEDIDO_ATUAL_ID || document.getElementById("orcamentoNumero")?.textContent?.trim() || "novo";
    return `easyloc:pedido:${pedidoId}:ordem`;
  };

  const getRowId = (row) => {
    if(!row.dataset.orderId){
      row.dataset.orderId = row.dataset.itemId || row.dataset.personalizacaoId || `row-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }
    return row.dataset.orderId;
  };

  const salvarOrdem = () => {
    const ordem = Array.from(tbody.children).map(getRowId);
    try{
      localStorage.setItem(storageKey(), JSON.stringify(ordem));
    }catch{}

    tbody.classList.add("sortable-saved");
    setTimeout(() => tbody.classList.remove("sortable-saved"), 480);
  };

  const restaurarOrdem = () => {
    let ordem = [];
    try{
      ordem = JSON.parse(localStorage.getItem(storageKey()) || "[]");
    }catch{
      ordem = [];
    }

    if(!Array.isArray(ordem) || !ordem.length) return;

    const rows = Array.from(tbody.children);
    const atual = rows.map(getRowId);
    const desejada = ordem.filter((id) => atual.includes(id));
    if(desejada.length && desejada.every((id, index) => atual[index] === id)) return;

    const byId = new Map(rows.map((row) => [getRowId(row), row]));
    applyingOrder = true;
    desejada.forEach((id) => {
      const row = byId.get(id);
      if(row) tbody.appendChild(row);
    });
    applyingOrder = false;
  };

  window.__salvarOrdemPedido = salvarOrdem;
  window.__restaurarOrdemPedido = restaurarOrdem;

  const observer = new MutationObserver(() => {
    if(applyingOrder) return;
    salvarOrdem();
  });

  observer.observe(tbody, { childList: true });
  window.__pedidoOrderObserver = observer;

  setTimeout(restaurarOrdem, 0);
}
