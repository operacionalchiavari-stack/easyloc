(function () {
  'use strict';
  const abas = [...document.querySelectorAll('#plTopoUnificado [data-modulo]')];
  const iniciados = new Set();
  const permitidos = new Set();
  // A mesma origem de tempo mantém os indicadores em fase, mesmo com carregamentos separados.
  const navegacao=document.getElementById('plModuloAbas');
  if(navegacao){
    let pendente=false;
    const sincronizar=()=>{
      if(pendente)return;pendente=true;
      requestAnimationFrame(()=>{
        pendente=false;
        navegacao.querySelectorAll('.pl-alerta-aba').forEach(indicador=>{
          (indicador.getAnimations?.({subtree:true})||[]).forEach(animacao=>{if(animacao.animationName==='pl-alerta-aba-anel')animacao.ready.then(()=>{if(animacao.playState!=='idle')animacao.startTime=0;}).catch(()=>{});});
        });
      });
    };
    new MutationObserver(sincronizar).observe(navegacao,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
    sincronizar();
  }
  let atual = null;
  // Pesquisa única na linha das abas: filtra a aba aberta (as abas com campo próprio recebem o texto por aqui).
  const campoBusca = document.getElementById('plBusca');
  let esperaBusca = 0;
  const textoBusca = {};
  const areaBusca = { fretes: 'plModuloFretes', free: 'plModuloFree', uber: 'plModuloUber', divergencias: 'plModuloDivergencias' };
  function aplicarBusca() {
    if (!campoBusca) return;
    if (atual === 'equipe') window.PainelCronogramaEquipe?.buscar(campoBusca.value);
    else if (atual === 'rua') window.PainelRua?.buscar(campoBusca.value);
    else if (atual === 'entrega' || atual === 'coleta') window.EntregasColetas.buscar();
    else {
      const interno = document.getElementById(areaBusca[atual] || '')?.querySelector('[data-busca]');
      if (interno && interno.value !== campoBusca.value) { interno.value = campoBusca.value; interno.dispatchEvent(new Event('input', { bubbles: true })); }
    }
  }
  campoBusca?.addEventListener('input', () => { textoBusca[atual] = campoBusca.value; clearTimeout(esperaBusca); esperaBusca = setTimeout(aplicarBusca, 180); });
  campoBusca?.addEventListener('keydown', e => { if (e.key === 'Escape' && campoBusca.value) { e.preventDefault(); campoBusca.value = ''; campoBusca.dispatchEvent(new Event('input')); } });
  // Cronograma: a mesma tela do menu, num quadro do tamanho do resto da janela.
  // Semana compartilhada entre Cronograma e Visão da rua (terça a segunda, igual ao cronograma).
  window.PainelSemana = (() => {
    const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const br = d => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
    const terca = base => { const d = new Date(base); d.setHours(0, 0, 0, 0); const dia = d.getDay(); d.setDate(d.getDate() - (dia === 2 ? 0 : dia > 2 ? dia - 2 : dia + 5)); return d; };
    const atual = terca(new Date()), estado = {inicio: new Date(atual)};
    const fim = () => { const d = new Date(estado.inicio); d.setDate(d.getDate() + 6); return d; };
    const rotulo = () => 'Semana: ' + br(estado.inicio).slice(0, 5) + ' a ' + br(fim());
    function pintar() { document.querySelectorAll('[data-crono-semana-rotulo]').forEach(r => { r.textContent = rotulo(); }); }
    document.addEventListener('click', ev => {
      const b = ev.target.closest('[data-crono-semana]'); if (!b) return;
      const dias = Number(b.dataset.cronoSemana) || 0; estado.inicio.setDate(estado.inicio.getDate() + dias); pintar();
      try { document.querySelector('.pl-cronograma-quadro')?.contentWindow?.mudarSemana?.(dias); } catch (_) {}
      window.PainelRua?.definirSemana?.(iso(estado.inicio), iso(fim()));
    });
    return { inicio: () => iso(estado.inicio), fim: () => iso(fim()), pintar, diferencaInicial: () => Math.round((estado.inicio - atual) / 86400000) };
  })();
  function abrirCronograma() {
    const caixa = document.getElementById('plModuloCronograma');
    if (caixa.querySelector('iframe')) return;
    const quadro = document.createElement('iframe');
    quadro.className = 'pl-cronograma-quadro';
    quadro.title = 'Cronograma';
    quadro.src = '../../Chiavari/Cronograma/cronograma.html?embutido=1';
    caixa.appendChild(quadro);
    // O quadro tem a altura do conteúdo: só a página do painel rola (sem barra dentro da outra).
    quadro.style.height = '600px';
    const ajustar = () => { fixar(); try { const d = quadro.contentDocument; if (!d?.body) return; const fim = [...d.querySelectorAll('.topbar,.board-wrap,#cronogramaTabela,.crono-tabela-scroll')].filter(el => el.offsetParent !== null || el.getClientRects().length).reduce((m, el) => Math.max(m, el.getBoundingClientRect().bottom), 0); const h = Math.ceil(fim + 16); if (h && Math.abs(h - quadro.offsetHeight) > 2) quadro.style.height = h + 'px'; } catch (_) {} };
    // Semana e "ver como tabela" ficam na linha das abas e mandam no cronograma de dentro.
    const barra = document.getElementById('plCronoSemana');
    const rotulo = barra.querySelector('[data-crono-semana-rotulo]');
    barra.addEventListener('click', ev => { const w = quadro.contentWindow; if (!w) return; const b = ev.target.closest('[data-crono-tabela]'); if (b) w.document.getElementById('btnVisualizacaoCronograma')?.click(); });
    const lerSemana = () => { try { const d = quadro.contentDocument; const tb = d.getElementById('btnVisualizacaoCronograma'); if (tb) { const on = tb.getAttribute('aria-pressed') === 'true'; const bt = barra.querySelector('[data-crono-tabela]'); bt.classList.toggle('is-ativo', on); bt.title = bt.ariaLabel = tb.title || bt.title; } } catch (_) {} };
    // Linha dos dias fica no painel (presa sob as abas, sem tremer): espelha as colunas do cronograma de dentro.
    const cab = document.createElement('div');
    cab.className = 'pl-crono-cab'; cab.setAttribute('aria-hidden', 'true');
    caixa.insertBefore(cab, quadro);
    let assinaturaCab = '';
    const fixar = () => { try { const d = quadro.contentDocument; const tabela = d?.getElementById('cronogramaGrade'); if (!tabela) return; const ths = [...(tabela.tHead?.rows[0]?.cells || [])]; const linha = [...tabela.tBodies[0]?.rows || []].find(r => r.cells.length === ths.length); const base = tabela.getBoundingClientRect().left; const cols = ths.map((th, k) => { const ref = (linha?.cells[k] || th).getBoundingClientRect(); return {w: ref.width, t: (th.querySelector('.th-dia') || th).textContent.trim(), p: th.classList.contains('crono-pedido-col') || k === 0}; }); const topoAbas = document.getElementById('plTopoUnificado'); cab.style.top = (topoAbas?.offsetHeight || 0) + 'px'; cab.style.paddingLeft = base + 'px'; cab.style.width = (base + tabela.getBoundingClientRect().width) + 'px'; const ass = JSON.stringify(cols.map(c => [Math.round(c.w), c.t])); if (ass === assinaturaCab) return; assinaturaCab = ass; cab.innerHTML = cols.map(c => '<span class="' + (c.p ? 'is-pedido' : '') + '" style="width:' + c.w + 'px">' + c.t.replace(/[&<>]/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[x])) + '</span>').join(''); } catch (_) {} };
    addEventListener('resize', fixar);
    // A rolagem do mouse em cima do cronograma rola a página do painel (o quadro não rola sozinho).
    quadro.addEventListener('load', () => { try { quadro.contentDocument.addEventListener('wheel', ev => { if (ev.ctrlKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return; const passo = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? innerHeight : 1; ev.preventDefault(); window.scrollBy({top: ev.deltaY * passo, behavior: 'auto'}); }, {passive: false}); } catch (_) {} });
    quadro.addEventListener('load', () => { const dif = window.PainelSemana.diferencaInicial(); if (dif) quadro.contentWindow.mudarSemana?.(dif); lerSemana(); try { new MutationObserver(lerSemana).observe(quadro.contentDocument.querySelector('.topbar') || quadro.contentDocument.body, {subtree: true, childList: true, characterData: true, attributes: true}); } catch (_) {} ajustar(); try { new ResizeObserver(ajustar).observe(quadro.contentDocument.body); } catch (_) {} setInterval(ajustar, 1500); });
  }
  async function selecionar(nome) {
    if (!permitidos.has(nome)) return;
    const operacao = nome === 'entrega' || nome === 'coleta';
    if (operacao && !window.EntregasColetas.podeSelecionarOperacao(nome)) return;
    atual = nome;
    if (campoBusca) { clearTimeout(esperaBusca); campoBusca.value = textoBusca[nome] || ''; campoBusca.parentElement.hidden = nome === 'parametros' || nome === 'luisa' || nome === 'cronograma'; }
    if (['equipe','entrega','coleta'].includes(nome)) window.PainelLogisticoDias.definirModulo(nome);
    document.getElementById('plAbasDias').hidden = true;
    abas.forEach(aba => {
      const selecionada = aba.dataset.modulo === nome;
      aba.setAttribute('aria-selected', String(selecionada));
      aba.tabIndex = selecionada ? 0 : -1;
    });
    document.getElementById('plModuloCronograma').hidden = nome !== 'cronograma';
    document.getElementById('plModuloRua').hidden = nome !== 'rua';
    document.getElementById('plCronoSemana').hidden = nome !== 'cronograma';
    document.querySelector('#plCronoSemana [data-crono-tabela]').hidden = nome !== 'cronograma';
    if (nome === 'rua' || nome === 'cronograma') window.PainelSemana.pintar();
    document.getElementById('plModuloEquipe').hidden = nome !== 'equipe';
    document.getElementById('plModuloEntregas').hidden = !operacao;
    document.getElementById('plModuloFretes').hidden = nome !== 'fretes';
    document.getElementById('plModuloFree').hidden = nome !== 'free';
    document.getElementById('plModuloUber').hidden = nome !== 'uber';
    document.getElementById('plModuloDivergencias').hidden = nome !== 'divergencias';
    document.getElementById('plModuloLuisa').hidden = nome !== 'luisa';
    document.getElementById('plModuloParametros').hidden = nome !== 'parametros';
    if (operacao) {
      document.getElementById('plModuloEntregas').setAttribute('aria-labelledby', nome === 'entrega' ? 'plTabEntrega' : 'plTabColeta');
      window.EntregasColetas.definirOperacao(nome);
    }
    const url = new URL(location.href);
    url.searchParams.set('aba', nome);
    if (nome !== 'equipe') url.searchParams.delete('dia');
    history.replaceState(null, '', url);
    const grupo = operacao ? 'operacoes' : nome;
    if (iniciados.has(grupo)) { if(nome==='rua') await window.PainelRua.abrir(); else if(['fretes','free','uber'].includes(nome)) await window.PainelAnunciados.abrir(nome==='fretes'?'frete':nome); else if(nome==='divergencias') await window.PainelServicos.abrir(nome);return; }
    iniciados.add(grupo);
    try {
      if (nome === 'cronograma') abrirCronograma();
      else if (nome === 'rua') await window.PainelRua.abrir();
      else if (nome === 'parametros') {
        const ctx=await window.aguardarContexto();
        await window.carregarParametrosEscala(document.getElementById('plModuloParametros'),ctx.empresa_id,{mostrarAutomatica:false,mostrarUber:true,navegacaoPorCategorias:true});
      }
      else if (['fretes','free','uber'].includes(nome)) await window.PainelAnunciados.abrir(nome==='fretes'?'frete':nome);
      else if (nome === 'divergencias') await window.PainelServicos.abrir(nome);
      else if (nome === 'luisa') await window.PainelLuisa.iniciar();
      else if (nome === 'equipe') await window.PainelLogisticoEquipe.iniciar();
      else await window.EntregasColetas.iniciar();
    } catch (erro) {
      iniciados.delete(grupo);
      const aviso = document.getElementById(nome === 'parametros' ? 'plModuloParametros' : nome === 'luisa' ? 'plModuloLuisa' : nome === 'equipe' ? 'plErro' : nome==='divergencias'?'plServicosErro-'+nome:['fretes','free','uber'].includes(nome)?'plErro':'ecMensagem');
      aviso.hidden = false;
      aviso.textContent = erro.message || 'Não foi possível carregar esta área.';
    }
  }
  async function iniciar() {
    const permissoes = window.EasyLocPermissions;
    if (permissoes) await permissoes.load();
    const chaves = {cronograma: 'logistica.cronograma.visualizar', rua: 'logistica.planejamento.visualizar', equipe: 'logistica.planejamento.visualizar', entrega: 'logistica.expedicao.visualizar', coleta: 'logistica.expedicao.visualizar', fretes: 'logistica.planejamento.visualizar', free: 'logistica.planejamento.visualizar', uber: 'logistica.planejamento.visualizar', divergencias: 'logistica.planejamento.visualizar', luisa: 'logistica.planejamento.visualizar', parametros: 'logistica.planejamento.visualizar'};
    abas.forEach(aba => {
      const nome = aba.dataset.modulo;
      // A escala (Equipes) também abre só para consulta a quem vê o cronograma; alterar continua exigindo o planejamento.
      const pode = !permissoes || permissoes.hasPermission(chaves[nome]) || (nome === 'equipe' && permissoes.hasPermission('logistica.cronograma.visualizar'));
      aba.hidden = !pode;
      document.getElementById(aba.getAttribute('aria-controls')).hidden = true;
      if (pode) permitidos.add(nome);
      aba.addEventListener('click', () => selecionar(nome));
    });
    document.getElementById('plTopoUnificado').addEventListener('keydown', evento => {
      if(!evento.target.closest('[data-modulo]'))return;
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(evento.key)) return;
      evento.preventDefault();
      const visiveis = abas.filter(aba => !aba.hidden);
      const indice = visiveis.findIndex(aba => aba.dataset.modulo === atual);
      const proxima = evento.key === 'Home' ? 0 : evento.key === 'End' ? visiveis.length - 1 : (indice + (evento.key === 'ArrowRight' ? 1 : -1) + visiveis.length) % visiveis.length;
      visiveis[proxima]?.click();
      visiveis[proxima]?.focus();
    });
    const params = new URLSearchParams(location.search);
    let solicitada = params.get('aba');
    if (solicitada === 'freteiros') solicitada = 'fretes';
    if (solicitada === 'entregas') solicitada = params.get('etapa') === 'coleta' ? 'coleta' : 'entrega';
    await selecionar(permitidos.has(solicitada) ? solicitada : (permitidos.has('equipe') ? 'equipe' : [...permitidos][0]));
    if (permitidos.has('divergencias')) window.PainelServicos.contarDivergencias();
    if (permitidos.has('equipe') && !iniciados.has('equipe')) {
      iniciados.add('equipe');
      await window.PainelLogisticoEquipe.iniciar();
    }
    if (permitidos.has('entrega') && !iniciados.has('operacoes')) {
      iniciados.add('operacoes');
      await window.EntregasColetas.iniciar();
    }
  }
  iniciar().catch(erro => {
    const aviso = document.getElementById('plErro');
    aviso.hidden = false;
    aviso.textContent = erro.message;
  });
})();
