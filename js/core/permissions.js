/* Velocidade (09/12/2026): context.js e permissions.js fazem a mesma conferência de acesso (funcionario_contexto)
   ao abrir cada tela. Quando a tela não tem o js/core/performance.js, usa o do painel (iframe) ou uma memória de
   3 s da própria página, para a pergunta ir ao banco uma vez só. */
window.__acessoAcervo = window.__acessoAcervo || function (client, empresa, usuario, token) {
  let perf = window.AcervoPerformance;
  let pai = null;
  try { if (window.parent !== window && window.parent.location.origin === location.origin) pai = window.parent; } catch (_) {}
  if (!perf && pai) perf = pai.AcervoPerformance;
  if (perf && perf.access) return perf.access(client, empresa, usuario, token);
  if (pai && typeof pai.__acessoAcervo === 'function' && pai.__acessoAcervo !== window.__acessoAcervo) return pai.__acessoAcervo(client, empresa, usuario, token);
  const chave = [empresa, usuario, token || ''].join('|'), m = window.__acessoAcervoMemo;
  if (m && m.chave === chave && m.ate > Date.now()) return m.p;
  const p = Promise.resolve(client.rpc('funcionario_contexto', { p_empresa_id: empresa }));
  window.__acessoAcervoMemo = { chave, p, ate: Date.now() + 3000 };
  p.then((r) => { if (r?.error || !r?.data?.ativo) window.__acessoAcervoMemo = null; }, () => { window.__acessoAcervoMemo = null; });
  return p;
};
(function () {
  const cache = {
    loaded: false,
    loading: null,
    empresaId: null,
    usuarioId: null,
    permissions: new Map(),
    strict: true,
    legacyAdmin: false,
    active: false
  };

  function getClient() {
    return window.supabaseClient || window.supabase;
  }

  function contextReady() {
    return Boolean(window.__CONTEXT?.empresa_id && window.__CONTEXT?.usuario_id);
  }

  // 20 s (era 6 s): em internet lenta o contexto (sessão + vínculo) passava disso e o acesso era negado na abertura.
  function waitForContext(timeout = 20000) {
    if (contextReady()) return Promise.resolve(window.__CONTEXT);

    return new Promise((resolve) => {
      const started = Date.now();
      const timer = setInterval(() => {
        if (contextReady() || Date.now() - started > timeout) {
          clearInterval(timer);
          resolve(window.__CONTEXT || null);
        }
      }, 120);
    });
  }

  /* Busca as permissões no banco. Devolve { ativo, admin, permissoes } ou lança erro em falha PASSAGEIRA
     (rede, sessão sendo renovada, banco ocupado). "Inativo" só vale quando o banco responde que é inativo.
     Out/2026, bug real ("às vezes aparece 'não possui acesso', o menu some, os ícones, tudo"): antes, qualquer falha
     passageira, inclusive na revalidação de 30 s, zerava as permissões; a tela era escondida, o menu redesenhado
     vazio, e nada voltava sem recarregar a página. */
  async function buscar(supabase) {
    const offline=window.__ACESSO_OPERACAO_OFFLINE;
    if(!navigator.onLine&&offline?.ativo&&offline.contexto.empresa_id===cache.empresaId&&offline.contexto.usuario_id===cache.usuarioId&&/\/Logistica\/PainelLogistico\//i.test(location.pathname))return {ativo:true,admin:offline.admin,permissoes:new Map(offline.permissoes)};
    // Garante um token válido antes da consulta (getSession renova o token vencido).
    const session = (await supabase.auth?.getSession?.())?.data?.session;
    const access = await window.__acessoAcervo(supabase, cache.empresaId, cache.usuarioId, session?.access_token);
    if (access.error) throw access.error;
    if (access.data?.ativo !== true) return { ativo: false, admin: false, permissoes: new Map() };
    const { data, error } = await supabase.rpc("get_permissoes_usuario_resolvidas", {
      p_empresa_id: cache.empresaId,
      p_usuario_id: cache.usuarioId
    });
    if (error) throw error;
    const permissoes = new Map();
    (data || []).forEach((item) => permissoes.set(item.chave, Boolean(item.permitido)));
    return { ativo: true, admin: access.data?.administrador_legado === true, permissoes };
  }

  function aplicar(resultado) {
    cache.active = resultado.ativo;
    cache.legacyAdmin = resultado.admin;
    cache.permissions = resultado.permissoes;
    cache.strict = true;
    cache.loaded = true;
  }

  // Primeira carga: tenta até 4 vezes (0, 1, 2 e 4 s) antes de negar; depois a revalidação continua tentando.
  async function load() {
    if (cache.loaded) return cache;
    if (cache.loading) return cache.loading;

    cache.loading = (async () => {
      const ctx = await waitForContext();
      const supabase = getClient();
      cache.empresaId = ctx?.empresa_id || null;
      cache.usuarioId = ctx?.usuario_id || null;

      if (!supabase || !cache.empresaId || !cache.usuarioId) {
        aplicar({ ativo: false, admin: false, permissoes: new Map() });
        cache.falhaPassageira = true; // contexto ainda não chegou: a revalidação tenta de novo
        return cache;
      }

      for (const espera of [0, 1000, 2000, 4000]) {
        if (espera) await new Promise((ok) => setTimeout(ok, espera));
        try {
          aplicar(await buscar(supabase));
          cache.falhaPassageira = false;
          return cache;
        } catch (error) {
          console.warn("[EasyLoc Permissions] Falha ao validar o acesso (tentando de novo).", error);
        }
      }
      aplicar({ ativo: false, admin: false, permissoes: new Map() });
      cache.falhaPassageira = true;
      return cache;
    })().finally(() => { cache.loading = null; });

    return cache.loading;
  }

  // Revalidação: só troca o estado quando o banco responde. Em falha passageira mantém o acesso que já valia
  // (não esvazia o menu nem esconde a tela) e nunca passa por um instante "sem permissões carregadas".
  async function revalidar() {
    const ctx = window.__CONTEXT;
    const supabase = getClient();
    if (ctx?.empresa_id && ctx?.usuario_id) { cache.empresaId = ctx.empresa_id; cache.usuarioId = ctx.usuario_id; }
    if (!supabase || !cache.empresaId || !cache.usuarioId) return false;
    try {
      aplicar(await buscar(supabase));
      cache.falhaPassageira = false;
      return true;
    } catch (error) {
      console.warn("[EasyLoc Permissions] Revalidação falhou; mantendo o acesso anterior.", error);
      return false;
    }
  }

  function hasPermission(chave, fallback = true) {
    if (!chave) return true;
    if (!cache.loaded || !cache.active) return false;
    if (cache.legacyAdmin) return true;
    // Telas da Produção: quem vê as ordens ou o almoxarifado passa (lê o cache direto: chamar hasPermission aqui não terminaria)
    if (/\/Modulos\/Producao\//i.test(location.pathname)) return cache.permissions.get('producao.ordens.visualizar') === true || cache.permissions.get('estoque.almoxarifado.visualizar') === true;
    return cache.permissions.get(chave) === true;
  }

  function canView(chave) {
    return hasPermission(chave);
  }

  function canEdit(chave) {
    return hasPermission(chave);
  }

  function requirePermission(chave, mensagem) {
    if (hasPermission(chave)) return true;

    const msg = mensagem || "Você não possui permissão para executar esta ação.";
    if (typeof window.alerta === "function") window.alerta(msg, "Permissão necessária", "aviso");
    else alert(msg);

    return false;
  }

  function applyVisibility(root = document) {
    root.querySelectorAll("[data-permission]").forEach((el) => {
      const permission = el.getAttribute("data-permission");
      // (24/12/2026) só chaves do Acervo (modulo.tela.acao). Nomes como "Registrar entrada" são das telas copiadas da
      // Tecnoweld (Almoxarifado) e cada uma confere do seu jeito; aqui elas eram escondidas para todo não administrador.
      if (!/^[a-z0-9_]+(\.[a-z0-9_]+)+$/i.test(String(permission || "").trim())) return;
      const allowed = hasPermission(permission);
      el.hidden = !allowed;
      el.classList.toggle("permission-hidden", !allowed);
    });
    root.querySelectorAll("[data-module-href]").forEach((el) => {
      el.hidden = !canNavigate(el.getAttribute("data-module-href"));
    });
    // Menu do dashboard: redesenha só com o que a pessoa pode abrir (js/ui/sidebarMenu.js)
    if (root === document && typeof window.portalRedesenharMenu === "function") window.portalRedesenharMenu();
  }

  const routes = [
    // Sistemas da Chiavari vindos do Apps Script (Modulos/Chiavari/...).
    // Cada um continua com o próprio controle de acesso (PIN/login) dentro
    // da tela; aqui só decide quem vê o item no menu.
    [/Chiavari\/CentralMetas\/itens-danificados/i, 'estoque.almoxarifado.visualizar'],
    [/Chiavari\/CentralMetas\/equipe/i, 'rh.colaboradores.visualizar'], // Meu Bônus (app da equipe)
    [/Chiavari\/CentralMetas/i, 'gestao.central_metas.visualizar'], // Gestão › Central de Metas (dez/2026: permissão própria)
    [/Chiavari\/ControleRH/i, 'rh.colaboradores.visualizar'],
    [/Cronograma\/equipe-free/i, 'rh.colaboradores.visualizar'], // Equipe Free saiu do Cronograma e fica no RH
    [/Chiavari\/(Fretes|Uber)/i, 'logistica.planejamento.visualizar'],
    [/Chiavari\/Ocorrencias/i, 'geral.ocorrencias.visualizar'],
    [/Chiavari\/Costura/i, 'geral.complexidade.visualizar'], // Painel de Complexidade
    [/Chiavari\/Feedback/i, 'comercial.posvenda.visualizar'], // Pós-venda
    [/Chiavari\/Portal/i, 'rh.colaboradores.visualizar'], // Mural do Portal (editar o mural) — fica no RH
    [/CadastroFuncionarios/i, 'rh.funcionarios.visualizar'],
    [/CadastroClientes/i, 'comercial.clientes.visualizar'],
    [/ClientesFinais/i, 'comercial.clientes.visualizar'],
    [/CadastroLocais/i, 'comercial.locais.visualizar'],
    [/CreditosIA/i, 'comercial.creditos.visualizar'],
    [/Comercial\/PersonalizacoesIA/i, 'comercial.renderizacoes.visualizar'],
    [/Catalogo/i, 'comercial.catalogo.visualizar'],
    [/Comercial\/Historico/i, 'gestao.historico.visualizar'], // Gestão › Histórico
    [/Comercial\/Produtividade/i, 'gestao.produtividade.visualizar'], // Gestão › Produtividade comercial
    [/Comercial\/Cancelamentos/i, 'comercial.cancelamentos.visualizar'], // relatório de cancelamentos
    [/Comercial\/Brindes\/brindes/i, 'comercial.brindes.visualizar'], // brindes de fim de ano (dez/2026); endereco.html (público) e entregas.html (app) não passam por aqui
    [/Comercial\/Terceirizacoes/i, 'comercial.sublocacoes.visualizar'], // Sublocações
    [/Comercial\/ContasReceber/i, 'comercial.contas_receber.visualizar'],
    [/Pedidos/i, 'comercial.pedidos.visualizar'],
    [/Contratos/i, 'comercial.contratos.visualizar'],
    [/ImportarItens/i, 'estoque.importacao.executar'],
    [/DisponibilidadeItens/i, 'comercial.disponibilidade.visualizar'], // Comercial › Disponibilidade de Itens
    [/CadastroItens|Estoque\/Acervo|Estoque\/CapasProtecao/i, 'estoque.itens.visualizar'],
    [/Producao/i, 'producao.ordens.visualizar'],
    [/Personalizacoes/i, 'estoque.insumos.visualizar'],
    [/CadastroFornecedores/i, 'estoque.fornecedores.visualizar'],
    [/TabelasPreco/i, 'estoque.tabelas_preco.visualizar'],
    [/Almoxarifado|OrdemdeServicos|Controledequalidade/i, 'estoque.almoxarifado.visualizar'],
    [/Geral\/SolicitacoesManutencao/i, 'geral.manutencao.visualizar'],
    [/Geral\/SolicitacoesCompra/i, 'geral.solicitacoes.visualizar'],
    [/Geral\/UsoIA/i, 'gestao.ia_uso.visualizar'],
    [/Gestao\/Fluxograma/i, 'gestao.fluxo.visualizar'], // Gestão › Fluxo do sistema (dez/2026: deixou de ser aberto a todos)
    [/Compras/i, 'estoque.compras.visualizar'],
    [/Estoque\/TriagemApp/i, 'logistica.separacao.visualizar'],
    [/SeparacaoMateriais/i, 'logistica.separacao.visualizar'],
    [/Rastreamento/i, 'logistica.planejamento.visualizar'],
    [/Logistica\/Cameras\//i, 'logistica.planejamento.visualizar'], // Câmeras ao vivo (CameraApp é o app do celular)
    [/PainelLogistico/i, 'logistica.planejamento.visualizar'],
    [/Logistica\/cadastro-prestadores/i, 'logistica.planejamento.visualizar'], // Cadastros › Free e Uber (aprovação dos free saiu do RH)
    [/Cronograma\/montador\.html/i, 'logistica.cronograma.montagem'], // App do Montador: só quem trabalha na montagem
    [/Cronograma/i, 'logistica.cronograma.visualizar'],
    [/Expedicao|EntregasColetas/i, 'logistica.expedicao.visualizar'],
    [/Planejamento|Roteirizacao|EquipeRotas|cadastro-caminhoes/i, 'logistica.planejamento.visualizar'],
    [/Financeiro|fluxodecaixa/i, 'financeiro.fluxo.visualizar'],
    [/GestaoPessoas|RH\/Pessoas/i, 'rh.colaboradores.visualizar'],
    [/Permissoes/i, 'configuracoes.permissoes.visualizar'],
    [/Integracoes\/Email/i, 'configuracoes.integracoes.email.visualizar'],
    [/WhatsApp/i, 'configuracoes.integracoes.whatsapp.visualizar'],
    [/GatewaysPagamento/i, 'configuracoes.integracoes.gateways_pagamento.visualizar'],
    [/Parametros/i, 'configuracoes.empresa.visualizar'],
    [/Conferencia/i, 'logistica.separacao.visualizar'],
    [/empresa/i, 'configuracoes.empresa.visualizar']
  ];
  function canNavigate(href) {
    if (!cache.loaded || !cache.active) return false;
    let path;
    try { const url = new URL(href, location.href); if (url.origin !== location.origin) return false; path = decodeURIComponent(url.pathname); } catch (_) { return false; }
    // Todos os membros ativos podem enviar e acompanhar suas próprias ideias.
    // A consulta geral e a avaliação são controladas nas RPCs por permissões do RH.
    if (/\/Modulos\/RH\/IdeiaPremiada\/ideia-premiada\.html$/i.test(path)) return true;
    // Reuniões (nov/2026): toda a equipe; cada reunião só aparece para quem pode vê-la (reuniao_pode_ver no banco).
    if (/\/Modulos\/Gestao\/Reunioes\/reunioes\.html$/i.test(path)) return true;
    // A agenda reúne somente dados permitidos pelas regras de cada fonte.
    if (/\/Modulos\/Gestao\/Agenda\/agenda\.html$/i.test(path)) return true;
    // Central de Ajuda (dez/2026): toda a equipe.
    if (/\/Modulos\/Geral\/Ajuda\/ajuda\.html$/i.test(path)) return true;
    // Site (dez/2026, em construção): é público, toda a equipe pode abrir pelo menu.
    // O site é de uma empresa só (EMPRESA fixa em site/site.js): para as outras o item some do menu.
    if (/\/site\/[^/]*$/i.test(path)) { let emp = ""; try { emp = sessionStorage.getItem("empresa_id") || window.__CONTEXT?.empresa_id || ""; } catch (_) {} return !emp || emp === "bb1260f0-99cd-4d17-ab9b-23c299b4c50b"; }
    if (cache.legacyAdmin) return true;
    // O.S e O.P (nov/2026): a tela junta Ordens de produção e de serviço; entra quem vê qualquer uma das duas.
    if (/\/Modulos\/Producao\/ordens-painel\.html$/i.test(path)) return cache.permissions.get('producao.ordens.visualizar') === true || cache.permissions.get('estoque.almoxarifado.visualizar') === true;
    const match = routes.find(([pattern]) => pattern.test(path));
    // Conferência (carregamento/descarregamento/volta): abre pela Triagem e pela Expedição.
    if (/\/Modulos\/Logistica\/Conferencia\//i.test(path)) return hasPermission('logistica.separacao.visualizar') || hasPermission('logistica.expedicao.visualizar');
    if (/\/Modulos\/Logistica\/(PainelLogistico|EntregasColetas)\//i.test(path)) return hasPermission('logistica.planejamento.visualizar') || hasPermission('logistica.expedicao.visualizar') || hasPermission('logistica.cronograma.visualizar');
    return match ? hasPermission(match[1]) : /\/(dashboard|usuario)\.html$/i.test(path);
  }
  let escondidosPeloBloqueio = [];
  function guardPage() {
    const aviso = document.getElementById('permissionDeniedNotice');
    if (canNavigate(location.href)) {
      // O acesso voltou (ex.: a 1ª verificação falhou por instabilidade): mostra a tela de novo.
      if (aviso) {
        aviso.remove();
        escondidosPeloBloqueio.forEach((el) => { el.hidden = false; });
        escondidosPeloBloqueio = [];
      }
      return;
    }
    {
      if (aviso) return;
      escondidosPeloBloqueio = [...document.body.children].filter(el => !['SCRIPT', 'STYLE'].includes(el.tagName) && !el.hidden);
      escondidosPeloBloqueio.forEach(el => { el.hidden = true; });
      const notice = document.createElement('p');
      notice.id = 'permissionDeniedNotice';
      notice.setAttribute('role', 'alert');
      notice.style.cssText = 'padding:32px;color:#374151;background:#fff;font:16px system-ui';
      notice.textContent = 'Você não possui acesso a esta parte do sistema. Consulte o administrador.';
      document.body.appendChild(notice);
    }
  }

  window.EasyLocPermissions = {
    load,
    hasPermission,
    canView,
    canEdit,
    requirePermission,
    applyVisibility,
    canNavigate,
    _cache: cache
  };

  window.hasPermission = hasPermission;
  window.canView = canView;
  window.canEdit = canEdit;
  window.requirePermission = requirePermission;

  // Revalida abas abertas para aplicar bloqueios e mudanças de permissão sem novo login.
  // A cada 30 s e ao voltar para a aba. Se a última tentativa falhou, tenta a cada 10 s até conseguir.
  async function revalidarEAplicar() {
    if (!cache.loaded || cache.loading || document.hidden || window.AcervoPerformance && !window.AcervoPerformance.visible()) return;
    if (await revalidar()) { applyVisibility(); guardPage(); }
  }
  setInterval(revalidarEAplicar, 30000);
  setInterval(() => { if (cache.falhaPassageira) revalidarEAplicar(); }, 10000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) revalidarEAplicar(); });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => load().then(() => { applyVisibility(); guardPage(); }));
  } else {
    load().then(() => { applyVisibility(); guardPage(); });
  }
})();
