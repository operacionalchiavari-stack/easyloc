/* Painel visual de "Minhas metas" (Central de Metas).
   MetasPainel.html(metas, ajuda) devolve o HTML do painel; MetasPainel.ligar(host) liga as dicas.
   ajuda = { hoje, indicador(chave), quem(meta), objetivo(meta), valor(v, unidade), data(v) } */
(function () {
  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pct = (v, d = 0) =>
    (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }) + "%";

  // Situação de cada meta (cor sempre acompanhada de ícone + nome)
  const SIT = {
    alcancada: { nome: "Objetivo alcançado", cor: "#0aac23", icone: "✓" },
    ritmo: { nome: "No ritmo", cor: "#257de0", icone: "→" },
    abaixo: { nome: "Abaixo do ritmo", cor: "#f2a600", icone: "!" },
    nao: { nome: "Não alcançado", cor: "#dc3c3d", icone: "×" },
    sem: { nome: "Dados insuficientes", cor: "#b8c0be", icone: "…" },
    parada: { nome: "Rascunho ou pausada", cor: "#dfe4e2", icone: "‖" },
  };
  const ORDEM = ["alcancada", "ritmo", "abaixo", "nao", "sem", "parada"];

  function dia(s) {
    const [a, m, d] = String(s || "").slice(0, 10).split("-").map(Number);
    return a ? Date.UTC(a, m - 1, d) : NaN;
  }
  // Quanto do período já passou (0–1)
  function decorrido(m, hoje) {
    const i = dia(m.inicio), f = dia(m.fim), h = dia(hoje);
    if (!(f > i) || isNaN(h)) return null;
    return Math.max(0, Math.min(1, (h - i + 86400000) / (f - i + 86400000)));
  }
  function situacao(m, hoje) {
    const r = m.resultado || {};
    if (m.status !== "ativa") return "parada";
    if (r.valor == null || r.situacao === "nao_iniciada") return "sem";
    if (r.atingida) return "alcancada";
    if (r.situacao === "nao_atingida") return "nao";
    const t = decorrido(m, hoje);
    const at = Number(r.atingimento) || 0;
    return t == null || at >= t * 100 - 5 ? "ritmo" : "abaixo";
  }

  function anel(valor) {
    const r = 66, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, valor ?? 0));
    const cor = valor == null ? "#dfe4e2" : valor >= 100 ? "#0aac23" : "#257de0";
    return `<svg class="mp-anel" viewBox="0 0 160 160" role="img" aria-label="Índice das metas: ${valor == null ? "sem dados" : pct(valor, 1)}">
      <circle cx="80" cy="80" r="${r}" fill="none" stroke="#edf1ef" stroke-width="14"/>
      <circle class="mp-anel-arco" cx="80" cy="80" r="${r}" fill="none" stroke="${cor}" stroke-width="14" stroke-linecap="round"
        stroke-dasharray="${(c * v) / 100} ${c}" transform="rotate(-90 80 80)" style="--c:${c}"/>
    </svg>`;
  }

  function html(metas, aj) {
    const lista = metas.filter((m) => m.status !== "encerrada");
    if (!lista.length) return "";
    const comSit = lista.map((m) => ({ m, s: situacao(m, aj.hoje), i: aj.indicador(m.indicador) }));
    const ativas = comSit.filter((x) => x.m.status === "ativa");
    const validas = ativas.filter((x) => x.s !== "sem");
    const pesos = validas.reduce((s, x) => s + Number(x.m.peso || 0), 0);
    const indice = pesos
      ? validas.reduce((s, x) => s + Number(x.m.peso || 0) * Math.min(Number(x.m.resultado.atingimento) || 0, 150), 0) / pesos
      : null;
    const conta = Object.fromEntries(ORDEM.map((k) => [k, comSit.filter((x) => x.s === k).length]));

    // 1) Índice + números
    const hero = `<section class="mp-card mp-hero">
      <div class="mp-anel-box">${anel(indice)}
        <div class="mp-anel-num"><strong>${indice == null ? "—" : pct(indice, 1)}</strong><span>índice das metas</span></div>
      </div>
      <div class="mp-hero-txt">
        <span class="mp-eyebrow">VISÃO GERAL</span>
        <h2>${indice == null ? "Aguardando os primeiros resultados" : indice >= 100 ? "As metas estão sendo cumpridas" : indice >= 70 ? "Bom caminho, com espaço para melhorar" : "As metas pedem atenção"}</h2>
        <p>Média de cumprimento das metas ativas, ponderada pelo peso de cada uma.</p>
        <div class="mp-nums">
          <div><strong>${ativas.length}</strong><span>ativas</span></div>
          <div><strong>${conta.alcancada}</strong><span>alcançadas</span></div>
          <div><strong>${conta.abaixo + conta.nao}</strong><span>pedem atenção</span></div>
          <div><strong>${conta.sem}</strong><span>sem dados</span></div>
        </div>
      </div>
    </section>`;

    // 2) Situação de todas as metas (barra segmentada + legenda)
    const total = comSit.length;
    const segs = ORDEM.filter((k) => conta[k])
      .map((k) => `<span class="mp-seg" style="flex:${conta[k]};background:${SIT[k].cor}" tabindex="0"
        data-tip="${esc(SIT[k].nome)}" data-tip2="${conta[k]} de ${total} metas · ${pct((conta[k] / total) * 100)}"></span>`)
      .join("");
    const leg = ORDEM.filter((k) => conta[k])
      .map((k) => `<li><i style="background:${SIT[k].cor}">${SIT[k].icone}</i>${esc(SIT[k].nome)}<b>${conta[k]}</b></li>`)
      .join("");
    const situacaoCard = `<section class="mp-card mp-sit">
      <h3>Situação das metas</h3><p class="mp-sub">${total} meta${total > 1 ? "s" : ""} em acompanhamento</p>
      <div class="mp-segbar">${segs}</div><ul class="mp-leg">${leg}</ul>
    </section>`;

    // 3) Cumprimento por meta (barras horizontais, escala até 120%)
    const MAX = 120;
    // Ativas primeiro (da mais avançada para a menos); rascunhos e pausadas no fim, em cinza.
    const ordenadas = [
      ...comSit
        .filter((x) => x.m.status === "ativa")
        .sort((a, b) => (Number(b.m.resultado?.atingimento) || -1) - (Number(a.m.resultado?.atingimento) || -1)),
      ...comSit.filter((x) => x.m.status !== "ativa"),
    ];
    const renderLinha = ({ m, s, i }) => {
        const pessoa = m.escopo === 'pessoa' ? (aj.pessoas || []).find((p) => p.id === m.pessoa_id) : null;
        const nomePessoa = pessoa?.nome || aj.quem(m);
        const fotoPessoa = pessoa?.foto || (aj.avatar && m.pessoa_id ? aj.avatar(m.pessoa_id) : '');
        const iniciaisPessoa = String(nomePessoa || '?').trim().split(/\s+/).slice(0, 2).map((n) => n[0]).join('').toUpperCase();
        const setor = m.escopo === 'empresa' ? 'Toda a empresa' : m.setor || (aj.pessoas || []).find((p) => p.id === m.pessoa_id)?.setor || '';
        const cores = ['azul', 'verde', 'violeta', 'ambar', 'rosa', 'turquesa'];
        const chaveSetor = setor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
        const corSetor = m.escopo === 'empresa' || !setor ? 'neutro' : cores[Array.from(chaveSetor).reduce((n, c) => n + c.charCodeAt(0), 0) % cores.length];
        const r = m.resultado || {};
        const parada = s === "parada";
        const rotulo = m.status === "pausada" ? "Pausada" : "Rascunho";
        const temValor = s !== "sem" && !parada;
        const at = Number(r.atingimento) || 0;
        const larg = temValor ? Math.max(1.2, (Math.min(at, MAX) / MAX) * 100) : 0;
        const t = decorrido(m, aj.hoje);
        const ritmo = t == null || parada ? "" : `<span class="mp-ritmo" style="left:${(t * 100 * 100) / MAX}%" aria-hidden="true"></span>`;
        const tip2 = temValor
          ? `${aj.valor(r.valor, i?.unidade)} · ${aj.objetivo(m)} · ${pct(at, 1)} cumprido${t == null ? "" : ` · ${pct(t * 100)} do prazo passou`}`
          : parada
            ? `${rotulo} · fora do índice das metas · clique para abrir`
            : "Aguardando registros para avaliar";
        return `<div class="mp-linha${parada ? " mp-parada" : ""}" tabindex="0" role="button" aria-expanded="false" data-goal="${esc(m.id)}" data-tip="${esc(m.nome)}" data-tip2="${esc(tip2)}" data-tip3="${esc(parada ? rotulo : SIT[s].nome)}">
          <div class="mp-rot"><strong>${esc(m.nome)}</strong>${m.escopo === 'pessoa' ? `<span class="mp-colaborador"><span class="mp-colaborador-foto" role="img" aria-label="${esc(nomePessoa)}"><span>${esc(iniciaisPessoa)}</span>${fotoPessoa ? `<img src="${esc(fotoPessoa)}" alt="" loading="lazy">` : ''}</span><span class="mp-colaborador-nome">${esc(nomePessoa)}</span></span>` : ''}</div>
          <div class="mp-setor"><span class="mp-setor-card mp-setor-${corSetor}">${esc(setor || 'Sem setor')}</span></div>
          <div class="mp-trilho">
            <span class="mp-meta100" style="left:${(100 * 100) / MAX}%"></span>
            ${temValor ? `<span class="mp-barra" style="width:${larg}%;background:${SIT[s].cor}"></span>` : `<span class="mp-barra-vazia">${parada ? rotulo : "sem dados"}</span>`}
            ${ritmo}
          </div>
          <div class="mp-val">${temValor ? pct(at) : "—"}<i style="color:${parada ? "#9aa4a1" : SIT[s].cor}">${SIT[s].icone}</i><span class="mh-seta" aria-hidden="true">›</span></div>
        </div><div class="mh-det" data-meta-det="${esc(m.id)}" hidden></div>`;
      };
    const linhas = [['empresa', 'Metas da empresa'], ['setor', 'Metas por setor'], ['pessoa', 'Metas individuais']]
      .map(([escopo, titulo]) => {
        const metas = ordenadas.filter(({ m }) => m.escopo === escopo);
        if (!metas.length) return '';
        return `<section class="mp-grupo" data-mp-escopo="${escopo}" aria-label="${titulo}"><h4>${titulo}<span>${metas.length}</span></h4>${metas.map(renderLinha).join('')}</section>`;
      }).join('');
    const barras = ordenadas.length
      ? `<section class="mp-card mp-barras">
          <div class="mp-tit"><div><h3>Cumprimento por meta</h3><p class="mp-sub">Quanto de cada objetivo já foi cumprido</p></div>
          <ul class="mp-leg mp-leg-mini"><li><i class="mp-leg-linha"></i>Objetivo (100%)</li><li><i class="mp-leg-ritmo"></i>Onde deveria estar hoje</li></ul></div>
          <div class="mp-eixo"><span>Meta</span><span class="mp-eixo-setor">Setor</span><div class="mp-eixo-r">${[0, 25, 50, 75, 100]
            .map((v) => `<b style="left:${(v * 100) / MAX}%">${v}%</b>`)
            .join("")}</div><span></span></div>
          ${linhas}
        </section>`
      : "";

    // 4) Média por área (uma cor só, sem dados de área = "Outros")
    const areas = {};
    validas.forEach((x) => {
      const a = x.i?.area || "Outros";
      (areas[a] = areas[a] || []).push(Math.min(Number(x.m.resultado.atingimento) || 0, 150));
    });
    const listaAreas = Object.entries(areas)
      .map(([a, v]) => [a, v.reduce((s, n) => s + n, 0) / v.length, v.length])
      .sort((a, b) => b[1] - a[1]);
    const areaCard = listaAreas.length
      ? `<section class="mp-card mp-areas"><h3>Por área</h3><p class="mp-sub">Média de cumprimento das metas de cada área</p>
        ${listaAreas
          .map(([a, med, n]) => `<div class="mp-area" tabindex="0" data-tip="${esc(a)}" data-tip2="${pct(med, 1)} em média · ${n} meta${n > 1 ? "s" : ""}">
            <span class="mp-area-nome">${esc(a)}</span>
            <span class="mp-area-trilho"><span style="width:${Math.max(2, Math.min(med, MAX) / MAX * 100)}%"></span><em style="left:${(100 * 100) / MAX}%"></em></span>
            <span class="mp-area-val">${pct(med)}</span></div>`)
          .join("")}
      </section>`
      : "";

    return `<div class="mp">
      <div class="mp-topo">${hero}${situacaoCard}</div>
      <div class="mp-meio">${barras}${areaCard}</div>
    </div>`;
  }

  // Dica ao passar o mouse ou focar (uma só para a página)
  let tip;
  function ligar(host) {
    if (!host) return;
    host.addEventListener('error', (e) => {
      if (e.target.matches?.('.mp-colaborador-foto img')) e.target.hidden = true;
    }, true);
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "mp-tip";
      tip.hidden = true;
      document.body.appendChild(tip);
    }
    const mostrar = (el) => {
      const dono = el.closest("dialog") || document.body;
      if (tip.parentNode !== dono) dono.appendChild(tip);
      tip.innerHTML = `<strong>${esc(el.dataset.tip)}</strong>${el.dataset.tip2 ? `<span>${esc(el.dataset.tip2)}</span>` : ""}${el.dataset.tip3 ? `<em>${esc(el.dataset.tip3)}</em>` : ""}`;
      tip.hidden = false;
      const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      let x = r.left + r.width / 2 - w / 2, y = r.top - h - 10;
      if (y < 8) y = r.bottom + 10;
      x = Math.max(8, Math.min(innerWidth - w - 8, x));
      tip.style.left = x + "px";
      tip.style.top = y + "px";
    };
    const esconder = () => tip && (tip.hidden = true);
    host.addEventListener("mouseover", (e) => { const el = e.target.closest("[data-tip]"); el ? mostrar(el) : esconder(); });
    host.addEventListener("mouseleave", esconder);
    host.addEventListener("focusin", (e) => { const el = e.target.closest("[data-tip]"); if (el) mostrar(el); });
    host.addEventListener("focusout", esconder);
    addEventListener("scroll", esconder, { passive: true });
  }

  window.MetasPainel = { html, ligar, situacao, SIT };
})();

/* Tendência dos indicadores (últimos meses), no cartão e no "Como funciona".
   MetasTendencia.preencher(host, hist, indicadorPor, valor) e .detalhe(i, hist, valor) */
(function () {
  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const nomeMes = (m) => MESES[Number(String(m).slice(5, 7)) - 1] || m;
  const pct = (v) => Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: v !== 0 && Math.abs(v) < 10 ? 1 : 0 }) + "%";

  // Compara o último mês completo com o anterior; o mês atual (parcial) fica de fora.
  function tendencia(serie, direcao) {
    const comp = (serie || []).filter((x) => !x.parcial);
    if (comp.length < 2) return null;
    const a = Number(comp[comp.length - 2].valor), b = Number(comp[comp.length - 1].valor);
    const ref = nomeMes(comp[comp.length - 2].mes);
    if (comp.every((x) => !Number(x.valor))) return { tipo: "vazio" };
    if (a === b) return { tipo: "estavel", texto: "Estável", sub: "vs " + ref };
    const sobe = b > a;
    const varia = a ? ((b - a) / Math.abs(a)) * 100 : null;
    const bom = direcao === "minimo" ? sobe : direcao === "maximo" ? !sobe : null;
    return {
      tipo: bom == null ? "neutro" : bom ? "melhor" : "pior",
      seta: sobe ? "↑" : "↓",
      texto: varia == null ? (sobe ? "Começou" : "Zerou") : pct(varia),
      sub: "vs " + ref,
    };
  }

  function barras(serie, valor, unidade, alto) {
    const max = Math.max(...serie.map((x) => Number(x.valor) || 0), 0) || 1;
    const ultimoCompleto = serie.map((x) => !x.parcial).lastIndexOf(true);
    return `<div class="mt-barras${alto ? " mt-alto" : ""}">${serie
      .map((x, k) => {
        const v = Number(x.valor) || 0;
        const h = x.valor == null ? 0 : Math.max(v ? 6 : 2, (v / max) * 100);
        return `<div class="mt-col${x.parcial ? " mt-parcial" : ""}${k === ultimoCompleto ? " mt-ultimo" : ""}" tabindex="0"
          data-tip="${esc(nomeMes(x.mes) + "/" + x.mes.slice(2, 4))}${x.parcial ? " (mês em andamento)" : ""}"
          data-tip2="${esc(x.valor == null ? "Sem registros" : valor(x.valor, unidade))} · ${x.amostra} registro${x.amostra === 1 ? "" : "s"}">
          ${alto ? `<em>${x.valor == null ? "—" : esc(valor(x.valor, unidade))}</em>` : ""}
          <span style="height:${h}%"></span><b>${nomeMes(x.mes)}</b></div>`;
      })
      .join("")}</div>`;
  }

  function chip(t) {
    if (!t || t.tipo === "vazio") return `<span class="mt-chip mt-vazio">Sem registros nos últimos meses</span>`;
    return `<span class="mt-chip mt-${t.tipo}">${t.seta ? `<i>${t.seta}</i>` : "<i>=</i>"}${esc(t.texto)}<small>${esc(t.sub)}</small></span>`;
  }

  function preencher(host, hist, indicadorPor, valor) {
    if (!host) return;
    host.querySelectorAll("[data-tend]").forEach((el) => {
      const i = indicadorPor(el.dataset.tend);
      if (!hist) {
        el.innerHTML = `<div class="mt-carregando">Carregando os últimos meses…</div>`;
        return;
      }
      const serie = hist.series?.[el.dataset.tend];
      if (!serie) {
        el.innerHTML = `<div class="mt-carregando">Histórico indisponível</div>`;
        return;
      }
      el.innerHTML = `<div class="mt-cab"><span>Últimos ${serie.length} meses</span>${chip(tendencia(serie, i?.direcao))}</div>${barras(serie, valor, i?.unidade, false)}`;
    });
    if (window.MetasPainel && !host.dataset.mpTip) {
      host.dataset.mpTip = "1";
      window.MetasPainel.ligar(host);
    }
  }

  // Demonstrativo mês a mês (estilo DRE) para o "Como funciona"
  function detalhe(i, hist, valor) {
    if (!hist) return `<p class="mt-carregando">Carregando os últimos meses…</p>`;
    const serie = hist.series?.[i.chave];
    if (!serie) return `<p class="mt-carregando">Histórico indisponível para este indicador.</p>`;
    const t = tendencia(serie, i.direcao);
    const comp = serie.filter((x) => !x.parcial);
    const vals = comp.map((x) => Number(x.valor) || 0);
    const media = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
    const prim = comp[0], ult = comp[comp.length - 1];
    let leitura = "Ainda não há registros nos últimos meses: vale esperar a operação gerar dados antes de usar como meta.";
    if (t && t.tipo !== "vazio") {
      const dir = Number(ult.valor) > Number(prim.valor) ? "subiu" : Number(ult.valor) < Number(prim.valor) ? "caiu" : "ficou igual";
      const sentido = i.direcao === "minimo" ? "quanto maior, melhor" : i.direcao === "maximo" ? "quanto menor, melhor" : "";
      leitura = `De ${nomeMes(prim.mes)} a ${nomeMes(ult.mes)}, ${dir} (de ${valor(prim.valor, i.unidade)} para ${valor(ult.valor, i.unidade)}). Média mensal: ${valor(Math.round(media * 100) / 100, i.unidade)}${sentido ? ` · ${sentido}` : ""}.`;
    }
    const varCel = (k) => {
      if (k === 0 || serie[k].parcial) return "<td>—</td>";
      const a = Number(serie[k - 1].valor) || 0, b = Number(serie[k].valor) || 0;
      if (a === b) return `<td class="mt-v-estavel">=</td>`;
      const sobe = b > a, bom = i.direcao === "minimo" ? sobe : i.direcao === "maximo" ? !sobe : null;
      const cls = bom == null ? "mt-v-neutro" : bom ? "mt-v-melhor" : "mt-v-pior";
      return `<td class="${cls}">${sobe ? "↑" : "↓"} ${a ? pct(((b - a) / Math.abs(a)) * 100) : "novo"}</td>`;
    };
    return `<div class="mt-det-topo"><h3>Últimos ${serie.length} meses</h3>${chip(t)}</div>
      <p class="mt-leitura">${esc(leitura)}</p>
      ${barras(serie, valor, i.unidade, true)}
      <div class="mt-dre"><table>
        <thead><tr><th></th>${serie.map((x) => `<th${x.parcial ? ' class="mt-th-parcial"' : ""}>${nomeMes(x.mes)}/${x.mes.slice(2, 4)}${x.parcial ? "<small>parcial</small>" : ""}</th>`).join("")}</tr></thead>
        <tbody>
          <tr><th>Resultado</th>${serie.map((x) => `<td><strong>${x.valor == null ? "—" : esc(valor(x.valor, i.unidade))}</strong></td>`).join("")}</tr>
          <tr><th>Registros</th>${serie.map((x) => `<td>${x.amostra}</td>`).join("")}</tr>
          <tr><th>Variação</th>${serie.map((_, k) => varCel(k)).join("")}</tr>
        </tbody></table></div>
      <p class="cm-disclaimer">Empresa toda, pela mesma regra de cálculo das metas. O mês atual ainda está em andamento e não entra na comparação.</p>`;
  }

  window.MetasTendencia = { preencher, detalhe, tendencia };
})();

/* Histórico: metas fechadas em barras; clicar na linha abre embaixo o que levou ao valor.
   MetasHistorico.html(lista, aj) · MetasHistorico.detalhe(d, aj)
   aj = { indicador, quem, objetivo, valor, data, datahora, unidades } */
(function () {
  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pct = (v, d = 0) =>
    (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }) + "%";
  const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

  function sit(m, hoje = '') {
    const r = m.resultado || {};
    if (m.status === 'rascunho') return { cls: "sem", nome: "Rascunho", icone: "…", cor: "#b8c0be" };
    if (m.status === 'pausada') return { cls: "sem", nome: "Pausada", icone: "…", cor: "#b8c0be" };
    if (m.status !== 'encerrada' && (r.situacao === 'nao_iniciada' || (hoje && m.inicio > hoje))) return { cls: "sem", nome: "Não iniciada", icone: "…", cor: "#b8c0be" };
    if (r.valor == null) return { cls: "sem", nome: "Sem dados", icone: "…", cor: "#b8c0be" };
    if (r.atingida) return { cls: "ok", nome: m.status === 'encerrada' ? "Atingida" : "Atingida até agora", icone: "✓", cor: "#0aac23" };
    if (m.status === 'encerrada' || r.situacao === 'nao_atingida' || (hoje && m.fim < hoje)) return { cls: "nao", nome: "Não atingida", icone: "×", cor: "#dc3c3d" };
    return { cls: "andamento", nome: "Em andamento", icone: "…", cor: "#257de0" };
  }

  function fotosMeta(m, aj) {
    const normal = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
    const pessoas = (aj.pessoas || []).filter((p) => m.escopo === 'pessoa' ? p.id === m.pessoa_id : m.escopo === 'setor' && p.ativo !== false && normal(p.setor) === normal(m.setor));
    if (!pessoas.length) return '<div class="mh-participantes"><span class="mh-participantes-vazio">—</span></div>';
    const fotos = pessoas.map((p) => {
      const url = p.foto || (aj.avatar ? aj.avatar(p.id) : '');
      const ini = String(p.nome || '?').trim().split(/\s+/).slice(0, 2).map((n) => n[0]).join('').toUpperCase();
      return `<span class="mh-participante"><span class="mh-meta-avatar" role="img" aria-label="${esc(p.nome)}" title="${esc(p.nome)}"><span>${esc(ini)}</span>${url ? `<img src="${esc(url)}" alt="" loading="lazy">` : ''}</span><span class="mh-participante-nome">${esc(p.nome)}</span></span>`;
    }).join('');
    return `<div class="mh-participantes"><div class="mh-meta-pessoas">${fotos}</div></div>`;
  }
  function cumprimento(m, s) {
    const r = m.resultado || {}, at = Number(r.atingimento);
    const valido = s.cls !== 'sem' && r.valor != null && r.atingimento != null && Number.isFinite(at);
    const percentual = valido ? Math.max(0, at) : null;
    const arco = percentual == null ? 0 : Math.min(100, percentual);
    const legenda = valido ? 'do objetivo' : s.nome.toLowerCase();
    const rotulo = valido ? `Cumprimento: ${pct(percentual, 1)}` : `Cumprimento: ${legenda}`;
    return `<div class="mh-cumprimento" role="img" aria-label="${esc(rotulo)}" title="${esc(rotulo)}">
      <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <circle class="mh-anel-fundo" cx="50" cy="50" r="42"/>
        ${arco > 0 ? `<circle class="mh-anel-valor" cx="50" cy="50" r="42" pathLength="100" stroke="${s.cor}" stroke-dasharray="${arco} 100" transform="rotate(-90 50 50)"/>` : ''}
      </svg>
      <div class="mh-anel-texto"><strong>${percentual == null ? '—' : pct(percentual, Number.isInteger(percentual) ? 0 : 1)}</strong><small>${esc(legenda)}</small></div>
    </div>`;
  }
  function html(lista, aj) {
    const grupos = {};
    lista
      .slice()
      .sort((a, b) => String(b.fim).localeCompare(String(a.fim)) || String(a.nome).localeCompare(String(b.nome)))
      .forEach((m) => {
        const k = String(m.fim).slice(0, 7);
        (grupos[k] = grupos[k] || []).push(m);
      });
    const total = lista.length, ok = lista.filter((m) => m.resultado?.atingida).length;
    const linhas = Object.entries(grupos)
      .map(([k, ms]) => {
        const nOk = ms.filter((m) => sit(m, aj.hoje).cls === 'ok').length;
        return `<div class="mh-mes"><span>${MESES[Number(k.slice(5, 7)) - 1]}/${k.slice(0, 4)}</span><small>${nOk} de ${ms.length} atingida${ms.length > 1 ? "s" : ""}</small></div>${ms
          .map((m) => {
            const i = aj.indicador(m.indicador), r = m.resultado || {}, s = sit(m, aj.hoje);
            return `<div class="mh-linha" tabindex="0" role="button" aria-expanded="false" data-hist="${esc(m.id)}">
              <div class="mp-rot mh-meta-identidade"><div class="mh-meta-texto"><strong>${esc(m.nome)}</strong><span>${m.escopo === 'pessoa' ? '' : esc(aj.quem(m)) + ' · '}${esc(i?.nome || "")}</span><small class="mh-vigencia">${m.status === 'encerrada' ? 'Resultado fechado' : 'Resultado provisório'}</small></div></div>
              ${fotosMeta(m, aj)}
              <div class="mh-periodo"><span>${aj.data(m.inicio)}</span><small>até ${aj.data(m.fim)}</small></div>
              ${cumprimento(m, s)}
              <div class="mh-res"><strong>${r.valor == null ? "—" : esc(aj.valor(r.valor, i?.unidade))}</strong><small>${esc(aj.objetivo(m))}</small></div>
              <div class="mh-sit mh-${s.cls}"><i>${s.icone}</i>${s.nome}</div>
              <span class="mh-seta" aria-hidden="true">›</span>
            </div><div class="mh-det" data-hist-det="${esc(m.id)}" hidden></div>`;
          })
          .join("")}`;
      })
      .join("");
    return `<section class="mp-card mh"><div class="mh-table-scroll"><div class="mh-table"><div class="mh-cab"><span>Meta</span><span>Participantes</span><span>Período</span><span>Cumprimento</span><span>Resultado</span><span>Situação</span><span></span></div>${linhas}</div></div></section>`;
  }

  // Detalhe = tabela dos registros que formaram o valor, com o máximo de informação
  // (pedido e cliente, item, pessoa, situação, fotos). d.evid vem de metas_evidencias.
  const ehCodigo = (t) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(t || "").trim());
  const DINHEIRO = /^(valor|custo|juros|multa|desconto|tarifa|líquido|recebido|pago|em aberto|valor total)$/i;
  const iniciais = (n) => String(n || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0] || "").join("").toUpperCase();
  const brl = (v) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  function campoTxt(rot, v) {
    if (v == null || v === "") return "";
    if (typeof v === "number") return DINHEIRO.test(rot) ? brl(v) : v.toLocaleString("pt-BR");
    const t = String(v);
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (m) {
      const d = new Date(t);
      if (!isNaN(d)) return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    }
    if (/^\d{2}:\d{2}(:\d{2})?$/.test(t)) return t.slice(0, 5);
    if (/^[a-z_]+$/.test(t)) return (t[0].toUpperCase() + t.slice(1)).replace(/_/g, " ");
    return t;
  }
  const foto = (url, nome, cls) =>
    url ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'${cls} mh-ini',textContent:'${esc(iniciais(nome))}'}))">`
        : `<span class="${cls} mh-ini">${esc(iniciais(nome))}</span>`;
  function fotoPessoa(p, aj) {
    if (!p) return "";
    const f = p.foto || "";
    if (/^https?:/i.test(f)) return foto(f, p.nome, "mh-av");
    if (f) return `<span class="mh-av mh-ini" data-assinar="funcionarios-fotos" data-path="${esc(f)}" data-ini="${esc(iniciais(p.nome))}">${esc(iniciais(p.nome))}</span>`;
    return foto(p.id && aj.avatar ? aj.avatar(p.id) : "", p.nome, "mh-av");
  }
  function fotosHtml(lista) {
    return (lista || []).slice(0, 6).map((f, n) => {
      const url = typeof f === "string" ? f : f?.url;
      if (url) return `<button type="button" class="mh-foto" data-ver="${esc(url)}"><img src="${esc(url)}" alt="Foto ${n + 1}" loading="lazy"></button>`;
      if (f?.path) return `<button type="button" class="mh-foto" data-assinar="${esc(f.bucket || "evidencias-operacionais")}" data-path="${esc(f.path)}"><span>📷</span></button>`;
      return "";
    }).join("") + ((lista || []).length > 6 ? `<span class="mh-mais-fotos">+${lista.length - 6}</span>` : "");
  }

  // Só o que ajuda a entender o registro, numa linha: sem repetir o que já está em outra coluna
  const PRIORIDADE = ["Situação", "Quantidade", "Prazo", "Concluída em", "Concluído em", "Vencimento", "Valor", "Recebido", "Pago", "Em aberto",
    "Tipo", "Etapa", "Contado", "Diferença", "Motivo", "Observação", "Resultado", "Origem"];
  const OCULTOS = /^(setor|pediu|aberta em|criado em|registrado em|o\.s\.|recebimento|data|hora|registrado por)$/i;
  function resumoCampos(e) {
    const lista = (e.campos || [])
      .map(([rot, v]) => [rot, campoTxt(rot, v)])
      .filter(([rot, v]) => v !== "" && !OCULTOS.test(rot))
      .sort((a, b) => (PRIORIDADE.indexOf(a[0]) + 1 || 99) - (PRIORIDADE.indexOf(b[0]) + 1 || 99));
    if (!lista.length) return "";
    const curtos = lista.slice(0, 4), resto = lista.slice(4);
    return `<div class="mh-resumo">${curtos.map(([rot, v]) => `<span><i>${esc(rot)}</i> ${esc(v)}</span>`).join("")}${resto.length ? `<span class="mh-resto" title="${esc(resto.map(([r, v]) => r + ": " + v).join("\n"))}">+${resto.length}</span>` : ""}</div>`;
  }

  function detalhe(d, aj) {
    const m = d.meta, r = d.resultado || {}, i = r.indicador || aj.indicador(m.indicador) || {};
    const ricos = d.evid?.registros;
    const ev = ricos && ricos.length ? ricos : r.evidencias || [];
    const unid = i.agregacao === "percentual" ? "quantidade" : i.unidade;
    const abrirMeta = `<div class="mh-abrir"><button class="cm-link" type="button" data-goal="${esc(m.id)}">${m.status === "encerrada" ? "Ver a meta completa" : "Abrir a meta (editar, pausar ou fechar)"} →</button></div>`;
    if (!ev.length) return `<div class="mh-tab-vazia">Não há registros para este acompanhamento no período.</div>${abrirMeta}`;
    const tem = (fn) => ev.some(fn);
    const col = {
      pedido: tem((e) => e.pedido),
      cliente: tem((e) => e.pedido?.cliente || e.contraparte),
      item: tem((e) => e.item),
      pessoa: tem((e) => e.pessoa || e.setor),
      fotos: tem((e) => (e.fotos || []).length),
    };
    const cab = `<th class="mh-c-data">Data</th>${col.pedido ? '<th class="mh-c-ped">Pedido</th>' : ""}${col.cliente ? '<th class="mh-c-cli">Cliente</th>' : ""}${col.item ? '<th class="mh-c-item">Item</th>' : ""}${col.pessoa ? '<th class="mh-c-pes">Responsável</th>' : ""}<th class="mh-c-reg">Registro</th>${col.fotos ? '<th class="mh-c-fotos">Fotos</th>' : ""}<th class="mh-c-val">Valor</th>`;
    const linhas = ev.map((e) => {
      const p = e.pedido, it = e.item, pe = e.pessoa;
      const campos = resumoCampos(e);
      const cliNome = p?.cliente || e.contraparte;
      return `<tr>
        <td class="mh-c-data">${aj.data(e.dia)}${e.origem ? `<small>${esc(e.origem)}</small>` : ""}</td>
        ${col.pedido ? `<td class="mh-c-ped">${p ? `<span class="mh-num">${esc(p.numero)}</span>${p.tipo ? `<small>${esc(p.tipo)}</small>` : ""}${p.evento ? `<small>Evento ${campoTxt("", p.evento)}</small>` : ""}` : ""}</td>` : ""}
        ${col.cliente ? `<td class="mh-c-cli">${cliNome ? `<div class="mh-pes">${foto(p?.cliente_foto, cliNome, "mh-av")}<div><strong>${esc(cliNome)}</strong>${p?.local ? `<small>${esc(p.local)}</small>` : ""}</div></div>` : ""}</td>` : ""}
        ${col.item ? `<td class="mh-c-item">${it ? `<div class="mh-pes">${it.foto ? `<button type="button" class="mh-item-foto" data-ver="${esc(it.foto)}"><img src="${esc(it.foto)}" alt="" loading="lazy"></button>` : ""}<div><strong>${esc(it.nome)}</strong>${it.codigo ? `<small>${esc(it.codigo)}</small>` : ""}</div></div>` : ""}</td>` : ""}
        ${col.pessoa ? `<td class="mh-c-pes">${pe ? `<div class="mh-pes">${fotoPessoa(pe, aj)}<div><strong>${esc(pe.nome || "—")}</strong>${e.setor ? `<small>${esc(e.setor)}</small>` : ""}</div></div>` : e.setor ? `<small>${esc(e.setor)}</small>` : ""}</td>` : ""}
        <td class="mh-c-reg"><strong>${esc(e.descricao || "")}</strong>${e.referencia && !ehCodigo(e.referencia) && !ricos ? ` <small>· ${esc(e.referencia)}</small>` : ""}${campos}</td>
        ${col.fotos ? `<td class="mh-c-fotos"><div class="mh-fotos">${fotosHtml(e.fotos)}</div></td>` : ""}
        <td class="mh-c-val">${e.valor == null ? "—" : esc(aj.valor(e.valor, unid))}</td>
      </tr>`;
    }).join("");
    const ncol = 3 + Object.values(col).filter(Boolean).length;
    return `<div class="mh-tab-rolar"><table class="mh-tab mh-tab-rica"><thead><tr>${cab}</tr></thead><tbody>${linhas}</tbody><tfoot><tr><td colspan="${ncol - 1}">${r.amostra || ev.length} registro${(r.amostra || ev.length) === 1 ? "" : "s"} válido${(r.amostra || ev.length) === 1 ? "" : "s"}${ev.length < (r.registros || 0) ? ` · mostrando ${ev.length}` : ""}</td><td class="mh-c-val">${r.valor == null ? "—" : esc(aj.valor(r.valor, i.unidade))}</td></tr></tfoot></table></div>${abrirMeta}`;
  }

  // Fotos: assina as dos buckets privados e abre em tela cheia ao clicar
  function ligarDetalhe(host, sb) {
    host.querySelectorAll("[data-assinar]").forEach(async (el) => {
      try {
        const { data } = await sb.storage.from(el.dataset.assinar).createSignedUrl(el.dataset.path, 600);
        const u = data?.signedUrl;
        if (!u) return;
        if (el.classList.contains("mh-av")) {
          const img = Object.assign(document.createElement("img"), { className: "mh-av", src: u, alt: "" });
          el.replaceWith(img);
        } else {
          el.dataset.ver = u;
          el.innerHTML = `<img src="${esc(u)}" alt="" loading="lazy">`;
        }
      } catch (_) {}
    });
    if (host.dataset.mhVer) return;
    host.dataset.mhVer = "1";
    host.addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-ver]");
      if (!b) return;
      ev.stopPropagation();
      const todas = [...host.querySelectorAll("[data-ver]")].map((x) => x.dataset.ver);
      let n = Math.max(0, todas.indexOf(b.dataset.ver));
      const v = document.createElement("div");
      v.className = "mh-visor";
      const pinta = () => (v.innerHTML = `<button type="button" class="mh-visor-x" aria-label="Fechar">×</button>${todas.length > 1 ? `<button type="button" class="mh-visor-s mh-visor-a" aria-label="Anterior">‹</button><button type="button" class="mh-visor-s mh-visor-p" aria-label="Próxima">›</button>` : ""}<img src="${esc(todas[n])}" alt=""><span class="mh-visor-n">${n + 1} de ${todas.length}</span>`);
      const fecha = () => { v.remove(); document.removeEventListener("keydown", tecla); };
      const anda = (d) => { n = (n + d + todas.length) % todas.length; pinta(); };
      const tecla = (k) => { if (k.key === "Escape") fecha(); else if (k.key === "ArrowLeft") anda(-1); else if (k.key === "ArrowRight") anda(1); };
      v.addEventListener("click", (k) => {
        if (k.target.closest(".mh-visor-a")) anda(-1);
        else if (k.target.closest(".mh-visor-p")) anda(1);
        else if (k.target.tagName !== "IMG") fecha();
      });
      document.addEventListener("keydown", tecla);
      pinta();
      (host.closest("dialog") || document.body).appendChild(v);
    });
  }

  window.MetasHistorico = { html, detalhe, ligarDetalhe, situacao: sit };
})();
