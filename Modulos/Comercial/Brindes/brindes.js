/* Brindes de fim de ano (dez/2026). Uma campanha por ano (brindes_campanhas). Abas:
   - Ranking: quem mais trouxe locação no ano. Em 2026 vem da planilha de faturamento importada (brindes_faturamento);
     a partir de 2027, a campanha com fonte "sistema" lê os pedidos reservados (RPC brindes_pedidos_sistema).
     Nomes com grafias diferentes são juntados (brindes_nomes.nome_final) e quem não é decorador sai (ignorar).
   - Lista de brindes: quem recebe (brindes_pessoas), por categoria; incluir à mão; retirar só com motivo.
   - Kits: tipos de brinde com fotos; cada pessoa recebe um kit.
   - Link de endereços: link único para todos; o decorador escreve nome, telefone, endereço (Google), quem recebe na
     ausência; a resposta (brindes_respostas) é ligada à pessoa da lista.
   - Entregas: rotas por entregador e dia, ordem pelo menor caminho a partir do galpão, Google Maps, foto de quem recebeu
     (app do celular, Modulos/Comercial/Brindes/entregas.html).
   - Histórico: todas as campanhas, o que cada pessoa recebeu e as fotos das entregas. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const brl = (n) => (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const brl2 = (n) => (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const int = (n) => (Number(n) || 0).toLocaleString("pt-BR");
  const chave = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9&]+/g, " ").trim();
  const dataBr = (d) => { if (!d) return ""; const s = String(d).slice(0, 10).split("-"); return s.length === 3 ? s[2] + "/" + s[1] + "/" + s[0] : String(d); };
  const dataHora = (d) => d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  const fone = (t) => { const d = String(t || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, ""); if (d.length === 11) return "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7); if (d.length === 10) return "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6); return t || ""; };
  // Ponto de partida das rotas = "Endereço Google" do cadastro da empresa (Parâmetros › Dados da empresa).
  // Sem endereço cadastrado (ou se o Google não achar), fica este ponto de reserva.
  const GALPAO = { lat: -22.3866, lng: -43.1338 };
  const CATS = [
    ["decorador", "Decoradores", "Decorador"], ["assistente", "Assistentes", "Assistente"], ["parceiro", "Parceiros", "Parceiro"],
    ["cerimonial", "Cerimoniais", "Cerimonial"], ["apoio", "Apoios", "Apoio"], ["local", "Locais", "Local"], ["outro", "Outros", "Outro"],
  ];
  const catNome = (c) => (CATS.find((x) => x[0] === c) || CATS[6])[2];
  const ORDENS = { liq: "Locação líquida", loc: "Locação total", eventos: "Eventos" };
  const ORDENS_LISTA = { ranking: "Ranking", nome: "Nome", cidade: "Cidade", entrega: "Entrega" };
  const S = {
    sb: null, emp: null, pode: false, podeSel: false, podeDist: false, podeRot: false, aba: "ranking", campanhas: [], camp: null,
    fat: [], nomes: new Map(), pessoas: [], todas: [], kits: [], respostas: [], rotas: [], entregadores: [],
    ordem: "liq", busca: "", filtroRank: "todos", filtroCat: "todas", filtroSit: "todas", buscaLista: "", ordemLista: (() => { try { return localStorage.getItem("brindes_ordem_lista") || "ranking"; } catch (_) { return "ranking"; } })(),
    respAba: "nova", urls: new Map(), ranking: null, ignorados: [], mapa: null, marcadores: [], rotaAberta: null, buscaHist: "",
  };

  function avisar(msg, tipo = "aviso") { window.alerta ? window.alerta(msg, "Brindes", tipo === "ok" ? "success" : tipo === "erro" ? "error" : "warning") : alert(msg); }
  async function confirmar(msg, titulo = "Brindes", textoSim = "Sim") { return window.confirmarGlobal ? window.confirmarGlobal(msg, titulo, { confirmarTexto: textoSim, cancelarTexto: "Cancelar" }) : confirm(msg); }
  async function q(promessa) { const { data, error } = await promessa; if (error) throw new Error(error.message); return data; }
  async function rpc(nome, args) { return q(S.sb.rpc(nome, args)); }
  function iniciais(nome) { return String(nome || "?").replace(/\(.*?\)/g, "").split(/[\s\-–·/]+/).filter((p) => p && /[a-zà-ú]/i.test(p[0])).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?"; }
  function avatar(nome, cat, cls = "") { return '<span class="bd-av ' + esc(cat || "decorador") + " " + cls + '" aria-hidden="true">' + esc(iniciais(nome)) + "</span>"; }

  /* ---------- Fotos (bucket privado "brindes") ---------- */
  async function urls(paths) {
    const faltam = [...new Set(paths.filter((p) => p && !S.urls.has(p)))];
    for (let i = 0; i < faltam.length; i += 100) {
      const { data } = await S.sb.storage.from("brindes").createSignedUrls(faltam.slice(i, i + 100), 3600 * 6);
      (data || []).forEach((d) => { if (d.signedUrl) S.urls.set(d.path, d.signedUrl); });
    }
  }
  const urlDe = (p) => (p ? S.urls.get(p) || "" : "");
  async function comprimir(arquivo, max = 1800) {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Não foi possível abrir a imagem.")); i.src = URL.createObjectURL(arquivo); });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
    return new Promise((res) => c.toBlob((b) => res(b), "image/jpeg", 0.86));
  }
  async function subirFoto(arquivo, pasta) {
    const blob = await comprimir(arquivo);
    const path = S.emp + "/" + S.camp.id + "/" + pasta + "/" + crypto.randomUUID() + ".jpg";
    const { error } = await S.sb.storage.from("brindes").upload(path, blob, { contentType: "image/jpeg" });
    if (error) throw new Error(error.message);
    return path;
  }

  /* ---------- Visor de fotos ---------- */
  const visor = { lista: [], i: 0 };
  function abrirVisor(lista, i = 0) {
    visor.lista = lista.filter((x) => x.url); visor.i = Math.max(0, Math.min(i, visor.lista.length - 1));
    if (!visor.lista.length) return;
    pintarVisor(); $("bdVisor").hidden = false;
  }
  function pintarVisor() {
    const f = visor.lista[visor.i]; $("bdVisorImg").src = f.url; $("bdVisorLegenda").textContent = f.legenda || "";
    document.querySelectorAll("[data-visor-ir]").forEach((b) => { b.hidden = visor.lista.length < 2; });
  }
  $("bdVisor").addEventListener("click", (e) => {
    if (e.target.closest("[data-visor-fechar]") || e.target.id === "bdVisor") { $("bdVisor").hidden = true; return; }
    const ir = e.target.closest("[data-visor-ir]"); if (ir) { visor.i = (visor.i + Number(ir.dataset.visorIr) + visor.lista.length) % visor.lista.length; pintarVisor(); }
  });
  document.addEventListener("keydown", (e) => {
    if (!$("bdVisor").hidden) { if (e.key === "Escape") $("bdVisor").hidden = true; else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { visor.i = (visor.i + (e.key === "ArrowRight" ? 1 : -1) + visor.lista.length) % visor.lista.length; pintarVisor(); } return; }
    if (e.key === "Escape" && $("bdGaveta").classList.contains("aberta") && !$("bdDialog").open) fecharGaveta();
  });

  /* ---------- Janela ---------- */
  function dialogo(titulo, corpo, botoes, montar, largura) {
    const d = $("bdDialog"); $("bdDialogTitulo").textContent = titulo; $("bdErro").textContent = "";
    d.style.width = largura || ""; $("bdDialogCorpo").innerHTML = corpo;
    const rod = $("bdDialogRodape"); rod.innerHTML = "";
    botoes.forEach((b) => { const el = document.createElement("button"); el.type = "button"; el.className = "bd-btn " + (b.classe || "secundario"); el.textContent = b.rotulo; el.onclick = async () => { el.disabled = true; try { await b.acao(); } catch (err) { $("bdErro").textContent = err.message || String(err); } finally { el.disabled = false; } }; rod.appendChild(el); });
    if (!d.open) d.showModal();
    montar?.($("bdDialogCorpo"));
  }
  const fecharDialogo = () => $("bdDialog").close();
  const erroDialogo = (m) => { $("bdErro").textContent = m; };
  $("bdDialog").addEventListener("click", (e) => { if (e.target.closest("[data-fechar-dialog]")) fecharDialogo(); });

  /* ---------- Carregar ---------- */
  async function carregarCampanhas() {
    S.campanhas = await q(S.sb.from("brindes_campanhas").select("*").eq("empresa_id", S.emp).order("ano", { ascending: false }));
    const pedido = Number(new URLSearchParams(location.search).get("ano")) || Number(sessionStorage.getItem("brindes_ano"));
    S.camp = S.campanhas.find((c) => c.ano === pedido) || S.campanhas.find((c) => !c.encerrada) || S.campanhas[0] || null;
  }
  async function carregar() {
    if (!S.camp) { pintarCampanhas(); $("bdConteudo").innerHTML = '<div class="bd-vazio grande"><p>Nenhuma campanha ainda.</p>' + (S.pode ? '<button type="button" class="bd-btn primario" data-acao="nova-campanha">Criar a campanha de ' + new Date().getFullYear() + "</button>" : "") + "</div>"; return; }
    sessionStorage.setItem("brindes_ano", S.camp.ano);
    const c = S.camp.id;
    const [nomes, todas, kits, resp, rotas, fat] = await Promise.all([
      q(S.sb.from("brindes_nomes").select("*").eq("empresa_id", S.emp)),
      carregarTodas(),
      q(S.sb.from("brindes_kits").select("*").eq("empresa_id", S.emp).order("ordem").order("created_at")),
      q(S.sb.from("brindes_respostas").select("*").eq("campanha_id", c).order("created_at", { ascending: false })),
      q(S.sb.from("brindes_rotas").select("*").eq("campanha_id", c).order("data", { nullsFirst: false }).order("created_at")),
      carregarFaturamento(),
    ]);
    S.nomes = new Map(nomes.map((n) => [n.chave, n]));
    // Endereços a mais (principal_id) ficam em S.extras e pendurados na pessoa (p.extras); S.todas/S.pessoas só têm as pessoas.
    S.extras = todas.filter((p) => p.principal_id); const pessoas0 = todas.filter((p) => !p.principal_id);
    S.todas = pessoas0; S.pessoas = pessoas0.filter((p) => p.campanha_id === c);
    prepararEnderecos();
    S.todosKits = kits; S.kits = kits.filter((k) => k.campanha_id === c);
    S.respostas = resp; S.rotas = rotas; S.fat = fat;
    S.ranking = montarRanking();
    if (!S.abaDoEndereco && !S.kits.length && S.camp && !S.camp.encerrada) { S.aba = "kits"; } S.abaDoEndereco = true;
    const fotos = [];
    kits.forEach((k) => (k.fotos || []).forEach((f) => fotos.push(f.path)));
    todas.forEach((p) => fotos.push(p.foto_path));
    await urls(fotos);
    pintarCampanhas(); pintarResumo(); pintarContadores(); pintar();
    if (vigiarRespostas.camp !== c) { vigiarRespostas.camp = c; vigiarRespostas(); } else respAssinatura = assinaturaResp(S.respostas);
  }
  /* Respostas novas do link entram sozinhas (10/12/2026): Realtime em brindes_respostas + conferência a cada 30 s com a aba visível. */
  let respAssinatura = "", respTimer = null, respCanal = null;
  const assinaturaResp = (l) => l.map((r) => r.id + ":" + r.status + ":" + (r.pessoa_id || "")).join("|");
  async function atualizarRespostas() {
    if (!S.camp || document.hidden) return;
    let resp; try { resp = await q(S.sb.from("brindes_respostas").select("*").eq("campanha_id", S.camp.id).order("created_at", { ascending: false })); } catch (_) { return; }
    const ass = assinaturaResp(resp); if (ass === respAssinatura) return;
    S.respostas = resp; respAssinatura = ass;
    pintarContadores();
    if (S.aba === "link" && !$("bdDialog").open) pintar();
  }
  function vigiarRespostas() {
    respAssinatura = assinaturaResp(S.respostas || []);
    if (!respTimer) { respTimer = setInterval(atualizarRespostas, 30000); document.addEventListener("visibilitychange", () => { if (!document.hidden) atualizarRespostas(); }); }
    if (respCanal) { try { S.sb.removeChannel(respCanal); } catch (_) {} respCanal = null; }
    if (!S.camp || !S.sb.channel) return;
    respCanal = S.sb.channel("brindes-resp-" + S.camp.id).on("postgres_changes", { event: "*", schema: "public", table: "brindes_respostas", filter: "campanha_id=eq." + S.camp.id }, () => { clearTimeout(vigiarRespostas.t); vigiarRespostas.t = setTimeout(atualizarRespostas, 400); }).subscribe();
  }
  /* Vários endereços (10/12/2026): quem recebe mais de uma caixa pode dividir as caixas em até 1 endereço por caixa.
     A pessoa guarda o total; cada endereço a mais (linha com principal_id) guarda as caixas dele; o 1º fica com o resto. */
  function prepararEnderecos() {
    const porMain = new Map(); (S.extras || []).forEach((x) => { const l = porMain.get(x.principal_id) || []; l.push(x); porMain.set(x.principal_id, l); });
    S.todas.forEach((p) => {
      p.extras = (porMain.get(p.id) || []).filter((x) => x.status === "lista").sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
      p.qtdEnt = (p.quantidade || 1) - p.extras.reduce((a, x) => a + (x.quantidade || 1), 0);
      p.extras.forEach((x, i) => { x.principal = p; x.ordemEnd = i + 2; x.qtdEnt = x.quantidade || 1; x.nome = p.nome + " · " + (i + 2) + "º endereço"; });
    });
    S.destinos = S.pessoas.filter((p) => p.status === "lista").flatMap((p) => [p, ...p.extras]);
  }
  const porId = (id) => S.pessoas.find((x) => x.id === id) || (S.extras || []).find((x) => x.id === id) || null;
  async function novoEndereco(p) {
    if (p.qtdEnt < 2) return avisar(p.nome + " recebe " + p.quantidade + (p.quantidade === 1 ? " caixa" : " caixas") + ": para outro endereço, aumente a quantidade na aba Candidatos.", "aviso");
    const novo = await q(S.sb.from("brindes_pessoas").insert({ empresa_id: S.emp, campanha_id: S.camp.id, principal_id: p.id, nome: p.nome, categoria: p.categoria, quantidade: 1, telefone: p.telefone || null, origem: "manual", incluido_motivo: "Outro endereço de " + p.nome }).select().single());
    S.endEditando = novo.id; await carregar(); return novo;
  }
  async function removerEndereco(x) {
    const msg = x.entrega_status === "entregue" ? "Este endereço já foi entregue. Tirar mesmo assim? A entrega some da lista." : "Tirar o " + x.ordemEnd + "º endereço? As caixas dele voltam para o 1º endereço.";
    if (!(await confirmar(msg, "Tirar endereço", "Tirar"))) return;
    try { await q(S.sb.from("brindes_pessoas").delete().eq("id", x.id)); await carregar(); } catch (err) { avisar(err.message, "erro"); }
  }
  async function mudarCaixasEndereco(x, d) {
    const nova = (x.quantidade || 1) + d; if (nova < 1) return;
    if (d > 0 && x.principal.qtdEnt <= 1) return avisar("Todas as caixas de " + x.principal.nome + " já estão divididas (o 1º endereço fica com pelo menos 1). Aumente a quantidade na aba Candidatos.", "aviso");
    const antes = x.quantidade; x.quantidade = nova; prepararEnderecos(); pintarLista();
    try { await q(S.sb.from("brindes_pessoas").update({ quantidade: nova }).eq("id", x.id)); }
    catch (err) { x.quantidade = antes; prepararEnderecos(); pintarLista(); avisar(err.message, "erro"); }
  }
  async function carregarTodas() {
    const lista = []; let de = 0;
    for (;;) { const d = await q(S.sb.from("brindes_pessoas").select("*").eq("empresa_id", S.emp).order("nome").range(de, de + 999)); lista.push(...d); if (d.length < 1000) break; de += 1000; }
    return lista;
  }
  async function carregarFaturamento() {
    if (S.camp.fonte === "sistema") {
      const d = await rpc("brindes_pedidos_sistema", { p_empresa: S.emp, p_ano: S.camp.ano });
      return (d || []).map((r) => ({ ...r, valor_liquido: Number(r.valor_liquido), valor_total: Number(r.valor_total), quitado: Number(r.quitado), valor_locacao: Number(r.valor_locacao), desconto: Number(r.desconto) }));
    }
    const lista = []; let de = 0;
    for (;;) { const d = await q(S.sb.from("brindes_faturamento").select("*").eq("campanha_id", S.camp.id).order("linha").range(de, de + 999)); lista.push(...d); if (d.length < 1000) break; de += 1000; }
    return lista.map((r) => ({ ...r, valor_liquido: Number(r.valor_liquido), valor_total: Number(r.valor_total), quitado: Number(r.quitado), valor_locacao: Number(r.valor_locacao), desconto: Number(r.desconto) }));
  }

  /* ---------- Estoque dos kits ---------- */
  // Quantidade que temos de cada kit (brindes_kits.quantidade) × brindes já reservados na lista (quantidade de cada pessoa).
  function estoque() {
    const lista = S.pessoas.filter((p) => p.status === "lista");
    const porKit = new Map(S.kits.map((k) => [k.id, { qtd: k.quantidade, usados: 0 }]));
    let usados = 0, semKit = 0;
    lista.forEach((p) => { usados += p.quantidade; const k = porKit.get(p.kit_id); if (k) k.usados += p.quantidade; else semKit += p.quantidade; });
    porKit.forEach((k) => { k.sobram = k.qtd == null ? null : k.qtd - k.usados; });
    const comQtd = S.kits.filter((k) => k.quantidade != null);
    const total = comQtd.reduce((a, k) => a + k.quantidade, 0);
    return { temQtd: comQtd.length > 0, total, usados, semKit, sobram: total - usados, porKit };
  }
  // Não deixa passar do que temos (o banco também confere, gatilho brindes_pessoas_estoque).
  function faltaBrinde(qtd) {
    const e = estoque(); if (!e.temQtd || e.sobram >= (qtd || 1)) return "";
    const lista = S.pessoas.filter((p) => p.status === "lista"); const varios = lista.filter((p) => p.quantidade > 1);
    return "Não há brindes suficientes: temos " + int(e.total) + " brindes e as " + int(lista.length) + " pessoas da lista já recebem " + int(e.usados) + "."
      + (varios.length ? " Recebem mais de um: " + varios.map((p) => p.nome + " (" + p.quantidade + ")").join(", ") + "." : "")
      + " Cadastre mais brindes na aba Brindes ou tire alguém da lista.";
  }
  function semBrinde(qtd) { const m = faltaBrinde(qtd); if (m) avisar(m, "erro"); return !!m; }
  function kitFoto(k, cls) {
    const f = (k.fotos || [])[0]; const u = f && urlDe(f.path);
    return u ? '<img class="' + cls + '" src="' + esc(u) + '" alt="" loading="lazy">' : '<span class="' + cls + ' vazio" aria-hidden="true">🎁</span>';
  }
  /* Escolher o kit de uma pessoa: lista bonita no lugar do select do navegador */
  let kitPop = null;
  function fecharKitPop() { if (kitPop) { kitPop.remove(); kitPop = null; } }
  function abrirKitPop(btn) {
    const id = btn.dataset.kitAbrir; if (kitPop && kitPop.dataset.pessoa === id) return fecharKitPop();
    fecharKitPop();
    const p = porId(id); if (!p) return;
    const est = estoque();
    const item = (k) => {
      const x = k ? est.porKit.get(k.id) : null; const sob = x?.sobram;
      const sel = (k ? k.id : null) === (p.kit_id || null);
      return '<button type="button" role="option" aria-selected="' + sel + '" class="bd-kp-item' + (sel ? " sel" : "") + '" data-kit-escolher="' + (k ? k.id : "") + '">'
        + (k ? kitFoto(k, "bd-kp-foto") : '<span class="bd-kp-foto vazio" aria-hidden="true">—</span>')
        + '<span class="bd-kp-txt"><b>' + (k ? esc(k.nome) : "Sem brinde") + "</b>" + (k && sob != null ? '<small class="' + (sob <= 0 ? "zero" : "") + '">' + (sob <= 0 ? (sob < 0 ? "Passou " + -sob : "Esgotado") : int(sob) + (sob === 1 ? " disponível" : " disponíveis")) + "</small>" : "") + "</span>"
        + (sel ? '<span class="bd-kp-ok" aria-hidden="true">✓</span>' : "") + "</button>";
    };
    kitPop = document.createElement("div"); kitPop.className = "bd-kit-pop"; kitPop.dataset.pessoa = id; kitPop.setAttribute("role", "listbox");
    kitPop.innerHTML = '<p class="bd-kp-tit">Kit de <b>' + esc(p.nome) + "</b></p>" + S.kits.map(item).join("") + (p.kit_id ? item(null) : "");
    document.body.appendChild(kitPop);
    const r = btn.getBoundingClientRect(); const w = Math.max(300, r.width + 60);
    const h = kitPop.offsetHeight; const abaixo = r.bottom + 6 + h < innerHeight;
    // A página pode ter zoom (systemZoom): medir quanto 100px viram na tela e corrigir.
    kitPop.style.left = "100px"; kitPop.style.top = "0px"; const z = (kitPop.getBoundingClientRect().left / 100) || 1;
    const alvoL = Math.min(r.left, innerWidth - w * z - 12), alvoT = abaixo ? r.bottom + 6 : Math.max(8, r.top - 6 - h * z);
    Object.assign(kitPop.style, { width: w + "px", left: alvoL / z + "px", top: alvoT / z + "px" });
    kitPop._btn = btn; kitPop._top = r.top; (kitPop.querySelector(".sel") || kitPop.querySelector("[data-kit-escolher]"))?.focus({ preventScroll: true });
  }
  async function escolherKit(pessoaId, kitId) {
    fecharKitPop();
    try {
      await q(S.sb.from("brindes_pessoas").update({ kit_id: kitId || null }).eq("id", pessoaId));
      const p = porId(pessoaId); if (p) p.kit_id = kitId || null;
      const x = kitId ? estoque().porKit.get(kitId) : null; if (x?.sobram != null && x.sobram < 0) avisar("Passou do que temos deste kit: faltam " + -x.sobram + ".");
      if (S.aba === "lista") pintarLista();
    } catch (err) { avisar(err.message, "erro"); }
  }
  /* Quadro flutuante (canto inferior direito) com o saldo de cada brinde, só na aba Escolhidos */
  function pintarFlutuante() {
    let el = document.getElementById("bdFlutua");
    if (S.aba !== "lista" || !S.kits.length || S.camp?.encerrada) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("aside"); el.id = "bdFlutua"; el.className = "bd-flutua"; el.setAttribute("aria-label", "Brindes disponíveis"); document.body.appendChild(el); }
    let fechado = false; try { fechado = localStorage.getItem("brindes_flutua_fechado") === "1"; } catch (_) {}
    el.classList.toggle("fechado", fechado);
    const est = estoque();
    const disp = S.kits.reduce((a, k) => a + Math.max(0, est.porKit.get(k.id)?.sobram ?? 0), 0);
    el.innerHTML = '<button type="button" class="bd-fl-topo" data-flutua-alternar aria-expanded="' + !fechado + '"><span class="bd-fl-tit">Brindes</span><span class="bd-fl-resumo">' + (est.temQtd ? int(disp) + (disp === 1 ? " disponível" : " disponíveis") : "") + '</span><span class="bd-fl-seta" aria-hidden="true">' + (fechado ? "▴" : "▾") + "</span></button>"
      + '<div class="bd-fl-corpo">' + S.kits.map((k) => {
        const x = est.porKit.get(k.id); const qtd = x?.qtd; const usados = x?.usados || 0; const sob = x?.sobram;
        const pct = qtd ? Math.min(100, Math.round((usados / qtd) * 100)) : 0;
        return '<div class="bd-fl-item' + (sob != null && sob <= 0 ? " zero" : "") + '">' + ((k.fotos || []).length ? '<button type="button" class="bd-fl-ver" data-ver-kit="' + k.id + '" title="Ver as fotos de ' + esc(k.nome) + '">' + kitFoto(k, "bd-fl-foto") + "</button>" : kitFoto(k, "bd-fl-foto"))
          + '<div class="bd-fl-info"><p class="bd-fl-nome" title="' + esc(k.nome) + '">' + esc(k.nome) + "</p>"
          + (qtd != null ? '<div class="bd-fl-barra"><span style="width:' + pct + '%"></span></div><p class="bd-fl-num"><span>' + int(usados) + " distribuído" + (usados === 1 ? "" : "s") + "</span><b>" + (sob < 0 ? "passou " + int(-sob) : int(sob) + " disponíve" + (sob === 1 ? "l" : "is")) + "</b></p>"
            : '<p class="bd-fl-num"><span>' + int(usados) + " distribuído" + (usados === 1 ? "" : "s") + "</span><b>sem quantidade</b></p>") + "</div></div>";
      }).join("") + "</div>";
  }

  function faixaEstoque() {
    const e = estoque();
    if (!S.kits.length) return '<div class="bd-estoque vazio"><span class="bd-estoque-ic" aria-hidden="true">🎁</span><p><b>Comece cadastrando os kits</b> com a quantidade que você tem de cada um. Assim o ranking mostra até onde os brindes alcançam.</p><button type="button" class="bd-btn primario" data-ir-kits>Cadastrar kits</button></div>';
    if (!e.temQtd) return '<div class="bd-estoque vazio"><span class="bd-estoque-ic" aria-hidden="true">🎁</span><p>Informe <b>quantos você tem de cada kit</b> para o ranking mostrar até onde os brindes alcançam.</p><button type="button" class="bd-btn secundario" data-ir-kits>Informar quantidades</button></div>';
    const pct = e.total ? Math.min(100, Math.round((e.usados / e.total) * 100)) : 100;
    return '<div class="bd-estoque"><div class="bd-estoque-num"><small>Brindes que temos</small><b>' + int(e.total) + '</b></div><div class="bd-estoque-num"><small>Já na lista</small><b>' + int(e.usados) + '</b></div><div class="bd-estoque-num ' + (e.sobram < 0 ? "neg" : "pos") + '"><small>' + (e.sobram < 0 ? "Passou do que temos" : "Sobram") + "</small><b>" + int(Math.abs(e.sobram)) + "</b></div>"
      + '<div class="bd-estoque-kits"><i class="bd-estoque-barra"><em style="width:' + pct + '%"></em></i><p>' + S.kits.map((k) => { const x = e.porKit.get(k.id); return "<span>" + esc(k.nome) + ": <b>" + (x.qtd == null ? "sem quantidade" : int(x.usados) + " de " + int(x.qtd)) + "</b></span>"; }).join("") + (e.semKit ? '<span class="alerta">' + e.semKit + " na lista ainda sem kit</span>" : "") + "</p></div></div>";
  }

  /* ---------- Ranking ---------- */
  function chaveFinal(base) { const a = S.nomes.get(base); return a?.nome_final ? chave(a.nome_final) : base; }
  function montarRanking() {
    const grupos = new Map(); const ignorados = new Map();
    for (const r of S.fat) {
      const base = S.camp.fonte === "sistema" ? String(r.chave || chave(r.cliente)) : chave(r.cliente);
      if (!base) continue;
      const al = S.nomes.get(base);
      const destino = al?.ignorar ? ignorados : grupos;
      const k = al?.ignorar ? base : chaveFinal(base);
      let g = destino.get(k);
      if (!g) { g = { chave: k, bases: new Set(), grafias: new Map(), nomeFinal: al?.nome_final || "", eventos: 0, loc: 0, desc: 0, liq: 0, tot: 0, pago: 0, primeiro: null, ultimo: null, linhas: [] }; destino.set(k, g); }
      g.bases.add(base); const nome = String(r.cliente || "").trim(); g.grafias.set(nome, (g.grafias.get(nome) || 0) + 1);
      g.linhas.push(r); g.eventos++; g.loc += r.valor_locacao; g.desc += r.desconto; g.liq += r.valor_liquido; g.tot += r.valor_total; g.pago += r.quitado;
      if (r.data_evento) { if (!g.primeiro || r.data_evento < g.primeiro) g.primeiro = r.data_evento; if (!g.ultimo || r.data_evento > g.ultimo) g.ultimo = r.data_evento; }
    }
    const nomeDe = (g) => g.nomeFinal || [...g.grafias.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || g.chave;
    const lista = [...grupos.values()].map((g) => ({ ...g, nome: nomeDe(g) }));
    lista.sort((a, b) => b.liq - a.liq).forEach((g, i) => { g.posLiq = i + 1; });
    S.ignorados = [...ignorados.values()].map((g) => ({ ...g, nome: nomeDe(g) })).sort((a, b) => b.liq - a.liq);
    return lista;
  }
  function rankingOrdenado() {
    const campo = S.ordem; return [...S.ranking].sort((a, b) => (b[campo] - a[campo]) || (b.liq - a.liq));
  }
  const pessoaDoRanking = (k) => S.pessoas.find((p) => p.ranking_chave === k);
  function paresParecidos() {
    const lev = (a, b) => { const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 9; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; };
    const fora = new Set(JSON.parse(localStorage.getItem("brindes_pares_ok:" + S.emp) || "[]"));
    const pares = []; const r = S.ranking;
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
      const a = r[i].chave, b = r[j].chave; const id = [a, b].sort().join("|"); if (fora.has(id)) continue;
      const ta = a.split(" "), tb = b.split(" ");
      const sub = (x, y) => x.length >= 2 && x.every((w) => y.includes(w));
      const parecido = (a.length > 7 && lev(a, b) <= 2) || ((sub(ta, tb) || sub(tb, ta)) && ta[0] === tb[0]);
      if (parecido) pares.push([r[i], r[j], id]);
    }
    return pares.slice(0, 12);
  }

  /* ---------- Topo ---------- */
  function pintarCampanhas() {
    $("bdCampanhas").innerHTML = S.campanhas.map((c) => '<button type="button" class="bd-camp' + (S.camp?.id === c.id ? " ativa" : "") + '" data-campanha="' + c.id + '" aria-pressed="' + (S.camp?.id === c.id) + '"><b>' + c.ano + "</b>" + (c.encerrada ? "<small>encerrada</small>" : "<small>em andamento</small>") + "</button>").join("")
      + (S.pode ? '<button type="button" class="bd-camp nova" data-acao="nova-campanha" title="Nova campanha">+ Campanha</button>' : "");
  }
  function pintarContadores() { descartarGuardadas(); pintarContadores0(); }
  function pintarContadores0() {
    const lista = S.pessoas.filter((p) => p.status === "lista");
    const setN = (id, n) => { const el = $(id); el.textContent = n ? n : ""; el.hidden = !n; };
    setN("bdNLista", lista.length); setN("bdNKits", S.kits.length);
    setN("bdNRespostas", S.respostas.filter((r) => r.status === "nova").length);
    setN("bdNEntregas", lista.filter((p) => p.entrega_status === "nao_entregue").length);
    $("bdNEntregas").classList.toggle("alerta", true);
  }
  function pintarResumo() {
    if (!$("bdResumo")) return; // resumo saiu da tela (pedido do usuário, 08/12)
    const lista = S.pessoas.filter((p) => p.status === "lista");
    const brindes = lista.reduce((s, p) => s + p.quantidade, 0);
    const comEnd = lista.filter((p) => p.endereco).length; const conf = lista.filter((p) => p.endereco && p.endereco_confirmado).length;
    const entregues = lista.filter((p) => p.entrega_status === "entregue").length;
    const semKit = lista.filter((p) => !p.kit_id).length;
    const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
    const card = (rot, val, sub, barra, cor) => '<div class="bd-kpi"><small>' + rot + "</small><b>" + val + "</b><span>" + sub + "</span>" + (barra != null ? '<i class="bd-kpi-barra"><em style="width:' + barra + "%;background:" + (cor || "#123f86") + '"></em></i>' : "") + "</div>";
    $("bdResumo").innerHTML =
      card("Na lista", int(lista.length) + (lista.length === 1 ? " pessoa" : " pessoas"), int(brindes) + (brindes === 1 ? " brinde" : " brindes") + (semKit ? ' · <em class="alerta">' + semKit + " sem kit</em>" : ""))
      + card("Kits", int(S.kits.length), S.kits.map((k) => esc(k.nome)).join(" · ") || "nenhum cadastrado")
      + card("Endereços confirmados", conf + " de " + lista.length, (comEnd - conf ? comEnd - conf + " a confirmar · " : "") + (lista.length - comEnd) + " sem endereço", pct(conf, lista.length), "#1f9d63")
      + card("Respostas do link", int(S.respostas.length), S.respostas.filter((r) => r.status === "nova").length + " aguardando ligar à lista")
      + card("Entregues", entregues + " de " + lista.length, pct(entregues, lista.length) + "% · " + lista.filter((p) => p.entrega_status === "nao_entregue").length + " não entregues", pct(entregues, lista.length), "#b88a3e");
  }
  /* Linhas em blocos (09/12/2026): as tabelas grandes (Candidatos, Escolhidos) desenham 30 linhas e acrescentam as
     próximas quando a pessoa chega perto do fim. Desenhar as ~150 linhas de uma vez deixava cada clique lento. */
  function linhasEmBlocos(tbody, total, gerar, aoAcrescentar, bloco = 30) {
    let feitos = 0, obs = null;
    const sent = document.createElement("tr"); sent.className = "bd-sentinela";
    const ncol = tbody.closest("table")?.querySelectorAll("colgroup col").length || tbody.closest("table")?.querySelector("thead tr")?.children.length || 1;
    sent.innerHTML = '<td colspan="' + ncol + '"></td>';
    tbody.appendChild(sent);
    const mais = () => {
      const fim = Math.min(total, feitos + bloco); let h = "";
      for (let i = feitos; i < fim; i++) h += gerar(i);
      const t = document.createElement("tbody"); t.innerHTML = h; const novos = [...t.children];
      sent.before(...novos); feitos = fim; if (aoAcrescentar && novos.length) aoAcrescentar(novos);
      if (feitos >= total) { obs?.disconnect(); sent.remove(); }
    };
    mais();
    if (feitos < total) { obs = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) mais(); }, { rootMargin: "800px 0px" }); obs.observe(sent); }
    return { tudo() { while (feitos < total) mais(); } };
  }
  /* Troca de aba sem redesenhar (09/12/2026): ao sair de uma aba, o conteúdo dela fica guardado fora da página
     (DocumentFragment, sem ids repetidos) e volta na hora se nada mudou desde então. Qualquer redesenho feito por
     mudança de dados (aprovar, salvar, carregar…) descarta o que estava guardado. Entregas não é guardada (mapa). */
  let abaNaTela = null, geracao = 0, geracaoNaTela = -1; const guardadas = {};
  const RENDER = { ranking: () => pintarRanking0(), lista: () => pintarLista0(), kits: () => pintarKits0(), link: () => pintarLink0(), entregas: () => pintarEntregas0(), historico: () => pintarHistorico0() };
  function descartarGuardadas() { geracao++; Object.keys(guardadas).forEach((k) => delete guardadas[k]); }
  function pintar() {
    document.querySelectorAll(".bd-abas [data-aba]").forEach((b) => { const a = b.dataset.aba === S.aba; b.classList.toggle("active", a); b.setAttribute("aria-selected", a); });
    if (S.aba !== "entregas") { S.mapa = null; }
    if (!S.camp) return;
    const el = $("bdConteudo");
    if (abaNaTela === S.aba) descartarGuardadas(); // redesenho da mesma aba = algo mudou
    if (abaNaTela && abaNaTela !== S.aba && abaNaTela !== "entregas" && geracaoNaTela === geracao && el.firstChild) {
      const f = document.createDocumentFragment(); while (el.firstChild) f.appendChild(el.firstChild);
      guardadas[abaNaTela] = { f };
    }
    const g = abaNaTela !== S.aba ? guardadas[S.aba] : null;
    if (g) { delete guardadas[S.aba]; el.replaceChildren(g.f); }
    else RENDER[S.aba]();
    abaNaTela = S.aba; geracaoNaTela = geracao;
    pintarFlutuante();
  }

  // Partes do ranking reaproveitadas para atualizar só a linha mexida (aprovar/desmarcar/quantidade), sem redesenhar a aba (09/12/2026).
  function rankCtx() {
    const b = chave(S.busca);
    let lista = rankingOrdenado();
    const pos = new Map(lista.map((g, i) => [g.chave, i + 1]));
    if (b) lista = lista.filter((g) => chave(g.nome).includes(b) || [...g.grafias.keys()].some((n) => chave(n).includes(b)));
    if (S.filtroRank === "lista") lista = lista.filter((g) => pessoaDoRanking(g.chave)?.status === "lista");
    if (S.filtroRank === "fora") lista = lista.filter((g) => pessoaDoRanking(g.chave)?.status !== "lista");
    const max = Math.max(1, ...S.ranking.map((g) => g[S.ordem]));
    // Linha de corte: com os brindes que sobram, até qual decorador ainda fora da lista dá para incluir (na ordem atual).
    const cortes = new Map(); const est = estoque();
    if (est.temQtd && !b && S.filtroRank === "todos") {
      let cabe = est.sobram, idxCorte = -1;
      for (let i = 0; i < lista.length; i++) { if (pessoaDoRanking(lista[i].chave)) continue; if (cabe <= 0) { idxCorte = i; break; } cabe--; }
      if (idxCorte >= 0) cortes.set(idxCorte, '<tr class="bd-corte"><td colspan="' + (S.podeSel ? 8 : 7) + '"><span>' + (est.sobram > 0 ? "Até aqui cabem os " + int(est.sobram) + " brindes que sobram" : "Os brindes acabaram: para incluir mais alguém, aumente a quantidade de um kit") + "</span></td></tr>");
    }
    return { b, lista, pos, max, cortes };
  }
  const medalha = (n) => n <= 3 ? '<span class="bd-medalha m' + n + '">' + n + "</span>" : '<span class="bd-pos">' + n + "</span>";
  const situacao = (g) => {
    const p = pessoaDoRanking(g.chave);
      if (p?.status === "lista") return '<button type="button" class="bd-pill ok" data-abrir-pessoa="' + p.id + '">✓ Na lista</button>';
      if (p?.status === "fora") return '<button type="button" class="bd-pill fora" data-abrir-pessoa="' + p.id + '" title="' + esc(p.fora_motivo) + '">Retirado</button>';
      return '<span class="bd-mudo">Fora da lista</span>';
    };
    // Quantos brindes a pessoa recebe (só para quem está na lista; quem não está mostra "—").
  const qtdRank = (g) => {
    const p = pessoaDoRanking(g.chave); if (p?.status !== "lista") return '<span class="bd-mudo">—</span>';
      if (!S.podeSel) return '<b>' + int(p.quantidade) + "</b>";
      return '<div class="bd-qtd-passo" role="group" aria-label="Brindes para ' + esc(g.nome) + '"><button type="button" data-qtd-rank="' + esc(g.chave) + '" data-d="-1"' + (p.quantidade <= 1 ? " disabled" : "") + ' aria-label="Menos um">−</button><b>' + int(p.quantidade) + '</b><button type="button" data-qtd-rank="' + esc(g.chave) + '" data-d="1"' + (p.quantidade >= 50 ? " disabled" : "") + ' aria-label="Mais um">+</button></div>';
    };
    // Ações da linha: aprovar (entra na lista) e desmarcar (sai da lista, com motivo). Substituem o menu "⋯" (pedido do usuário, 08/12).
  const acoes = (g) => {
    const p = pessoaDoRanking(g.chave); const naL = p?.status === "lista";
      return '<div class="bd-acoes-rank"><button type="button" class="bd-ac aprovar" data-incluir-rank="' + esc(g.chave) + '"' + (naL ? " disabled" : "") + ' title="' + (naL ? "Já está na lista" : "Aprovar: colocar na lista de quem recebe") + '">✓ Aprovar</button>'
        + '<button type="button" class="bd-ac desmarcar" data-desmarcar-rank="' + esc(g.chave) + '"' + (naL ? "" : " disabled") + ' title="' + (naL ? "Desmarcar: tirar da lista (pede o motivo)" : "Não está na lista") + '">✕ Desmarcar</button></div>';
    };
  function linhaRank(g, idx, ctx) {
    const { pos, max, cortes } = ctx;
        const n = pos.get(g.chave); const barra = Math.round((g[S.ordem] / max) * 100);
        const variantes = [...g.grafias.keys()].filter((x) => chave(x) !== chave(g.nome));
        const naLista = pessoaDoRanking(g.chave)?.status === "lista";
        const corte = cortes.get(idx) || "";
        const aberto = S.rankAberto === g.chave;
        return corte + '<tr data-rank-linha="' + esc(g.chave) + '" tabindex="0" aria-expanded="' + aberto + '" class="' + [n <= 3 ? "topo" : "", naLista ? "na-lista" : "", aberto ? "aberta" : ""].join(" ").trim() + '"><td>' + medalha(n) + '</td><td><div class="bd-nome">' + avatar(g.nome, "decorador") + "<span><b>" + esc(g.nome) + "</b>"
          + (pessoaDoRanking(g.chave)?.status === "fora" ? '<small class="bd-retirado" title="' + esc(pessoaDoRanking(g.chave).fora_motivo || "") + '">Retirado da lista</small>' : "")
          + (variantes.length ? '<small title="' + esc(variantes.join(" · ")) + '">também escrito: ' + esc(variantes.slice(0, 2).join(", ")) + (variantes.length > 2 ? "…" : "") + "</small>" : '<small>' + (g.primeiro ? "eventos de " + dataBr(g.primeiro) + " a " + dataBr(g.ultimo) : "") + "</small>") + "</span></div></td>"
          + '<td class="num">' + g.eventos + '</td><td><div class="bd-valor-barra"><b>' + brl(g.liq) + '</b><i><em style="width:' + (S.ordem === "liq" ? barra : Math.round((g.liq / Math.max(1, S.ranking[0]?.liq || 1)) * 100)) + '%"></em></i></div></td>'
          + '<td class="num">' + brl(g.loc) + '</td><td class="num">' + brl(g.eventos ? g.liq / g.eventos : 0) + "</td>"
          + '<td class="bd-qtd-td">' + qtdRank(g) + "</td>"
          + (S.podeSel ? "<td>" + acoes(g) + "</td>" : "") + "</tr>"
          + (aberto ? '<tr class="bd-rank-det"><td colspan="' + (S.podeSel ? 8 : 7) + '">' + pedidosDoDecorador(g) + "</td></tr>" : "");
  }

  function pintarRanking() { descartarGuardadas(); pintarRanking0(); abaNaTela = S.aba; geracaoNaTela = geracao; }
  function pintarRanking0() {
    const fonteTxt = S.camp.fonte === "sistema"
      ? "Ranking calculado com os pedidos reservados do sistema, pela data do evento em " + S.camp.ano + "."
      : (S.fat.length ? "Abastecido pela planilha de faturamento <b>" + esc(S.camp.faturamento_arquivo || "") + "</b>" + (S.camp.faturamento_em ? " · importada em " + dataHora(S.camp.faturamento_em) : "") + ". Como o sistema ainda está em implantação, este ano o ranking vem da planilha; a partir de 2027 ele é calculado pelos pedidos do sistema." : "Nenhuma planilha de faturamento importada ainda.");
    const totalLiq = S.ranking.reduce((s, g) => s + g.liq, 0);
    const ctx = rankCtx(); const { b, lista } = ctx;
    const pares = S.pode ? paresParecidos() : [];
    $("bdConteudo").innerHTML =
      '<div class="bd-faixa-fonte"><span class="bd-fonte-ic" aria-hidden="true">' + (S.camp.fonte === "sistema" ? "⚙" : "▦") + "</span><p>" + fonteTxt + "</p>"
      + (S.pode && S.camp.fonte === "planilha" ? '<label class="bd-btn secundario">Importar planilha de faturamento<input type="file" id="bdImportar" accept=".xlsx,.xls,.csv" hidden></label>' : "") + "</div>"
      + (pares.length ? '<details class="bd-cartao bd-pares"><summary><span class="bd-pares-n">' + pares.length + '</span> Nomes parecidos no faturamento <small>· podem ser a mesma pessoa escrita de jeitos diferentes</small></summary><div><ul>'
        + pares.map(([a, c, id]) => '<li><span><b>' + esc(a.nome) + "</b> <small>" + a.eventos + " ev. · " + brl(a.liq) + '</small></span><span class="bd-pares-e">e</span><span><b>' + esc(c.nome) + "</b> <small>" + c.eventos + " ev. · " + brl(c.liq) + '</small></span><span class="bd-pares-acoes"><button type="button" class="bd-btn mini primario" data-juntar-par="' + esc(a.chave) + "|" + esc(c.chave) + '">Juntar</button><button type="button" class="bd-btn mini" data-par-ok="' + esc(id) + '">São pessoas diferentes</button></span></li>').join("") + "</ul></div></details>" : "")
      + '<div class="bd-cand"><section class="bd-cand-dec" aria-label="Decoradores"><div class="bd-barra">'
      + '<input type="search" class="bd-busca" id="bdBuscaRank" placeholder="Pesquisar decorador" value="' + esc(S.busca) + '" autocomplete="off">'
      + '<label class="bd-ordenar"><span>Ordenar por</span><select id="bdOrdemRank" class="bd-select">' + Object.entries(ORDENS).map(([k, r]) => '<option value="' + k + '"' + (S.ordem === k ? " selected" : "") + ">" + r + "</option>").join("") + "</select></label>"
      + '<div class="bd-seg" role="group" aria-label="Mostrar">' + [["todos", "Todos"], ["lista", "Na lista"], ["fora", "Fora da lista"]].map(([k, r]) => '<button type="button" data-filtro-rank="' + k + '" aria-pressed="' + (S.filtroRank === k) + '">' + r + "</button>").join("") + "</div>"
      + (S.podeSel ? '<button type="button" class="bd-btn primario" data-acao="incluir-primeiros">Incluir os primeiros…</button>' : "")
      + "</div>"
      + '<div class="bd-cartao bd-tabela-wrap"><table class="bd-tabela bd-rank"><colgroup><col style="width:60px"><col><col style="width:74px"><col style="width:180px"><col style="width:132px"><col style="width:116px"><col style="width:112px">' + (S.podeSel ? '<col style="width:196px">' : "") + "</colgroup><thead><tr><th>Posição</th><th>Decorador</th><th class=\"num\">Eventos</th><th title=\"Valor de locação já com os descontos\">Locação líquida" + '</th><th class="num" title="Valor de locação antes dos descontos">Locação total</th><th class="num">Ticket médio</th><th class="bd-qtd-th">Brindes</th>' + (S.podeSel ? "<th>Ações</th>" : "") + "</tr></thead><tbody>"
      + (lista.length ? "" : '<tr><td colspan="8" class="bd-vazio">Nenhum decorador encontrado.</td></tr>') + "</tbody></table></div>"
      + (S.ignorados.length ? '<details class="bd-cartao bd-ignorados"><summary>' + S.ignorados.length + " nomes fora do ranking (não são decoradores)</summary><ul>" + S.ignorados.map((g) => "<li><span>" + esc(g.nome) + " <small>" + g.eventos + " ev. · " + brl(g.liq) + "</small></span>" + (S.pode ? '<button type="button" class="bd-btn mini" data-voltar-rank="' + esc(g.chave) + '">Voltar ao ranking</button>' : "") + "</li>").join("") + "</ul></details>" : "")
      + '</section><aside class="bd-cand-outros" aria-label="Outros" id="bdOutros">' + outrosHtml() + "</aside></div>";
    S.rankCtx = ctx;
    const tbR = document.querySelector("#bdConteudo .bd-rank tbody");
    if (tbR && lista.length) linhasEmBlocos(tbR, lista.length, (i) => { const c = S.rankCtx; return c.lista[i] ? linhaRank(c.lista[i], i, c) : ""; });
    const imp = $("bdImportar"); if (imp) imp.addEventListener("change", (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importarPlanilha(f); });
    const bb = $("bdBuscaRank"); bb.addEventListener("input", () => { S.busca = bb.value; const pos0 = bb.selectionStart; pintarRanking(); const n = $("bdBuscaRank"); n.focus(); n.setSelectionRange(pos0, pos0); });
  }

  /* ---------- Candidatos · coluna "Outros" ----------
     Locais, apoios, cerimoniais e parceiros do ano anterior (antes vinham pela janela "Trazer de…") + quem foi
     incluído à mão este ano em qualquer categoria que não seja decorador. Aprovar/Desmarcar instantâneos. */
  const CATS_OUTROS = ["parceiro", "cerimonial", "apoio", "local", "assistente", "outro"];
  function outrosCandidatos() {
    const anterior = S.campanhas.filter((c) => c.ano < S.camp.ano).sort((a, b) => b.ano - a.ano)[0];
    const mapa = new Map();
    S.pessoas.filter((p) => p.categoria !== "decorador").forEach((p) => mapa.set(chave(p.nome), { nome: p.nome, categoria: p.categoria, atual: p, anterior: null }));
    if (anterior) S.todas.filter((p) => p.campanha_id === anterior.id && p.status === "lista" && ["local", "apoio", "cerimonial", "parceiro"].includes(p.categoria)).forEach((p) => {
      const k = chave(p.nome); const x = mapa.get(k); if (x) { x.anterior = x.anterior || p; return; }
      mapa.set(k, { nome: p.nome, categoria: p.categoria, atual: null, anterior: p });
    });
    return [...mapa.entries()].map(([k, x]) => Object.assign(x, { chave: k }));
  }
  function outrosHtml() {
    const todos = outrosCandidatos(); const b = chave(S.buscaOutros || "");
    const vis = todos.filter((x) => !b || chave(x.nome).includes(b));
    const naLista = todos.filter((x) => x.atual?.status === "lista").length;
    const linha = (x) => {
      const st = x.atual?.status; const naL = st === "lista";
      const sub = naL ? '<small class="ok">Na lista</small>' : "<small>Fora da lista</small>";
      return '<li class="bd-out-item' + (naL ? " na-lista" : "") + '"><' + ('span class="bd-out-nome"') + ">" + avatar(x.nome, x.categoria) + "<span><b>" + esc(x.nome) + "</b>" + sub + "</span></span>"
        + (naL ? (S.podeSel ? '<span class="bd-qtd-passo" role="group" aria-label="Brindes para ' + esc(x.nome) + '"><button type="button" data-qtd-pessoa="' + x.atual.id + '" data-d="-1"' + (x.atual.quantidade <= 1 ? " disabled" : "") + ' aria-label="Menos um">−</button><b>' + int(x.atual.quantidade) + '</b><button type="button" data-qtd-pessoa="' + x.atual.id + '" data-d="1"' + (x.atual.quantidade >= 50 ? " disabled" : "") + ' aria-label="Mais um">+</button></span>' : '<b class="bd-out-qtd">' + int(x.atual.quantidade) + "</b>") : "")
        + (S.podeSel ? '<span class="bd-acoes-rank"><button type="button" class="bd-ac aprovar" data-aprovar-outro="' + esc(x.chave) + '"' + (naL ? " disabled" : "") + ' title="Aprovar">✓</button><button type="button" class="bd-ac desmarcar" data-desmarcar-outro="' + esc(x.chave) + '"' + (naL ? "" : " disabled") + ' title="Desmarcar">✕</button></span>' : "") + "</li>";
    };
    const grupos = CATS.filter(([c]) => CATS_OUTROS.includes(c)).map(([c, rot]) => { const ps = vis.filter((x) => x.categoria === c).sort((a, z) => a.nome.localeCompare(z.nome)); if (!ps.length) return ""; return '<div class="bd-out-grupo"><p class="bd-out-cat"><span class="bd-cat-ponto ' + c + '"></span>' + rot + " <small>" + ps.length + "</small></p><ul>" + ps.map(linha).join("") + "</ul></div>"; }).join("");
    return '<div class="bd-out-topo"><h3 class="bd-cand-tit">Outros <small>' + naLista + " de " + todos.length + " na lista</small></h3>"
      + (S.podeSel ? '<button type="button" class="bd-btn primario mini" data-acao="incluir-outro">+ Incluir pessoa</button>' : "") + "</div>"
      + '<input type="search" class="bd-busca" id="bdBuscaOutros" placeholder="Pesquisar" value="' + esc(S.buscaOutros || "") + '" autocomplete="off">'
      + '<div class="bd-out-lista">' + (grupos || '<p class="bd-vazio">' + (todos.length ? "Ninguém com esse nome." : "Ninguém por aqui ainda. Use “+ Incluir pessoa”.") + "</p>") + "</div>";
  }
  function pintarOutros() {
    const el = $("bdOutros"); if (!el) return;
    const foco = document.activeElement?.id === "bdBuscaOutros"; const pos0 = foco ? document.activeElement.selectionStart : 0; const rol = el.querySelector(".bd-out-lista")?.scrollTop || 0;
    el.innerHTML = outrosHtml();
    const lst = el.querySelector(".bd-out-lista"); if (lst) lst.scrollTop = rol;
    if (foco) { const n = $("bdBuscaOutros"); n.focus(); n.setSelectionRange(pos0, pos0); }
    if (S.aba === "ranking" && abaNaTela === "ranking") atualizarCorteRank();
  }
  async function aprovarOutro(k) {
    const x = outrosCandidatos().find((y) => y.chave === k); if (!x) return;
    if (x.atual) {
      if (x.atual.status === "lista") return;
      if (semBrinde(x.atual.quantidade)) return;
      const p = x.atual; const antes = p.status; p.status = "lista"; pintarContadores(); pintarOutros(); pintarFlutuante();
      try { await q(S.sb.from("brindes_pessoas").update({ status: "lista" }).eq("id", p.id)); }
      catch (err) { p.status = antes; pintarContadores(); pintarOutros(); avisar(err.message, "erro"); }
      return;
    }
    if (semBrinde(x.anterior.quantidade || 1)) return;
    const a = x.anterior; const ano = S.campanhas.find((c) => c.id === a.campanha_id)?.ano;
    const reg = { empresa_id: S.emp, campanha_id: S.camp.id, nome: a.nome, categoria: a.categoria, empresa_nome: a.empresa_nome, telefone: a.telefone, quantidade: a.quantidade || 1, origem: "manual", incluido_motivo: "Veio da lista de " + ano, observacoes: null };
    const temp = Object.assign({ id: "tmp-" + k, status: "lista", entrega_status: "pendente", kit_id: null }, reg);
    S.pessoas.push(temp); S.todas.push(temp); pintarContadores(); pintarOutros(); pintarFlutuante();
    try { const novo = await q(S.sb.from("brindes_pessoas").insert(reg).select().single()); [S.pessoas, S.todas].forEach((arr) => { const i = arr.indexOf(temp); if (i >= 0) arr[i] = novo; }); pintarOutros(); }
    catch (err) { [S.pessoas, S.todas].forEach((arr) => { const i = arr.indexOf(temp); if (i >= 0) arr.splice(i, 1); }); pintarContadores(); pintarOutros(); avisar(err.message, "erro"); }
  }
  async function desmarcarOutro(k) {
    const x = outrosCandidatos().find((y) => y.chave === k); const p = x?.atual; if (!p || p.status !== "lista" || String(p.id).startsWith("tmp-")) return;
    const antes = { status: p.status, fora_motivo: p.fora_motivo, rota_id: p.rota_id, rota_ordem: p.rota_ordem };
    const mud = { status: "fora", fora_motivo: "Desmarcado nos candidatos", rota_id: null, rota_ordem: null };
    Object.assign(p, mud); pintarContadores(); pintarOutros(); pintarFlutuante();
    try { await q(S.sb.from("brindes_pessoas").update(mud).eq("id", p.id)); }
    catch (err) { Object.assign(p, antes); pintarContadores(); pintarOutros(); avisar(err.message, "erro"); }
  }

  // Pedidos (eventos) que formam a linha do ranking, mostrados ao clicar no decorador.
  function pedidosDoDecorador(g) {
    const ls = [...g.linhas].sort((a, b) => String(a.data_evento || "").localeCompare(String(b.data_evento || "")));
    const plan = S.camp.fonte === "planilha";
    const cols = plan ? ["10%", "9%", "17%", "22%", "11%", "10%", "11%", "10%"] : ["14%", "26%", "15%", "14%", "16%", "15%"];
    return '<div class="bd-pedidos"><table><colgroup>' + cols.map((w) => '<col style="width:' + w + '">').join("") + '</colgroup><thead><tr><th>Data do evento</th>' + (plan ? "<th>Orçamento</th>" : "") + "<th>Como está no faturamento</th>" + (plan ? "<th>Local</th>" : "") + '<th class="num">Locação total</th><th class="num">Desconto</th><th class="num">Locação líquida</th><th class="num">Valor do pedido</th></tr></thead><tbody>'
      + ls.map((r) => "<tr><td>" + (r.data_evento ? dataBr(r.data_evento) : "—") + "</td>" + (plan ? "<td>" + (r.orcamento ? '<span class="bd-orc">' + esc(r.orcamento) + "</span>" : "—") + "</td>" : "") + '<td class="txt" title="' + esc(r.cliente) + '">' + esc(r.cliente) + "</td>" + (plan ? '<td class="txt" title="' + esc([r.local, r.cidade].filter(Boolean).join(" · ")) + '">' + esc([r.local, r.cidade].filter(Boolean).join(" · ") || "—") + "</td>" : "")
        + '<td class="num loc">' + brl(r.valor_locacao) + '</td><td class="num' + (r.desconto ? " desc" : "") + '">' + (r.desconto ? brl(r.desconto) : "—") + '</td><td class="num liq">' + brl(r.valor_liquido) + '</td><td class="num">' + brl(r.valor_total) + "</td></tr>").join("")
      + '</tbody><tfoot><tr><td colspan="' + (plan ? 4 : 2) + '">' + ls.length + (ls.length === 1 ? " pedido" : " pedidos") + '</td><td class="num loc">' + brl(g.loc) + '</td><td class="num' + (g.desc ? " desc" : "") + '">' + (g.desc ? brl(g.desc) : "—") + '</td><td class="num liq">' + brl(g.liq) + '</td><td class="num">' + brl(g.tot) + "</td></tr></tfoot></table></div>";
  }

  // Aprovar / desmarcar no ranking: a tela muda na hora e o banco grava por trás (pedido do usuário: "de forma rápida").
  function atualizarDepoisDoRanking(k) { pintarContadores(); if (S.aba === "ranking" && !(k && atualizarLinhaRank(k))) pintarRanking(); pintarFlutuante(); }
  // Outros também reserva brindes: atualiza o corte e o contexto usado pelas próximas linhas em blocos.
  function atualizarCorteRank(ctx = rankCtx()) {
    const tb = document.querySelector("#bdConteudo .bd-rank tbody"); if (!tb) return;
    S.rankCtx = ctx;
    tb.querySelectorAll("tr.bd-corte").forEach((tr) => tr.remove());
    const [[ic, html] = []] = ctx.cortes;
    if (html != null) { const alvo = [...tb.querySelectorAll("tr[data-rank-linha]")].find((tr) => tr.dataset.rankLinha === ctx.lista[ic]?.chave); if (alvo) alvo.insertAdjacentHTML("beforebegin", html); }
    geracaoNaTela = geracao;
  }
  // Troca só a linha do decorador e a linha de corte, sem redesenhar a aba inteira (o redesenho levava ~0,6 s; 09/12/2026).
  function atualizarLinhaRank(k) {
    if (S.filtroRank !== "todos") return false;
    const tb = document.querySelector("#bdConteudo .bd-rank tbody"); if (!tb) return false;
    const ctx = rankCtx(); const idx = ctx.lista.findIndex((g) => g.chave === k); if (idx < 0) return false;
    S.rankCtx = ctx;
    const velha = [...tb.querySelectorAll("tr[data-rank-linha]")].find((tr) => tr.dataset.rankLinha === k);
    if (!velha) { tb.querySelectorAll("tr.bd-corte").forEach((tr) => tr.remove()); geracaoNaTela = geracao; return true; } // linha ainda não desenhada: sai certa quando chegar a vez dela
    const t = document.createElement("tbody"); t.innerHTML = linhaRank(ctx.lista[idx], idx, Object.assign({}, ctx, { cortes: new Map() }));
    const nova = t.querySelector("tr[data-rank-linha]"); if (!nova) return false;
    velha.replaceWith(nova);
    atualizarCorteRank(ctx);
    geracaoNaTela = geracao; // a aba na tela continua certa: pode ser guardada ao trocar de aba
    return true;
  }
  async function incluirDoRanking(k, silencioso) {
    const g = S.ranking.find((x) => x.chave === k); if (!g) return;
    const ja = pessoaDoRanking(k);
    if (ja) {
      if (ja.status !== "fora") return;
      if (!silencioso && semBrinde(ja.quantidade)) return;
      const antes = { status: ja.status, fora_motivo: ja.fora_motivo };
      ja.status = "lista"; if (!silencioso) atualizarDepoisDoRanking(k);
      try { await q(S.sb.from("brindes_pessoas").update({ status: "lista" }).eq("id", ja.id)); }
      catch (err) { Object.assign(ja, antes); if (!silencioso) atualizarDepoisDoRanking(k); avisar(err.message, "erro"); }
      return;
    }
    const ant = enderecoAnterior(g.nome);
    if (!silencioso && semBrinde((ant && ant.quantidade) || 1)) return;
    const reg = { empresa_id: S.emp, campanha_id: S.camp.id, categoria: "decorador", nome: g.nome, origem: "ranking", ranking_chave: k, quantidade: 1 };
    if (ant) Object.assign(reg, { telefone: ant.telefone || null, quantidade: ant.quantidade || 1, empresa_nome: ant.empresa_nome || null });
    const temp = Object.assign({ id: "tmp-" + k, status: "lista", entrega_status: "pendente", kit_id: null }, reg);
    S.pessoas.push(temp); S.todas.push(temp); if (!silencioso) atualizarDepoisDoRanking(k);
    try {
      const novo = await q(S.sb.from("brindes_pessoas").insert(reg).select().single());
      [S.pessoas, S.todas].forEach((arr) => { const i = arr.indexOf(temp); if (i >= 0) arr[i] = novo; });
      if (!silencioso) atualizarDepoisDoRanking(k);
    } catch (err) {
      [S.pessoas, S.todas].forEach((arr) => { const i = arr.indexOf(temp); if (i >= 0) arr.splice(i, 1); });
      if (!silencioso) atualizarDepoisDoRanking(k); avisar(err.message, "erro");
    }
  }
  async function mudarQtdRanking(k, d) { return mudarQtdPessoa(pessoaDoRanking(k), d); }
  async function mudarQtdPessoa(p, d) {
    if (!p || p.status !== "lista" || String(p.id).startsWith("tmp-")) return;
    const nova = Math.min(50, Math.max(1, (p.quantidade || 1) + d)); if (nova === p.quantidade) return;
    if (d > 0 && semBrinde(nova - p.quantidade)) return;
    const repinta = () => { if (p.categoria === "decorador") atualizarDepoisDoRanking(p.ranking_chave); else { pintarContadores(); pintarOutros(); pintarFlutuante(); } };
    if (d < 0 && p.extras?.length && p.qtdEnt + d < 1) return avisar("As caixas de " + p.nome + " estão divididas em " + (p.extras.length + 1) + " endereços. Tire um endereço (ou diminua as caixas dele) na aba Escolhidos antes de diminuir.", "aviso");
    const antes = p.quantidade; p.quantidade = nova; prepararEnderecos(); repinta();
    try { await q(S.sb.from("brindes_pessoas").update({ quantidade: nova }).eq("id", p.id)); }
    catch (err) { p.quantidade = antes; prepararEnderecos(); repinta(); avisar(err.message, "erro"); }
  }
  async function desmarcarDoRanking(k) {
    const p = pessoaDoRanking(k); if (!p || p.status !== "lista" || String(p.id).startsWith("tmp-")) return;
    const antes = { status: p.status, fora_motivo: p.fora_motivo, rota_id: p.rota_id, rota_ordem: p.rota_ordem };
    const mud = { status: "fora", fora_motivo: "Desmarcado no ranking", rota_id: null, rota_ordem: null };
    Object.assign(p, mud); atualizarDepoisDoRanking(k);
    try { await q(S.sb.from("brindes_pessoas").update(mud).eq("id", p.id)); }
    catch (err) { Object.assign(p, antes); atualizarDepoisDoRanking(k); avisar(err.message, "erro"); }
  }
  const copiaEndereco = (p) => ({ endereco: p.endereco || null, numero: p.numero || null, complemento: p.complemento || null, bairro: p.bairro || null, cidade: p.cidade || null, uf: p.uf || null, cep: p.cep || null, lat: p.lat ?? null, lng: p.lng ?? null, place_id: p.place_id || null, referencia: p.referencia || null, ausencia: p.ausencia || null });
  // Melhor registro de outra campanha com o mesmo nome (ou nome que contém todas as palavras), com endereço.
  function anteriores(nome) {
    const k = chave(nome); const tk = k.split(" ").filter((w) => w.length > 2);
    const outras = S.todas.filter((p) => p.campanha_id !== S.camp.id);
    const iguais = outras.filter((p) => chave(p.nome) === k);
    if (iguais.length) return iguais;
    if (tk.length < 2) return [];
    return outras.filter((p) => { const t = chave(p.nome.split(" - ").pop()).split(" "); const t2 = chave(p.nome).split(" "); return tk.every((w) => t2.includes(w)) || tk.every((w) => t.includes(w)); });
  }
  function enderecoAnterior(nome) {
    const camps = new Map(S.campanhas.map((c) => [c.id, c.ano]));
    return anteriores(nome).filter((p) => p.endereco).sort((a, b) => (camps.get(b.campanha_id) || 0) - (camps.get(a.campanha_id) || 0))[0] || null;
  }

  function dialogoIncluirPrimeiros() {
    const fora = rankingOrdenado().filter((g) => !pessoaDoRanking(g.chave));
    dialogo("Incluir os primeiros do ranking",
      '<p class="bd-ajuda">Inclui na lista os primeiros pela ordem atual (<b>' + ORDENS[S.ordem] + "</b>) que ainda não estão nela. Quem já foi retirado não volta." + (estoque().temQtd ? " Os brindes que sobram: <b>" + int(estoque().sobram) + "</b>." : "") + "</p>"
      + '<div class="bd-campos"><label>Quantos primeiros<input type="number" id="bdNPrim" min="1" max="' + S.ranking.length + '" value="' + (estoque().temQtd ? Math.max(0, estoque().sobram + S.ranking.filter((g) => pessoaDoRanking(g.chave)).length) : Math.min(50, S.ranking.length)) + '"></label>'
      + '<label>Ou todos com locação a partir de<input type="text" id="bdMinPrim" placeholder="R$ 0,00" inputmode="decimal"></label></div><p class="bd-ajuda" id="bdPrevPrim"></p>',
      [{ rotulo: "Cancelar", acao: fecharDialogo }, { rotulo: "Incluir na lista", classe: "primario", acao: async () => {
        const alvo = escolhidosPrim(); if (!alvo.length) return erroDialogo(faltaBrinde(1) || "Ninguém novo para incluir.");
        for (const g of alvo) await incluirDoRanking(g.chave, true);
        fecharDialogo(); await carregar(); avisar(alvo.length + " pessoas entraram na lista.", "ok");
      } }],
      (corpo) => { const prev = () => { const a = escolhidosPrim(); const e = estoque(); corpo.querySelector("#bdPrevPrim").textContent = a.length + " pessoas novas entram na lista." + (e.temQtd ? " (Só entra quem cabe nos " + int(Math.max(0, e.sobram)) + " brindes que sobram.)" : ""); }; corpo.querySelectorAll("input").forEach((i) => i.addEventListener("input", prev)); prev(); });
    function escolhidosPrim() {
      const min = Number(String($("bdMinPrim")?.value || "").replace(/[^\d,]/g, "").replace(",", ".")) || 0;
      const ordem = rankingOrdenado(); const n = Number($("bdNPrim")?.value) || 0;
      const alvo = min ? ordem.filter((g) => g.liq >= min) : ordem.slice(0, n);
      const novos = alvo.filter((g) => fora.includes(g));
      const e = estoque(); if (!e.temQtd) return novos;
      let resta = Math.max(0, e.sobram); const cabem = [];
      for (const g of novos) { const qt = (enderecoAnterior(g.nome)?.quantidade) || 1; if (qt > resta) break; resta -= qt; cabem.push(g); }
      return cabem;
    }
  }

  function menuRanking(k, botao) {
    const g = S.ranking.find((x) => x.chave === k); if (!g) return;
    fecharMenus();
    const m = document.createElement("div"); m.className = "bd-menu"; m.innerHTML =
      '<button type="button" data-m="juntar">Juntar com outro nome…</button><button type="button" data-m="ignorar">Não é decorador (tirar do ranking)</button>' + (g.nomeFinal ? '<button type="button" data-m="separar">Desfazer junção de nomes</button>' : "");
    document.body.appendChild(m);
    const r = botao.getBoundingClientRect(); m.style.top = r.bottom + 4 + "px"; m.style.left = Math.max(8, r.right - m.offsetWidth) + "px";
    m.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-m]"); if (!b) return; fecharMenus();
      try {
        if (b.dataset.m === "juntar") dialogoJuntar(g);
        if (b.dataset.m === "ignorar") { if (!(await confirmar('"' + g.nome + '" sai do ranking (vale para todos os anos). Dá para voltar depois.', "Tirar do ranking", "Tirar"))) return; await gravarNomes([...g.bases], { ignorar: true, nome_final: null }); await carregar(); }
        if (b.dataset.m === "separar") { await q(S.sb.from("brindes_nomes").delete().eq("empresa_id", S.emp).in("chave", [...g.bases])); await carregar(); }
      } catch (err) { avisar(err.message, "erro"); }
    });
  }
  function fecharMenus() { document.querySelectorAll(".bd-menu").forEach((m) => m.remove()); }
  document.addEventListener("click", (e) => { if (!e.target.closest(".bd-menu,[data-menu-rank]")) fecharMenus(); });
  async function gravarNomes(bases, campos) {
    await q(S.sb.from("brindes_nomes").upsert(bases.map((b) => ({ empresa_id: S.emp, chave: b, ...campos })), { onConflict: "empresa_id,chave" }));
  }
  async function juntar(origem, destino) {
    const bases = [...origem.bases, ...destino.bases];
    await gravarNomes(bases, { nome_final: destino.nome, ignorar: false });
    const p = pessoaDoRanking(origem.chave);
    if (p && !pessoaDoRanking(destino.chave)) await q(S.sb.from("brindes_pessoas").update({ ranking_chave: chave(destino.nome), nome: destino.nome }).eq("id", p.id));
    else if (p) await q(S.sb.from("brindes_pessoas").update({ ranking_chave: null }).eq("id", p.id));
    const pd = pessoaDoRanking(destino.chave); if (pd && pd.ranking_chave !== chave(destino.nome)) await q(S.sb.from("brindes_pessoas").update({ ranking_chave: chave(destino.nome) }).eq("id", pd.id));
  }
  function dialogoJuntar(g) {
    const outros = S.ranking.filter((x) => x.chave !== g.chave);
    dialogo("Juntar \"" + g.nome + "\"",
      '<p class="bd-ajuda">Escolha o nome certo. Os eventos e valores de "' + esc(g.nome) + '" passam a contar para ele (em todos os anos).</p><input type="search" class="bd-busca" id="bdJuntarBusca" placeholder="Pesquisar" autocomplete="off"><ul class="bd-escolha" id="bdJuntarLista"></ul>',
      [{ rotulo: "Cancelar", acao: fecharDialogo }],
      (corpo) => {
        const pintarL = () => { const b = chave(corpo.querySelector("#bdJuntarBusca").value); corpo.querySelector("#bdJuntarLista").innerHTML = outros.filter((x) => !b || chave(x.nome).includes(b)).slice(0, 40).map((x) => '<li><button type="button" data-destino="' + esc(x.chave) + '">' + avatar(x.nome, "decorador") + "<span><b>" + esc(x.nome) + "</b><small>" + x.eventos + " eventos · " + brl(x.liq) + "</small></span></button></li>").join(""); };
        corpo.querySelector("#bdJuntarBusca").addEventListener("input", pintarL); pintarL();
        corpo.querySelector("#bdJuntarLista").addEventListener("click", async (e) => { const b = e.target.closest("[data-destino]"); if (!b) return; try { await juntar(g, S.ranking.find((x) => x.chave === b.dataset.destino)); fecharDialogo(); await carregar(); avisar("Nomes juntados.", "ok"); } catch (err) { erroDialogo(err.message); } });
      }, "min(560px,94vw)");
  }

  /* ---------- Importar a planilha de faturamento ---------- */
  async function xlsx() {
    if (window.XLSX) return window.XLSX;
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; s.onload = res; s.onerror = () => rej(new Error("Não foi possível carregar o leitor de planilhas.")); document.head.appendChild(s); });
    return window.XLSX;
  }
  async function importarPlanilha(arquivo) {
    try {
      const X = await xlsx(); const wb = X.read(await arquivo.arrayBuffer(), { cellDates: true });
      const norm = (s) => chave(s);
      let linhas = null, ab = "";
      for (const nome of wb.SheetNames) {
        const rows = X.utils.sheet_to_json(wb.Sheets[nome], { header: 1, defval: "" });
        const hi = rows.findIndex((r) => r.some((c) => norm(c).includes("nome do cliente")) && r.some((c) => norm(c).includes("locacao")));
        if (hi >= 0) { linhas = { rows, hi }; ab = nome; break; }
      }
      if (!linhas) throw new Error('Não achei as colunas "Nome do Cliente" e "Valor de Locação" em nenhuma aba.');
      const cab = linhas.rows[linhas.hi].map(norm);
      const col = (...t) => cab.findIndex((c) => t.some((x) => c === x || c.startsWith(x)));
      const C = { data: col("data do evento", "data"), cli: col("nome do cliente"), local: col("local evento", "local"), cidade: col("cidade"), orc: col("no orcamento", "orcamento"),
        loc: col("valor de locacao"), desc: col("desconto"), liq: col("valor liquido de locacao", "valor liquido"), tot: col("valor total do pedido", "valor total"), quit: col("quitado") };
      if (C.cli < 0 || (C.liq < 0 && C.loc < 0)) throw new Error("A planilha precisa ter as colunas Nome do Cliente e Valor (Líquido) de Locação.");
      const numero = (v) => typeof v === "number" ? v : Number(String(v).replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) || 0;
      const dataDe = (v) => { if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10); const m = String(v).match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/); return m ? (m[3].length === 2 ? "20" + m[3] : m[3]) + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0") : null; };
      const regs = [];
      linhas.rows.slice(linhas.hi + 1).forEach((r, i) => {
        const cli = String(r[C.cli] ?? "").trim(); const temValor = [C.loc, C.liq, C.tot].some((c) => c >= 0 && typeof r[c] === "number");
        if (!cli || !temValor) return;
        const liq = C.liq >= 0 ? numero(r[C.liq]) : numero(r[C.loc]) + (C.desc >= 0 ? numero(r[C.desc]) : 0);
        regs.push({ empresa_id: S.emp, campanha_id: S.camp.id, linha: linhas.hi + i + 2, data_evento: C.data >= 0 ? dataDe(r[C.data]) : null, cliente: cli.slice(0, 200),
          local: C.local >= 0 ? String(r[C.local] || "").trim() || null : null, cidade: C.cidade >= 0 ? String(r[C.cidade] || "").trim() || null : null, orcamento: C.orc >= 0 ? String(r[C.orc] || "").trim() || null : null,
          valor_locacao: C.loc >= 0 ? numero(r[C.loc]) : liq, desconto: C.desc >= 0 ? numero(r[C.desc]) : 0, valor_liquido: liq, valor_total: C.tot >= 0 ? numero(r[C.tot]) : liq, quitado: C.quit >= 0 ? numero(r[C.quit]) : 0 });
      });
      if (!regs.length) throw new Error("Nenhum evento com valor foi encontrado na planilha.");
      const soma = regs.reduce((s, r) => s + r.valor_liquido, 0);
      const ok = await confirmar("Aba \"" + ab + "\": " + regs.length + " eventos, " + new Set(regs.map((r) => chave(r.cliente))).size + " clientes, " + brl(soma) + " de locação.\n\nO faturamento importado antes nesta campanha será substituído. A lista de brindes não muda.", "Importar faturamento", "Importar");
      if (!ok) return;
      await q(S.sb.from("brindes_faturamento").delete().eq("campanha_id", S.camp.id));
      for (let i = 0; i < regs.length; i += 500) await q(S.sb.from("brindes_faturamento").insert(regs.slice(i, i + 500)));
      await q(S.sb.from("brindes_campanhas").update({ faturamento_arquivo: arquivo.name, faturamento_em: new Date().toISOString() }).eq("id", S.camp.id));
      S.camp.faturamento_arquivo = arquivo.name; S.camp.faturamento_em = new Date().toISOString();
      await carregar(); avisar("Faturamento importado: " + regs.length + " eventos.", "ok");
    } catch (err) { avisar(err.message, "erro"); }
  }

  /* ---------- Lista de brindes ---------- */
  function situacaoEndereco(p) {
    if (!p.endereco) return ["sem", "Sem endereço"];
    if (p.endereco_confirmado) return p.endereco_origem === "link" ? ["ok", "Confirmado pelo link"] : ["ok", "Confirmado"];
    return ["confirmar", "Aguardando confirmação"];
  }
  function origemEndereco(p) {
    if (!p.endereco) return "";
    const quando = p.endereco_em ? " em " + dataBr(String(p.endereco_em).slice(0, 10)) : "";
    return ({ link: "Atualizado pelo link" + quando, ano_anterior: "Endereço do ano passado", manual: "Preenchido pela equipe" + quando, importado: "Da planilha" })[p.endereco_origem] || "";
  }
  function enderecoHtml(p) {
    if (!p.endereco) return '<span class="bd-mudo">Sem endereço</span>';
    const l1 = [p.endereco, p.numero && !String(p.endereco).includes(p.numero) ? p.numero : ""].filter(Boolean).join(", ");
    return '<div class="bd-end-col"><b>' + esc(l1) + "</b>" + (p.complemento ? "<span>" + esc(p.complemento) + "</span>" : "") + (p.bairro || p.cidade ? "<span>" + esc([p.bairro, [p.cidade, p.uf].filter(Boolean).join(" - ")].filter(Boolean).join(", ")) + "</span>" : "") + "</div>";
  }
  // Endereço de entrega direto na tabela: só pelo Google (é ele que dá a localização para a rota).
  function enderecoCelula(p) {
    if (p.endereco && p.lat != null && S.endEditando !== p.id) return '<div class="bd-end-linha">' + enderecoHtml(p) + (S.pode ? '<button type="button" class="bd-end-alterar" data-end-alterar="' + p.id + '" title="Trocar o endereço">Alterar</button>' : "") + "</div>";
    if (!S.pode) return '<span class="bd-mudo">Sem endereço</span>';
    return '<div class="bd-end-edit"><input type="text" class="bd-end-input" data-end-pessoa="' + p.id + '" placeholder="Buscar o endereço no Google" aria-label="Endereço de entrega de ' + esc(p.nome) + '"></div>';
  }
  function ligarLinhaLista(tr) {
    tr.querySelectorAll(".bd-end-input").forEach((inp) => {
      window.BrindesEndereco?.ligar(inp, { aoEscolher: (d) => salvarEnderecoTabela(inp.dataset.endPessoa, d) });
      // Trocando um endereço que já existia: Esc (ou sair do campo vazio) volta ao endereço de antes
      inp.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.endEditando === inp.dataset.endPessoa && !inp.value.trim()) { S.endEditando = null; pintarLista(); } });
      inp.addEventListener("blur", () => setTimeout(() => { if (S.endEditando === inp.dataset.endPessoa && !inp.value.trim() && document.activeElement !== inp) { S.endEditando = null; pintarLista(); } }, 250));
    });
    tr.querySelectorAll(".bd-tel-input").forEach((inp) => inp.addEventListener("change", async () => {
      const p = porId(inp.dataset.telPessoa); if (!p) return;
      const d = inp.value.replace(/\D/g, "") || null;
      if (d && (d.length < 10 || d.length > 13)) { avisar("Telefone incompleto: use DDD + número.", "aviso"); inp.value = p.telefone ? fone(p.telefone) : ""; return; }
      if (d === (p.telefone || null)) { inp.value = d ? fone(d) : ""; return; }
      const antes = p.telefone; p.telefone = d; inp.value = d ? fone(d) : "";
      try { await q(S.sb.from("brindes_pessoas").update({ telefone: d }).eq("id", p.id)); inp.classList.add("salvo"); setTimeout(() => inp.classList.remove("salvo"), 1200); }
      catch (err) { p.telefone = antes; inp.value = antes ? fone(antes) : ""; avisar(err.message, "erro"); }
    }));
    tr.querySelectorAll(".bd-ref-input").forEach((ta) => ta.addEventListener("change", async () => {
      const p = porId(ta.dataset.refPessoa); if (!p) return;
      const campo = ta.dataset.campo === "ausencia" ? "ausencia" : "referencia";
      const v = ta.value.trim() || null; if (v === (p[campo] || null)) return;
      const antes = p[campo]; p[campo] = v;
      try { await q(S.sb.from("brindes_pessoas").update({ [campo]: v }).eq("id", p.id)); ta.classList.add("salvo"); setTimeout(() => ta.classList.remove("salvo"), 1200); }
      catch (err) { p[campo] = antes; ta.value = antes || ""; avisar(err.message, "erro"); }
    }));
  }

  async function salvarEnderecoTabela(id, d) {
    const p = porId(id); if (!p || d.lat == null) return avisar("Escolha o endereço na lista do Google.", "aviso");
    const up = { endereco: d.endereco, numero: d.numero || null, bairro: d.bairro || null, cidade: d.cidade || null, uf: d.uf || null, cep: d.cep || null, lat: d.lat, lng: d.lng, place_id: d.place_id || null, endereco_origem: "manual", endereco_confirmado: true };
    const antes = {}; Object.keys(up).forEach((k) => { antes[k] = p[k]; });
    Object.assign(p, up); S.endEditando = null; pintarLista();
    try { await q(S.sb.from("brindes_pessoas").update(up).eq("id", id)); }
    catch (err) { Object.assign(p, antes); pintarLista(); avisar(err.message, "erro"); }
  }
  const ENTREGA = { pendente: ["pend", "Aguardando"], em_rota: ["rota", "Em rota"], entregue: ["ok", "Entregue"], nao_entregue: ["nao", "Não entregue"] };
  function endCurto(p) { return [p.endereco, p.numero, p.complemento].filter(Boolean).join(", ") + (p.bairro || p.cidade ? " · " + [p.bairro, p.cidade].filter(Boolean).join(", ") : ""); }
  function pintarLista() { descartarGuardadas(); pintarLista0(); abaNaTela = S.aba; geracaoNaTela = geracao; }
  function pintarLista0() {
    fecharKitPop(); setTimeout(pintarFlutuante, 0);
    const b = chave(S.buscaLista);
    const naLista = S.pessoas.filter((p) => p.status === "lista");
    const filtra = (p) => (!b || chave([p.nome, p.empresa_nome, p.telefone, p.endereco, p.cidade].join(" ")).includes(b) || String(p.telefone || "").includes(S.buscaLista.replace(/\D/g, "") || "§"))
      && (S.filtroCat === "todas" || p.categoria === S.filtroCat)
      && ({ todas: true, semkit: !p.kit_id, semend: !p.endereco, confirmar: p.endereco && !p.endereco_confirmado, entregues: p.entrega_status === "entregue", nao: p.entrega_status === "nao_entregue" })[S.filtroSit];
    const posDe = new Map(S.ranking.map((g) => [g.chave, g]));
    const ordemLista = ORDENS_LISTA[S.ordemLista] ? S.ordemLista : "ranking";
    const txt = (v) => chave(v || "") || "￿";
    const pos = (p) => posDe.get(p.ranking_chave)?.posLiq ?? 1e9;
    const catIdx = (p) => { const i = CATS.findIndex((c) => c[0] === p.categoria); return i < 0 ? 99 : i; };
    const sitEnt = { nao_entregue: 0, pendente: 1, em_rota: 2, entregue: 3 };
    const cmp = {
      ranking: (x, y) => catIdx(x) - catIdx(y) || pos(x) - pos(y) || txt(x.nome).localeCompare(txt(y.nome)),
      nome: (x, y) => txt(x.nome).localeCompare(txt(y.nome)),
      cidade: (x, y) => txt(x.cidade).localeCompare(txt(y.cidade)) || txt(x.bairro).localeCompare(txt(y.bairro)) || txt(x.nome).localeCompare(txt(y.nome)),
      entrega: (x, y) => (sitEnt[x.entrega_status] ?? 1) - (sitEnt[y.entrega_status] ?? 1) || txt(x.nome).localeCompare(txt(y.nome)),
    }[ordemLista];
    const vis = naLista.filter(filtra).sort(cmp);
    const conta = (c) => naLista.filter((p) => p.categoria === c).length;
    const kitOpc = (p) => {
      const k = S.kits.find((x) => x.id === p.kit_id);
      const foto = k ? kitFoto(k, "bd-kb-foto") : '<span class="bd-kb-foto vazio" aria-hidden="true">🎁</span>';
      return '<button type="button" class="bd-kit-btn' + (k ? " tem" : "") + '" data-kit-abrir="' + p.id + '"' + (S.podeDist ? "" : " disabled") + ' aria-haspopup="listbox">' + foto + '<span class="bd-kb-nome">' + (k ? esc(k.nome) : "Escolher brinde") + '</span><span class="bd-kb-seta" aria-hidden="true">▾</span></button>';
    };
    const linha = (p) => {
      const [se, te] = situacaoEndereco(p); const [sc, tc] = ENTREGA[p.entrega_status]; const g = p.ranking_chave ? posDe.get(p.ranking_chave) : null;
      const rota = S.rotas.find((r) => r.id === p.rota_id);
      const catCel = '<td><span class="bd-cat-pill ' + esc(p.categoria) + '"><span class="bd-cat-ponto ' + esc(p.categoria) + '"></span>' + catNome(p.categoria) + "</span></td>";
      // Com vários endereços, a Qtd. da linha é a do 1º endereço (o total aparece ao passar o mouse).
      const qtdCel = '<td class="num"><span class="bd-qtd"' + (p.extras.length ? ' title="Total: ' + p.quantidade + ' caixas"' : "") + ">" + (p.extras.length ? p.qtdEnt : p.quantidade) + "</span></td>";
      const quemCel = '<td><div class="bd-nome">' + avatar(p.nome, p.categoria) + "<span><b>" + esc(p.nome) + "</b><small>" + [p.empresa_nome, !g && p.origem === "manual" ? "incluído à mão" : ""].filter(Boolean).map(esc).join(" · ") + "</small></span></div></td>";
      const telCel = "<td>" + (S.pode ? '<input type="tel" class="bd-tel-input" data-tel-pessoa="' + p.id + '" value="' + esc(p.telefone ? fone(p.telefone) : "") + '" placeholder="(00) 00000-0000" inputmode="tel" aria-label="Telefone de ' + esc(p.nome) + '">' : (p.telefone ? '<span class="bd-tel">' + esc(fone(p.telefone)) + "</span>" : '<span class="bd-mudo">—</span>')) + "</td>";
      const kitCel = "<td>" + (S.kits.length ? kitOpc(p) : '<span class="bd-mudo">Cadastre os brindes</span>') + "</td>";
      const campoTxt = (campo, ph, rot) => '<td class="bd-ref-cel">' + (S.pode ? '<textarea class="bd-ref-input" data-ref-pessoa="' + p.id + '" data-campo="' + campo + '" rows="2" placeholder="' + ph + '" aria-label="' + rot + " de " + esc(p.nome) + '">' + esc(p[campo] || "") + "</textarea>" : (p[campo] ? esc(p[campo]) : '<span class="bd-mudo">—</span>')) + "</td>";
      const refCel = campoTxt("referencia", "Ex.: portão verde, ao lado da padaria", "Ponto de referência") + campoTxt("ausencia", "Ex.: porteiro, a mãe Célia", "Na ausência, podemos entregar para");
      const entCel = entregaCelula(p, rota);
      const dividido = p.extras.length > 0;
      const endExtra = (dividido ? '<small class="bd-end-n">1º endereço · ' + p.qtdEnt + (p.qtdEnt === 1 ? " caixa" : " caixas") + "</small>" : "")
        + (S.pode && p.qtdEnt > 1 ? '<button type="button" class="bd-end-novo" data-end-novo="' + p.id + '">+ Outro endereço</button>' : "");
      const subs = p.extras.map((x) => {
        const [sx, tx] = ENTREGA[x.entrega_status]; const rx = S.rotas.find((r) => r.id === x.rota_id);
        const campoX = (campo, ph, rot) => '<td class="bd-ref-cel">' + (S.pode ? '<textarea class="bd-ref-input" data-ref-pessoa="' + x.id + '" data-campo="' + campo + '" rows="2" placeholder="' + ph + '" aria-label="' + rot + " do " + x.ordemEnd + 'º endereço">' + esc(x[campo] || "") + "</textarea>" : (x[campo] ? esc(x[campo]) : '<span class="bd-mudo">—</span>')) + "</td>";
        const passo = S.pode ? '<span class="bd-qtd-passo mini" role="group" aria-label="Caixas do ' + x.ordemEnd + 'º endereço"><button type="button" data-qtd-end="' + x.id + '" data-d="-1"' + (x.quantidade <= 1 ? " disabled" : "") + ' aria-label="Uma caixa a menos">−</button><b>' + x.quantidade + '</b><button type="button" data-qtd-end="' + x.id + '" data-d="1"' + (p.qtdEnt <= 1 ? " disabled" : "") + ' aria-label="Uma caixa a mais">+</button></span>' : "<b>" + x.quantidade + "</b>";
        return '<tr class="bd-sub-end' + (x.entrega_status === "entregue" ? " bd-entregue" : "") + '" data-pessoa="' + x.id + '"><td></td><td class="num"><span class="bd-qtd">' + x.quantidade + "</span></td>"
          + '<td><div class="bd-sub-nome"><span class="bd-sub-seta" aria-hidden="true">↳</span><span><b>' + x.ordemEnd + 'º endereço</b><span class="bd-sub-cx">' + passo + "<small>" + (x.quantidade === 1 ? "caixa" : "caixas") + "</small></span></span></div></td>"
          + "<td>" + (S.pode ? '<input type="tel" class="bd-tel-input" data-tel-pessoa="' + x.id + '" value="' + esc(x.telefone ? fone(x.telefone) : "") + '" placeholder="(00) 00000-0000" inputmode="tel" aria-label="Telefone do ' + x.ordemEnd + 'º endereço">' : esc(fone(x.telefone) || "—")) + "</td>"
          + '<td><span class="bd-mudo">Mesmo brinde</span></td><td class="bd-end-cel">' + enderecoCelula(x) + "</td>" + campoX("referencia", "Ex.: portão verde, ao lado da padaria", "Ponto de referência") + campoX("ausencia", "Ex.: porteiro, a mãe Célia", "Na ausência")
          + entregaCelula(x, rx)
          + '<td class="bd-foto-cel">' + (x.foto_path && urlDe(x.foto_path) ? '<button type="button" class="bd-miniatura" data-ver-foto="' + x.id + '"><img src="' + esc(urlDe(x.foto_path)) + '" alt="Foto da entrega"></button>' : (S.pode ? '<button type="button" class="bd-ret-btn" data-end-remover="' + x.id + '" title="Tirar este endereço" aria-label="Tirar o ' + x.ordemEnd + 'º endereço">✕</button>' : "")) + "</td></tr>";
      }).join("");
      return '<tr data-pessoa="' + p.id + '" class="' + (dividido ? "bd-com-sub" : "") + (p.entrega_status === "entregue" ? " bd-entregue" : "") + '">' + catCel + qtdCel + quemCel + telCel + kitCel + '<td class="bd-end-cel">' + enderecoCelula(p) + endExtra + "</td>" + refCel + entCel
        + '<td class="bd-foto-cel">' + (p.foto_path && urlDe(p.foto_path) ? '<button type="button" class="bd-miniatura" data-ver-foto="' + p.id + '"><img src="' + esc(urlDe(p.foto_path)) + '" alt="Foto da entrega"></button>' : (S.podeSel ? '<button type="button" class="bd-ret-btn" data-retirar-linha="' + p.id + '" title="Retirar da lista" aria-label="Retirar ' + esc(p.nome) + ' da lista">✕</button>' : "")) + "</td></tr>" + subs;
    };
    const grupos = vis.length ? "<tbody></tbody>" : "";
    const fora = S.pessoas.filter((p) => p.status === "fora" && p.fora_motivo !== "Candidato");
    const anterior = S.campanhas.find((c) => c.ano < S.camp.ano);
    $("bdConteudo").innerHTML =
      '<div class="bd-barra"><input type="search" class="bd-busca" id="bdBuscaLista" placeholder="Pesquisar nome, telefone ou endereço" value="' + esc(S.buscaLista) + '" autocomplete="off">'
      + '<div class="bd-chips">' + [["todas", "Todas", naLista.length]].concat(CATS.map(([c, r]) => [c, r, conta(c)]).filter((x) => x[2])).map(([c, r, n]) => '<button type="button" data-filtro-cat="' + c + '" aria-pressed="' + (S.filtroCat === c) + '">' + (c !== "todas" ? '<span class="bd-cat-ponto ' + c + '"></span>' : "") + r + " <small>" + n + "</small></button>").join("") + "</div>"
      + '<div class="bd-seg" role="group" aria-label="Ordenar por"><span>Ordenar por</span>' + Object.entries(ORDENS_LISTA).map(([k, r]) => '<button type="button" data-ordem-lista="' + k + '" aria-pressed="' + (ordemLista === k) + '">' + r + "</button>").join("") + "</div>"
      + '<select id="bdFiltroSit" class="bd-select"><option value="todas">Todas as situações</option><option value="semkit">Sem brinde</option><option value="semend">Sem endereço</option><option value="entregues">Entregues</option><option value="nao">Não entregues</option></select>'
      + '<span class="bd-espaco"></span>'
      + (S.podeDist && S.kits.length && naLista.length ? '<button type="button" class="bd-btn secundario" data-acao="distribuir">Distribuir kits…</button>' : "")
      + '<button type="button" class="bd-btn secundario" data-acao="exportar-lista">Exportar para Excel</button>'
      + (S.podeSel ? '<button type="button" class="bd-btn primario" data-acao="incluir-pessoa">+ Incluir pessoa</button>' : "") + "</div>"
      + (naLista.length ? '<div class="bd-cartao bd-tabela-wrap"><table class="bd-tabela bd-lista"><colgroup><col style="width:108px"><col style="width:48px"><col style="width:12%"><col style="width:144px"><col style="width:200px"><col><col style="width:15%"><col style="width:14%"><col style="width:112px"><col style="width:72px"></colgroup><thead><tr><th>Categoria</th><th class="num">Qtd.</th><th>Quem recebe</th><th>Telefone</th><th>Brinde</th><th>Endereço de entrega</th><th>Ponto de referência</th><th>Na ausência, podemos entregar para</th><th>Entrega</th><th></th></tr></thead>' + (grupos || '<tbody><tr><td colspan="10" class="bd-vazio">Ninguém com esses filtros.</td></tr></tbody>') + "</table></div>"
        : '<div class="bd-vazio grande"><p>Ainda não há ninguém escolhido.</p><p class="bd-ajuda">Inclua os decoradores pela aba <b>Candidatos</b>, traga os parceiros do ano passado ou inclua alguém à mão.</p></div>')
      + (fora.length ? '<details class="bd-cartao bd-retirados"><summary>' + fora.length + (fora.length === 1 ? " pessoa retirada" : " pessoas retiradas") + " da lista</summary><table class=\"bd-tabela\"><thead><tr><th>Quem</th><th>Motivo</th><th>Retirado por</th><th></th></tr></thead><tbody>"
        + fora.map((p) => '<tr><td><div class="bd-nome">' + avatar(p.nome, p.categoria) + "<span><b>" + esc(p.nome) + "</b><small>" + catNome(p.categoria) + "</small></span></div></td><td>" + esc(p.fora_motivo) + "</td><td>" + esc(p.fora_por || "") + "<small class=\"bd-end\">" + dataHora(p.fora_em) + "</small></td><td>" + (S.podeSel ? '<button type="button" class="bd-btn mini" data-devolver="' + p.id + '">Devolver à lista</button>' : "") + "</td></tr>").join("") + "</tbody></table></details>" : "");
    $("bdFiltroSit").value = S.filtroSit;
    $("bdFiltroSit").addEventListener("change", (e) => { S.filtroSit = e.target.value; pintarLista(); });
    const tbL = document.querySelector("#bdConteudo .bd-lista tbody");
    if (tbL) {
      const bl = linhasEmBlocos(tbL, vis.length, (i) => linha(vis[i]), (novos) => novos.forEach(ligarLinhaLista));
      if (S.endEditando) bl.tudo();
    }
    const ed = S.endEditando && document.querySelector('#bdConteudo .bd-end-input[data-end-pessoa="' + S.endEditando + '"]'); if (ed) ed.focus({ preventScroll: true });
    const bb = $("bdBuscaLista"); bb.addEventListener("input", () => { S.buscaLista = bb.value; const p0 = bb.selectionStart; pintarLista(); const n = $("bdBuscaLista"); n.focus(); n.setSelectionRange(p0, p0); });
  }
  function camposPessoaHtml(p = {}) {
    return '<div class="bd-campos">'
      + '<label class="larga">Nome<input type="text" name="nome" required value="' + esc(p.nome) + '" placeholder="Nome completo ou como é conhecida"></label>'
      + '<label>Categoria<select name="categoria">' + CATS.map(([c, , r]) => '<option value="' + c + '"' + ((p.categoria || "decorador") === c ? " selected" : "") + ">" + r + "</option>").join("") + "</select></label>"
      + '<label>Empresa / escritório<input type="text" name="empresa_nome" value="' + esc(p.empresa_nome) + '" placeholder="Opcional"></label>'
      + '<label>Telefone<input type="text" name="telefone" data-mascara="telefone" value="' + esc(p.telefone) + '"></label>'
      + '<label>Quantidade de brindes<input type="number" name="quantidade" min="1" max="50" value="' + (p.quantidade || 1) + '"></label>'
      + "</div>";
  }
  function dialogoIncluir(pre = {}) {
    dialogo("Incluir pessoa na lista",
      camposPessoaHtml(pre) + '<label class="bd-campo-solto">Por que incluir? <small>(opcional)</small><textarea name="motivo" rows="2" placeholder="Ex.: assistente da Kelly Khawam · parceira do ensaio do Museu"></textarea></label>',
      [{ rotulo: "Cancelar", acao: fecharDialogo }, { rotulo: "Incluir", classe: "primario", acao: async () => {
        const f = $("bdDialogCorpo"); const v = (n) => f.querySelector('[name="' + n + '"]').value.trim();
        if (v("nome").length < 2) return erroDialogo("Escreva o nome.");
        const reg = { empresa_id: S.emp, campanha_id: S.camp.id, nome: v("nome"), categoria: v("categoria"), empresa_nome: v("empresa_nome") || null, telefone: v("telefone").replace(/\D/g, "") || null, quantidade: Number(v("quantidade")) || 1, origem: "manual", incluido_motivo: v("motivo") || null };
        const ant = enderecoAnterior(reg.nome); if (ant) Object.assign(reg, { telefone: reg.telefone || ant.telefone || null });
        const falta = faltaBrinde(reg.quantidade); if (falta) return erroDialogo(falta);
        const novo = await q(S.sb.from("brindes_pessoas").insert(reg).select().single());
        fecharDialogo(); await carregar(); void novo;
      } }], null, "min(640px,94vw)");
  }
  function dialogoRetirar(p) {
    const motivos = ["Não fechou eventos suficientes este ano", "Já recebe em outra categoria", "Pediu para não receber", "Nome repetido na lista", "Encerrou a parceria"];
    dialogo("Retirar " + p.nome + " da lista",
      '<p class="bd-ajuda">O motivo fica registrado no histórico. Dá para devolver a pessoa à lista depois.</p><div class="bd-chips-motivo">' + motivos.map((m) => '<button type="button" data-motivo="' + esc(m) + '">' + esc(m) + "</button>").join("") + '</div><label class="bd-campo-solto">Motivo <small>(obrigatório)</small><textarea id="bdMotivo" rows="3"></textarea></label>',
      [{ rotulo: "Cancelar", acao: fecharDialogo }, { rotulo: "Retirar da lista", classe: "perigo", acao: async () => {
        const m = $("bdMotivo").value.trim(); if (m.length < 3) return erroDialogo("Escreva o motivo.");
        await q(S.sb.from("brindes_pessoas").update({ status: "fora", fora_motivo: m, rota_id: null, rota_ordem: null }).eq("id", p.id));
        fecharDialogo(); fecharGaveta(); await carregar();
      } }],
      (corpo) => corpo.addEventListener("click", (e) => { const b = e.target.closest("[data-motivo]"); if (b) { $("bdMotivo").value = b.dataset.motivo; $("bdMotivo").focus(); } }));
  }
  function dialogoTrazer() {
    const anterior = S.campanhas.filter((c) => c.ano < S.camp.ano).sort((a, b) => b.ano - a.ano)[0];
    const atuais = new Set(S.pessoas.map((p) => chave(p.nome)));
    // Só locais, apoios, cerimoniais e parceiros (pedido do usuário, 08/12): decoradores vêm pelo ranking do ano.
    const TRAZER = ["local", "apoio", "cerimonial", "parceiro"];
    const lista = S.todas.filter((p) => p.campanha_id === anterior.id && p.status === "lista" && TRAZER.includes(p.categoria) && !atuais.has(chave(p.nome)));
    dialogo("Trazer pessoas de " + anterior.ano,
      '<p class="bd-ajuda">Locais, apoios, cerimoniais e parceiros de ' + anterior.ano + '. Vêm com telefone, endereço (para confirmar) e quantidade.</p><div class="bd-trazer">'
      + (lista.length ? "" : '<p class="bd-vazio">Todos já estão na lista deste ano.</p>')
      + CATS.filter(([c]) => TRAZER.includes(c)).map(([c, rot]) => { const ps = lista.filter((p) => p.categoria === c); if (!ps.length) return ""; return '<fieldset><legend><label><input type="checkbox" data-todos="' + c + '" checked> ' + rot + " <small>(" + ps.length + ")</small></label></legend>" + ps.map((p) => '<label class="bd-trazer-item"><input type="checkbox" data-trazer="' + p.id + '" data-cat="' + c + '" checked><span>' + esc(p.nome) + (p.quantidade > 1 ? " <small>× " + p.quantidade + "</small>" : "") + "</span></label>").join("") + "</fieldset>"; }).join("") + "</div>",
      [{ rotulo: "Cancelar", acao: fecharDialogo }, { rotulo: "Trazer para " + S.camp.ano, classe: "primario", acao: async () => {
        const ids = [...$("bdDialogCorpo").querySelectorAll("[data-trazer]:checked")].map((i) => i.dataset.trazer); if (!ids.length) return erroDialogo("Marque pelo menos uma pessoa.");
        const regs = lista.filter((p) => ids.includes(p.id)).map((p) => ({ empresa_id: S.emp, campanha_id: S.camp.id, nome: p.nome, categoria: p.categoria, empresa_nome: p.empresa_nome, telefone: p.telefone, quantidade: p.quantidade, origem: "manual", incluido_motivo: "Veio da lista de " + anterior.ano, observacoes: null }));
        await q(S.sb.from("brindes_pessoas").insert(regs)); fecharDialogo(); await carregar(); avisar(regs.length + " pessoas entraram na lista.", "ok");
      } }],
      (corpo) => corpo.addEventListener("change", (e) => { const t = e.target.closest("[data-todos]"); if (t) corpo.querySelectorAll('[data-cat="' + t.dataset.todos + '"]').forEach((i) => { i.checked = t.checked; }); }), "min(720px,94vw)");
  }
  async function exportarLista() {
    const X = await xlsx(); const kits = new Map(S.kits.map((k) => [k.id, k.nome]));
    const linhas = S.pessoas.filter((p) => p.status === "lista").sort((a, b) => CATS.findIndex((c) => c[0] === a.categoria) - CATS.findIndex((c) => c[0] === b.categoria) || a.nome.localeCompare(b.nome)).flatMap((p) => [p, ...(p.extras || [])]).map((p) => ({
      Categoria: catNome(p.categoria), Nome: p.nome, "Empresa / escritório": p.empresa_nome || "", Quantidade: p.qtdEnt ?? p.quantidade, Kit: kits.get(p.kit_id) || "", Telefone: fone(p.telefone),
      Endereço: p.endereco || "", Número: p.numero || "", Complemento: p.complemento || "", Bairro: p.bairro || "", Cidade: p.cidade || "", UF: p.uf || "", CEP: p.cep || "",
      Referência: p.referencia || "", "Na ausência, entregar para": p.ausencia || "", Observações: p.observacoes || "", "Endereço": situacaoEndereco(p)[1], Entrega: ENTREGA[p.entrega_status][1], "Recebido por": p.recebido_por || "", "Entregue em": p.entregue_em ? dataHora(p.entregue_em) : "" }));
    const ws = X.utils.json_to_sheet(linhas); const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, "Brindes " + S.camp.ano);
    X.writeFile(wb, "Brindes " + S.camp.ano + ".xlsx");
  }

  /* ---------- Gaveta da pessoa ---------- */
  let gavPessoa = null, gavEnd = null;
  async function abrirGaveta(id) {
    const p = S.todas.find((x) => x.id === id); if (!p) return;
    gavPessoa = p; gavEnd = null;
    const g = p.ranking_chave ? S.ranking?.find((x) => x.chave === p.ranking_chave) : null;
    const [se, te] = situacaoEndereco(p); const [sc, tc] = ENTREGA[p.entrega_status];
    const deOutraCamp = p.campanha_id !== S.camp.id; const pode = S.pode && !deOutraCamp;
    $("bdGavTopo").innerHTML = avatar(p.nome, p.categoria, "grande") + '<div><span class="bd-pill cat ' + p.categoria + '">' + catNome(p.categoria) + '</span><h3 id="bdGavTitulo">' + esc(p.nome) + "</h3><p>" + (p.status === "fora" ? '<span class="bd-pill fora">Retirado</span> ' + esc(p.fora_motivo) : '<span class="bd-pill ' + se + '">' + te + '</span> <span class="bd-pill ' + sc + '">' + tc + "</span>") + '</p></div><button type="button" class="bd-x" data-fechar-gaveta aria-label="Fechar">×</button>';
    const ant = anteriores(p.nome).filter((x) => x.campanha_id !== p.campanha_id);
    const endAnt = !p.endereco_confirmado ? enderecoAnterior(p.nome) : null;
    const respMatch = S.respostas.filter((r) => r.status === "nova" && pontuar(r, p) >= 2);
    const kit = S.kits.find((k) => k.id === p.kit_id) || S.todosKits.find((k) => k.id === p.kit_id);
    const dis = pode ? "" : " disabled";
    $("bdGavCorpo").innerHTML =
      (respMatch.length ? '<div class="bd-aviso azul"><b>Resposta do link que combina com esta pessoa</b>' + respMatch.map((r) => '<p>' + esc(r.nome) + " · " + esc(fone(r.telefone)) + "<br>" + esc([r.endereco, r.numero, r.complemento].filter(Boolean).join(", ")) + (pode ? ' <button type="button" class="bd-btn mini primario" data-usar-resposta="' + r.id + '">Usar este endereço</button>' : "") + "</p>").join("") + "</div>" : "")
      + '<section class="bd-gav-sec"><h4>Dados</h4>' + camposPessoaHtml(p).replace(/<(input|select)/g, "<$1" + dis) + '<div class="bd-campos"><label class="larga">Kit<select name="kit_id"' + dis + '><option value="">Sem kit</option>' + S.kits.map((k) => '<option value="' + k.id + '"' + (p.kit_id === k.id ? " selected" : "") + ">" + esc(k.nome) + "</option>").join("") + "</select></label></div>"
      + (kit && (kit.fotos || [])[0] ? '<button type="button" class="bd-kit-mini" data-ver-kit="' + kit.id + '"><img src="' + esc(urlDe(kit.fotos[0].path)) + '" alt=""><span>' + esc(kit.nome) + "</span></button>" : "") + "</section>"
      + '<section class="bd-gav-sec"><h4>Endereço de entrega</h4>'
      + (endAnt && endAnt.endereco !== p.endereco ? '<div class="bd-aviso">' + '<b>Endereço do ano passado</b><p>' + esc(endCurto(endAnt)) + "</p>" + (pode ? '<button type="button" class="bd-btn mini" data-usar-anterior="' + endAnt.id + '">Usar este</button>' : "") + "</div>" : "")
      + '<div class="bd-campos"><label class="larga">Endereço <small>(busque e escolha na lista do Google)</small><input type="text" name="endereco_busca" id="bdGavEndereco" placeholder="Rua, número, bairro, cidade" value="' + esc([p.endereco, p.numero && !String(p.endereco || "").includes(p.numero) ? p.numero : "", p.bairro, p.cidade].filter(Boolean).join(", ")) + '"' + dis + "></label>"
      + '<label>Número<input type="text" name="numero" value="' + esc(p.numero) + '"' + dis + "></label>"
      + '<label>Complemento<input type="text" name="complemento" value="' + esc(p.complemento) + '" placeholder="Apto, bloco, casa"' + dis + "></label>"
      + '<label class="larga">Ponto de referência<input type="text" name="referencia" value="' + esc(p.referencia) + '"' + dis + "></label>"
      + '<label class="larga">Na ausência, podemos entregar para<input type="text" name="ausencia" value="' + esc(p.ausencia) + '" placeholder="Ex.: porteiro, minha mãe Célia"' + dis + "></label>"
      + '<label class="larga">Observações<textarea name="observacoes" rows="2"' + dis + ">" + esc(p.observacoes) + "</textarea></label>"
      + '<label class="bd-check larga"><input type="checkbox" name="endereco_confirmado"' + (p.endereco_confirmado ? " checked" : "") + dis + "> Endereço confirmado</label></div>"
      + (p.endereco && p.lat == null ? '<p class="bd-ajuda alerta">Este endereço veio escrito à mão (sem a localização do Google). Para entrar numa rota, busque e escolha o endereço na lista do Google.</p>' : "")
      + "</section>"
      + (g ? '<section class="bd-gav-sec"><h4>No ranking de ' + S.camp.ano + '</h4><div class="bd-mini-kpis"><div><small>Posição</small><b>' + g.posLiq + "º</b></div><div><small>Eventos</small><b>" + g.eventos + "</b></div><div><small>Locação</small><b>" + brl(g.liq) + "</b></div><div><small>Valor total</small><b>" + brl(g.tot) + "</b></div><div><small>Pago</small><b>" + brl(g.pago) + "</b></div></div></section>" : "")
      + (p.entrega_status === "entregue" || p.entrega_status === "nao_entregue" ? '<section class="bd-gav-sec"><h4>Entrega</h4>' + (p.entrega_status === "entregue"
        ? '<div class="bd-entrega-ok">' + (urlDe(p.foto_path) ? '<button type="button" class="bd-entrega-foto" data-ver-foto="' + p.id + '"><img src="' + esc(urlDe(p.foto_path)) + '" alt="Foto de quem recebeu"></button>' : "") + "<div><p><b>Recebido por " + esc(p.recebido_por || "—") + "</b></p><p>" + (p.entregue_em ? dataHora(p.entregue_em) : "") + (p.entregue_por_nome ? " · entregue por " + esc(p.entregue_por_nome) : "") + "</p>" + (p.entrega_lat ? '<p><a href="https://www.google.com/maps?q=' + p.entrega_lat + "," + p.entrega_lng + '" target="_blank" rel="noopener">Ver onde a foto foi tirada</a></p>' : "") + (pode ? '<button type="button" class="bd-btn mini" data-desfazer-entrega="' + p.id + '">Desfazer entrega</button>' : "") + "</div></div>"
        : '<div class="bd-aviso vermelho"><b>Não entregue</b><p>' + esc(p.nao_entregue_motivo || "") + " · " + p.tentativas + (p.tentativas === 1 ? " tentativa" : " tentativas") + "</p></div>") + "</section>" : "")
      + '<section class="bd-gav-sec"><h4>Histórico</h4><ol class="bd-linha-tempo" id="bdGavHist"><li class="bd-mudo">Carregando…</li></ol>'
      + (ant.length ? "<h5>Brindes de outros anos</h5><ul class=\"bd-outros-anos\">" + ant.map((x) => { const c = S.campanhas.find((y) => y.id === x.campanha_id); const k = S.todosKits.find((y) => y.id === x.kit_id); return "<li><b>" + (c?.ano || "") + "</b><span>" + esc(k?.nome || "Sem kit") + " · " + catNome(x.categoria) + (x.status === "fora" ? " · retirado" : "") + "</span>" + (x.foto_path && urlDe(x.foto_path) ? '<button type="button" class="bd-miniatura" data-ver-foto="' + x.id + '"><img src="' + esc(urlDe(x.foto_path)) + '" alt=""></button>' : "") + "</li>"; }).join("") + "</ul>" : "") + "</section>";
    $("bdGavRodape").innerHTML = pode ? (p.status === "lista"
      ? '<button type="button" class="bd-btn perigo-texto" data-retirar="' + p.id + '">Retirar da lista</button>' + (p.entrega_status !== "entregue" ? '<button type="button" class="bd-btn secundario" data-registrar-entrega="' + p.id + '">Registrar entrega</button>' : "") + '<button type="button" class="bd-btn primario" data-salvar-pessoa>Salvar</button>'
      : '<button type="button" class="bd-btn primario" data-devolver="' + p.id + '">Devolver à lista</button>') : "";
    $("bdGaveta").classList.add("aberta"); $("bdGaveta").setAttribute("aria-hidden", "false");
    if (pode) window.BrindesEndereco?.ligar($("bdGavEndereco"), { aoEscolher: (d) => { gavEnd = d; const f = $("bdGavCorpo"); if (d.numero) f.querySelector('[name="numero"]').value = d.numero; }, aoDigitar: () => { gavEnd = { manual: true }; } });
    const ev = await q(S.sb.from("brindes_eventos").select("*").eq("pessoa_id", p.id).order("em", { ascending: false }));
    const NOMES = { incluido: "Entrou na lista", retirado: "Retirado da lista", devolvido: "Voltou para a lista", kit: "Kit", endereco: "Endereço", entrega: "Entrega" };
    if (gavPessoa?.id === p.id) $("bdGavHist").innerHTML = ev.map((e) => '<li class="' + e.acao + '"><b>' + (NOMES[e.acao] || e.acao) + "</b><span>" + esc(e.detalhe || "") + "</span><small>" + dataHora(e.em) + (e.por_nome ? " · " + esc(e.por_nome) : "") + "</small></li>").join("") || '<li class="bd-mudo">Sem registros.</li>';
  }
  function fecharGaveta() { $("bdGaveta").classList.remove("aberta"); $("bdGaveta").setAttribute("aria-hidden", "true"); gavPessoa = null; }
  $("bdGaveta").addEventListener("click", async (e) => {
    if (e.target.closest("[data-fechar-gaveta]")) return fecharGaveta();
    const p = gavPessoa; if (!p) return;
    const f = $("bdGavCorpo");
    try {
      if (e.target.closest("[data-salvar-pessoa]")) await salvarGaveta();
      else if (e.target.closest("[data-retirar]")) dialogoRetirar(p);
      else if (e.target.closest("[data-registrar-entrega]")) dialogoEntrega(p);
      else if (e.target.closest("[data-desfazer-entrega]")) { if (await confirmar("A entrega de " + p.nome + " volta para aguardando (a foto continua guardada no histórico).", "Desfazer entrega", "Desfazer")) { await q(S.sb.from("brindes_pessoas").update({ entrega_status: p.rota_id ? "em_rota" : "pendente", entregue_em: null, recebido_por: null }).eq("id", p.id)); await carregar(); abrirGaveta(p.id); } }
      else if (e.target.closest("[data-usar-anterior]")) { const a = S.todas.find((x) => x.id === e.target.closest("[data-usar-anterior]").dataset.usarAnterior); await q(S.sb.from("brindes_pessoas").update({ ...copiaEndereco(a), telefone: p.telefone || a.telefone, endereco_origem: "ano_anterior", endereco_confirmado: false }).eq("id", p.id)); await carregar(); abrirGaveta(p.id); }
      else if (e.target.closest("[data-usar-resposta]")) { await vincularResposta(S.respostas.find((r) => r.id === e.target.closest("[data-usar-resposta]").dataset.usarResposta), p); abrirGaveta(p.id); }
      else if (e.target.closest("[data-devolver]")) { if (semBrinde(p.quantidade)) return; await q(S.sb.from("brindes_pessoas").update({ status: "lista" }).eq("id", p.id)); await carregar(); abrirGaveta(p.id); }
      else if (e.target.closest("[data-ver-foto]")) verFotoPessoa(e.target.closest("[data-ver-foto]").dataset.verFoto);
      else if (e.target.closest("[data-ver-kit]")) verFotosKit(e.target.closest("[data-ver-kit]").dataset.verKit);
    } catch (err) { avisar(err.message, "erro"); }
    void f;
  });
  async function salvarGaveta() {
    const p = gavPessoa; const f = $("bdGavCorpo"); const v = (n) => (f.querySelector('[name="' + n + '"]')?.value ?? "").trim();
    if (v("nome").length < 2) return avisar("Escreva o nome.");
    const up = { nome: v("nome"), categoria: v("categoria"), empresa_nome: v("empresa_nome") || null, telefone: v("telefone").replace(/\D/g, "") || null, quantidade: Math.max(1, Number(v("quantidade")) || 1), kit_id: v("kit_id") || null,
      numero: v("numero") || null, complemento: v("complemento") || null, referencia: v("referencia") || null, ausencia: v("ausencia") || null, observacoes: v("observacoes") || null, endereco_confirmado: f.querySelector('[name="endereco_confirmado"]').checked };
    const busca = v("endereco_busca");
    if (gavEnd && !gavEnd.manual) Object.assign(up, { endereco: gavEnd.endereco, numero: up.numero || gavEnd.numero || null, bairro: gavEnd.bairro || null, cidade: gavEnd.cidade || null, uf: gavEnd.uf || null, cep: gavEnd.cep || null, lat: gavEnd.lat, lng: gavEnd.lng, place_id: gavEnd.place_id || null, endereco_origem: "manual" });
    else if (gavEnd?.manual) { if (!busca) Object.assign(up, { endereco: null, bairro: null, cidade: null, uf: null, cep: null, lat: null, lng: null, place_id: null, endereco_confirmado: false }); else return avisar("Escolha o endereço na lista de sugestões do Google (é ela que leva a localização para a rota).", "aviso"); }
    if (up.endereco_confirmado && !(up.endereco ?? p.endereco)) up.endereco_confirmado = false;
    await q(S.sb.from("brindes_pessoas").update(up).eq("id", p.id));
    await carregar(); avisar("Salvo.", "ok"); abrirGaveta(p.id);
  }
  // Entrega manual (16/12/2026): sem rota, pela aba Escolhidos. Quem levou é obrigatório; quem recebeu e a foto, não.
  function dialogoEntrega(p) {
    let arquivo = null;
    const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const levaram = [...new Set(S.pessoas.map((x) => x.entregue_por_nome).concat(S.rotas.map((r) => r.entregador_nome)).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    dialogo("Marcar como entregue · " + p.nome,
      '<div class="bd-campos"><label class="larga">Quem levou o presente<input type="text" id="bdLevou" list="bdLevouLista" autocomplete="off" placeholder="Nome de quem fez a entrega"><datalist id="bdLevouLista">' + levaram.map((n) => '<option value="' + esc(n) + '">').join("") + '</datalist></label>'
      + '<label>Quem recebeu <small>(opcional)</small><input type="text" id="bdRecebido" placeholder="Nome de quem recebeu"></label>'
      + '<label>Data da entrega<input type="date" id="bdEntData" value="' + hoje + '" max="' + hoje + '"></label></div>'
      + '<label class="bd-foto-escolher"><span id="bdFotoEntPrev">📷 Foto da entrega <small>(opcional)</small></span><input type="file" accept="image/*" id="bdFotoEnt" hidden></label>',
      [{ rotulo: "Cancelar", acao: fecharDialogo }, { rotulo: "Marcar como entregue", classe: "primario", acao: async () => {
        const levou = $("bdLevou").value.trim(); if (levou.length < 2) return erroDialogo("Escreva quem levou o presente.");
        const dia = $("bdEntData").value || hoje; if (dia > hoje) return erroDialogo("A data não pode ser no futuro.");
        const quando = dia === hoje ? new Date().toISOString() : new Date(dia + "T12:00:00-03:00").toISOString();
        const up = { entrega_status: "entregue", entregue_em: quando, entregue_por_nome: levou, entregue_por: null, recebido_por: $("bdRecebido").value.trim() || null, nao_entregue_motivo: null };
        if (arquivo) up.foto_path = await subirFoto(arquivo, "entregas");
        await q(S.sb.from("brindes_pessoas").update(up).eq("id", p.id));
        fecharDialogo(); await carregar(); avisar(p.nome + " marcado como entregue.", "ok");
      } }],
      (corpo) => { corpo.querySelector("#bdFotoEnt").addEventListener("change", (e) => { const fl = e.target.files?.[0]; if (!fl) return; arquivo = fl; corpo.querySelector("#bdFotoEntPrev").innerHTML = '<img src="' + URL.createObjectURL(fl) + '" alt="">'; }); setTimeout(() => corpo.querySelector("#bdLevou")?.focus(), 50); });
  }
  async function desfazerEntrega(p) {
    if (!(await confirmar("A entrega de " + p.nome + " volta para aguardando.", "Desfazer entrega", "Desfazer"))) return;
    try { await q(S.sb.from("brindes_pessoas").update({ entrega_status: p.rota_id ? "em_rota" : "pendente", entregue_em: null, entregue_por_nome: null, recebido_por: null }).eq("id", p.id)); await carregar(); }
    catch (err) { avisar(err.message, "erro"); }
  }
  // Célula "Entrega" da aba Escolhidos (pessoa ou endereço extra).
  function entregaCelula(x, rota) {
    const [sc, tc] = ENTREGA[x.entrega_status];
    const ok = x.entrega_status === "entregue";
    return '<td><span class="bd-pill ' + sc + '">' + tc + "</span>"
      + (rota && !ok ? '<small class="bd-end">' + esc(rota.nome) + "</small>" : "")
      + (ok && x.entregue_por_nome ? '<small class="bd-end">Levado por ' + esc(x.entregue_por_nome) + "</small>" : "")
      + (ok && x.recebido_por ? '<small class="bd-end">Recebido por ' + esc(x.recebido_por) + "</small>" : "")
      + (ok && x.entregue_em ? '<small class="bd-end">' + esc(new Date(x.entregue_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })) + "</small>" : "")
      + (S.podeEnt ? (ok ? '<button type="button" class="bd-link bd-ent-desfazer" data-desfazer-ent="' + x.id + '">Desfazer</button>' : '<button type="button" class="bd-btn mini bd-ent-marcar" data-marcar-entregue="' + x.id + '">✓ Marcar entregue</button>') : "")
      + "</td>";
  }
  function verFotoPessoa(id) {
    const lista = (S.destinos || S.pessoas).filter((p) => p.foto_path && urlDe(p.foto_path)).map((p) => ({ id: p.id, url: urlDe(p.foto_path), legenda: p.nome + (p.recebido_por ? " · recebido por " + p.recebido_por : "") + (p.entregue_em ? " · " + dataHora(p.entregue_em) : "") }));
    const unica = S.todas.find((p) => p.id === id) || porId(id);
    if (!lista.some((x) => x.id === id) && unica) return abrirVisor([{ url: urlDe(unica.foto_path), legenda: unica.nome }]);
    abrirVisor(lista, lista.findIndex((x) => x.id === id));
  }
  function verFotosKit(id) { const k = S.todosKits.find((x) => x.id === id); if (k) abrirVisor((k.fotos || []).map((f) => ({ url: urlDe(f.path), legenda: k.nome }))); }

  /* ---------- Kits ---------- */
  function pintarKits() { descartarGuardadas(); pintarKits0(); abaNaTela = S.aba; geracaoNaTela = geracao; }
  function pintarKits0() {
    const lista = S.pessoas.filter((p) => p.status === "lista");
    const semKit = lista.filter((p) => !p.kit_id);
    $("bdConteudo").innerHTML =
      '<div class="bd-barra"><span class="bd-espaco"></span>'
      + (S.pode ? '<button type="button" class="bd-btn primario" data-acao="novo-kit">+ Novo kit</button>' : "") + "</div>"
      + '<div class="bd-kits">' + (S.kits.map((k) => {
        const ps = lista.filter((p) => p.kit_id === k.id); const fotos = k.fotos || [];
        return '<article class="bd-kit"><div class="bd-kit-capa">' + (fotos[0] && urlDe(fotos[0].path) ? '<button type="button" data-ver-kit="' + k.id + '"><img src="' + esc(urlDe(fotos[0].path)) + '" alt="' + esc(k.nome) + '"></button>' : '<div class="bd-kit-semfoto"><span>🎁</span>' + (S.pode ? "Adicione fotos do kit" : "Sem foto") + "</div>") + (fotos.length > 1 ? "<span class=\"bd-kit-nfotos\">" + fotos.length + " fotos</span>" : "") + "</div>"
          + (fotos.length > 1 ? '<div class="bd-kit-thumbs">' + fotos.slice(1, 5).map((f, i) => '<button type="button" data-ver-kit="' + k.id + '" data-i="' + (i + 1) + '"><img src="' + esc(urlDe(f.path)) + '" alt=""></button>').join("") + "</div>" : "")
          + '<div class="bd-kit-corpo"><h3>' + esc(k.nome) + "</h3>" + (k.descricao ? "<p>" + esc(k.descricao) + "</p>" : "")
          + (k.quantidade != null ? (() => { const x = estoque().porKit.get(k.id); const pc = k.quantidade ? Math.min(100, Math.round((x.usados / k.quantidade) * 100)) : 100; return '<div class="bd-kit-estoque' + (x.sobram < 0 ? " neg" : "") + '"><div><b>' + int(k.quantidade) + '</b><small>temos</small></div><div><b>' + int(x.usados) + '</b><small>na lista</small></div><div><b>' + int(Math.abs(x.sobram)) + "</b><small>" + (x.sobram < 0 ? "faltam" : "sobram") + '</small></div><i><em style="width:' + pc + '%"></em></i></div>'; })() : '<p class="bd-ajuda alerta">Informe quantos você tem deste kit.</p>')
          + '<div class="bd-kit-num"><b>' + ps.length + "</b> " + (ps.length === 1 ? "pessoa" : "pessoas") + " · <b>" + ps.reduce((s, p) => s + p.quantidade, 0) + "</b> " + (ps.reduce((s, p) => s + p.quantidade, 0) === 1 ? "brinde" : "brindes") + "</div>"
          + (ps.length ? '<div class="bd-kit-quem"><div class="bd-kit-quem-tit">Com quem está</div><ul>' + [...ps].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((p) => '<li><button type="button" class="bd-kit-quem-p" data-kit-quem="' + p.id + '" title="' + esc(catNome(p.categoria)) + '">' + avatar(p.nome, p.categoria, "pequeno") + "<span>" + esc(p.nome) + "</span>" + (p.quantidade > 1 ? "<em>× " + int(p.quantidade) + "</em>" : "") + "</button></li>").join("") + "</ul></div>" : '<p class="bd-mudo">Ninguém com este brinde ainda.</p>')
          + (S.pode ? '<div class="bd-kit-acoes"><button type="button" class="bd-btn mini" data-editar-kit="' + k.id + '">Editar</button>' + (!ps.length ? '<button type="button" class="bd-btn mini perigo-texto" data-excluir-kit="' + k.id + '">Excluir</button>' : "") + "</div>" : "") + "</div></article>";
      }).join("") || '<div class="bd-vazio grande"><p>Nenhum kit cadastrado nesta campanha.</p>' + (S.pode ? '<button type="button" class="bd-btn primario" data-acao="novo-kit">+ Cadastrar o primeiro kit</button>' : "") + "</div>") + "</div>";
  }
  function dialogoKit(k) {
    const fotos = [...(k?.fotos || [])]; const novos = [];
    const pintarFotos = (corpo) => { corpo.querySelector("#bdKitFotos").innerHTML = fotos.map((f, i) => '<span class="bd-kit-foto"><img src="' + esc(urlDe(f.path)) + '" alt=""><button type="button" data-tirar-foto="' + i + '" aria-label="Tirar foto">×</button></span>').join("") + novos.map((f, i) => '<span class="bd-kit-foto novo"><img src="' + esc(f.url) + '" alt=""><button type="button" data-tirar-novo="' + i + '" aria-label="Tirar foto">×</button></span>').join("") + '<label class="bd-kit-foto add"><span>+ Fotos</span><input type="file" accept="image/*" multiple id="bdKitArq" hidden></label>'; };
    dialogo(k ? "Editar kit" : "Novo kit",
      '<div class="bd-campos"><label>Nome do kit<input type="text" id="bdKitNome" value="' + esc(k?.nome) + '" placeholder="Ex.: Caixa estampa guirlanda"></label><label>Quantos temos<input type="number" id="bdKitQtd" min="0" value="' + (k?.quantidade ?? "") + '" placeholder="Ex.: 40"></label><label class="larga">O que vem no kit<textarea id="bdKitDesc" rows="3" placeholder="Ex.: necessaire, vela aromática e cartão">' + esc(k?.descricao) + '</textarea></label></div><h5 class="bd-sub">Fotos do kit</h5><div class="bd-kit-fotos" id="bdKitFotos"></div>',
      [{ rotulo: "Cancelar", acao: fecharDialogo }, { rotulo: "Salvar kit", classe: "primario", acao: async () => {
        const nome = $("bdKitNome").value.trim(); if (!nome) return erroDialogo("Dê um nome ao kit.");
        const enviados = []; for (const n of novos) enviados.push({ path: await subirFoto(n.arquivo, "kits") });
        const qtd = $("bdKitQtd").value.trim();
        if (qtd === "" || Number(qtd) < 0) return erroDialogo("Informe quantos você tem deste kit.");
        const reg = { nome, descricao: $("bdKitDesc").value.trim() || null, quantidade: Math.round(Number(qtd)), fotos: [...fotos, ...enviados] };
        if (k) { const tiradas = (k.fotos || []).filter((f) => !fotos.includes(f)).map((f) => f.path); await q(S.sb.from("brindes_kits").update(reg).eq("id", k.id)); if (tiradas.length) S.sb.storage.from("brindes").remove(tiradas).catch(() => {}); }
        else await q(S.sb.from("brindes_kits").insert({ ...reg, empresa_id: S.emp, campanha_id: S.camp.id, ordem: S.kits.length + 1 }));
        fecharDialogo(); await carregar();
      } }],
      (corpo) => {
        pintarFotos(corpo);
        corpo.addEventListener("change", (e) => { if (e.target.id !== "bdKitArq") return; [...e.target.files].forEach((a) => { if (/^image\//.test(a.type)) novos.push({ arquivo: a, url: URL.createObjectURL(a) }); }); pintarFotos(corpo); });
        corpo.addEventListener("click", (e) => { const t = e.target.closest("[data-tirar-foto]"); if (t) { fotos.splice(Number(t.dataset.tirarFoto), 1); pintarFotos(corpo); } const n = e.target.closest("[data-tirar-novo]"); if (n) { novos.splice(Number(n.dataset.tirarNovo), 1); pintarFotos(corpo); } });
      }, "min(640px,94vw)");
  }
  function dialogoDistribuir() {
    const opc = (sel) => '<option value="">Não mexer</option>' + S.kits.map((k) => '<option value="' + k.id + '"' + (sel === k.id ? " selected" : "") + ">" + esc(k.nome) + "</option>").join("");
    const lista = S.pessoas.filter((p) => p.status === "lista");
    dialogo("Distribuir kits",
      '<p class="bd-ajuda">Escolha o kit de cada grupo de uma vez. Depois dá para trocar pessoa por pessoa na lista.</p><div class="bd-dist">'
      + '<div class="bd-dist-linha"><span><b>Decoradores</b> até a posição <input type="number" id="bdDistPos" min="0" value="10"> do ranking</span><select id="bdDistTopo">' + opc(S.kits[0]?.id) + "</select></div>"
      + '<div class="bd-dist-linha"><span><b>Demais decoradores</b></span><select id="bdDistResto">' + opc(S.kits[1]?.id || S.kits[0]?.id) + "</select></div>"
      + CATS.filter(([c]) => c !== "decorador" && lista.some((p) => p.categoria === c)).map(([c, r]) => '<div class="bd-dist-linha"><span><b>' + r + "</b> <small>(" + lista.filter((p) => p.categoria === c).length + ')</small></span><select data-dist-cat="' + c + '">' + opc("") + "</select></div>").join("")
      + '</div><label class="bd-check"><input type="checkbox" id="bdDistTrocar"> Trocar também quem já tem kit</label>',
      [{ rotulo: "Cancelar", acao: fecharDialogo }, { rotulo: "Aplicar", classe: "primario", acao: async () => {
        const trocar = $("bdDistTrocar").checked; const pos = Number($("bdDistPos").value) || 0; const rank = new Map(S.ranking.map((g) => [g.chave, g.posLiq]));
        const mud = [];
        for (const p of lista) {
          if (p.kit_id && !trocar) continue;
          let kit = "";
          if (p.categoria === "decorador") { const n = p.ranking_chave ? rank.get(p.ranking_chave) : null; kit = n && n <= pos ? $("bdDistTopo").value : $("bdDistResto").value; }
          else kit = $("bdDialogCorpo").querySelector('[data-dist-cat="' + p.categoria + '"]')?.value || "";
          if (kit && kit !== p.kit_id) mud.push([p.id, kit]);
        }
        for (const [id, kit] of mud) await q(S.sb.from("brindes_pessoas").update({ kit_id: kit }).eq("id", id));
        fecharDialogo(); await carregar(); avisar(mud.length + " pessoas com o kit definido.", "ok");
      } }], null, "min(620px,94vw)");
  }

  /* ---------- Link de endereços ---------- */
  const linkPublico = () => S.camp.link_curto
    ? (/\.vercel\.app$/.test(location.hostname) ? location.origin : "https://sistema-chiavari.vercel.app") + "/b/" + S.camp.link_curto
    : new URL("endereco.html?c=" + S.camp.link_slug, location.href).href;
  function mensagemPadrao() {
    return "Olá! Aqui é a Chiavari. 🎁\n\nNeste fim de ano queremos agradecer pela parceria com um presente especial. Para a entrega chegar certinho, você pode confirmar seu endereço neste link? Leva menos de um minuto:\n\n" + linkPublico() + "\n\nObrigada! 💛";
  }
  function pontuar(r, p) {
    const tr = chave(r.nome + " " + (r.empresa_nome || "")).split(" ").filter((w) => w.length > 2);
    const tp = chave(p.nome + " " + (p.empresa_nome || "")).split(" ").filter((w) => w.length > 2);
    let s = tr.filter((w) => tp.includes(w)).length;
    const d = (x) => String(x || "").replace(/\D/g, "").slice(-8);
    if (d(r.telefone) && d(r.telefone) === d(p.telefone)) s += 3;
    return s;
  }
  function sugestoes(r) {
    const cand = S.pessoas.filter((p) => p.status === "lista").map((p) => ({ tipo: "pessoa", p, s: pontuar(r, p) }));
    S.ranking.filter((g) => !pessoaDoRanking(g.chave)).forEach((g) => cand.push({ tipo: "ranking", g, s: pontuar(r, { nome: g.nome }) }));
    S.todas.filter((p) => p.campanha_id !== S.camp.id).forEach((p) => { const s = pontuar(r, p); if (s >= 3 && !cand.some((c) => c.tipo === "pessoa" && chave(c.p.nome) === chave(p.nome))) cand.push({ tipo: "anterior", p, s: s - 0.5 }); });
    return cand.filter((c) => c.s >= 1).sort((a, b) => b.s - a.s).slice(0, 3);
  }
  // Quem já tem endereço e recebe mais de uma caixa: a resposta pode trocar o endereço ou virar outro endereço (10/12/2026).
  function perguntarComoUsar(r, p) {
    return new Promise((res) => {
      const vazio = (p.extras || []).find((x) => !x.endereco);
      const podeOutro = !!vazio || (p.qtdEnt || 1) >= 2;
      const endR = [r.endereco, r.numero, r.complemento].filter(Boolean).join(", ");
      dialogo("Como usar este endereço?",
        '<p class="bd-ajuda"><b>' + esc(p.nome) + "</b> já tem endereço: " + esc(endCurto(p)) + ".</p><p class=\"bd-ajuda\">Endereço recebido: <b>" + esc(endR) + "</b>" + (r.nome ? " (enviado por " + esc(r.nome) + ")" : "") + ".</p>"
        + (podeOutro ? "" : '<p class="bd-ajuda">' + esc(p.nome) + " recebe " + p.quantidade + (p.quantidade === 1 ? " caixa" : " caixas") + ": para usar como outro endereço, aumente a quantidade na aba Candidatos.</p>"),
        [{ rotulo: "Cancelar", acao: () => { fecharDialogo(); res(null); } },
         { rotulo: "Trocar o endereço", acao: () => { fecharDialogo(); res({ modo: "trocar" }); } },
         ...(podeOutro ? [{ rotulo: "Usar como outro endereço", classe: "primario", acao: () => { fecharDialogo(); res({ modo: "outro", alvo: vazio || null }); } }] : [])], null, "min(560px,94vw)");
    });
  }
  async function vincularResposta(r, p) {
    // Já tem endereço: sempre pergunta (antes, sem caixa livre, o endereço era trocado sem aviso).
    if (p.endereco && !p.principal_id) {
      const esc0 = await perguntarComoUsar(r, p); if (!esc0) return;
      if (esc0.modo === "outro") {
        const alvo = esc0.alvo || await q(S.sb.from("brindes_pessoas").insert({ empresa_id: S.emp, campanha_id: S.camp.id, principal_id: p.id, nome: p.nome, categoria: p.categoria, quantidade: 1, origem: "manual", incluido_motivo: "Outro endereço de " + p.nome + " (pelo link)" }).select().single());
        p = alvo;
      }
    }
    const up = { endereco: r.endereco, numero: r.numero, complemento: r.complemento, bairro: r.bairro, cidade: r.cidade, uf: r.uf, cep: r.cep, lat: r.lat, lng: r.lng, place_id: r.place_id, referencia: r.referencia, ausencia: r.ausencia, endereco_origem: "link", endereco_confirmado: true, telefone: r.telefone || p.telefone, cpf: r.cpf || p.cpf || null, email: r.email || p.email || null };
    if (r.observacoes) up.observacoes = [p.observacoes, "Pelo link: " + r.observacoes].filter(Boolean).join("\n");
    if (!p.empresa_nome && r.empresa_nome) up.empresa_nome = r.empresa_nome;
    await q(S.sb.from("brindes_pessoas").update(up).eq("id", p.id));
    await q(S.sb.from("brindes_respostas").update({ status: "vinculada", pessoa_id: p.id, tratada_em: new Date().toISOString(), tratada_por: S.quem }).eq("id", r.id));
    await carregar(); avisar("Endereço de " + p.nome + " atualizado pelo link.", "ok");
  }
  function pintarLink() { descartarGuardadas(); pintarLink0(); abaNaTela = S.aba; geracaoNaTela = geracao; }
  function pintarLink0() {
    const aberto = S.camp.link_ativo && !S.camp.encerrada && (!S.camp.link_prazo || S.camp.link_prazo >= new Date().toISOString().slice(0, 10));
    const contagem = { nova: 0, vinculada: 0, descartada: 0 }; S.respostas.forEach((r) => contagem[r.status]++);
    const lista = S.respostas.filter((r) => r.status === S.respAba);
    const colunas = ["Nome", "Telefone", "E-mail", "Endereço", "Na ausência, entregar para", "Recebido em", "Situação / ações"];
    const linha = (r) => {
      const sug = r.status === "nova" ? sugestoes(r) : [];
      const p = r.pessoa_id ? (S.todas.find((x) => x.id === r.pessoa_id) || porId(r.pessoa_id)) : null;
      let coluna = 1;
      const celula = (valor, referencia) => '<td data-coluna="' + colunas[coluna++] + '">' + esc(valor || '—')
        + (referencia ? '<small class="bd-resp-referencia">Referência: ' + esc(referencia) + '</small>' : '') + '</td>';
      const cpf = String(r.cpf || '').replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
      return '<tr' + (r.status === "nova" ? ' class="bd-resp-com-sug"' : '') + '><td data-coluna="Nome">' + esc(r.nome || '—')
        + (cpf ? '<small class="bd-resp-cpf">CPF: ' + esc(cpf) + '</small>' : '') + '</td>'
        + celula(fone(r.telefone)) + celula(r.email)
        + celula([r.endereco, r.numero, r.complemento, r.bairro, r.cidade, r.uf, r.cep].filter(Boolean).join(', '), r.referencia)
        + celula(r.ausencia)
        + '<td data-coluna="Recebido em"><time>' + dataHora(r.created_at) + '</time></td><td data-coluna="Situação / ações">'
        + (r.status === "nova" ? '<p class="bd-resp-status nova">Aguardando ligar à lista</p></td></tr><tr class="bd-resp-sug-linha"><td colspan="7"><div class="bd-resp-sug"><h5>' + (sug.length ? "Parece ser" : "Não encontramos ninguém parecido na lista") + "</h5>"
          + sug.map((c) => { const nome = c.p?.nome || c.g.nome; const sub = c.tipo === "pessoa" ? catNome(c.p.categoria) + " · na lista" : c.tipo === "ranking" ? "No ranking (" + c.g.posLiq + "º) · ainda fora da lista" : "Recebeu em anos anteriores · fora da lista"; return '<button type="button" class="bd-sug-item" data-vincular="' + r.id + '" data-tipo="' + c.tipo + '" data-alvo="' + esc(c.p?.id || c.g.chave) + '"' + (S.pode ? "" : " disabled") + ">" + avatar(nome, c.p?.categoria || "decorador") + "<span><b>" + esc(nome) + "</b><small>" + sub + '</small></span><em>É esta pessoa</em></button>'; }).join("")
          + (S.pode ? '<div class="bd-resp-acoes"><button type="button" class="bd-btn mini" data-outra="' + r.id + '">Escolher outra pessoa…</button><button type="button" class="bd-btn mini" data-nova-da-resp="' + r.id + '">Incluir como nova pessoa</button><button type="button" class="bd-btn mini perigo-texto" data-descartar="' + r.id + '">Descartar</button></div>' : "") + "</div>"
          : '<p class="bd-resp-status ' + r.status + '">' + (r.status === "vinculada" ? "Ligada a <button type=\"button\" class=\"bd-link\" data-abrir-pessoa=\"" + (p?.id || "") + '">' + esc(p?.nome || "—") + "</button>" : "Descartada") + (r.tratada_por ? " · " + esc(r.tratada_por) : "") + (r.status === "descartada" && S.pode ? ' <button type="button" class="bd-link" data-reabrir="' + r.id + '">Voltar para novas</button>' : "") + "</p>")
        + "</td></tr>";
    };
    $("bdConteudo").innerHTML = '<div class="bd-link-grade"><div class="bd-cartao bd-link-card"><div class="bd-link-topo"><span class="bd-link-ic" aria-hidden="true">🔗</span><div><h3>Link para confirmar o endereço</h3></div></div>'
      + '<div class="bd-link-url"><input type="text" readonly value="' + esc(linkPublico()) + '" id="bdLinkUrl"><button type="button" class="bd-btn secundario" data-copiar="link">Copiar link</button><a class="bd-btn secundario" href="' + esc(linkPublico()) + '" target="_blank" rel="noopener">Abrir</a></div>'
      + '<p class="bd-link-estado ' + (aberto ? "ok" : "fechado") + '">' + (aberto ? "● Recebendo respostas" : "● Fechado para respostas") + (S.camp.link_prazo ? " · até " + dataBr(S.camp.link_prazo) : "") + "</p>"
      + (S.pode ? '<div class="bd-campos"><label class="bd-check larga"><input type="checkbox" id="bdLinkAtivo"' + (S.camp.link_ativo ? " checked" : "") + '> Link recebendo respostas</label><label>Prazo para responder <small>(opcional)</small><input type="date" id="bdLinkPrazo" value="' + esc(S.camp.link_prazo || "") + '"></label><label class="larga">Recado no topo da página<textarea id="bdLinkMsg" rows="3">' + esc(S.camp.link_mensagem || "") + '</textarea></label></div><button type="button" class="bd-btn primario" data-acao="salvar-link">Salvar</button>' : "")
      + "</div>"
      + '<div class="bd-respostas"><div class="bd-seg grande" role="group" aria-label="Respostas">' + [["nova", "Aguardando"], ["vinculada", "Ligadas à lista"], ["descartada", "Descartadas"]].map(([k, r]) => '<button type="button" data-resp-aba="' + k + '" aria-pressed="' + (S.respAba === k) + '">' + r + " <b>" + contagem[k] + "</b></button>").join("") + "</div>"
      + (lista.length ? '<div class="bd-cartao bd-tabela-wrap bd-respostas-wrap"><table class="bd-tabela bd-respostas-tabela" aria-label="Respostas de endereços"><colgroup>'
        + [15, 12, 15, 29, 12, 8, 9].map((largura) => '<col style="width:' + largura + '%">').join('') + '</colgroup><thead><tr>'
        + colunas.map((titulo) => '<th scope="col">' + titulo + '</th>').join('')
        + '</tr></thead><tbody>' + lista.map(linha).join('') + '</tbody></table></div>' : '<div class="bd-vazio"><p>' + (S.respAba === "nova" ? "Nenhuma resposta aguardando." : "Nada por aqui.") + "</p></div>") + "</div></div>";
  }
  function dialogoEscolherPessoa(r) {
    const lista = S.pessoas.filter((p) => p.status === "lista");
    dialogo("Ligar a resposta de " + r.nome,
      '<input type="search" class="bd-busca" id="bdEscBusca" placeholder="Pesquisar na lista" autocomplete="off"><ul class="bd-escolha" id="bdEscLista"></ul>',
      [{ rotulo: "Cancelar", acao: fecharDialogo }],
      (corpo) => {
        const pintarL = () => { const b = chave(corpo.querySelector("#bdEscBusca").value); corpo.querySelector("#bdEscLista").innerHTML = lista.filter((p) => !b || chave(p.nome + " " + (p.empresa_nome || "")).includes(b)).slice(0, 60).map((p) => '<li><button type="button" data-escolhida="' + p.id + '">' + avatar(p.nome, p.categoria) + "<span><b>" + esc(p.nome) + "</b><small>" + catNome(p.categoria) + (p.endereco ? " · já tem endereço" : " · sem endereço") + "</small></span></button></li>").join(""); };
        corpo.querySelector("#bdEscBusca").addEventListener("input", pintarL); pintarL();
        corpo.querySelector("#bdEscLista").addEventListener("click", async (e) => { const b = e.target.closest("[data-escolhida]"); if (!b) return; try { await vincularResposta(r, S.pessoas.find((p) => p.id === b.dataset.escolhida)); fecharDialogo(); } catch (err) { erroDialogo(err.message); } });
      }, "min(560px,94vw)");
  }
  function dialogoNovaDaResposta(r) {
    dialogo("Incluir " + r.nome + " na lista", camposPessoaHtml({ nome: r.nome, empresa_nome: r.empresa_nome, telefone: r.telefone, categoria: "decorador" }) + '<label class="bd-campo-solto">Por que incluir? <small>(opcional)</small><textarea name="motivo" rows="2"></textarea></label>',
      [{ rotulo: "Cancelar", acao: fecharDialogo }, { rotulo: "Incluir e usar o endereço", classe: "primario", acao: async () => {
        const f = $("bdDialogCorpo"); const v = (n) => f.querySelector('[name="' + n + '"]').value.trim();
        const novo = await q(S.sb.from("brindes_pessoas").insert({ empresa_id: S.emp, campanha_id: S.camp.id, nome: v("nome"), categoria: v("categoria"), empresa_nome: v("empresa_nome") || null, telefone: v("telefone").replace(/\D/g, "") || null, quantidade: Number(v("quantidade")) || 1, origem: "manual", incluido_motivo: v("motivo") || "Respondeu o link de endereços" }).select().single());
        await vincularResposta(r, novo); fecharDialogo();
      } }], null, "min(640px,94vw)");
  }

  /* ---------- Entregas ---------- */
  function distancia(a, b) { const R = 6371, dLat = ((b.lat - a.lat) * Math.PI) / 180, dLng = ((b.lng - a.lng) * Math.PI) / 180; const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }
  function ordenarCaminho(paradas) {
    const resto = paradas.filter((p) => p.lat != null); const sem = paradas.filter((p) => p.lat == null); const res = []; let atual = GALPAO;
    while (resto.length) { let mi = 0, md = Infinity; resto.forEach((p, i) => { const d = distancia(atual, p); if (d < md) { md = d; mi = i; } }); const [p] = resto.splice(mi, 1); res.push(p); atual = p; }
    return [...res, ...sem];
  }
  function kmRota(paradas) { let km = 0, a = GALPAO; paradas.filter((p) => p.lat != null).forEach((p) => { km += distancia(a, p); a = p; }); return km; }
  function linksMaps(paradas) {
    const pts = paradas.filter((p) => p.lat != null).map((p) => p.lat + "," + p.lng); const links = []; let origem = GALPAO.lat + "," + GALPAO.lng;
    for (let i = 0; i < pts.length; i += 10) { const parte = pts.slice(i, i + 10); const dest = parte.pop(); const u = new URL("https://www.google.com/maps/dir/"); u.searchParams.set("api", "1"); u.searchParams.set("origin", origem); u.searchParams.set("destination", dest); if (parte.length) u.searchParams.set("waypoints", parte.join("|")); u.searchParams.set("travelmode", "driving"); links.push(u.href); origem = dest; }
    return links;
  }
  // Posição ao vivo do entregador (o celular manda enquanto a rota está aberta no sistema; brindes_app_posicao).
  const AO_VIVO_MIN = 15;
  function minutosDesde(d) { return d ? Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000)) : null; }
  function vistoTexto(r) { const m = minutosDesde(r.pos_em); if (m == null) return ""; if (m < 1) return "agora"; if (m < 60) return "há " + m + " min"; if (m < 1440) return "há " + Math.round(m / 60) + " h"; return "em " + dataBr(r.pos_em); }
  const temEntregador = (r) => !!(r.entregador_nome || r.entregador_id);
  function vistoHtml(r) { if (!r.pos_em || !temEntregador(r)) return ""; const vivo = minutosDesde(r.pos_em) <= AO_VIVO_MIN; return ' · <span class="bd-visto' + (vivo ? " vivo" : "") + '" data-visto-rota="' + r.id + '">' + (vivo ? "Ao vivo · " : "Última posição ") + vistoTexto(r) + "</span>"; }
  const paradasDe = (rid) => S.destinos.filter((p) => p.rota_id === rid && p.status === "lista").sort((a, b) => (a.rota_ordem ?? 999) - (b.rota_ordem ?? 999) || a.nome.localeCompare(b.nome));
  function pintarEntregas() { descartarGuardadas(); pintarEntregas0(); abaNaTela = S.aba; geracaoNaTela = geracao; }
  function pintarEntregas0() {
    const lista = S.destinos.filter((p) => p.status === "lista");
    const prontos = lista.filter((p) => !p.rota_id && p.lat != null && p.entrega_status !== "entregue");
    const semLoc = lista.filter((p) => !p.rota_id && p.endereco && p.lat == null);
    const semEnd = lista.filter((p) => !p.endereco);
    const n = (st) => lista.filter((p) => p.entrega_status === st).length;
    const porCidade = new Map(); prontos.forEach((p) => { const c = p.cidade || "Sem cidade"; porCidade.set(c, [...(porCidade.get(c) || []), p]); });
    const cor = { pendente: "#9aa3ad", em_rota: "#2a78d6", entregue: "#1f9d63", nao_entregue: "#d24a43" };
    const abaEnt = S.abaEnt === "rotas" ? "rotas" : "prontos";
    const rotasHtml = S.rotas.map((r) => {
        const ps = paradasDe(r.id); const ent = ps.filter((p) => p.entrega_status === "entregue").length; const aberta = S.rotaAberta === r.id;
        return '<article class="bd-cartao bd-rota' + (aberta ? " aberta" : "") + '"><header data-abrir-rota="' + r.id + '"><div class="bd-rota-data"><small>rota</small><b>' + (S.rotas.indexOf(r) + 1) + '</b></div><div class="bd-rota-tit"><h4>' + esc(r.nome) + "</h4><p>" + (r.entregador_nome ? avatar(r.entregador_nome, "outro", "pequeno") + esc(r.entregador_nome) + (r.entregador_telefone ? ' · <a href="https://wa.me/55' + esc(String(r.entregador_telefone).replace(/^55/, "")) + '" target="_blank" rel="noopener">' + esc(fone(r.entregador_telefone)) + "</a>" : "") : '<span class="alerta">QR ainda não lido</span>') + vistoHtml(r) +  " · " + ps.length + (ps.length === 1 ? " parada · " : " paradas · ") + Math.round(kmRota(ps)) + ' km</p></div><div class="bd-rota-prog"><b>' + ent + "/" + ps.length + '</b><i><em style="width:' + (ps.length ? (ent / ps.length) * 100 : 0) + '%"></em></i></div><span class="bd-seta" aria-hidden="true">⌄</span></header>'
          + (aberta ? '<div class="bd-rota-corpo"><div class="bd-rota-acoes">' + (S.podeRot && !r.entregador_id && !r.entregador_nome ? '<button type="button" class="bd-btn mini" data-ordenar-rota="' + r.id + '">Ordenar pelo menor caminho</button>' : "") + '<button type="button" class="bd-btn mini primario" data-qr-rota="' + r.id + '">QR Code da rota</button><button type="button" class="bd-btn mini" data-imprimir-rota="' + r.id + '">Imprimir roteiro</button>' + (S.podeRot ? '<button type="button" class="bd-btn mini" data-editar-rota="' + r.id + '">Editar</button><button type="button" class="bd-btn mini perigo-texto" data-excluir-rota="' + r.id + '">Excluir rota</button>' : "") + "</div>"
            + (r.observacoes ? '<p class="bd-ajuda">' + esc(r.observacoes) + "</p>" : "")
            + '<ol class="bd-paradas">' + ps.map((p, i) => { const [sc, tc] = ENTREGA[p.entrega_status]; const k = S.kits.find((x) => x.id === p.kit_id); return '<li class="' + p.entrega_status + '"><span class="bd-parada-n">' + (i + 1) + '</span><div class="bd-parada-txt" data-abrir-pessoa="' + p.id + '"><b>' + esc(p.nome) + (p.qtdEnt > 1 ? " <small>× " + p.qtdEnt + "</small>" : "") + "</b><small>" + esc(endCurto(p)) + "</small><small>" + esc(k?.nome || "Sem kit") + (p.ausencia ? " · ausência: " + esc(p.ausencia) : "") + "</small></div><span class=\"bd-pill " + sc + '">' + tc + "</span>" + (p.foto_path && urlDe(p.foto_path) ? '<button type="button" class="bd-miniatura" data-ver-foto="' + p.id + '"><img src="' + esc(urlDe(p.foto_path)) + '" alt=""></button>' : "<span></span>") + (S.podeRot ? '<span class="bd-parada-mov"><button type="button" data-mover="' + p.id + '" data-dir="-1" aria-label="Subir"' + (i ? "" : " disabled") + '>↑</button><button type="button" data-mover="' + p.id + '" data-dir="1" aria-label="Descer"' + (i < ps.length - 1 ? "" : " disabled") + '>↓</button><button type="button" data-tirar-rota="' + p.id + '" aria-label="Tirar da rota">×</button></span>' : "") + "</li>"; }).join("") + "</ol>" + (!ps.length ? '<p class="bd-vazio">Rota sem paradas. Em "Prontos para rota", marque pessoas e use "Pôr numa rota".</p>' : "") + "</div>" : "")
          + "</article>";
      }).join("");
    $("bdConteudo").innerHTML =
      ''
      + '<div class="bd-ent-grade"><aside class="bd-cartao bd-ent-fila" data-aba-ent="' + abaEnt + '"><div class="bd-ent-abas" role="tablist">'
      + [["prontos", "Prontos para rota", prontos.length], ["rotas", "Rotas", S.rotas.length]].map(([k, r, n0]) => '<button type="button" role="tab" data-aba-ent-btn="' + k + '" aria-selected="' + (abaEnt === k) + '">' + r + " <small>" + n0 + "</small></button>").join("") + "</div>"
      + '<div class="bd-ent-painel" data-painel="prontos"' + (abaEnt === "prontos" ? "" : " hidden") + "><header><small>" + prontos.length + " com endereço do Google</small></header>"
      + (prontos.length ? '<div class="bd-ent-acoes-sel"><label class="bd-check"><input type="checkbox" id="bdSelTodos"> Marcar todos</label>' + (S.podeRot ? '<button type="button" class="bd-btn mini primario" data-acao="criar-rota" disabled id="bdCriarRota">Nova rota com os marcados</button>' + (S.rotas.length ? '<button type="button" class="bd-btn mini" data-acao="add-rota" disabled id="bdAddRota">Pôr numa rota…</button>' : "") : "") + "</div>" : "")
      + [...porCidade.entries()].sort((a, b) => b[1].length - a[1].length).map(([c, ps]) => '<div class="bd-ent-cidade"><h5><label class="bd-check"><input type="checkbox" data-sel-cidade="' + esc(c) + '"> ' + esc(c) + " <small>" + ps.length + "</small></label></h5>" + ps.map((p) => '<label class="bd-ent-item"><input type="checkbox" data-sel="' + p.id + '" data-cidade="' + esc(c) + '"><span><b>' + esc(p.nome) + "</b><small>" + esc([p.endereco, p.numero].filter(Boolean).join(", ") + (p.bairro ? " · " + p.bairro : "")) + "</small></span>" + (p.entrega_status === "nao_entregue" ? '<em class="bd-pill nao">Reagendar</em>' : "") + "</label>").join("") + "</div>").join("")
      + (!prontos.length ? '<p class="bd-vazio">Ninguém aguardando rota.</p>' : "")
      + (semLoc.length || semEnd.length ? '<div class="bd-aviso"><b>Ainda não podem entrar numa rota</b>' + (semEnd.length ? "<p>" + semEnd.length + " sem endereço · peça pelo link de endereços.</p>" : "") + (semLoc.length ? "<p>" + semLoc.length + " com endereço escrito à mão (sem localização do Google). Confirme o endereço pela busca do Google na pessoa.</p>" : "") + '<button type="button" class="bd-link" data-ir-semend>Ver na lista</button></div>' : "")
      + '</div><div class="bd-ent-painel" data-painel="rotas"' + (abaEnt === "rotas" ? "" : " hidden") + ">" + (rotasHtml || '<p class="bd-vazio">Nenhuma rota criada.</p>') + "</div>"
      + '</aside><div class="bd-ent-dir"><div class="bd-cartao bd-mapa-card"><div id="bdMapa" class="bd-mapa"></div><div class="bd-mapa-leg">' + [["pendente", "Aguardando"], ["em_rota", "Em rota"], ["entregue", "Entregue"], ["nao_entregue", "Não entregue"]].map(([s, r]) => '<span><i style="background:' + cor[s] + '"></i>' + r + "</span>").join("") + '<span><i class="galpao"></i>Galpão</span></div></div></div></div>';

    const atualizarSel = () => { const n0 = document.querySelectorAll("[data-sel]:checked").length; const b1 = $("bdCriarRota"), b2 = $("bdAddRota"); if (b1) { b1.disabled = !n0; b1.textContent = n0 ? "Nova rota com " + n0 : "Nova rota com os marcados"; } if (b2) b2.disabled = !n0; };
    $("bdConteudo").querySelectorAll("[data-sel],[data-sel-cidade],#bdSelTodos").forEach((i) => i.addEventListener("change", () => {
      if (i.id === "bdSelTodos") document.querySelectorAll("[data-sel],[data-sel-cidade]").forEach((x) => { x.checked = i.checked; });
      if (i.dataset.selCidade) document.querySelectorAll('[data-cidade="' + CSS.escape(i.dataset.selCidade) + '"]').forEach((x) => { x.checked = i.checked; });
      atualizarSel();
    }));
    ajustarAlturaMapa(); desenharMapa(lista, cor);
  }
  // O mapa ocupa todo o espaço que sobra até o fim da tela (mínimo 360px).
  function ajustarAlturaMapa() {
    const el = $("bdMapa"); if (!el) return;
    const leg = el.parentElement.querySelector(".bd-mapa-leg");
    // medidas da tela já com o zoom da página; a altura em CSS precisa ser dividida por ele
    const r = el.getBoundingClientRect(); const zoom = el.offsetHeight ? r.height / el.offsetHeight : 1;
    const livre = window.innerHeight - (r.top + window.scrollY) - (leg ? leg.getBoundingClientRect().height : 0) - 20 * zoom;
    el.style.height = Math.max(360, livre / zoom) + "px";
  }
  window.addEventListener("resize", () => { if (S.aba === "entregas") ajustarAlturaMapa(); });
  async function desenharMapa(lista, cor) {
    const el = $("bdMapa"); if (!el) return;
    try { await S.galpaoPronto; } catch (_) {}
    try { if (!window.google?.maps?.Map) await window.carregarGooglePlaces(); } catch (_) { el.innerHTML = '<p class="bd-vazio">Mapa indisponível.</p>'; return; }
    const g = window.google.maps;
    const mapa = new g.Map(el, { center: GALPAO, zoom: 9, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, styles: [{ featureType: "poi", stylers: [{ visibility: "off" }] }, { featureType: "transit", stylers: [{ visibility: "off" }] }] });
    S.mapa = mapa; S.trajeto = null; S.trajetoRota = null; const lim = new g.LatLngBounds(); lim.extend(GALPAO);
    new g.Marker({ position: GALPAO, map: mapa, title: "Galpão", icon: { path: g.SymbolPath.CIRCLE, scale: 8, fillColor: "#5a5a55", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 } });
    const info = new g.InfoWindow();
    const rotaFoco = S.rotaAberta ? paradasDe(S.rotaAberta) : null;
    lista.filter((p) => p.lat != null).forEach((p) => {
      const i = rotaFoco ? rotaFoco.indexOf(p) : -1; const foco = !rotaFoco || i >= 0;
      const m = new g.Marker({ position: { lat: p.lat, lng: p.lng }, map: mapa, title: p.nome, zIndex: foco ? 10 : 1, opacity: foco ? 1 : 0.35,
        label: i >= 0 ? { text: String(i + 1), color: "#fff", fontSize: "11px", fontWeight: "700" } : undefined,
        icon: { path: g.SymbolPath.CIRCLE, scale: i >= 0 ? 11 : 7, fillColor: cor[p.entrega_status], fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 } });
      m.addListener("click", () => { info.setContent('<div style="font:13px Inter,sans-serif"><b>' + esc(p.nome) + "</b><br>" + esc(endCurto(p)) + "<br><small>" + ENTREGA[p.entrega_status][1] + "</small></div>"); info.open(mapa, m); });
      if (foco) lim.extend({ lat: p.lat, lng: p.lng });
    });
    S.motoristas = new Map();
    S.rotas.filter((r) => r.pos_lat != null && temEntregador(r) && minutosDesde(r.pos_em) <= 720).forEach((r) => {
      const foco = !S.rotaAberta || S.rotaAberta === r.id;
      const m = new g.Marker({ position: { lat: r.pos_lat, lng: r.pos_lng }, map: mapa, zIndex: 50, opacity: foco ? 1 : 0.45, title: (r.entregador_nome || "Entregador") + " · " + r.nome, icon: iconeMotorista(g, minutosDesde(r.pos_em) <= AO_VIVO_MIN, r._rumo) });
      m.addListener("click", () => { info.setContent('<div style="font:13px Inter,sans-serif"><b>' + esc(r.entregador_nome || "Entregador") + "</b><br>" + esc(r.nome) + "<br><small>Posição " + vistoTexto(r) + "</small></div>"); info.open(mapa, m); });
      S.motoristas.set(r.id, m); if (foco && S.rotaAberta) lim.extend({ lat: r.pos_lat, lng: r.pos_lng });
    });
    mapa.fitBounds(lim, 40);
    if (S.rotaAberta) desenharTrajeto(g, mapa, S.rotaAberta);
    if (rotaFoco?.length) desenharCaminho(g, mapa, [GALPAO, ...rotaFoco.filter((p) => p.lat != null).map((p) => ({ lat: p.lat, lng: p.lng }))]);
  }
  // Carro visto de cima, virado para onde está andando (rumo em graus, 0 = norte). Cinza quando parado há mais de 15 min.
  function iconeMotorista(g, vivo, rumo) {
    const cor = vivo ? "#1f4fa3" : "#8a8f96", vidro = vivo ? "#bcd3f5" : "#d9dde2";
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56"><g transform="rotate(' + Math.round(rumo || 0) + ' 28 28)">'
      + (vivo ? '<circle cx="28" cy="28" r="26" fill="rgba(31,79,163,.16)"/>' : "")
      + '<rect x="18" y="9" width="20" height="38" rx="8" fill="' + cor + '" stroke="#fff" stroke-width="2.5"/>'
      + '<rect x="21" y="15" width="14" height="8" rx="3" fill="' + vidro + '"/><rect x="21" y="34" width="14" height="6" rx="2.5" fill="' + vidro + '"/>'
      + '<rect x="16" y="16" width="3" height="7" rx="1.5" fill="#1f2020"/><rect x="37" y="16" width="3" height="7" rx="1.5" fill="#1f2020"/>'
      + '<rect x="16" y="33" width="3" height="7" rx="1.5" fill="#1f2020"/><rect x="37" y="33" width="3" height="7" rx="1.5" fill="#1f2020"/>'
      + '<circle cx="23" cy="10.5" r="1.6" fill="#ffe08a"/><circle cx="33" cy="10.5" r="1.6" fill="#ffe08a"/></g></svg>';
    return { url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg), anchor: new g.Point(28, 28), scaledSize: new g.Size(56, 56) };
  }
  function rumoEntre(a, b) { const r = Math.PI / 180, y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r); return (Math.atan2(y, x) / r + 360) % 360; }
  // Desliza o carro da posição antiga até a nova (1,5 s), em vez de pular.
  function andarCarro(m, de, para) {
    if (!de || (de.lat === para.lat && de.lng === para.lng) || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { m.setPosition(para); return; }
    const t0 = performance.now(), dur = 1500; cancelAnimationFrame(m._anim);
    const passo = (t) => { const k = Math.min(1, (t - t0) / dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; m.setPosition({ lat: de.lat + (para.lat - de.lat) * e, lng: de.lng + (para.lng - de.lng) * e }); if (k < 1) m._anim = requestAnimationFrame(passo); };
    m._anim = requestAnimationFrame(passo);
  }
  // Caminho já feito pelo entregador (pontos gravados pelo celular), em laranja.
  async function desenharTrajeto(g, mapa, rid) {
    try {
      const { data } = await S.sb.from("brindes_rota_trajeto").select("lat,lng,em").eq("rota_id", rid).order("em").limit(5000);
      if (S.mapa !== mapa || !data?.length) return;
      { const r = S.rotas.find((y) => y.id === rid); const n0 = data.length; if (r && n0 >= 2) { r._rumo = rumoEntre(data[n0 - 2], data[n0 - 1]); S.motoristas?.get(rid)?.setIcon(iconeMotorista(g, minutosDesde(r.pos_em) <= AO_VIVO_MIN, r._rumo)); } }
      S.trajeto = new g.Polyline({ map: mapa, path: data.map((x) => ({ lat: x.lat, lng: x.lng })), strokeColor: "#eb6834", strokeOpacity: 0.9, strokeWeight: 4, zIndex: 40 });
      S.trajetoRota = rid;
    } catch (_) {}
  }
  // A cada 20 s com a aba Entregas aberta: move os entregadores no mapa e, se alguma entrega mudou, redesenha.
  async function atualizarAoVivo() {
    if (S.aba !== "entregas" || document.hidden || !S.camp || !S.destinos || !S.rotas || $("bdDialog")?.open) return;
    try {
      const [rotas, pes] = await Promise.all([
        q(S.sb.from("brindes_rotas").select("id,pos_lat,pos_lng,pos_em,entregador_id,entregador_nome,entregador_telefone").eq("campanha_id", S.camp.id)),
        q(S.sb.from("brindes_pessoas").select("id,entrega_status").eq("campanha_id", S.camp.id).eq("status", "lista")),
      ]);
      const mudou = pes.some((x) => { const p = S.destinos.find((d) => d.id === x.id); return p && p.entrega_status !== x.entrega_status; })
        || rotas.some((x) => { const r = S.rotas.find((y) => y.id === x.id); return r && (r.entregador_id !== x.entregador_id || r.entregador_nome !== x.entregador_nome); });
      if (mudou) { await carregar(); return; }
      const g = window.google?.maps;
      rotas.forEach((x) => {
        const r = S.rotas.find((y) => y.id === x.id); if (!r) return;
        const novo = x.pos_em && x.pos_em !== r.pos_em; const antes = r.pos_lat != null ? { lat: r.pos_lat, lng: r.pos_lng } : null;
        if (novo && antes && x.pos_lat != null && (Math.abs(antes.lat - x.pos_lat) > 1e-5 || Math.abs(antes.lng - x.pos_lng) > 1e-5)) r._rumo = rumoEntre(antes, { lat: x.pos_lat, lng: x.pos_lng });
        Object.assign(r, x);
        const sp = document.querySelector('[data-visto-rota="' + r.id + '"]'); if (sp) { sp.outerHTML = vistoHtml(r).replace(/^ · /, ""); }
        if (!g || !S.mapa || r.pos_lat == null) return;
        const m = S.motoristas?.get(r.id);
        if (m) { const p0 = m.getPosition(); andarCarro(m, p0 ? { lat: p0.lat(), lng: p0.lng() } : null, { lat: r.pos_lat, lng: r.pos_lng }); m.setIcon(iconeMotorista(g, minutosDesde(r.pos_em) <= AO_VIVO_MIN, r._rumo)); }
        else if (S.mapa && temEntregador(r) && minutosDesde(r.pos_em) <= 720) pintarEntregas();
        if (novo && S.trajeto && S.trajetoRota === r.id) S.trajeto.getPath().push(new g.LatLng(r.pos_lat, r.pos_lng));
      });
    } catch (_) {}
  }
  // Caminho pelas ruas (Google Directions), em trechos de até 25 pontos; se o Google recusar, cai na linha reta.
  async function desenharCaminho(g, mapa, pontos) {
    const linhaReta = () => new g.Polyline({ map: mapa, path: pontos, strokeColor: "#123f86", strokeOpacity: 0.6, strokeWeight: 3, icons: [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 1, scale: 3 }, offset: "0", repeat: "12px" }] });
    if (pontos.length < 2) return;
    const svc = new g.DirectionsService(); const trechos = [];
    for (let i = 0; i < pontos.length - 1; i += 24) trechos.push(pontos.slice(i, Math.min(i + 25, pontos.length)));
    try {
      for (const t of trechos) {
        const res = await svc.route({ origin: t[0], destination: t[t.length - 1], waypoints: t.slice(1, -1).map((p) => ({ location: p, stopover: true })), travelMode: g.TravelMode.DRIVING, optimizeWaypoints: false });
        if (S.mapa !== mapa) return;
        new g.DirectionsRenderer({ map: mapa, directions: res, suppressMarkers: true, preserveViewport: true, polylineOptions: { strokeColor: "#123f86", strokeOpacity: 0.8, strokeWeight: 5 } });
      }
    } catch (_) { if (S.mapa === mapa) linhaReta(); }
  }
  async function dialogoRota(r, ids) {
    dialogo(r ? "Editar rota" : "Nova rota",
      '<div class="bd-campos"><label class="larga">Nome da rota<input type="text" id="bdRotaNome" value="' + esc(r?.nome || "Rota " + (S.rotas.length + 1)) + '" placeholder="Ex.: Zona Sul do Rio"></label>'
      + '<label class="larga">Observações para o entregador<textarea id="bdRotaObs" rows="2">' + esc(r?.observacoes || "") + "</textarea></label></div>"
      + (ids?.length ? '<p class="bd-ajuda">' + ids.length + " paradas, já na ordem do menor caminho saindo do galpão.</p>" : "") + '<p class="bd-ajuda">Cada rota tem um QR Code. O entregador aponta a câmera do celular para ele e a rota abre no sistema, com o mapa e tudo o que precisa levar.</p>',
      [{ rotulo: "Cancelar", acao: fecharDialogo }, { rotulo: r ? "Salvar" : "Criar rota", classe: "primario", acao: async () => {
        const reg = { nome: $("bdRotaNome").value.trim() || "Rota", observacoes: $("bdRotaObs").value.trim() || null };
        let rid = r?.id;
        if (r) await q(S.sb.from("brindes_rotas").update(reg).eq("id", r.id));
        else rid = (await q(S.sb.from("brindes_rotas").insert({ ...reg, empresa_id: S.emp, campanha_id: S.camp.id }).select().single())).id;
        if (ids?.length) await porNaRota(rid, ids);
        S.rotaAberta = rid; S.abaEnt = "rotas"; fecharDialogo(); await carregar();
      } }], null, "min(560px,94vw)");
  }
  // QR Code da rota: o entregador lê no app e a rota passa a ser dele (brindes_app_assumir_rota).
  // O QR é um link: a câmera do celular abre a rota no sistema (com o mapa) e ela passa a ser de quem leu.
  const SITE = "https://sistema-chiavari.vercel.app/";
  // Entregador terceirizado, sem login: o link leva o token secreto da rota (rota.html?t=…). "Gerar novo link" troca o token.
  const qrRota = (r) => SITE + "Modulos/Comercial/Brindes/rota.html?t=" + r.link_token;
  function totalLevar(ps) { const m = new Map(); ps.forEach((p) => { const k = S.kits.find((x) => x.id === p.kit_id); const n = k?.nome || "Sem brinde"; m.set(n, (m.get(n) || 0) + (p.qtdEnt || 1)); }); return [...m.entries()]; }
  function dialogoQrRota(r) {
    const ps = paradasDe(r.id); const levar = totalLevar(ps);
    dialogo("QR Code · " + r.nome,
      '<div class="bd-qr-rota"><div class="bd-qr-img" id="bdQrRota"></div><div class="bd-qr-txt"><p class="bd-ajuda">O entregador aponta a câmera do celular para este código: abre a rota com o mapa, as paradas e o que levar, sem precisar de login. Ele informa o nome e o telefone e entrega com foto. Enquanto a rota estiver aberta no celular, a posição dele aparece aqui no mapa.</p><p class="bd-ajuda">Quem tiver este QR ou o link consegue abrir a rota. Se ele parar em mãos erradas, use <b>Gerar novo link</b>: o antigo para de funcionar.</p>'
      + "<h5>Levar</h5><ul>" + (levar.map(([n, q0]) => "<li><b>" + q0 + "×</b> " + esc(n) + "</li>").join("") || "<li>Nenhuma parada</li>") + "</ul><p class=\"bd-qr-ent\">" + (r.entregador_nome ? "Com " + esc(r.entregador_nome) : "Ainda ninguém leu este QR") + " · " + ps.length + (ps.length === 1 ? " parada" : " paradas") + "</p></div></div>",
      [{ rotulo: "Fechar", acao: fecharDialogo }, ...(S.podeRot ? [{ rotulo: "Gerar novo link", acao: async () => {
        if (!(await confirmar("O QR e o link atuais desta rota param de funcionar. Quem já estiver com a rota aberta vai precisar do QR novo.", "Gerar novo link", "Gerar novo link"))) return dialogoQrRota(r);
        const novo = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
        await q(S.sb.from("brindes_rotas").update({ link_token: novo }).eq("id", r.id)); r.link_token = novo; dialogoQrRota(r); avisar("Link novo gerado. Imprima o QR de novo.");
      } }] : []), { rotulo: "Copiar link", acao: async () => { try { await navigator.clipboard.writeText(qrRota(r)); avisar("Link copiado."); } catch (_) { avisar("Não foi possível copiar."); } } }, { rotulo: "Imprimir QR", classe: "primario", acao: () => imprimirQrRota(r, levar, ps.length) }],
      () => window.EasyLocQR?.render($("bdQrRota"), qrRota(r), 220), "min(620px,94vw)");
  }
  function imprimirQrRota(r, levar, n) {
    const img = $("bdQrRota")?.querySelector("img,canvas"); const src = img ? (img.tagName === "CANVAS" ? img.toDataURL() : img.src) : "";
    const w = window.open("", "_blank"); if (!w) return avisar("Libere a janela para imprimir.", "aviso");
    w.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>' + esc(r.nome) + '</title><style>body{font:14px Inter,Arial,sans-serif;color:#1f2020;margin:40px;text-align:center}h1{font:600 30px "Cormorant Garamond",Georgia,serif;margin:0 0 6px}p{color:#555;margin:0 0 18px}img{width:300px;height:300px}ul{list-style:none;padding:0;margin:18px auto;display:inline-block;text-align:left}li{margin:4px 0}@page{size:A4;margin:16mm}</style></head><body><h1>' + esc(r.nome) + "</h1><p>" + n + (n === 1 ? " parada" : " paradas") + " · aponte a câmera do celular para o código</p>" + (src ? '<img src="' + src + '" alt="">' : "") + "<ul>" + levar.map(([nm, q0]) => "<li><b>" + q0 + "×</b> " + esc(nm) + "</li>").join("") + "</ul>" + (r.observacoes ? "<p>" + esc(r.observacoes) + "</p>" : "") + "<script>window.onload=()=>{window.print()}<\/script></body></html>");
    w.document.close();
  }
  async function porNaRota(rid, ids) {
    const atuais = paradasDe(rid); const novas = S.destinos.filter((p) => ids.includes(p.id));
    const ordem = ordenarCaminho([...atuais, ...novas]);
    for (let i = 0; i < ordem.length; i++) await q(S.sb.from("brindes_pessoas").update({ rota_id: rid, rota_ordem: i + 1, ...(ordem[i].entrega_status === "nao_entregue" ? { entrega_status: "pendente" } : {}) }).eq("id", ordem[i].id));
  }
  // Roteiro em PDF (impressão): cabeçalho com a logo, QR Code da rota no começo e um cartão por parada.
  async function imprimirRota(r) {
    const w = window.open("", "_blank"); if (!w) return avisar("Libere as janelas do navegador para imprimir.");
    w.document.write("<p style=\"font:14px Inter,Arial,sans-serif;padding:40px\">Preparando o roteiro…</p>");
    const ps = paradasDe(r.id); const kits = new Map(S.kits.map((k) => [k.id, k]));
    let logo = ""; try { logo = JSON.parse(localStorage.getItem("easyloc_theme_" + S.emp) || "null")?.logo_url || ""; } catch (_) {}
    const empresa = window.__CONTEXT?.empresa_nome || sessionStorage.getItem("empresa_nome") || "";
    let qr = "";
    try { const tmp = document.createElement("div"); tmp.style.cssText = "position:fixed;left:-9999px;top:0"; document.body.appendChild(tmp); await window.EasyLocQR.render(tmp, qrRota(r), 360); const cv = tmp.querySelector("canvas"); qr = cv ? cv.toDataURL("image/png") : (tmp.querySelector("img")?.src || ""); tmp.remove(); } catch (_) {}
    const levar = totalLevar(ps); const totalBrindes = levar.reduce((a, x) => a + x[1], 0);
    const hoje = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
    const fotosKit = new Map(); await Promise.all(S.kits.map(async (k) => { const f = (k.fotos || [])[0]; const u = f && urlDe(f.path); if (u) fotosKit.set(k.id, u); }));
    const cards = ps.map((p, i) => {
      const k = kits.get(p.kit_id); const tel = fone(p.telefone);
      const l1 = [p.endereco, p.numero].filter(Boolean).join(", ") + (p.complemento ? " · " + p.complemento : ""); const l2 = [p.bairro, [p.cidade, p.uf].filter(Boolean).join(" - ")].filter(Boolean).join(", ");
      return '<tr><td class="n"><span>' + (i + 1) + "</span></td><td><b>" + esc(p.nome) + "</b>" + (tel ? "<small>" + esc(tel) + "</small>" : "") + "</td>"
        + '<td><div class="br">' + (fotosKit.get(p.kit_id) ? '<img src="' + esc(fotosKit.get(p.kit_id)) + '" alt="">' : "") + "<span><b>" + (p.qtdEnt > 1 ? p.qtdEnt + "× " : "") + esc(k?.nome || "Não definido") + "</b></span></div></td>"
        + "<td>" + esc(l1 || "Sem endereço") + (l2 ? "<small>" + esc(l2) + "</small>" : "") + "</td><td>" + esc(p.referencia || "—") + "</td><td>" + esc(p.ausencia || "—") + '</td><td class="ass"></td></tr>';
    }).join("");
    const css = '@page{size:A4;margin:0 0 12mm}*{box-sizing:border-box}body{margin:0;font:12px Inter,Arial,sans-serif;color:#1f2020;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
      + '.faixa{background:#5a5a55;color:#fff;padding:18px 14mm;display:flex;align-items:center;justify-content:space-between;gap:20px;border-bottom:2px solid #c9ad84}'
      + '.faixa img{height:46px;max-width:220px;object-fit:contain;filter:brightness(0) invert(1)}.faixa img.q{width:230px;height:64px;max-width:none;object-fit:cover;object-position:center 49%}.faixa .marca{font:600 22px "Cormorant Garamond",Georgia,serif;letter-spacing:.08em;text-transform:uppercase}'
      + '.faixa .dir{text-align:right}.faixa .dir small{display:block;font-size:9.5px;letter-spacing:.16em;text-transform:uppercase;color:#e7d8bf}.faixa .dir b{font:600 18px "Cormorant Garamond",Georgia,serif;letter-spacing:.06em}'
      + '.cab{display:grid;grid-template-columns:150px 1fr;gap:22px;align-items:center;margin:16px 14mm 14px;padding:16px;border:1px solid #e7e1d6;border-radius:14px;background:#fbf9f5}'
      + '.cab .qr{width:150px;height:150px;background:#fff;border-radius:10px;padding:8px;border:1px solid #e7e1d6}.cab .qr img{width:100%;height:100%}'
      + '.cab h1{margin:0;font:600 28px "Cormorant Garamond",Georgia,serif;letter-spacing:.03em}.cab .sub{margin:2px 0 10px;color:#6b6b6b}.cab .bipe{display:inline-block;margin-bottom:10px;padding:4px 10px;border-radius:999px;background:#123f86;color:#fff;font-size:10.5px;font-weight:600}'
      + '.levar{display:flex;flex-wrap:wrap;gap:6px}.levar span{padding:4px 10px;border-radius:999px;background:#fff;border:1px solid #e7e1d6;font-size:11.5px}.levar b{color:#9a7a4a}.obs{margin:10px 0 0;color:#4f4f4f;font-style:italic}'
      + '.lista{margin:0 14mm}.lista h2{margin:4px 0 10px;font:600 10.5px Inter,Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#9a7a4a}'
      + 'table{width:100%;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}th{padding:6px 6px;border-bottom:1.5px solid #5a5a55;font:600 8.5px Inter,Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#5a5a55;text-align:left}'
      + 'td{padding:6px 6px;border-bottom:1px solid #e6e2da;vertical-align:top;font-size:10.5px;line-height:1.3;word-wrap:break-word}tr{break-inside:avoid}td b{font-weight:600}td small{display:block;color:#6b6b6b;font-size:9.5px}'
      + 'td.n span{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#5a5a55;color:#fff;font:700 10px Inter,Arial,sans-serif}'
      + '.br{display:flex;align-items:center;gap:6px}.br img{width:26px;height:26px;border-radius:6px;object-fit:cover;flex:none}td.ass{border-left:1px dashed #d8d2c6}';
    w.document.open();
    w.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Roteiro · ' + esc(r.nome) + '</title><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Inter:wght@400;600&display=swap" rel="stylesheet"><style>' + css + "</style></head><body>"
      + '<header class="faixa">' + (logo ? '<img src="' + esc(logo) + '" alt="" onload="if(this.naturalWidth/this.naturalHeight<1.6)this.className=&quot;q&quot;">' : '<span class="marca">' + esc(empresa || "Brindes") + "</span>") + '<div class="dir"><small>Roteiro de entregas · brindes de fim de ano</small><b>' + esc(hoje) + "</b></div></header>"
      + '<section class="cab"><div class="qr">' + (qr ? '<img src="' + qr + '" alt="QR Code da rota">' : "") + '</div><div><span class="bipe">Leia este QR no app · Entregas de brindes</span><h1>' + esc(r.nome) + '</h1><p class="sub">' + ps.length + (ps.length === 1 ? " parada · " : " paradas · ") + totalBrindes + (totalBrindes === 1 ? " brinde" : " brindes") + (r.entregador_nome ? " · " + esc(r.entregador_nome) : "") + "</p>"
      + '<div class="levar">' + levar.map(([n, q0]) => "<span><b>" + q0 + "×</b> " + esc(n) + "</span>").join("") + "</div>" + (r.observacoes ? '<p class="obs">' + esc(r.observacoes) + "</p>" : "") + "</div></section>"
      + '<section class="lista"><h2>Paradas</h2>' + (cards ? '<table><colgroup><col style="width:26px"><col style="width:17%"><col style="width:17%"><col><col style="width:15%"><col style="width:13%"><col style="width:15%"></colgroup><thead><tr><th>#</th><th>Quem recebe</th><th>Brinde</th><th>Endereço</th><th>Ponto de referência</th><th>Na ausência</th><th>Recebido por</th></tr></thead><tbody>' + cards + "</tbody></table>" : "<p>Nenhuma parada.</p>") + "</section>"
      + "<script>window.onload=function(){setTimeout(function(){window.print()},400)}<\/script></body></html>");
    w.document.close();
  }

  /* ---------- Histórico ---------- */
  function pintarHistorico() { descartarGuardadas(); pintarHistorico0(); abaNaTela = S.aba; geracaoNaTela = geracao; }
  function pintarHistorico0() {
    const camps = S.campanhas.map((c) => { const ps = S.todas.filter((p) => p.campanha_id === c.id && p.status === "lista"); const ks = S.todosKits.filter((k) => k.campanha_id === c.id); return { c, ps, ks }; });
    const b = chave(S.buscaHist);
    const grupos = new Map();
    if (b.length >= 2) S.todas.filter((p) => chave(p.nome + " " + (p.empresa_nome || "")).includes(b)).forEach((p) => { const k = chave(p.nome); grupos.set(k, [...(grupos.get(k) || []), p]); });
    const fotos = S.pessoas.filter((p) => p.entrega_status === "entregue" && p.foto_path && urlDe(p.foto_path));
    $("bdConteudo").innerHTML = '<div class="bd-camps">' + camps.map(({ c, ps, ks }) => '<article class="bd-cartao bd-camp-card' + (c.id === S.camp.id ? " atual" : "") + '"><header><b class="bd-ano">' + c.ano + "</b><span>" + esc(c.nome) + "<small>" + (c.encerrada ? "Encerrada" : "Em andamento") + "</small></span></header>"
      + '<div class="bd-camp-kits">' + (ks.map((k) => '<button type="button" data-ver-kit="' + k.id + '" title="' + esc(k.nome) + '">' + ((k.fotos || [])[0] && urlDe(k.fotos[0].path) ? '<img src="' + esc(urlDe(k.fotos[0].path)) + '" alt="">' : "<span>🎁</span>") + "<small>" + esc(k.nome) + "</small></button>").join("") || '<p class="bd-mudo">Sem kits</p>') + "</div>"
      + '<dl class="bd-camp-num"><div><dt>Pessoas</dt><dd>' + ps.length + "</dd></div><div><dt>Brindes</dt><dd>" + ps.reduce((s, p) => s + p.quantidade, 0) + "</dd></div><div><dt>Entregues</dt><dd>" + ps.filter((p) => p.entrega_status === "entregue").length + "</dd></div></dl>"
      + '<footer>' + (c.id !== S.camp.id ? '<button type="button" class="bd-btn mini" data-campanha="' + c.id + '">Abrir campanha</button>' : '<span class="bd-pill ok">Aberta agora</span>') + (S.pode ? '<button type="button" class="bd-btn mini" data-encerrar="' + c.id + '">' + (c.encerrada ? "Reabrir" : "Encerrar") + "</button>" : "") + "</footer>" + (c.observacoes ? '<p class="bd-ajuda">' + esc(c.observacoes) + "</p>" : "") + "</article>").join("") + "</div>"
      + '<div class="bd-cartao bd-hist-busca"><h3>O que cada pessoa já recebeu</h3><input type="search" class="bd-busca" id="bdBuscaHist" placeholder="Pesquisar uma pessoa em todas as campanhas" value="' + esc(S.buscaHist) + '" autocomplete="off">'
      + (b.length >= 2 ? (grupos.size ? '<ul class="bd-hist-lista">' + [...grupos.values()].slice(0, 30).map((ps) => '<li><div class="bd-nome">' + avatar(ps[0].nome, ps[0].categoria) + "<span><b>" + esc(ps[0].nome) + "</b><small>" + catNome(ps[0].categoria) + "</small></span></div><div class=\"bd-hist-anos\">" + ps.sort((x, y) => (S.campanhas.find((c) => c.id === y.campanha_id)?.ano || 0) - (S.campanhas.find((c) => c.id === x.campanha_id)?.ano || 0)).map((p) => { const c = S.campanhas.find((x) => x.id === p.campanha_id); const k = S.todosKits.find((x) => x.id === p.kit_id); return '<button type="button" class="bd-hist-ano" data-abrir-pessoa="' + p.id + '"><b>' + (c?.ano || "") + "</b><span>" + esc(k?.nome || (p.status === "fora" ? "Retirado" : "Sem kit")) + "</span><small>" + (p.status === "fora" ? "fora da lista" : ENTREGA[p.entrega_status][1]) + "</small></button>"; }).join("") + "</div></li>").join("") + "</ul>" : '<p class="bd-vazio">Ninguém com esse nome.</p>') : '<p class="bd-ajuda">Digite pelo menos 2 letras.</p>') + "</div>"
      + '<div class="bd-cartao"><h3 class="bd-tit-sec">Fotos das entregas · ' + S.camp.ano + "</h3>" + (fotos.length ? '<div class="bd-galeria">' + fotos.map((p) => '<button type="button" data-ver-foto="' + p.id + '"><img src="' + esc(urlDe(p.foto_path)) + '" alt="' + esc(p.nome) + '"><span>' + esc(p.nome) + "</span></button>").join("") + "</div>" : '<p class="bd-vazio">As fotos aparecem aqui conforme as entregas são feitas.</p>') + "</div>";
    const bb = $("bdBuscaHist"); bb.addEventListener("input", () => { S.buscaHist = bb.value; const p0 = bb.selectionStart; pintarHistorico(); const n = $("bdBuscaHist"); n.focus(); n.setSelectionRange(p0, p0); });
  }
  function dialogoNovaCampanha() {
    const ano = Math.max(new Date().getFullYear(), ...S.campanhas.map((c) => c.ano + 1));
    dialogo("Nova campanha", '<div class="bd-campos"><label>Ano<input type="number" id="bdCampAno" value="' + ano + '"></label><label>Ranking calculado por<select id="bdCampFonte"><option value="sistema">Pedidos do sistema</option><option value="planilha">Planilha de faturamento importada</option></select></label><label class="larga">Nome<input type="text" id="bdCampNome" value="Brindes de fim de ano ' + ano + '"></label></div><p class="bd-ajuda">Os kits são de cada campanha. A lista começa vazia: inclua pelo ranking ou traga as pessoas do ano anterior.</p>',
      [{ rotulo: "Cancelar", acao: fecharDialogo }, { rotulo: "Criar campanha", classe: "primario", acao: async () => {
        const a = Number($("bdCampAno").value); if (!a) return erroDialogo("Informe o ano.");
        const c = await q(S.sb.from("brindes_campanhas").insert({ empresa_id: S.emp, ano: a, nome: $("bdCampNome").value.trim() || "Brindes de fim de ano " + a, fonte: $("bdCampFonte").value, link_mensagem: "Queremos agradecer pela parceria deste ano com um presente especial. Confirme abaixo o endereço de entrega." }).select().single());
        fecharDialogo(); await carregarCampanhas(); S.camp = S.campanhas.find((x) => x.id === c.id); await carregar();
      } }], null, "min(560px,94vw)");
  }

  /* ---------- Cliques ---------- */
  document.addEventListener("click", async (e) => {
    const t = e.target;
    const camp = t.closest("[data-campanha]"); if (camp) { S.camp = S.campanhas.find((c) => c.id === camp.dataset.campanha); S.rotaAberta = null; await carregar(); return; }
    const aba = t.closest(".bd-abas [data-aba]"); if (aba) { S.aba = aba.dataset.aba; history.replaceState(null, "", "?aba=" + S.aba); pintar(); return; }
    if (!t.closest("#bdConteudo,#bdCampanhas,.bd-vazio")) return;
    try {
      const ac = t.closest("[data-acao]")?.dataset.acao;
      if (ac === "nova-campanha") return dialogoNovaCampanha();
      if (ac === "incluir-primeiros") return dialogoIncluirPrimeiros();
      if (ac === "incluir-pessoa") return dialogoIncluir();
      if (ac === "incluir-outro") return dialogoIncluir({ categoria: "parceiro" });
      if (ac === "trazer-anterior") return dialogoTrazer();
      if (ac === "exportar-lista") return exportarLista();
      if (ac === "novo-kit") return dialogoKit(null);
      if (ac === "distribuir") return dialogoDistribuir();
      if (ac === "nova-rota-vazia") return dialogoRota(null, []);
      if (ac === "criar-rota") return dialogoRota(null, ordenarCaminho(S.pessoas.filter((p) => [...document.querySelectorAll("[data-sel]:checked")].some((i) => i.dataset.sel === p.id))).map((p) => p.id));
      if (ac === "add-rota") {
        const ids = [...document.querySelectorAll("[data-sel]:checked")].map((i) => i.dataset.sel);
        return dialogo("Pôr " + ids.length + " pessoas numa rota", '<ul class="bd-escolha">' + S.rotas.map((r) => '<li><button type="button" data-rota-escolhida="' + r.id + '"><span><b>' + esc(r.nome) + "</b><small>" + (r.data ? dataBr(r.data) + " · " : "") + paradasDe(r.id).length + " paradas</small></span></button></li>").join("") + "</ul>", [{ rotulo: "Cancelar", acao: fecharDialogo }],
          (corpo) => corpo.addEventListener("click", async (ev) => { const b = ev.target.closest("[data-rota-escolhida]"); if (!b) return; await porNaRota(b.dataset.rotaEscolhida, ids); S.rotaAberta = b.dataset.rotaEscolhida; S.abaEnt = "rotas"; fecharDialogo(); await carregar(); }), "min(480px,94vw)");
      }
      if (ac === "salvar-link") { const up = { link_ativo: $("bdLinkAtivo").checked, link_prazo: $("bdLinkPrazo").value || null, link_mensagem: $("bdLinkMsg").value.trim() || null }; await q(S.sb.from("brindes_campanhas").update(up).eq("id", S.camp.id)); Object.assign(S.camp, up); pintarLink(); avisar("Link salvo.", "ok"); return; }
      const ord = t.closest("[data-ordem]"); if (ord) { S.ordem = ord.dataset.ordem; return pintarRanking(); }
      const ordL = t.closest("[data-ordem-lista]"); if (ordL) { S.ordemLista = ordL.dataset.ordemLista; try { localStorage.setItem("brindes_ordem_lista", S.ordemLista); } catch (_) {} return pintarLista(); }
      const fr = t.closest("[data-filtro-rank]"); if (fr) { S.filtroRank = fr.dataset.filtroRank; return pintarRanking(); }
      const fc = t.closest("[data-filtro-cat]"); if (fc) { S.filtroCat = fc.dataset.filtroCat; return pintarLista(); }
      const inc = t.closest("[data-incluir-rank]"); if (inc) return incluirDoRanking(inc.dataset.incluirRank);
      const mr = t.closest("[data-menu-rank]"); if (mr) return menuRanking(mr.dataset.menuRank, mr);
      const dr = t.closest("[data-desmarcar-rank]"); if (dr) return desmarcarDoRanking(dr.dataset.desmarcarRank);
      const ao = t.closest("[data-aprovar-outro]"); if (ao) return aprovarOutro(ao.dataset.aprovarOutro);
      const dout = t.closest("[data-desmarcar-outro]"); if (dout) return desmarcarOutro(dout.dataset.desmarcarOutro);
      const vr = t.closest("[data-voltar-rank]"); if (vr) { const g = S.ignorados.find((x) => x.chave === vr.dataset.voltarRank); await q(S.sb.from("brindes_nomes").delete().eq("empresa_id", S.emp).in("chave", [...g.bases])); return carregar(); }
      const jp = t.closest("[data-juntar-par]"); if (jp) { const [a, b] = jp.dataset.juntarPar.split("|").map((k) => S.ranking.find((x) => x.chave === k)); const [orig, dest] = a.liq >= b.liq ? [b, a] : [a, b]; await juntar(orig, dest); await carregar(); avisar('"' + orig.nome + '" agora conta como "' + dest.nome + '".', "ok"); return; }
      const po = t.closest("[data-par-ok]"); if (po) { const k = "brindes_pares_ok:" + S.emp; const s = new Set(JSON.parse(localStorage.getItem(k) || "[]")); s.add(po.dataset.parOk); localStorage.setItem(k, JSON.stringify([...s])); return pintarRanking(); }
      const vf = t.closest("[data-ver-foto]"); if (vf) { e.stopPropagation(); return verFotoPessoa(vf.dataset.verFoto); }
      const vk = t.closest("[data-ver-kit]"); if (vk) { const k = S.todosKits.find((x) => x.id === vk.dataset.verKit); return abrirVisor((k.fotos || []).map((f) => ({ url: urlDe(f.path), legenda: k.nome })), Number(vk.dataset.i) || 0); }
      const ek = t.closest("[data-editar-kit]"); if (ek) return dialogoKit(S.kits.find((k) => k.id === ek.dataset.editarKit));
      const xk = t.closest("[data-excluir-kit]"); if (xk) { const k = S.kits.find((x) => x.id === xk.dataset.excluirKit); if (await confirmar('Excluir o kit "' + k.nome + '"?', "Excluir kit", "Excluir")) { await q(S.sb.from("brindes_kits").delete().eq("id", k.id)); S.sb.storage.from("brindes").remove((k.fotos || []).map((f) => f.path)).catch(() => {}); await carregar(); } return; }
      const kq = t.closest("[data-kit-quem]"); if (kq) { const p = porId(kq.dataset.kitQuem); S.aba = "lista"; S.filtroSit = "todas"; S.buscaLista = p?.nome || ""; history.replaceState(null, "", "?aba=lista"); return pintar(); }
      if (t.closest("[data-ir-kits]")) { S.aba = "kits"; history.replaceState(null, "", "?aba=kits"); return pintar(); }
      if (t.closest("[data-ir-semkit]")) { S.aba = "lista"; S.filtroSit = "semkit"; return pintar(); }
      if (t.closest("[data-ir-semend]")) { S.aba = "lista"; S.filtroSit = "semend"; return pintar(); }
      const ce = t.closest("[data-confirmar-end]"); if (ce) { await q(S.sb.from("brindes_pessoas").update({ endereco_confirmado: true }).eq("id", ce.dataset.confirmarEnd)); await carregar(); avisar("Endereço confirmado.", "ok"); return; }
      const dv = t.closest("[data-devolver]"); if (dv) { if (semBrinde(porId(dv.dataset.devolver)?.quantidade)) return; await q(S.sb.from("brindes_pessoas").update({ status: "lista" }).eq("id", dv.dataset.devolver)); return carregar(); }
      const cp = t.closest("[data-copiar]"); if (cp) { await navigator.clipboard.writeText(cp.dataset.copiar === "link" ? linkPublico() : $("bdMsgWpp").value); avisar(cp.dataset.copiar === "link" ? "Link copiado." : "Mensagem copiada.", "ok"); return; }
      const ra = t.closest("[data-resp-aba]"); if (ra) { S.respAba = ra.dataset.respAba; return pintarLink(); }
      const vin = t.closest("[data-vincular]"); if (vin) {
        const r = S.respostas.find((x) => x.id === vin.dataset.vincular); let p;
        if (vin.dataset.tipo === "pessoa") p = porId(vin.dataset.alvo);
        else if (vin.dataset.tipo === "ranking") { await incluirDoRanking(vin.dataset.alvo, true); S.pessoas = (await carregarTodas()).filter((x) => x.campanha_id === S.camp.id); p = pessoaDoRanking(vin.dataset.alvo); }
        else { const a = S.todas.find((x) => x.id === vin.dataset.alvo); p = await q(S.sb.from("brindes_pessoas").insert({ empresa_id: S.emp, campanha_id: S.camp.id, nome: a.nome, categoria: a.categoria, empresa_nome: a.empresa_nome, quantidade: a.quantidade, origem: "manual", incluido_motivo: "Respondeu o link (recebeu em anos anteriores)" }).select().single()); }
        return vincularResposta(r, p);
      }
      const ou = t.closest("[data-outra]"); if (ou) return dialogoEscolherPessoa(S.respostas.find((x) => x.id === ou.dataset.outra));
      const nr = t.closest("[data-nova-da-resp]"); if (nr) return dialogoNovaDaResposta(S.respostas.find((x) => x.id === nr.dataset.novaDaResp));
      const ds = t.closest("[data-descartar]"); if (ds) { if (await confirmar("Descartar esta resposta? Ela fica em Descartadas.", "Descartar", "Descartar")) { await q(S.sb.from("brindes_respostas").update({ status: "descartada", tratada_em: new Date().toISOString(), tratada_por: S.quem }).eq("id", ds.dataset.descartar)); await carregar(); } return; }
      const rb = t.closest("[data-reabrir]"); if (rb) { await q(S.sb.from("brindes_respostas").update({ status: "nova", pessoa_id: null }).eq("id", rb.dataset.reabrir)); return carregar(); }
      const ar = t.closest("[data-abrir-rota]"); if (ar) { S.rotaAberta = S.rotaAberta === ar.dataset.abrirRota ? null : ar.dataset.abrirRota; return pintarEntregas(); }
      const or = t.closest("[data-ordenar-rota]"); if (or && S.rotas.find((x) => x.id === or.dataset.ordenarRota)?.entregador_id) return avisar("O entregador já leu o QR desta rota: a ordem agora é com ele.", "aviso");
      if (or) { const ps = ordenarCaminho(paradasDe(or.dataset.ordenarRota)); for (let i = 0; i < ps.length; i++) await q(S.sb.from("brindes_pessoas").update({ rota_ordem: i + 1 }).eq("id", ps[i].id)); await carregar(); avisar("Paradas na ordem do menor caminho saindo do galpão.", "ok"); return; }
      const ir = t.closest("[data-imprimir-rota]"); if (ir) return imprimirRota(S.rotas.find((r) => r.id === ir.dataset.imprimirRota));
      const er = t.closest("[data-editar-rota]"); if (er) return dialogoRota(S.rotas.find((r) => r.id === er.dataset.editarRota), []);
      const xr = t.closest("[data-excluir-rota]"); if (xr) { if (await confirmar("Excluir a rota? As pessoas voltam para \"prontos para rota\" (entregas já feitas continuam registradas).", "Excluir rota", "Excluir")) { await q(S.sb.from("brindes_pessoas").update({ rota_id: null, rota_ordem: null }).eq("rota_id", xr.dataset.excluirRota)); await q(S.sb.from("brindes_pessoas").update({ entrega_status: "pendente" }).eq("campanha_id", S.camp.id).eq("entrega_status", "em_rota").is("rota_id", null)); await q(S.sb.from("brindes_rotas").delete().eq("id", xr.dataset.excluirRota)); S.rotaAberta = null; await carregar(); } return; }
      const mv = t.closest("[data-mover]"); if (mv) { const p = porId(mv.dataset.mover); const ps = paradasDe(p.rota_id); const i = ps.indexOf(p), j = i + Number(mv.dataset.dir); [ps[i], ps[j]] = [ps[j], ps[i]]; for (let k = 0; k < ps.length; k++) if (ps[k].rota_ordem !== k + 1) await q(S.sb.from("brindes_pessoas").update({ rota_ordem: k + 1 }).eq("id", ps[k].id)); return carregar(); }
      const tr = t.closest("[data-tirar-rota]"); if (tr) { const p = porId(tr.dataset.tirarRota); await q(S.sb.from("brindes_pessoas").update({ rota_id: null, rota_ordem: null, ...(p.entrega_status === "em_rota" ? { entrega_status: "pendente" } : {}) }).eq("id", p.id)); return carregar(); }
      const en = t.closest("[data-encerrar]"); if (en) { const c = S.campanhas.find((x) => x.id === en.dataset.encerrar); await q(S.sb.from("brindes_campanhas").update({ encerrada: !c.encerrada }).eq("id", c.id)); await carregarCampanhas(); S.camp = S.campanhas.find((x) => x.id === S.camp.id); return carregar(); }
      const rl = t.closest("tr[data-rank-linha]"); if (rl && !t.closest("button,select,input,a")) { S.rankAberto = S.rankAberto === rl.dataset.rankLinha ? null : rl.dataset.rankLinha; return pintarRanking(); }
      // A ficha da pessoa (gaveta) saiu a pedido (08/12): tudo é editado direto na linha da tabela.
    } catch (err) { avisar(err.message, "erro"); }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("tr[data-rank-linha]")) { e.preventDefault(); const k = e.target.dataset.rankLinha; S.rankAberto = S.rankAberto === k ? null : k; pintarRanking(); document.querySelector('tr[data-rank-linha="' + CSS.escape(k) + '"]')?.focus(); }
  });
  document.addEventListener("click", (e) => {
    const ab = e.target.closest("[data-kit-abrir]"); if (ab) { e.preventDefault(); return abrirKitPop(ab); }
    const es = e.target.closest("[data-kit-escolher]"); if (es && kitPop) { e.preventDefault(); return escolherKit(kitPop.dataset.pessoa, es.dataset.kitEscolher); }
    const qrb = e.target.closest("[data-qr-rota]"); if (qrb) { e.stopPropagation(); const rr = S.rotas.find((x) => x.id === qrb.dataset.qrRota); if (rr) dialogoQrRota(rr); return; }
    const ae = e.target.closest("[data-aba-ent-btn]"); if (ae) { e.stopPropagation(); S.abaEnt = ae.dataset.abaEntBtn; if (S.abaEnt === "prontos") S.rotaAberta = null; pintarEntregas(); return; }
    const me = e.target.closest("[data-marcar-entregue]"); if (me) { e.stopPropagation(); e.preventDefault(); const pp = porId(me.dataset.marcarEntregue); if (pp) dialogoEntrega(pp); return; }
    const de = e.target.closest("[data-desfazer-ent]"); if (de) { e.stopPropagation(); e.preventDefault(); const pp = porId(de.dataset.desfazerEnt); if (pp) desfazerEntrega(pp); return; }
    const rl2 = e.target.closest("[data-retirar-linha]"); if (rl2) { e.stopPropagation(); e.preventDefault(); const pp = porId(rl2.dataset.retirarLinha); if (pp) dialogoRetirar(pp); return; }
    const en = e.target.closest("[data-end-novo]"); if (en) { e.stopPropagation(); e.preventDefault(); const pp = porId(en.dataset.endNovo); if (pp) novoEndereco(pp).catch((err) => avisar(err.message, "erro")); return; }
    const er = e.target.closest("[data-end-remover]"); if (er) { e.stopPropagation(); e.preventDefault(); const xx = porId(er.dataset.endRemover); if (xx) removerEndereco(xx); return; }
    const qe = e.target.closest("[data-qtd-end]"); if (qe) { e.stopPropagation(); e.preventDefault(); const xx = porId(qe.dataset.qtdEnd); if (xx && !qe.disabled) mudarCaixasEndereco(xx, Number(qe.dataset.d)); return; }
    const ea = e.target.closest("[data-end-alterar]"); if (ea) { e.stopPropagation(); e.preventDefault(); S.endEditando = ea.dataset.endAlterar; pintarLista(); return; }
    const qp = e.target.closest("[data-qtd-pessoa]"); if (qp) { e.stopPropagation(); e.preventDefault(); if (!qp.disabled) mudarQtdPessoa(porId(qp.dataset.qtdPessoa), Number(qp.dataset.d)); return; }
    const qr = e.target.closest("[data-qtd-rank]"); if (qr) { e.stopPropagation(); e.preventDefault(); if (!qr.disabled) mudarQtdRanking(qr.dataset.qtdRank, Number(qr.dataset.d)); return; }
    const vf = e.target.closest("#bdFlutua [data-ver-kit]"); if (vf) { e.preventDefault(); e.stopPropagation(); const k = S.todosKits.find((x) => x.id === vf.dataset.verKit) || S.kits.find((x) => x.id === vf.dataset.verKit); if (k) abrirVisor((k.fotos || []).map((f) => ({ url: urlDe(f.path), legenda: k.nome }))); return; }
    const fl = e.target.closest("[data-flutua-alternar]"); if (fl) { const f = !document.getElementById("bdFlutua").classList.contains("fechado"); try { localStorage.setItem("brindes_flutua_fechado", f ? "1" : "0"); } catch (_) {} return pintarFlutuante(); }
    if (kitPop && !e.target.closest(".bd-kit-pop")) fecharKitPop();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (!kitPop) return;
    if (e.key === "Escape") { const b = document.querySelector('[data-kit-abrir="' + kitPop.dataset.pessoa + '"]'); fecharKitPop(); b?.focus(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const its = [...kitPop.querySelectorAll("[data-kit-escolher]")]; const i = its.indexOf(document.activeElement); its[(i + (e.key === "ArrowDown" ? 1 : -1) + its.length) % its.length]?.focus(); }
  });
  document.addEventListener("change", (e) => { if (e.target.id === "bdOrdemRank") { S.ordem = e.target.value; pintarRanking(); $("bdOrdemRank")?.focus(); } });
  document.addEventListener("input", (e) => { if (e.target.id === "bdBuscaOutros") { S.buscaOutros = e.target.value; pintarOutros(); } });
  addEventListener("scroll", (e) => { if (kitPop && !kitPop.contains(e.target) && Math.abs(kitPop._btn.getBoundingClientRect().top - kitPop._top) > 2) fecharKitPop(); }, true); addEventListener("resize", fecharKitPop);

  async function carregarGalpao() {
    const ponto = await window.BrindesGalpao?.obter(S.sb, S.emp); if (!ponto) return;
    GALPAO.lat = ponto.lat; GALPAO.lng = ponto.lng;
    if (S.aba === "entregas" && S.destinos && S.rotas) pintarEntregas();
  }
  async function iniciar() {
    S.sb = window.supabaseClient;
    const ctx = await window.aguardarContexto?.();
    S.emp = ctx?.empresa_id || window.__CONTEXT?.empresa_id;
    try { await window.EasyLocPermissions?.load?.(); } catch (_) {}
    const tem = (k) => window.EasyLocPermissions?.hasPermission?.("comercial.brindes." + k) !== false;
    S.pode = tem("editar"); S.podeSel = tem("selecionar"); S.podeDist = tem("distribuir"); S.podeRot = tem("rotas"); S.podeEnt = S.pode || S.podeRot || tem("entregar");
    S.quem = ctx?.usuario_nome || window.__CONTEXT?.usuario_nome || "";
    S.galpaoPronto = carregarGalpao();
    setInterval(atualizarAoVivo, 8000);
    const a = new URLSearchParams(location.search).get("aba"); if (a && ["ranking", "lista", "kits", "link", "entregas", "historico"].includes(a)) S.aba = a;
    try { await carregarCampanhas(); S.abaDoEndereco = !!a; await carregar(); }
    catch (err) { $("bdConteudo").innerHTML = '<div class="bd-vazio grande"><p>Não foi possível abrir os brindes.</p><p class="bd-ajuda">' + esc(err.message) + "</p></div>"; }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
