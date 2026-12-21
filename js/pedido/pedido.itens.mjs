import '../core/imagens.js';
const fotoLeve = (url, width = 192) => globalThis.AcervoImagens.exibicao(url, width);
import { colorirValor } from "./pedido.valores-ui.mjs";
import { anoDoEvento, carregarPrecosEvento, exigirPrecoEvento, aplicarPrecosEvento } from './precos-evento.mjs?v=20261130-implantacao-comercial';
import { parseCurrency, formatCurrency } from "./pedido.utils.mjs";
import { iniciarEntradaComercial } from "./pedido.entrada.mjs?v=20261219-dados-travados";

export function initItens({ supabase, els }){

  const dataPrecos = () => document.getElementById('dataEvento')?.value || '';
  let consultaPrecos = null, chavePrecos = '', anoItens = null, atualizacaoPrecos = Promise.resolve();
  window.pedidoConsultarPrecosEvento = async () => {
    const empresa = window.__CONTEXT?.empresa_id;
    const data = dataPrecos();
    anoDoEvento(data);
    const chave = empresa + ':' + data;
    if(chave !== chavePrecos || !consultaPrecos){
      chavePrecos = chave;
      consultaPrecos = carregarPrecosEvento(supabase, empresa, data).catch(error => {
        if(chavePrecos === chave) consultaPrecos = null;
        throw error;
      });
    }
    const tabela = await consultaPrecos;
    if(chave !== empresa + ':' + dataPrecos()) return window.pedidoConsultarPrecosEvento();
    return tabela;
  };
  window.pedidoItensComPrecosEvento = async (itens, { exigir = true } = {}) => {
    const tabela = await window.pedidoConsultarPrecosEvento();
    return exigir ? itens.map(item => exigirPrecoEvento(item, tabela)) : aplicarPrecosEvento(itens, tabela);
  };
  let consultaIndicador = 0;
  window.__pedidoAtualizarTabelaPrecos = async () => {
    const sequencia = ++consultaIndicador;
    const painel = document.getElementById('pedidoTabelaPrecos');
    if(!painel) return;
    const nome = painel.querySelector('[data-tabela-nome]');
    const detalhe = painel.querySelector('[data-tabela-detalhe]');
    painel.classList.remove('is-erro');delete painel.dataset.tabelaId;
    if(!dataPrecos()){
      nome.textContent='Informe a data do evento';detalhe.textContent='Definida pelo ano do evento.';return;
    }
    nome.textContent='Consultando tabela…';detalhe.textContent='Definida pelo ano do evento.';
    try {
      const tabela = await window.pedidoConsultarPrecosEvento();
      if(sequencia !== consultaIndicador) return;
      nome.textContent=tabela.nome;detalhe.textContent=`Para eventos de ${tabela.ano}.`;
      painel.dataset.tabelaId=tabela.tabela_id;
    } catch(error){
      if(sequencia !== consultaIndicador) return;
      nome.textContent='Tabela indisponível';detalhe.textContent=error.message;painel.classList.add('is-erro');
    }
  };
  // Só uma alteração explícita de ano recalcula linhas já salvas. Abrir o
  // pedido preserva o preço negociado e os descontos existentes.
  window.__pedidoGarantirPrecosEvento = async () => {
    await atualizacaoPrecos;
    const linhas = [...document.querySelectorAll('tr.item-row[data-item-id]')];
    if(!linhas.length) return;
    const ano = anoDoEvento(dataPrecos());
    if(anoItens === null || anoItens === ano) return;
    const tabela = await window.pedidoConsultarPrecosEvento();
    if(ano !== anoDoEvento(dataPrecos())) return;
    const valores = linhas.map(tr => exigirPrecoEvento({ id: tr.dataset.itemId,
      produto: tr.querySelector('.nome-item')?.textContent }, tabela));
    linhas.forEach((tr, index) => {
      tr.dataset.valorUnitario = Number(valores[index].valor_locacao || 0);
      tr.querySelector('.valor-unitario').textContent = formatCurrency(tr.dataset.valorUnitario);
      recalcularLinha(tr);
    });
    anoItens = ano;
  };
  // Orçamento acompanha a tabela (16/12/2026): ao abrir, cada linha pega o preço de hoje da tabela do ano do evento.
  // Pré-reserva e Reservado não passam por aqui (ficam com o preço gravado no pedido).
  // Preço de cada item como está nas linhas do pedido (o catálogo do pedido usa no documento, na Lista Completa e no PDF).
  window.__pedidoPrecosLinhas = () => {
    const mapa = {};
    document.querySelectorAll('tr.item-row[data-item-id]').forEach(tr => {
      const id = String(tr.dataset.itemId);
      if(!(id in mapa)) mapa[id] = { locacao: Number(tr.dataset.valorUnitario), reposicao: Number(tr.dataset.valorReposicao) };
    });
    return mapa;
  };
  window.__pedidoRepricarTabela = async () => {
    const linhas = [...document.querySelectorAll('tr.item-row[data-item-id]')];
    if(!linhas.length || !dataPrecos()) return 0;
    const tabela = await window.pedidoConsultarPrecosEvento();
    if(tabela.valores === false) return 0;
    let mudou = 0;
    linhas.forEach(tr => {
      const preco = tabela.precos[String(tr.dataset.itemId)];
      if(preco == null || !Number.isFinite(Number(preco)) || Number(preco) === Number(tr.dataset.valorUnitario)) return;
      tr.dataset.valorUnitario = Number(preco);
      tr.querySelector('.valor-unitario').textContent = formatCurrency(tr.dataset.valorUnitario);
      recalcularLinha(tr); mudou++;
    });
    anoItens = anoDoEvento(dataPrecos());
    return mudou;
  };
  document.getElementById('dataEvento')?.addEventListener('change', () => {
    chavePrecos = ''; consultaPrecos = null;
    window.__pedidoAtualizarTabelaPrecos();
    // A validação de salvar tenta novamente se houve falha na consulta.
    atualizacaoPrecos = Promise.resolve();
    const tarefa = window.__pedidoGarantirPrecosEvento();
    atualizacaoPrecos = tarefa.catch(error => avisar(error.message, 'Tabela de preços', 'aviso'));
  });

function avisar(mensagem, titulo = "Atenção", tipo = "aviso"){
if(typeof window.alerta === "function"){
window.alerta(mensagem, titulo, tipo);
return;
}
alert(mensagem);
}

const {
  tbody,
  addItemBtn,
  addComponenteBtn,
  addEspacoBtn,
  addPersonalizacaoBtn,
  addServicoBtn,
  modalComponente,
} = els;

/* =====================================================
   ADICIONAR COMPONENTE
===================================================== */

/* =====================================================
   ADICIONAR COMPONENTE
===================================================== */
function adicionarComponente() {

  const valorUnitarioOficial = 0;
  const valorReposicaoOficial = 0;

  const tr = document.createElement("tr");
  tr.classList.add("item-row", "item-componente");

  tr.dataset.valorUnitario = valorUnitarioOficial;
  tr.dataset.valorReposicao = valorReposicaoOficial;
  tr.dataset.volume = 0;

  tr.innerHTML = `
<td class="acao-col">
  <div class="acoes-linha">
    <span class="drag-handle">≡</span>
    <button class="btn-remover-item" type="button">✕</button>
  </div>
</td>

<td class="qtd" contenteditable="true">1</td>

<td>
  <div class="foto-item"></div>
</td>

<td>
  <div class="item-autocomplete-wrapper">
    <div class="nome-item" contenteditable="true" data-placeholder="Preencha o nome do componente"></div>
    <div class="item-autocomplete-list"></div>
  </div>
</td>

<td class="valor valor-unitario">
  ${formatCurrency(valorUnitarioOficial)}
</td>

<td class="valor">
  <input 
    type="number"
    class="input-desconto"
    value="0"
    min="0"
    max="100"
    step="1"
  >
</td>

<td class="valor valor-total">
  R$ 0,00
</td>

<td class="valor valor-reposicao">
  ${formatCurrency(valorReposicaoOficial)}
</td>
  `;

  tbody.appendChild(tr);

  const qtd = tr.querySelector(".qtd");
  const desconto = tr.querySelector(".input-desconto");

  qtd.addEventListener("input", () => recalcularLinha(tr));
  desconto.addEventListener("input", () => recalcularLinha(tr));

  bindAutocompleteItem(tr, "Componente");
  bindRemover(tr);
  recalcularLinha(tr);
}

/* =====================================================
   BIND COMPONENTE (SPA SAFE)
===================================================== */

setTimeout(() => {

  const btn = document.getElementById("addComponenteBtn");
  const modal = document.getElementById("modalConfirmarComponente");

  if(!btn){
    console.warn("❌ Botão componente não encontrado");
    return;
  }

  btn.onclick = function(e){
    e.preventDefault();
    e.stopPropagation();

    if(modal){
      modal.classList.remove("hidden");
      modal.classList.add("ativo");
      return;
    }

    adicionarComponente();
  };

  window.fecharModalComponente = function () {
    if(modal){
      modal.classList.remove("ativo");
      modal.classList.add("hidden");
    }
  };

  window.confirmarAdicionarComponente = function () {
    if(modal){
      modal.classList.remove("ativo");
      modal.classList.add("hidden");
    }
    adicionarComponente();
  };

}, 300);
  /* =====================================================
     RESUMO + VOLUME
===================================================== */
function atualizarResumo() {

  /* =========================
     LOCAÇÃO
  ========================= */

  let locacaoBruta = 0;
  let customizacoes = 0;
  let servicos = 0;

  document.querySelectorAll("#listaItens tr.item-row").forEach(tr => {

    const totalEl = tr.querySelector(".valor-total");
    if(!totalEl) return;

    const valor = parseCurrency(totalEl.innerText);

    if(tr.classList.contains("item-personalizacao")){

      customizacoes += valor;

    } else if(tr.classList.contains("item-servico")){

      servicos += valor;

    } else {

      locacaoBruta += valor;

    }

  });

  // Serviços adicionais do pedido comercial (lista do catálogo, dados.servicos — out/2026).
  const projetoComercial = (window.__pedidoProjetoComercial || window.__PEDIDO_DADOS_ATUAL?.observacoes?.projeto_comercial)?.dados;
  for(const sv of (projetoComercial?.servicos || [])) servicos += (Number(sv.quantidade) || 0) * (Number(sv.valor) || 0);
  // Itens terceirizados (sublocação de empresas parceiras, nov/2026): entram na locação, mas fora da base do BV.
  let terceirizados = 0;
  for(const t of (projetoComercial?.terceirizados || [])) terceirizados += (Number(t.quantidade) || 0) * (Number(t.valor) || 0);
  // Personalização escolhida nos itens (cartelas de tecido/tinta, out/2026): valor por unidade × quantidade da linha.
  for(const amb of (projetoComercial?.ambientes || [])) for(const linha of (amb.itens || [])){
    if(linha.personalizacao_id && Number(linha.personalizacao_valor) > 0) customizacoes += (Number(linha.quantidade) || 0) * Number(linha.personalizacao_valor);
  }

  // Diárias (21/12/2026): evento de vários dias multiplica a locação dos móveis (e dos sublocados) pelo número de diárias.
  const diarias = Math.max(1, Math.round(Number(window.__pedidoDiarias?.()) || 1));
  locacaoBruta = locacaoBruta * diarias;
  terceirizados = terceirizados * diarias;
  const rotuloLocacao = document.getElementById("resumoLocacaoBruto")?.previousElementSibling;
  if(rotuloLocacao) rotuloLocacao.textContent = diarias > 1 ? `Valor de locação (${diarias} diárias)` : "Valor de locação";

  const descontoLocacao = 0;
  const locacaoFinal = locacaoBruta - descontoLocacao;

  /* =========================
     FRETE
  ========================= */

  const freteBruto = Number(window.__FRETE_BRUTO || 0);
  const freteDesconto = Number(window.__FRETE_DESCONTO || 0);
  const freteFinal = Number(window.__FRETE_FINAL || 0);

  /* =========================
     MONTAGEM
  ========================= */

  const montagemBruta = Number(window.__MONTAGEM_BRUTA || 0);
  const montagemDesconto = Number(window.__MONTAGEM_DESCONTO || 0);
  const montagemFinal = Number(window.__MONTAGEM_FINAL || 0);

  /* =========================
     UI
  ========================= */

  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el){el.innerText = formatCurrency(value);colorirValor(el,value);}
  };

  set("resumoLocacaoBruto", locacaoBruta);
  set("resumoLocacaoDesconto", -descontoLocacao);

  set("resumoCustomizacoes", customizacoes);
  set("resumoTerceirizados", terceirizados);
  set("resumoSubtotal", locacaoFinal + customizacoes + terceirizados);

  set("resumoFreteBruto", freteFinal);
  set("resumoFreteDesconto", -freteDesconto);
  set("logisticaDescontoCaminhao", -freteDesconto);
  set("logisticaTotalOperacao", freteFinal + montagemFinal);

  set("resumoMontagemBruto", montagemFinal);
  set("resumoMontagemDesconto", -montagemDesconto);

  set("resumoServicos", servicos);

  /* =========================
     TOTAL
  ========================= */

  const total =
    locacaoFinal +
    customizacoes +
    terceirizados +
    freteFinal +
    montagemFinal +
    servicos;

const totalFinalPedido = total > 0 ? total : 0;

set("resumoTotalGeral", totalFinalPedido);

/* 🔥 SALVA GLOBAL */
window.__TOTAL_PEDIDO = totalFinalPedido;
// Os três valores do pedido, separados, para o financeiro dividir as contas a receber (out/2026).
// Customizações e serviços adicionais entram na locação.
window.__PEDIDO_VALORES = {
  locacao: Math.max(locacaoFinal + customizacoes + servicos + terceirizados, 0),
  locacao_bv: Math.max(locacaoFinal, 0),
  customizacoes: Math.max(customizacoes,0),
  servicos: Math.max(servicos,0),
  terceirizados: Math.max(terceirizados,0),
  frete: Math.max(freteFinal, 0),
  montagem: Math.max(montagemFinal, 0),
  frete_bruto: Math.max(freteBruto,freteFinal,0),
  frete_desconto: Math.max(freteDesconto,0),
  montagem_bruto: Math.max(montagemBruta,montagemFinal,0),
  montagem_desconto: Math.max(montagemDesconto,0),
  subtotal: Math.max(locacaoFinal+customizacoes+terceirizados,0),
  diarias,
  total: totalFinalPedido
};

/* 🔥 DISPARA PAGAMENTO */
window.atualizarPagamento?.();
}

function calcularVolumeTotalPedido(){

  let volumeTotal = 0;

  document.querySelectorAll("#listaItens tr.item-row").forEach(tr => {

    /* SERVIÇOS NÃO GERAM VOLUME */

    if(tr.classList.contains("item-servico")) return;

    const qtdEl = tr.querySelector(".qtd");
    const volumeUnit = parseFloat(tr.dataset.volume) || 0;
    const qtd = parseFloat(qtdEl?.innerText) || 0;

    volumeTotal += qtd * volumeUnit;

  });

  volumeTotal = parseFloat(volumeTotal.toFixed(2));

  const volumeEl = document.getElementById("freteVolumeTotal");

  if(volumeEl){
    volumeEl.innerText = volumeTotal + " m³";
  }

  /* =====================================================
     SALVA VOLUME GLOBAL
  ===================================================== */

  window.volumeTotalPedido = volumeTotal;

  /* =====================================================
     RECALCULA FRETE
  ===================================================== */

  window.calcularFreteInteligente?.();

  /* =====================================================
     RECALCULA SERVIÇOS
  ===================================================== */

  window.recalcularServicosPedido?.();

}

  // Total da linha (quantidade × valor − desconto), sem recalcular o resto do pedido.
  function calcularTotalLinha(tr){
    const qtdEl = tr.querySelector(".qtd");
    const descontoEl = tr.querySelector(".input-desconto");
    const totalEl = tr.querySelector(".valor-total");

    if(!qtdEl || !totalEl) return false;

    const quantidade = parseFloat(qtdEl.innerText) || 0;
    const valorUnit = parseFloat(tr.dataset.valorUnitario) || 0;
    const descontoPercent = descontoEl ? (parseFloat(descontoEl.value) || 0) : 0;

    const subtotal = quantidade * valorUnit;
    const valorDesconto = subtotal * (descontoPercent / 100);
    const totalFinal = subtotal - valorDesconto;

    totalEl.innerText = formatCurrency(totalFinal > 0 ? totalFinal : 0);
    return true;
  }
  function recalcularLinha(tr){
    if(!calcularTotalLinha(tr)) return;
    atualizarResumo();
    calcularVolumeTotalPedido();
  }

  function bindRemover(tr) {
    const btn = tr.querySelector(".btn-remover-item");
    if (!btn) return;

    btn.addEventListener("click", function () {
      tr.remove();
      atualizarResumo();
      calcularVolumeTotalPedido();
    });
  }

  /* =====================================================
     AUTOCOMPLETE ITENS
  ===================================================== */
  function limparListaItens(listEl){
    if(!listEl) return;
    listEl.innerHTML = "";
    listEl.style.display = "none";
  }

  function escapeHtml(value = ""){
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function formatarDescricao(texto){
    if(!texto) return "";

    const index = texto.indexOf("(L)");
    if(index === -1) return escapeHtml(texto);

    const titulo = texto.substring(0, index).trim();
    const medidas = texto.substring(index).trim();

    return `
      <div class="item-nome-titulo">${escapeHtml(titulo)}</div>
      <div class="item-nome-medidas">${escapeHtml(medidas)}</div>
    `;
  }

  function toDateOnly(value){
    if(!value) return "";
    const date = new Date(value);
    if(Number.isNaN(date.getTime())) return "";
    return date.toISOString().slice(0, 10);
  }

  function selectedDate(){
    return document.getElementById("dataEvento")?.value
      || document.getElementById("dataEntrega")?.value
      || "";
  }

  function isDateInsidePedido(pedido = {}){
    const base = selectedDate();
    if(!base) return true;
    const alvo = toDateOnly(base);
    const inicio = toDateOnly(pedido.data_entrega || pedido.data_evento || pedido.data_hora);
    const fim = toDateOnly(pedido.data_coleta || pedido.data_evento || pedido.data_hora);
    if(!inicio && !fim) return true;
    return alvo >= (inicio || fim) && alvo <= (fim || inicio);
  }

  function isReservaAtiva(pedido = {}){
    const comercial = String(pedido.status_comercial || "").toLowerCase();
    const operacional = String(pedido.status || "").toLowerCase();
    return !["orcamento", "cancelado"].includes(comercial) && operacional !== "cancelado";
  }

  function calcularDisponibilidadeItem(item = {}, reservas = []){
    const totalEstoque = Number(item.estoque_total || 0);
    const totalManutencao = Number(item.estoque_manutencao || item.estoque_indisponivel || 0);
    const totalReservado = reservas.reduce((acc, reserva) => {
      const pedido = reserva.separacoes_pedidos || {};
      if(!isReservaAtiva(pedido) || !isDateInsidePedido(pedido)) return acc;
      return acc + Number(reserva.quantidade_solicitada || 0);
    }, 0);

    return Math.max(0, totalEstoque - totalReservado - totalManutencao);
  }

  function formatarQuantidadeDisponivel(value){
    const numero = Number(value || 0);
    return new Intl.NumberFormat("pt-BR", {
      maximumFractionDigits: 2
    }).format(numero);
  }

  async function anexarDisponibilidadeAosItens(itens = [], empresaId){
    if(!itens.length || !empresaId || !supabase) return itens;

    const ids = itens.map((item) => item.id).filter(Boolean);
    if(!ids.length){
      return itens.map((item) => ({
        ...item,
        disponibilidade_busca: calcularDisponibilidadeItem(item)
      }));
    }

    const { data, error } = await supabase
      .from("separacoes_itens")
      .select("item_id, quantidade_solicitada, separacoes_pedidos(data_evento, data_hora, data_entrega, data_coleta, status, status_comercial)")
      .eq("empresa_id", empresaId)
      .in("item_id", ids)
      .limit(1000);

    if(error){
      console.warn("Disponibilidade dos itens indisponivel:", error);
      return itens.map((item) => ({
        ...item,
        disponibilidade_busca: calcularDisponibilidadeItem(item)
      }));
    }

    const reservasPorItem = new Map();
    (data || []).forEach((reserva) => {
      const key = reserva.item_id;
      if(!reservasPorItem.has(key)) reservasPorItem.set(key, []);
      reservasPorItem.get(key).push(reserva);
    });

    return itens.map((item) => ({
      ...item,
      disponibilidade_busca: calcularDisponibilidadeItem(item, reservasPorItem.get(item.id) || [])
    }));
  }

  function renderizarListaItens(listEl, itens, onPick){
    if(!listEl) return;

    if(!itens || !itens.length){
      listEl.innerHTML = `
        <div class="item-autocomplete-empty">
          Nenhum item encontrado
        </div>
      `;
      listEl.style.display = "block";
      return;
    }

    listEl.innerHTML = "";

    itens.forEach(it => {
      const div = document.createElement("div");
      div.className = "item-autocomplete-item";
      const nome = it.descricao_total || it.produto || "-";
      const foto = it.foto_url || "";
      const disponivel = Number(it.disponibilidade_busca ?? 0);
      const disponivelTexto = formatarQuantidadeDisponivel(disponivel);
      const badgeClass = disponivel > 0 ? "is-available" : "is-unavailable";
      const badgeText = disponivel > 0 ? `${disponivelTexto} disponivel` : "Indisponivel";
      div.innerHTML = `
        <div class="item-autocomplete-thumb">
          ${foto ? `<img src="${escapeHtml(fotoLeve(foto))}" loading="lazy" decoding="async" alt="${escapeHtml(nome)}">` : `<span>Sem foto</span>`}
        </div>
        <div class="item-autocomplete-info">
          <div class="item-autocomplete-name">
            ${formatarDescricao(nome)}
          </div>
          <div class="item-autocomplete-meta">
            <span>${it.codigo ? `Cod: ${escapeHtml(it.codigo)}` : "Sem codigo"}</span>
            <em class="item-autocomplete-stock ${badgeClass}">${escapeHtml(badgeText)}</em>
          </div>
        </div>
      `;

      div.addEventListener("click", () => onPick(it));
      listEl.appendChild(div);
    });

    listEl.style.display = "block";
  }

  function aplicarItemNaLinha(tr, it){
    if(!tr || !it) return;
    if(anoItens === null && dataPrecos()) anoItens = anoDoEvento(dataPrecos());

    tr.dataset.itemId = it.id;
    tr.dataset.codigoItem = it.codigo || "";
    tr.dataset.valorUnitario = Number(it.valor_locacao || 0);
    tr.dataset.valorReposicao = Number(it.valor_reposicao || 0);
    tr.dataset.volume = Number(it.volume_cubico || 0);

    const nomeEl = tr.querySelector(".nome-item");
    if(nomeEl){
      nomeEl.innerHTML = formatarDescricao(
        it.descricao_total || it.produto || ""
      );
    }

    const unitEl = tr.querySelector(".valor-unitario");
    if(unitEl) unitEl.innerText = formatCurrency(tr.dataset.valorUnitario);

    const repEl = tr.querySelector(".valor-reposicao");
    if(repEl) repEl.innerText = formatCurrency(tr.dataset.valorReposicao);

    const fotoBox = tr.querySelector(".foto-item");
    if(fotoBox){
      if(it.foto_url){
        fotoBox.innerHTML = `<img src="${escapeHtml(fotoLeve(it.foto_url))}" alt="">`;
      } else {
        fotoBox.innerHTML = "";
      }
    }

    recalcularLinha(tr);

    const listEl = tr.querySelector(".item-autocomplete-list");
    limparListaItens(listEl);
  }

  let timeoutBuscaItem;

  function bindAutocompleteItem(tr, tipoFiltro){
    const nomeEl = tr.querySelector(".nome-item");
    const listEl = tr.querySelector(".item-autocomplete-list");
    if(!nomeEl || !listEl) return;

    nomeEl.addEventListener("input", () => {
      const termo = (nomeEl.innerText || "").trim();

      clearTimeout(timeoutBuscaItem);

      if(termo.length < 2){
        limparListaItens(listEl);
        return;
      }

      timeoutBuscaItem = setTimeout(async () => {

        const empresaId = window.__CONTEXT?.empresa_id;
        if(!empresaId){
          console.warn("empresa_id não encontrado no contexto.");
          return;
        }

        const busca = termo.replace(/[%_,()]/g, " ").replace(/\s+/g, " ").trim();
        if(busca.length < 2){
          limparListaItens(listEl);
          return;
        }

        const { data, error } = await supabase
          .from("itens")
          .select("id, codigo, produto, descricao_total, valor_locacao, valor_reposicao, volume_cubico, foto_url, estoque_total, estoque_manutencao, estoque_indisponivel")
          .eq("empresa_id", empresaId)
          .eq("ativo", true)
          .eq("tipo", tipoFiltro)
          // "Locar somente no kit": o item não pode ser adicionado avulso a um
          // pedido — só pode aparecer como componente de um kit já montado.
          // Kits em si (tipo="Kit") sempre têm locar_somente_kit=false, então
          // esse filtro não os afeta.
          .eq("locar_somente_kit", false)
          .or(`descricao_total.ilike.%${busca}%,produto.ilike.%${busca}%,codigo.ilike.%${busca}%`)
          .limit(12);

        if(error){
          console.error("Erro ao buscar itens:", error);
          return;
        }

        try {
          const precificados = await window.pedidoItensComPrecosEvento(data || [], { exigir: false });
          const itensComDisponibilidade = await anexarDisponibilidadeAosItens(precificados, empresaId);
          renderizarListaItens(listEl, itensComDisponibilidade, async (it) => {
            try {
              await window.__pedidoGarantirPrecosEvento();
              const [atual] = await window.pedidoItensComPrecosEvento([it]);
              aplicarItemNaLinha(tr, atual);
            } catch(error) { avisar(error.message, 'Tabela de preços', 'aviso'); }
          });
        } catch(error) { limparListaItens(listEl); avisar(error.message, 'Tabela de preços', 'aviso'); }

      }, 250);
    });

    document.addEventListener("click", (e) => {
      if(!e.target.closest(".item-autocomplete-wrapper")){
        limparListaItens(listEl);
      }
    });
  }

  /* =====================================================
     ADICIONAR ITEM
  ===================================================== */
  addItemBtn.addEventListener("click", function () {

    const valorUnitarioOficial = 0;
    const valorReposicaoOficial = 0;

    const tr = document.createElement("tr");
    tr.classList.add("item-row");

    tr.dataset.valorUnitario = valorUnitarioOficial;
    tr.dataset.valorReposicao = valorReposicaoOficial;
    tr.dataset.volume = 0;

    tr.innerHTML = `
<td class="acao-col">
  <div class="acoes-linha">
    <span class="drag-handle">≡</span>
    <button class="btn-remover-item" type="button">✕</button>
</td>

<td class="qtd" contenteditable="true">1</td>

<td>
  <div class="foto-item"></div>
</td>

<td>
  <div class="item-autocomplete-wrapper">
    <div class="nome-item" contenteditable="true" data-placeholder="Preencha o nome do item"></div>
    <div class="item-autocomplete-list"></div>
  </div>
</td>

<td class="valor valor-unitario">
  ${formatCurrency(valorUnitarioOficial)}
</td>

<td class="valor">
  <input 
    type="number"
    class="input-desconto"
    value="0"
    min="0"
    max="100"
    step="1"
  >
</td>

<td class="valor valor-total">
  R$ 0,00
</td>

<td class="valor valor-reposicao">
  ${formatCurrency(valorReposicaoOficial)}
</td>
    `;

    tbody.appendChild(tr);

    const qtd = tr.querySelector(".qtd");
    const desconto = tr.querySelector(".input-desconto");

    qtd.addEventListener("input", () => recalcularLinha(tr));
    desconto.addEventListener("input", () => recalcularLinha(tr));

    bindAutocompleteItem(tr, "Item");
    bindRemover(tr);
    recalcularLinha(tr);

  });


  // Vitrine comercial integrada às linhas e cálculos existentes do pedido.
  const vitrine = document.createElement('section');
  vitrine.className='pedido-vitrine';
  vitrine.innerHTML='<div class="vitrine-cabecalho"><span>ACERVO PARA O SEU EVENTO</span><h2>Escolha as peças do pedido</h2><p>Explore o acervo e adicione as quantidades à sua seleção.</p></div><div class="vitrine-filtros"><input type="search" placeholder="Pesquisar nome ou código" aria-label="Pesquisar produtos"><select aria-label="Categoria"><option value="">Todas as categorias</option></select><button type="button" class="vitrine-atualizar">Atualizar disponibilidade</button></div><div class="vitrine-grade" aria-live="polite"></div><div class="vitrine-paginacao"><button type="button">Anterior</button><span></span><button type="button">Próxima</button></div>';
  document.querySelector('.pedido-items-panel')?.before(vitrine);
  const grade=vitrine.querySelector('.vitrine-grade'),busca=vitrine.querySelector('input'),categoria=vitrine.querySelector('select'),pag=vitrine.querySelector('.vitrine-paginacao');
  let pagina=0,sequencia=0,timerVitrine;
  async function carregarVitrine(){
    const seq=++sequencia,empresa=window.__CONTEXT?.empresa_id;
    if(!empresa){grade.innerHTML='<p>Entre na empresa para visualizar o acervo.</p>';return;}
    grade.innerHTML='<p>Carregando acervo...</p>';
    let consulta=supabase.from('itens').select('id,codigo,produto,descricao_total,valor_locacao,valor_reposicao,volume_cubico,foto_url,estoque_total,estoque_manutencao,estoque_indisponivel,categoria').eq('empresa_id',empresa).eq('ativo',true).eq('tipo','Item').eq('locar_somente_kit',false).order('produto').range(pagina*12,pagina*12+12);
    const termo=busca.value.replace(/[%_,()]/g,' ').trim();
    if(termo)consulta=consulta.or('produto.ilike.%'+termo+'%,descricao_total.ilike.%'+termo+'%,codigo.ilike.%'+termo+'%');
    if(categoria.value)consulta=consulta.eq('categoria',categoria.value);
    const {data,error}=await consulta;if(seq!==sequencia)return;
    if(error){grade.innerHTML='<p>Não foi possível carregar o acervo. Tente atualizar.</p>';return;}
    const temProxima=(data || []).length>12;
    let itens;
    try { itens=await anexarDisponibilidadeAosItens(await window.pedidoItensComPrecosEvento((data || []).slice(0,12), { exigir: false }),empresa); }
    catch(error){grade.textContent=error.message;return;}
    if(seq!==sequencia)return;
    grade.innerHTML=itens.length?itens.map((it,index)=>'<article class="vitrine-produto"><div class="vitrine-foto">'+(it.foto_url?'<img loading="lazy" src="'+escapeHtml(fotoLeve(it.foto_url))+'" alt="'+escapeHtml(it.produto || '')+'">':'<span>Sem foto</span>')+'<span class="vitrine-codigo">'+escapeHtml(it.codigo || '')+'</span></div><div class="vitrine-produto-info"><h3>'+escapeHtml(it.produto || it.descricao_total || 'Item')+'</h3><div class="vitrine-preco"><strong>'+(it.valor_locacao == null ? 'Preço não cadastrado' : formatCurrency(it.valor_locacao))+'</strong><small>'+formatarQuantidadeDisponivel(it.disponibilidade_busca || 0)+' disponíveis</small></div><div class="vitrine-selecionar"><input type="number" min="1" step="1" value="1" aria-label="Quantidade de '+escapeHtml(it.produto || 'item')+'"><button type="button" data-index="'+index+'">Adicionar</button></div></div></article>').join(''):'<p>Nenhum item encontrado para esta pesquisa.</p>';
    grade.querySelectorAll('button').forEach(button=>button.onclick=async()=>{
      const it=itens[Number(button.dataset.index)],qtd=Number(button.previousElementSibling.value);
      if(!Number.isInteger(qtd)||qtd<1){button.previousElementSibling.reportValidity();return;}
      try {
        await window.__pedidoGarantirPrecosEvento();
        const [atual] = await window.pedidoItensComPrecosEvento([it]);
        addItemBtn.click();const tr=tbody.querySelector('tr.item-row:last-child');if(!tr)return;
        aplicarItemNaLinha(tr,atual);tr.querySelector('.qtd').innerText=String(qtd);recalcularLinha(tr);
      } catch(error) { avisar(error.message, 'Tabela de preços', 'aviso'); return; }
      button.textContent='Adicionado';setTimeout(()=>button.textContent='Adicionar',1200);
    });
    pag.children[0].disabled=pagina===0;pag.children[2].disabled=!temProxima;pag.children[1].textContent='Página '+(pagina+1);
  }
  busca.oninput=()=>{clearTimeout(timerVitrine);timerVitrine=setTimeout(()=>{pagina=0;carregarVitrine();},300);};
  categoria.onchange=()=>{pagina=0;carregarVitrine();};
  pag.children[0].onclick=()=>{if(pagina>0){pagina--;carregarVitrine();}};pag.children[2].onclick=()=>{pagina++;carregarVitrine();};
  vitrine.querySelector('.vitrine-atualizar').onclick=carregarVitrine;
  async function iniciarVitrine(){
    const empresa=window.__CONTEXT?.empresa_id;
    if(empresa){const {data}=await supabase.from('itens').select('categoria').eq('empresa_id',empresa).eq('ativo',true).eq('tipo','Item').limit(2000);[...new Set((data || []).map(i=>i.categoria).filter(Boolean))].sort().forEach(c=>{const o=document.createElement('option');o.value=c;o.textContent=c;categoria.appendChild(o);});}
    carregarVitrine();
  }

  window.pedidoAdicionarDoCatalogo = async function(id){
    const empresa=window.__CONTEXT?.empresa_id;if(!empresa)throw Error('Empresa não identificada.');
    // Componentes (out/2026) entram avulsos no pedido comercial mesmo marcados "locar somente no kit".
    const {data:it,error}=await supabase.from('itens').select('id,codigo,produto,descricao_total,valor_locacao,valor_reposicao,volume_cubico,foto_url,tipo,locar_somente_kit').eq('id',id).eq('empresa_id',empresa).eq('ativo',true).single();
    if(error || !it || (it.locar_somente_kit && it.tipo!=='Componente'))throw Error('Este item não está disponível para adicionar avulso.');
    await window.__pedidoGarantirPrecosEvento();
    const existente=Array.from(tbody.querySelectorAll('tr.item-row')).find(tr=>tr.dataset.itemId===id);
    if(existente){const qtd=existente.querySelector('.qtd');qtd.innerText=String((Number(qtd.innerText)||0)+1);recalcularLinha(existente);return;}
    const [precificado] = await window.pedidoItensComPrecosEvento([it]);
    addItemBtn.click();const tr=tbody.querySelector('tr.item-row:last-child');aplicarItemNaLinha(tr,precificado);recalcularLinha(tr);
  };

  window.pedidoMetadadosCatalogo = () => ({
    noivos: document.getElementById('clienteInput')?.value || 'Novo pedido',
    data_evento: document.getElementById('dataEvento')?.value || null,
    data_evento_fim: document.querySelector('.evento-fim-item:not([hidden]) #dataEventoFim')?.value || null,
    local_evento: document.getElementById('localInput')?.value || ''
  });
  window.pedidoProjetoCatalogo = () => {
    const salvo=window.__pedidoProjetoComercial || window.__PEDIDO_DADOS_ATUAL?.observacoes?.projeto_comercial;
    if(salvo)return structuredClone({...salvo,...window.pedidoMetadadosCatalogo()});
    const itens=Array.from(tbody.querySelectorAll('tr.item-row')).filter(tr=>tr.dataset.itemId).map(tr=>({item_id:tr.dataset.itemId,quantidade:Number(tr.querySelector('.qtd')?.innerText)||1}));
    return {id:window.__PEDIDO_ATUAL_ID || crypto.randomUUID(),...window.pedidoMetadadosCatalogo(),status:'rascunho',dados:{ambientes:itens.length?[{id:crypto.randomUUID(),nome:'Evento',itens,renders:[],notas:''}]:[],plantas:[]}};
  };
  let sincronizacao=Promise.resolve(), assinaturaAplicada='';
  // Troca de aba (out/2026): antes cada item regravava a linha e recalculava resumo, parcelas e frete (com ida ao banco)
  // UMA VEZ POR ITEM, mesmo sem nada mudar. Agora: nada mudou → não mexe na tela; mudou → só as linhas diferentes, e os
  // totais/frete uma vez só no fim.
  window.pedidoSincronizarProjetoCatalogo = project => {
    const snapshot=structuredClone(project);
    try{ const temItens=(snapshot?.dados?.ambientes||[]).some(a=>(a.itens||[]).length); if((window.__pedidoProjetoComercial||temItens) && JSON.stringify(window.__pedidoProjetoComercial?.dados||null)!==JSON.stringify(snapshot?.dados||null)) window.__pedidoHouveEdicao?.(); }catch{}
    sincronizacao=sincronizacao.catch(()=>{}).then(async()=>{
      const d=snapshot?.dados||{};
      const assinatura=JSON.stringify([(d.ambientes||[]).map(a=>(a.itens||[]).map(i=>[i.item_id,i.quantidade,i.personalizacao_id||'',i.personalizacao_valor||0])),d.servicos||[],d.terceirizados||[]]);
      const linhasAtuais=Array.from(tbody.querySelectorAll('tr.item-row')).filter(tr=>tr.dataset.itemId).length;
      if(assinatura===assinaturaAplicada && linhasAtuais){window.__pedidoProjetoComercial=snapshot;return;}
      let mudou=false;
      const quantidades=new Map();
      for(const amb of snapshot.dados.ambientes)for(const item of amb.itens){
        const qtd=Number(item.quantidade);if(!Number.isFinite(qtd)||qtd<=0)continue;
        const id=String(item.item_id);quantidades.set(id,(quantidades.get(id)||0)+qtd);
      }
      for(const [id,qtd] of quantidades){
        let tr=Array.from(tbody.querySelectorAll('tr.item-row')).find(row=>row.dataset.itemId===id);
        if(!tr){await window.pedidoAdicionarDoCatalogo(id);tr=Array.from(tbody.querySelectorAll('tr.item-row')).find(row=>row.dataset.itemId===id);mudou=true;}
        if(!tr)throw Error('Não foi possível sincronizar um item do pedido.');
        const qtdEl=tr.querySelector('.qtd');
        if(qtdEl.innerText.trim()!==String(qtd)){qtdEl.innerText=String(qtd);calcularTotalLinha(tr);mudou=true;}
      }
      for(const tr of tbody.querySelectorAll('tr.item-row'))if(tr.dataset.itemId&&!quantidades.has(tr.dataset.itemId)){tr.remove();mudou=true;}
      window.__pedidoProjetoComercial=snapshot;
      atualizarResumo();
      if(mudou)calcularVolumeTotalPedido();
      assinaturaAplicada=assinatura;
    });
    return sincronizacao;
  };
  // Grava o projeto do pedido (renderizações, cenas, ambientes) direto no pedido já salvo, sem esperar "Salvar pedido"
  // (out/2026): a renderização com IA que termina depois de salvar, ou com a pessoa já fora da tela, não se perde mais.
  window.__pedidoGravarProjetoComercial = async (snapshot = null) => {
    await sincronizacao;
    const pedidoId=window.__PEDIDO_ATUAL_ID, projeto=structuredClone(snapshot || window.__pedidoProjetoComercial);
    const empresaId=window.__CONTEXT?.empresa_id || sessionStorage.getItem('empresa_id');
    if(!pedidoId || !projeto || !empresaId || !window.supabaseClient) return false;
    const { data, error } = await window.supabaseClient.rpc('pedido_salvar_projeto_comercial',{ p_empresa_id: empresaId, p_pedido_id: pedidoId, p_projeto: projeto });
    if(error) throw error;
    if(window.__PEDIDO_DADOS_ATUAL){ window.__PEDIDO_DADOS_ATUAL.observacoes = { ...(window.__PEDIDO_DADOS_ATUAL.observacoes || {}), projeto_comercial: projeto }; }
    return Boolean(data);
  };
  vitrine.querySelector('.vitrine-cabecalho').innerHTML='<button type="button" class="comercial-ver-selecao">Ver seleção do pedido</button>';
  vitrine.querySelector('.comercial-ver-selecao').onclick=()=>document.querySelector('.pedido-items-panel').scrollIntoView({behavior:'smooth'});
  vitrine.querySelector('.vitrine-filtros').hidden=true;grade.hidden=true;pag.hidden=true;
  const catalogo=document.createElement('iframe');catalogo.className='pedido-catalogo-real';catalogo.allow='microphone; fullscreen; clipboard-write';catalogo.title='Catálogo comercial';
  catalogo.dataset.src='../Catalogo/catalogo.html?comercial=pedido';vitrine.appendChild(catalogo);
  iniciarEntradaComercial(vitrine);


  window.__restaurarItensPedido = function restaurarItensPedido(itens = []) {
    tbody.innerHTML = "";
    anoItens = dataPrecos() ? anoDoEvento(dataPrecos()) : null;

    const aplicarObservacaoOperacional = (tr, observacao = null) => {
      const destinos = observacao?.destinos || {};
      const observacoes = observacao?.observacoes || {};
      const textoLegado = String(observacao?.texto || "").trim();
      const separacaoTexto = String(observacoes.separacao || (!observacoes.separacao && destinos.separacao !== false ? textoLegado : "")).trim();
      const entregaTexto = String(observacoes.entrega || (!observacoes.entrega && destinos.entrega ? textoLegado : "")).trim();
      tr.dataset.obsSeparacaoTexto = separacaoTexto;
      tr.dataset.obsEntregaTexto = entregaTexto;
      tr.dataset.obsTexto = separacaoTexto || entregaTexto;
      tr.dataset.obsSeparacao = separacaoTexto ? "1" : "0";
      tr.dataset.obsEntrega = entregaTexto ? "1" : "0";
      tr.classList.toggle("has-operational-note", Boolean(separacaoTexto || entregaTexto));
    };

    itens.forEach((item) => {
      addItemBtn.click();
      const tr = Array.from(tbody.querySelectorAll("tr.item-row")).at(-1);
      if(!tr) return;

      aplicarItemNaLinha(tr, {
        id: item.item_id || item.id,
        codigo: item.codigo_item || item.codigo || "",
        produto: item.item_nome || item.produto || "Item",
        descricao_total: item.item_nome || item.descricao_total || item.produto || "Item",
        foto_url: item.foto_url || "",
        valor_locacao: Number(item.valor_locacao || 0),
        valor_reposicao: Number(item.valor_reposicao || 0),
        volume_cubico: Number(item.volume_cubico || 0)
      });

      const qtdEl = tr.querySelector(".qtd");
      if(qtdEl) qtdEl.innerText = String(Number(item.quantidade_solicitada || item.quantidade || 1));
      aplicarObservacaoOperacional(tr, item.observacao_operacional || null);
      recalcularLinha(tr);
    });

    atualizarResumo();
    calcularVolumeTotalPedido();
    window.__pedidoAtualizarTabelaPrecos?.();
  };
  /* =====================================================
     ADICIONAR ESPAÇO
  ===================================================== */
  function adicionarEspaco() {

    const tr = document.createElement("tr");
    tr.classList.add("linha-espaco");

    tr.innerHTML = `
<td class="acao-col">
  <div class="acoes-linha">
    <span class="drag-handle">≡</span>
    <button class="btn-remover-espaco" type="button">✕</button>
  </div>
</td>

<td colspan="7">
  <div class="espaco-wrapper">
    <div class="nome-espaco-input" contenteditable="true">
      NOVO ESPAÇO
    </div>
  </div>
</td>
    `;

    tbody.appendChild(tr);

    tr.querySelector(".btn-remover-espaco")
      ?.addEventListener("click", () => {
        tr.remove();
        atualizarResumo();
        calcularVolumeTotalPedido();
      });
  }

  if (addEspacoBtn) {
    addEspacoBtn.addEventListener("click", adicionarEspaco);
  }

  if(addPersonalizacaoBtn){
  addPersonalizacaoBtn.addEventListener("click", adicionarPersonalizacao);
}
/* =====================================================
   ADICIONAR PERSONALIZAÇÃO
===================================================== */

async function adicionarPersonalizacao(){

  const empresaId = window.__CONTEXT?.empresa_id;

  if(!empresaId){
    avisar("Empresa não encontrada.", "Erro", "erro");
    return;
  }

  const { data, error } = await supabase
    .from("personalizacoes")
    .select("id, tipo, vinculo_nome, preco_sugerido")
    .eq("empresa_id", empresaId)
    .eq("status","ATIVO")
    .order("tipo");

  if(error){
    console.error(error);
    return;
  }

  if(!data || !data.length){
    avisar("Nenhuma personalização cadastrada.");
    return;
  }

const options = data.map(p => {

  const nomeSemMedida = (p.vinculo_nome || "").split("(L)")[0].trim();

  return `
    <option value="${p.id}" data-preco="${p.preco_sugerido}">
      ${p.tipo} — ${nomeSemMedida}
    </option>
  `;

}).join("");

  const tr = document.createElement("tr");
  tr.classList.add("item-row","item-personalizacao");

  tr.dataset.valorUnitario = 0;
  tr.dataset.valorReposicao = 0;
  tr.dataset.volume = 0;

  function atualizarDescricao(){

  const tecido = tr.querySelector(".input-tecido")?.value || "";
  const cor = tr.querySelector(".input-cor")?.value || "";
  const obs = tr.querySelector(".input-obs")?.value || "";

  let texto = "";

  if(tecido) texto += `Tecido: ${tecido}`;

  if(cor) texto += (texto ? " • " : "") + `Cor: ${cor}`;

  if(obs) texto += (texto ? " • " : "") + obs;

const detalhe = tr.querySelector(".detalhe-personalizacao");

if(detalhe){
  detalhe.innerText = texto;
}

}

tbody.appendChild(tr);

tr.innerHTML = `

<td class="acao-col">
  <div class="acoes-linha">
    <span class="drag-handle">≡</span>
    <button class="btn-remover-item" type="button">✕</button>
  </div>
</td>

<td class="qtd" contenteditable="true">1</td>

<td></td>

<td class="td-item">

<div class="item-container">

  <div class="item-autocomplete-wrapper">

    <div class="nome-item-card">

      <select class="nome-item select-personalizacao" required>

        <option value="" selected disabled>
          Selecionar personalização
        </option>

        ${options}

      </select>

      <div class="detalhe-personalizacao"></div>

    </div>

  </div>

  <div class="campos-personalizacao hidden">

    <input type="text" class="input-tecido" placeholder="Tecido">

    <input type="text" class="input-cor" placeholder="Cor">

    <input type="text" class="input-obs" placeholder="Observação">

  </div>

</div>

</td>

<td class="valor valor-unitario">
  R$ 0,00
</td>

<td class="valor">
  <input 
    type="number"
    class="input-desconto"
    value="0"
    min="0"
    max="100"
    step="1"
  >
</td>

<td class="valor valor-total">
  R$ 0,00
</td>

<td class="valor valor-reposicao">
  R$ 0,00
</td>

`;
tbody.appendChild(tr);

tr.addEventListener("input", function(e){

  if(
    e.target.classList.contains("input-tecido") ||
    e.target.classList.contains("input-cor") ||
    e.target.classList.contains("input-obs")
  ){
    atualizarDescricao();
  }

});
  tbody.appendChild(tr);
bindRemover(tr);
  tr.addEventListener("click", function(e){

  if(e.target.closest(".campos-personalizacao")) return;

  document.querySelectorAll(".campos-personalizacao")
    .forEach(el => el.classList.add("hidden"));

  const campos = tr.querySelector(".campos-personalizacao");

  campos.classList.remove("hidden");

});

  const select = tr.querySelector(".select-personalizacao");

select.addEventListener("change", function(){

  const option = this.selectedOptions[0];
  if(!option.value) return;

  const preco = Number(option.dataset.preco || 0);

  tr.dataset.valorUnitario = preco;

  tr.querySelector(".valor-unitario").innerText =
    formatCurrency(preco);

  const campos = tr.querySelector(".campos-personalizacao");
  const tecidoCampo = tr.querySelector(".campo-tecido");

  const texto = option.text.toLowerCase();

  campos.classList.remove("hidden");

  if(tecidoCampo){
    tecidoCampo.style.display = "none";

    if(texto.includes("forração")){
      tecidoCampo.style.display = "block";
    }
  }

  /* =========================
     RECALCULA LINHA
  ========================= */

  recalcularLinha(tr);

});

}

  /* =====================================================
     SORTABLE
  ===================================================== */
  const iniciarOrdenacao = () => {
  if (window.Sortable && tbody && !tbody.__sortable) {
    tbody.__sortable = true;
    new Sortable(tbody, {
      animation: 150,
      filter: "button,input,select,textarea,[contenteditable='true'],.item-autocomplete-wrapper,.item-autocomplete-list,.acoes-linha",
      preventOnFilter: false,
      ghostClass: "drag-ghost",
      chosenClass: "drag-chosen",
      onStart: function () {
        window.__pedidoOrdenacaoManual = true;
      },
      onEnd: function () {
        window.__pedidoOrdenacaoManual = true;
        atualizarResumo();
        calcularVolumeTotalPedido();
        window.__salvarOrdemPedido?.();
      }
    });
  }
  };
  if (window.Sortable) iniciarOrdenacao();
  else if (tbody && window.AcervoPerformance) tbody.addEventListener('pointerenter', () => {
    window.AcervoPerformance.loadScript('https://cdn.jsdelivr.net/npm/sortablejs@1.15.2/Sortable.min.js').then(iniciarOrdenacao).catch(console.warn);
  }, { once: true });

/* =====================================================
   START
===================================================== */

window.atualizarResumoGlobal = atualizarResumo;

atualizarResumo();
calcularVolumeTotalPedido();
}document.addEventListener("click", function(e){

  if(!e.target.closest(".item-personalizacao")){

    document.querySelectorAll(".campos-personalizacao")
      .forEach(el => el.classList.add("hidden"));

  }

});
if(!window.__orcamentoToggleLoaded){

  document.addEventListener("click", function(e){

    const header = e.target.closest(".orcamento-header");
    if(!header) return;

    const container = header.parentElement;
    const content = container.querySelector('.orcamento');
    const btn = header.querySelector('.btn-minimizar');

    if(!content) return;

    content.classList.toggle('hidden');

    btn.textContent = content.classList.contains('hidden') ? '+' : '—';

  });

  window.__orcamentoToggleLoaded = true;
}
