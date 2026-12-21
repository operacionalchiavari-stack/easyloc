// Cadastro do item e do kit › "Materiais do Almoxarifado" (19/12/2026): parafuso, sargento, lona... que acompanham a peça no evento.
// Grava na hora (item_almox_salvar). "Volta do evento" é do material: vale para todos os itens que o levam.
(function () {
  "use strict";
  let versao = 0;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  const ler = (v) => { const t = String(v ?? "").trim(); return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); };
  async function mostrar(item) {
    const v = ++versao;
    let box = document.getElementById("materiaisAlmoxItem");
    if (!box) {
      const grade = document.querySelector('[data-item-panel="dados"] > .item-form-grid');
      if (!grade) return;
      box = document.createElement("article"); box.id = "materiaisAlmoxItem"; box.className = "item-card mac-card"; grade.append(box);
    }
    const kit = String(item?.tipo || "").toLowerCase() === "kit";
    const topo = '<h3>Materiais do Almoxarifado</h3><p class="mac-ajuda">O que o Almoxarifado separa para cada unidade ' + (kit ? "deste kit" : "deste item") + " quando ele vai para um evento. Ex.: parafusos, sargentos. Não impede o aluguel se faltar.</p>";
    if (!item?.id) { box.innerHTML = topo + '<p class="mac-vazio">Salve o cadastro primeiro para ligar os materiais.</p>'; return; }
    box.innerHTML = topo + '<p class="mac-vazio">Carregando…</p>';
    const ctx = await window.aguardarContexto?.(), empresa = ctx?.empresa_id || window.__CONTEXT?.empresa_id, sb = window.supabaseClient;
    let d, itens = [], salvando = Promise.resolve(), aviso = "";
    try { const r = await sb.rpc("item_almox_materiais", { p_empresa: empresa, p_item: item.id }); if (r.error) throw r.error; d = r.data; itens = d.itens || []; }
    catch (e) { if (v === versao) box.innerHTML = topo + '<p class="mac-vazio">Não foi possível carregar: ' + esc(e.message) + "</p>"; return; }
    if (v !== versao) return;

    const dizer = (t, erro) => { aviso = t; const el = box.querySelector(".mac-status"); if (el) { el.textContent = t; el.classList.toggle("erro", !!erro); } };
    const salvar = () => {
      dizer("Salvando…");
      const lista = itens.map((x) => ({ material_id: x.material_id, quantidade: x.quantidade, volta: x.volta }));
      salvando = salvando.then(async () => {
        const r = await sb.rpc("item_almox_salvar", { p_empresa: empresa, p_item: item.id, p_itens: lista });
        if (v !== versao) return;
        if (r.error) dizer(r.error.message, true); else dizer("Salvo");
      }).catch((e) => dizer(e.message, true));
      return salvando;
    };
    function pintar() {
      const dis = d.pode ? "" : " disabled";
      box.innerHTML = topo +
        (itens.length ? '<div class="mac-tabela"><table><thead><tr><th>Material</th><th>Qtd. por unidade</th><th>Volta do evento?</th><th></th></tr></thead><tbody>' + itens.map((x, i) =>
          '<tr data-i="' + i + '"><td><b>' + esc(x.nome) + "</b><small>" + esc(x.codigo) + " · " + num(x.saldo) + " " + esc(x.unidade || "un") + ' em estoque</small></td><td><input class="mac-qtd" inputmode="decimal" value="' + esc(num(x.quantidade)) + '" aria-label="Quantidade de ' + esc(x.nome) + '"' + dis + '></td><td><button type="button" class="mac-volta' + (x.volta ? " sim" : "") + '" aria-pressed="' + !!x.volta + '" title="Vale para todos os itens que levam este material"' + dis + ">" + (x.volta ? "Volta" : "É gasto") + '</button></td><td><button type="button" class="mac-tirar" aria-label="Retirar ' + esc(x.nome) + '"' + dis + ">✕</button></td></tr>").join("") + "</tbody></table></div>"
          : '<p class="mac-vazio">Nenhum material ligado.</p>') +
        (d.das_pecas?.length ? '<p class="mac-pecas"><b>Já vem das peças do kit:</b> ' + d.das_pecas.map((x) => num(x.quantidade) + "× " + esc(x.nome)).join(" · ") + "</p>" : "") +
        (d.pode ? '<div class="mac-busca"><input type="text" class="mac-novo" placeholder="+ Adicionar material: digite o nome ou o código" autocomplete="off" aria-label="Adicionar material"><div class="mac-lista" hidden></div></div>' : "") +
        '<p class="mac-status" role="status">' + esc(aviso) + "</p>";
    }
    pintar();
    let tempo, pedido = 0;
    const buscar = async (termo) => {
      const n = ++pedido, lista = box.querySelector(".mac-lista");
      const r = await sb.rpc("item_almox_buscar", { p_empresa: empresa, p_termo: termo });
      if (n !== pedido || v !== versao || !lista?.isConnected) return;
      const ja = new Set(itens.map((x) => x.material_id)), achados = (r.data || []).filter((x) => !ja.has(x.material_id));
      lista.achados = achados; lista.hidden = false;
      lista.innerHTML = r.error ? "<p>" + esc(r.error.message) + "</p>" : achados.length ? achados.map((x, i) => '<button type="button" data-achado="' + i + '"><b>' + esc(x.nome) + "</b><small>" + esc(x.codigo) + " · " + num(x.saldo) + " " + esc(x.unidade || "un") + "</small></button>").join("") : "<p>Nenhum material encontrado. Cadastre em Estoque › Almoxarifado.</p>";
    };
    box.oninput = (e) => { if (e.target.matches(".mac-novo")) { clearTimeout(tempo); tempo = setTimeout(() => buscar(e.target.value), 250); } };
    box.onfocusin = (e) => { if (e.target.matches(".mac-novo")) buscar(e.target.value); };
    box.addEventListener("focusout", (e) => { if (!box.querySelector(".mac-busca")?.contains(e.relatedTarget)) { const l = box.querySelector(".mac-lista"); if (l) l.hidden = true; } });
    box.onkeydown = (e) => { if (e.target.matches(".mac-qtd") && e.key === "Enter") { e.preventDefault(); e.target.blur(); } if (e.target.matches(".mac-novo") && e.key === "Escape") box.querySelector(".mac-lista").hidden = true; };
    box.onchange = (e) => {
      if (!e.target.matches(".mac-qtd")) return;
      const x = itens[e.target.closest("tr").dataset.i], q = ler(e.target.value);
      if (!Number.isFinite(q) || q <= 0) { e.target.value = num(x.quantidade); dizer("A quantidade precisa ser maior que zero.", true); return; }
      x.quantidade = q; e.target.value = num(q); salvar();
    };
    box.onclick = (e) => {
      const tr = e.target.closest("tr[data-i]"), a = e.target.closest("[data-achado]");
      if (e.target.closest(".mac-volta")) { itens[tr.dataset.i].volta = !itens[tr.dataset.i].volta; salvar(); pintar(); }
      else if (e.target.closest(".mac-tirar")) { itens.splice(Number(tr.dataset.i), 1); salvar(); pintar(); }
      else if (a) { const x = box.querySelector(".mac-lista").achados[a.dataset.achado]; itens.push({ ...x, quantidade: 1 }); salvar(); pintar(); const q = box.querySelector('tr[data-i="' + (itens.length - 1) + '"] .mac-qtd'); q?.focus(); q?.select(); }
    };
  }
  window.MateriaisAlmoxCadastro = { mostrar };
})();
