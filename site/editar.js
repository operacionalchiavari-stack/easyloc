/* Modo edição do site (15/12/2026): o marketing edita o site em cima dele mesmo, como fazia no catálogo.
   Só carrega quando quem abre o site está logado no sistema (mesmo endereço: sessão "easyloc-auth") e tem a permissão
   "Editar o site" (site_pode_editar). Visitantes e decoradores nunca veem nada disto.
   - Barra no canto: "Editando para: Todos / um decorador". Com um decorador escolhido, as fotos da entrada, as capas das
     categorias e as fotos do Inspire-se valem só para ele (é o que ele vê quando entra com a conta dele).
   - Início: fotos da entrada (adicionar, tirar, ordem) e a foto de cada estilo.
   - Catálogo: trocar a capa de cada categoria e arrastar as categorias para mudar a ordem.
   - Categoria: arrastar as peças para mudar a ordem que todos veem.
   - Inspire-se: pastas, subpastas e fotos (inspire-se.js usa as funções daqui). */
import { EMPRESA, esc, foto, rpc, mostrarEntrada, enquadrar, capaHtml } from "./site.js?v=20261215-marketing";

const API = "https://awemuohtvwvrdzfxwrmd.supabase.co", CHAVE = "sb_publishable_tlm-v5vvX9jgChODJmDCtw_JqMxLtpZ";
const $ = (s, r = document) => r.querySelector(s);
const pagina = document.body.dataset.pagina;

function carregarSupabase() {
  if (window.supabase?.createClient) return Promise.resolve();
  return new Promise((ok, erro) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0";
    s.onload = ok; s.onerror = () => erro(new Error("Não foi possível carregar o Supabase."));
    document.head.append(s);
  });
}

export const editor = (async () => {
  if (!localStorage.getItem("easyloc-auth")) return null;
  await carregarSupabase();
  const sb = window.supabase.createClient(API, CHAVE, { auth: { storageKey: "easyloc-auth", persistSession: true, autoRefreshToken: true } });
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return null;
  const { data, error } = await sb.rpc("site_editor", { p_empresa: EMPRESA });
  if (error || !data?.pode) return null;
  const ed = criar(sb, data);
  montarBarra(ed);
  if (pagina === "home") montarHome(ed);
  if ($("#capas")) montarCapas(ed);
  if ($("#pecas")) montarPecas(ed);
  if ($("#midia")) montarMidia(ed, $("#midia"));
  if (document.body.classList.contains("item-tela-cheia")) montarItem(ed);
  return ed;
})().catch((e) => { console.warn("Modo edição do site:", e); return null; });

function criar(sb, dados) {
  const ed = {
    sb, dados, empresa: EMPRESA,
    clientes: dados.clientes || [],
    escopo: sessionStorage.getItem("site_edicao_escopo") || "",
    get cliente() { return this.clientes.find((c) => c.id === this.escopo) || null; },
    nomeEscopo() { return this.cliente ? this.cliente.nome : "Todos"; },
    mudarEscopo(id) {
      this.escopo = id || ""; sessionStorage.setItem("site_edicao_escopo", this.escopo);
      window.dispatchEvent(new CustomEvent("site-escopo", { detail: this.escopo }));
    },
    async recarregar() { const { data } = await sb.rpc("site_editor", { p_empresa: EMPRESA }); if (data?.pode) { this.dados = data; } return this.dados; },
    aviso, confirmar, reduzir, escolherArquivos,
    async enviar(bucket, path, blob, tipo) {
      const up = await sb.storage.from(bucket).upload(path, blob, { contentType: tipo || blob.type || "image/jpeg", upsert: false });
      if (up.error) throw up.error;
      return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
    },
  };
  const css = document.createElement("link"); css.rel = "stylesheet"; css.href = new URL("editar.css?v=20261215-marketing9", import.meta.url).href; document.head.append(css);
  document.body.classList.add("site-editando");
  if (sessionStorage.getItem("site_edicao_oculta") === "1") document.body.classList.add("site-edicao-oculta");
  return ed;
}

/* ---------- utilidades ---------- */
function aviso(texto, erro) {
  let t = $(".ed-aviso");
  if (!t) { t = document.createElement("div"); t.className = "ed-aviso"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = texto; t.classList.toggle("erro", Boolean(erro)); t.classList.add("ver");
  clearTimeout(t._r); t._r = setTimeout(() => t.classList.remove("ver"), erro ? 6000 : 2800);
}
const confirmar = (texto) => Promise.resolve(window.confirm(texto));
async function reduzir(file, max = 2400) {
  const bmp = await createImageBitmap(file); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  return new Promise((r) => c.toBlob(r, "image/jpeg", 0.86));
}
function escolherArquivos(multiplo) {
  return new Promise((ok) => {
    const i = document.createElement("input"); i.type = "file"; i.accept = "image/jpeg,image/png,image/webp"; i.multiple = Boolean(multiplo);
    i.addEventListener("change", () => ok([...i.files]));
    i.click();
  });
}
const erroTexto = (e) => e?.message || String(e);

/* ---------- barra do modo edição ---------- */
function montarBarra(ed) {
  const barra = document.createElement("div");
  barra.className = "ed-barra"; barra.setAttribute("role", "region"); barra.setAttribute("aria-label", "Edição do site");
  const opcoes = `<option value="">Todos (o site de sempre)</option>` + ed.clientes.map((c) => `<option value="${esc(c.id)}">${c.exclusivo ? "★ " : ""}${esc(c.nome)}</option>`).join("");
  barra.innerHTML = `<span class="ed-selo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg>Edição do site</span>
    <label class="ed-escopo">Editando para <select aria-label="Editar o site para">${opcoes}</select></label>
    <button type="button" class="ed-b" data-ed-ocultar aria-pressed="false">Ver como visitante</button>
    <a class="ed-b" href="../dashboard.html">Voltar ao sistema</a>`;
  document.body.append(barra);
  const sel = barra.querySelector("select");
  sel.value = ed.escopo;
  sel.addEventListener("change", () => { ed.mudarEscopo(sel.value); aviso(sel.value ? `Agora as edições valem só para ${ed.nomeEscopo()}.` : "Agora as edições valem para todos."); });
  const ocultar = barra.querySelector("[data-ed-ocultar]");
  const pintar = () => { const o = document.body.classList.contains("site-edicao-oculta"); ocultar.setAttribute("aria-pressed", String(o)); ocultar.textContent = o ? "Mostrar edição" : "Ver como visitante"; };
  ocultar.addEventListener("click", () => { document.body.classList.toggle("site-edicao-oculta"); sessionStorage.setItem("site_edicao_oculta", document.body.classList.contains("site-edicao-oculta") ? "1" : ""); pintar(); });
  pintar();
}

/* ---------- Início: fotos da entrada e foto de cada estilo ---------- */
function montarHome(ed) {
  const portal = $(".portal");
  if (portal) montarEntrada(ed, portal);
  const ambiente = $("#estilosAmbiente");
  if (ambiente) montarEstilos(ed, ambiente);
  if ($(".estudio")) montarEstudio(ed, $(".estudio"));
}

/* ---------- Ajustar uma foto no próprio lugar (arrastar = enquadrar, −/+ = zoom) ----------
   caixa: elemento onde a foto aparece (overflow escondido); img(): a foto visível; salvar({x,y,zoom}). */
function ajustarNoLugar(caixa, img, inicial, salvar, aoTerminar) {
  const a = { x: Number(inicial?.x ?? 50), y: Number(inicial?.y ?? 50), zoom: Number(inicial?.zoom ?? 1) };
  const barra = document.createElement("div");
  barra.className = "ed-ajuste ed-ajuste-solto";
  barra.innerHTML = `<span>Arraste a foto para enquadrar</span><button type="button" data-a="menos" aria-label="Diminuir o zoom">−</button><b class="ed-zoom"></b><button type="button" data-a="mais" aria-label="Aumentar o zoom">+</button><button type="button" data-a="centro">Centralizar</button><button type="button" data-a="cancelar">Cancelar</button><button type="button" class="cheio" data-a="salvar">Salvar</button>`;
  caixa.append(barra); caixa.classList.add("ed-ajustando");
  const limitar = (v, m, M) => Math.min(M, Math.max(m, v));
  const pintar = () => { enquadrar(img(), a); barra.querySelector(".ed-zoom").textContent = Math.round(a.zoom * 100) + "%"; };
  let arrasto = null;
  const baixo = (e) => { if (e.target.closest(".ed-ajuste")) return; e.preventDefault(); e.stopPropagation(); arrasto = { px: e.clientX, py: e.clientY, x: a.x, y: a.y }; caixa.setPointerCapture(e.pointerId); };
  const move = (e) => {
    if (!arrasto) return; const r = caixa.getBoundingClientRect(), k = 100 / a.zoom;
    a.x = limitar(arrasto.x - (e.clientX - arrasto.px) / r.width * k, 0, 100); a.y = limitar(arrasto.y - (e.clientY - arrasto.py) / r.height * k, 0, 100); pintar();
  };
  const cima = () => { arrasto = null; };
  const roda = (e) => { e.preventDefault(); a.zoom = limitar(a.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), 1, 4); pintar(); };
  caixa.addEventListener("pointerdown", baixo, true); caixa.addEventListener("pointermove", move); caixa.addEventListener("pointerup", cima); caixa.addEventListener("wheel", roda, { passive: false });
  const fim = (ok) => {
    if (!ok) enquadrar(img(), inicial);
    caixa.removeEventListener("pointerdown", baixo, true); caixa.removeEventListener("pointermove", move); caixa.removeEventListener("pointerup", cima); caixa.removeEventListener("wheel", roda);
    barra.remove(); caixa.classList.remove("ed-ajustando"); document.removeEventListener("keydown", esc_); aoTerminar?.();
  };
  const esc_ = (e) => { if (e.key === "Escape") fim(false); };
  document.addEventListener("keydown", esc_);
  barra.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-a]"); if (!b) return; e.preventDefault(); e.stopPropagation();
    if (b.dataset.a === "mais") { a.zoom = limitar(a.zoom + 0.1, 1, 4); pintar(); }
    else if (b.dataset.a === "menos") { a.zoom = limitar(a.zoom - 0.1, 1, 4); pintar(); }
    else if (b.dataset.a === "centro") { a.x = 50; a.y = 50; a.zoom = 1; pintar(); }
    else if (b.dataset.a === "cancelar") fim(false);
    else if (b.dataset.a === "salvar") {
      const v = { x: Math.round(a.x * 10) / 10, y: Math.round(a.y * 10) / 10, zoom: Math.round(a.zoom * 100) / 100 };
      try { await salvar(v); fim(true); aviso("Enquadramento salvo. Já aparece no site."); } catch (err) { aviso("Não foi possível salvar: " + erroTexto(err), true); }
    }
  });
  pintar();
}

/* ---------- Gaveta para escolher um móvel do acervo (desliza da direita, não cobre o lugar que está sendo editado) ---------- */
function escolherItem({ titulo, itens, primeiro = () => false, atual }) {
  return new Promise((ok) => {
    const g = document.createElement("aside"); g.className = "ed-gaveta"; g.setAttribute("role", "dialog"); g.setAttribute("aria-label", titulo);
    const nomeDe = (p) => [p.produto_base, p.produto].filter(Boolean).join(" ").trim() || p.descricao_total || "Peça";
    const chave = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const lista = [...itens].sort((a, b) => (primeiro(b) - primeiro(a)) || nomeDe(a).localeCompare(nomeDe(b), "pt-BR"));
    g.innerHTML = `<div class="ed-gaveta-topo"><h2>${esc(titulo)}</h2><button type="button" class="ed-x" data-fechar aria-label="Fechar">×</button></div>
      <input type="search" placeholder="Pesquisar pelo nome, categoria, cor…" aria-label="Pesquisar móvel"><div class="ed-gaveta-lista" role="list"></div>`;
    document.body.append(g); requestAnimationFrame(() => g.classList.add("aberta"));
    const host = g.querySelector(".ed-gaveta-lista"), busca = g.querySelector("input");
    const pintar = () => {
      const q = chave(busca.value).split(/\s+/).filter(Boolean);
      const vis = lista.filter((p) => q.every((w) => chave([nomeDe(p), p.categoria, p.cor, p.material, p.estilo].join(" ")).includes(w))).slice(0, 120);
      host.innerHTML = vis.map((p) => `<button type="button" role="listitem" data-id="${esc(p.id)}" class="${p.id === atual ? "atual" : ""}"><img loading="lazy" src="${esc(foto(p.foto_url, 240))}" alt=""><span>${esc(nomeDe(p))}</span><small>${esc(p.categoria || "")}${primeiro(p) ? " · sugerido" : ""}</small></button>`).join("") || '<p class="ed-ajuda">Nenhum móvel encontrado.</p>';
    };
    const fechar = (v) => { g.classList.remove("aberta"); setTimeout(() => g.remove(), 250); document.removeEventListener("keydown", tecla); ok(v); };
    const tecla = (e) => { if (e.key === "Escape") fechar(null); };
    document.addEventListener("keydown", tecla);
    g.addEventListener("click", (e) => { if (e.target.closest("[data-fechar]")) return fechar(null); const b = e.target.closest("button[data-id]"); if (b) fechar(lista.find((p) => p.id === b.dataset.id)); });
    busca.addEventListener("input", pintar); pintar(); busca.focus();
  });
}

/* ---------- Início: foto e móveis de cada estilo ---------- */
function montarEstilos(ed, ambiente) {
  ambiente.insertAdjacentHTML("beforeend", `<div class="ed-flutua ed-estilo"><button type="button" data-ed-estilo>Trocar foto</button><button type="button" data-ed-estilo-ajustar hidden>Ajustar</button><button type="button" data-ed-estilo-tirar hidden>Tirar</button></div>`);
  const tirar = ambiente.querySelector("[data-ed-estilo-tirar]"), ajustarB = ambiente.querySelector("[data-ed-estilo-ajustar]");
  const atualizar = () => { const tem = Boolean(ed.dados.estilos?.[ambiente.dataset.estilo]); tirar.hidden = !tem; ajustarB.hidden = !tem; };
  new MutationObserver(atualizar).observe(ambiente, { attributes: true, attributeFilter: ["data-estilo"] });
  const avisar = (k) => { const f = ed.dados.estilos?.[k]; window.dispatchEvent(new CustomEvent("site-estilo-foto", { detail: { k, url: f?.url || null, x: f?.x, y: f?.y, zoom: f?.zoom } })); };
  ambiente.querySelector("[data-ed-estilo]").addEventListener("click", async () => {
    const k = ambiente.dataset.estilo; if (!k) return;
    const [file] = await escolherArquivos(false); if (!file) return;
    try {
      aviso("Enviando…");
      const path = `${EMPRESA}/site/estilo-${crypto.randomUUID()}.jpg`, antiga = ed.dados.estilos?.[k];
      const url = await ed.enviar("empresas-logos", path, await reduzir(file, 1800), "image/jpeg");
      const { error } = await ed.sb.from("site_estilo_fotos").upsert({ empresa_id: EMPRESA, estilo: k, url, path, pos_x: 50, pos_y: 50, zoom: 1 }, { onConflict: "empresa_id,estilo" });
      if (error) throw error;
      if (antiga?.path) await ed.sb.storage.from("empresas-logos").remove([antiga.path]);
      (ed.dados.estilos ||= {})[k] = { url, path, x: 50, y: 50, zoom: 1 };
      avisar(k); atualizar(); aviso(`Foto do estilo ${ambiente.dataset.estiloNome || ""} salva. Use Ajustar para enquadrar.`);
    } catch (err) { aviso("Não foi possível enviar: " + erroTexto(err), true); }
  });
  ajustarB.addEventListener("click", () => {
    const k = ambiente.dataset.estilo, f = ed.dados.estilos?.[k]; if (!f) return;
    window.siteEstilos?.parar();
    ambiente.classList.add("ed-preso");
    ajustarNoLugar(ambiente, () => [...ambiente.querySelectorAll("img")].at(-1), f, async (v) => {
      const { error } = await ed.sb.from("site_estilo_fotos").update({ pos_x: v.x, pos_y: v.y, zoom: v.zoom }).eq("empresa_id", EMPRESA).eq("estilo", k);
      if (error) throw error; Object.assign(f, v); avisar(k);
    }, () => ambiente.classList.remove("ed-preso"));
  });
  tirar.addEventListener("click", async () => {
    const k = ambiente.dataset.estilo, f = ed.dados.estilos?.[k];
    if (!f || !(await confirmar("Tirar a foto deste estilo? O site volta a usar uma foto ambientada de um móvel do estilo."))) return;
    const { error } = await ed.sb.from("site_estilo_fotos").delete().eq("empresa_id", EMPRESA).eq("estilo", k);
    if (error) return aviso("Não foi possível tirar: " + error.message, true);
    if (f.path) await ed.sb.storage.from("empresas-logos").remove([f.path]);
    delete ed.dados.estilos[k]; avisar(k); atualizar(); aviso("Foto tirada.");
  });

  // Móveis do estilo: cada um dos 6 lugares pode ser trocado; "Automático" volta à escolha do site.
  let escolhidas = {};
  rpc("site_estilos_pecas").then((e) => { escolhidas = e || {}; decorar(); }).catch(() => {});
  const pecas = $("#estilosPecas");
  function decorar() {
    const k = ambiente.dataset.estilo, fixos = escolhidas[k] || {};
    pecas?.querySelectorAll(".estilo-peca[data-pos]").forEach((f) => {
      f.querySelector(".ed-peca")?.remove();
      const fixo = fixos[f.dataset.pos];
      f.insertAdjacentHTML("beforeend", `<span class="ed-flutua ed-peca"><button type="button" data-ed-peca>Trocar</button>${fixo ? '<button type="button" data-ed-peca-auto title="Voltar à escolha automática">Automático</button>' : ""}</span>`);
    });
  }
  window.addEventListener("site-estilo-pintado", decorar);
  pecas?.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-ed-peca],[data-ed-peca-auto]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const fig = b.closest(".estilo-peca"), pos = Number(fig.dataset.pos), k = ambiente.dataset.estilo, g = window.siteEstilos?.atual();
    if (!k || !g) return;
    window.siteEstilos.parar();
    try {
      if ("edPecaAuto" in b.dataset) {
        const { error } = await ed.sb.from("site_estilo_pecas").delete().eq("empresa_id", EMPRESA).eq("estilo", k).eq("posicao", pos); if (error) throw error;
        delete (escolhidas[k] || {})[pos];
        window.dispatchEvent(new CustomEvent("site-estilo-peca", { detail: { k, pos, item: null } })); aviso("Lugar volta à escolha automática.");
        return;
      }
      const doEstilo = new Set(g.itens.map((p) => p.id));
      const item = await escolherItem({ titulo: `Móvel para o estilo ${g.nome}`, itens: window.siteEstilos.itens(), primeiro: (p) => doEstilo.has(p.id), atual: fig.dataset.item });
      if (!item) return;
      const { error } = await ed.sb.from("site_estilo_pecas").upsert({ empresa_id: EMPRESA, estilo: k, posicao: pos, item_id: item.id }, { onConflict: "empresa_id,estilo,posicao" });
      if (error) throw error;
      (escolhidas[k] ||= {})[pos] = item.id;
      window.dispatchEvent(new CustomEvent("site-estilo-peca", { detail: { k, pos, item: item.id, dados: item } })); aviso("Móvel trocado. Já aparece no site.");
    } catch (err) { aviso("Não foi possível salvar: " + erroTexto(err), true); }
  }, true);
}

/* ---------- Início: móveis da prévia 3D ---------- */
function montarEstudio(ed, estudio) {
  const barra = document.createElement("div");
  barra.className = "ed-flutua ed-estudio"; barra.setAttribute("role", "group"); barra.setAttribute("aria-label", "Móveis do 3D");
  estudio.append(barra);
  let comModelo = null;
  const pintar = () => {
    const P = window.siteEstudio?.pecas; if (!P) return;
    barra.innerHTML = `<b>Móveis do 3D</b>` + Object.entries(P).map(([k, p]) => `<span class="ed-est-peca"><img src="${esc(p.img || `modelos/${k}.webp`)}" alt="">${esc(p.n)}<button type="button" data-ed-tres="${k}">Trocar</button>${p.item ? `<button type="button" data-ed-tres-orig="${k}" title="Voltar ao móvel original">Original</button>` : ""}</span>`).join("");
  };
  const esperar = setInterval(() => { if (window.siteEstudio) { clearInterval(esperar); pintar(); } }, 500);
  barra.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-ed-tres],[data-ed-tres-orig]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const k = b.dataset.edTres || b.dataset.edTresOrig;
    try {
      if (b.dataset.edTresOrig) {
        const { error } = await ed.sb.from("site_estudio_pecas").delete().eq("empresa_id", EMPRESA).eq("chave", k); if (error) throw error;
        window.dispatchEvent(new CustomEvent("site-estudio", { detail: { chave: k, dados: null } })); setTimeout(pintar, 50); aviso("Móvel original de volta.");
        return;
      }
      if (!comModelo) {
        aviso("Carregando os móveis com 3D…");
        const [m, dados] = await Promise.all([ed.sb.from("itens_modelos_3d").select("item_id").eq("empresa_id", EMPRESA).range(0, 4999), rpc("catalogo_publico_carregar")]);
        if (m.error) throw m.error;
        const ids = new Set((m.data || []).map((x) => x.item_id));
        comModelo = (dados?.itens || []).filter((p) => p.foto_url && ids.has(p.id));
      }
      const atual = window.siteEstudio.pecas[k];
      const item = await escolherItem({ titulo: `Trocar "${atual.n}" no 3D`, itens: comModelo, atual: atual.item, });
      if (!item) return;
      const { error } = await ed.sb.from("site_estudio_pecas").upsert({ empresa_id: EMPRESA, chave: k, item_id: item.id }, { onConflict: "empresa_id,chave" });
      if (error) throw error;
      const todas = await rpc("site_estudio");
      window.dispatchEvent(new CustomEvent("site-estudio", { detail: { chave: k, dados: todas?.[k] || null } }));
      setTimeout(pintar, 50); aviso("Móvel trocado no 3D. Já aparece no site.");
    } catch (err) { aviso("Não foi possível trocar: " + erroTexto(err), true); }
  });
}


/* ---------- Início: fotos da entrada, editadas em cima da própria foto ----------
   Sem janela: na foto do topo aparecem ‹ › (qual foto), Ajustar (arrastar o enquadramento e dar zoom), mover para
   antes/depois, Tirar e Adicionar. Enquanto edita, a troca automática para. */
function montarEntrada(ed, portal) {
  window.__siteEntradaEditor = true; // site.js não troca mais as fotos por conta própria
  let indice = 0, ctl = null, ajustando = null;
  const doEscopo = (id) => (ed.dados.entrada || []).filter((f) => (f.cliente_id || "") === (id || "")).sort((a, b) => a.ordem - b.ordem);
  const minhas = () => doEscopo(ed.escopo);
  // O que a tela mostra: as do escopo; um decorador sem fotos próprias vê as gerais (e não dá para mexer nelas aqui).
  const vistas = () => (ed.escopo && !minhas().length ? doEscopo("") : minhas());
  const herdadas = () => Boolean(ed.escopo && !minhas().length);
  portal.insertAdjacentHTML("beforeend", `<div class="ed-entrada" role="toolbar" aria-label="Fotos da entrada">
    <span class="ed-ent-nome"></span>
    <span class="ed-ent-grupo"><button type="button" data-e="ant" aria-label="Foto anterior">‹</button><b class="ed-ent-pos"></b><button type="button" data-e="prox" aria-label="Próxima foto">›</button></span>
    <span class="ed-ent-grupo ed-ent-foto"><button type="button" data-e="ajustar">Ajustar</button><button type="button" data-e="antes" aria-label="Mover para antes">← Mover</button><button type="button" data-e="depois" aria-label="Mover para depois">Mover →</button><button type="button" data-e="tirar">Tirar</button></span>
    <button type="button" class="ed-ent-add" data-e="add">+ Adicionar fotos</button>
  </div>
  <div class="ed-ajuste" hidden><span>Arraste a foto para enquadrar</span><button type="button" data-a="menos" aria-label="Diminuir o zoom">−</button><b class="ed-zoom">100%</b><button type="button" data-a="mais" aria-label="Aumentar o zoom">+</button><button type="button" data-a="centro">Centralizar</button><button type="button" data-a="cancelar">Cancelar</button><button type="button" class="cheio" data-a="salvar">Salvar</button></div>`);
  const barra = portal.querySelector(".ed-entrada"), ajuste = portal.querySelector(".ed-ajuste");
  function pintar(manter = true) {
    const lista = vistas();
    if (!manter || indice >= lista.length) indice = Math.max(0, Math.min(indice, lista.length - 1));
    ctl = mostrarEntrada(lista, { parado: true, inicio: indice, aoTrocar: (n) => { indice = n; barraInfo(); } });
    barraInfo();
  }
  function barraInfo() {
    const lista = vistas(), n = lista.length;
    barra.querySelector(".ed-ent-nome").textContent = herdadas() ? `${ed.nomeEscopo()} ainda vê as fotos de todos` : (ed.escopo ? `Entrada de ${ed.nomeEscopo()}` : "Entrada do site");
    barra.querySelector(".ed-ent-pos").textContent = n ? `${indice + 1} de ${n}` : "foto padrão";
    barra.querySelectorAll('[data-e="ant"],[data-e="prox"]').forEach((b) => (b.disabled = n < 2));
    barra.querySelector(".ed-ent-foto").hidden = !n || herdadas();
    barra.querySelector('[data-e="antes"]').disabled = indice === 0;
    barra.querySelector('[data-e="depois"]').disabled = indice >= n - 1;
    barra.querySelector(".ed-ent-add").textContent = herdadas() ? `+ Fotos só de ${ed.nomeEscopo()}` : "+ Adicionar fotos";
  }
  const salvarOrdem = async (lista) => { for (let k = 0; k < lista.length; k++) { lista[k].ordem = k; const { error } = await ed.sb.from("site_entrada_fotos").update({ ordem: k }).eq("id", lista[k].id); if (error) throw error; } };
  barra.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-e]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const lista = minhas(), f = lista[indice];
    try {
      if (b.dataset.e === "ant" || b.dataset.e === "prox") { indice = (indice + (b.dataset.e === "ant" ? -1 : 1) + vistas().length) % vistas().length; ctl?.ir(indice); barraInfo(); return; }
      if (b.dataset.e === "ajustar") return comecarAjuste(f);
      if (b.dataset.e === "antes" || b.dataset.e === "depois") {
        const j = indice + (b.dataset.e === "antes" ? -1 : 1);[lista[indice], lista[j]] = [lista[j], lista[indice]];
        await salvarOrdem(lista); indice = j; pintar(); aviso("Ordem salva.");
      } else if (b.dataset.e === "tirar") {
        if (!(await confirmar("Tirar esta foto da entrada do site?"))) return;
        const { error } = await ed.sb.from("site_entrada_fotos").delete().eq("id", f.id); if (error) throw error;
        if (f.path) await ed.sb.storage.from("empresas-logos").remove([f.path]);
        ed.dados.entrada = ed.dados.entrada.filter((x) => x.id !== f.id);
        await salvarOrdem(minhas()); pintar(); aviso("Foto tirada.");
      } else if (b.dataset.e === "add") {
        const arqs = await escolherArquivos(true); if (!arqs.length) return;
        for (const [n, file] of arqs.entries()) {
          aviso(`Enviando ${n + 1} de ${arqs.length}…`);
          if (file.size > 25 * 1024 * 1024) throw new Error(file.name + " passa de 25 MB.");
          const path = `${EMPRESA}/site/entrada-${crypto.randomUUID()}.jpg`;
          const url = await ed.enviar("empresas-logos", path, await reduzir(file, 2600), "image/jpeg");
          const { data, error } = await ed.sb.from("site_entrada_fotos").insert({ empresa_id: EMPRESA, url, path, ordem: minhas().length, cliente_id: ed.escopo || null })
            .select("id,url,path,ordem,cliente_id,x:pos_x,y:pos_y,zoom").single();
          if (error) throw error;
          ed.dados.entrada.push(data);
        }
        indice = minhas().length - 1; pintar();
        aviso(arqs.length > 1 ? "Fotos adicionadas. Use Ajustar para enquadrar cada uma." : "Foto adicionada. Use Ajustar para enquadrar.");
      }
    } catch (err) { aviso("Não foi possível salvar: " + erroTexto(err), true); }
  });

  // Ajustar: arrastar move o ponto da foto que fica no centro; + / − (ou a roda do mouse) mudam o zoom.
  function comecarAjuste(f) {
    const img = ctl?.imgs?.[indice]; if (!f || !img) return;
    ajustando = { f, img, x: Number(f.x ?? 50), y: Number(f.y ?? 50), zoom: Number(f.zoom ?? 1) };
    portal.classList.add("ed-ajustando"); barra.hidden = true; ajuste.hidden = false; atualizar();
  }
  function atualizar() {
    const a = ajustando; enquadrar(a.img, a);
    ajuste.querySelector(".ed-zoom").textContent = Math.round(a.zoom * 100) + "%";
  }
  function terminar(salvo) {
    if (!salvo && ajustando) enquadrar(ajustando.img, ajustando.f);
    ajustando = null; portal.classList.remove("ed-ajustando"); barra.hidden = false; ajuste.hidden = true;
  }
  const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
  let arrasto = null;
  portal.addEventListener("pointerdown", (e) => {
    if (!ajustando || e.target.closest(".ed-ajuste")) return;
    e.preventDefault(); arrasto = { px: e.clientX, py: e.clientY, x: ajustando.x, y: ajustando.y }; portal.setPointerCapture(e.pointerId);
  });
  portal.addEventListener("pointermove", (e) => {
    if (!arrasto) return;
    const r = portal.getBoundingClientRect(), k = 100 / ajustando.zoom;
    // arrastar para a direita mostra mais do lado esquerdo da foto
    ajustando.x = limitar(arrasto.x - (e.clientX - arrasto.px) / r.width * k, 0, 100);
    ajustando.y = limitar(arrasto.y - (e.clientY - arrasto.py) / r.height * k, 0, 100);
    atualizar();
  });
  portal.addEventListener("pointerup", () => { arrasto = null; });
  portal.addEventListener("wheel", (e) => { if (!ajustando) return; e.preventDefault(); ajustando.zoom = limitar(ajustando.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), 1, 4); atualizar(); }, { passive: false });
  ajuste.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-a]"); if (!b || !ajustando) return;
    e.preventDefault(); e.stopPropagation();
    const a = ajustando;
    if (b.dataset.a === "mais") { a.zoom = limitar(a.zoom + 0.1, 1, 4); atualizar(); }
    else if (b.dataset.a === "menos") { a.zoom = limitar(a.zoom - 0.1, 1, 4); atualizar(); }
    else if (b.dataset.a === "centro") { a.x = 50; a.y = 50; a.zoom = 1; atualizar(); }
    else if (b.dataset.a === "cancelar") terminar(false);
    else if (b.dataset.a === "salvar") {
      const dados = { pos_x: Math.round(a.x * 10) / 10, pos_y: Math.round(a.y * 10) / 10, zoom: Math.round(a.zoom * 100) / 100 };
      const { error } = await ed.sb.from("site_entrada_fotos").update(dados).eq("id", a.f.id);
      if (error) return aviso("Não foi possível salvar: " + error.message, true);
      Object.assign(a.f, { x: dados.pos_x, y: dados.pos_y, zoom: dados.zoom }); terminar(true); aviso("Enquadramento salvo. Já aparece no site.");
    }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && ajustando) terminar(false); });
  window.addEventListener("site-escopo", () => { if (ajustando) terminar(false); indice = 0; pintar(); });
  // Com a edição escondida ("Ver como visitante") as fotos voltam a passar sozinhas.
  let estava = document.body.classList.contains("site-edicao-oculta");
  new MutationObserver(() => {
    const oculta = document.body.classList.contains("site-edicao-oculta");
    if (oculta === estava) return; estava = oculta;
    if (oculta) { if (ajustando) terminar(false); mostrarEntrada(vistas()); } else pintar();
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  if (!document.body.classList.contains("site-edicao-oculta")) pintar();
}

/* ---------- Catálogo: capa de cada categoria e ordem das categorias ---------- */
function montarCapas(ed) {
  const capas = $("#capas");
  let base = null; // categorias como o site mostra para todos (com a capa geral escolhida)
  const lerBase = async () => { base = await rpc("site_categorias"); return base; };
  const capaDe = (cat, cliente) => (ed.dados.capas || []).find((k) => k.categoria === cat && (k.cliente_id || "") === (cliente || ""));
  async function pintar() {
    if (!base) await lerBase();
    capas.innerHTML = base.filter((c) => c.foto || capaDe(c.categoria, ed.escopo)).map((c) => capaHtml({ categoria: c.categoria, foto: capaDe(c.categoria, ed.escopo)?.url || c.foto })).join("");
    decorar();
  }
  function decorar() {
    capas.querySelectorAll("a[data-categoria]").forEach((a) => {
      if (a.querySelector(".ed-capa")) return;
      a.draggable = true;
      // A capa é escolhida dentro da categoria, num móvel ("Definir como capa da categoria"); aqui só a ordem.
      a.insertAdjacentHTML("beforeend", `<span class="ed-capa"><span class="ed-alca" title="Arraste para mudar a ordem" aria-hidden="true">⠿</span></span>`);
    });
  }
  capas.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-ed-capa],[data-ed-capa-auto]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const cat = b.closest("a[data-categoria]").dataset.categoria, antiga = capaDe(cat, ed.escopo);
    try {
      if ("edCapaAuto" in b.dataset) {
        if (!(await confirmar(`Voltar à capa automática de ${cat}${ed.escopo ? " para " + ed.nomeEscopo() : ""}?`))) return;
        const { error } = await ed.sb.from("site_categoria_capas").delete().eq("id", antiga.id); if (error) throw error;
        if (antiga.path) await ed.sb.storage.from("empresas-logos").remove([antiga.path]);
      } else {
        const [file] = await escolherArquivos(false); if (!file) return;
        aviso("Enviando…");
        const path = `${EMPRESA}/site/capa-${crypto.randomUUID()}.jpg`;
        const url = await ed.enviar("empresas-logos", path, await reduzir(file, 1400), "image/jpeg");
        if (antiga) {
          const { error } = await ed.sb.from("site_categoria_capas").update({ url, path }).eq("id", antiga.id); if (error) throw error;
          if (antiga.path) await ed.sb.storage.from("empresas-logos").remove([antiga.path]);
        } else {
          const { error } = await ed.sb.from("site_categoria_capas").insert({ empresa_id: EMPRESA, categoria: cat, cliente_id: ed.escopo || null, url, path }); if (error) throw error;
        }
      }
      await ed.recarregar(); if (!ed.escopo) await lerBase(); await pintar();
      aviso(`Capa de ${cat} salva${ed.escopo ? " para " + ed.nomeEscopo() : ""}.`);
    } catch (err) { aviso("Não foi possível salvar: " + erroTexto(err), true); }
  }, true);
  arrastar(capas, "a[data-categoria]", async () => {
    const ordem = [...capas.querySelectorAll("a[data-categoria]")].map((a) => a.dataset.categoria);
    const todas = [...ordem, ...(base || []).map((c) => c.categoria).filter((c) => !ordem.includes(c))];
    const { error } = await ed.sb.rpc("catalogo_categorias_reordenar", { p_empresa_id: EMPRESA, p_categorias: todas });
    if (error) { aviso("Não foi possível salvar a ordem: " + error.message, true); return; }
    base = null; aviso("Ordem das categorias salva. Vale para todos.");
  });
  window.addEventListener("site-escopo", pintar);
  window.addEventListener("site-capas", () => (ed.escopo ? pintar() : decorar()));
  if (ed.escopo) pintar(); else if (capas.querySelector("a[data-categoria]")) decorar();
}

/* ---------- Categoria: ordem das peças ---------- */
function montarPecas(ed) {
  const alvo = $("#pecas"), categoria = new URLSearchParams(location.search).get("c") || "";
  let capas = [];
  const capaAtual = () => capas.find((k) => (k.cliente_id || "") === (ed.escopo || ""));
  const lerCapas = async () => { const { data } = await ed.sb.from("site_categoria_capas").select("id,item_id,url,path,cliente_id").eq("empresa_id", EMPRESA).eq("categoria", categoria); capas = data || []; };
  const decorar = () => alvo.querySelectorAll("article[data-ids]").forEach((c) => {
    if (!c.querySelector(".ed-alca-p")) {
      c.draggable = true;
      c.insertAdjacentHTML("afterbegin", '<span class="ed-alca ed-alca-p" title="Arraste para mudar a ordem" aria-hidden="true">⠿</span>');
    }
    c.querySelector(".ed-capa-item")?.remove();
    const cap = capaAtual(), e = cap?.item_id && c.dataset.ids.split(",").includes(cap.item_id);
    c.insertAdjacentHTML("beforeend", `<button type="button" class="ed-flutua ed-capa-item${e ? " eh-capa" : ""}" data-ed-capa-item>${e ? "★ Capa da categoria · tirar" : "☆ Definir como capa da categoria"}</button>`);
  });
  window.addEventListener("site-pecas", decorar);
  window.addEventListener("site-escopo", decorar);
  lerCapas().then(decorar);
  alvo.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-ed-capa-item]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const c = b.closest("article[data-ids]"), sel = c.querySelector(".q")?.dataset.selecao || c.dataset.ids.split(",")[0];
    const img = c.querySelector(".q img"), cap = capaAtual(), quem = ed.escopo ? ` para ${ed.nomeEscopo()}` : "";
    try {
      if (b.classList.contains("eh-capa")) {
        const { error } = await ed.sb.from("site_categoria_capas").delete().eq("id", cap.id); if (error) throw error;
        aviso(`A capa de ${categoria}${quem} volta a ser automática.`);
      } else {
        const original = img?.dataset.original || img?.src.replace("/render/image/public/", "/object/public/").split("?")[0];
        const dados = { empresa_id: EMPRESA, categoria, cliente_id: ed.escopo || null, item_id: sel, url: original, path: null };
        const { error } = cap ? await ed.sb.from("site_categoria_capas").update({ item_id: sel, url: original, path: null }).eq("id", cap.id) : await ed.sb.from("site_categoria_capas").insert(dados);
        if (error) throw error;
        if (cap?.path) await ed.sb.storage.from("empresas-logos").remove([cap.path]);
        aviso(`Capa de ${categoria}${quem} definida.`);
      }
      await lerCapas(); decorar();
    } catch (err) { aviso("Não foi possível salvar: " + erroTexto(err), true); }
  }, true);
  arrastar(alvo, "article[data-ids]", async () => {
    const itens = []; let n = 0;
    alvo.querySelectorAll("article[data-ids]").forEach((c) => { n += 10; c.dataset.ids.split(",").filter(Boolean).forEach((id) => itens.push({ id, ordem: n })); });
    const { error } = await ed.sb.rpc("catalogo_reordenar", { p_empresa_id: EMPRESA, p_itens: itens });
    aviso(error ? "Não foi possível salvar a ordem: " + error.message : "Ordem das peças salva. Vale para todos.", Boolean(error));
  });
}

// Arrastar para reordenar (HTML5): os outros andam enquanto arrasta; salva ao soltar se a ordem mudou.
function arrastar(lista, seletor, salvar) {
  let pego = null, antes = "";
  const ordem = () => [...lista.querySelectorAll(seletor)].map((x) => x.dataset.categoria || x.dataset.ids).join("|");
  lista.addEventListener("dragstart", (e) => {
    if (!document.body.classList.contains("site-editando") || document.body.classList.contains("site-edicao-oculta")) return;
    pego = e.target.closest(seletor); if (!pego) return;
    antes = ordem(); pego.classList.add("ed-arrastando"); e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", "x"); } catch {}
  });
  lista.addEventListener("dragover", (e) => {
    if (!pego) return; e.preventDefault();
    const sobre = e.target.closest(seletor); if (!sobre || sobre === pego) return;
    const r = sobre.getBoundingClientRect(), depois = (e.clientX - r.left) / r.width > 0.5 || (e.clientY - r.top) / r.height > 0.85;
    sobre.parentNode.insertBefore(pego, depois ? sobre.nextSibling : sobre);
  });
  lista.addEventListener("drop", (e) => { if (pego) e.preventDefault(); });
  lista.addEventListener("dragend", () => {
    if (!pego) return; pego.classList.remove("ed-arrastando"); pego = null;
    if (ordem() !== antes) salvar();
  });
}

/* ---------- Página do item: fotos ambientadas (até 3), gerais ou só de um decorador ----------
   Na própria coluna da foto ambientada: as miniaturas na ordem em que aparecem, trocar (clicar na miniatura), mover, tirar e
   adicionar. Grava em itens_fotos, o mesmo lugar do Cadastro de Itens. */
function montarItem(ed) {
  let todas = [], item = null, carregando = 0;
  async function carregar(p) {
    item = p; const pedido = ++carregando;
    const { data, error } = await ed.sb.rpc("site_item_fotos", { p_empresa: EMPRESA, p_item: p.id });
    if (pedido !== carregando) return;
    if (error) return aviso("Não foi possível ler as fotos do item: " + error.message, true);
    todas = data || []; pintar();
  }
  const minhas = () => todas.filter((f) => f.tipo === "galeria" && (f.cliente_id || "") === (ed.escopo || "")).sort((a, b) => a.ordem - b.ordem);
  function pintar() {
    const aside = $(".item-ambiente"); if (!aside || !item) return;
    aside.querySelector(".ed-item")?.remove();
    const lista = minhas();
    aside.insertAdjacentHTML("beforeend", `<div class="ed-flutua ed-item" role="group" aria-label="Fotos ambientadas">
      <span class="ed-item-tit">Fotos ambientadas ${ed.escopo ? "de " + esc(ed.nomeEscopo()) : ""} <small>${lista.length} de 3</small></span>
      <div class="ed-item-fotos">${lista.map((f, i) => `<figure><button type="button" data-it-trocar="${i}" title="Trocar esta foto" aria-label="Trocar a foto ${i + 1}"><img src="${esc(foto(f.url, 200))}" alt=""></button>
        <figcaption><button type="button" data-it-mover="${i}" data-d="-1" ${i ? "" : "disabled"} aria-label="Mover para antes">←</button><button type="button" data-it-tirar="${i}" aria-label="Tirar a foto ${i + 1}">×</button><button type="button" data-it-mover="${i}" data-d="1" ${i < lista.length - 1 ? "" : "disabled"} aria-label="Mover para depois">→</button></figcaption></figure>`).join("")}
      ${lista.length < 3 ? '<button type="button" class="ed-item-add" data-it-add><span>+</span>Adicionar</button>' : ""}</div></div>`);
  }
  async function salvar(lista, msg) {
    const { data, error } = await ed.sb.rpc("site_item_ambientadas_salvar", { p_empresa: EMPRESA, p_item: item.id, p_cliente: ed.escopo || null,
      p_fotos: lista.map((f) => ({ url: f.url, path: f.path, mime: f.mime || "image/jpeg", tamanho: f.tamanho || null })) });
    if (error) { const novas = lista.filter((f) => !f.id && f.path).map((f) => f.path); if (novas.length) await ed.sb.storage.from("itens").remove(novas); throw error; }
    if (data?.length) await ed.sb.storage.from("itens").remove(data);
    const { data: novas } = await ed.sb.rpc("site_item_fotos", { p_empresa: EMPRESA, p_item: item.id });
    todas = novas || [];
    // A página mostra as gerais + as do decorador escolhido (o que ele vê quando entra com a conta).
    window.siteItem?.fotos(item.id, todas.filter((f) => !f.cliente_id || f.cliente_id === ed.escopo), ed.escopo);
    aviso(msg);
  }
  async function subir(file) {
    const path = `${EMPRESA}/${item.id}/${ed.escopo ? "cliente-" + ed.escopo : "geral"}/galeria-${crypto.randomUUID()}.jpg`;
    const blob = await reduzir(file, 2000);
    return { url: await ed.enviar("itens", path, blob, "image/jpeg"), path, mime: "image/jpeg", tamanho: blob.size };
  }
  document.addEventListener("click", async (e) => {
    const b = e.target.closest(".ed-item [data-it-trocar],.ed-item [data-it-mover],.ed-item [data-it-tirar],.ed-item [data-it-add]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const lista = minhas().map((f) => ({ ...f }));
    try {
      if ("itAdd" in b.dataset) {
        const arqs = (await escolherArquivos(true)).slice(0, 3 - lista.length); if (!arqs.length) return;
        for (const [n, f] of arqs.entries()) { aviso(`Enviando ${n + 1} de ${arqs.length}…`); lista.push(await subir(f)); }
        await salvar(lista, "Fotos ambientadas adicionadas. Já aparecem no site.");
      } else if ("itTrocar" in b.dataset) {
        const [f] = await escolherArquivos(false); if (!f) return;
        aviso("Enviando…"); lista[+b.dataset.itTrocar] = await subir(f);
        await salvar(lista, "Foto trocada.");
      } else if ("itTirar" in b.dataset) {
        if (!(await confirmar("Tirar esta foto ambientada?"))) return;
        lista.splice(+b.dataset.itTirar, 1); await salvar(lista, "Foto tirada.");
      } else {
        const i = +b.dataset.itMover, j = i + +b.dataset.d;[lista[i], lista[j]] = [lista[j], lista[i]];
        await salvar(lista, "Ordem salva.");
      }
    } catch (err) { aviso("Não foi possível salvar: " + erroTexto(err), true); }
  }, true);
  window.addEventListener("site-item", (e) => { if (item?.id === e.detail.id) pintar(); else carregar(e.detail); });
  window.addEventListener("site-escopo", () => { if (item) window.siteItem?.fotos(item.id, todas.filter((f) => !f.cliente_id || f.cliente_id === ed.escopo), ed.escopo); });
  const p = window.siteItem?.atual(); if (p) carregar(p);
}

/* ---------- Mídia: acrescentar matérias e tirar as que não devem aparecer ---------- */
function montarMidia(ed, grade) {
  const decorar = () => {
    // "+ Nova matéria" só na página Mídia; na Início (Chiavari na mídia) ficam só os "×".
    if (pagina === "midia" && !grade.querySelector(".ed-nova-mat")) grade.insertAdjacentHTML("afterbegin", `<button type="button" class="ed-flutua ed-nova-mat" data-ed-nova-mat><span>+</span>Nova matéria</button>`);
    grade.querySelectorAll("a.mat").forEach((a) => { if (!a.querySelector(".ed-tirar-mat")) a.insertAdjacentHTML("beforeend", `<span class="ed-flutua ed-tirar-mat" role="button" tabindex="0" title="Tirar esta matéria do site" aria-label="Tirar esta matéria do site">×</span>`); });
  };
  const recarregar = async () => {
    if (window.siteMidiaRepintar) return window.siteMidiaRepintar();
    const { listaMidias, materia } = await import("./site.js?v=20261215-marketing");
    grade.innerHTML = (await listaMidias()).slice(0, 4).map(materia).join(""); decorar();
  };
  window.addEventListener("site-midias", decorar); decorar();
  new MutationObserver(() => { if (!grade.querySelector(".ed-mat-form")) decorar(); }).observe(grade, { childList: true });
  grade.addEventListener("click", async (e) => {
    const tirar = e.target.closest(".ed-tirar-mat"), nova = e.target.closest("[data-ed-nova-mat]"), salvar = e.target.closest("[data-ed-mat-salvar]"), cancelar = e.target.closest("[data-ed-mat-cancelar]");
    if (!tirar && !nova && !salvar && !cancelar) return;
    e.preventDefault(); e.stopPropagation();
    try {
      if (tirar) {
        const a = tirar.closest("a.mat"); if (!(await confirmar("Tirar esta matéria do site?"))) return;
        if (a.dataset.midiaId) {
          const m = (ed.dados.midias || []).find((x) => x.id === a.dataset.midiaId);
          const { error } = await ed.sb.from("site_midias").delete().eq("id", a.dataset.midiaId); if (error) throw error;
          if (m?.foto_path) await ed.sb.storage.from("empresas-logos").remove([m.foto_path]);
        } else {
          const { error } = await ed.sb.from("site_midias").insert({ empresa_id: EMPRESA, oculta: true, origem_url: a.dataset.midiaUrl }); if (error) throw error;
        }
        await ed.recarregar(); await recarregar(); aviso("Matéria tirada do site.");
      } else if (nova) {
        // Cartão de cadastro no próprio lugar da matéria (sem janela).
        nova.outerHTML = `<form class="ed-mat-form" autocomplete="off">
          <label class="ed-mat-foto"><input type="file" accept="image/jpeg,image/png,image/webp" hidden><span>Escolher foto</span></label>
          <input name="url" type="url" required placeholder="Link da matéria (https://…)">
          <input name="titulo" required placeholder="Título da matéria">
          <input name="veiculo" required placeholder="Onde saiu (revista, site…)">
          <input name="data" type="date" required>
          <div><button type="button" class="ed-b" data-ed-mat-cancelar>Cancelar</button><button type="button" class="ed-b cheio" data-ed-mat-salvar>Salvar matéria</button></div></form>`;
        const form = grade.querySelector(".ed-mat-form"), arq = form.querySelector("input[type=file]");
        arq.addEventListener("change", () => { const f = arq.files[0]; if (f) { const r = form.querySelector(".ed-mat-foto"); r.style.backgroundImage = `url(${URL.createObjectURL(f)})`; r.classList.add("com-foto"); } });
        form.querySelector("[name=url]").focus();
      } else if (cancelar) { grade.querySelector(".ed-mat-form")?.remove(); decorar(); }
      else if (salvar) {
        const form = salvar.closest("form"), d = Object.fromEntries(new FormData(form)), file = form.querySelector("input[type=file]").files[0];
        if (!form.reportValidity()) return;
        if (!file) return aviso("Escolha a foto da matéria.", true);
        salvar.disabled = true; aviso("Enviando…");
        const path = `${EMPRESA}/site/midia-${crypto.randomUUID()}.jpg`;
        const foto_url = await ed.enviar("empresas-logos", path, await reduzir(file, 1400), "image/jpeg");
        const { error } = await ed.sb.from("site_midias").insert({ empresa_id: EMPRESA, titulo: d.titulo.trim(), veiculo: d.veiculo.trim(), data: d.data, url: d.url.trim(), foto_url, foto_path: path });
        if (error) { salvar.disabled = false; throw error; }
        await ed.recarregar(); await recarregar(); aviso("Matéria adicionada.");
      }
    } catch (err) { aviso("Não foi possível salvar: " + erroTexto(err), true); }
  }, true);
}

/* ---------- Inspire-se (usado por inspire-se.js) ---------- */
// Janelinha só do nome da pasta, igual à do catálogo (criar e renomear). Resolve com o nome ou null.
export function pedirNomePasta({ titulo, valor = "", acao }) {
  return new Promise((ok) => {
    const d = document.createElement("dialog"); d.className = "ed-dlg ed-dlg-pasta";
    d.innerHTML = `<form method="dialog"><h2>${esc(titulo)}</h2><label><span>Nome da pasta</span><input type="text" maxlength="80" required value="${esc(valor)}" placeholder="Ex.: Casamentos ao ar livre"></label>
      <div class="ed-acoes"><button type="button" class="ed-b" data-cancelar>Cancelar</button><button type="submit" class="ed-b cheio">${esc(acao)}</button></div></form>`;
    document.body.append(d);
    const input = d.querySelector("input"); let resposta = null;
    d.querySelector("[data-cancelar]").addEventListener("click", () => d.close());
    d.querySelector("form").addEventListener("submit", (e) => { const n = input.value.replace(/\s+/g, " ").trim(); if (!n) { e.preventDefault(); return; } resposta = n; });
    d.addEventListener("close", () => { d.remove(); ok(resposta); });
    d.showModal(); input.select();
  });
}
export async function bibliotecaEditor(ed) {
  const [p, f] = await Promise.all([
    ed.sb.from("biblioteca_pastas").select("id,nome,ordem,pai_id,automatica").eq("empresa_id", EMPRESA).order("ordem").order("nome"),
    ed.sb.from("biblioteca_fotos").select("id,categoria,pasta_id,titulo,url,path,ordem,cliente_id,criado_em").eq("empresa_id", EMPRESA).order("ordem", { nullsFirst: false }).order("criado_em").range(0, 4999),
  ]);
  if (p.error || f.error) throw p.error || f.error;
  return { pastas: p.data || [], fotos: f.data || [] };
}
export async function criarPasta(ed, nome, pai, irmas) {
  const { data, error } = await ed.sb.from("biblioteca_pastas").insert({ empresa_id: EMPRESA, nome, pai_id: pai || null, ordem: irmas }).select("id,nome,ordem,pai_id,automatica").single();
  if (error) throw (/duplicate|unique/i.test(error.message) ? new Error("Já existe uma pasta com esse nome aqui.") : error);
  return data;
}
export async function renomearPasta(ed, id, nome) {
  const { error } = await ed.sb.from("biblioteca_pastas").update({ nome }).eq("id", id);
  if (error) throw (/duplicate|unique/i.test(error.message) ? new Error("Já existe uma pasta com esse nome aqui.") : error);
}
export async function excluirPasta(ed, id, paths) {
  const { error } = await ed.sb.from("biblioteca_pastas").delete().eq("id", id); if (error) throw error;
  if (paths.length) await ed.sb.storage.from("biblioteca").remove(paths);
}
export async function enviarFotos(ed, pasta, files, aoAndar) {
  const novas = [];
  for (const [n, file] of files.entries()) {
    aoAndar?.(n + 1, files.length);
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) continue;
    const blob = file.size > 4 * 1024 * 1024 ? await reduzir(file, 2600) : file, tipo = blob.type || file.type;
    const ext = { "image/png": "png", "image/webp": "webp" }[tipo] || "jpg";
    const path = `${EMPRESA}/${ed.escopo ? ed.escopo + "/" : ""}${pasta.id}/${crypto.randomUUID()}.${ext}`;
    const url = (await ed.enviar("biblioteca", path, blob, tipo)) + "?v=" + Date.now();
    const { data, error } = await ed.sb.from("biblioteca_fotos").insert({ empresa_id: EMPRESA, cliente_id: ed.escopo || null, categoria: pasta.nome, pasta_id: pasta.id, path, url, mime_type: tipo, tamanho_bytes: blob.size })
      .select("id,categoria,pasta_id,titulo,url,path,ordem,cliente_id,criado_em").single();
    if (error) throw error;
    novas.push(data);
  }
  return novas;
}
export async function removerFoto(ed, f) {
  const { error } = await ed.sb.from("biblioteca_fotos").delete().eq("id", f.id); if (error) throw error;
  if (f.path) await ed.sb.storage.from("biblioteca").remove([f.path]);
}
