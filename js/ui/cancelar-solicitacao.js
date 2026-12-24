// Cancelar uma solicitação de compra com motivo (24/12/2026). Usado em Compras e em Minhas solicitações.
// window.EasyLocCancelarSolicitacao.abrir({empresa, id, titulo}) -> Promise<registro|null>
(function () {
  "use strict";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function abrir({ empresa, id, titulo }) {
    return new Promise((resolve) => {
      const d = document.createElement("dialog");
      d.className = "ecs-dialog";
      d.setAttribute("aria-label", "Cancelar solicitação");
      d.innerHTML = `<form method="dialog" class="ecs-card">
        <h2>Cancelar solicitação</h2>
        <p class="ecs-item">${esc(titulo || "")}</p>
        <label for="ecsMotivo">Por que está cancelando?</label>
        <textarea id="ecsMotivo" rows="3" required minlength="5" placeholder="Ex.: pedido repetido, já foi comprado, não precisa mais"></textarea>
        <p class="ecs-erro" role="alert"></p>
        <footer><button type="button" class="ecs-voltar">Voltar</button><button type="submit" class="ecs-ok">Cancelar solicitação</button></footer>
      </form>`;
      document.body.append(d);
      let feito = null;
      d.querySelector(".ecs-voltar").onclick = () => d.close();
      d.addEventListener("close", () => { d.remove(); resolve(feito); });
      d.querySelector("form").onsubmit = async (e) => {
        e.preventDefault();
        const motivo = d.querySelector("textarea").value.trim();
        const erro = d.querySelector(".ecs-erro");
        if (motivo.length < 5) { erro.textContent = "Escreva o motivo do cancelamento."; return; }
        const b = d.querySelector(".ecs-ok"); b.disabled = true;
        const { data, error } = await window.supabaseClient.rpc("compras_galpao", { p_empresa: empresa, p_acao: "cancelar", p_dados: { id, motivo } });
        if (error) { erro.textContent = error.message; b.disabled = false; return; }
        feito = data; d.close();
      };
      if (!document.getElementById("ecs-estilo")) {
        const st = document.createElement("style"); st.id = "ecs-estilo";
        st.textContent = `.ecs-dialog{border:0;border-radius:16px;padding:0;width:min(460px,94vw);box-shadow:0 20px 60px rgba(15,23,42,.25)}
.ecs-dialog::backdrop{background:rgba(15,23,42,.35)}.ecs-card{padding:22px 24px;display:grid;gap:10px;font:14px Inter,system-ui,sans-serif;color:#1f2020}
.ecs-card h2{margin:0;font:600 18px Inter,system-ui,sans-serif}.ecs-item{margin:0;color:#4f4f4f}.ecs-card label{font-weight:500;font-size:13px}
.ecs-card textarea{border:1px solid #dfe4ea;border-radius:10px;padding:10px;font:inherit;resize:vertical}.ecs-erro{margin:0;color:#b42318;font-size:13px;min-height:1em}
.ecs-card footer{display:flex;justify-content:flex-end;gap:8px}.ecs-card footer button{border-radius:10px;padding:9px 16px;font:600 13px Inter,system-ui,sans-serif;cursor:pointer}
.ecs-voltar{background:#fff;border:1px solid #dfe4ea;color:#1f2020}.ecs-ok{background:#b42318;border:1px solid #b42318;color:#fff}.ecs-ok:disabled{opacity:.6}`;
        document.head.append(st);
      }
      d.showModal(); d.querySelector("textarea").focus();
    });
  }
  window.EasyLocCancelarSolicitacao = { abrir };
})();
