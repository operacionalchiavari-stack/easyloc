/* Etapa fora do dia (27/12/2026).
   Antes de concluir uma etapa (carregamento, entrega, coleta, descarregamento, triagem), confere o dia marcado no
   cronograma. Se for outro dia, pergunta e pede o motivo; o motivo vai para a etapa e entra no aviso que o
   Comercial e a Logística recebem (o aviso em si é gravado pelo banco quando a etapa é concluída).
   EasyLocForaDoDia.conferir(sb, pedidoId, tipo, acao) -> Promise<boolean> (false = a pessoa desistiu). */
(function(){
  if (window.EasyLocForaDoDia) return;
  const br = (d) => d ? String(d).slice(8, 10) + "/" + String(d).slice(5, 7) + "/" + String(d).slice(0, 4) : "";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function estilo(){
    if (document.getElementById("efd-estilo")) return;
    const st = document.createElement("style"); st.id = "efd-estilo";
    st.textContent = ".efd{border:0;border-radius:16px;padding:0;width:min(460px,calc(100vw - 32px));box-shadow:0 24px 60px rgba(15,23,42,.28);font-family:Inter,system-ui,sans-serif;color:#1f2020}"
      + ".efd::backdrop{background:rgba(15,23,42,.45)}.efd form{margin:0;padding:22px 22px 18px;display:grid;gap:12px}"
      + ".efd-topo{display:flex;gap:12px;align-items:flex-start}.efd-ico{flex:none;width:38px;height:38px;border-radius:50%;background:#ffedd5;color:#c2410c;display:grid;place-items:center;font:700 20px/1 Inter,sans-serif}"
      + ".efd h2{margin:0;font:600 17px/1.3 Inter,system-ui,sans-serif!important;letter-spacing:0!important;text-transform:none!important;color:#1f2020!important}"
      + ".efd p{margin:4px 0 0;font-size:14px;line-height:1.45;color:#4f4f4f}.efd-datas{display:flex;gap:8px}.efd-datas span{flex:1;border:1px solid #e3e7ec;border-radius:10px;padding:8px 10px;font-size:12px;color:#6b6b6b}"
      + ".efd-datas b{display:block;font-size:15px;color:#1f2020;margin-top:2px}.efd-datas .is-hoje{border-color:#fdba74;background:#fff7ed}"
      + ".efd label{font-size:12.5px;font-weight:600;color:#4f4f4f}.efd textarea{width:100%;box-sizing:border-box;min-height:74px;border:1px solid #d6dbe1;border-radius:10px;padding:9px 11px;font:14px/1.4 Inter,system-ui,sans-serif;resize:vertical;margin-top:4px}"
      + ".efd small{font-size:12px;color:#6b6b6b}.efd-erro{color:#b42318!important}.efd-botoes{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}"
      + ".efd-botoes button{border-radius:10px;padding:9px 16px;font:600 13.5px/1 Inter,system-ui,sans-serif;cursor:pointer;border:1px solid #d6dbe1;background:#fff;color:#1f2020;text-transform:none!important;letter-spacing:0!important;min-height:0!important;height:auto!important}"
      + ".efd-botoes .efd-ok{background:var(--el-button-primary-bg,#123f86);border-color:var(--el-button-primary-bg,#123f86);color:#fff}";
    document.head.appendChild(st);
  }

  function perguntar(nome, plan, hoje, acao){
    estilo();
    return new Promise((resolve) => {
      const antes = hoje < plan;
      const dlg = document.createElement("dialog"); dlg.className = "efd";
      dlg.innerHTML = '<form method="dialog"><div class="efd-topo"><span class="efd-ico" aria-hidden="true">!</span><div><h2>' + esc(nome) + ' fora do dia marcado</h2>'
        + '<p>' + (antes ? "Está sendo feito antes do dia que está no cronograma." : "Está sendo feito depois do dia que está no cronograma.")
        + ' O Comercial e a Logística serão avisados' + (antes ? ', e o que estava reservado para o dia marcado (vagas de free, Uber e frete) será cancelado.' : '.') + '</p></div></div>'
        + '<div class="efd-datas"><span>Marcado para<b>' + br(plan) + '</b></span><span class="is-hoje">Sendo feito em<b>' + br(hoje) + '</b></span></div>'
        + '<div><label for="efdMotivo">Por que está sendo feito hoje?</label><textarea id="efdMotivo" required minlength="3" placeholder="Ex.: o cliente pediu para adiantar a coleta"></textarea><small data-efd-msg></small></div>'
        + '<div class="efd-botoes"><button type="button" data-efd-voltar>Voltar</button><button type="submit" class="efd-ok">' + esc(acao || "Continuar") + '</button></div></form>';
      document.body.appendChild(dlg);
      const fim = (v) => { dlg.close(); dlg.remove(); resolve(v); };
      dlg.querySelector("[data-efd-voltar]").addEventListener("click", () => fim(null));
      dlg.addEventListener("cancel", (e) => { e.preventDefault(); fim(null); });
      dlg.querySelector("form").addEventListener("submit", (e) => {
        e.preventDefault();
        const t = dlg.querySelector("textarea").value.trim();
        if (t.length < 3) { const m = dlg.querySelector("[data-efd-msg]"); m.textContent = "Escreva o motivo."; m.className = "efd-erro"; return; }
        fim(t);
      });
      dlg.showModal(); dlg.querySelector("textarea").focus();
    });
  }

  async function conferir(sb, pedidoId, tipo, acao){
    let a = null;
    try { const r = await sb.rpc("operacao_etapa_agenda", { p_pedido: pedidoId, p_tipo: tipo }); if (r.error) return true; a = r.data; } catch (e) { return true; }
    if (!a || a.realizada_em) return true;
    const plan = String(a.planejada || a.data || "").slice(0, 10), hoje = String(a.hoje || "").slice(0, 10);
    if (!plan || !hoje || plan === hoje) return true;
    if (tipo === "triagem_ida" && hoje < plan) return true; // separar antes do dia é o normal
    const motivo = await perguntar(a.nome || "Etapa", plan, hoje, acao);
    if (motivo == null) return false;
    try { const r = await sb.rpc("operacao_etapa_motivo_fora_dia", { p_pedido: pedidoId, p_tipo: tipo, p_motivo: motivo }); if (r.error) console.warn(r.error.message); } catch (e) { console.warn(e); }
    return true;
  }
  window.EasyLocForaDoDia = { conferir };
})();
