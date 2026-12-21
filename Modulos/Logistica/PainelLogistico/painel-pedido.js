// Painel Logístico › Equipes (19/12/2026): clicar no número abre o pedido de entrega ao lado da escala, só para consulta
// (endereço, acesso, observações, itens, fotos e planta; sem valores), para conferir se a equipe dá conta do evento.
(function () {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const FOLHA = 794; // largura do documento (A4) em px; encolhe por zoom para caber na lateral
  const guardados = new Map();
  let caixa, marca, atual = null, origem = null, vez = 0;

  function montar() {
    caixa = document.createElement('aside');
    caixa.id = 'plPedidoLateral'; caixa.hidden = true; caixa.tabIndex = -1; caixa.setAttribute('aria-label', 'Pedido de entrega');
    marca = document.createElement('style');
    document.body.append(caixa); document.head.append(marca);
    caixa.addEventListener('click', e => { if (e.target.closest('[data-fechar-pedido]')) fechar(true); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && atual && !document.querySelector('dialog[open]')) fechar(true); });
    document.getElementById('plModuloAbas')?.addEventListener('click', e => { if (e.target.closest('[data-modulo]')) fechar(); });
    new ResizeObserver(encaixar).observe(caixa);
    addEventListener('resize', posicionar); addEventListener('scroll', posicionar, { passive: true });
  }
  function posicionar() {
    if (!atual) return;
    const escala = Number(getComputedStyle(document.documentElement).zoom) || 1, topo = document.getElementById('plTopoUnificado')?.getBoundingClientRect();
    caixa.style.top = (innerWidth > 1150 ? Math.max(0, topo?.bottom || 0) / escala : 0) + 'px';
  }
  function encaixar() {
    const doc = caixa?.querySelector('.plp-documento'); if (!doc) return;
    const corpo = caixa.querySelector('.plp-corpo'); caixa.style.setProperty('--plp-barra', (corpo.offsetWidth - corpo.clientWidth) + 'px'); const larg = doc.parentElement.clientWidth; const base = larg >= 420 ? FOLHA : 500; doc.style.zoom = Math.min(1, larg / base); doc.style.width = base + 'px';
  }
  function fechar(devolver) {
    if (!atual) return;
    atual = null; vez++; caixa.hidden = true; caixa.innerHTML = ''; marca.textContent = ''; document.body.classList.remove('pl-com-pedido');
    if (devolver && origem) document.querySelector('[data-abrir-pedido="' + CSS.escape(origem) + '"]')?.focus({ preventScroll: true });
  }
  async function ler(id) {
    const g = guardados.get(id); if (g && Date.now() - g.em < 60000) return g.modelo;
    const sb = window.supabaseClient, ctx = await window.aguardarContexto();
    const { data, error } = await sb.rpc('logistica_confirmacao_base', { p_pedido: id, p_etapa: 'entrega' });
    if (error) throw new Error(error.message);
    const [modelo, api] = await Promise.all([window.PedidoConferencia.carregar(sb, ctx.empresa_id, data, 'entrega'), window.PedidoConferencia.preparar()]);
    if (!modelo) throw new Error('Pedido não encontrado.');
    const html = api.listaConferenciaPedidoHtml(modelo, { layout: 'final' });
    guardados.set(id, { em: Date.now(), modelo: html }); return html;
  }
  async function abrir(e, informacoes) {
    if (!caixa) montar();
    if (atual === e.id) return fechar(true);
    const minha = ++vez; atual = origem = e.id;
    const numero = esc(String(e.pedido || '').replace(/^#/, ''));
    caixa.innerHTML = '<button type="button" data-fechar-pedido aria-label="Fechar o pedido ' + numero + '">×</button><div class="plp-corpo"><div class="plp-folha"><p class="plp-aviso" role="status">Carregando o pedido…</p></div></div>';
    caixa.hidden = false; document.body.classList.add('pl-com-pedido');
    marca.textContent = 'html body .pl-page #cronogramaTabela table tr[data-etapa-id="' + CSS.escape(e.id) + '"] .crono-tabela-pedido-tag{box-shadow:0 0 0 3px #b91c1c!important}';
    posicionar(); caixa.focus({ preventScroll: true });
    document.querySelector('tr[data-etapa-id="' + CSS.escape(e.id) + '"]')?.scrollIntoView({ block: 'nearest' });
    const folha = caixa.querySelector('.plp-folha');
    try {
      if (!e.pedidoSistemaId) throw new Error('Esta etapa não tem pedido ligado.');
      const html = await ler(e.pedidoSistemaId); if (minha !== vez) return;
      folha.innerHTML = '<div class="plp-documento">' + html + '</div>';
      const doc = folha.firstChild, topo = doc.querySelector('.cpj-order-event'); if (topo) topo.insertAdjacentHTML('afterend', informacoes); else doc.insertAdjacentHTML('afterbegin', informacoes);
      window.PedidoConferencia.agruparKits(doc); encaixar();
    } catch (erro) { if (minha === vez) folha.innerHTML = '<p class="plp-aviso">Não foi possível abrir o pedido: ' + esc(erro.message) + '</p>'; }
  }
  window.PainelPedido = { abrir, fechar };
})();
