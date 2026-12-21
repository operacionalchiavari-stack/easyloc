// Um pedido aberto por uma pessoa de cada vez (21/12/2026).
// EasyLocTrava.travar({ empresa, recurso, id, aoPerder }) → { ok, dono }  (recurso: 'importacao' | 'pedido' | 'projeto')
// EasyLocTrava.soltar()                      → libera o que esta tela travou
// EasyLocTrava.ocupado(dono, { titulo, texto, botao, aoVoltar }) → janela no centro da tela com quem está
// EasyLocTrava.ativas(empresa, recurso)      → Map(registro_id → { usuario_id, nome, desde })
// EasyLocTrava.vigiar(empresa, recurso, fn)  → chama fn quando alguém abre ou fecha um registro desse tipo
// EasyLocTrava.avatar(dono, empresa, px)     → HTML da foto (avatar da conta) com as iniciais por baixo
// A trava é renovada a cada 30 s com a informação de que a pessoa mexeu; 30 min sem mexer = liberada.
(function () {
  if (window.EasyLocTrava) return;
  const SUPA_URL = "https://awemuohtvwvrdzfxwrmd.supabase.co";
  const SUPA_KEY = "sb_publishable_tlm-v5vvX9jgChODJmDCtw_JqMxLtpZ";
  const sb = () => window.supabaseClient;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let atual = null, timer = null, mexeu = true, token = "", parado = false;

  const iniciais = (n) => String(n || "?").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";
  function avatar(dono, empresa, px = 34) {
    let url = "";
    try { if (dono?.usuario_id && empresa) url = sb().storage.from("avatares").getPublicUrl(`${empresa}/${dono.usuario_id}.jpg`).data?.publicUrl || ""; } catch (_) {}
    return `<span class="trv-avatar" style="--trv-px:${px}px" aria-hidden="true"><span>${esc(iniciais(dono?.nome))}</span>${url ? `<img src="${esc(url)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</span>`;
  }

  async function guardarToken() { try { token = (await sb().auth.getSession()).data?.session?.access_token || token; } catch (_) {} }

  async function pegar(m) {
    const { data, error } = await sb().rpc("edicao_trava_pegar", { p_empresa: atual.empresa, p_recurso: atual.recurso, p_registro: atual.id, p_mexeu: m });
    if (error) throw error;
    return data || { ok: true };
  }

  async function sinal() {
    if (!atual) return;
    const m = mexeu; mexeu = false;
    try {
      const r = await pegar(m);
      guardarToken();
      if (!r.ok) { const cb = atual.aoPerder; parar(); cb?.(r.dono); }
    } catch (_) { /* sem internet: tenta no próximo sinal */ }
  }

  function aoMexer() {
    if (!atual) return;
    const voltou = !mexeu && parado; mexeu = true; parado = false;
    if (voltou) sinal();
  }
  ["keydown", "input", "pointerdown", "wheel"].forEach((ev) => addEventListener(ev, aoMexer, { capture: true, passive: true }));
  // 30 min sem mexer: a trava vence no banco; ao voltar a mexer, pega de novo na hora (ou avisa quem está com ele).
  setInterval(() => { if (atual && !mexeu) parado = true; }, 60000);

  function parar() { clearInterval(timer); timer = null; atual = null; }

  async function travar({ empresa, recurso, id, aoPerder }) {
    if (atual && (atual.id !== id || atual.recurso !== recurso)) await soltar();
    atual = { empresa, recurso, id, aoPerder };
    mexeu = true; parado = false;
    let r;
    try { r = await pegar(true); } catch (e) { console.warn("Trava do pedido indisponível:", e); r = { ok: true }; }
    if (!r.ok) { parar(); return r; }
    guardarToken();
    clearInterval(timer); timer = setInterval(sinal, 30000);
    return r;
  }

  async function soltar() {
    if (!atual) return;
    const a = atual; parar();
    try { await sb().rpc("edicao_trava_soltar", { p_empresa: a.empresa, p_recurso: a.recurso, p_registro: a.id }); } catch (_) {}
  }

  // Fechou a aba ou saiu da página: libera sem esperar a resposta.
  addEventListener("pagehide", () => {
    if (!atual || !token) return;
    const a = atual; parar();
    try {
      fetch(`${SUPA_URL}/rest/v1/rpc/edicao_trava_soltar`, {
        method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json", apikey: SUPA_KEY, Authorization: "Bearer " + token },
        body: JSON.stringify({ p_empresa: a.empresa, p_recurso: a.recurso, p_registro: a.id }),
      });
    } catch (_) {}
  });

  const hora = (d) => { try { return new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); } catch (_) { return ""; } };
  const dia = (d) => { try { const x = new Date(d), h = new Date(); return x.toDateString() === h.toDateString() ? "hoje" : x.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); } catch (_) { return ""; } };

  function ocupado(dono, { empresa, titulo = "Pedido em uso", texto, botao = "Voltar", aoVoltar } = {}) {
    document.querySelector("dialog.trv-modal")?.remove();
    const d = document.createElement("dialog");
    d.className = "trv-modal";
    d.innerHTML = `<div class="trv-caixa">
      <div class="trv-foto">${avatar(dono, empresa, 96)}<i class="trv-cadeado" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 0 1 6 0v3H9Z"/></svg></i></div>
      <h2>${esc(titulo)}</h2>
      <p class="trv-quem"><b>${esc(dono?.nome || "Outra pessoa")}</b> está com ele aberto${dono?.desde ? ` desde ${dia(dono.desde)} às ${hora(dono.desde)}` : ""}.</p>
      <p class="trv-texto">${esc(texto || "Para não haver duas pessoas mexendo no mesmo pedido, ele só abre quando for fechado. Se ficar 30 minutos sem uso, é liberado sozinho.")}</p>
      <button type="button" class="trv-btn" data-trv-voltar>${esc(botao)}</button>
    </div>`;
    document.body.appendChild(d);
    const fechar = () => { try { d.close(); } catch (_) {} d.remove(); aoVoltar?.(); };
    d.querySelector("[data-trv-voltar]").addEventListener("click", fechar);
    d.addEventListener("cancel", (e) => { e.preventDefault(); fechar(); });
    d.showModal();
    d.querySelector("[data-trv-voltar]").focus();
    return d;
  }

  async function ativas(empresa, recurso) {
    const { data, error } = await sb().rpc("edicao_travas_ativas", { p_empresa: empresa, p_recurso: recurso });
    if (error) { console.warn(error); return new Map(); }
    return new Map((data || []).map((t) => [t.registro_id, t]));
  }

  function vigiar(empresa, recurso, fn) {
    let espera = null;
    const disparar = () => { clearTimeout(espera); espera = setTimeout(fn, 400); };
    try {
      sb().channel("travas-" + recurso + "-" + Math.random().toString(36).slice(2))
        .on("postgres_changes", { event: "*", schema: "public", table: "edicao_travas", filter: "empresa_id=eq." + empresa }, disparar)
        .subscribe();
    } catch (_) {}
    // Trava vencida (30 min parada ou aba fechada sem aviso) não gera aviso: confere de vez em quando.
    setInterval(() => { if (!document.hidden) fn(); }, 120000);
    addEventListener("visibilitychange", () => { if (!document.hidden) fn(); });
  }

  const css = document.createElement("style");
  css.textContent = `
  .trv-avatar{position:relative;display:inline-flex;align-items:center;justify-content:center;width:var(--trv-px);height:var(--trv-px);border-radius:50%;background:#e3e9f3;color:#123f86;font:600 calc(var(--trv-px)*.36)/1 Inter,system-ui,sans-serif;overflow:hidden;flex:none;vertical-align:middle}
  .trv-avatar img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  dialog.trv-modal{border:0;padding:0;border-radius:20px;background:#fff;box-shadow:0 24px 70px rgba(15,23,42,.28);width:min(420px,calc(100vw - 32px));font-family:Inter,system-ui,sans-serif;color:#1f2020}
  dialog.trv-modal::backdrop{background:rgba(15,23,42,.45);backdrop-filter:blur(2px)}
  .trv-caixa{padding:34px 30px 26px;text-align:center}
  .trv-foto{position:relative;display:inline-block;margin-bottom:16px}
  .trv-foto .trv-avatar{box-shadow:0 0 0 5px #fff,0 0 0 6px #e3e7ec}
  .trv-cadeado{position:absolute;right:-2px;bottom:2px;width:30px;height:30px;border-radius:50%;background:#b42318;color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 3px #fff}
  dialog.trv-modal h2{margin:0 0 8px;font:500 24px/1.2 "Cormorant Garamond",Georgia,serif;letter-spacing:.04em;text-transform:none;color:#1f2020}
  .trv-quem{margin:0 0 10px;font-size:15px;line-height:1.45}
  .trv-quem b{font-weight:600}
  .trv-texto{margin:0 0 22px;font-size:13px;line-height:1.5;color:#6b6b6b}
  .trv-btn{border:0;border-radius:999px;background:var(--el-button-primary-bg,#123f86);color:#fff;font:600 14px Inter,system-ui,sans-serif;padding:11px 32px;cursor:pointer;text-transform:none;letter-spacing:0}
  .trv-btn:hover{filter:brightness(1.08)}
  .trv-na-lista{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:#b42318;font-weight:500;white-space:nowrap;margin-top:4px}
  .trv-na-lista .trv-avatar{box-shadow:0 0 0 2px #fdecea}
  `;
  document.head.appendChild(css);

  window.EasyLocTrava = { travar, soltar, ocupado, ativas, vigiar, avatar };
})();
