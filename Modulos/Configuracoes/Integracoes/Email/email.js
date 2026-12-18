/* Gestão › Integrações › E-mail (16/12/2026). A empresa liga o próprio serviço de e-mail (Resend) sem ajuda:
   cria a conta, cola a chave de API, informa o remetente e o e-mail que recebe as respostas, publica os registros DNS
   do domínio e confere. A chave vai cifrada pela Edge Function email-envio e nunca volta para a tela.
   Os textos dos e-mails e a chave liga/desliga ficam em Parâmetros › Comercial › "E-mails do pedido". */
(function () {
  "use strict";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const host = document.getElementById("emConteudo");
  const S = { sb: null, empresa: null, cfg: null, pode: false };

  async function chamar(action, extra) {
    const { data, error } = await S.sb.functions.invoke("email-envio", { body: { action, empresa_id: S.empresa, ...extra } });
    if (error) { let m = error.message; try { const j = await error.context?.json?.(); if (j?.error) m = j.error; } catch (_) {} throw new Error(m); }
    if (data?.error) throw new Error(data.error);
    return data;
  }

  function situacao(c) {
    if (!c?.configurado) return '<div class="em-situacao nao"><span class="em-bola"></span><div><b>Ainda não configurado</b>Os e-mails do pedido não são enviados enquanto a conexão não estiver pronta.</div></div>';
    if (c.dominio_status === "sem_dominio") return `<div class="em-situacao pend"><span class="em-bola"></span><div><b>Modo de teste</b>O remetente ${esc(c.remetente_email)} é de um e-mail comum (sem domínio próprio). Os e-mails saem do remetente de teste do Resend e <strong>só chegam no e-mail da sua conta Resend</strong>. Para mandar aos clientes, use um e-mail do domínio da empresa.</div></div>`;
    if (c.dominio_status === "chave_restrita") return `<div class="em-situacao pend"><span class="em-bola"></span><div><b>Falta confirmar o domínio ${esc(c.dominio || "")}</b>A chave salva é só de envio ("Sending access") e não deixa o sistema cadastrar o domínio. No Resend, crie uma chave com <b>Full access</b> e cole aqui para aparecerem os registros DNS.</div></div>`;
    if (c.dominio_status === "verified") return `<div class="em-situacao ok"><span class="em-bola"></span><div><b>Conectado</b>Os e-mails saem de ${esc(c.remetente_email)} e as respostas chegam em ${esc(c.responder_para)}.</div></div>`;
    return `<div class="em-situacao pend"><span class="em-bola"></span><div><b>Falta confirmar o domínio ${esc(c.dominio || "")}</b>Publique os registros abaixo no seu provedor de domínio e clique em "Verificar agora". Até lá, os testes saem de um remetente do Resend e só chegam no e-mail da sua conta Resend.</div></div>`;
  }

  function dnsHtml(c) {
    const r = Array.isArray(c?.dominio_registros) ? c.dominio_registros : [];
    if (!r.length) return "";
    return `<table class="em-dns"><colgroup><col style="width:12%"><col style="width:28%"><col><col style="width:14%"></colgroup>
      <thead><tr><th>Tipo</th><th>Nome</th><th>Valor</th><th>Situação</th></tr></thead><tbody>${r.map((x) => `<tr><td>${esc(x.tipo)}${x.prioridade != null ? " · " + esc(x.prioridade) : ""}</td>
      <td>${esc(x.nome)} <button type="button" class="em-copiar" data-copiar="${esc(x.nome)}">Copiar</button></td>
      <td>${esc(x.valor)} <button type="button" class="em-copiar" data-copiar="${esc(x.valor)}">Copiar</button></td>
      <td class="${x.status === "verified" ? "st-ok" : "st-pend"}">${x.status === "verified" ? "Confirmado" : "Aguardando"}</td></tr>`).join("")}</tbody></table>`;
  }

  function pintar() {
    const c = S.cfg || {};
    const dis = S.pode ? "" : " disabled";
    host.innerHTML = `
      <section class="em-card">
        <h3>Conexão de e-mail</h3>
        <p class="em-ajuda">Usada para mandar ao cliente os e-mails do pedido (criado, pré-reserva, reservado, alterado e cancelado).</p>
        ${situacao(c)}
        <form class="em-campos" id="emForm">
          <label>Chave de API do Resend <small>${c.tem_chave ? "Já cadastrada (" + esc(c.api_key_mascara || "") + "). Deixe em branco para manter." : "Começa com re_"}</small>
            <input type="password" name="api_key" autocomplete="off" placeholder="${c.tem_chave ? "••••••••" : "re_..."}"${dis}></label>
          <label>Nome do remetente <small>Como aparece na caixa de entrada do cliente</small>
            <input name="remetente_nome" value="${esc(c.remetente_nome || "")}" placeholder="Ex.: Chiavari Locações"${dis}></label>
          <label>E-mail do remetente <small>Precisa ser do domínio da empresa (ex.: pedidos@suaempresa.com.br)</small>
            <input type="email" name="remetente_email" value="${esc(c.remetente_email || "")}" placeholder="pedidos@suaempresa.com.br"${dis}></label>
          <label>E-mail que recebe as respostas <small>Quando o cliente responder, a resposta vai para este e-mail</small>
            <input type="email" name="responder_para" value="${esc(c.responder_para || "")}" placeholder="comercial@suaempresa.com.br"${dis}></label>
        </form>
        <div class="em-acoes">${S.pode ? '<button type="button" class="em-btn pri" id="emSalvar">Salvar conexão</button>' : ""}
          ${c.configurado && S.pode && !["sem_dominio", "chave_restrita"].includes(c.dominio_status) ? '<button type="button" class="em-btn" id="emVerificar">Verificar agora</button>' : ""}<span class="em-status" id="emStatus" role="status"></span></div>
        ${c.configurado ? `<h3 style="margin-top:22px">Enviar um teste</h3><p class="em-ajuda" style="margin:0 0 8px;color:#6b6b6b;font-size:13px">Manda um e-mail de pedido de exemplo, igual ao que o cliente recebe.</p><div class="em-teste"><select id="emTesteTipo"><option value="criado">Pedido criado</option><option value="pre_reserva">Pré-reserva</option><option value="reservado" selected>Reservado</option><option value="alterado">Pedido alterado</option><option value="cancelado">Pedido cancelado</option></select><input type="email" id="emTestePara" placeholder="Para qual e-mail?" value="${esc(c.remetente_email || "")}"><button type="button" class="em-btn" id="emTeste">Enviar teste</button></div>` : ""}
      </section>
      <section class="em-card">
        <h3>Como configurar</h3>
        <ol class="em-passos">
          <li>Crie uma conta grátis em <a href="https://resend.com/signup" target="_blank" rel="noopener">resend.com</a> (o plano grátis manda até 3.000 e-mails por mês). <b>Para só testar</b>: crie com o seu e-mail, use esse mesmo e-mail como remetente e mande o teste para ele (sem domínio, o Resend só entrega no e-mail da conta).</li>
          <li>No Resend, abra <b>API Keys</b> › <b>Create API Key</b>, dê um nome (ex.: Sistema) e copie a chave.</li>
          <li>Cole a chave aqui ao lado, preencha o remetente e o e-mail que recebe as respostas e clique em <b>Salvar conexão</b>.</li>
          <li>Aparecem os <b>registros DNS</b> do seu domínio. Peça a quem cuida do site/domínio para publicá-los (ou publique no painel do seu provedor de domínio).</li>
          <li>Depois de publicados (pode levar de minutos a algumas horas), clique em <b>Verificar agora</b>. Com o domínio confirmado, os e-mails passam a sair com o remetente da empresa.</li>
          <li>Em <b>Parâmetros › Comercial › E-mails do pedido</b>, ligue os e-mails e ajuste os textos.</li>
        </ol>
        ${dnsHtml(c) ? `<h3 style="margin-top:20px">Registros DNS de ${esc(c.dominio || "")}</h3>${dnsHtml(c)}` : ""}
      </section>`;
    host.querySelectorAll("[data-copiar]").forEach((b) => b.addEventListener("click", () => { navigator.clipboard?.writeText(b.dataset.copiar); b.textContent = "Copiado"; }));
    const status = document.getElementById("emStatus");
    const ocupado = (b, txt) => { b.disabled = true; status.textContent = txt; };
    document.getElementById("emSalvar")?.addEventListener("click", async (ev) => {
      const b = ev.currentTarget;
      const f = new FormData(document.getElementById("emForm"));
      ocupado(b, "Salvando…");
      try {
        await chamar("config_salvar", { api_key: String(f.get("api_key") || "").trim(), remetente_nome: f.get("remetente_nome"), remetente_email: f.get("remetente_email"), responder_para: f.get("responder_para") });
        await carregar(); window.alerta?.("Conexão salva.", "E-mail", "sucesso");
      } catch (e) { b.disabled = false; status.textContent = ""; window.alerta?.(e.message, "E-mail", "erro"); }
    });
    document.getElementById("emVerificar")?.addEventListener("click", async (ev) => {
      const b = ev.currentTarget;
      ocupado(b, "Verificando…");
      try { const r = await chamar("dominio_verificar"); await carregar(); window.alerta?.(r.status === "verified" ? "Domínio confirmado. Os e-mails já saem com o remetente da empresa." : "O domínio ainda não foi confirmado. Confira os registros DNS e tente de novo mais tarde.", "E-mail", r.status === "verified" ? "sucesso" : "aviso"); }
      catch (e) { b.disabled = false; status.textContent = ""; window.alerta?.(e.message, "E-mail", "erro"); }
    });
    document.getElementById("emTeste")?.addEventListener("click", async (ev) => {
      const b = ev.currentTarget;
      const para = document.getElementById("emTestePara").value.trim();
      ocupado(b, "Enviando…");
      try { const r = await chamar("teste", { para, tipo: document.getElementById("emTesteTipo").value }); status.textContent = "Teste enviado para " + r.para + "."; b.disabled = false; }
      catch (e) { b.disabled = false; status.textContent = ""; window.alerta?.(e.message, "E-mail", "erro"); }
    });
  }

  async function carregar() {
    const { data, error } = await S.sb.rpc("email_config_ler", { p_empresa: S.empresa });
    if (error) throw error;
    S.cfg = data || {};
    pintar();
  }

  (async () => {
    try {
      const ctx = await window.aguardarContexto?.();
      S.sb = window.supabaseClient; S.empresa = ctx?.empresa_id || window.__CONTEXT?.empresa_id;
      await window.EasyLocPermissions?.load?.();
      S.pode = window.EasyLocPermissions?.hasPermission?.("configuracoes.integracoes.email.editar") !== false;
      await carregar();
    } catch (e) { host.innerHTML = `<p class="em-carregando">Não foi possível abrir: ${esc(e.message || e)}</p>`; }
  })();
})();
