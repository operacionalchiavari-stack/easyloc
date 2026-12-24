(function(){
 const base = document.currentScript.src;
 const groups = {
  "receber": [
    "financeiro-pagar-lista.js?v=20261129-plano-ultima-coluna",
    "../../js/core/linkPagamento.js?v=20261030-pedido-digital"
  ],
  "recebidos": [
    "financeiro-pagar-lista.js?v=20261129-plano-ultima-coluna",
    "../../js/core/linkPagamento.js?v=20261030-pedido-digital"
  ],
  "pagar": [
    "financeiro-pagar-lista.js?v=20261129-plano-ultima-coluna",
  ],
  "pagos": [
    "financeiro-pagar-lista.js?v=20261129-plano-ultima-coluna",
  ],
  "bv": [
    "conta-decorador-extrato.js?v=20261218-bv-aguardando",
    "financeiro-bv.js?v=20261218-bv-aguardando"
  ],
  "resultados": [
    "financeiro-gestao.js?v=20261029-uber"
  ],
  "posicao": [
    "financeiro-posicao-final.css?v=20261129-parcela-unica",
    "../../js/core/evidenciasOperacao.js?v=20261024",
    "financeiro-posicao-final.js?v=20261210-status-numero"
  ],
  "bancos": [
    "financeiro-clara.css?v=20261114-cartoes",
    "relatorio-a4.js?v=20261111-clara-cfo",
    "financeiro-cartoes.js?v=20261114-cartoes2",
    "financeiro-gateways.js?v=20261128-gateways",
    "financeiro-clara.js?v=20261224-sugestao-vencida"
  ],
  "fechamentos": [
    "financeiro-clara.css?v=20261114-cartoes",
    "relatorio-a4.js?v=20261111-clara-cfo",
    "../../js/logistica/divergencias-tabela.js?v=20261123-uber-interna",
    "financeiro-importar-cobranca.js?v=20261128-periodo",
    "financeiro-fechamentos.js?v=20261224-fech-divergencia"
  ],
  "cnpjs": [
    "financeiro-cnpjs.js?v=20261128-cnpj-sel2"
  ],
  "clara": [
    "financeiro-clara.css?v=20261114-cartoes",
    "relatorio-a4.js?v=20261111-clara-cfo",
    "financeiro-clara.js?v=20261224-sugestao-vencida"
  ],
  "dre": [
    "financeiro-cfo.css?v=20261128-sem-faixa",
    "financeiro-evento-analises.js?v=20261129-evento-analises",
    "financeiro-gerencial.js?v=20261129-classificacao",
    "financeiro-cfo.js?v=20261218-hachura",
    "financeiro-clara.js?v=20261224-sugestao-vencida"
  ],
  "lucro": [
    "financeiro-cfo.css?v=20261128-sem-faixa",
    "financeiro-evento-analises.js?v=20261129-evento-analises",
    "financeiro-gerencial.js?v=20261129-classificacao",
    "financeiro-cfo.js?v=20261218-hachura"
  ],
  "ponto": [
    "financeiro-cfo.css?v=20261128-sem-faixa",
    "financeiro-gerencial.js?v=20261129-classificacao",
    "financeiro-cfo.js?v=20261218-hachura"
  ],
  "plano": [
    "financeiro-gerencial.js?v=20261129-classificacao",
    "financeiro-clara.js?v=20261224-sugestao-vencida"
  ],
  "gateways": [
    "financeiro-clara.css?v=20261114-cartoes",
    "relatorio-a4.js?v=20261111-clara-cfo",
    "financeiro-cartoes.js?v=20261114-cartoes2",
    "financeiro-gateways.js?v=20261128-gateways",
    "financeiro-clara.js?v=20261224-sugestao-vencida"
  ],
  "conciliacao": [
    "financeiro-clara.css?v=20261114-cartoes",
    "relatorio-a4.js?v=20261111-clara-cfo",
    "financeiro-cartoes.js?v=20261114-cartoes2",
    "financeiro-gateways.js?v=20261128-gateways",
    "financeiro-clara.js?v=20261224-sugestao-vencida"
  ],
  "contas": [
    "financeiro-clara.css?v=20261114-cartoes",
    "relatorio-a4.js?v=20261111-clara-cfo",
    "financeiro-cartoes.js?v=20261114-cartoes2",
    "financeiro-gateways.js?v=20261128-gateways",
    "financeiro-clara.js?v=20261224-sugestao-vencida"
  ]
};
 window.FinanceiroPendencias = async (sb, empresa) => {
   const pedidos = await window.PedidoFluxo.fila(sb, empresa, 'posicao_final');
   const ids = [...new Set(pedidos.map(p => p.id))], confirmados = new Set();
   for (let i = 0; i < ids.length; i += 200) {
     const { data, error } = await sb.from('fin_posicoes_finais').select('pedido_id,status').eq('empresa_id', empresa).in('pedido_id', ids.slice(i, i + 200));
     if (error) throw error;
     (data || []).filter(p => p.status === 'confirmado').forEach(p => confirmados.add(p.pedido_id));
   }
   const tab = document.querySelector('#finAbas [data-aba="posicao"]'); if (!tab) return;
   let badge = tab.querySelector('[data-cont="posicao"]');
   if (!badge) { badge = document.createElement('span'); badge.dataset.cont = 'posicao'; badge.className = 'fin-conta-aba fin-posicao-contador'; badge.setAttribute('aria-live', 'polite'); tab.appendChild(badge); }
   const total = ids.filter(id => !confirmados.has(id)).length;
   badge.textContent = total || ''; badge.hidden = !total;
   tab.classList.toggle('fin-posicao-pendente', total > 0);
   tab.setAttribute('aria-label', 'Posição final' + (total ? ' · ' + total + ' pedido(s) pendente(s)' : ''));
 };
 window.FinanceiroRecursos = async aba => {
   for (const url of groups[aba] || []) await (/\.css(?:[?#]|$)/.test(url) ? window.AcervoPerformance.loadStyle(new URL(url, base).href) : window.AcervoPerformance.loadScript(new URL(url, base).href));
 };
})();
