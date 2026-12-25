// Central de Ajuda (dez/2026, copiada da Tecnoweld): as apostilas de cada módulo, com o passo a passo e as imagens.
// O conteúdo vem de ajuda-manual.js, gerado de docs/ajuda/*.md por Scripts/build-ajuda.mjs: editar lá, nunca aqui.
// Endereço: ajuda.html#/<modulo>/<secao>. Imprimir: capa com a logo e as cores da empresa de quem imprime.
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const modules = Array.isArray(window.ACERVO_AJUDA) ? window.ACERVO_AJUDA : [];
  const byId = Object.fromEntries(modules.map((m) => [m.id, m]));
  const st = { module: null, query: "" };

  // Caminho do pedido (tela inicial): cada passo abre a apostila.
  const FLOW = [
    ["Pedido", "pedido", "Orçamento, pré-reserva e reserva"],
    ["Financeiro do pedido", "pedido", "Parcelas e link de pagamento"],
    ["Painel Logístico", "painel-logistico", "Escala da equipe e caminhões"],
    ["Triagem", "triagem", "Separa os itens"],
    ["Expedição", "expedicao", "Confere o carregamento"],
    ["Entrega", "app-montador", "Montagem e conferência no local"],
    ["Coleta", "app-montador", "Desmontagem e contagem"],
    ["Triagem da volta", "triagem", "Confere o que voltou"],
    ["Posição final", "financeiro", "Cobra avarias e fecha"],
    ["Pós-venda", "pos-venda", "Liga para o cliente"],
  ];

  const plain = (md) => md.replace(/`([^`]*)`/g, "$1").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\*\*|__|\*|_/g, "").replace(/^\s*[-|>#]+\s*/gm, "").replace(/\|/g, " ").replace(/<[^>]+>/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
  const slug = (text) => fold(plain(text)).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "secao";

  function buildSections(mod) {
    const used = {}; const out = []; let cur = null;
    mod.md.split(/\r?\n/).forEach((line) => {
      const h = /^(#{1,4})\s+(.*)$/.exec(line);
      if (h) {
        let id = slug(h[2]);
        used[id] = (used[id] || 0) + 1;
        if (used[id] > 1) id += `-${used[id]}`;
        cur = { level: h[1].length, title: plain(h[2]).trim(), id, text: "" };
        out.push(cur);
      } else if (cur) cur.text += `${line}\n`;
    });
    out.forEach((s) => { s.plain = plain(s.text).replace(/\s+/g, " ").trim(); s.search = fold(`${s.title} ${s.plain}`); });
    return out;
  }
  modules.forEach((m) => { m.sections = buildSections(m); });

  const ACC = { a: "aáàâãä", e: "eéèêë", i: "iíìîï", o: "oóòôõö", u: "uúùûü", c: "cç", n: "nñ" };
  const termRegex = (terms) => new RegExp(terms.map((t) => [...t].map((ch) => (ACC[ch] ? `[${ACC[ch]}]` : ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("")).join("|"), "gi");
  const termsOf = (q) => fold(q).split(/\s+/).filter((t) => t.length >= 2);

  function search(q) {
    const terms = termsOf(q);
    if (!terms.length) return [];
    const phrase = fold(q).trim();
    const hits = [];
    modules.forEach((m) => {
      const label = fold(m.label);
      m.sections.forEach((s) => {
        const hay = `${label} ${s.search}`;
        if (!terms.every((t) => hay.includes(t))) return;
        const head = fold(s.title);
        let score = 0;
        terms.forEach((t) => { if (head.includes(t)) score += 6; if (label.includes(t)) score += 2; score += Math.min(4, s.search.split(t).length - 1); });
        if (s.search.includes(phrase)) score += 10;
        hits.push({ m, s, score });
      });
    });
    return hits.sort((a, b) => b.score - a.score).slice(0, 60);
  }

  function snippet(text, terms) {
    if (!text) return "";
    const m = termRegex(terms).exec(text);
    const start = m ? Math.max(0, m.index - 70) : 0;
    let part = text.slice(start, start + 230);
    if (start > 0) part = `…${part}`;
    if (start + 230 < text.length) part += "…";
    return esc(part).replace(termRegex(terms.map(fold)), (x) => `<mark>${x}</mark>`);
  }

  // ---------- menu lateral ----------
  function renderNav() {
    const counts = {};
    if (st.query) search(st.query).forEach((h) => { counts[h.m.id] = (counts[h.m.id] || 0) + 1; });
    const groups = [];
    modules.forEach((m) => { let g = groups.find((x) => x.name === m.group); if (!g) groups.push((g = { name: m.group, items: [] })); g.items.push(m); });
    $("helpNav").innerHTML = `<a class="help-nav-home${!st.module && !st.query ? " is-on" : ""}" href="#/">Início</a>` + groups.map((g) => `
      <div class="help-nav-group"><h3>${esc(g.name)}</h3>${g.items.map((m) => {
        const on = st.module === m.id;
        const dim = st.query && !counts[m.id];
        const subs = on && !st.query ? `<div class="help-nav-subs">${m.sections.filter((s) => s.level === 3).map((s) => `<a href="#/${m.id}/${s.id}">${esc(s.title)}</a>`).join("")}</div>` : "";
        return `<a class="help-nav-item${on ? " is-on" : ""}${dim ? " is-dim" : ""}" href="#/${m.id}"><span>${esc(m.label)}</span>${st.query && counts[m.id] ? `<b>${counts[m.id]}</b>` : ""}</a>${subs}`;
      }).join("")}</div>`).join("");
  }

  function cardSummary(m) {
    return m.sections.filter((s) => s.level === 3 && /^\d+\./.test(s.title)).slice(0, 4).map((s) => s.title.replace(/^\d+\.\s*/, "")).join(" · ");
  }

  function renderHome() {
    $("helpPrintBtn").hidden = true;
    const groups = [...new Set(modules.map((m) => m.group))];
    $("helpContent").innerHTML = `
      <div class="help-home">
        <section>
          <h2>Do pedido ao pós-venda</h2>
          <p class="help-lead">O caminho de um pedido dentro do sistema. Clique num passo para abrir a apostila.</p>
          <ol class="help-flow">${FLOW.filter(([, id]) => byId[id]).map(([t, id, d], i) => `<li><a href="#/${id}"><span>${i + 1}</span><strong>${esc(t)}</strong><small>${esc(d)}</small></a></li>`).join("")}</ol>
        </section>
        ${groups.map((g) => `<section><h2>${esc(g)}</h2><div class="help-cards">${modules.filter((m) => m.group === g).map((m) => `
          <a class="help-card" href="#/${m.id}"><div><strong>${esc(m.label)}</strong><small>${esc(cardSummary(m))}</small></div></a>`).join("")}</div></section>`).join("")}
        <section class="help-tip"><p><strong>Dica:</strong> apareceu uma mensagem? Copie o texto dela e cole na pesquisa ao lado. Cada apostila tem uma tabela com a mensagem, o que quer dizer e o que fazer.</p></section>
      </div>`;
  }

  function renderModule(id, sectionId) {
    const m = byId[id];
    if (!m) return renderHome();
    $("helpPrintBtn").hidden = false;
    const idx = modules.indexOf(m);
    const prev = modules[idx - 1], next = modules[idx + 1];
    const html = window.marked ? window.marked.parse(m.md, { gfm: true, breaks: false }) : `<pre>${esc(m.md)}</pre>`;
    $("helpContent").innerHTML = `
      <nav class="help-crumbs"><a href="#/">Início</a><span>›</span><span>${esc(m.group)}</span><span>›</span><strong>${esc(m.label)}</strong></nav>
      <article class="help-article">${html}</article>
      <footer class="help-pager">${prev ? `<a href="#/${prev.id}"><small>Anterior</small><strong>${esc(prev.label)}</strong></a>` : "<span></span>"}${next ? `<a class="is-next" href="#/${next.id}"><small>Próximo</small><strong>${esc(next.label)}</strong></a>` : ""}</footer>`;
    const article = $("helpContent").querySelector(".help-article");
    article.querySelectorAll("h1,h2,h3,h4").forEach((h, i) => { if (m.sections[i]) h.id = m.sections[i].id; });
    decorate(article);
    article.querySelectorAll("img").forEach((img) => { img.loading = "lazy"; img.title = "Clique para ver maior"; img.addEventListener("click", () => zoom(img.src)); });
    article.querySelectorAll("table").forEach((t) => { const w = document.createElement("div"); w.className = "help-tabela"; t.replaceWith(w); w.appendChild(t); });
    article.querySelectorAll("a[href^='http']").forEach((a) => { a.target = "_blank"; a.rel = "noopener"; });
    if (st.pendingHighlight) { highlight(article, st.pendingHighlight); st.pendingHighlight = null; }
    const target = sectionId && article.querySelector(`#${CSS.escape(sectionId)}`);
    if (target) { target.scrollIntoView({ block: "start" }); target.classList.add("is-target"); setTimeout(() => target.classList.remove("is-target"), 2200); }
    else window.scrollTo(0, 0);
  }

  function zoom(src) {
    const d = document.createElement("dialog");
    d.className = "help-zoom";
    d.innerHTML = `<img src="${esc(src)}" alt=""><button type="button" aria-label="Fechar">×</button>`;
    document.body.appendChild(d);
    d.addEventListener("close", () => d.remove());
    d.addEventListener("click", () => d.close());
    d.showModal();
  }

  // Formato de apostila: ficha da lição, tabela Nº | O que fazer | Onde, Resultado esperado / Atenção e "Confira se aprendeu".
  function decorate(root) {
    root.querySelectorAll("blockquote").forEach((bq) => {
      const t = bq.textContent.trim();
      if (/^Para que serve/i.test(t)) {
        bq.className = "ap-ficha";
        bq.querySelectorAll("p").forEach((p0) => { p0.innerHTML = p0.innerHTML.replace(/\s*<strong>(Quem faz:|Antes de começar:|Onde fica:|Quando:)/g, "<br><strong>$1"); });
      } else if (/^Resultado esperado/i.test(t)) bq.className = "ap-ok";
      else if (/^(Atenção|Cuidado)/i.test(t)) bq.className = "ap-warn";
      else if (/^Dica/i.test(t)) bq.className = "ap-dica";
      else bq.className = bq.className || "ap-note";
    });
    root.querySelectorAll("table").forEach((tb) => {
      const hs = [...tb.querySelectorAll("thead th")].map((th) => th.textContent.trim());
      if (hs[0] === "Nº" && /Onde/.test(hs[2] || "")) {
        tb.classList.add("ap-steps");
        tb.querySelectorAll("tbody tr").forEach((tr) => {
          const c = tr.children[0]; if (c) c.innerHTML = `<span class="ap-n">${c.textContent.trim()}</span>`;
          const acao = tr.children[1]?.querySelector("strong");
          const antes = acao ? [...tr.children[1].childNodes].slice(0, [...tr.children[1].childNodes].indexOf(acao)).map((n) => n.textContent).join("").trim() : "x";
          if (acao && !antes) { acao.classList.add("ap-acao"); if (acao.nextSibling?.nodeName === "BR") acao.nextSibling.remove(); }
        });
      } else if (/^Mensagem|^O que aparece|^Problema/.test(hs[0] || "")) tb.classList.add("ap-erros");
    });
    root.querySelectorAll("ul").forEach((ul) => { if (ul.querySelector("input[type=checkbox]")) { ul.classList.add("ap-check"); ul.querySelectorAll("input").forEach((i) => { i.disabled = false; }); } });
  }

  // ---------- impressão das apostilas ----------
  const APOSTILA_CSS = `
#ajudaImpressao .ap-doc{width:194mm;margin:0 auto;font-family:Inter,Arial,sans-serif;font-size:9.6pt;line-height:1.45;color:#1f2733;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{size:A4;margin:8mm 8mm 11mm;@bottom-right{content:"Página " counter(page) " de " counter(pages);font:7pt Inter,Arial,sans-serif;color:#6b7280}}
@page apcapa{margin:0;@bottom-right{content:none}}
@page apbranco{margin:0;@bottom-right{content:none}}
#ajudaImpressao .ap-doc.ap-folha{display:flow-root;break-inside:avoid;break-after:page;margin:0 auto}
@media print{#ajudaImpressao .ap-doc.ap-folha{height:276mm}}
#ajudaImpressao .ap-folha>.ap-corpo:first-child>:first-child,#ajudaImpressao .ap-folha>.ap-corpo:first-child>.ap-abre:first-child>h3,#ajudaImpressao .ap-folha>.ap-fim:first-child h3{margin-top:0}
#ajudaImpressao .ap-branco{page:apbranco;break-before:page;break-after:page;height:200mm;margin:0}
#ajudaImpressao .ap-cover{page:apcapa;position:relative;width:210mm;height:296mm;margin:0;break-after:page;display:flex;flex-direction:column;overflow:hidden;background:#fff;font-family:Inter,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
#ajudaImpressao .ap-doc+.ap-cover{break-before:page}
#ajudaImpressao .ap-cover-top{flex:1 1 auto;background:var(--apc-dark);color:#fff;padding:16mm 18mm;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
#ajudaImpressao .ap-cover-logo{margin-bottom:20mm;display:flex;justify-content:center}
#ajudaImpressao .ap-cover-logo img{display:block;width:auto;height:auto;max-height:28mm;max-width:95mm;object-fit:contain;filter:brightness(0) invert(1)}
#ajudaImpressao .ap-cover-logo img.is-quadrada{width:90mm;height:26mm;max-height:none;object-fit:cover;object-position:center 49%}
#ajudaImpressao .ap-cover-logo strong{font-size:22pt;color:#fff;letter-spacing:.06em}
#ajudaImpressao .ap-cover-kicker{font-size:11pt;font-weight:700;letter-spacing:.28em;text-transform:uppercase;color:var(--apc-accent-claro)}
html:root:is(#aj,#aj,#aj,#aj,#aj,html) #ajudaImpressao .ap-cover-top h1{margin:6mm 0 0!important;font:800 40pt/1.05 Inter,Arial,sans-serif!important;color:#fff!important;letter-spacing:-.01em!important;text-transform:none!important;text-align:center!important}
html:root:is(#aj,#aj,#aj,#aj,#aj,html) #ajudaImpressao :is(h2,h3,h4){font-family:Inter,Arial,sans-serif!important;text-transform:none!important;letter-spacing:0!important;text-align:left!important}
#ajudaImpressao .ap-cover-sub{margin:5mm 0 0;font-size:13pt;color:rgba(255,255,255,.82)}
#ajudaImpressao .ap-cover-tags{display:flex;flex-wrap:wrap;justify-content:center;gap:3mm;margin-top:12mm}
#ajudaImpressao .ap-cover-tags span{padding:2mm 4mm;border:1px solid rgba(255,255,255,.4);border-radius:20mm;font-size:9.5pt;color:#fff}
#ajudaImpressao .ap-cover-band{display:flex;height:12mm}
#ajudaImpressao .ap-cover-band i{flex:0 0 72%;background:var(--apc-dark);filter:brightness(1.3)}
#ajudaImpressao .ap-cover-band i+i{flex:1 1 auto;background:var(--apc-accent);filter:none}
#ajudaImpressao .ap-cover-bottom{display:grid;grid-template-columns:auto 1fr auto 50mm;align-items:end;gap:3mm;padding:10mm 15mm 12mm}
#ajudaImpressao .ap-cover-bottom span{font-size:8pt;letter-spacing:.12em;text-transform:uppercase;color:#6b7789}
#ajudaImpressao .ap-cover-bottom b{display:block;border-bottom:1px solid #9aa4b2;height:7mm}
#ajudaImpressao .ap-head{display:flex;justify-content:space-between;align-items:center;gap:10mm;padding-bottom:3mm;border-bottom:2px solid var(--apc-dark);margin-bottom:3mm}
#ajudaImpressao .ap-head img{max-height:11mm;max-width:50mm;object-fit:contain}
#ajudaImpressao .ap-head img.is-quadrada{width:42mm;height:11mm;max-height:none;object-fit:cover;object-position:center 49%}
#ajudaImpressao .ap-head span{font-size:8pt;color:#6b7789;text-transform:uppercase;letter-spacing:.1em}
#ajudaImpressao .ap-capa h2{font-size:15pt;margin:4mm 0 2mm;color:var(--apc-dark)}
#ajudaImpressao .ap-capa p{margin:2px 0;color:#4a5565}
#ajudaImpressao .ap-aviso{margin:10px 0 0;padding:8px 11px;border-radius:6px;background:#f3f5f8;color:#4a5565;font-size:8.6pt}
#ajudaImpressao .ap-indice{margin:2mm 0 0;padding:0;list-style:none;columns:2;column-gap:10mm}
#ajudaImpressao .ap-indice li{padding:2.5px 0;border-bottom:1px solid #e4e7ec;break-inside:avoid}
#ajudaImpressao .ap-corpo h2{font-size:12.5pt;margin:5mm 0 2mm;color:var(--apc-dark);break-after:avoid}
#ajudaImpressao .ap-corpo h3{display:flex;align-items:center;gap:8px;font-size:12.5pt;margin:6mm 0 2mm;padding:0 0 1.5mm;border-bottom:2px solid #d0d5dd;color:var(--apc-dark);break-after:avoid}
#ajudaImpressao .ap-corpo h3::before{content:"";width:4px;height:15px;border-radius:2px;background:var(--apc-accent)}
#ajudaImpressao .ap-corpo h4{font-size:10.5pt;margin:4mm 0 1.5mm;color:var(--apc-dark);break-after:avoid}
#ajudaImpressao .ap-corpo p{margin:0 0 2mm}
#ajudaImpressao .ap-corpo blockquote{margin:2mm 0;padding:2mm 3.2mm;border-radius:5px;background:#f3f5f8;break-inside:avoid}
#ajudaImpressao .ap-corpo blockquote p{margin:0 0 3px}
#ajudaImpressao .ap-corpo ul,#ajudaImpressao .ap-corpo ol{padding-left:5mm;margin:1mm 0 2mm}
#ajudaImpressao .ap-corpo table{width:100%;border-collapse:collapse;font-size:8.4pt}
#ajudaImpressao .ap-corpo td,#ajudaImpressao .ap-corpo th{border:1px solid #d0d5dd;padding:4px 6px;text-align:left;vertical-align:top}
#ajudaImpressao .ap-corpo th{background:var(--apc-dark)!important;color:#fff!important;font-weight:600}
#ajudaImpressao .ap-corpo tr{break-inside:avoid}
#ajudaImpressao .ap-corpo blockquote.ap-ficha{background:var(--apc-soft);border:1px solid #d0d5dd;font-size:8.8pt;line-height:1.4;break-after:avoid}
#ajudaImpressao .ap-corpo blockquote.ap-ficha strong{color:var(--apc-dark)}
#ajudaImpressao .ap-corpo blockquote.ap-ok{background:#e9f7ef;border:1px solid #b7e1c6}
#ajudaImpressao .ap-corpo blockquote.ap-ok strong{color:#1e7a43}
#ajudaImpressao .ap-corpo blockquote.ap-warn{background:#fff6e5;border:1px solid #f2d39a}
#ajudaImpressao .ap-corpo blockquote.ap-warn strong{color:#9a5b00}
#ajudaImpressao .ap-corpo blockquote.ap-dica{background:#eef4fb;border:1px solid #c9daf0}
#ajudaImpressao .ap-corpo table.ap-steps{table-layout:fixed;margin:2mm 0}
#ajudaImpressao .ap-corpo table.ap-steps th:nth-child(1){width:10mm;text-align:center}
#ajudaImpressao .ap-corpo table.ap-steps th:nth-child(2){width:40%}
#ajudaImpressao .ap-corpo table.ap-steps td{padding:1.6mm 2mm;font-size:8.9pt;line-height:1.35}
#ajudaImpressao .ap-corpo table.ap-steps td:nth-child(1){text-align:center}
#ajudaImpressao .ap-corpo table.ap-steps td strong{color:var(--apc-dark)}
#ajudaImpressao .ap-corpo table.ap-steps td strong.ap-acao{display:block;margin-bottom:.8mm;font-size:9.3pt}
#ajudaImpressao .ap-corpo table.ap-steps td img{display:block;width:100%;height:auto;max-height:70mm;object-fit:contain;border:1px solid #cfd5dd;border-radius:3px}
#ajudaImpressao .ap-corpo .ap-n{display:inline-flex;align-items:center;justify-content:center;width:5.6mm;height:5.6mm;border-radius:50%;background:var(--apc-accent);color:#fff;font-weight:700;font-size:9pt}
#ajudaImpressao .ap-corpo ul.ap-check{list-style:none;padding-left:0}
#ajudaImpressao .ap-corpo ul.ap-check li{padding:1.2mm 0;border-bottom:1px dashed #d0d5dd}
#ajudaImpressao .ap-corpo ul.ap-check input{width:4mm;height:4mm;margin-right:2mm;vertical-align:-.6mm}
#ajudaImpressao .ap-corpo .ap-abre{break-inside:avoid}
#ajudaImpressao .ap-fim{break-inside:avoid}
#ajudaImpressao .ap-foot{display:flex;justify-content:space-between;margin-top:5mm;padding-top:2mm;border-top:1px solid #d0d5dd;color:#6b7789;font-size:7.5pt}`;

  const apostilas = () => modules.filter((m) => /!\[/.test(m.md || ""));

  // FRENTE E VERSO: toda capa cai na frente de uma folha e o verso dela fica em branco. O conteúdo é montado
  // aqui já em folhas A4 (.ap-folha): uma folha montada = uma página impressa (o Chrome não respeita break-before:right).
  const FOLHA_MM = 276;
  function medirPedacos(d) {
    const pedacos = [];
    const add = (els, corpo, extra = {}) => pedacos.push({ els, corpo, topo: els[0].getBoundingClientRect().top, base: els[els.length - 1].getBoundingClientRect().bottom, ...extra });
    [...d.children].forEach((bloco) => {
      if (!bloco.matches(".ap-corpo")) { add([bloco], false); return; }
      let titulo = [];
      [...bloco.children].forEach((el) => {
        if (el.matches("h2, h3, h4, .ap-abre")) { titulo.push(el); return; }
        const tabela = el.matches("table");
        const linhas = tabela ? [...(el.tBodies[0]?.rows || [])] : el.matches("ul, ol") ? [...el.children] : [];
        if (!linhas.length) add([...titulo, el], true);
        else {
          const cab = tabela ? el.tHead : null;
          const grupo = { el, tabela, cabAlt: cab ? cab.getBoundingClientRect().height : 0, larguras: cab ? [...cab.rows[0].cells].map((c) => c.getBoundingClientRect().width) : [] };
          linhas.forEach((ln, n) => {
            add([ln], true, { grupo, n, titulo: n ? [] : titulo });
            if (!n) pedacos[pedacos.length - 1].topo = (titulo[0] || el).getBoundingClientRect().top;
          });
        }
        titulo = [];
      });
      if (titulo.length) add(titulo, true);
    });
    return pedacos;
  }
  function montarFolhas(d, pedacos) {
    const max = ((FOLHA_MM - 2.5) * 96) / 25.4;
    const folhas = [];
    let folha = null; let corpo = null; let topo = 0; let extra = 0; let parte = null; let grupoAtual = null;
    pedacos.forEach((p) => {
      if (!folha || p.base - topo + extra > max) {
        folha = document.createElement("div");
        folha.className = `${d.className} ap-folha`;
        folha.style.cssText = d.style.cssText;
        folhas.push(folha);
        corpo = null; grupoAtual = null;
        topo = p.topo;
        extra = p.grupo && p.n ? p.grupo.cabAlt + 18 : 0;
      }
      if (p.corpo && !corpo) { corpo = document.createElement("div"); corpo.className = "ap-corpo"; folha.append(corpo); }
      if (!p.corpo) { corpo = null; folha.append(...p.els); return; }
      if (!p.grupo) { corpo.append(...p.els); return; }
      if (grupoAtual !== p.grupo) {
        grupoAtual = p.grupo;
        const { el, tabela, larguras } = p.grupo;
        parte = el.cloneNode(false);
        if (tabela) {
          if (el.tHead) {
            const cab = el.tHead.cloneNode(true);
            [...cab.rows[0].cells].forEach((c, k) => { c.style.width = `${larguras[k]}px`; });
            parte.style.tableLayout = "fixed";
            parte.append(cab);
          }
          parte.append(document.createElement("tbody"));
        } else if (parte.matches("ol")) parte.start = p.n + 1;
        corpo.append(...p.titulo, parte);
      }
      (p.grupo.tabela ? parte.tBodies[0] : parte).append(...p.els);
    });
    d.replaceWith(...folhas);
    return folhas.length;
  }
  async function frenteVerso(area) {
    await Promise.all([400, 500, 600, 700, 800].map((w) => document.fonts.load(`${w} 12px Inter`).catch(() => {})));
    await document.fonts.ready;
    const branco = () => { const el = document.createElement("div"); el.className = "ap-branco"; return el; };
    const filhos = [...area.children];
    const medidas = new Map(filhos.filter((el) => el.matches(".ap-doc")).map((el) => [el, medirPedacos(el)]));
    let pagina = 0;
    filhos.forEach((el) => {
      if (el.matches(".ap-cover")) {
        if (pagina % 2) { el.before(branco()); pagina += 1; }
        el.after(branco());
        pagina += 2;
      } else if (medidas.has(el)) pagina += montarFolhas(el, medidas.get(el));
    });
  }

  // Identidade de quem imprime: logo e cores da empresa logada (Parâmetros › Identidade visual).
  let marcaPromise = null;
  function marca() {
    if (marcaPromise) return marcaPromise;
    marcaPromise = (async () => {
      const m = { nome: "", logo: "", dark: "#5a5a55", accent: "#7d603d" };
      try {
        if (window.aguardarContexto) await window.aguardarContexto();
        const empresa = window.__CONTEXT?.empresa_id || sessionStorage.getItem("empresa_id") || localStorage.getItem("acervo_ultima_empresa");
        const sb = window.supabaseClient;
        if (empresa) {
          try { const c = JSON.parse(localStorage.getItem(`easyloc_theme_${empresa}`) || "null"); if (c) { m.logo = c.logo_url || ""; if (/^#[0-9a-f]{6}$/i.test(c.cor_sidebar || "")) m.dark = c.cor_sidebar; if (/^#[0-9a-f]{6}$/i.test(c.cor_destaque || "")) m.accent = c.cor_destaque; } } catch (_) {}
          if (sb) {
            const [{ data: cfg }, { data: emp }] = await Promise.all([
              sb.from("configuracoes_empresa").select("logo_url,cor_sidebar,cor_destaque").eq("empresa_id", empresa).maybeSingle(),
              sb.from("empresas").select("nome,logo_url").eq("id", empresa).maybeSingle(),
            ]);
            m.nome = emp?.nome || "";
            m.logo = cfg?.logo_url || emp?.logo_url || m.logo;
            if (/^#[0-9a-f]{6}$/i.test(cfg?.cor_sidebar || "") && cfg.cor_sidebar.toLowerCase() !== "#290610") m.dark = cfg.cor_sidebar;
            if (/^#[0-9a-f]{6}$/i.test(cfg?.cor_destaque || "")) m.accent = cfg.cor_destaque;
          }
        }
      } catch (e) { console.warn("[ajuda] marca", e); }
      m.claro = misturar(m.accent, "#ffffff", 0.45);
      m.soft = misturar(m.dark, "#ffffff", 0.92);
      return m;
    })();
    return marcaPromise;
  }
  function misturar(a, b, t) {
    const h = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
    const [r1, g1, b1] = h(a), [r2, g2, b2] = h(b);
    return "#" + [r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  }

  function apostilaHtml(m, b) {
    const tmp = document.createElement("div");
    tmp.innerHTML = window.marked ? window.marked.parse(m.md, { gfm: true, breaks: false }) : `<pre>${esc(m.md)}</pre>`;
    tmp.querySelector("h1")?.remove();
    decorate(tmp);
    tmp.querySelectorAll("h3").forEach((h) => {
      const partes = [h];
      let n = h.nextElementSibling;
      while (n && !n.matches("table, h3")) { partes.push(n); n = n.nextElementSibling; }
      if (!n || !n.matches("table.ap-steps") || partes.length > 3) return;
      const box = document.createElement("div");
      box.className = "ap-abre";
      h.before(box);
      box.append(...partes);
    });
    tmp.querySelectorAll("img").forEach((img) => { img.removeAttribute("loading"); img.src = new URL(img.getAttribute("src"), location.href).href; });
    tmp.querySelectorAll("strong.ap-acao").forEach((s) => { const n = s.nextSibling; if (n && n.nodeType === 3) n.textContent = n.textContent.replace(/^\s*[,.;:]\s*/, ""); });
    const h3s = [...tmp.querySelectorAll("h3")];
    const tarefas = h3s.map((h) => `<li>${esc(h.textContent)}</li>`).join("");
    const licoes = h3s.filter((h) => /^\d+\./.test(h.textContent.trim())).length;
    const hoje = new Date().toLocaleDateString("pt-BR");
    const logo = b.logo ? `<img src="${esc(b.logo)}" alt="" onload="if(this.naturalWidth/this.naturalHeight<1.6)this.classList.add('is-quadrada')">` : "";
    const vars = `--apc-dark:${b.dark};--apc-accent:${b.accent};--apc-accent-claro:${b.claro};--apc-soft:${b.soft}`;
    const capa = `<section class="ap-cover" style="${vars}">
        <div class="ap-cover-top">
          <div class="ap-cover-logo">${logo || `<strong>${esc(b.nome)}</strong>`}</div>
          <div class="ap-cover-kicker">Apostila de treinamento</div>
          <h1>${esc(m.label)}</h1>
          <p class="ap-cover-sub">${esc(m.group)}${b.nome ? ` · ${esc(b.nome)}` : ""}</p>
          <div class="ap-cover-tags">${licoes ? `<span>${licoes} lições</span>` : ""}<span>Passo a passo com imagens</span><span>Erros comuns e exercícios</span></div>
        </div>
        <div class="ap-cover-band"><i></i><i></i></div>
        <div class="ap-cover-bottom"><span>Nome</span><b></b><span>Data</span><b></b></div>
      </section>`;
    const rodape = `<div class="ap-foot"><span>${esc(b.nome)}</span><span>Apostila · ${esc(m.label)}</span></div>`;
    const gl = h3s[h3s.length - 1];
    let fim = rodape;
    if (gl && /gloss/i.test(gl.textContent)) {
      const box = document.createElement("div");
      let n = gl;
      while (n) { const prox = n.nextSibling; box.append(n); n = prox; }
      fim = `<div class="ap-fim"><div class="ap-corpo">${box.innerHTML}</div>${rodape}</div>`;
    }
    return `${capa}
      <div class="ap-doc" style="${vars}">
        <div class="ap-head">${logo || `<strong>${esc(b.nome)}</strong>`}<span>Apostila · ${esc(m.label)}</span></div>
        <section class="ap-capa">
          <h2>Como usar esta apostila</h2>
          <p>Cada <b>lição</b> é uma tarefa do dia a dia. Ela começa dizendo para que serve, quem faz e o que precisa antes; depois vem a tabela com os passos na ordem.</p>
          <p>Siga os passos na ordem. Em cada imagem, o <b style="color:#e5191d">retângulo vermelho</b> mostra onde clicar ou digitar.</p>
          <p>Impressa em ${esc(hoje)}. A versão sempre atualizada fica no sistema, em <b>Geral → Central de Ajuda → ${esc(m.label)}</b>.</p>
          <p class="ap-aviso">As imagens foram tiradas de uma empresa de demonstração: os nomes de clientes, itens e números podem ser diferentes dos seus. As telas e os botões são os mesmos.</p>
          ${tarefas ? `<h2>Sumário</h2><ol class="ap-indice">${tarefas}</ol>` : ""}
        </section>
        <div class="ap-corpo">${tmp.innerHTML}</div>
        ${fim}
      </div>`;
  }

  async function printApostilas(lista) {
    if (!lista.length) return;
    const b = await marca();
    const area = $("ajudaImpressao");
    let estilo = $("ajudaImpressaoEstilo");
    if (!estilo) { estilo = document.createElement("style"); estilo.id = "ajudaImpressaoEstilo"; estilo.textContent = APOSTILA_CSS; document.head.appendChild(estilo); }
    if (!$("ajudaFonteInter")) { const l = document.createElement("link"); l.id = "ajudaFonteInter"; l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap"; document.head.appendChild(l); }
    area.innerHTML = lista.map((m) => apostilaHtml(m, b)).join("");
    area.classList.add("montando");
    document.documentElement.classList.add("ajuda-sem-zoom");
    await Promise.all([...area.querySelectorAll("img")].map((img) => (img.complete ? img.decode?.().catch(() => {}) : new Promise((r) => { img.onload = r; img.onerror = r; }))));
    await frenteVerso(area);
    area.classList.remove("montando");
    document.body.classList.add("imprimindo-apostila");
    const limpar = () => { document.body.classList.remove("imprimindo-apostila"); document.documentElement.classList.remove("ajuda-sem-zoom"); area.innerHTML = ""; window.removeEventListener("afterprint", limpar); };
    window.addEventListener("afterprint", limpar);
    window.print();
  }

  function highlight(root, terms) {
    const re = termRegex(terms);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((node) => {
      re.lastIndex = 0;
      if (!re.test(node.nodeValue)) return;
      const span = document.createElement("span");
      span.innerHTML = esc(node.nodeValue).replace(termRegex(terms), (x) => `<mark>${x}</mark>`);
      node.replaceWith(...span.childNodes);
    });
  }

  function renderResults() {
    $("helpPrintBtn").hidden = true;
    const hits = search(st.query);
    const terms = termsOf(st.query);
    $("helpContent").innerHTML = `
      <div class="help-results">
        <h2>${hits.length ? `${hits.length}${hits.length === 60 ? "+" : ""} resultado(s) para “${esc(st.query)}”` : `Nada encontrado para “${esc(st.query)}”`}</h2>
        ${hits.length ? "" : `<p class="help-lead">Tente outra palavra (o nome do botão ou da tela) ou menos palavras.</p>`}
        ${hits.map(({ m, s }) => `<a class="help-result" href="#/${m.id}/${s.id}" data-hl="1">
          <span class="help-result-path">${esc(m.label)}${s.level > 1 ? ` › ${esc(s.title)}` : ""}</span>
          <p>${snippet(s.plain, terms) || esc(s.title)}</p></a>`).join("")}
      </div>`;
    $("helpContent").querySelectorAll("[data-hl]").forEach((a) => a.addEventListener("click", () => { st.pendingHighlight = terms; }));
  }

  function route() {
    const [, id = "", sec = ""] = decodeURIComponent(location.hash.replace(/^#/, "")).split("/");
    if (id && st.query) { st.query = ""; $("helpSearch").value = ""; }
    st.module = byId[id] ? id : null;
    renderNav();
    if (st.query) renderResults();
    else if (st.module) renderModule(st.module, sec);
    else renderHome();
  }

  function init() {
    let timer = null;
    $("helpSearch").addEventListener("input", (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        st.query = e.target.value.trim();
        renderNav();
        if (st.query) renderResults(); else if (st.module) renderModule(st.module); else renderHome();
      }, 160);
    });
    $("helpSearch").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.target.value = ""; e.target.dispatchEvent(new Event("input")); } });
    $("helpPrintBtn").addEventListener("click", () => printApostilas([byId[st.module]].filter(Boolean)).catch((e) => { console.error(e); window.print(); }));
    const allBtn = $("helpPrintAllBtn");
    allBtn.hidden = !apostilas().length;
    allBtn.addEventListener("click", async () => {
      const texto = allBtn.textContent;
      allBtn.disabled = true;
      allBtn.textContent = `Preparando ${apostilas().length} apostilas…`;
      await new Promise((r) => setTimeout(r, 50));
      try { await printApostilas(apostilas()); } catch (e) { console.error(e); }
      allBtn.textContent = texto;
      allBtn.disabled = false;
    });
    marca();
    window.addEventListener("hashchange", route);
    // ?tela=<endereço da tela aberta> (botão "?" do menu): abre a apostila daquela tela.
    const tela = new URLSearchParams(location.search).get("tela");
    if (tela && !location.hash) {
      const m = modules.find((x) => x.tela && x.tela.split(",").some((t) => t.trim() && decodeURIComponent(tela).toLowerCase().includes(t.trim().toLowerCase())));
      if (m) history.replaceState(null, "", `#/${m.id}`);
    }
    const q = new URLSearchParams(location.search).get("q");
    if (q) { $("helpSearch").value = q; st.query = q; }
    route();
  }
  window.AcervoAjuda = { imprimir: (ids) => printApostilas((ids || []).map((i) => byId[i]).filter(Boolean)), modulos: () => modules.map((m) => m.id) };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
