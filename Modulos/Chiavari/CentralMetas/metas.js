const $ = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
const normal = (v) =>
  String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const number = (v, dec = 2) =>
  new Intl.NumberFormat('pt-BR', { maximumFractionDigits: dec }).format(
    Number(v),
  );
const units = {
  quantidade: 'Quantidade',
  percentual: 'Percentual',
  moeda: 'Valor em R$',
  horas: 'Horas',
  dias: 'Dias',
};
const scopes = { empresa: 'Empresa', setor: 'Setor', pessoa: 'Pessoa' };
const date = (v) =>
  v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—';
const datetime = (v) =>
  new Date(v).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  });
const value = (v, unit) =>
  v === null || v === undefined
    ? 'Sem resultado'
    : unit === 'moeda'
      ? new Intl.NumberFormat('pt-BR', {
          style: 'currency',
          currency: 'BRL',
        }).format(v)
      : number(v) +
        (unit === 'percentual'
          ? '%'
          : unit === 'horas'
            ? ' h'
            : unit === 'dias'
              ? ' dias'
              : '');
const paths = {
  plus: 'M12 5v14M5 12h14',
  close: 'm6 6 12 12M6 18 18 6',
  refresh:
    'M20 7v5h-5M4 17v-5h5M6.1 7a7 7 0 0 1 11.6-1L20 9M4 15l2.3 3a7 7 0 0 0 11.6-1',
  search: 'm21 21-4.5-4.5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  arrow: 'M5 12h14m-5-5 5 5-5 5',
  'arrow-up-right': 'M7 17 17 7M7 7h10v10',
  target:
    'M12 2a10 10 0 1 0 10 10M12 6a6 6 0 1 0 6 6M12 10a2 2 0 1 0 2 2M12 12l8-8m-4 0h4v4',
  chart: 'M4 20V10m6 10V4m6 16v-7m5 7H2',
  check: 'm5 12 4 4L19 6',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v6M12 7h.01',
  people:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  box: 'm12 3 9 5v9l-9 5-9-5V8l9-5M3 8l9 5 9-5M12 13v9m-4.5-16.5 9 5',
  money: 'M3 5h18v14H3zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M6 10v4m12-4v4',
  tool: 'm14 6 4 4 3-3a6 6 0 0 1-8 7L6 21l-3-3 7-7a6 6 0 0 1 7-8z',
  shield: 'm12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3m-4 9 3 3 5-6',
  truck:
    'M1 4h13v13H1zM14 9h5l3 4v4h-8M6 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4M18 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  download: 'M12 3v12m-5-5 5 5 5-5M5 17v4h14v-4',
  copy: 'M8 8h13v13H8zM16 8V3H3v13h5',
};
const icon = (name = 'target') =>
  `<svg class="cm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || paths.target}"/></svg>`;
const areaIcon = (area) =>
  ({
    Comercial: 'chart',
    Produção: 'tool',
    Manutenção: 'tool',
    Acervo: 'box',
    Estoque: 'box',
    Qualidade: 'shield',
    Pessoas: 'people',
    Logística: 'truck',
    'Proteção de materiais': 'shield',
    'Pós-venda': 'people',
    Compras: 'box',
    Financeiro: 'money',
    Operação: 'target',
  })[area] || 'target';
const S = {
  data: null,
  tab: 'metas',
  area: 'Todas',
  q: '',
  scope: '',
  unit: '',
  page: 1,
  goalQ: '',
  goalStatus: '',
  goalMonth: '',
  resultMonth: '',
  resultSector: '',
  resultStatus: '',
  loading: false,
  wizard: null,
  detailSeq: 0,
  hist: null,
  histProm: null,
  detIndicador: null,
};
let sb, empresa, toastTimer;
function toast(msg) {
  $('cmToast').textContent = msg;
  $('cmToast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('cmToast').hidden = true), 4500);
}
function notice(msg) {
  $('cmAviso').textContent = msg;
  $('cmAviso').hidden = !msg;
}
async function rpc(name, args = {}) {
  const { data, error } = await sb.rpc(name, { p_empresa: empresa, ...args });
  if (error) throw Error(error.message);
  return data;
}
const indicators = () => S.data?.indicadores || [];
const indicator = (key) => indicators().find((i) => i.chave === key);
const person = (id) =>
  (S.data?.pessoas || []).find((p) => p.id === id)?.nome || 'Pessoa cadastrada';
const audience = (m) =>
  m.escopo === 'pessoa'
    ? person(m.pessoa_id)
    : m.escopo === 'setor'
      ? m.setor
      : 'Toda a empresa';
const target = (m) =>
  `${m.regra === 'minimo' ? 'Pelo menos' : m.regra === 'maximo' ? 'No máximo' : 'Entre'} ${value(m.alvo, indicator(m.indicador)?.unidade)}${m.regra === 'faixa' ? ' e ' + value(m.limite, indicator(m.indicador)?.unidade) : ''}`;
const emptyArt = () =>
  `<svg class="cm-empty-art" viewBox="0 0 130 110" fill="none" aria-hidden="true"><circle cx="67" cy="53" r="45" fill="#f2f6f1"/><rect x="28" y="16" width="72" height="80" rx="10" fill="white" stroke="#d6e1d7"/><path d="M42 36h20M42 46h37" stroke="#dce6dc" stroke-width="4" stroke-linecap="round"/><rect x="43" y="66" width="7" height="16" rx="2" fill="#d9e5d9"/><rect x="57" y="58" width="7" height="24" rx="2" fill="#adcaaf"/><rect x="71" y="51" width="7" height="31" rx="2" fill="#6d9076"/><circle cx="98" cy="85" r="16" fill="#526e60"/><path d="m91 85 5 5 9-10" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
function empty(title, text, actions = '') {
  return `<div class="cm-empty">${emptyArt()}<h2>${esc(title)}</h2><p>${esc(text)}</p>${actions ? `<div class="cm-empty-actions">${actions}</div>` : ''}</div>`;
}
function badge(m) {
  const r = m.resultado || {};
  let text,
    cls = 'neutral';
  if (m.status === 'rascunho') text = 'Rascunho';
  else if (m.status === 'pausada') text = 'Pausada';
  else if (r.situacao === 'nao_iniciada') text = 'Não iniciada';
  else if (r.valor == null) {
    text = 'Dados insuficientes';
    cls = 'warning';
  } else if (r.atingida) {
    text = m.status === 'encerrada' ? 'Atingida' : 'Objetivo alcançado';
    cls = 'success';
  } else if (m.status === 'encerrada' || r.situacao === 'nao_atingida') {
    text = 'Objetivo não alcançado';
    cls = 'danger';
  } else text = 'Em andamento';
  return `<span class="cm-badge ${cls}">${esc(text)}</span>`;
}
async function load() {
  if (S.loading) return;
  S.loading = true;
  if ($('cmAtualizar')) $('cmAtualizar').disabled = true;
  $('cmApp').setAttribute('aria-busy', 'true');
  try {
    S.data = await rpc('metas_contexto');
    await carregarFotosPessoas(S.data.pessoas || []);
    S.hist = null;
    S.histDet = null;
    const d = S.data;
    notice('');
    $('cmTotalMetas').textContent = d.metas.filter(
      (m) => m.status !== 'encerrada',
    ).length;

    $('cmAtualizado').textContent =
      'Atualizado às ' +
      new Date(d.atualizado_em).toLocaleTimeString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
      });
    render();
  } catch (e) {
    notice('Não foi possível atualizar os dados. ' + e.message);
    if (!S.data)
      $('cmConteudo').innerHTML = empty(
        'Não foi possível abrir a Central',
        'Confira sua conexão e seu acesso à Central de Metas.',
        `<button class="cm-button" data-action="retry">Tentar novamente</button>`,
      );
  } finally {
    S.loading = false;
    if ($('cmAtualizar')) $('cmAtualizar').disabled = false;
    $('cmApp').setAttribute('aria-busy', 'false');
  }
}
function switchTab(tab) {
  S.tab = tab;
  document
    .querySelectorAll('[data-tab]')
    .forEach((b) =>
      b.dataset.tab === (tab === 'indicadores' ? 'metas' : tab)
        ? b.setAttribute('aria-current', 'page')
        : b.removeAttribute('aria-current'),
    );
  render();
}
function render() {
  if (!S.data) return;
  if (S.tab === 'indicadores') renderLibrary();
  else if (S.tab === 'historico') renderHistory();
  else renderGoals();
}
function searchHtml(id, placeholder, val = '') {
  return `<label class="cm-search">${icon('search')}<input type="search" id="${id}" aria-label="${esc(placeholder)}" placeholder="${esc(placeholder)}" value="${esc(val)}"></label>`;
}
function carregarHistorico() {
  if (S.hist || S.histProm) return;
  S.histProm = rpc('metas_historico', { p_meses: 6 })
    .then((d) => (S.hist = d))
    .catch(() => (S.hist = { series: {} }))
    .finally(() => {
      S.histProm = null;
      if (S.tab === 'indicadores' && $('cmListaIndicadores'))
        window.MetasTendencia?.preencher($('cmListaIndicadores'), S.hist, indicator, value);
      const det = $('cmTendDetalhe');
      if (det && S.detIndicador && indicator(S.detIndicador))
        det.innerHTML = window.MetasTendencia.detalhe(indicator(S.detIndicador), S.hist, value);
    });
}
function renderLibrary() {
  carregarHistorico();
  const areas = [
    'Todas',
    ...[...new Set(indicators().map((i) => i.area))].sort((a, b) =>
      a.localeCompare(b, 'pt-BR'),
    ),
  ];
  $('cmConteudo').innerHTML = '<div class="cm-library-voltar"><button type="button" class="cm-button cm-quiet" data-action="goals">Voltar para Metas</button></div>' +
    `<section class="cm-library-top"><div><span class="cm-eyebrow">BIBLIOTECA DE INDICADORES</span><h2 style="margin-top:9px">O que sua empresa pode acompanhar</h2><p>Explore os dados que o sistema reúne. Entenda cada indicador e transforme o que faz sentido para sua empresa em uma meta.</p></div><div class="cm-library-count"><strong>${indicators().length}</strong><span>indicadores disponíveis</span></div></section><div class="cm-library-layout"><aside class="cm-categories" aria-label="Áreas dos indicadores"><h3>EXPLORAR POR ÁREA</h3>${areas.map((a) => `<button class="cm-category" data-area="${esc(a)}" aria-pressed="${S.area === a}">${esc(a === 'Todas' ? 'Todos os indicadores' : a)}<span>${a === 'Todas' ? indicators().length : indicators().filter((i) => i.area === a).length}</span></button>`).join('')}</aside><section class="cm-library-main" aria-label="Indicadores"><div class="cm-library-tools">${searchHtml('cmBuscaIndicador', 'Buscar indicador ou assunto', S.q)}<select class="cm-input" id="cmFiltroEscopo" aria-label="Filtrar por acompanhamento"><option value="">Quem acompanhar</option>${Object.entries(
      scopes,
    )
      .map(
        ([k, v]) =>
          `<option value="${k}" ${S.scope === k ? 'selected' : ''}>${v}</option>`,
      )
      .join(
        '',
      )}</select><select class="cm-input" id="cmFiltroUnidade" aria-label="Filtrar por unidade"><option value="">Todas as medidas</option>${Object.entries(
      units,
    )
      .map(
        ([k, v]) =>
          `<option value="${k}" ${S.unit === k ? 'selected' : ''}>${v}</option>`,
      )
      .join(
        '',
      )}</select></div><div id="cmListaIndicadores" aria-live="polite"></div></section></div>`;
  // Busca e filtros na mesma linha da mensagem da biblioteca
  const topo = $('cmConteudo').querySelector('.cm-library-top'),
    ferramentas = $('cmConteudo').querySelector('.cm-library-tools');
  if (topo && ferramentas) topo.appendChild(ferramentas);
  $('cmBuscaIndicador').addEventListener('input', (e) => {
    S.q = e.target.value;
    S.page = 1;
    renderIndicatorList();
  });
  $('cmFiltroEscopo').addEventListener('change', (e) => {
    S.scope = e.target.value;
    S.page = 1;
    renderIndicatorList();
  });
  $('cmFiltroUnidade').addEventListener('change', (e) => {
    S.unit = e.target.value;
    S.page = 1;
    renderIndicatorList();
  });
  renderIndicatorList();
}
function renderIndicatorList() {
  const list = indicators().filter(
    (i) =>
      (S.area === 'Todas' || i.area === S.area) &&
      (!S.scope || i.escopos.includes(S.scope)) &&
      (!S.unit || i.unidade === S.unit) &&
      normal([i.nome, i.descricao, i.area, i.fonte].join(' ')).includes(
        normal(S.q),
      ),
  );
  const pages = Math.max(1, Math.ceil(list.length / 12));
  S.page = Math.max(1, Math.min(S.page, pages));
  $('cmListaIndicadores').innerHTML =
    `<div class="cm-results-label"><span>${list.length} ${list.length === 1 ? 'indicador encontrado' : 'indicadores encontrados'}</span><span>Dados automáticos · regras explicadas</span></div>${
      list.length
        ? `<div class="cm-grid">${list
            .slice(0, S.page * 12)
            .map(
              (i) =>
                `<article class="cm-indicator${i.pode_consultar && S.data.pode_editar ? ' cm-clicavel' : ''}"${i.pode_consultar && S.data.pode_editar ? ` data-card-create="${esc(i.chave)}" tabindex="0" title="Criar meta com este indicador"` : ''}><div class="cm-card-top"><span class="cm-area-icon">${icon(areaIcon(i.area))}</span><span class="cm-area-label">${esc(i.area)}</span></div><h3>${esc(i.nome)}</h3><p>${esc(i.descricao)}</p><div class="cm-tend" data-tend="${esc(i.chave)}"></div><div class="cm-card-meta"><span>${esc(units[i.unidade])}</span><span>${esc(i.escopos.map((s) => scopes[s]).join(', '))}</span></div><div class="cm-card-footer"><button class="cm-link" data-indicator="${esc(i.chave)}">Como funciona</button>${i.pode_consultar && S.data.pode_editar ? `<button class="cm-link" data-create="${esc(i.chave)}">Criar meta ${icon('plus')}</button>` : !i.pode_consultar ? `<span class="cm-lock" title="Exige acesso ao módulo de origem">${icon('lock')}Acesso restrito</span>` : ''}</div></article>`,
            )
            .join('')}</div>`
        : empty(
            'Nenhum indicador encontrado',
            'Tente outro termo ou escolha uma área diferente.',
          )
    }${S.page < pages ? `<div class="cm-mais" id="cmMaisIndicadores"><span class="cm-spinner"></span>Carregando mais indicadores…</div>` : ''}`;
  window.MetasTendencia?.preencher($('cmListaIndicadores'), S.hist, indicator, value);
  // Carrega mais 12 quando o fim da lista aparece na tela
  maisObs?.disconnect();
  const fim = $('cmMaisIndicadores');
  if (fim && 'IntersectionObserver' in window) {
    maisObs = new IntersectionObserver(
      (e) => {
        if (!e.some((x) => x.isIntersecting)) return;
        maisObs.disconnect();
        S.page++;
        renderIndicatorList();
      },
      { rootMargin: '400px 0px' },
    );
    maisObs.observe(fim);
  }
}
let maisObs;
function summary(metas = S.data.metas) {
  const active = metas.filter((m) => m.status === 'ativa'),
    valid = active.filter(
      (m) =>
        m.resultado?.valor != null && m.resultado.situacao !== 'nao_iniciada',
    );
  const sum = valid.reduce(
      (s, m) => s + Number(m.peso) * Number(m.resultado.atingimento || 0),
      0,
    ),
    weights = valid.reduce((s, m) => s + Number(m.peso), 0);
  return `<div class="cm-summary">${[
    ['Metas ativas', active.length, 'No acompanhamento da empresa', 'target'],
    [
      'Objetivos alcançados',
      valid.filter((m) => m.resultado.atingida).length,
      'Entre as metas com dados válidos',
      'check',
    ],
    [
      'Índice das metas',
      weights ? number(sum / weights, 1) + '%' : '—',
      'Média de cumprimento, ponderada pelos pesos',
      'chart',
    ],
    [
      'Dados insuficientes',
      active.filter((m) => m.resultado?.valor == null).length,
      'Aguardando registros para avaliar',
      'info',
    ],
  ]
    .map(
      ([label, n, sub, ic]) =>
        `<div class="cm-stat"><span>${label}</span><strong>${n}</strong><div class="cm-stat-icon">${icon(ic)}</div><small>${sub}</small></div>`,
    )
    .join('')}</div>`;
}
function renderGoals() {
  const metas = S.data.metas.filter((m) => !S.goalMonth || (String(m.inicio).slice(0, 7) <= S.goalMonth && String(m.fim).slice(0, 7) >= S.goalMonth));
  const all = metas.filter((m) => m.status !== 'encerrada');
  const painel = window.MetasPainel
    ? window.MetasPainel.html(metas, {
        hoje: S.data.hoje,
        pessoas: S.data.pessoas || [],
        avatar: (id) => {
          try { return sb.storage.from('avatares').getPublicUrl(`${empresa}/${id}.jpg`).data?.publicUrl || ''; } catch (_) { return ''; }
        },
        indicador: indicator,
        quem: audience,
        objetivo: target,
        valor: (v, u) => value(v, u),
      })
    : '';
  // Com metas, só o painel; sem nenhuma, a explicação de como começar.
  $('cmConteudo').innerHTML = `<div class="cm-goals-filtros"><label>Mês de referência<input class="cm-input" id="cmMetasMes" type="month" value="${esc(S.goalMonth)}"></label><button type="button" class="cm-button cm-quiet" id="cmMetasTodosMeses" ${S.goalMonth ? '' : 'disabled'}>Todos os meses</button><button type="button" class="cm-button cm-quiet cm-indicadores-botao" data-action="library">${icon('chart')}Indicadores<span>${indicators().length}</span></button></div>` + (all.length
    ? painel || summary(metas)
    : `<div id="cmListaMetas"></div>`);
  $('cmMetasMes').onchange = (e) => {
    if (!e.target.validity.valid) return;
    S.goalMonth = e.target.value;
    renderGoals();
  };
  $('cmMetasTodosMeses').onclick = () => { S.goalMonth = ''; renderGoals(); };
  const mp = document.querySelector('#cmConteudo .mp');
  if (mp) {
    window.MetasPainel.ligar(mp);
    const abrir = (e) => {
      const l = e.target.closest('.mp-linha[data-goal]');
      if (!l || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
      if (e.type === 'keydown') e.preventDefault();
      // Rascunho ou pausada ainda não conta nada: abre a meta direto
      if (l.classList.contains('mp-parada')) return showGoal(l.dataset.goal);
      alternarDetalhe(l, mp.querySelector(`[data-meta-det="${l.dataset.goal}"]`));
    };
    mp.addEventListener('click', abrir);
    mp.addEventListener('keydown', abrir);
  }
  if (!all.length) {
    if (S.goalMonth) {
      $('cmListaMetas').innerHTML = empty('Nenhuma meta neste mês', 'Escolha outro mês ou clique em Todos os meses para visualizar os acompanhamentos.');
      return;
    }
    $('cmListaMetas').innerHTML =
      empty(
        'Uma meta começa com uma escolha',
        'Conheça os indicadores disponíveis e escolha o que sua empresa quer alcançar. Você define as pessoas, o objetivo e o período.',
        `<button class="cm-button cm-primary" data-action="library">${icon('box')}Explorar indicadores</button>${S.data.pode_editar ? '' : ''}`,
      ) +
      `<div class="cm-start-note">${icon('shield')}<div><strong>Você escolhe o que entra na avaliação.</strong>Nenhum indicador vira cobrança automaticamente. Cada resultado mostra sua fonte, e a falta de registros aparece como dados insuficientes.</div></div>`;
    return;
  }
}
function renderGoalList() {
  const list = S.data.metas.filter(
    (m) =>
      m.status !== 'encerrada' &&
      normal(m.nome + ' ' + audience(m)).includes(normal(S.goalQ)) &&
      (!S.goalStatus ||
        m.status === S.goalStatus ||
        (S.goalStatus === 'sem_dados' && m.resultado?.valor == null) ||
        (S.goalStatus === 'atingida' && m.resultado?.atingida)),
  );
  $('cmListaMetas').innerHTML = list.length
    ? `<div class="cm-grid">${list
        .map((m) => {
          const i = indicator(m.indicador),
            r = m.resultado || {},
            valid = r.valor != null;
          return `<article class="cm-goal"><div class="cm-card-top"><span class="cm-area-label">${esc(i?.area)}</span>${badge(m)}</div><h3>${esc(m.nome)}</h3><div class="cm-goal-sub">${esc(audience(m))} · ${esc(i?.nome)}</div><div class="cm-goal-values"><strong class="${valid ? '' : 'cm-no-result'}">${valid ? esc(value(r.valor, i?.unidade)) : 'Aguardando dados'}</strong><span>${esc(target(m))}</span></div><div class="cm-progress" aria-label="Cumprimento da meta"><span style="width:${valid ? Math.max(0, Math.min(100, Number(r.atingimento) || 0)) : 0}%"></span></div><div class="cm-progress-caption"><span>${date(m.inicio)} a ${date(m.fim)}</span><span>${r.amostra || 0} registros válidos</span></div><div class="cm-card-footer"><span class="cm-lock">${esc(scopes[m.escopo])} · peso ${number(m.peso)}</span><button class="cm-link" data-goal="${m.id}">Ver resultado ${icon('arrow')}</button></div></article>`;
        })
        .join('')}</div>`
    : empty(
        'Nenhuma meta com esses filtros',
        'Altere a busca ou a situação para encontrar uma meta.',
      );
}
// Abre/fecha embaixo da linha a tabela do que entra na conta da meta (Minhas metas e Histórico)
async function alternarDetalhe(linha, det) {
  const aberto = linha.getAttribute('aria-expanded') === 'true';
  linha.setAttribute('aria-expanded', String(!aberto));
  linha.classList.toggle('is-aberta', !aberto);
  det.hidden = aberto;
  if (aberto) return;
  const id = det.dataset.metaDet || det.dataset.histDet,
    aj = {
      indicador: indicator,
      quem: audience,
      objetivo: target,
      valor: (v, u) => value(v, u),
      data: date,
      datahora: datetime,
      avatar: (uid) => {
        try { return sb.storage.from('avatares').getPublicUrl(`${empresa}/${uid}.jpg`).data?.publicUrl || ''; } catch (_) { return ''; }
      },
    },
    cache = (S.histDet = S.histDet || {}),
    pinta = () => {
      det.innerHTML = window.MetasHistorico.detalhe(cache[id], aj);
      window.MetasHistorico.ligarDetalhe?.(det, sb);
    };
  if (cache[id]) return pinta();
  det.innerHTML = `<div class="cm-loading"><span class="cm-spinner"></span>Conferindo o resultado…</div>`;
  try {
    const [d, evid] = await Promise.all([
      rpc('metas_detalhe', { p_id: id }),
      rpc('metas_evidencias', { p_id: id }).catch(() => null),
    ]);
    cache[id] = { ...d, evid };
    if (!det.hidden) pinta();
  } catch (e) {
    det.innerHTML = `<div class="mh-tab-vazia">Não foi possível consultar: ${esc(e.message)}</div>`;
  }
}
function metasResultado() {
  return S.data.metas.filter((m) => {
    const mes = S.resultMonth;
    const noPeriodo = !mes || (String(m.inicio).slice(0, 7) <= mes && String(m.fim).slice(0, 7) >= mes);
    return noPeriodo && (!S.resultSector || (m.escopo === 'setor' && m.setor === S.resultSector)) &&
      (!S.resultStatus || window.MetasHistorico.situacao(m, S.data.hoje).cls === S.resultStatus);
  });
}
async function carregarFotosPessoas(pessoas) {
  if (!pessoas.length) return;
  try {
    const { data, error } = await sb.from("funcionarios_publico").select('id,foto_url').eq('empresa_id', empresa).in('id', pessoas.map((p) => p.id));
    if (error) return;
    const fotos = new Map((data || []).map((p) => [p.id, p.foto_url]));
    const urls = new Map();
    // um pedido só para todas as fotos (antes era um por foto)
    const paths = [...new Set([...fotos.values()].filter((f) => f && !/^https?:\/\//i.test(f)))];
    if (paths.length) {
      const { data } = await sb.storage.from('funcionarios-fotos').createSignedUrls(paths, 3600);
      (data || []).forEach((r, i) => { if (r?.signedUrl) urls.set(r.path || paths[i], r.signedUrl); });
    }
    pessoas.forEach((p) => { const foto = fotos.get(p.id); p.foto = /^https?:\/\//i.test(foto || '') ? foto : urls.get(foto) || ''; });
  } catch (_) { /* Sem foto de RH, usa o avatar da conta ou as iniciais. */ }
}
function renderHistory() {
  const list = metasResultado();
  const setores = [...new Set([...(S.data.setores || []), ...S.data.metas.filter((m) => m.escopo === 'setor').map((m) => m.setor)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const aj = {
    hoje: S.data.hoje,
    pessoas: S.data.pessoas || [],
    avatar: (id) => {
      try { return sb.storage.from('avatares').getPublicUrl(`${empresa}/${id}.jpg`).data?.publicUrl || ''; } catch (_) { return ''; }
    },
    indicador: indicator,
    quem: audience,
    objetivo: target,
    valor: (v, u) => value(v, u),
    data: date,
    datahora: datetime,
  };
  const grupos = [['setor', 'Metas do setor'], ['pessoa', 'Metas individuais'], ['empresa', 'Metas da empresa']];
  const listas = grupos.map(([escopo, titulo]) => {
    const metas = list.filter((m) => m.escopo === escopo);
    if (!metas.length) return '';
    const atingidas = metas.filter((m) => window.MetasHistorico.situacao(m, S.data.hoje).cls === 'ok').length;
    return `<section class="mh-grupo" data-resultado-escopo="${escopo}"><header class="mh-grupo-topo"><h3>${titulo}<span>${metas.length}</span></h3><span class="mh-grupo-balanco">${atingidas} de ${metas.length} atingidas</span></header>${window.MetasHistorico.html(metas, aj)}</section>`;
  }).join('');
  $('cmConteudo').innerHTML =
    `
    <section class="mh-painel">
      <div class="mh-filtros"><label>Mês de referência<input class="cm-input" id="cmResultadoMes" type="month" value="${esc(S.resultMonth)}"></label><label>Setor<select class="cm-input" id="cmResultadoSetor"><option value="">Todos os setores</option>${setores.map((s) => `<option value="${esc(s)}" ${S.resultSector === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label><label>Situação<select class="cm-input" id="cmResultadoSituacao">${[['', 'Todas as situações'], ['ok', 'Atingidas'], ['nao', 'Não atingidas'], ['andamento', 'Em andamento'], ['sem', 'Sem avaliação']].map(([v, n]) => `<option value="${v}" ${S.resultStatus === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label><button type="button" class="cm-button cm-quiet" id="cmResultadoLimpar">Limpar filtros</button></div>
    </section><div id="cmResultadosListas">${list.length ? listas : empty('Nenhuma meta com esses filtros', 'Selecione outro período ou setor, ou cadastre uma meta na aba Metas.')}</div>`;
  [['cmResultadoMes', 'resultMonth'], ['cmResultadoSetor', 'resultSector'], ['cmResultadoSituacao', 'resultStatus']].forEach(([id, chave]) => {
    $(id).addEventListener('change', (e) => { S[chave] = e.target.value; renderHistory(); });
  });
  $('cmResultadoLimpar').onclick = () => { S.resultMonth = ''; S.resultSector = ''; S.resultStatus = ''; renderHistory(); };
  const host = $('cmResultadosListas');
  if (!host) return;
  host.addEventListener('error', (e) => {
    if (e.target.matches('.mh-meta-avatar img')) e.target.hidden = true;
  }, true);
  const abrir = (linha) =>
    alternarDetalhe(linha, host.querySelector(`[data-hist-det="${linha.dataset.hist}"]`));
  host.addEventListener('click', (e) => {
    const l = e.target.closest('.mh-linha');
    if (l) abrir(l);
  });
  host.addEventListener('keydown', (e) => {
    const l = e.target.closest('.mh-linha');
    if (l && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      abrir(l);
    }
  });
}
function pairs(rows) {
  return `<dl class="cm-pairs">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
}
const closeButton = () =>
  `<button class="cm-close" data-close aria-label="Fechar">${icon('close')}</button>`;
function showIndicator(key) {
  const i = indicator(key);
  if (!i) return;
  S.detailSeq++;
  S.detIndicador = key;
  carregarHistorico();
  $('cmDetalheCorpo').innerHTML =
    `<header class="cm-dialog-head"><div><span class="cm-eyebrow">${esc(i.area)} · ${esc(units[i.unidade])}</span><h2 id="cmDetalheTitulo">${esc(i.nome)}</h2><p>${esc(i.descricao)}</p></div>${closeButton()}</header><section class="cm-detail-section" id="cmTendDetalhe">${window.MetasTendencia ? window.MetasTendencia.detalhe(i, S.hist, value) : ''}</section><section class="cm-detail-section">${pairs(
      [
        ['Como calcula', i.formula],
        ['De onde vem', i.fonte],
        ['Pode acompanhar', i.escopos.map((s) => scopes[s]).join(', ')],
        ['Vínculo com pessoas', i.atribuicao],
      ],
    )}</section><section class="cm-detail-section"><h3>Para interpretar corretamente</h3><p>${esc(i.ressalva)}</p><p class="cm-disclaimer">Um indicador disponível não significa que já existam dados suficientes na sua empresa. A prévia da meta mostra os registros válidos do período escolhido.</p></section><footer class="cm-wizard-footer"><span class="cm-lock">${icon('shield')}Cálculo automático</span>${i.pode_consultar && S.data.pode_editar ? `<button class="cm-button cm-primary" data-create="${esc(i.chave)}">${icon('plus')}Criar meta com esse indicador</button>` : `<span class="cm-lock">${!i.pode_consultar ? 'Exige acesso ao módulo de origem' : 'Acompanhamento disponível para consulta'}</span>`}</footer>`;
  if (!$('cmDetalhe').open) $('cmDetalhe').showModal();
  window.MetasPainel?.ligar($('cmTendDetalhe'));
}
async function showGoal(id) {
  const seq = ++S.detailSeq;
  $('cmDetalheCorpo').innerHTML =
    `<header class="cm-dialog-head"><h2 id="cmDetalheTitulo">Resultado da meta</h2>${closeButton()}</header><div class="cm-loading"><span class="cm-spinner"></span>Conferindo o resultado…</div>`;
  if (!$('cmDetalhe').open) $('cmDetalhe').showModal();
  try {
    const [d, evid] = await Promise.all([
      rpc('metas_detalhe', { p_id: id }),
      rpc('metas_evidencias', { p_id: id }).catch(() => null),
    ]);
    if (seq !== S.detailSeq || !$('cmDetalhe').open) return;
    const m = d.meta,
      r = d.resultado || {},
      i = r.indicador || indicator(m.indicador),
      can = S.data.pode_editar && m.status !== 'encerrada';
    const sit = window.MetasPainel ? window.MetasPainel.situacao(m.status === 'encerrada' ? { ...m, status: 'ativa', resultado: r } : { ...m, resultado: r }, S.data.hoje) : 'sem';
    const SIT = window.MetasPainel?.SIT || {};
    const cor = m.status === 'encerrada' ? (r.atingida ? '#0aac23' : r.valor == null ? '#b8c0be' : '#dc3c3d') : SIT[sit]?.cor || '#257de0';
    const at = Number(r.atingimento);
    const nomeAcao = { criada: 'Meta criada', atualizada: 'Rascunho atualizado', ativa: 'Meta ativada', pausada: 'Meta pausada', encerrada: 'Resultado fechado' };
    const aj = { indicador: indicator, quem: audience, objetivo: target, valor: (v, u) => value(v, u), data: date, datahora: datetime,
      avatar: (uid) => { try { return sb.storage.from('avatares').getPublicUrl(`${empresa}/${uid}.jpg`).data?.publicUrl || ''; } catch (_) { return ''; } } };
    const registros = window.MetasHistorico
      ? window.MetasHistorico.detalhe({ meta: m, resultado: r, evid }, aj).replace(/<div class="mh-abrir">[\s\S]*$/, '')
      : '';
    const info = (rot, v) => (v == null || v === '' ? '' : `<div class="gd-info"><span>${esc(rot)}</span><strong>${esc(v)}</strong></div>`);
    $('cmDetalheCorpo').innerHTML =
      `<header class="gd-head"><div>${i.area ? `<span class="gd-chip">${esc(i.area)}</span>` : ''}<span class="gd-quem">${esc(audience(m))}</span><h2 id="cmDetalheTitulo">${esc(m.nome)}</h2><p>${date(m.inicio)} a ${date(m.fim)}</p></div>${closeButton()}</header>
      <section class="gd-hero">
        <div class="gd-num"><span>Resultado</span><strong style="color:${cor}">${esc(value(r.valor, i.unidade))}</strong><small>${esc(target(m))}</small></div>
        <div class="gd-prog">
          <div class="gd-prog-top">${badge({ ...m, resultado: r })}<b>${Number.isFinite(at) ? Math.round(at) + '% do objetivo' : 'Sem resultado ainda'}</b></div>
          <div class="gd-barra"><span style="width:${Math.max(r.valor == null ? 0 : 2, Math.min(100, at || 0))}%;background:${cor}"></span></div>
          <small>${r.amostra || 0} registro${r.amostra === 1 ? '' : 's'} válido${r.amostra === 1 ? '' : 's'}${r.registros > (r.amostra || 0) ? ` de ${r.registros}` : ''}${m.status === 'encerrada' ? ' · resultado fechado' : ''}</small>
        </div>
      </section>
      <nav class="gd-abas" role="tablist">
        <button type="button" role="tab" data-gd="reg" aria-selected="true">Registros <i>${r.amostra || 0}</i></button>
        <button type="button" role="tab" data-gd="como" aria-selected="false">Como é calculado</button>
        <button type="button" role="tab" data-gd="hist" aria-selected="false">Histórico</button>
      </nav>
      <section class="gd-painel" data-gd-painel="reg">${registros || '<p class="gd-vazio">Não há registros neste período.</p>'}</section>
      <section class="gd-painel" data-gd-painel="como" hidden>
        <div class="gd-infos">${info('Indicador', i.nome)}${info('Como calcula', i.formula)}${info('De onde vêm os dados', i.fonte)}${info('Quem é acompanhado', audience(m))}${info('Objetivo', target(m))}${info('Período', `${date(m.inicio)} a ${date(m.fim)}`)}${m.observacao ? info('Recado para a equipe', m.observacao) : ''}</div>
        ${i.ressalva ? `<p class="gd-nota">${esc(i.ressalva)}</p>` : ''}
        ${r.incompletos ? `<p class="gd-nota">${r.incompletos} registro(s) sem informação suficiente ficaram fora da conta.</p>` : ''}
        <p class="gd-nota">${m.status === 'encerrada' ? 'O resultado foi fechado e não muda mais, mesmo se os registros forem alterados depois.' : 'O resultado é atualizado sozinho conforme a operação registra os dados.'}</p>
      </section>
      <section class="gd-painel" data-gd-painel="hist" hidden><ol class="gd-linha">${(d.historico || []).map((h) => `<li><strong>${esc(nomeAcao[h.acao] || h.acao)}</strong><span>${datetime(h.em)}</span></li>`).join('')}</ol></section>
      <footer class="cm-wizard-footer">${S.data.pode_editar ? `<button class="cm-link" data-duplicate="${m.id}">${icon('copy')}Duplicar meta</button>` : '<span></span>'}<div>${can && m.status === 'rascunho' ? `<button class="cm-button" data-edit="${m.id}">Editar rascunho</button>` : ''}${can && m.status !== 'rascunho' ? `<button class="cm-button" data-status="${m.status === 'pausada' ? 'ativa' : 'pausada'}" data-id="${m.id}">${m.status === 'pausada' ? 'Retomar' : 'Pausar'}</button>` : ''}${can && m.status !== 'rascunho' && m.fim <= S.data.hoje ? `<button class="cm-button cm-primary" data-status="encerrada" data-id="${m.id}">Fechar resultado</button>` : ''}</div></footer>`;
    const corpo = $('cmDetalheCorpo');
    window.MetasHistorico?.ligarDetalhe?.(corpo.querySelector('[data-gd-painel="reg"]'), sb);
    corpo.querySelectorAll('[data-gd]').forEach((b) =>
      b.addEventListener('click', () => {
        corpo.querySelectorAll('[data-gd]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
        corpo.querySelectorAll('[data-gd-painel]').forEach((p) => (p.hidden = p.dataset.gdPainel !== b.dataset.gd));
      }),
    );
  } catch (e) {
    if (seq === S.detailSeq)
      $('cmDetalheCorpo').innerHTML =
        `<header class="cm-dialog-head"><h2 id="cmDetalheTitulo">Não foi possível consultar</h2>${closeButton()}</header><section class="cm-detail-section"><p>${esc(e.message)}</p></section>`;
  }
}
function defaults(i) {
  const today = S.data.hoje,
    [y, m] = today.split('-').map(Number),
    end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return {
    indicador: i?.chave || '',
    nome: i?.nome || '',
    escopo: 'empresa',
    pessoa_id: '',
    setor: '',
    inicio: today.slice(0, 7) + '-01',
    fim: end,
    regra: i?.direcao || 'minimo',
    alvo: i?.unidade === 'percentual' ? 95 : '',
    limite: '',
    peso: 1,
    amostra_minima: 1,
    observacao: '',
  };
}
function startWizard(key, existing = null, duplicate = false) {
  if (!S.data?.pode_editar) {
    toast('Você não tem permissão para configurar metas.');
    return;
  }
  const i = indicator(key || existing?.indicador);
  if (i && !i.pode_consultar) {
    toast('Você precisa de acesso ao módulo de origem.');
    return;
  }
  if ($('cmDetalhe').open) $('cmDetalhe').close();
  const d = existing ? { ...existing } : defaults(i);
  if (duplicate) {
    const dates = defaults(i);
    Object.assign(d, {
      nome: existing.nome + ' · nova meta',
      inicio: dates.inicio,
      fim: dates.fim,
    });
  }
  d.requisicao = crypto.randomUUID();
  S.wizard = {
    step: i ? 2 : 1,
    def: d,
    id: duplicate ? null : existing?.id || null,
    revisao: duplicate ? null : existing?.revisao || null,
    preview: null,
    saving: false,
  };
  renderWizard();
  $('cmWizard').showModal();
}
function wizardHead() {
  const w = S.wizard;
  return `<header class="cw-head"><div class="cw-passos">${['O que acompanhar', 'Objetivo e período']
    .map((t, k) => `<span class="cw-passo ${w.step === k + 1 ? 'is-atual' : w.step > k + 1 ? 'is-feito' : ''}"><i>${w.step > k + 1 ? '✓' : k + 1}</i>${t}</span>`)
    .join('<span class="cw-traco"></span>')}</div><h2 id="cmWizardTitulo">${w.id ? 'Editar rascunho' : 'Nova meta'}</h2>${closeButton()}</header>`;
}
// Períodos rápidos (datas no formato AAAA-MM-DD)
function periodos() {
  const [y, m] = S.data.hoje.split('-').map(Number),
    f = (d) => d.toISOString().slice(0, 10),
    dia = (yy, mm, dd) => new Date(Date.UTC(yy, mm, dd)),
    tri = Math.floor((m - 1) / 3) * 3;
  return [
    ['mes', 'Este mês', f(dia(y, m - 1, 1)), f(dia(y, m, 0))],
    ['prox', 'Próximo mês', f(dia(y, m, 1)), f(dia(y, m + 1, 0))],
    ['tri', 'Este trimestre', f(dia(y, tri, 1)), f(dia(y, tri + 3, 0))],
    ['ano', 'Este ano', f(dia(y, 0, 1)), f(dia(y, 12, 0))],
  ];
}
function nomeSugerido(d, i) {
  const alvo = d.alvo === '' || d.alvo == null ? '' : value(Number(d.alvo), i.unidade);
  const quem = d.escopo === 'pessoa' ? S.data.pessoas.find((p) => p.id === d.pessoa_id)?.nome?.split(' ')[0] : d.escopo === 'setor' ? d.setor : '';
  const regra = d.regra === 'maximo' ? 'no máximo' : d.regra === 'faixa' ? 'entre' : 'pelo menos';
  return [i.nome, alvo ? `${regra} ${alvo}${d.regra === 'faixa' && d.limite ? ' e ' + value(Number(d.limite), i.unidade) : ''}` : '', quem ? '· ' + quem : '']
    .filter(Boolean)
    .join(' ')
    .slice(0, 120);
}
function seg(nome, atual, ops) {
  return `<div class="cw-seg" role="group">${ops.map(([v, t]) => `<button type="button" data-cw="${nome}" data-v="${esc(v)}" aria-pressed="${atual === v}">${t}</button>`).join('')}</div>`;
}
function renderWizard() {
  const w = S.wizard;
  if (!w) return;
  const i = indicator(w.def.indicador);
  if (w.step === 1) {
    const areas = [...new Set(indicators().filter((x) => x.pode_consultar).map((x) => x.area))].sort();
    w.area = w.area || '';
    $('cmWizardCorpo').innerHTML =
      wizardHead() +
      `<section class="cw-corpo"><h3 class="cw-pergunta">O que você quer acompanhar?</h3>
        <div class="cw-busca">${searchHtml('cmBuscaEscolha', 'Buscar: pedidos, avarias, recebimentos, atrasos…')}</div>
        <div class="cw-areas">${['', ...areas].map((a) => `<button type="button" data-cw-area="${esc(a)}" aria-pressed="${w.area === a}">${a ? esc(a) : 'Todas'}</button>`).join('')}</div>
        <div id="cmEscolhas" class="cw-lista"></div></section>`;
    const picks = () => {
      const q = normal($('cmBuscaEscolha').value),
        list = indicators().filter(
          (x) => x.pode_consultar && (!w.area || x.area === w.area) && normal(x.nome + ' ' + x.descricao + ' ' + x.area).includes(q),
        );
      $('cmEscolhas').innerHTML = list.length
        ? list
            .map(
              (x) =>
                `<button class="cw-card" data-pick="${esc(x.chave)}"><span class="cm-area-icon">${icon(areaIcon(x.area))}</span><span class="cw-card-txt"><strong>${esc(x.nome)}</strong><small>${esc(x.descricao || '')}</small><em>${esc(x.area)} · ${esc(units[x.unidade])}</em></span></button>`,
            )
            .join('')
        : '<p class="cw-vazio">Nada encontrado. Tente outra palavra ou escolha "Todas".</p>';
    };
    $('cmBuscaEscolha').addEventListener('input', picks);
    $('cmWizardCorpo').querySelectorAll('[data-cw-area]').forEach((b) =>
      b.addEventListener('click', () => {
        w.area = b.dataset.cwArea;
        $('cmWizardCorpo').querySelectorAll('[data-cw-area]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        picks();
      }),
    );
    picks();
    setTimeout(() => $('cmBuscaEscolha')?.focus(), 30);
    return;
  }
  const d = w.def;
  if (w.nomeAuto == null) w.nomeAuto = !w.id && (!d.nome || d.nome === i.nome);
  const per = periodos(),
    perAtual = per.find((p) => p[2] === d.inicio && p[3] === d.fim)?.[0] || (w.perLivre ? 'livre' : 'livre');
  const pct = i.unidade === 'percentual' ? 'max="100"' : '';
  const unid = { quantidade: '', percentual: '%', moeda: 'R$', horas: 'h', dias: 'dias' }[i.unidade] ?? '';
  $('cmWizardCorpo').innerHTML =
    wizardHead() +
    `<form id="cmGoalForm" class="cw-form" novalidate>
      <div class="cw-colunas">
        <div class="cw-campos">

          <div class="cw-bloco"><label class="cw-rot">Quem vai ser acompanhado?</label>
            ${seg('escopo', d.escopo, i.escopos.map((x) => [x, x === 'empresa' ? 'Toda a empresa' : x === 'setor' ? 'Um setor' : 'Uma pessoa']))}
            ${
              d.escopo === 'pessoa'
                ? `<select required id="pessoa_id" name="pessoa_id" class="cm-input cw-sub"><option value="">Escolha a pessoa</option>${S.data.pessoas
                    .filter((p) => p.ativo)
                    .map((p) => `<option value="${p.id}" ${d.pessoa_id === p.id ? 'selected' : ''}>${esc(p.nome)}${p.setor ? ' · ' + esc(p.setor) : ''}</option>`)
                    .join('')}</select>`
                : d.escopo === 'setor'
                  ? `<select required id="setor" name="setor" class="cm-input cw-sub"><option value="">Escolha o setor</option>${S.data.setores.map((x) => `<option ${d.setor === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`
                  : ''
            }
          </div>

          <div class="cw-bloco"><label class="cw-rot" for="alvo">Qual é o objetivo?</label>
            ${seg('regra', d.regra, [['minimo', 'Pelo menos'], ['maximo', 'No máximo'], ['faixa', 'Entre dois valores']])}
            <div class="cw-alvo">
              <span class="cw-num">${unid === 'R$' ? '<i>R$</i>' : ''}<input class="cm-input" id="alvo" name="alvo" type="number" inputmode="decimal" required min="0" step="0.01" ${pct} value="${esc(d.alvo ?? '')}" placeholder="0">${unid && unid !== 'R$' ? `<i>${unid}</i>` : ''}</span>
              ${d.regra === 'faixa' ? `<span class="cw-e">e</span><span class="cw-num">${unid === 'R$' ? '<i>R$</i>' : ''}<input class="cm-input" id="limite" name="limite" type="number" inputmode="decimal" required min="0" step="0.01" ${pct} value="${esc(d.limite ?? '')}" placeholder="0">${unid && unid !== 'R$' ? `<i>${unid}</i>` : ''}</span>` : ''}
            </div>
          </div>

          <div class="cw-bloco"><label class="cw-rot">Em que período?</label>
            ${seg('periodo', perAtual, [...per.map((p) => [p[0], p[1]]), ['livre', 'Outras datas']])}
            <div class="cw-datas" ${perAtual === 'livre' ? '' : 'hidden'}><label>De <input class="cm-input" type="date" id="inicio" name="inicio" required value="${esc(d.inicio)}"></label><label>até <input class="cm-input" type="date" id="fim" name="fim" required value="${esc(d.fim)}"></label></div>
          </div>

          <div class="cw-bloco"><label class="cw-rot" for="nome">Nome da meta</label>
            <input id="nome" class="cm-input" name="nome" required minlength="3" maxlength="120" value="${esc(w.nomeAuto ? nomeSugerido(d, i) : d.nome)}">
          </div>

          <div class="cw-bloco"><label class="cw-rot" for="observacao">Recado para a equipe <small class="cw-opc">opcional</small></label>
            <textarea class="cm-input" name="observacao" id="observacao" maxlength="1000" rows="2" placeholder="Ex.: foco nos eventos de fim de semana.">${esc(d.observacao)}</textarea>
          </div>
          <p id="cmWizardErro" class="cm-form-error" role="alert" hidden></p>
        </div>

        <aside class="cw-resumo" aria-live="polite">
          <span class="cw-resumo-rot">Sua meta</span>
          <div id="cwFrase" class="cw-frase"></div>
          <div id="cmPrevia" class="cw-previa"></div>
          <p class="cw-nota">${esc(i.fonte ? 'Fonte: ' + i.fonte : '')}</p>
        </aside>
      </div>
      <footer class="cw-rodape"><button type="button" class="cm-button cm-quiet" data-wizard="choose">Voltar</button><div><button type="button" class="cm-button" data-wizard="draft">Salvar rascunho</button><button type="submit" class="cm-button cm-primary">${icon('check')}Ativar meta</button></div></footer>
    </form>`;
  const form = $('cmGoalForm');
  const atualizar = () => {
    readForm();
    pintarResumo();
    agendarPrevia();
  };
  form.addEventListener('input', (e) => {
    if (e.target.id === 'nome') w.nomeAuto = false;
    readForm();
    if (w.nomeAuto && e.target.id !== 'nome') {
      $('nome').value = nomeSugerido(w.def, i);
      w.def.nome = $('nome').value;
    }
    pintarResumo();
    agendarPrevia();
  });
  form.addEventListener('change', atualizar);
  form.querySelectorAll('[data-cw]').forEach((b) =>
    b.addEventListener('click', () => {
      readForm();
      const k = b.dataset.cw, v = b.dataset.v;
      if (k === 'periodo') {
        const p = per.find((x) => x[0] === v);
        if (p) [w.def.inicio, w.def.fim] = [p[2], p[3]];
        w.perLivre = v === 'livre';
        form.querySelectorAll('[data-cw="periodo"]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        form.querySelector('.cw-datas').hidden = v !== 'livre';
        $('inicio').value = w.def.inicio;
        $('fim').value = w.def.fim;
        pintarResumo();
        agendarPrevia();
        return;
      }
      w.def[k] = v;
      w.preview = null;
      renderWizard();
    }),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (validar()) save('ativa');
  });
  pintarResumo();
  agendarPrevia(0);
}
function pintarResumo() {
  const w = S.wizard, d = w.def, i = indicator(d.indicador), el = $('cwFrase');
  if (!el) return;
  const alvo = d.alvo === '' || d.alvo == null ? '<u>?</u>' : esc(value(Number(d.alvo), i.unidade));
  const lim = d.limite === '' || d.limite == null ? '<u>?</u>' : esc(value(Number(d.limite), i.unidade));
  const quem =
    d.escopo === 'pessoa'
      ? esc(S.data.pessoas.find((p) => p.id === d.pessoa_id)?.nome || 'a pessoa escolhida')
      : d.escopo === 'setor'
        ? 'o setor ' + esc(d.setor || '?')
        : 'toda a empresa';
  const regra = d.regra === 'maximo' ? `no máximo <b>${alvo}</b>` : d.regra === 'faixa' ? `entre <b>${alvo}</b> e <b>${lim}</b>` : `pelo menos <b>${alvo}</b>`;
  el.innerHTML = `<strong>${esc(d.nome || i.nome)}</strong><p>Para ${quem}, chegar a ${regra} em <em>${esc(i.nome.toLowerCase())}</em>, de <b>${date(d.inicio)}</b> a <b>${date(d.fim)}</b>.</p>`;
}
function readForm() {
  const form = $('cmGoalForm');
  if (!form) return;
  S.wizard.def = { ...S.wizard.def, ...Object.fromEntries(new FormData(form)) };
  S.wizard.preview = null;
}
function wizardError(msg) {
  const el = $('cmWizardErro');
  if (el) {
    el.textContent = msg;
    el.hidden = !msg;
  }
}
function validar() {
  const form = $('cmGoalForm');
  readForm();
  const d = S.wizard.def;
  if (d.escopo === 'pessoa' && !d.pessoa_id) return wizardError('Escolha a pessoa que será acompanhada.'), false;
  if (d.escopo === 'setor' && !d.setor) return wizardError('Escolha o setor que será acompanhado.'), false;
  if (d.alvo === '' || d.alvo == null) return wizardError('Informe o valor do objetivo.'), $('alvo')?.focus(), false;
  if (d.regra === 'faixa' && (d.limite === '' || Number(d.limite) < Number(d.alvo)))
    return wizardError('O segundo valor precisa ser igual ou maior que o primeiro.'), false;
  if (!d.inicio || !d.fim || d.fim < d.inicio) return wizardError('O período precisa terminar depois de começar.'), false;
  if ((new Date(d.fim + 'T12:00:00Z') - new Date(d.inicio + 'T12:00:00Z')) / 86400000 > 366)
    return wizardError('Escolha um período de até um ano.'), false;
  if (!form.reportValidity()) return false;
  wizardError('');
  return true;
}
let previaTimer;
function agendarPrevia(ms = 600) {
  clearTimeout(previaTimer);
  const w = S.wizard, d = w?.def;
  const el = $('cmPrevia');
  if (!el) return;
  const faltando = d.alvo === '' || (d.escopo === 'pessoa' && !d.pessoa_id) || (d.escopo === 'setor' && !d.setor) || !d.inicio || !d.fim || d.fim < d.inicio;
  if (faltando) {
    el.innerHTML = '<div class="cw-prev-espera">Complete os campos para ver como a meta estaria hoje.</div>';
    return;
  }
  el.innerHTML = '<div class="cw-prev-espera"><span class="cm-spinner"></span> Calculando com os dados reais…</div>';
  previaTimer = setTimeout(async () => {
    const key = JSON.stringify(d);
    try {
      const r = await rpc('metas_simular', { p_def: d });
      if (S.wizard !== w || JSON.stringify(w.def) !== key) return;
      w.preview = r;
      renderPreview(r);
    } catch (e) {
      if (S.wizard === w) el.innerHTML = `<div class="cw-prev-espera">Não foi possível calcular agora.</div>`;
    }
  }, ms);
}
function renderPreview(r) {
  const d = S.wizard.def, i = indicator(d.indicador);
  const at = Number(r.atingimento);
  const cor = r.valor == null ? '#b8c0be' : r.atingida ? '#0aac23' : '#2a78d6';
  $('cmPrevia').innerHTML = `<div class="cw-prev">
    <span class="cw-resumo-rot">Se fosse hoje</span>
    <strong style="color:${cor}">${esc(value(r.valor, i.unidade))}</strong>
    ${r.valor == null ? `<p>Ainda não há registros suficientes neste período (mínimo ${esc(d.amostra_minima)}).</p>` : `<div class="cw-barra"><span style="width:${Math.max(2, Math.min(100, at || 0))}%;background:${cor}"></span></div><p>${r.atingida ? 'O objetivo já estaria alcançado.' : `${Number.isFinite(at) ? Math.round(at) + '% do objetivo.' : 'Ainda abaixo do objetivo.'}`}</p>`}
    <small>${r.amostra} registro${r.amostra === 1 ? '' : 's'} válido${r.amostra === 1 ? '' : 's'} no período</small>
  </div>`;
}
async function save(status) {
  const w = S.wizard;
  if (!w || w.saving) return;
  w.saving = true;
  wizardError('');
  $('cmWizard')
    .querySelectorAll('button')
    .forEach((b) => (b.disabled = true));
  try {
    await rpc('metas_salvar', {
      p_def: { ...w.def, status },
      p_id: w.id,
      p_revisao: w.revisao,
    });
    $('cmWizard').close();
    S.wizard = null;
    switchTab('metas');
    await load();
    toast(
      status === 'ativa'
        ? 'Meta ativada. O acompanhamento já está disponível.'
        : 'Rascunho salvo para continuar depois.',
    );
  } catch (e) {
    wizardError(e.message);
    w.saving = false;
    $('cmWizard')
      .querySelectorAll('button')
      .forEach((b) => (b.disabled = false));
  }
}
async function changeStatus(id, status, button) {
  const m = S.data.metas.find((x) => x.id === id);
  if (!m) return;
  if (status === 'encerrada') {
    $('cmDetalhe').querySelector('.cm-wizard-footer').innerHTML =
      `<div><p class="cm-disclaimer" style="margin:0">Fechar preserva a regra e o resultado atual. Essa ação não reabre a meta.</p></div><div><button class="cm-button" data-goal="${id}">Voltar</button><button class="cm-button cm-primary" data-confirm-close="${id}">Confirmar fechamento</button></div>`;
    return;
  }
  await mutateStatus(m, status, button);
}
async function mutateStatus(m, status, button) {
  $('cmDetalheCorpo').querySelector('.cm-status-error')?.remove();
  button.disabled = true;
  try {
    await rpc('metas_alterar_status', {
      p_id: m.id,
      p_status: status,
      p_revisao: m.revisao,
    });
    $('cmDetalhe').close();
    await load();
    toast(
      status === 'encerrada'
        ? 'Resultado fechado e preservado no histórico.'
        : status === 'pausada'
          ? 'Meta pausada e retirada do índice geral.'
          : 'Meta ativada novamente.',
    );
  } catch (e) {
    if ($('cmDetalhe').open) {
      const error = document.createElement('p');
      error.className = 'cm-form-error cm-status-error';
      error.setAttribute('role', 'alert');
      error.style.padding = '0 24px 18px';
      error.textContent = e.message;
      $('cmDetalheCorpo').append(error);
    } else toast(e.message);
    button.disabled = false;
  }
}
function exportHistory() {
  const rows = [
    [
      'Meta',
      'Indicador',
      'Acompanhamento',
      'Início',
      'Fim',
      'Regra',
      'Objetivo',
      'Limite',
      'Resultado',
      'Situação',
      'Fechamento',
      'Registros válidos',
    ],
    ...metasResultado()
      .map((m) => [
        m.nome,
        indicator(m.indicador)?.nome,
        audience(m),
        m.inicio,
        m.fim,
        m.regra,
        m.alvo,
        m.limite,
        m.resultado?.valor,
        window.MetasHistorico.situacao(m, S.data.hoje).nome,
        m.status === 'encerrada' ? 'Fechado' : 'Provisório',
        m.resultado?.amostra,
      ]),
  ];
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+@\-\t\r]/.test(s)) s = String.fromCharCode(39) + s;
    return (
      String.fromCharCode(34) +
      s.replaceAll(String.fromCharCode(34), String.fromCharCode(34, 34)) +
      String.fromCharCode(34)
    );
  };
  const csv = '\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
  const url = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'metas-resultados.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.dataset.tab) return switchTab(b.dataset.tab);
  if (b.hasAttribute('data-close')) {
    const d = b.closest('dialog');
    if (d === $('cmWizard') && S.wizard?.saving) return;
    d?.close();
    return;
  }
  if (b.dataset.area) {
    S.area = b.dataset.area;
    S.page = 1;
    renderLibrary();
    return;
  }
  if (b.dataset.page) {
    S.page += Number(b.dataset.page);
    renderIndicatorList();
    return;
  }
  if (b.dataset.indicator) return showIndicator(b.dataset.indicator);
  if (b.hasAttribute('data-create')) return startWizard(b.dataset.create);
  if (b.dataset.goal) return showGoal(b.dataset.goal);
  if (b.dataset.pick) {
    const w = S.wizard,
      i = indicator(b.dataset.pick);
    w.def = {
      ...defaults(i),
      ...w.def,
      indicador: i.chave,
      nome: i.nome,
      escopo: 'empresa',
      regra: i.direcao,
      alvo: i.unidade === 'percentual' ? 95 : '',
      limite: '',
    };
    w.step = 2;
    w.preview = null;
    w.nomeAuto = null;
    w.perLivre = false;
    renderWizard();
    return;
  }
  if (b.dataset.edit || b.dataset.duplicate) {
    const m = S.data.metas.find(
      (m) => m.id === (b.dataset.edit || b.dataset.duplicate),
    );
    if (m) return startWizard(m.indicador, m, !!b.dataset.duplicate);
  }
  if (b.dataset.status) return changeStatus(b.dataset.id, b.dataset.status, b);
  if (b.dataset.confirmClose) {
    const m = S.data.metas.find((m) => m.id === b.dataset.confirmClose);
    if (m) return mutateStatus(m, 'encerrada', b);
  }
  if (b.dataset.wizard) {
    const w = S.wizard;
    if (!w || w.saving) return;
    const a = b.dataset.wizard;
    if (a === 'choose') {
      readForm();
      w.step = 1;
      renderWizard();
    } else if (a === 'draft') {
      readForm();
      if (!w.def.nome || w.def.nome.length < 3) return wizardError('Dê um nome à meta para salvar o rascunho.');
      save('rascunho');
    }
    else if (a === 'save') save('ativa');
    return;
  }
  if (b.dataset.action === 'retry') load();
  else if (b.dataset.action === 'library') switchTab('indicadores');
  else if (b.dataset.action === 'goals') switchTab('metas');
  else if (b.dataset.action === 'new') startWizard();
  else if (b.dataset.action === 'export') exportHistory();
});
$('cmAtualizar')?.addEventListener('click', load);
// Clicar no cartão do indicador já começa a meta (os botões do cartão continuam com a ação deles)
const cardCriar = (e) => {
  const c = e.target.closest('[data-card-create]');
  if (!c || e.target.closest('button, a')) return;
  if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  startWizard(c.dataset.cardCreate);
};
document.addEventListener('click', cardCriar);
document.addEventListener('keydown', cardCriar);
$('cmWizard').addEventListener('cancel', (e) => {
  if (S.wizard?.saving) e.preventDefault();
});
$('cmDetalhe').addEventListener('close', () => S.detailSeq++);
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
(async () => {
  try {
    const ctx = await window.aguardarContexto();
    empresa = ctx?.empresa_id;
    sb = window.supabaseClient;
    if (!empresa || !sb)
      throw Error('Entre no sistema para consultar as metas da empresa.');
    await load();
  } catch (e) {
    notice(e.message);
    $('cmConteudo').innerHTML = empty(
      'Acesso necessário',
      'Entre no sistema com uma conta autorizada para consultar a Central de Metas.',
    );
    $('cmApp').setAttribute('aria-busy', 'false');
  }
})();
