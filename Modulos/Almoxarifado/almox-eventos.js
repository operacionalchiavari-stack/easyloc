// Almoxarifado › Eventos (19/12/2026): materiais ligados aos itens e kits (parafuso, sargento, lona...) de cada pedido.
// Entram como cartões no quadro de "A separar", junto com os da produção; clicar abre a separação ou a conferência de retorno
// (às cegas, com segunda contagem quando não bate).
(function () {
  "use strict";
  const S = { pedidos: [], aberto: "", sep: {}, ret: {}, corrigir: {}, ocupado: false };
  // fase do pedido → coluna do quadro, etiqueta e tipo (cor) do cartão
  const CARTAO = {
    separar: ["aguardando", "EVENTO · SEPARAR", "evento"], evento: ["separado", "NO EVENTO", "evento"],
    retorno: ["aguardando", "EVENTO · CONFERIR RETORNO", "retorno"], concluido: ["separado", "EVENTO · CONCLUÍDO", "evento"]
  };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  const ler = (v) => { const t = String(v ?? "").trim(); return t === "" ? null : Number(/,|^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t); };
  const data = (v) => (v ? v.slice(8, 10) + "/" + v.slice(5, 7) : "—");
  const un = (m) => esc((m.unidade || "un").toLowerCase());
  const painel = () => document.getElementById("eventosPainel");
  const sb = () => window.TecnoweldAPI?.getClient?.() || window.supabaseClient;
  const empresa = () => window.empresaAlmox?.() || window.__CONTEXT?.empresa_id;
  const avisar = (t, tipo) => window.TecnoAlert?.[tipo || "success"]?.(t, "Almoxarifado");
  const K = (p, m) => p.id + "|" + m.material_id;
  const voltam = (p) => p.materiais.filter((m) => Number(m.fora) > 0);
  const doEvento = (p) => p.materiais.filter((m) => Number(m.necessario) > 0 || Number(m.separado) > 0);

  const pendentes = () => S.pedidos.filter((p) => ["separar", "retorno"].includes(p.fase)).length;
  async function carregar() {
    try {
      await window.aguardarContexto?.();
      const r = await sb().rpc("almox_evento_lista", { p_empresa: empresa() });
      if (r.error) throw r.error;
      S.pedidos = r.data || [];
    } catch (e) { console.warn("Materiais dos eventos:", e.message || e); }
    if (S.aberto && !S.pedidos.some((p) => p.id === S.aberto)) S.aberto = "";
    window.AlmoxMateriaisProducao?.eventosMudaram?.(); pintar();
  }
  function cartoes() {
    return S.pedidos.map((p) => {
      const comecou = p.fase === "separar" && p.materiais.some((m) => Number(m.separado) > 0), [col, rotulo, tipo] = CARTAO[p.fase], lista = p.fase === "retorno" ? voltam(p) : doEvento(p), dia = p.fase === "retorno" ? p.coleta : p.entrega;
      const nomes = lista.slice(0, 3).map((m) => (p.fase === "retorno" ? "" : num(m.necessario) + "× ") + m.nome).join(", ") + (lista.length > 3 ? " e mais " + (lista.length - 3) : "");
      return { coluna: comecou ? "andamento" : col, data: String(dia || "").slice(0, 10), html: '<button type="button" class="separacao-order-card" data-ev-tipo="' + tipo + '" data-coluna="' + (comecou ? "andamento" : col) + '" data-ev-pedido="' + esc(p.id) + '"><div class="mp-card-top"><b class="separacao-order-number">Pedido ' + esc(p.numero) + "</b><span>" + rotulo + '</span></div><span class="mp-card-avatar">' + esc(String(p.cliente || "?").trim().charAt(0).toUpperCase()) + (p.foto ? '<img src="' + esc(p.foto) + '" alt="" loading="lazy" onerror="this.remove()">' : "") + "</span><strong>" + esc(p.cliente || "Sem cliente") + "</strong><span>" + esc(p.local || "") + "</span><small>" + (p.fase === "retorno" ? "Coleta " : "Entrega ") + data(dia) + " · " + esc(nomes) + "</small>" + (p.cancelado ? "<small>Pedido cancelado: conferir a volta</small>" : "") + (Number(p.perdido) > 0 ? "<small>Faltou " + num(p.perdido) + "</small>" : "") + "</button>" };
    });
  }

  const foto = (m) => '<span class="aev-foto">' + (m.foto ? '<img src="' + esc(m.foto) + '" alt="" loading="lazy" onerror="this.remove()">' : "") + "</span>";
  const nome = (m) => '<div class="aev-mat">' + foto(m) + "<div><b>" + esc(m.nome) + "</b><small>" + esc(m.codigo) + (m.volta ? "" : ' · <i class="aev-gasto">é gasto, não volta</i>') + "</small></div></div>";
  function cabeca(p) {
    const ini = String(p.cliente || "?").trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
    return '<div class="aev-cab"><button type="button" class="btn btn-secondary aev-voltar" data-voltar>← Voltar</button><span class="aev-num">' + esc(p.numero) + '</span><span class="aev-cli" aria-hidden="true"><i>' + esc(ini) + "</i>" + (p.foto ? '<img src="' + esc(p.foto) + '" alt="" loading="lazy" onerror="this.remove()">' : "") + '</span><div class="aev-quem"><b>' + esc(p.cliente || "Sem cliente") + "</b><small>" + esc(p.local || "") + '</small></div><div class="aev-datas"><span>Entrega <b>' + data(p.entrega) + "</b></span><span>Coleta <b>" + data(p.coleta) + "</b></span>" + (p.cancelado ? '<span class="aev-cancel">Pedido cancelado</span>' : "") + "</div></div>";
  }
  const passo = (valor, n) => '<span class="aev-passo"><button type="button" data-menos aria-label="Diminuir ' + esc(n) + '">−</button><input inputmode="decimal" value="' + esc(valor) + '" aria-label="Separado de ' + esc(n) + '"><button type="button" data-mais aria-label="Aumentar ' + esc(n) + '">+</button></span>';
  function separarHtml(p) {
    return '<div class="aev-linhas">' + doEvento(p).map((m) => {
      const atual = S.sep[K(p, m)] ?? Number(m.separado), nec = Number(m.necessario), falta = Math.max(0, nec - Number(m.separado) - Number(m.saldo));
      return '<div class="aev-linha' + (atual > 0 ? (atual === nec ? " ok" : " parcial") : "") + '" data-mat="' + esc(m.material_id) + '">' + nome(m) +
        '<div class="aev-info"><span>O pedido leva</span><b>' + num(nec) + " " + un(m) + '</b></div><div class="aev-info"><span>No estoque</span><b>' + num(m.saldo) + "</b>" + (falta ? '<em class="aev-falta">faltam ' + num(falta) + "</em>" : "") + "</div>" + passo(num(atual), m.nome) + "</div>";
    }).join("") + '</div><div class="aev-pe"><button type="button" class="btn btn-secondary" data-tudo>Preencher tudo</button>' + (S.corrigir[p.id] ? '<button type="button" class="btn btn-secondary" data-fechar-correcao>Cancelar</button>' : "") + '<button type="button" class="btn btn-primary" data-separar>Confirmar separação</button></div>';
  }
  function retornoHtml(p) {
    const r = S.ret[p.id] || {}, segunda = !!r.segunda;
    return (segunda ? '<p class="aev-aviso" role="status">' + (r.motivos ? "Faltou material. Escreva o que aconteceu e conclua." : "A contagem não bateu com o que saiu. Conte de novo os materiais marcados.") + "</p>" : "") +
      '<div class="aev-linhas">' + voltam(p).map((m) => {
        const x = r[m.material_id] || {}, certo = segunda && !x.recontar, falta = r.motivos ? Number(m.fora) - (x.v ?? 0) : 0;
        return '<div class="aev-linha' + (certo ? " ok" : segunda ? " parcial" : "") + '" data-mat="' + esc(m.material_id) + '">' + nome(m) +
          '<label class="aev-conta"><span>' + (segunda && !certo ? "Contagem nova" : "Quanto voltou?") + '</span><input inputmode="decimal" data-voltou value="' + (x.v == null ? "" : esc(num(x.v))) + '"' + (certo ? " disabled" : "") + "><i>" + un(m) + "</i></label>" +
          (falta > 0 ? '<label class="aev-motivo"><span>Faltou ' + num(falta) + " " + un(m) + '. O que aconteceu?</span><input type="text" data-motivo maxlength="200" placeholder="Ex.: ficou no local, quebrou" value="' + esc(x.motivo || "") + '"></label>' : "") + "</div>";
      }).join("") + '</div><div class="aev-pe"><button type="button" class="btn btn-primary" data-concluir>Concluir conferência</button></div>';
  }
  function eventoHtml(p) {
    return '<div class="aev-linhas">' + doEvento(p).map((m) => '<div class="aev-linha">' + nome(m) + '<div class="aev-info"><span>Saiu</span><b>' + num(m.separado) + " " + un(m) + "</b></div></div>").join("") + '</div><div class="aev-pe"><button type="button" class="btn btn-secondary" data-corrigir>Corrigir separação</button></div>';
  }
  function concluidoHtml(p) {
    return '<div class="aev-linhas">' + doEvento(p).map((m) => {
      const perdeu = Number(m.perdido) > 0;
      return '<div class="aev-linha ' + (perdeu ? "falta" : "ok") + '" data-mat="' + esc(m.material_id) + '">' + nome(m) + '<div class="aev-info"><span>Saiu</span><b>' + num(m.separado) + '</b></div><div class="aev-info"><span>Voltou</span><b>' + (m.volta ? num(m.retornado) : "—") + "</b></div>" +
        (perdeu ? '<div class="aev-perda"><b>Faltou ' + num(m.perdido) + "</b><small>" + esc(m.motivo || "") + (m.retorno_por ? " · " + esc(m.retorno_por) : "") + '</small></div><button type="button" class="btn btn-secondary" data-apareceu>Apareceu</button>' : "") + "</div>";
    }).join("") + "</div>";
  }
  const CORPO = { separar: separarHtml, evento: (p) => (S.corrigir[p.id] ? separarHtml(p) : eventoHtml(p)), retorno: retornoHtml, concluido: concluidoHtml };
  const TITULO = { separar: "Separação para o evento", evento: "Material no evento", retorno: "Conferência do retorno", concluido: "Evento concluído" };

  function pintar() {
    const el = painel(), quadro = document.getElementById("almoxMateriaisProducao"); if (!el) return; ligar();
    const p = S.pedidos.find((x) => x.id === S.aberto);
    el.hidden = !p; if (quadro) quadro.hidden = !!p;
    if (!p) { el.innerHTML = ""; return; }
    const a = document.activeElement, foco = a && el.contains(a) && a.matches("input") ? { mat: a.closest("[data-mat]")?.dataset.mat, motivo: a.matches("[data-motivo]"), i: a.selectionStart } : null;
    el.innerHTML = '<article class="aev-ped" data-ped="' + esc(p.id) + '">' + cabeca(p) + '<h2 class="aev-titulo">' + TITULO[p.fase] + "</h2>" + CORPO[p.fase](p) + "</article>";
    if (foco) { const alvo = el.querySelector('[data-mat="' + foco.mat + '"] ' + (foco.motivo ? "[data-motivo]" : "input")); if (alvo) { alvo.focus({ preventScroll: true }); try { alvo.setSelectionRange(foco.i, foco.i); } catch (_) {} } }
  }
  const fechar = () => { S.aberto = ""; pintar(); };

  async function gravar(botao, fn, ok) {
    if (S.ocupado) return false; S.ocupado = true; botao.disabled = true;
    try { const r = await fn(); if (r.error) throw r.error; avisar(ok); return true; }
    catch (e) { avisar(e.message || "Não foi possível salvar.", "error"); return false; }
    finally { S.ocupado = false; botao.disabled = false; }
  }
  async function separar(p, botao) {
    const itens = [];
    for (const m of doEvento(p)) {
      const q = S.sep[K(p, m)]; if (q === undefined || q === Number(m.separado)) continue;
      if (!Number.isFinite(q) || q < 0) return avisar("Quantidade inválida em " + m.nome + ".", "warning");
      itens.push({ material_id: m.material_id, quantidade: q });
    }
    if (!itens.length) return avisar("Informe quanto foi separado de cada material.", "warning");
    if (await gravar(botao, () => sb().rpc("almox_evento_separar", { p_pedido: p.id, p_itens: itens }), "Separação do pedido " + p.numero + " registrada.")) {
      p.materiais.forEach((m) => delete S.sep[K(p, m)]); delete S.corrigir[p.id]; S.aberto = ""; await carregar();
    }
  }
  async function concluir(p, botao) {
    const r = (S.ret[p.id] = S.ret[p.id] || {}), lista = voltam(p);
    for (const m of lista) { const x = r[m.material_id]; if (!x || x.v == null || !Number.isFinite(x.v) || x.v < 0) return avisar("Informe quanto voltou de " + m.nome + ". Se não voltou nada, digite 0.", "warning"); }
    const errados = lista.filter((m) => r[m.material_id].v !== Number(m.fora));
    if (errados.length && !r.segunda) {
      r.segunda = true;
      lista.forEach((m) => { const x = r[m.material_id]; x.primeira = x.v; x.recontar = x.v !== Number(m.fora); if (x.recontar) x.v = null; });
      pintar(); return painel().querySelector('[data-ped="' + p.id + '"] [data-voltou]:not([disabled])')?.focus();
    }
    const demais = errados.find((m) => r[m.material_id].v > Number(m.fora));
    if (demais) return avisar(demais.nome + ": foi contado mais do que saiu para este evento. Confira se há material de outro pedido junto.", "warning");
    if (errados.some((m) => String(r[m.material_id].motivo || "").trim().length < 3)) {
      r.motivos = true; pintar();
      return painel().querySelector('[data-ped="' + p.id + '"] [data-motivo]')?.focus();
    }
    const itens = lista.map((m) => { const x = r[m.material_id]; return { material_id: m.material_id, voltou: x.v, primeira: x.primeira ?? x.v, motivo: x.v < Number(m.fora) ? x.motivo : "" }; });
    if (await gravar(botao, () => sb().rpc("almox_evento_retorno", { p_pedido: p.id, p_itens: itens }), "Retorno do pedido " + p.numero + " conferido.")) { delete S.ret[p.id]; S.aberto = ""; await carregar(); }
  }
  async function apareceu(p, m, botao) {
    if (Number(m.perdido) > 1 && !botao.dataset.aberto) {
      botao.dataset.aberto = "1"; botao.textContent = "Confirmar";
      botao.insertAdjacentHTML("beforebegin", '<label class="aev-conta"><span>Quantos apareceram?</span><input inputmode="decimal" value="' + esc(num(m.perdido)) + '"></label>');
      const i = botao.previousElementSibling.querySelector("input"); i.focus(); i.select(); return;
    }
    const q = botao.dataset.aberto ? ler(botao.previousElementSibling.querySelector("input").value) : Number(m.perdido);
    if (!(q > 0)) return avisar("Informe a quantidade.", "warning");
    if (await gravar(botao, () => sb().rpc("almox_evento_apareceu", { p_pedido: p.id, p_material: m.material_id, p_quantidade: q }), "Material devolvido ao estoque.")) await carregar();
  }

  function ligar() {
    const el = painel(); if (!el || el.dataset.ligado) return; el.dataset.ligado = "1";
    const alvo = (e) => { const p = S.pedidos.find((x) => x.id === e.target.closest("[data-ped]")?.dataset.ped); return { p, m: p?.materiais.find((x) => x.material_id === e.target.closest("[data-mat]")?.dataset.mat) }; };
    el.addEventListener("input", (e) => {
      const { p, m } = alvo(e); if (!p || !m) return;
      if (e.target.closest(".aev-passo")) S.sep[K(p, m)] = ler(e.target.value) ?? 0;
      else if (e.target.matches("[data-voltou]")) { const r = (S.ret[p.id] = S.ret[p.id] || {}); (r[m.material_id] = r[m.material_id] || {}).v = ler(e.target.value); }
      else if (e.target.matches("[data-motivo]")) S.ret[p.id][m.material_id].motivo = e.target.value;
    });
    // Pinta a linha ao sair do campo, sem trocar a página embaixo do clique que tirou o foco.
    el.addEventListener("change", (e) => {
      if (!e.target.closest(".aev-passo")) return; const { p, m } = alvo(e), q = S.sep[K(p, m)], l = e.target.closest(".aev-linha");
      l.classList.toggle("ok", q > 0 && q === Number(m.necessario)); l.classList.toggle("parcial", q > 0 && q !== Number(m.necessario));
    });
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !e.target.matches("[data-ped] input")) return;
      e.preventDefault(); const c = [...e.target.closest("[data-ped]").querySelectorAll("input:not([disabled])")], prox = c[c.indexOf(e.target) + 1];
      if (prox) { prox.focus(); prox.select(); } else e.target.closest("[data-ped]").querySelector(".btn-primary")?.focus();
    });
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return; const { p, m } = alvo(e), d = b.dataset;
      if ("voltar" in d) return fechar();
      if (!p) return;
      if ("menos" in d || "mais" in d) { S.sep[K(p, m)] = Math.max(0, (S.sep[K(p, m)] ?? Number(m.separado)) + ("mais" in d ? 1 : -1)); pintar(); return painel().querySelector('[data-ped="' + p.id + '"] [data-mat="' + m.material_id + '"] [data-' + ("mais" in d ? "mais" : "menos") + "]")?.focus({ preventScroll: true }); }
      if ("tudo" in d) { doEvento(p).forEach((x) => { S.sep[K(p, x)] = Math.min(Number(x.necessario), Number(x.separado) + Number(x.saldo)); }); return pintar(); }
      if ("separar" in d) return separar(p, b);
      if ("corrigir" in d) { S.corrigir[p.id] = true; return pintar(); }
      if ("fecharCorrecao" in d) { delete S.corrigir[p.id]; p.materiais.forEach((x) => delete S.sep[K(p, x)]); return pintar(); }
      if ("concluir" in d) return concluir(p, b);
      if ("apareceu" in d) return apareceu(p, m, b);
    });
  }
  // O quadro é redesenhado pela produção; por isso o clique no cartão é ouvido na página.
  document.addEventListener("click", (e) => { const c = e.target.closest?.("[data-ev-pedido]"); if (!c) return; S.aberto = c.dataset.evPedido; pintar(); painel()?.querySelector("input:not([disabled])")?.focus({ preventScroll: true }); });
  window.AlmoxEventos = { atualizar: carregar, cartoes, pendentes };
  // Conta para a bolinha já ao abrir a tela e acompanha as mudanças.
  window.aguardarContexto?.().then(async () => {
    await carregar();
    window.EasyLocAoVivo?.vigiar({ nome: "almox-eventos", tabelas: ["pedido_almox_materiais", "separacoes_pedidos"], aoMudar: carregar });
  });
})();
