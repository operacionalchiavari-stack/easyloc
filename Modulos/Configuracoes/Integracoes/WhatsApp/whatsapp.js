(function(){
  const state = {
    supabase: null,
    empresaId: null,
    integration: null,
    history: [],
    historyPage: 1,
    historyPageSize: 10,
    qrTimer: null,
    channel: null,
    aba: "conexao",
    auto: null,      // resposta de wpp_painel
    rascunho: null,  // config em edição
    sujo: false,
  };

  const els = {};

  function $(id){ return document.getElementById(id); }

  function cacheEls(){
    [
      "zapiBtnSync",
      "zapiBtnQr",
      "zapiStatusLabel",
      "zapiStatusDot",
      "zapiNumero",
      "zapiUltimaSync",
      "zapiMensagensOk",
      "zapiMensagensFalha",
      "zapiUltimoEnvio",
      "zapiQrStatus",
      "zapiQrBox",
      "zapiQrUpdated",
      "zapiConnectionCard",
      "zapiConnectionEyebrow",
      "zapiBtnSaveCredentials",
      "zapiBtnReconnect",
      "zapiBtnDisconnect",
      "zapiTestPhone",
      "zapiTestType",
      "zapiTestMessage",
      "zapiTestFileUrl",
      "zapiFileUrlWrap",
      "zapiBtnSendTest",
      "zapiHistorySearch",
      "zapiHistoryStatus",
      "zapiHistoryPeriod",
      "zapiHistoryCount",
      "zapiHistoryBody",
      "zapiPaginationInfo",
      "zapiPaginationControls",
    ].forEach((id) => { els[id] = $(id); });
  }

  function notify(message, type = "info", title = "WhatsApp"){
    if(typeof window.alerta === "function") return window.alerta(message, title, type);
    alert(message);
  }

  async function confirmAction(message, title = "Confirmar envio"){
    if(typeof window.confirmarGlobal === "function"){
      return await window.confirmarGlobal(message, title, { confirmarTexto: "Confirmar", tipo: "warning" });
    }
    return false; // Fail closed if the shared confirmation component is unavailable.
  }

  function setLoading(active){
    document.querySelector(".zapi-page")?.classList.toggle("zapi-loading", Boolean(active));
  }

  function formatarFone(t){
    const d = String(t || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
    return d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : String(t || "");
  }

  function formatDate(value, withTime = true){
    if(!value) return "-";
    const date = new Date(value);
    if(Number.isNaN(date.getTime())) return "-";
    return withTime
      ? date.toLocaleString("pt-BR")
      : date.toLocaleDateString("pt-BR");
  }

  function statusLabel(status){
    const labels = {
      nao_configurado: "Não conectado",
      aguardando_qr: "Aguardando a leitura do QR Code",
      conectado: "Conectado",
      desconectado: "Desconectado",
      erro: "Erro na conexão",
    };
    return labels[status] || "Não conectado";
  }

  function escapeHtml(value){
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function refreshIcons(){
    if(window.lucide?.createIcons) window.lucide.createIcons();
  }

  function statusBadge(status){
    const nomes = { enviado: "Enviado", recebido: "Entregue", lido: "Lido", falha: "Erro", pendente: "Processando" };
    const k = status || "pendente";
    return `<span class="zapi-badge ${escapeHtml(k)}">● ${escapeHtml(nomes[k] || k)}</span>`;
  }
  function statusBadgeAntigo(status){
    const labels = {
      enviado: "Enviado",
      recebido: "Enviado",
      lido: "Enviado",
      falha: "Erro",
      pendente: "Processando",
    };
    const dots = {
      enviado: "â—",
      recebido: "â—",
      lido: "â—",
      falha: "â—",
      pendente: "â—",
    };
    const key = status || "pendente";
    return `<span class="zapi-badge ${escapeHtml(key)}">${dots[key] || "â—"} ${escapeHtml(labels[key] || key)}</span>`;
  }

  function typeBadge(type){
    const value = type || "texto";
    const labels = {
      texto: "Texto",
      imagem: "Imagem",
      pdf: "PDF",
      audio: "Audio",
      documento: "Documento",
    };
    return `<span class="zapi-badge tipo-${escapeHtml(value)}">${escapeHtml(labels[value] || value)}</span>`;
  }

  function origemBadge(origem, tipo){
    const o = String(origem || "manual");
    if(o.startsWith("automatico:")){
      const t = o.slice(11);
      const nome = (state.auto?.catalogo || []).find((x) => x.tipo === t)?.rotulo || t;
      return `<span class="zapi-badge tipo-auto">Automática · ${escapeHtml(nome)}</span>`;
    }
    const nomes = { manual: "Manual", teste_configuracoes: "Teste", seguranca_2fa: "Código de acesso" };
    return `<span class="zapi-badge tipo-texto">${escapeHtml(nomes[o] || o)}</span>`;
  }

  async function invoke(action, payload = {}){
    if(!state.supabase || !state.empresaId) throw new Error("Contexto da empresa indisponivel.");

    const { data: sessionData, error: sessionError } = await state.supabase.auth.getSession();
    const session = sessionData?.session;
    if(sessionError || !session?.access_token){
      throw new Error("Sessao expirada. Faca login novamente.");
    }

    const { data: vinculos, error: vinculoError } = await state.supabase
      .from("usuarios_empresas")
      .select("empresa_id")
      .eq("user_id", session.user.id);

    if(vinculoError){
      throw new Error(`Nao foi possivel validar a empresa do usuario: ${vinculoError.message}`);
    }

    const empresasPermitidas = (vinculos || []).map((item) => String(item.empresa_id));
    if(!empresasPermitidas.includes(String(state.empresaId))){
      const empresaValida = empresasPermitidas[0];
      if(!empresaValida){
        throw new Error("Usuario sem empresa vinculada para configurar a Z-API.");
      }
      state.empresaId = empresaValida;
      sessionStorage.setItem("empresa_id", empresaValida);
      window.__CONTEXT = { ...(window.__CONTEXT || {}), empresa_id: empresaValida };
    }

    const { data, error } = await state.supabase.functions.invoke("zapi-integration", {
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
      body: { action, empresa_id: state.empresaId, ...payload },
    });

    if(error){
      const context = error.context;
      if(context?.json){
        const body = await context.json().catch(() => null);
        if(body?.erro || body?.details) throw new Error(body.details || body.erro);
      }
      throw error;
    }
    if(data?.erro) throw new Error(data.erro);
    return data;
  }

  function renderStatus(){
    const integration = state.integration || {};
    const status = integration.status || "nao_configurado";
    const connected = status === "conectado";

    if(els.zapiStatusLabel) els.zapiStatusLabel.textContent = statusLabel(status);
    const topo = $("zapiTopoStatus");
    if(topo){ topo.className = `zapi-topo-status ${status}`; topo.querySelector("span").textContent = statusLabel(status); }
    const icone = $("zapiHeroIcone"); if(icone) icone.className = `zapi-hero-icone ${status}`;
    if(els.zapiStatusDot){
      els.zapiStatusDot.className = `zapi-status-dot ${status}`;
    }
    if(els.zapiNumero){
      els.zapiNumero.textContent = integration.numero_conectado
        ? formatarFone(integration.numero_conectado)
        : "Nenhum número conectado";
    }
    if(els.zapiUltimaSync){
      els.zapiUltimaSync.textContent = `Última sincronização: ${formatDate(integration.ultima_sincronizacao)}`;
    }
    if(els.zapiMensagensOk) els.zapiMensagensOk.textContent = String(integration.mensagens_enviadas || 0);
    if(els.zapiMensagensFalha) els.zapiMensagensFalha.textContent = String(integration.mensagens_falhas || 0);
    if(els.zapiUltimoEnvio) els.zapiUltimoEnvio.textContent = formatDate(integration.ultimo_envio_at, false);
    if(els.zapiQrStatus){
      els.zapiQrStatus.textContent = integration.ultimo_erro
        ? `Erro: ${integration.ultimo_erro}`
        : status === "conectado"
          ? "O celular está conectado e pronto para enviar"
          : "Clique em Conectar para mostrar o QR Code";
    }
    renderConnectionPanel(integration, connected);
    refreshIcons();
  }

  function renderConnectionPanel(integration, connected){
    els.zapiConnectionCard?.classList.toggle("is-connected", connected);

    if(els.zapiConnectionEyebrow){
      els.zapiConnectionEyebrow.textContent = connected ? "Conexão ativa" : "Conectar pelo QR Code";
    }

    if(!els.zapiQrBox) return;

    if(!connected){
      if(!els.zapiQrBox.querySelector("img") && !els.zapiQrBox.querySelector(".zapi-qr-empty")){
        els.zapiQrBox.innerHTML = `<div class="zapi-qr-empty"><i data-lucide="qr-code"></i><span>Clique em <b>Conectar</b> para mostrar o QR Code.</span></div>`;
      }
      if(els.zapiQrUpdated) els.zapiQrUpdated.style.display = "";
      return;
    }

    const connectedAt = integration.ultima_sincronizacao || integration.ultimo_qr_at || integration.updated_at || integration.created_at;
    els.zapiQrBox.innerHTML = `
      <div class="zapi-conectado">
        <span class="zapi-conectado-icone"><i data-lucide="check"></i></span>
        <b>Celular conectado</b>
        <span>${escapeHtml(integration.numero_conectado ? formatarFone(integration.numero_conectado) : "WhatsApp pronto para enviar")}</span>
        <small>Conectado desde ${escapeHtml(formatDate(connectedAt))}</small>
      </div>`;
    if(els.zapiQrUpdated) els.zapiQrUpdated.style.display = "none";
  }

  function filteredHistory(){
    const search = (els.zapiHistorySearch?.value || "").replace(/\D/g, "");
    const status = els.zapiHistoryStatus?.value || "";
    const period = Number(els.zapiHistoryPeriod?.value || 0);
    const since = period ? Date.now() - period * 24 * 60 * 60 * 1000 : null;

    return state.history.filter((row) => {
      const number = String(row.numero || "").replace(/\D/g, "");
      const createdAt = row.created_at ? new Date(row.created_at).getTime() : 0;
      return (!search || number.includes(search))
        && (!status || row.status === status)
        && (!since || createdAt >= since);
    });
  }

  function renderPagination(totalRows){
    const totalPages = Math.max(1, Math.ceil(totalRows / state.historyPageSize));
    state.historyPage = Math.min(Math.max(1, state.historyPage), totalPages);
    const start = totalRows ? (state.historyPage - 1) * state.historyPageSize + 1 : 0;
    const end = Math.min(totalRows, state.historyPage * state.historyPageSize);

    if(els.zapiPaginationInfo){
      els.zapiPaginationInfo.textContent = totalRows
        ? `Mostrando ${start}-${end} de ${totalRows} mensagens`
        : "Mostrando 0 de 0 mensagens";
    }

    if(!els.zapiPaginationControls) return;

    const pageButtons = [];
    const first = Math.max(1, state.historyPage - 2);
    const last = Math.min(totalPages, first + 4);
    for(let page = first; page <= last; page += 1){
      pageButtons.push(`<button type="button" class="zapi-page-btn ${page === state.historyPage ? "active" : ""}" data-page="${page}">${page}</button>`);
    }

    els.zapiPaginationControls.innerHTML = `
      <button type="button" class="zapi-page-btn" data-page="${state.historyPage - 1}" ${state.historyPage <= 1 ? "disabled" : ""}>Anterior</button>
      ${pageButtons.join("")}
      <button type="button" class="zapi-page-btn" data-page="${state.historyPage + 1}" ${state.historyPage >= totalPages ? "disabled" : ""}>Proxima</button>
    `;

    els.zapiPaginationControls.querySelectorAll("[data-page]").forEach((button) => {
      button.addEventListener("click", () => {
        const page = Number(button.dataset.page || 1);
        if(page < 1 || page > totalPages || page === state.historyPage) return;
        state.historyPage = page;
        renderHistory();
      });
    });
  }

  function renderHistory(){
    const rows = filteredHistory();
    renderPagination(rows.length);
    const start = (state.historyPage - 1) * state.historyPageSize;
    const pageRows = rows.slice(start, start + state.historyPageSize);

    if(els.zapiHistoryCount) els.zapiHistoryCount.textContent = `${rows.length} registro(s)`;
    if(!els.zapiHistoryBody) return;

    if(!pageRows.length){
      els.zapiHistoryBody.innerHTML = `<tr><td colspan="5">Nenhuma mensagem encontrada.</td></tr>`;
      return;
    }

    els.zapiHistoryBody.innerHTML = pageRows.map((row) => `
      <tr>
        <td>${escapeHtml(formatDate(row.created_at))}</td>
        <td>${escapeHtml(row.numero || "-")}</td>
        <td>${origemBadge(row.origem, row.tipo)}</td>
        <td>${statusBadge(row.status)}</td>
        <td class="zapi-message-cell">${escapeHtml(row.mensagem || row.erro || "-")}</td>
      </tr>
    `).join("");
    refreshIcons();
  }

  async function loadStatus(){
    setLoading(true);
    try{
      const data = await invoke("get-status");
      state.integration = data.integration;
      state.history = data.history || [];
      state.historyPage = 1;
      renderStatus();
      renderHistory();
      if(state.auto && !state.sujo) desenharAuto();
    }catch(error){
      notify(error.message || "Não foi possível carregar a integração.", "erro");
    }finally{
      setLoading(false);
      window.finalizarCarregamentoModulo?.();
    }
  }

  async function syncStatus(){
    setLoading(true);
    try{
      const data = await invoke("sync-status");
      if(data.integration) state.integration = data.integration;
      renderStatus();
      await loadStatus();
    }catch(error){
      notify(error.message || "Nao foi possivel sincronizar a Z-API.", "erro");
    }finally{
      setLoading(false);
    }
  }

  function clearQrTimer(){
    if(state.qrTimer){
      clearInterval(state.qrTimer);
      state.qrTimer = null;
    }
  }

  async function fetchQr(){
    setLoading(true);
    try{
      const data = await invoke("get-qr");
      if(data.integration) state.integration = data.integration;
      if(data.connected){
        renderStatus();
        await loadStatus();
        return;
      }
      if(els.zapiQrBox){
        els.zapiQrBox.innerHTML = data.qr
          ? `<img src="${escapeHtml(data.qr)}" alt="QR Code WhatsApp">`
          : `<div class="zapi-qr-empty">QR Code indisponivel no momento.</div>`;
      }
      if(els.zapiQrUpdated) els.zapiQrUpdated.textContent = `Ultimo QR: ${formatDate(new Date().toISOString())}`;
      await loadStatus();
      clearQrTimer();
      state.qrTimer = setInterval(fetchQr, 45000);
    }catch(error){
      notify(error.message || "Nao foi possivel buscar o QR Code.", "erro");
    }finally{
      setLoading(false);
    }
  }

  async function connect(){
    setLoading(true);
    try{
      await invoke("save-credentials");
      await loadStatus();
      if(state.integration?.status === "conectado"){
        notify("WhatsApp ja esta conectado.", "sucesso");
        return;
      }
      await fetchQr();
    }catch(error){
      notify(
        error.message ||
        "Nao foi possivel criar a instancia automaticamente. Configure as credenciais manualmente e tente novamente.",
        "erro"
      );
    }finally{
      setLoading(false);
    }
  }

  async function saveCredentials(){
    const instance_id = els.zapiInstanceId?.value?.trim();
    const instance_token = els.zapiInstanceToken?.value?.trim();
    const client_token = els.zapiClientToken?.value?.trim();

    setLoading(true);
    try{
      await invoke("save-credentials", { instance_id, instance_token, client_token });
      ["zapiInstanceId", "zapiInstanceToken", "zapiClientToken"].forEach((key) => {
        if(els[key]) els[key].value = "";
      });
      notify("Integracao ativada. Agora busque o QR Code.", "sucesso");
      await loadStatus();
    }catch(error){
      notify(error.message || "Nao foi possivel salvar as credenciais.", "erro");
    }finally{
      setLoading(false);
    }
  }

  async function disconnect(){
    const ok = await confirmAction("Deseja desconectar o WhatsApp desta empresa?", "Desconectar WhatsApp");
    if(!ok) return;

    setLoading(true);
    try{
      await invoke("disconnect");
      clearQrTimer();
      if(els.zapiQrBox) els.zapiQrBox.innerHTML = `<div class="zapi-qr-empty">WhatsApp desconectado.</div>`;
      await loadStatus();
    }catch(error){
      notify(error.message || "Nao foi possivel desconectar.", "erro");
    }finally{
      setLoading(false);
    }
  }

  async function reconnect(){
    setLoading(true);
    try{
      const data = await invoke("reconnect");
      if(els.zapiQrBox){
        els.zapiQrBox.innerHTML = data.qr
          ? `<img src="${escapeHtml(data.qr)}" alt="QR Code WhatsApp">`
          : `<div class="zapi-qr-empty">Reconexao solicitada.</div>`;
      }
      await loadStatus();
    }catch(error){
      notify(error.message || "Nao foi possivel reconectar.", "erro");
    }finally{
      setLoading(false);
    }
  }

  function toggleFileUrl(){
    const type = els.zapiTestType?.value || "texto";
    if(els.zapiFileUrlWrap) els.zapiFileUrlWrap.style.display = type === "texto" ? "none" : "grid";
  }

  // escolher o arquivo no computador: mostra o nome e acerta o tipo sozinho (nov/2026)
  document.addEventListener("change", (ev) => {
    if(ev.target?.id !== "zapiTestFile") return;
    const f = ev.target.files?.[0];
    const nome = document.getElementById("zapiTestFileNome");
    if(nome) nome.textContent = f ? f.name : "Nenhum arquivo escolhido";
    if(!f || !els.zapiTestType) return;
    const t = f.type || "";
    els.zapiTestType.value = t.startsWith("image/") ? "imagem" : t.startsWith("audio/") ? "audio" : t === "application/pdf" ? "pdf" : "documento";
    if(els.zapiTestFileUrl) els.zapiTestFileUrl.value = "";
  });

  async function sendTest(){
    const phone = els.zapiTestPhone?.value?.trim();
    const type = els.zapiTestType?.value || "texto";
    const text = els.zapiTestMessage?.value?.trim();
    const fileUrl = els.zapiTestFileUrl?.value?.trim();
    const arquivo = document.getElementById("zapiTestFile")?.files?.[0] || null;
    if(type !== "texto" && !arquivo && !fileUrl){ notify("Escolha um arquivo para enviar.", "erro"); return; }
    if(arquivo && arquivo.size > 15 * 1024 * 1024){ notify("O arquivo passa de 15 MB.", "erro"); return; }
    const fileData = arquivo ? await new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = erro; r.readAsDataURL(arquivo); }) : null;

    const ok = await confirmAction(`Enviar mensagem de teste para ${phone || "numero nao informado"}?`);
    if(!ok) return;

    setLoading(true);
    const originalHtml = els.zapiBtnSendTest?.innerHTML;
    els.zapiBtnSendTest?.classList.add("is-sending");
    if(els.zapiBtnSendTest) els.zapiBtnSendTest.innerHTML = `<i data-lucide="loader-circle"></i><span>Enviando</span>`;
    refreshIcons();
    try{
      await invoke("send-message", {
        message: {
          phone,
          type,
          text,
          caption: text,
          fileUrl: arquivo ? undefined : fileUrl,
          fileData: fileData || undefined,
          fileName: arquivo?.name,
          origem: "teste_configuracoes",
        },
      });
      notify("Mensagem enviada para a fila da Z-API.", "sucesso");
      await loadStatus();
    }catch(error){
      notify(error.message || "Falha ao enviar mensagem.", "erro");
      await loadStatus();
    }finally{
      els.zapiBtnSendTest?.classList.remove("is-sending");
      if(els.zapiBtnSendTest && originalHtml) els.zapiBtnSendTest.innerHTML = originalHtml;
      refreshIcons();
      setLoading(false);
    }
  }

  function resetHistoryPage(){
    state.historyPage = 1;
    renderHistory();
  }

  // ---------------------------------------------------------------------------------------------------------
  // Abas
  function trocarAba(aba){
    state.aba = aba;
    document.querySelectorAll("[data-zapi-aba]").forEach((b) => {
      const on = b.dataset.zapiAba === aba;
      b.classList.toggle("ativa", on); b.setAttribute("aria-selected", String(on));
    });
    document.querySelectorAll("[data-zapi-painel]").forEach((d) => { d.hidden = d.dataset.zapiPainel !== aba; });
    if((aba === "mensagens" || aba === "fila") && !state.auto) carregarAuto();
    else if(aba === "fila") carregarAuto();
  }

  // ---------------------------------------------------------------------------------------------------------
  // Mensagens automáticas (wpp_painel / wpp_config_salvar / wpp_fila_acao)
  const GRUPOS = [
    ["cliente", "Para o cliente / decorador", "Vai para o telefone do pedido (ou do cadastro do cliente). Pedidos de teste nunca recebem."],
    ["equipe", "Para a equipe", "Vai para o telefone do Cadastro de Funcionários."],
    ["prestador", "Para freelancers, freteiros e motoristas", "Vai para o telefone do cadastro de cada um."],
  ];
  const DIAS_ROT = {
    pre_reserva_vencendo: "Dias antes da validade",
    pagamento_lembrete: "Dias antes do vencimento (0 = no dia; separe por vírgula)",
    pagamento_atrasado: "Dias depois do vencimento (separe por vírgula)",
    confirmar_datas: "Faltando até quantos dias para a entrega",
    pos_venda: "Dias depois da coleta",
  };
  const SEMANA = [[1, "Seg"], [2, "Ter"], [3, "Qua"], [4, "Qui"], [5, "Sex"], [6, "Sáb"], [7, "Dom"]];
  const hhmm = (v, p) => String(v || p || "").slice(0, 5);

  async function carregarAuto(){
    try{
      const { data, error } = await state.supabase.rpc("wpp_painel", { p_empresa: state.empresaId });
      if(error) throw error;
      state.auto = data;
      if(!state.sujo) state.rascunho = JSON.parse(JSON.stringify(data.config || {}));
      desenharAuto(); desenharFila(); renderHistory();
    }catch(error){
      const el = $("zapiAuto"); if(el) el.innerHTML = `<div class="zapi-vazio">Não foi possível carregar: ${escapeHtml(error.message || error)}</div>`;
    }
  }

  function msgDe(tipo){
    const cat = (state.auto?.catalogo || []).find((x) => x.tipo === tipo) || {};
    const cfg = (state.rascunho.mensagens || {})[tipo] || {};
    return { cat, cfg };
  }

  function variaveis(texto){ return [...new Set(String(texto || "").match(/\{[a-z_]+\}/g) || [])]; }
  // nome amigável e exemplo de cada {variável} (para os botões e para a prévia)
  const VARS = {
    cliente: ["Nome do cliente", "Kelly"], cliente_completo: ["Nome completo", "Kelly Khawam"], pedido: ["Nº do pedido", "1234"],
    local: ["Local do evento", "Villa Bisutti"], data_evento: ["Data do evento", "sábado, 12/12"], data_entrega: ["Data da entrega", "sexta, 11/12"],
    data_coleta: ["Data da coleta", "domingo, 13/12"], hora_entrega: ["Horário da entrega", "às 08:00"], hora_coleta: ["Horário da coleta", "às 10:00"],
    hora_entrega_texto: ["Horário da entrega", "a partir das 08:00"], situacao: ["Situação", "pré-reserva até sexta, 04/12"],
    validade: ["Validade", "sexta, 04/12"], link: ["Link do pedido", "https://sistema-chiavari.vercel.app/…/pagar.html?p=9f3a"],
    valor: ["Valor", "R$ 1.500,00"], vencimento: ["Vencimento", "sexta, 04/12"], falta_texto: ["Quanto falta", "Falta R$ 2.000,00."],
    nome: ["Primeiro nome", "Ana"], etapa: ["Etapa", "Montagem"], data: ["Data", "sábado, 12/12"], hora_texto: ["Horário", "às 08:00"],
    responsavel_texto: ["Responsável", "\nResponsável: João"], resumo: ["Resumo", "• Montagem: 3\n• Triagem: 2"], quantidade: ["Quantidade", "4"],
    item: ["Item", "Cadeira Tiffany"], motivo: ["Motivo", "item danificado"], direcao: ["Entrega ou coleta", "entrega"],
    trabalho: ["Trabalho", "a Montagem do pedido 1234"], documento: ["Documento", "FL-0012"], empresa: ["Nome da empresa", "Chiavari"],
  };
  // prévia como o WhatsApp mostra: troca as variáveis por exemplos e aplica *negrito* e _itálico_
  function previaWhats(texto){
    let h = escapeHtml(String(texto || ""));
    h = h.replace(/\{([a-z_]+)\}/g, (m, k) => VARS[k] ? '<span class="zapi-ex" title="' + escapeHtml(VARS[k][0]) + '">' + escapeHtml(VARS[k][1]) + "</span>" : m);
    h = h.replace(/\*([^*\n]+)\*/g, "<b>$1</b>").replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, "$1<i>$2</i>");
    return h.replace(/\n/g, "<br>") || '<span class="zapi-ex-vazio">Mensagem vazia</span>';
  }
  const abertos = new Set(); // editores de texto abertos (sobrevivem ao redesenho)

  function linhaMensagem(c){
    const cfg = (state.rascunho.mensagens || {})[c.tipo] || {};
    const ativo = !!cfg.ativo;
    const pessoas = state.auto?.pessoas || [];
    const dest = new Set((state.rascunho.destinatarios || {})[c.tipo] || []);
    const texto = cfg.texto || c.texto;
    const personalizado = !!cfg.texto && cfg.texto !== c.texto;
    const extras = [];
    if(c.hora) extras.push(`<label class="zapi-mini">Horário<input type="time" data-campo="hora" value="${escapeHtml(hhmm(cfg.hora, c.hora))}"></label>`);
    if(c.dias !== undefined) extras.push(`<label class="zapi-mini zapi-mini-dias">${escapeHtml(DIAS_ROT[c.tipo] || "Dias")}<input type="text" data-campo="dias" value="${escapeHtml(cfg.dias ?? String(c.dias))}"></label>`);
    const destHtml = c.destinatarios ? `<div class="zapi-dest"><span>Quem recebe</span><div class="zapi-dest-lista">${pessoas.length ? pessoas.map((pp) => `<label class="zapi-chip${dest.has(pp.id) ? " on" : ""}${pp.tem_fone ? "" : " sem-fone"}" title="${pp.tem_fone ? "" : "Sem telefone no Cadastro de Funcionários"}"><input type="checkbox" data-dest="${pp.id}"${dest.has(pp.id) ? " checked" : ""}>${escapeHtml(pp.nome)}</label>`).join("") : '<small>Nenhum funcionário cadastrado.</small>'}</div>${dest.size ? "" : '<small class="zapi-aviso-peq">Escolha pelo menos uma pessoa, senão ninguém recebe.</small>'}</div>` : "";
    return `<article class="zapi-msg${ativo ? " on" : ""}" data-tipo="${c.tipo}">
      <div class="zapi-msg-topo">
        <label class="zapi-switch" title="${ativo ? "Ligada" : "Desligada"}"><input type="checkbox" data-campo="ativo"${ativo ? " checked" : ""}><span></span></label>
        <div class="zapi-msg-tit"><b>${escapeHtml(c.rotulo)}</b><small>${escapeHtml(c.quando)}</small></div>
        ${personalizado ? '<span class="zapi-tag-perso">Texto personalizado</span>' : ""}
        <button type="button" class="zapi-b claro peq${abertos.has(c.tipo) ? " aberto" : ""}" data-texto-toggle><i data-lucide="pencil"></i><span>${abertos.has(c.tipo) ? "Fechar texto" : "Editar texto"}</span></button>
      </div>
      ${extras.length || destHtml ? `<div class="zapi-msg-extras">${extras.join("")}${destHtml}</div>` : ""}
      <div class="zapi-msg-texto"${abertos.has(c.tipo) ? "" : " hidden"}>
        <div class="zapi-ed">
          <div class="zapi-ed-esq">
            <span class="zapi-ed-rot">Texto da mensagem</span>
            <textarea data-campo="texto" rows="6" spellcheck="true">${escapeHtml(texto)}</textarea>
            <span class="zapi-ed-rot">Clique para inserir no texto</span>
            <div class="zapi-msg-vars">${variaveis(c.texto).map((v) => { const k = v.slice(1, -1); return '<button type="button" class="zapi-var" data-var="' + v + '" title="' + escapeHtml(v) + '">+ ' + escapeHtml((VARS[k] || [k])[0]) + "</button>"; }).join("")}</div>
            <div class="zapi-msg-acoes"><small>Dica: *assim* fica em <b>negrito</b> e _assim_ em <i>itálico</i>.</small><button type="button" class="zapi-link" data-texto-padrao>Voltar ao texto padrão</button></div>
          </div>
          <div class="zapi-ed-dir">
            <span class="zapi-ed-rot">Como vai chegar no WhatsApp <small>(com dados de exemplo)</small></span>
            <div class="zapi-whats">
              <div class="zapi-whats-topo"><span class="zapi-whats-av">${escapeHtml(c.grupo === "cliente" ? "K" : "A")}</span><div><b>${escapeHtml(c.grupo === "cliente" ? "Kelly (cliente)" : c.grupo === "equipe" ? "Ana (equipe)" : "Ana (freelancer)")}</b><small>online</small></div></div>
              <div class="zapi-whats-corpo"><div class="zapi-bolha" data-previa>${previaWhats(texto)}<span class="zapi-bolha-hora">09:00 ✓✓</span></div></div>
            </div>
          </div>
        </div>
        <div class="zapi-ed-rodape"><button type="button" class="zapi-b peq" data-texto-pronto>Pronto</button></div>
      </div>
    </article>`;
  }

  function desenharAuto(){
    const el = $("zapiAuto"); if(!el || !state.auto) return;
    const c = state.rascunho;
    const cat = state.auto.catalogo || [];
    const ativas = cat.filter((x) => (c.mensagens || {})[x.tipo]?.ativo).length;
    const num = $("zapiAbaAtivas"); if(num) num.textContent = c.ativo ? String(ativas) : "";
    const conectado = state.integration?.status === "conectado";
    const dias = new Set(c.dias || [1, 2, 3, 4, 5, 6]);
    el.innerHTML = `
      <section class="zapi-card zapi-auto-geral${c.ativo ? " on" : ""}">
        <div class="zapi-geral-topo">
          <label class="zapi-switch grande"><input type="checkbox" id="zapiAutoAtivo"${c.ativo ? " checked" : ""}><span></span></label>
          <div><b>${c.ativo ? "Envio automático ligado" : "Envio automático desligado"}</b>
            <small>${c.ativo ? `${ativas} de ${cat.length} mensagens ligadas.` : "Nenhuma mensagem sai enquanto estiver desligado, mesmo as marcadas abaixo."}</small></div>
        </div>
        ${conectado ? "" : '<p class="zapi-alerta">O WhatsApp ainda não está conectado. As mensagens ficam esperando na fila até a conexão (aba Conexão).</p>'}
        <div class="zapi-geral-campos">
          <label class="zapi-mini">Enviar a partir das<input type="time" id="zapiHoraIni" value="${escapeHtml(hhmm(c.hora_inicio, "08:00"))}"></label>
          <label class="zapi-mini">até as<input type="time" id="zapiHoraFim" value="${escapeHtml(hhmm(c.hora_fim, "20:00"))}"></label>
          <div class="zapi-mini"><span>Dias de envio</span><div class="zapi-dias">${SEMANA.map(([n, r]) => `<label class="zapi-chip${dias.has(n) ? " on" : ""}"><input type="checkbox" data-dia="${n}"${dias.has(n) ? " checked" : ""}>${r}</label>`).join("")}</div></div>
          <label class="zapi-mini">Máximo por dia<input type="number" min="1" max="5000" id="zapiLimite" value="${escapeHtml(c.limite_dia ?? 300)}"></label>
          <label class="zapi-mini zapi-mini-largo">Endereço do sistema (usado nos links)<input type="url" id="zapiSite" value="${escapeHtml(c.site_url || "")}"></label>
        </div>
        <p class="zapi-nota">Mensagem que cair fora do horário ou num dia sem envio sai no próximo horário permitido. Quem responder <b>SAIR</b> para de receber (aba Fila de envio). Para evitar bloqueio do número, mande só para quem é cliente, prestador ou equipe.</p>
      </section>
      ${GRUPOS.map(([g, tit, sub]) => {
        const itens = cat.filter((x) => x.grupo === g);
        const on = itens.filter((x) => (c.mensagens || {})[x.tipo]?.ativo).length;
        return `<section class="zapi-card zapi-grupo g-${g}"><div class="zapi-grupo-topo"><div><h3>${escapeHtml(tit)}</h3><small>${escapeHtml(sub)}</small></div>
          <span class="zapi-grupo-cont">${on} de ${itens.length} ligadas</span>
          <button type="button" class="zapi-link" data-grupo-todas="${g}">${on === itens.length ? "Desligar todas" : "Ligar todas"}</button></div>
          <div class="zapi-msgs">${itens.map(linhaMensagem).join("")}</div></section>`;
      }).join("")}
      <div class="zapi-salvar-barra${state.sujo ? " sujo" : ""}"><span>${state.sujo ? "Há alterações não salvas." : "Tudo salvo."}</span><button type="button" class="zapi-b claro" id="zapiAutoDesfazer"${state.sujo ? "" : " disabled"}>Desfazer</button><button type="button" class="zapi-b" id="zapiAutoSalvar"${state.sujo ? "" : " disabled"}>Salvar mensagens</button></div>`;
    ligarAuto();
  }

  function marcarSujo(redesenhar){
    state.sujo = true;
    if(redesenhar) desenharAuto();
    else {
      const b = document.querySelector(".zapi-salvar-barra");
      if(b){ b.classList.add("sujo"); b.querySelector("span").textContent = "Há alterações não salvas."; b.querySelectorAll("button").forEach((x) => { x.disabled = false; }); }
    }
  }

  function ligarAuto(){
    const c = state.rascunho;
    c.mensagens = c.mensagens || {}; c.destinatarios = c.destinatarios || {};
    $("zapiAutoAtivo")?.addEventListener("change", (e) => { c.ativo = e.target.checked; marcarSujo(true); });
    $("zapiHoraIni")?.addEventListener("change", (e) => { c.hora_inicio = e.target.value; marcarSujo(); });
    $("zapiHoraFim")?.addEventListener("change", (e) => { c.hora_fim = e.target.value; marcarSujo(); });
    $("zapiLimite")?.addEventListener("input", (e) => { c.limite_dia = Number(e.target.value || 300); marcarSujo(); });
    $("zapiSite")?.addEventListener("input", (e) => { c.site_url = e.target.value; marcarSujo(); });
    document.querySelectorAll("[data-dia]").forEach((i) => i.addEventListener("change", () => {
      c.dias = [...document.querySelectorAll("[data-dia]:checked")].map((x) => Number(x.dataset.dia));
      i.closest(".zapi-chip").classList.toggle("on", i.checked); marcarSujo();
    }));
    document.querySelectorAll("[data-grupo-todas]").forEach((b) => b.addEventListener("click", () => {
      const itens = (state.auto.catalogo || []).filter((x) => x.grupo === b.dataset.grupoTodas);
      const ligar = !itens.every((x) => c.mensagens[x.tipo]?.ativo);
      itens.forEach((x) => { c.mensagens[x.tipo] = { ...(c.mensagens[x.tipo] || {}), ativo: ligar }; });
      marcarSujo(true);
    }));
    document.querySelectorAll(".zapi-msg").forEach((art) => {
      const tipo = art.dataset.tipo, cat = (state.auto.catalogo || []).find((x) => x.tipo === tipo);
      const cfg = () => (c.mensagens[tipo] = c.mensagens[tipo] || {});
      art.querySelector('[data-campo="ativo"]').addEventListener("change", (e) => { cfg().ativo = e.target.checked; art.classList.toggle("on", e.target.checked); marcarSujo(true); });
      art.querySelector('[data-campo="hora"]')?.addEventListener("change", (e) => { cfg().hora = e.target.value; marcarSujo(); });
      art.querySelector('[data-campo="dias"]')?.addEventListener("input", (e) => { cfg().dias = e.target.value.replace(/[^\d,]/g, ""); marcarSujo(); });
      const ta = art.querySelector('[data-campo="texto"]');
      const previa = art.querySelector("[data-previa]");
      const atualizarPrevia = () => { previa.innerHTML = previaWhats(ta.value) + '<span class="zapi-bolha-hora">09:00 ✓✓</span>'; };
      const ajustarAltura = () => { ta.style.height = "auto"; ta.style.height = Math.min(360, Math.max(150, ta.scrollHeight + 2)) + "px"; };
      ta.addEventListener("input", () => { cfg().texto = ta.value === cat.texto ? "" : ta.value; atualizarPrevia(); ajustarAltura(); marcarSujo(); });
      const abrirFechar = (abrir) => {
        const box = art.querySelector(".zapi-msg-texto"), bt = art.querySelector("[data-texto-toggle]");
        box.hidden = !abrir; abrir ? abertos.add(tipo) : abertos.delete(tipo);
        bt.classList.toggle("aberto", abrir); bt.querySelector("span").textContent = abrir ? "Fechar texto" : "Editar texto";
        if(abrir){ ajustarAltura(); ta.focus(); }
      };
      art.querySelector("[data-texto-toggle]").addEventListener("click", () => abrirFechar(art.querySelector(".zapi-msg-texto").hidden));
      art.querySelector("[data-texto-pronto]").addEventListener("click", () => abrirFechar(false));
      art.querySelector("[data-texto-padrao]").addEventListener("click", () => { ta.value = cat.texto; cfg().texto = ""; atualizarPrevia(); ajustarAltura(); marcarSujo(); });
      if(!art.querySelector(".zapi-msg-texto").hidden) requestAnimationFrame(ajustarAltura);
      art.querySelectorAll("[data-var]").forEach((b) => b.addEventListener("click", () => {
        const i = ta.selectionStart ?? ta.value.length; ta.value = ta.value.slice(0, i) + b.dataset.var + ta.value.slice(ta.selectionEnd ?? i);
        ta.dispatchEvent(new Event("input")); ta.focus();
      }));
      art.querySelectorAll("[data-dest]").forEach((i) => i.addEventListener("change", () => {
        const set = new Set(c.destinatarios[tipo] || []); i.checked ? set.add(i.dataset.dest) : set.delete(i.dataset.dest);
        c.destinatarios[tipo] = [...set]; i.closest(".zapi-chip").classList.toggle("on", i.checked); marcarSujo();
      }));
    });
    $("zapiAutoDesfazer")?.addEventListener("click", () => { state.sujo = false; state.rascunho = JSON.parse(JSON.stringify(state.auto.config || {})); desenharAuto(); });
    $("zapiAutoSalvar")?.addEventListener("click", salvarAuto);
  }

  async function salvarAuto(){
    const c = state.rascunho;
    if((c.hora_inicio || "08:00") >= (c.hora_fim || "20:00")) return notify("O horário de início precisa ser antes do fim.", "aviso");
    if(!(c.dias || []).length) return notify("Escolha pelo menos um dia de envio.", "aviso");
    const btn = $("zapiAutoSalvar"); if(btn){ btn.disabled = true; btn.textContent = "Salvando..."; }
    try{
      const { error } = await state.supabase.rpc("wpp_config_salvar", { p_empresa: state.empresaId, p_config: c });
      if(error) throw error;
      state.sujo = false;
      notify("Mensagens salvas.", "sucesso");
      await carregarAuto();
    }catch(error){
      notify(error.message || "Não foi possível salvar.", "erro");
      if(btn){ btn.disabled = false; btn.textContent = "Salvar mensagens"; }
    }
  }

  function desenharFila(){
    const el = $("zapiFila"); if(!el || !state.auto) return;
    const f = state.auto.fila || {}, prox = state.auto.proximas || [], opt = state.auto.optout || [];
    const badge = $("zapiAbaFila"); if(badge) badge.textContent = Number(f.falhas) > 0 ? String(f.falhas) : "";
    const nome = (t) => (state.auto.catalogo || []).find((x) => x.tipo === t)?.rotulo || t;
    const fone = formatarFone;
    el.innerHTML = `
      <section class="zapi-fila-nums">
        <div class="zapi-card espera"><small>Aguardando envio</small><strong>${Number(f.aguardando || 0)}</strong></div>
        <div class="zapi-card ok"><small>Enviadas hoje</small><strong>${Number(f.hoje || 0)}</strong></div>
        <div class="zapi-card erro${Number(f.falhas) ? " tem" : ""}"><small>Não conseguiram sair</small><strong>${Number(f.falhas || 0)}</strong></div>
      </section>
      <section class="zapi-card"><div class="zapi-card-head"><div><h3>Próximas mensagens</h3><small>As 50 próximas, na ordem em que vão sair</small></div><span class="zapi-cont">${prox.length}</span></div>
        ${prox.length ? `<div class="zapi-table-wrap"><table class="zapi-table"><thead><tr><th>Sai em</th><th>Mensagem</th><th>Para</th><th>Texto</th><th></th></tr></thead><tbody>${prox.map((m) => `<tr>
          <td>${escapeHtml(formatDate(m.enviar_apos))}${m.tentativas ? `<small class="zapi-erro-peq">${m.tentativas} tentativa(s): ${escapeHtml(m.erro || "")}</small>` : ""}</td>
          <td>${escapeHtml(nome(m.tipo))}</td><td>${escapeHtml(fone(m.telefone))}</td><td class="zapi-message-cell">${escapeHtml(m.texto)}</td>
          <td class="zapi-fila-acoes">${m.tentativas >= 5 ? `<button type="button" class="zapi-link" data-fila="reenviar" data-id="${m.id}">Tentar de novo</button>` : ""}<button type="button" class="zapi-link perigo" data-fila="cancelar" data-id="${m.id}">Não enviar</button></td></tr>`).join("")}</tbody></table></div>`
          : '<div class="zapi-vazio">Nenhuma mensagem esperando.</div>'}
      </section>
      <section class="zapi-card"><div class="zapi-card-head"><div><h3>Não recebem mensagens automáticas</h3><small>Quem respondeu SAIR, PARAR ou PARE, e quem foi incluído à mão</small></div><span class="zapi-cont">${opt.length}</span></div>
        <div class="zapi-optout-add"><input id="zapiOptoutFone" inputmode="tel" placeholder="(24) 99999-9999"><button type="button" class="zapi-b claro" id="zapiOptoutIncluir">Incluir</button></div>
        ${opt.length ? `<ul class="zapi-optout">${opt.map((o) => `<li><span>${escapeHtml(fone(o.telefone))}</span><small>desde ${escapeHtml(formatDate(o.criado_em, false))}</small><button type="button" class="zapi-link" data-optout-remover="${escapeHtml(o.telefone)}">Voltar a receber</button></li>`).join("")}</ul>` : ""}
      </section>`;
    const acao = async (p_acao, extra) => {
      try{ const { error } = await state.supabase.rpc("wpp_fila_acao", { p_empresa: state.empresaId, p_acao, ...extra }); if(error) throw error; await carregarAuto(); }
      catch(error){ notify(error.message || "Não foi possível.", "erro"); }
    };
    el.querySelectorAll("[data-fila]").forEach((b) => b.addEventListener("click", () => acao(b.dataset.fila, { p_id: b.dataset.id })));
    el.querySelectorAll("[data-optout-remover]").forEach((b) => b.addEventListener("click", () => acao("optout_remover", { p_telefone: b.dataset.optoutRemover })));
    $("zapiOptoutIncluir")?.addEventListener("click", () => acao("optout_incluir", { p_telefone: $("zapiOptoutFone").value }));
  }

  function bindEvents(){
    document.querySelectorAll("[data-zapi-aba]").forEach((b) => b.addEventListener("click", () => trocarAba(b.dataset.zapiAba)));
    els.zapiBtnSync?.addEventListener("click", syncStatus);
    els.zapiBtnQr?.addEventListener("click", connect);
    els.zapiBtnSaveCredentials?.addEventListener("click", saveCredentials);
    els.zapiBtnDisconnect?.addEventListener("click", disconnect);
    els.zapiBtnReconnect?.addEventListener("click", reconnect);
    els.zapiBtnSendTest?.addEventListener("click", sendTest);
    els.zapiTestType?.addEventListener("change", toggleFileUrl);
    els.zapiHistorySearch?.addEventListener("input", resetHistoryPage);
    els.zapiHistoryStatus?.addEventListener("change", resetHistoryPage);
    els.zapiHistoryPeriod?.addEventListener("change", resetHistoryPage);
  }

  function subscribeRealtime(){
    if(!state.supabase?.channel || !state.empresaId) return;

    state.channel = state.supabase
      .channel(`zapi-integracao-${state.empresaId}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "zapi_integracoes",
        filter: `empresa_id=eq.${state.empresaId}`,
      }, () => loadStatus())
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "zapi_mensagens",
        filter: `empresa_id=eq.${state.empresaId}`,
      }, () => loadStatus())
      .subscribe();
  }

  async function init(){
    cacheEls();
    state.supabase = window.supabaseClient;
    state.empresaId = window.__CONTEXT?.empresa_id || sessionStorage.getItem("empresa_id");
    bindEvents();
    toggleFileUrl();
    refreshIcons();
    subscribeRealtime();
    await loadStatus();
    carregarAuto();
  }

  function destroy(){
    clearQrTimer();
    if(state.channel && state.supabase?.removeChannel){
      state.supabase.removeChannel(state.channel);
    }
    delete window.__zapiWhatsAppLoaded;
  }

  window.__moduleInit = async function initZapiWhatsApp(){
    if(window.__zapiWhatsAppLoaded) return;
    window.__zapiWhatsAppLoaded = true;
    await init();
  };

  window.__activeModuleDestroy = destroy;
})();
