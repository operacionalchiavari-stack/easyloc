/* Parâmetros > Recursos humanos > "Central de Metas" (nov/2026). Antes estes números ficavam nas planilhas do Google
   (abas Comissão, Comissão O.S e Metas do RH); agora ficam em central_config, lidos e gravados pela Edge Function
   central-metas (a mesma que calcula o bônus). Só as comissões: as metas antigas (setor, RH, almoxarifado) saíram em dez/2026. */
(function () {
  "use strict";
  var URL_FN = "https://awemuohtvwvrdzfxwrmd.supabase.co/functions/v1/central-metas";
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  async function chamar(fn, args) {
    var ctx = await window.aguardarContexto();
    var s = await window.supabaseClient.auth.getSession();
    var r = await fetch(URL_FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: "sb_publishable_tlm-v5vvX9jgChODJmDCtw_JqMxLtpZ",
      Authorization: "Bearer " + (s.data.session ? s.data.session.access_token : "") }, body: JSON.stringify({ fn: fn, args: args || [], empresa_id: ctx.empresa_id }) });
    var j = await r.json().catch(function () { return { error: "Falha de conexão." }; });
    if (j.error) throw new Error(j.error);
    return j.resultado;
  }
  var campo = function (nome, rotulo, valor, ajuda) {
    return '<label class="pr-campo">' + esc(rotulo) + '<input name="' + esc(nome) + '" type="number" min="0" step="0.01" value="' + esc(valor) + '">' + (ajuda ? "<small>" + esc(ajuda) + "</small>" : "") + "</label>";
  };
  async function montar(host) {
    var card = document.createElement("section");
    card.className = "pr-card"; card.id = "prCardCentralMetas";
    card.innerHTML = "<h3>Regras de bônus</h3><p class=\"pr-ajuda\">Carregando…</p>";
    host.append(card);
    try {
      var c = await chamar("centralConfigObter");
      card.innerHTML = "<h3>Regras de bônus</h3>"
        + '<p class="pr-ajuda">Percentuais usados no bônus do Departamento de Manutenção: comissão dos eventos (locação × nota de complexidade), das O.S concluídas e do supervisor.</p>'
        + '<form><h4 class="pr-sub">Comissão dos eventos (% sobre a locação × nota de complexidade)</h4><div class="pr-grade">'
        + campo("estofados", "Estofados (%)", c.comissoes.estofados) + campo("pintura", "Pintura / estrutura (%)", c.comissoes.pintura)
        + campo("supervisao", "Supervisor de manutenção (% sobre o bônus pago à equipe)", c.comissoes.supervisao) + "</div>"
        + '<h4 class="pr-sub">Comissão das O.S concluídas (% sobre o valor de reposição)</h4><div class="pr-grade">'
        + c.setores.map(function (s) { return campo("os:" + s, s + " (%)", (c.comissoes.os || {})[s] || 0); }).join("") + "</div>"
        + '<div class="pr-card-acoes"><span class="pr-card-status" role="status"></span><button type="submit" class="btn primary">Salvar regras de bônus</button></div></form>';
      var f = card.querySelector("form"), status = f.querySelector("[role=status]");
      var podeEditar = window.EasyLocPermissions?.hasPermission('configuracoes.empresa.editar') === true;
      if (!podeEditar) f.querySelectorAll('input,button').forEach(function (el) { el.disabled = true; });
      f.addEventListener("submit", async function (e) {
        e.preventDefault();
        if (!podeEditar) return;
        var b = f.querySelector("[type=submit]"); b.disabled = true; status.textContent = "Salvando…";
        var v = function (n) { return f.elements[n].value; };
        try {
          var os = {}; c.setores.forEach(function (s) { os[s] = v("os:" + s); });
          await chamar("centralConfigSalvar", [{ comissoes: { estofados: v("estofados"), pintura: v("pintura"), supervisao: v("supervisao"), os: os } }]);
          status.textContent = "Regras de bônus salvas.";
        } catch (err) { status.textContent = err.message; } finally { b.disabled = false; }
      });
    } catch (e) { card.querySelector("p").textContent = "Não foi possível carregar: " + e.message; }
  }
  var host = document.getElementById("pr-painel-rh");
  if (!host) return;
  var tentar = function () {
    if (document.getElementById("prCardCentralMetas")) return true;
    if (host.querySelector(".pr-card, form")) { montar(host); return true; }
    return false;
  };
  // O painel do RH pode ser redesenhado (parametros-rh.js troca o conteúdo): o observador continua e põe o card de volta.
  tentar(); new MutationObserver(tentar).observe(host, { childList: true });
})();
