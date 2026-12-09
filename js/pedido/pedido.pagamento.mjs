import {redistribuirParcelas} from "./pedido.parcelas-auto.mjs?v=20261109";
import { iniciarSaldoClientePedido } from './pedido.saldo-cliente.mjs?v=20261117-card-abatimentos';
/* =====================================================
   PAGAMENTO - EASYLOC
===================================================== */

import { formatCurrency } from "./pedido.utils.mjs";
import { colorirValor } from './pedido.valores-ui.mjs';
import {AREAS_DESCONTO,baseAreaDesconto,descontoNaBaseBV,descontarComponente,descontosPorArea,totalDescontoComercial} from './pedido.desconto-area.mjs?v=20261118-resumo-areas';

export function initPagamento(){
  const metodoEl = document.getElementById("pagamentoMetodo");
  const entradaEl = document.getElementById("pagamentoEntradaPercent");
  const parcelasEl = document.getElementById("pagamentoParcelas");
  const dataEntradaEl = document.getElementById("pagamentoDataBase");
  const diaFixoEl = document.getElementById("pagamentoDiaFixo");
  const descontoComercialEl = document.getElementById("pagamentoDescontoComercial");
  const camposDesconto=Array.from(document.querySelectorAll('[data-desconto-area]'));
  const bvTotalEl = document.getElementById("bvTotal");
  const bvAbatidoEl = document.getElementById("bvAbatido");
  const creditoClienteEl = document.getElementById("pagamentoCreditoCliente");

  const tbody = document.getElementById("cronogramaParcelas");
  const resumoFaltaDistribuirEl = document.getElementById("pgResumoFaltaDistribuir");
  const btnAdicionarAbatimento = document.getElementById("btnAdicionarAbatimento");
  const abatimentoPopover = document.getElementById("pagamentoAbatimentoPopover");
  const abatimentoBVEl = document.getElementById("pagamentoAbatimentoBV");
  const abatimentoCreditoEl = document.getElementById("pagamentoAbatimentoCredito");
  const btnConfirmarAbatimento = document.getElementById("btnConfirmarAbatimento");

  const totalContratoEl = document.getElementById("pgTotalContrato");
  const totalDescontosEl = document.getElementById("pgTotalDescontos");
  const totalCreditosEl = document.getElementById("pgTotalCreditos");
  const valorFinalEl = document.getElementById("pgValorFinal");
  const totalProgramadoEl = document.getElementById("pgTotalProgramado");
  const diferencaEl = document.getElementById("pgDiferenca");

  const btnLimpar = document.getElementById("btnLimparProgramacao");
  let cronogramaManual = false;
  let usoSaldoConta = false;

  if(!tbody){
    console.warn("Tabela de pagamento nao encontrada");
    return;
  }

  const saldoContaCliente = iniciarSaldoClientePedido();

  const moneyValue = (el) => {
    if(!el) return 0;
    if(el.type === 'number' || typeof el.value === 'number') return Math.max(0, Number(el.value) || 0);
    const raw = String(el.value ?? el.innerText ?? "")
      .replace("R$", "")
      .replace(/\./g, "")
      .replace(",", ".")
      .trim();
    return Math.max(0, Number(raw) || 0);
  };

  const dateToBR = (value) => {
    if(!value) return "-";
    const date = new Date(`${value}T00:00:00`);
    if(Number.isNaN(date.getTime())) return "-";
    return date.toLocaleDateString("pt-BR");
  };

  const configDescontos=()=>{
    if(!camposDesconto.length)return {descontoComercial:moneyValue(descontoComercialEl)};
    const descontosAreas=Object.fromEntries(camposDesconto.map(el=>[el.dataset.descontoArea,moneyValue(el)]));
    const ativos=Object.keys(descontosAreas).filter(area=>descontosAreas[area]>0);
    return {descontosAreas,descontoComercial:totalDescontoComercial({descontosAreas}),descontoComercialArea:ativos.length===1?ativos[0]:null};
  };

  const addMonths = (value, months, fixedDay) => {
    if(!value) return "";
    const date = new Date(`${value}T00:00:00`);
    if(Number.isNaN(date.getTime())) return "";

    date.setMonth(date.getMonth() + months);

    const day = Number(fixedDay || 0);
    if(day > 0){
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      date.setDate(Math.min(day, lastDay));
    }

    return date.toISOString().slice(0, 10);
  };

  const formasPagamento = [
    { value: "PIX", label: "PIX", icon: "qr-code" },
    { value: "Cartao", label: "Cartão de crédito", icon: "credit-card" },
    { value: "Boleto", label: "Boleto", icon: "barcode" },
    { value: "Transferencia", label: "Transferência", icon: "banknote" },
    { value: "Dinheiro", label: "Dinheiro", icon: "wallet" },
    { value: "A combinar", label: "A combinar", icon: "circle-ellipsis" }
  ];

  const metodoKey = (value = "") => normalizarStatus(value).replace(/\s+/g, "");

  const normalizarMetodo = (value = "") => {
    const key = metodoKey(value);
    if(key.includes("pix")) return "PIX";
    if(key.includes("cartao") || key.includes("credito")) return "Cartao";
    if(key.includes("boleto")) return "Boleto";
    if(key.includes("transferencia")) return "Transferencia";
    if(key.includes("dinheiro")) return "Dinheiro";
    return "A combinar";
  };

  const metodoConfig = (value = "") => {
    const normalizado = normalizarMetodo(value);
    return formasPagamento.find((forma) => forma.value === normalizado) || formasPagamento[0];
  };

  const metodoClass = (value = "") => normalizarMetodo(value).toLowerCase().replace(/\s+/g, "-");

  const metodoOptions = (selected) => {
    const normalizado = normalizarMetodo(selected);
    return formasPagamento.map((metodo) =>
      `<option value="${metodo.value}" ${metodo.value === normalizado ? "selected" : ""}>${metodo.label}</option>`
    ).join("");
  };

  const normalizarStatus = (status = "") => String(status || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

  const statusOptions = (selected = "Programado") => `
    ${["Programado", "Pago", "Pendente", "Cancelado"].map((status) =>
      `<option ${
        normalizarStatus(status) === normalizarStatus(selected) ||
        (status === "Pago" && isPago(selected))
          ? "selected"
          : ""
      }>${status}</option>`
    ).join("")}
  `;

  const refreshIcons = () => window.lucide?.createIcons?.();

  const isPago = (status = "") => ["pago", "paga", "recebido", "quitado", "liquidado", "baixado"].includes(normalizarStatus(status));
  const isCancelado = (status = "") => ["cancelado", "cancelada"].includes(normalizarStatus(status));

  const statusMeta = (row) => {
    // parcela com recebimento no Financeiro: quem manda é a conta a receber
    if(row?.dataset.travada) return Number(row.dataset.finAberto) <= 0.005 ? { key: "paid", label: "Pago" } : { key: "partial", label: "Pago em parte" };
    const status = row?.querySelector(".pg-status")?.value || row?.dataset.status || "Programado";
    const vencimento = row?.querySelector(".pg-vencimento")?.value || "";
    const valor = valorDaLinha(row);
    const recebido = recebidoDaLinha(row);
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const venc = vencimento ? new Date(`${vencimento}T00:00:00`) : null;
    const pagaPorBaixa = valor > 0 && recebido >= valor;
    const atrasada = venc && !Number.isNaN(venc.getTime()) && venc < hoje && !pagaPorBaixa && !isPago(status) && !isCancelado(status);

    if(isPago(status) || pagaPorBaixa) return { key: "paid", label: "Pago" };
    if(atrasada) return { key: "overdue", label: "Atrasado" };
    if(normalizarStatus(status).includes("pendente") || normalizarStatus(status).includes("abert")) {
      return { key: "open", label: "Em dia" };
    }
    if(isCancelado(status)) return { key: "canceled", label: "Cancelada" };
    return { key: "programmed", label: "Em dia" };
  };

  const valorDaLinha = (row) => moneyValue(row?.querySelector(".pg-valor"));

  const recebidoDaLinha = (row) => {
    const dataValue = row?.dataset.recebido;
    if(dataValue !== undefined && dataValue !== null && dataValue !== ""){
      const parsed = Number(dataValue);
      if(Number.isFinite(parsed)) return Math.max(0, parsed);
    }
    return isPago(row?.querySelector(".pg-status")?.value) ? valorDaLinha(row) : 0;
  };

  const atualizarLinhaVisual = (row) => {
    if(!row) return;

    const meta = statusMeta(row);
    row.classList.remove("is-paid", "is-partial", "is-open", "is-overdue", "is-programmed", "is-canceled");
    row.classList.add(`is-${meta.key}`);

    const valor = valorDaLinha(row);
    const recebido = recebidoDaLinha(row);
    const metodo = normalizarMetodo(row.querySelector(".pg-metodo")?.value || metodoEl?.value || "A combinar");
    const metodoAtual = metodoConfig(metodo);
    const recebidoEl = row.querySelector(".pg-recebido");
    const badge = row.querySelector(".pg-status-badge");
    const methodText = row.querySelector(".pg-metodo-text");
    const cobrancaButton = row.querySelector("[data-cobranca-parcela]");

    if(recebidoEl) recebidoEl.textContent = formatCurrency(recebido);
    if(methodText) methodText.textContent = metodoAtual.label;
    if(badge) {
      badge.className = `pg-status-badge ${meta.key}`;
      badge.textContent = meta.label;
    }
    if(cobrancaButton) {
      cobrancaButton.className = `pedido-cobranca-btn ${metodoClass(metodoAtual.value)}`;
      cobrancaButton.title = `Cobrança via ${metodoAtual.label}`;
      cobrancaButton.setAttribute("aria-label", `Cobrança via ${metodoAtual.label}`);
      cobrancaButton.innerHTML = `<i data-lucide="${metodoAtual.icon}"></i>`;
    }

    row.dataset.valor = String(valor);
    row.dataset.status = row.querySelector(".pg-status")?.value || "Programado";
    row.dataset.metodo = metodo;
  };

  /* Programação única do pedido (28/11/2026): as parcelas são do pedido inteiro, sem a divisão Locação / Frete /
     Montagem (cada parcela vira uma conta a receber com o valor total). Parcelas pagas antes da mudança continuam
     ligadas à conta antiga de uma divisão: a linha guarda data-componente (locacao/frete/montagem) e data-fin-parcela. */
  const COMPONENTES = [["locacao", "Locação"], ["frete", "Frete"], ["montagem", "Montagem"]];
  const LEGADO = ["locacao", "frete", "montagem"];
  const ehLegado = (row) => LEGADO.includes(row?.dataset.componente);
  const rotuloComponente = (comp) => (COMPONENTES.find(([k]) => k === comp) || [null, "Pagamento"])[1];
  const centavos = (v) => Math.round((Number(v) || 0) * 100) / 100;
  const linhasParcela = () => Array.from(tbody.querySelectorAll("tr.pg-linha"));
  const totalAProgramar = () => calcularTotais().valorFinal;

  const criarCard = () => {
    const card = document.createElement('section');
    card.className = 'pg-componente-card pg-card-unico'; card.dataset.componente = 'pedido';
    card.setAttribute('aria-label', 'Pagamentos do pedido');
    const head = document.createElement('header'); head.className = 'pg-grupo'; head.dataset.componente = 'pedido';
    head.innerHTML = '<div class="pg-grupo-head"><span class="pg-grupo-chip pedido">Pagamentos do pedido</span><span class="pg-grupo-total">Total <strong data-pg-grupo-valor>R$ 0,00</strong></span><span class="pg-grupo-falta" data-pg-grupo-falta></span><button type="button" class="pg-grupo-add" data-pg-add="pedido"><i data-lucide="plus"></i> Parcela</button></div>';
    card.append(head);
    const tabela = document.createElement('div'); tabela.className = 'pg-card-tabela';
    tabela.innerHTML = '<table class="cronograma-table"><thead><tr><th>Pagamento</th><th>Vencimento</th><th>Valor</th><th>Status</th><th>Forma</th><th>Cobrança</th><th>Ações</th></tr></thead><tbody data-pg-linhas="pedido"></tbody></table>';
    card.append(tabela);
    const vazio = document.createElement('p'); vazio.className = 'pg-card-vazio'; vazio.textContent = 'Nenhuma parcela programada.'; card.append(vazio);
    return card;
  };
  const garantirGrupos = () => { if (!tbody.querySelector('.pg-card-unico')) { tbody.innerHTML = ""; tbody.appendChild(criarCard()); } };
  const destinoLinhas = () => { garantirGrupos(); return tbody.querySelector('[data-pg-linhas="pedido"]'); };
  const montarTabela = (parcelas) => {
    tbody.innerHTML = "";
    const card = criarCard(); tbody.appendChild(card);
    parcelas.forEach((p) => card.querySelector('[data-pg-linhas]').appendChild(criarLinha(p)));
  };

  const atualizarTodasLinhas = () => {
    linhasParcela().forEach(atualizarLinhaVisual);
  };

  const atualizarSequencia = () => {
    const rows = linhasParcela();
    rows.forEach((row, index) => {
      const numeroEl = row.querySelector(".pg-numero");
      if (numeroEl) numeroEl.textContent = String(index + 1);
      const label = row.querySelector(".pg-parcela-label");
      if (label) label.textContent = rows.length === 1 ? "Pagamento" : "Pagamento " + (index + 1) + " de " + rows.length;
      const posEl = row.querySelector(".pg-parcela-pos");
      if (posEl) posEl.textContent = ehLegado(row) ? "pago antes como " + rotuloComponente(row.dataset.componente) : "";
    });
  };

  const atualizarGrupos = () => {
    const total = totalAProgramar();
    const programado = linhasParcela().reduce((s, row) => s + valorDaLinha(row), 0);
    const dif = centavos(total - programado);
    const grupo = tbody.querySelector(".pg-grupo"); if (!grupo) return;
    grupo.closest('.pg-componente-card').querySelector('.pg-card-vazio').hidden = linhasParcela().length > 0;
    const valorEl = grupo.querySelector("[data-pg-grupo-valor]"), faltaEl = grupo.querySelector("[data-pg-grupo-falta]");
    if (valorEl) valorEl.textContent = formatCurrency(total);
    if (faltaEl) {
      // frete zerado por falta de distância não é "Distribuído" (teste do usuário final, item 2)
      const v = window.__PEDIDO_VALORES || {};
      const freteSemCalculo = !(Number(v.frete) > 0) && Number(window.volumeTotalPedido || 0) > 0 && !(Number(window.kmPedido || 0) > 0) && window.__PEDIDO_LOGISTICA_MANUAL?.frete == null;
      faltaEl.textContent = freteSemCalculo ? "Frete não calculado" : Math.abs(dif) < 0.01 ? "Distribuído" : dif > 0 ? `Falta distribuir ${formatCurrency(dif)}` : `Passou ${formatCurrency(-dif)}`;
      faltaEl.className = "pg-grupo-falta " + (!freteSemCalculo && Math.abs(dif) < 0.01 ? "ok" : "pendente");
    }
  };

  const criarLinha = ({ numero, tipo, vencimento, valor, metodo, status = "Programado", recebido = "", componente = "pedido", fin_parcela = "" }) => {
    const tr = document.createElement("tr");
    tr.className = "pg-linha";
    tr.dataset.componente = LEGADO.includes(componente) ? componente : "pedido";
    if (LEGADO.includes(componente) && fin_parcela) tr.dataset.finParcela = String(fin_parcela);
    tr.dataset.recebido = recebido !== undefined && recebido !== null ? String(recebido) : "";
    const metodoInicial = normalizarMetodo(metodo);
    tr.innerHTML = `
      <td>
        <strong class="pg-parcela-label">${tipo}</strong>
        <span class="pg-numero sr-only">${numero}</span>
        <small class="pg-parcela-pos"></small>
      </td>
      <td><input class="el-input pg-vencimento" type="date" value="${vencimento || ""}"></td>
      <td contenteditable="true" class="pg-valor">${formatCurrency(valor)}</td>
      <td>
        <span class="pg-status-badge programmed">Em dia</span>
        <select class="pg-status sr-only" aria-label="Status da parcela">${statusOptions(status)}</select>
      </td>
      <td>
        <select class="pg-metodo pagamento-metodo-select" aria-label="Forma de pagamento da parcela">${metodoOptions(metodoInicial)}</select>
        <span class="pg-metodo-text sr-only">${metodoConfig(metodoInicial).label}</span>
        <span class="pg-recebido sr-only">R$ 0,00</span>
      </td>
      <td>
        <button type="button" class="pedido-cobranca-btn pix" data-cobranca-parcela title="Cobrança" aria-label="Cobrança">
          <i data-lucide="qr-code"></i>
        </button>
      </td>
      <td>
        <div class="pg-row-actions">
          <button type="button" class="pg-action-btn" data-pg-action="edit" title="Editar parcela" aria-label="Editar parcela">
            <i data-lucide="pencil"></i>
          </button>
          <button type="button" class="pg-action-btn danger" data-pg-action="remove" title="Remover parcela" aria-label="Remover parcela">
            <i data-lucide="trash-2"></i>
          </button>
        </div>
      </td>
    `;
    [...tr.cells].forEach((td,i)=>td.dataset.rotulo=['Parcela','Vencimento','Valor','Status','Forma','Cobrança','Ações'][i]);
    atualizarLinhaVisual(tr);
    return tr;
  };

  /* Parcela paga (out/2026): a situação vem das contas a receber (recebimento pela conciliação, caixa ou link do pedido).
     Com qualquer recebimento a parcela fica travada: o Financeiro não muda mais o valor nem o vencimento dela, e a posição
     dentro da divisão é o que liga a linha à conta a receber. O banco confere de novo ao salvar. */
  let titulosFin = [];
  const dadosDaLinha = (row) => ({
    tipo: row.querySelector(".pg-parcela-label")?.textContent?.trim() || "Pagamento",
    vencimento: row.querySelector(".pg-vencimento")?.value || "", valor: valorDaLinha(row),
    metodo: row.querySelector(".pg-metodo")?.value || "PIX", status: row.querySelector(".pg-status")?.value || "Programado",
    recebido: row.dataset.recebido ?? "", componente: row.dataset.componente || "pedido", fin_parcela: row.dataset.finParcela || ""
  });
  const temTravada = () => linhasParcela().some((row) => row.dataset.travada);
  // chave que liga a linha à conta a receber: "pedido:N" (N = posição entre as parcelas do pedido) ou "divisão:N" (antigas)
  const chavesDasLinhas = (rows) => {
    const pos = {};
    return rows.map((row) => {
      const comp = row.dataset.componente || "pedido";
      pos[comp] = (pos[comp] || 0) + 1;
      return comp + ":" + (comp !== "pedido" && row.dataset.finParcela ? row.dataset.finParcela : pos[comp]);
    });
  };
  const marcarPagas = () => {
    const pagos = titulosFin.filter((t) => Number(t.recebido) > 0);
    const rows = linhasParcela(), chaves = chavesDasLinhas(rows);
    const ultimaPedido = Math.max(0, ...pagos.filter((t) => t.componente === "pedido").map((t) => t.parcela));
    let posPedido = 0;
    rows.forEach((row, i) => {
      const t = pagos.find((x) => x.componente + ":" + x.parcela === chaves[i]);
      if (!ehLegado(row)) posPedido += 1;
      // tirar uma parcela do pedido antes de uma paga mudaria a posição da paga
      const remover = row.querySelector('[data-pg-action="remove"]');
      if (remover) remover.hidden = Boolean(t) || ehLegado(row) || posPedido < ultimaPedido;
      if (!t) return;
      row.dataset.travada = "1";
      row.dataset.finAberto = String(t.aberto);
      row.classList.add("pg-travada");
      row.title = "Pagamento com recebimento no Financeiro: não pode ser alterado.";
      const venc = row.querySelector(".pg-vencimento"), valor = row.querySelector(".pg-valor"), metodo = row.querySelector(".pg-metodo");
      if (venc) { venc.value = t.vencimento; venc.disabled = true; }
      if (valor) { valor.textContent = formatCurrency(Number(t.valor)); valor.contentEditable = "false"; }
      if (metodo) metodo.disabled = true;
      row.querySelector("[data-cobranca-parcela]")?.setAttribute("hidden", "");
      row.querySelector('[data-pg-action="edit"]')?.setAttribute("hidden", "");
      atualizarLinhaVisual(row);
    });
  };
  const carregarTitulos = async () => {
    const pedido = window.__PEDIDO_ATUAL_ID;
    if(!pedido || !window.supabaseClient) return;
    const { data, error } = await window.supabaseClient.from("fin_receber").select("componente,parcela,valor,recebido,aberto,vencimento,forma,status")
      .eq("pedido_id", pedido).eq("origem", "pedido").neq("status", "cancelado");
    if(error){ console.warn("Parcelas pagas:", error.message); return; }
    titulosFin = data || [];
    marcarPagas();
    atualizarSequencia();
    atualizarResumo();
    refreshIcons();
  };
  document.addEventListener("visibilitychange", () => { if(!document.hidden) carregarTitulos(); });

  const abrirCobrancaParcela = (button) => {
    const tr = button?.closest("tr");
    const rows = linhasParcela();
    const index = rows.indexOf(tr);
    const pedidoId = window.__PEDIDO_ATUAL_ID || null;
    const metodo = normalizarMetodo(tr?.querySelector(".pg-metodo")?.value || "PIX");
    const metodoAtual = metodoConfig(metodo);

    if(!pedidoId){
      if(typeof window.alerta === "function"){
        window.alerta("Salve o pedido antes de gerar a cobrança.", "Cobrança", "aviso");
      }else{
        alert("Salve o pedido antes de gerar a cobrança.");
      }
      return;
    }

    if(metodo !== "PIX"){
      const mensagem = `Cobrança por ${metodoAtual.label} ainda não está integrada neste fluxo.`;
      if(typeof window.alerta === "function"){
        window.alerta(mensagem, "Cobrança", "aviso");
      }else{
        alert(mensagem);
      }
      return;
    }

    if(!window.EasyLocPix?.open){
      if(typeof window.alerta === "function"){
        window.alerta("Fluxo PIX indisponivel neste momento.", "PIX", "erro");
      }
      return;
    }

    const numeroPedido = document.getElementById("orcamentoNumero")?.textContent?.trim() || "";
    const cliente = document.getElementById("clienteInput")?.value?.trim() || "Cliente nao informado";
    const clienteId = document.getElementById("clienteIdHidden")?.value || null;
    const contato = document.getElementById("telefoneInput")?.value?.trim() || "";
    const parcelaNumero = tr?.querySelector(".pg-numero")?.textContent?.trim() || String(index + 1);
    const parcelaLabel = tr?.querySelector(".pg-parcela-label")?.textContent?.trim() || `Pagamento ${index + 1}`;
    const vencimento = tr.querySelector(".pg-vencimento")?.value || "";
    const valor = moneyValue(tr.querySelector(".pg-valor"));
    const parcelas = rows.map((row, rowIndex) => {
      return {
        numero: row.querySelector(".pg-numero")?.textContent?.trim() || String(rowIndex + 1),
        tipo: row.querySelector(".pg-parcela-label")?.textContent?.trim() || `Parcela ${rowIndex + 1}`,
        vencimento: row.querySelector(".pg-vencimento")?.value || "",
        valor: moneyValue(row.querySelector(".pg-valor")),
        recebido: recebidoDaLinha(row),
        metodo: normalizarMetodo(row.querySelector(".pg-metodo")?.value || ""),
        status: row.querySelector(".pg-status")?.value || "Pendente",
        componente: row.dataset.componente || "pedido"
      };
    }).filter((parcela) => parcela.valor > 0);

    window.EasyLocPix.open({
      source: "pedido",
      pedidoId,
      numeroPedido,
      clienteId,
      cliente,
      contato,
      valor,
      vencimento,
      parcelaIndex: index >= 0 ? index : null,
      parcelaNumero,
      parcelaLabel,
      parcelas,
      gateway: "mercado_pago"
    });
  };

  // Desconto fixo do decorador (18/11/2026): % sobre a locação em todo pedido, vindo do cadastro do cliente
  // (Condição especial · desconto fixo). Preenche sozinho o desconto da locação e acompanha o valor da locação;
  // se alguém digitar outro valor, vale o digitado. Fica gravado no pedido (pagamento_config.descontoFixo), então
  // mudar o cadastro depois não altera pedidos já feitos. Pedido salvo antes disto não recebe o desconto sozinho.
  let fixo = { pct: 0, cliente_id: null, manual: false }, fixoSalvo = null;
  const campoFixo = () => camposDesconto.find((el) => el.dataset.descontoArea === 'locacao');
  const notaFixo = () => {
    const campo = campoFixo(); if(!campo) return null;
    let nota = document.getElementById('descontoFixoNota');
    if(!nota){
      nota = document.createElement('div'); nota.id = 'descontoFixoNota'; nota.className = 'pedido-desconto-fixo-nota';
      // 18/11/2026: o desconto fixo pode não aparecer no pedido/resumo (a locação já sai com o desconto).
      nota.innerHTML = '<span data-fixo-texto></span><label class="pedido-desconto-fixo-mostrar"><input type="checkbox" data-exibicao-financeiro="fixo_mostrar"> Mostrar este desconto no pedido e no resumo</label>';
      const marcado = window.__pedidoColetarExibicaoFinanceira?.()?.fixo_mostrar;
      nota.querySelector('input').checked = marcado !== false;
      campo.closest('.pedido-desconto-corpo')?.prepend(nota);
    }
    return nota;
  };
  const aplicarDescontoFixo = () => {
    const campo = campoFixo(), nota = notaFixo();
    if(!campo) return;
    if(!(fixo.pct > 0)){ if(nota) nota.hidden = true; return; }
    const alvo = centavos(fixo.pct / 100 * baseAreaDesconto(window.__PEDIDO_VALORES || {}, 'locacao'));
    if(!fixo.manual && Math.abs((Number(campo.value) || 0) - alvo) > 0.004) campo.value = String(alvo);
    if(nota){ nota.hidden = false; nota.querySelector('[data-fixo-texto]').textContent = fixo.manual ? `Desconto fixo da cliente: ${fixo.pct.toLocaleString('pt-BR')}% (${formatCurrency(alvo)}). Valor alterado à mão neste pedido.` : `Desconto fixo da cliente aplicado: ${fixo.pct.toLocaleString('pt-BR')}% da locação.`; }
  };
  const carregarDescontoFixo = async () => {
    const id = document.getElementById('clienteIdHidden')?.value || '';
    if(!id || !window.supabaseClient){ fixo = { pct: 0, cliente_id: null, manual: false }; atualizarPagamentoPorTotal?.(); return; }
    if(fixoSalvo && fixoSalvo.cliente_id === id){ fixo = { ...fixoSalvo }; atualizarPagamentoPorTotal?.(); return; }
    // pedido já salvo antes do desconto fixo existir: não muda sozinho
    if(window.__PEDIDO_DADOS_ATUAL?.id && !fixoSalvo && String(window.__PEDIDO_DADOS_ATUAL.cliente_id || '') === id){ fixo = { pct: 0, cliente_id: id, manual: false }; return; }
    try{
      const { data } = await window.supabaseClient.from('clientes_empresas').select('desconto_fixo_ativo,desconto_fixo_percentual').eq('id', id).maybeSingle();
      const pct = data?.desconto_fixo_ativo ? Number(data.desconto_fixo_percentual) || 0 : 0;
      fixo = { pct, cliente_id: id, manual: false };
      if(!(pct > 0)){ const c = campoFixo(); if(c && fixoSalvo) c.value = '0'; }
      fixoSalvo = null;
    }catch(_){ fixo = { pct: 0, cliente_id: id, manual: false }; }
    atualizarPagamentoPorTotal?.();
  };
  document.getElementById('clienteInput')?.addEventListener('cliente-selecionado', () => setTimeout(carregarDescontoFixo, 50));

  const calcularTotais = () => {
    const totalPedido = Number(window.__TOTAL_PEDIDO || 0);
    const descontoComercial = totalDescontoComercial(configDescontos());
    const descontoBV = moneyValue(bvTotalEl);
    const abatimentoBV = moneyValue(bvAbatidoEl);
    const creditoCliente = moneyValue(creditoClienteEl);
    const descontoBvPedido = Math.max(0,Number(window.__pedidoBVDesconto?.())||0);

    const totalDescontos = descontoComercial + descontoBV + descontoBvPedido;
    const totalCreditos = abatimentoBV + creditoCliente;
    const valorFinal = Math.max(0, totalPedido - totalDescontos - totalCreditos);

    return {
      totalPedido,
      totalDescontos,
      totalCreditos,
      valorFinal,
      descontoComercial,
      descontoBV,
      abatimentoBV,
      creditoCliente,
      descontoBvPedido
    };
  };

  const somarProgramado = () => linhasParcela().reduce((total, row) => total + valorDaLinha(row), 0);

  const limiteDescontoComercial = (area,totais=calcularTotais()) => {
    const geral=Math.max(0,centavos(totais.totalPedido-totais.descontoBV-totais.abatimentoBV-totais.creditoCliente-totais.descontoBvPedido));
    const d=descontosPorArea(configDescontos()),outros=totais.descontoComercial-(d[area]||0);
    return Math.min(Math.max(0,centavos(geral-outros)),centavos(baseAreaDesconto(window.__PEDIDO_VALORES,area)));
  };
  const validarDescontoComercial = () => {
    for(const el of camposDesconto){
      const valor=Number(el.value),area=el.dataset.descontoArea;
      if(!Number.isFinite(valor)||el.validity.badInput||el.validity.stepMismatch||valor<0)return `Informe um desconto válido em ${AREAS_DESCONTO[area]}, com até duas casas decimais.`;
      const limite=limiteDescontoComercial(area);
      if(valor>limite+.005)return `O desconto não pode superar o valor de ${AREAS_DESCONTO[area]} (${formatCurrency(limite)}).`;
    }
    return '';
  };
  window.__pedidoValidarDescontoComercial=validarDescontoComercial;

  const atualizarResumo = () => {
    aplicarDescontoFixo();
    atualizarTodasLinhas();
    const totais = calcularTotais();
    const totalProgramado = somarProgramado();
    const diferenca = totais.valorFinal - totalProgramado;
    const faltaDistribuir = Math.max(0, diferenca);

    if(totalContratoEl) totalContratoEl.innerText = formatCurrency(totais.totalPedido);
    if(totalDescontosEl) totalDescontosEl.innerText = formatCurrency(totais.totalDescontos);
    if(totalCreditosEl) totalCreditosEl.innerText = formatCurrency(totais.totalCreditos);
    if(valorFinalEl) valorFinalEl.innerText = formatCurrency(totais.valorFinal);
    if(totalProgramadoEl) totalProgramadoEl.innerText = formatCurrency(totalProgramado);
    if(diferencaEl) diferencaEl.innerText = formatCurrency(diferenca);
    if(resumoFaltaDistribuirEl) resumoFaltaDistribuirEl.innerText = formatCurrency(faltaDistribuir);
    // O resumo e as parcelas usam o mesmo total líquido. A base dos itens fica intacta.
    const totalResumo=document.getElementById('resumoTotalGeral');
    if(totalResumo){totalResumo.textContent=formatCurrency(totais.valorFinal);colorirValor(totalResumo,totais.valorFinal);}
    const erroDesconto=validarDescontoComercial();
    if(camposDesconto.length&&descontoComercialEl)descontoComercialEl.value=String(totais.descontoComercial);
    for(const el of camposDesconto){el.max=String(limiteDescontoComercial(el.dataset.descontoArea,totais));el.setAttribute('aria-invalid',String(Number(el.value)>Number(el.max)+.005||el.validity.badInput||el.validity.stepMismatch||Number(el.value)<0));}
    const erroEl=document.getElementById('descontoComercialErro');
    if(erroEl){erroEl.textContent=erroDesconto;erroEl.hidden=!erroDesconto;}
    const aplicado=document.getElementById('descontoComercialAplicado');
    if(aplicado){aplicado.textContent=formatCurrency(-totais.descontoComercial);colorirValor(aplicado,-totais.descontoComercial);}
    const remover=document.getElementById('btnRemoverDescontoComercial');if(remover)remover.hidden=totais.descontoComercial===0;
    for(const [id,valor] of [['resumoDescontoComercial',totais.descontoComercial],['resumoAbatimentoBV',totais.descontoBV+totais.abatimentoBV],['resumoAbatimentoCredito',totais.creditoCliente],['resumoDescontoBvPedido',totais.descontoBvPedido]]){
      const el=document.getElementById(id);if(!el)continue;
      el.textContent=formatCurrency(-valor);el.closest('.resumo-linha').hidden=valor<=0;colorirValor(el,-valor);
    }
    document.getElementById('resumoDescontoComercial')?.closest('.resumo-linha').setAttribute('hidden','');
    saldoContaCliente.atualizar();
    window.__pedidoAtualizarExibicaoResumo?.();

    atualizarGrupos();
  };

  // Plano automático (entrada + N parcelas) sobre o total do pedido. Pagamentos já recebidos ficam como estão e o
  // plano distribui só o que falta.
  const plano = (valor, entradaTotal) => {
    const qtdParcelas = Math.max(0, Number(parcelasEl?.value || 0));
    const metodo = metodoEl?.value || "PIX";
    const vencEntrada = dataEntradaEl?.value || new Date().toLocaleDateString("sv-SE");
    const diaFixo = diaFixoEl?.value || "";
    const entrada = Math.min(centavos(entradaTotal), valor);
    const lista = [];
    let restante = valor;
    if (entrada > 0) {
      lista.push({ tipo: "Entrada", vencimento: vencEntrada, valor: entrada, metodo });
      restante = centavos(restante - entrada);
    }
    const qtd = qtdParcelas > 0 ? qtdParcelas : (restante > 0 ? 1 : 0);
    if (qtd > 0 && restante > 0) {
      const base = centavos(restante / qtd);
      for (let index = 0; index < qtd; index += 1) {
        const v = index === qtd - 1 ? centavos(restante - base * (qtd - 1)) : base;
        lista.push({ tipo: "Parcela", vencimento: addMonths(vencEntrada, index, diaFixo), valor: v, metodo });
      }
    }
    return lista;
  };

  const gerarParcelas = () => {
    cronogramaManual = false;
    const travadas = linhasParcela().filter((row) => row.dataset.travada).map(dadosDaLinha);
    const jaPago = travadas.reduce((t, p) => t + p.valor, 0);
    const resta = Math.max(0, centavos(totalAProgramar() - jaPago));
    const entradaTotal = travadas.length ? 0 : Math.min(moneyValue(entradaEl), resta);
    montarTabela(travadas.concat(resta > 0 ? plano(resta, entradaTotal) : []));
    marcarPagas();
    atualizarSequencia();
    atualizarResumo();
    refreshIcons();
  };

  // "+ Parcela": entra com o que falta distribuir, um mês depois da última.
  const adicionarParcela = (_comp, { focar = true } = {}) => {
    cronogramaManual = true;
    const destino = destinoLinhas();
    const rows = linhasParcela();
    const ultima = rows.at(-1);
    const programado = rows.reduce((s, row) => s + valorDaLinha(row), 0);
    const falta = Math.max(0, centavos(totalAProgramar() - programado));
    const venc = ultima?.querySelector(".pg-vencimento")?.value ? addMonths(ultima.querySelector(".pg-vencimento").value, 1, "") : (dataEntradaEl?.value || new Date().toLocaleDateString("sv-SE"));
    const nova = criarLinha({ tipo: "Parcela", vencimento: venc, valor: falta, metodo: ultima?.querySelector(".pg-metodo")?.value || metodoEl?.value || "PIX" });
    destino.appendChild(nova);
    atualizarSequencia();
    atualizarResumo();
    refreshIcons();
    if (focar) nova.querySelector(".pg-vencimento")?.focus();
  };

  const limparProgramacao = () => {
    cronogramaManual = true;
    montarTabela(linhasParcela().filter((row) => row.dataset.travada).map(dadosDaLinha));
    marcarPagas();
    atualizarSequencia();
    atualizarResumo();
    refreshIcons();
  };

  const coletarConfig = () => ({
    metodo: metodoEl?.value || "PIX",
    entrada: entradaEl?.value || "",
    parcelas: parcelasEl?.value || "",
    dataEntrada: dataEntradaEl?.value || "",
    diaFixo: diaFixoEl?.value || "",
    ...configDescontos(),
    descontoBV: bvTotalEl?.value || "",
    abatidoBV: bvAbatidoEl?.value || "",
    creditoCliente: creditoClienteEl?.value || "",
    descontoBvPedido: Math.max(0,Number(window.__pedidoBVDesconto?.())||0),
    descontoFixo: fixo.pct > 0 ? { pct: fixo.pct, cliente_id: fixo.cliente_id, manual: !!fixo.manual } : null,
    usoSaldoConta
  });

  const setIfExists = (el, value) => {
    if(el && value !== undefined && value !== null) el.value = value;
  };

  const aplicarConfig = (config = {}, parcelas = []) => {
    usoSaldoConta = config.usoSaldoConta === true;
    carregarTitulos();
    setIfExists(metodoEl, config.metodo);
    setIfExists(entradaEl, config.entrada);
    setIfExists(parcelasEl, config.parcelas);
    setIfExists(dataEntradaEl, config.dataEntrada);
    setIfExists(diaFixoEl, config.diaFixo);
    setIfExists(descontoComercialEl, config.descontoComercial);
    const porArea=descontosPorArea(config);for(const el of camposDesconto)el.value=String(porArea[el.dataset.descontoArea]);
    fixoSalvo = config.descontoFixo && Number(config.descontoFixo.pct) > 0 ? { pct: Number(config.descontoFixo.pct), cliente_id: String(config.descontoFixo.cliente_id || ''), manual: !!config.descontoFixo.manual } : null;
    if(fixoSalvo) fixo = { ...fixoSalvo };
    setIfExists(bvTotalEl, config.descontoBV);
    setIfExists(bvAbatidoEl, config.abatidoBV);
    setIfExists(creditoClienteEl, config.creditoCliente);

    if(Array.isArray(parcelas) && parcelas.length){
      cronogramaManual = true;
      const lidas = parcelas.map((parcela, index) => ({
        numero: parcela.numero || index + 1,
        tipo: parcela.tipo || (index === 0 ? "Entrada" : `Parcela ${index}`),
        vencimento: parcela.vencimento || "",
        valor: typeof parcela.valor === "number" ? parcela.valor : moneyValue({ value: parcela.valor }),
        metodo: parcela.metodo || metodoEl?.value || "PIX",
        status: parcela.status || "Programado",
        recebido: parcela.recebido ?? parcela.valor_recebido ?? "",
        componente: parcela.componente,
        fin_parcela: parcela.fin_parcela || ""
      }));
      montarTabela(lidas);
      marcarPagas();
      atualizarSequencia();
      atualizarResumo();
      refreshIcons();
      return;
    }

    cronogramaManual = false;
    gerarParcelas();
  };

  const atualizarPagamentoPorTotal = () => {
    if(cronogramaManual && tbody.querySelector("tr.pg-linha")){
      garantirGrupos();
      const rows = linhasParcela(), total = totalAProgramar(), atual = rows.reduce((t, r) => t + valorDaLinha(r), 0);
      if (Math.abs(atual - total) >= .005) {
        const novos = redistribuirParcelas(total, rows.map(r => ({ ...dadosDaLinha(r), travada: !!r.dataset.travada })));
        rows.forEach((row, i) => { if (!row.dataset.travada) { row.querySelector('.pg-valor').textContent = formatCurrency(novos[i]); atualizarLinhaVisual(row); } });
      }
      atualizarResumo();
      refreshIcons();
      return;
    }
    gerarParcelas();
  };

  [
    metodoEl,
    entradaEl,
    parcelasEl,
    dataEntradaEl,
    diaFixoEl,
    bvTotalEl,
    bvAbatidoEl,
    creditoClienteEl
  ].forEach((el) => {
    if(!el) return;
    el.addEventListener("input", gerarParcelas);
    el.addEventListener("change", gerarParcelas);
  });

  campoFixo()?.addEventListener('input', (e) => { if(e.isTrusted && fixo.pct > 0) fixo.manual = true; });
  for(const campo of camposDesconto.length?camposDesconto:[descontoComercialEl])for(const evento of ['input','change'])campo?.addEventListener(evento,()=>{
      window.__pedidoHouveEdicao?.();atualizarPagamentoPorTotal();document.dispatchEvent(new Event('pedido-desconto-comercial-mudou'));
    });
  document.getElementById('btnRemoverDescontoComercial')?.addEventListener('click',()=>{
    for(const el of camposDesconto)el.value='0';
    if(descontoComercialEl)descontoComercialEl.value='0';
    const alvo=camposDesconto[0]||descontoComercialEl;alvo?.dispatchEvent(new Event('input',{bubbles:true}));alvo?.focus();
  });

  tbody.addEventListener("input", (event) => {
    const row = event.target.closest("tr.pg-linha");
    if(row?.dataset.travada) return;
    if(row) {
      cronogramaManual = true;
      if(event.target.closest(".pg-valor")) row.dataset.recebido = "";
      atualizarLinhaVisual(row);
    }
    atualizarResumo();
  });
  tbody.addEventListener("change", (event) => {
    const row = event.target.closest("tr.pg-linha");
    if(row) {
      cronogramaManual = true;
      atualizarLinhaVisual(row);
    }
    atualizarResumo();
  });
  tbody.addEventListener("click", (event) => {
    const cobrancaButton = event.target.closest("[data-cobranca-parcela]");
    const actionButton = event.target.closest("[data-pg-action]");
    const addButton = event.target.closest("[data-pg-add]");
    const row = event.target.closest("tr.pg-linha");

    if(addButton) {
      adicionarParcela(addButton.dataset.pgAdd);
      return;
    }

    if(cobrancaButton) {
      abrirCobrancaParcela(cobrancaButton);
      return;
    }

    if(!actionButton || !row || row.dataset.travada) return;

    const action = actionButton.dataset.pgAction;
    if(action === "edit"){
      row.querySelector(".pg-valor")?.focus();
      return;
    }

    if(action === "remove"){
      cronogramaManual = true;
      row.remove();
      atualizarSequencia();
      atualizarResumo();
      refreshIcons();
    }
  });

  btnLimpar?.addEventListener("click", limparProgramacao);

  const fecharPopoverAbatimento = () => {
    if(!abatimentoPopover) return;
    abatimentoPopover.hidden = true;
    btnAdicionarAbatimento?.setAttribute("aria-expanded", "false");
  };

  btnAdicionarAbatimento?.addEventListener("click", (event) => {
    event.stopPropagation();
    if(!abatimentoPopover) return;
    const aberto = !abatimentoPopover.hidden;
    abatimentoPopover.hidden = aberto;
    btnAdicionarAbatimento.setAttribute("aria-expanded", aberto ? "false" : "true");
    saldoContaCliente.atualizar();
    const erro=document.getElementById('pagamentoAbatimentoErro');if(erro)erro.hidden=true;
  });

  btnConfirmarAbatimento?.addEventListener("click", () => {
    const bv = moneyValue(abatimentoBVEl);
    const credito = moneyValue(abatimentoCreditoEl);
    const campoInvalido=[abatimentoBVEl,abatimentoCreditoEl].some(el=>el&&!el.disabled&&(el.validity.badInput||el.validity.stepMismatch||el.validity.rangeUnderflow));
    const falha=campoInvalido?'Informe valores válidos, com até duas casas decimais.':saldoContaCliente.validar(bv,credito,calcularTotais().valorFinal);
    if(falha){const erro=document.getElementById('pagamentoAbatimentoErro');if(erro){erro.textContent=falha;erro.hidden=false;}return;}
    usoSaldoConta = true;
    if(bvAbatidoEl) bvAbatidoEl.value = String(centavos(moneyValue(bvAbatidoEl) + bv));
    if(creditoClienteEl) creditoClienteEl.value = String(centavos(moneyValue(creditoClienteEl) + credito));
    if(abatimentoBVEl) abatimentoBVEl.value = "";
    if(abatimentoCreditoEl) abatimentoCreditoEl.value = "";
    atualizarPagamentoPorTotal();
    fecharPopoverAbatimento();
  });
  document.getElementById('pagamentoAbatimentosAplicados')?.addEventListener('click',event=>{
    const tipo=event.target.closest('[data-remover-abatimento]')?.dataset.removerAbatimento;if(!tipo)return;
    usoSaldoConta = true;
    if(tipo==='bv'){if(bvTotalEl)bvTotalEl.value='0';if(bvAbatidoEl)bvAbatidoEl.value='0';}
    if(tipo==='credito' && creditoClienteEl)creditoClienteEl.value='0';
    atualizarPagamentoPorTotal();
  });

  document.addEventListener("click", (event) => {
    if(abatimentoPopover?.hidden) return;
    if(event.target.closest("#pagamentoAbatimentoPopover") || event.target.closest("#btnAdicionarAbatimento")) return;
    fecharPopoverAbatimento();
  });

  window.atualizarPagamento = atualizarPagamentoPorTotal;
  window.__pedidoColetarPagamentoConfig = coletarConfig;
  window.__pedidoAplicarPagamentoConfig = aplicarConfig;
  window.__pedidoDescontoComercialLocacao=()=>descontoNaBaseBV(configDescontos());

  // Condição de pagamento escolhida pelo decorador no catálogo (nov/2026): fica em projeto_comercial.dados.pagamento.
  // Aparece no topo do Financeiro do pedido; "Aplicar esta condição" gera as parcelas de cada divisão
  // (entrada % + N parcelas mensais) e puxa para a data limite as que passariam de "X dias antes do evento".
  const condicaoCatalogo = () => window.__pedidoProjetoComercial?.dados?.pagamento || null;
  const aplicarCondicaoCatalogo = () => {
    const c = condicaoCatalogo();
    if(!c) return;
    if(temTravada()){ window.alerta?.("Há parcela recebida neste pedido: ajuste as parcelas à mão.", "Condição do catálogo", "aviso"); return; }
    const { valorFinal } = calcularTotais();
    const hoje = new Date().toLocaleDateString("sv-SE");
    if(metodoEl && c.forma) metodoEl.value = c.forma;
    if(entradaEl) entradaEl.value = centavos(valorFinal * (Number(c.entrada_pct) || 0) / 100);
    if(parcelasEl) parcelasEl.value = Number(c.entrada_pct) >= 100 ? 0 : Math.max(1, Number(c.parcelas) || 1);
    if(dataEntradaEl) dataEntradaEl.value = hoje;
    if(diaFixoEl) diaFixoEl.value = "";
    gerarParcelas();
    const evento = document.getElementById("dataEvento")?.value;
    if(evento && c.quitar_dias_antes != null){
      const lim = new Date(evento + "T12:00:00"); lim.setDate(lim.getDate() - Number(c.quitar_dias_antes));
      const limite = lim.toLocaleDateString("sv-SE") < hoje ? hoje : lim.toLocaleDateString("sv-SE");
      tbody.querySelectorAll(".pg-vencimento").forEach((inp) => { if(inp.value && inp.value > limite) inp.value = limite; });
      atualizarResumo();
    }
    mostrarCondicaoCatalogo(true);
  };
  const mostrarCondicaoCatalogo = (aplicada) => {
    const c = condicaoCatalogo(), card = document.querySelector(".pagamento-card");
    let box = document.getElementById("pgCondicaoCatalogo");
    if(!c || !card){ box?.remove(); return; }
    if(!box){ box = document.createElement("div"); box.id = "pgCondicaoCatalogo"; box.className = "pg-condicao-catalogo"; card.prepend(box); }
    const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
    box.innerHTML = '<div><small>Condição escolhida pelo decorador no catálogo</small><b>' + esc(c.nome) + '</b><span>' + esc(c.resumo || "") + '</span></div>' +
      '<button type="button" class="pg-condicao-aplicar">' + (aplicada ? "✓ Aplicada · aplicar de novo" : "Aplicar esta condição") + '</button>';
    box.querySelector("button").onclick = aplicarCondicaoCatalogo;
  };
  window.__pedidoMostrarCondicaoCatalogo = mostrarCondicaoCatalogo;

  gerarParcelas();
  refreshIcons();
}
