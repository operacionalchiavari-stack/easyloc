/* =====================================================
   FOTOS E VÍDEOS DE ACESSO DO LOCAL (dez/2026)
   Guardados no Cadastro de Locais (locais_empresas.midia_acesso), para a logística saber por onde entrar:
     entrada: foto(s) ou vídeo da entrada do local
     trajeto: vídeo (ou fotos) do ponto onde o caminhão para até o local do evento
   Arquivos no bucket público "locais-midia", pasta <empresa>/ (só quem é da empresa envia/apaga).
   window.EasyLocLocalMidia:
     .html(midia, { titulo })     -> galeria só de leitura (pedido, Painel Logístico, App do Montador); "" sem nada
     .editor(host, opts)          -> editor do cadastro: { sb, empresaId, valor, aoMudar } ; devolve { valor(), pendentesRemover() }
     .apagarArquivos(sb, paths)   -> apaga do Storage (depois de salvar o local)
   Clicar numa miniatura abre a foto/vídeo grande (com setas entre os arquivos do mesmo grupo).
===================================================== */
(function () {
  "use strict";
  const BUCKET = "locais-midia";
  const LIMITE = 200 * 1024 * 1024;
  const GRUPOS = [
    { chave: "entrada", titulo: "Entrada do local", dica: "Portão, acesso de serviço, por onde a equipe entra.", icone: '<path d="M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16"/><path d="M2 21h20"/><path d="M14 12h.01"/>' },
    { chave: "trajeto", titulo: "Caminho do caminhão até o evento", dica: "Vídeo de onde o caminhão para até o local do evento.", icone: '<path d="M3 17h2l1-4h9l2 4h4v-4l-3-4h-4"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/><path d="M6 13V7h9v6"/>' }
  ];
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ehVideo = (a) => a?.tipo === "video" || /\.(mp4|mov|webm|3gp|m4v)(\?|$)/i.test(a?.url || "");
  const normalizar = (m) => {
    let v = m; if (typeof v === "string") { try { v = JSON.parse(v); } catch (_) { v = {}; } }
    v = v && typeof v === "object" ? v : {};
    return { entrada: Array.isArray(v.entrada) ? v.entrada.filter((a) => a && a.url) : [], trajeto: Array.isArray(v.trajeto) ? v.trajeto.filter((a) => a && a.url) : [] };
  };
  const vazio = (m) => { const n = normalizar(m); return !n.entrada.length && !n.trajeto.length; };

  function miniatura(a, grupo, i, remover) {
    const midia = ehVideo(a)
      ? '<video src="' + esc(a.url) + '#t=0.5" preload="metadata" muted playsinline></video><span class="lm-play" aria-hidden="true">▶</span>'
      : '<img src="' + esc(a.url) + '" alt="" loading="lazy">';
    return '<div class="lm-item' + (ehVideo(a) ? " is-video" : "") + '"><button type="button" class="lm-abrir" data-lm-abrir="' + grupo + ":" + i + '" aria-label="' + (ehVideo(a) ? "Ver vídeo" : "Ver foto") + '">' + midia + "</button>" +
      (remover ? '<button type="button" class="lm-x" data-lm-remover="' + grupo + ":" + i + '" aria-label="Tirar este arquivo">×</button>' : "") + "</div>";
  }

  // ---- visualizador --------------------------------------------------------------------------------------------
  let visor = null, lista = [], pos = 0;
  function abrirVisor(itens, i) {
    lista = itens; pos = i;
    if (!visor) {
      visor = document.createElement("dialog");
      visor.className = "lm-visor";
      visor.innerHTML = '<button type="button" class="lm-v-x" data-v-fechar aria-label="Fechar">×</button><button type="button" class="lm-v-seta ant" data-v-ant aria-label="Anterior">‹</button><div class="lm-v-palco"></div><button type="button" class="lm-v-seta prox" data-v-prox aria-label="Próximo">›</button><p class="lm-v-cont"></p>';
      document.body.append(visor);
      visor.addEventListener("click", (e) => {
        if (e.target === visor || e.target.closest("[data-v-fechar]")) visor.close();
        else if (e.target.closest("[data-v-ant]")) mostrar(pos - 1);
        else if (e.target.closest("[data-v-prox]")) mostrar(pos + 1);
      });
      visor.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") mostrar(pos - 1); if (e.key === "ArrowRight") mostrar(pos + 1); });
      visor.addEventListener("close", () => { visor.querySelector(".lm-v-palco").innerHTML = ""; });
    }
    mostrar(i);
    if (!visor.open) visor.showModal();
  }
  function mostrar(i) {
    if (!lista.length) return;
    pos = (i + lista.length) % lista.length;
    const a = lista[pos];
    visor.querySelector(".lm-v-palco").innerHTML = ehVideo(a) ? '<video src="' + esc(a.url) + '" controls autoplay playsinline></video>' : '<img src="' + esc(a.url) + '" alt="">';
    visor.querySelector(".lm-v-cont").textContent = lista.length > 1 ? pos + 1 + " de " + lista.length : "";
    visor.querySelectorAll(".lm-v-seta").forEach((b) => { b.hidden = lista.length < 2; });
  }
  // cliques nas galerias de leitura (qualquer lugar da página)
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.(".lm-leitura [data-lm-abrir]"); if (!b) return;
    const raiz = b.closest(".lm-leitura"); let m = raiz?._lmMidia;
    if (!m && raiz?.dataset.lm) { try { m = normalizar(JSON.parse(raiz.dataset.lm)); } catch (_) { m = null; } }
    if (!m) return;
    e.preventDefault(); e.stopPropagation();
    const [g, i] = b.dataset.lmAbrir.split(":"); abrirVisor(m[g] || [], Number(i));
  });

  // ---- leitura -------------------------------------------------------------------------------------------------
  // devolve HTML; depois de pôr na página, chame EasyLocLocalMidia.ligar(elemento, midia) — ou use .montar(host, midia)
  function html(midia, opts = {}) {
    const m = normalizar(midia);
    if (vazio(m)) return "";
    return '<div class="lm-leitura" data-lm="' + esc(JSON.stringify(m)) + '"' + (opts.id ? ' id="' + esc(opts.id) + '"' : "") + ">" + (opts.titulo ? '<p class="lm-titulo">' + esc(opts.titulo) + "</p>" : "") + '<div class="lm-grupos">' +
      GRUPOS.filter((g) => m[g.chave].length).map((g) => '<div class="lm-grupo"><span class="lm-grupo-nome">' + esc(g.titulo) + '</span><div class="lm-lista">' + m[g.chave].map((a, i) => miniatura(a, g.chave, i, false)).join("") + "</div></div>").join("") +
      "</div></div>";
  }
  function montar(host, midia, opts = {}) {
    if (!host) return;
    host.innerHTML = html(midia, opts);
    const r = host.querySelector(".lm-leitura"); if (r) r._lmMidia = normalizar(midia);
    host.hidden = !r;
  }
  // para HTML montado por texto (innerHTML em outro lugar): liga a mídia ao primeiro .lm-leitura sem dono dentro de raiz
  function ligar(raiz, midia) { const r = raiz?.querySelector?.(".lm-leitura") || (raiz?.classList?.contains("lm-leitura") ? raiz : null); if (r) r._lmMidia = normalizar(midia); }

  // ---- editor (Cadastro de Locais) ---------------------------------------------------------------------------
  function editor(host, opts) {
    const st = { valor: normalizar(opts.valor), novos: new Set(), remover: [], enviando: 0 };
    function pintar() {
      host.innerHTML = '<div class="lm-editor">' + GRUPOS.map((g) =>
        '<div class="lm-ed-grupo" data-grupo="' + g.chave + '"><div class="lm-ed-cab"><span class="lm-ed-icone" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + g.icone + '</svg></span><div><b>' + esc(g.titulo) + "</b><small>" + esc(g.dica) + '</small></div><span class="lm-ed-n">' + (st.valor[g.chave].length ? st.valor[g.chave].length + (st.valor[g.chave].length === 1 ? " arquivo" : " arquivos") : "") + "</span></div>" +
        '<div class="lm-lista">' + st.valor[g.chave].map((a, i) => miniatura(a, g.chave, i, true)).join("") +
        '<button type="button" class="lm-add" data-lm-escolher="' + g.chave + '"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><span>Adicionar foto ou vídeo</span></button>' +
        '<input type="file" accept="image/*,video/*" multiple hidden data-lm-arquivo="' + g.chave + '"></div></div>').join("") +
        '<p class="lm-ed-status" role="status"></p></div>';
    }
    const status = (t, erro) => { const p = host.querySelector(".lm-ed-status"); if (p) { p.textContent = t || ""; p.classList.toggle("erro", !!erro); } };
    pintar();
    host.addEventListener("click", (e) => {
      const es = e.target.closest("[data-lm-escolher]");
      if (es) { host.querySelector('[data-lm-arquivo="' + es.dataset.lmEscolher + '"]')?.click(); return; }
      const ab = e.target.closest("[data-lm-abrir]");
      if (ab) { const [g, i] = ab.dataset.lmAbrir.split(":"); abrirVisor(st.valor[g], Number(i)); return; }
      const rm = e.target.closest("[data-lm-remover]");
      if (rm) {
        const [g, i] = rm.dataset.lmRemover.split(":"); const a = st.valor[g][Number(i)];
        st.valor[g].splice(Number(i), 1);
        if (a?.path) { if (st.novos.has(a.path)) { apagarArquivos(opts.sb, [a.path]); st.novos.delete(a.path); } else st.remover.push(a.path); }
        pintar(); opts.aoMudar?.();
      }
    });
    host.addEventListener("change", async (e) => {
      const inp = e.target.closest("[data-lm-arquivo]"); if (!inp) return;
      const g = inp.dataset.lmArquivo, arquivos = [...(inp.files || [])]; inp.value = "";
      for (const f of arquivos) {
        const video = /^video\//.test(f.type), foto = /^image\//.test(f.type);
        if (!video && !foto) { status("“" + f.name + "” não é foto nem vídeo.", true); continue; }
        if (f.size > LIMITE) { status("“" + f.name + "” passa de 200 MB. Grave um vídeo mais curto.", true); continue; }
        const ext = (f.name.split(".").pop() || (video ? "mp4" : "jpg")).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || (video ? "mp4" : "jpg");
        const path = opts.empresaId + "/" + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2)) + "." + ext;
        st.enviando++; status("Enviando " + (video ? "o vídeo" : "a foto") + " “" + f.name + "”…");
        host.querySelectorAll("input[type=file],[data-lm-escolher]").forEach((x) => { x.disabled = true; });
        try {
          const { error } = await opts.sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
          if (error) throw error;
          const url = opts.sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
          st.valor[g].push({ url, path, tipo: video ? "video" : "foto", nome: f.name });
          st.novos.add(path);
          status("");
        } catch (err) { status("Não foi possível enviar “" + f.name + "”: " + (err.message || err), true); }
        st.enviando--;
        pintar(); opts.aoMudar?.();
      }
    });
    return {
      valor: () => normalizar(st.valor),
      enviando: () => st.enviando > 0,
      pendentesRemover: () => st.remover.slice(),
      salvo() { st.novos.clear(); const r = st.remover.splice(0); if (r.length) apagarArquivos(opts.sb, r); },
      descartar() { const n = [...st.novos]; st.novos.clear(); if (n.length) apagarArquivos(opts.sb, n); }
    };
  }
  async function apagarArquivos(sb, paths) { try { if (sb && paths?.length) await sb.storage.from(BUCKET).remove(paths); } catch (e) { console.warn("[local-midia] apagar:", e); } }

  window.EasyLocLocalMidia = { html, montar, ligar, editor, apagarArquivos, vazio, normalizar };
})();
