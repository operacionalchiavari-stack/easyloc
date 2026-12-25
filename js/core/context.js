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
/**
 * CONTEXT MODULE — Session & Global State Initialization
 *
 * Initializes window.__CONTEXT with:
 * - empresa_id
 * - usuario_id
 * - usuario_nome
 * - empresa_nome
 */

/**
 * Espera window.__CONTEXT estar pronto (ou o evento "easyloc:context-ready").
 * Cada módulo hoje é um documento próprio, então o script do módulo pode
 * começar a rodar ANTES desta IIFE terminar de resolver a sessão/empresa no
 * Supabase. Use sempre isto (em vez de ler window.__CONTEXT direto) antes de
 * qualquer consulta que dependa de empresa_id, ou a lista pode carregar vazia
 * de forma intermitente (bug real encontrado nos módulos de Clientes,
 * Fornecedores e Caminhões).
 */
window.aguardarContexto = function (timeoutMs = 30000) { // dez/2026: 10 s não bastava com a internet lenta (Parâmetros abria "Empresa não identificada")
  if (window.__CONTEXT?.empresa_id) return Promise.resolve(window.__CONTEXT);

  return new Promise((resolve) => {
    let timer;
    const onReady = () => {
      clearTimeout(timer);
      window.removeEventListener("easyloc:context-ready", onReady);
      resolve(window.__CONTEXT || null);
    };
    window.addEventListener("easyloc:context-ready", onReady);
    timer = setTimeout(() => {
      window.removeEventListener("easyloc:context-ready", onReady);
      resolve(window.__CONTEXT || null);
    }, timeoutMs);
  });
};

(async () => {
  await window.__limpezaDadosPronta;
  
  // 🔐 PROTEÇÃO 1 — veio do login?
  const veioDoLogin = sessionStorage.getItem("login_ok");

  if (!veioDoLogin) {
    try { await window.supabaseClient.auth.signOut(); } catch(e){}
    window.location.href = (location.pathname.includes("/Modulos/") ? location.pathname.slice(0, location.pathname.indexOf("/Modulos/")) + "/" : "") + "login.html";
    return;
  }

  // 🔐 PROTEÇÃO 2 — sessão Supabase válida?
  const session = !navigator.onLine && window.OperacaoOffline && /\/Logistica\/PainelLogistico\//i.test(location.pathname)
    ? await window.OperacaoOffline.sessao(window.supabaseClient)
    : (await window.supabaseClient.auth.getSession()).data.session;

  if (!session) {
    window.location.href = (location.pathname.includes("/Modulos/") ? location.pathname.slice(0, location.pathname.indexOf("/Modulos/")) + "/" : "") + "login.html";
    return;
  }

  // 🔄 escuta logout
  window.supabaseClient.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") {
      window.location.href = (location.pathname.includes("/Modulos/") ? location.pathname.slice(0, location.pathname.indexOf("/Modulos/")) + "/" : "") + "login.html";
    }
  });

  /* =====================================================
     CONTEXTO GLOBAL (VINDO DO LOGIN)
  ===================================================== */

  const empresaId = sessionStorage.getItem("empresa_id"); 
  const usuarioNome = sessionStorage.getItem("usuario_nome");

  if (!empresaId) {
    window.location.href = (location.pathname.includes("/Modulos/") ? location.pathname.slice(0, location.pathname.indexOf("/Modulos/")) + "/" : "") + "login.html";
    return;
  }

  // A conferência offline usa somente o acesso previamente validado e os dados deste usuário.
  // Toda transmissão volta a validar vínculo, permissões e etapa no servidor.
  if (!navigator.onLine && /\/Logistica\/PainelLogistico\//i.test(location.pathname) && window.OperacaoOffline) {
    try {
      const acesso = await window.OperacaoOffline.acessoLocal(window.supabaseClient, empresaId);
      window.__ACESSO_OPERACAO_OFFLINE = acesso;
      window.__CONTEXT = acesso.contexto;
      window.dispatchEvent(new CustomEvent('easyloc:context-ready', { detail: window.__CONTEXT }));
      return;
    } catch (_) { /* Sem preparação prévia, segue a validação normal. */ }
  }

  // 🔥 PEGA ID REAL DO USUÁRIO LOGADO
  // Out/2026: getUser e a validação tentam até 4 vezes (0, 1, 2 e 4 s). Antes, uma falha de rede passageira
  // escondia a tela; e um getUser sem resposta era lido como "acesso inativo" e DESLOGAVA a pessoa.
  let user = null, acessoFuncionario = null, erroAcessoFuncionario = null;
  for (const espera of [0, 1000, 2000, 4000]) {
    if (espera) await new Promise((ok) => setTimeout(ok, espera));
    const resUser = await Promise.resolve().then(() => window.supabaseClient.auth.getUser()).catch((e) => ({ data: {}, error: e }));
    user = resUser?.data?.user || null;
    if (!user) { erroAcessoFuncionario = resUser?.error || new Error("Sessão não confirmada"); continue; }
    // Validação por empresa antes de liberar qualquer módulo para a sessão.
    // try/catch, não .catch(): o que o rpc devolve aceita await, mas não tem .catch.
    let res;
    try { res = await window.__acessoAcervo(window.supabaseClient, empresaId, user.id, session.access_token); }
    catch (e) { res = { data: null, error: e }; }
    acessoFuncionario = res.data;
    erroAcessoFuncionario = res.error || null;
    if (!erroAcessoFuncionario) break;
  }
  // Sessão sem a verificação em duas etapas (exigência ligada depois do login, ou verificação vencida): volta ao login
  if (acessoFuncionario?.dois_fatores_pendente) {
    try { await window.supabaseClient.auth.signOut(); } catch (e) {}
    sessionStorage.removeItem("login_ok");
    window.location.href = (location.pathname.includes("/Modulos/") ? location.pathname.slice(0, location.pathname.indexOf("/Modulos/")) + "/" : "") + "login.html";
    return;
  }
  if (!user || erroAcessoFuncionario || !acessoFuncionario?.ativo) {
    [...document.body.children].filter(el => !['SCRIPT', 'STYLE'].includes(el.tagName)).forEach(el => { el.hidden = true; });
    const aviso = document.createElement("p");
    aviso.textContent = erroAcessoFuncionario
      ? "Não foi possível validar seu acesso. Recarregue a página para tentar novamente."
      : "Seu acesso está inativo. Consulte o administrador.";
    aviso.style.cssText = "padding:32px;font:16px system-ui;color:#374151";
    document.body.appendChild(aviso);
    if (!erroAcessoFuncionario) await window.supabaseClient.auth.signOut();
    return;
  }

  window.__CONTEXT = {
    empresa_id: empresaId,
    usuario_id: user.id,   // ✅ ESSENCIAL
    usuario_nome: usuarioNome || "Usuário"
  };

  // Let the active screen start after access validation; company name, logo and avatar are decorative.
  window.dispatchEvent(new CustomEvent("easyloc:context-ready", { detail: window.__CONTEXT }));

  // ===== UI (não depende de funções) =====
  const elEmpresa = document.getElementById("empresaNome");
  const elUsuario = document.getElementById("usuarioNome");

  if (elUsuario){
    elUsuario.childNodes[0].nodeValue =
      window.__CONTEXT.usuario_nome;
  }

  /* =========================
     BUSCAR EMPRESA
  ========================= */

  const { data: empresa } =
    await window.supabaseClient
      .from("empresas")
      .select("nome")
      .eq("id", empresaId)
      .single();

  if(empresa){
    window.__CONTEXT.empresa_nome = empresa.nome;

    if(elEmpresa){
      elEmpresa.innerText = empresa.nome;
    }
  }else{
    if(elEmpresa){
      elEmpresa.innerText = "Acervo";
    }
  }

  // ✅ Avatar: só chama quando a função existir
  if (window.EasyLocTheme?.applyForEmpresa) {
    await window.EasyLocTheme.applyForEmpresa(empresaId);
  }

  if (typeof atualizarAvatarSidebar === "function") {
    await atualizarAvatarSidebar();
  }

})();
