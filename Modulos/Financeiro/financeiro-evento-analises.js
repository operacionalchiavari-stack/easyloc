/* Cartão de variações e análises salvas da mini DRE por evento. */
(function () {
  "use strict";
  let limpar = () => {};
  const pct = (v, base) => base > 0.005 ? v / base * 100 : null;
  const fmt = (v) => v == null ? "–" : v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
  function ligar({ host, lista, custos, nomeCategoria, ctx, inicio, fim }) {
    limpar();
    const { esc, brl, rpc, S } = ctx, empresa = S.emp, abort = new AbortController();
    let ativo = true, fixo = false, timer, salvas = [], atual = null, erroLista = "";
    const card = document.createElement("div");
    card.id = "grEvCartao"; card.className = "fdm-cartao gr-ev-cartao"; card.hidden = true;
    card.setAttribute("role", "dialog"); card.setAttribute("aria-label", "Variação do custo do pedido");
    document.body.append(card);
    const fechar = () => { card.hidden = true; fixo = false; clearTimeout(timer); };
    const posicionar = () => {
      if (card.hidden || !atual) return;
      const rc = atual.getBoundingClientRect(), w = card.offsetWidth;
      if (rc.right <= 0 || rc.left >= innerWidth || rc.bottom <= 0 || rc.top >= innerHeight) { if (!fixo) fechar(); return; }
      card.style.maxHeight = "calc(100vh - 16px)";
      const abaixo = Math.max(0, innerHeight - rc.bottom - 8), acima = Math.max(0, rc.top - 8);
      const porBaixo = abaixo >= card.offsetHeight || abaixo >= acima;
      card.style.maxHeight = Math.max(100, porBaixo ? abaixo : acima) + "px";
      const h = card.offsetHeight;
      card.style.left = Math.max(8, Math.min(rc.left + rc.width / 2 - w / 2, innerWidth - w - 8)) + "px";
      card.style.top = Math.max(8, porBaixo ? rc.bottom + 8 : rc.top - h - 8) + "px";
    };
    const observer = new MutationObserver(() => { if (!host.isConnected) limpar(); });
    observer.observe(host.parentNode, { childList: true });
    limpar = () => { ativo = false; clearTimeout(timer); abort.abort(); observer.disconnect(); card.remove(); };
    const on = (el, evento, fn) => el.addEventListener(evento, fn, { signal: abort.signal });
    on(card, "mouseenter", () => clearTimeout(timer));
    const agendar = () => { clearTimeout(timer); if (!fixo) timer = setTimeout(fechar, 250); };
    on(card, "mouseleave", agendar);
    on(document, "keydown", (e) => { if (e.key === "Escape") fechar(); });
    window.addEventListener("scroll", (e) => { if (!fixo && !card.contains(e.target)) posicionar(); }, { capture: true, signal: abort.signal });
    on(window, "resize", posicionar);
    const de = (e, k) => salvas.filter((a) => a.pedido_id === e.id && a.categoria === k);
    const marcar = (td, e, k) => {
      const tem = de(e, k).length > 0;
      td.classList.toggle("fdm-salva", tem);
      td.querySelector(".fdm-salva-ic")?.remove();
      if (tem) td.insertAdjacentHTML("beforeend", '<i class="fdm-salva-ic" title="Tem análise salva" aria-label="Tem análise salva"></i>');
      if (tem || td.classList.contains("gr-ev-acima")) { td.tabIndex = 0; td.setAttribute("aria-haspopup", "dialog"); }
      else { td.removeAttribute("tabindex"); td.removeAttribute("aria-haspopup"); }
    };
    const base = lista.reduce((a, e) => a + e.receitaBruta, 0);
    const periodo = inicio.slice(5) === "01-01" && fim.slice(5) === "12-31" ? "Ano de " + inicio.slice(0, 4) : "Mês " + inicio.slice(5, 7) + "/" + inicio.slice(0, 4);
    const abrir = (td, e, k, prender = false) => {
      if (!ativo || (!td.classList.contains("gr-ev-acima") && !de(e, k).length)) return;
      if (fixo && atual !== td && !prender) return;
      clearTimeout(timer); if (prender) fixo = true; atual = td;
      const valor = e.custos[k] || 0, percentual = pct(valor, e.receitaBruta);
      const total = lista.reduce((a, p) => a + (p.custos[k] || 0), 0), media = pct(total, base), delta = (percentual || 0) - (media || 0);
      const n = lista.length || 1, mediaValor = total / n, mediaReceita = base / n;
      const serie = lista.slice().sort((a, b) => String(a.data_evento).localeCompare(String(b.data_evento)));
      const pos = serie.indexOf(e), ini = Math.max(0, Math.min(pos - 5, serie.length - 12));
      const visiveis = serie.slice(ini, ini + 12), max = Math.max(1, media || 0, ...visiveis.map((p) => pct(p.custos[k] || 0, p.receitaBruta) || 0));
      const bw = 420 / Math.max(1, visiveis.length), y = (p) => 74 - (p || 0) / max * 70;
      const grafico = '<svg viewBox="0 0 420 94" class="fdm-cartao-graf" role="img" aria-label="Percentual do custo por pedido">' + visiveis.map((p, i) => '<rect x="' + (i * bw + 3) + '" y="' + y(pct(p.custos[k] || 0, p.receitaBruta)) + '" width="' + Math.max(1, bw - 6) + '" height="' + (74 - y(pct(p.custos[k] || 0, p.receitaBruta))) + '" rx="2" fill="' + (p.id === e.id ? '#c4302b' : '#c9d3e0') + '"/><text x="' + (i * bw + bw / 2) + '" y="88" text-anchor="middle">' + esc(p.numero_pedido) + '</text>').join("") + '<line x1="0" x2="420" y1="' + y(media) + '" y2="' + y(media) + '" stroke="#6b6b6b" stroke-dasharray="4 3"/></svg>';
      const historico = de(e, k).map((a) => '<div class="fdm-salva-item"><p>' + esc(a.texto) + '</p><small>' + esc([a.por, a.em ? new Date(a.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : ""].filter(Boolean).join(" · ")) + ' <button type="button" class="fin-link" data-ev-excluir="' + esc(a.id) + '">Excluir</button></small></div>').join("");
      card.innerHTML = '<div class="fdm-cartao-cab"><div><b>' + esc(nomeCategoria(k)) + '</b><small>Pedido ' + esc(e.numero_pedido) + ' · ' + esc(e.cliente_nome) + ' · ' + periodo + '</small></div><button type="button" class="fdm-pin' + (fixo ? ' ativo' : '') + '" aria-pressed="' + fixo + '" aria-label="Fixar cartão" title="Fixar cartão"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76V6h6v4.76l2.4 2.6A1 1 0 0 1 16.66 15H7.34a1 1 0 0 1-.74-1.64z"/><path d="M8 3h8"/></svg></button><button type="button" class="fdm-fechar" aria-label="Fechar">×</button></div>' +
        '<div class="fdm-cartao-num"><div class="mes"><span>Neste pedido</span><strong>' + fmt(percentual) + '</strong><small>' + brl(valor) + '</small></div><div><span>Média do período</span><strong>' + fmt(media) + '</strong><small>' + brl(mediaValor) + '</small></div><div class="dif"><span>Diferença</span><strong>' + (delta > 0 ? '+' : '') + delta.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + ' p.p.</strong></div></div>' + grafico +
        '<p class="fdm-cartao-leg">Receita bruta do pedido ' + brl(e.receitaBruta) + '. Média ponderada de ' + n + ' evento(s): custo total ÷ receita bruta total. Barras por número do pedido.</p>' +
        (erroLista ? '<p class="gr-ev-erro">' + esc(erroLista) + '</p>' : '') + (historico ? '<div class="fdm-cartao-salvas"><span class="fdm-salvas-rot">Análises salvas</span>' + historico + '</div>' : '') + '<button type="button" class="fin-btn fdm-cartao-clara">Pedir à Clara para analisar este pedido</button>';
      card.hidden = false; card.classList.toggle("fixo", fixo);
      posicionar();
      card.querySelector(".fdm-pin").onclick = () => { fixo = !fixo; abrir(td, e, k); };
      card.querySelector(".fdm-fechar").onclick = fechar;
      card.querySelector(".fdm-cartao-clara").onclick = () => analisar(td, e, k, percentual, media, mediaValor, mediaReceita);
      card.querySelectorAll("[data-ev-excluir]").forEach((b) => b.onclick = async () => {
        if (!(await (window.confirmarGlobal ? window.confirmarGlobal("Excluir esta análise salva?") : confirm("Excluir esta análise salva?")))) return;
        b.disabled = true;
        try { await rpc("fin_evento_analise_excluir", { p_empresa: empresa, p_id: b.dataset.evExcluir }); salvas = salvas.filter((a) => a.id !== b.dataset.evExcluir); if (!ativo) return; marcar(td, e, k); if (td.classList.contains("gr-ev-acima") || de(e, k).length) abrir(td, e, k); else fechar(); }
        catch (err) { b.disabled = false; ctx.avisar(err.message, "Lucro por evento", "erro"); }
      });
    };
    async function analisar(td, e, k, percentual, media, mediaValor, mediaReceita) {
      fechar();
      const tr = td.closest("tr"), prox = tr.nextElementSibling;
      if (prox?.classList.contains("gr-ev-analise")) prox.remove();
      const linha = document.createElement("tr"); linha.className = "fdm-clara gr-ev-analise";
      linha.innerHTML = '<td colspan="' + tr.children.length + '"><div class="fdm-clara-caixa"><span class="fdm-clara-rot">Clara · Pedido ' + esc(e.numero_pedido) + ' · ' + esc(nomeCategoria(k)) + '</span><span class="fdm-clara-txt">Analisando os lançamentos…</span><button type="button" class="fdm-clara-x" aria-label="Fechar">×</button></div></td>';
      tr.after(linha); linha.querySelector(".fdm-clara-x").onclick = () => linha.remove();
      linha.querySelector(".fdm-clara-caixa").style.width = Math.max(240, host.querySelector(".gr-rolar").clientWidth - 24) + "px";
      const txt = linha.querySelector(".fdm-clara-txt");
      const fontes = custos.filter((c) => c.pedido_id === e.id && c.categoria === k);
      const comparaveis = lista.filter((p) => p.id !== e.id).sort((a, b) => (b.custos[k] || 0) - (a.custos[k] || 0)).slice(0, 20);
      const texto = 'Analise a mini DRE do pedido ' + e.numero_pedido + ' (' + e.cliente_nome + ') em ' + e.data_evento + '. Custo: ' + nomeCategoria(k) + '. Período de comparação: ' + inicio + ' a ' + fim + '.\n' +
        'Receita bruta: ' + brl(e.receitaBruta) + '; receita após descontos e ajustes: ' + brl(e.receita) + '; custo: ' + brl(e.custos[k] || 0) + ' (' + fmt(percentual) + ' da receita bruta). Média ponderada do período, incluindo este pedido: ' + fmt(media) + '; custo médio por evento: ' + brl(mediaValor) + '; receita bruta média: ' + brl(mediaReceita) + '.\n' +
        'Lançamentos deste custo no pedido:\n' + fontes.map((c) => '- ' + brl(c.valor) + ' · ' + c.descricao).join('\n') + '\nOutros pedidos:\n' + comparaveis.map((p) => 'Pedido ' + p.numero_pedido + ': custo ' + brl(p.custos[k] || 0) + ', receita bruta ' + brl(p.receitaBruta) + ', percentual ' + fmt(pct(p.custos[k] || 0, p.receitaBruta))).join('\n') +
        '\nExplique se o percentual elevado vem de custo maior ou receita menor. Cite os valores e lançamentos fornecidos; não invente causas. Custos ainda não revisados podem estar incompletos. Responda em no máximo 2 frases curtas, sem títulos nem listas.';
      try {
        const { data, error } = await S.sb.functions.invoke("financeiro-assistente", { body: { action: "conversar", empresa_id: empresa, mensagens: [{ role: "user", content: texto }] } });
        if (error || data?.erro || !data?.resposta) throw new Error(data?.erro || error?.message || "Sem resposta.");
        if (!ativo || !linha.isConnected) return;
        const resposta = String(data.resposta).replace(/\*\*|__|#+\s?|^\s*[-•]\s+/gm, "").replace(/\s*\n+\s*/g, " ").trim();
        txt.textContent = resposta; txt.title = "Clique para ver tudo"; txt.onclick = () => linha.classList.toggle("aberta");
        const bs = document.createElement("button"); bs.type = "button"; bs.className = "fdm-clara-salvar"; bs.textContent = "Salvar análise";
        linha.querySelector(".fdm-clara-x").before(bs);
        bs.onclick = async () => {
          bs.disabled = true; bs.textContent = "Salvando…";
          try {
            const id = await rpc("fin_evento_analise_salvar", { p_empresa: empresa, p_pedido: e.id, p_categoria: k, p_inicio: inicio, p_fim: fim, p_percentual: percentual, p_media: media, p_valor: e.custos[k] || 0, p_texto: resposta });
            salvas.unshift({ id, pedido_id: e.id, categoria: k, texto: resposta, em: new Date().toISOString(), por: sessionStorage.getItem("usuario_nome") || "" });
            if (!ativo) return; marcar(td, e, k); bs.textContent = "Salva ✓"; bs.classList.add("ok");
          } catch (err) { bs.disabled = false; bs.textContent = "Salvar análise"; ctx.avisar("Não foi possível salvar: " + err.message, "Lucro por evento", "erro"); }
        };
      } catch (err) { txt.textContent = "A Clara não conseguiu responder agora: " + err.message; }
    }
    const cells = [...host.querySelectorAll("[data-gr-ev-variacao]")];
    cells.forEach((td) => {
      const [id, k] = td.dataset.grEvVariacao.split("|"), e = lista.find((p) => p.id === id); if (!e) return;
      on(td, "mouseenter", () => { clearTimeout(timer); timer = setTimeout(() => abrir(td, e, k), 100); });
      on(td, "focus", () => { if (td.matches(":focus-visible")) abrir(td, e, k); }); on(td, "mouseleave", agendar);
      on(td, "click", () => abrir(td, e, k, true));
      on(td, "keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); abrir(td, e, k, true); } });
      marcar(td, e, k);
    });
    rpc("fin_evento_analises_lista", { p_empresa: empresa, p_inicio: inicio, p_fim: fim }).then((dados) => {
      if (!ativo) return; salvas = dados || [];
      cells.forEach((td) => { const [id, k] = td.dataset.grEvVariacao.split("|"); const e = lista.find((p) => p.id === id); if (e) marcar(td, e, k); });
    }).catch(() => { erroLista = "Não foi possível carregar as análises salvas. Reabra a aba para tentar novamente."; });
  }
  window.FinanceiroEventoAnalises = { ligar, fechar: () => limpar() };
})();
