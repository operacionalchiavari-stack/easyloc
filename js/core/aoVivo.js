// Atualização das telas só quando algo muda no banco (Supabase Realtime).
// Nada roda em intervalo: a tela recarrega quando chega um aviso de mudança.
// Regras:
//  - várias mudanças seguidas viram uma recarga só (espera curta);
//  - não recarrega enquanto a pessoa digita, arrasta ou tem uma janela aberta;
//    a recarga fica guardada e acontece assim que ela termina;
//  - com a aba escondida, guarda e recarrega ao voltar;
//  - se a conexão cair (notebook dormiu, internet oscilou), ao voltar confere uma vez.
//
// Uso:
//   EasyLocAoVivo.vigiar({
//     nome: 'financeiro',
//     tabelas: ['fin_receber', 'fin_pagar', { tabela: 'x', filtro: 'campo=eq.valor' }],
//     aoMudar: async (tabelasQueMudaram) => { ... recarrega ... },
//     ocupado: () => false,          // opcional: regra extra da tela para esperar
//     livre: true,                   // opcional: atualiza mesmo com janela aberta ou digitação
//   });
(function () {
  'use strict';
  if (window.EasyLocAoVivo) return;

  const ESPERA = 700;            // junta mudanças seguidas
  const FORA_MAX = 5 * 60000;    // escondida por mais que isso: confere ao voltar
  let ultimaDigitacao = 0;
  let arrastando = false;

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t && t.matches && t.matches('input,textarea,select,[contenteditable="true"]')) ultimaDigitacao = Date.now();
  }, true);
  document.addEventListener('dragstart', () => { arrastando = true; }, true);
  document.addEventListener('dragend', () => { arrastando = false; }, true);
  document.addEventListener('drop', () => { arrastando = false; }, true);

  function digitando() {
    const a = document.activeElement;
    if (!a || !a.matches || !a.matches('input,textarea,select,[contenteditable="true"]')) return false;
    // campo em foco que recebeu algo nos últimos 4 s
    return Date.now() - ultimaDigitacao < 4000;
  }
  function janelaAberta() {
    return !!document.querySelector('dialog[open]:not([data-ao-vivo-ignorar]), .modal.show, .modal:not(.hidden)[aria-modal="true"]');
  }

  async function empresaAtual() {
    try { if (typeof window.aguardarContexto === 'function') await window.aguardarContexto(); } catch (_) {}
    return window.__CONTEXT?.empresa_id || sessionStorage.getItem('empresa_id') || null;
  }

  function vigiar(op) {
    const sb = op.sb || window.supabaseClient;
    if (!sb || typeof sb.channel !== 'function') return { parar() {}, agora() {} };
    const mudadas = new Set();
    let timer = null, rodando = false, pendente = false, canal = null, parado = false;
    let jaConectou = false, caiu = false, escondidaEm = document.hidden ? Date.now() : 0;

    // op.livre: a tela só troca um pedaço que não atrapalha (ex.: mensagens de uma conversa aberta)
    const podeAgora = () => !document.hidden && (op.livre || (!digitando() && !arrastando && !janelaAberta())) && !(op.ocupado && op.ocupado());

    async function rodar() {
      timer = null;
      if (parado) return;
      if (!podeAgora()) { pendente = true; tentarDepois(); return; }
      if (rodando) { pendente = true; return; }
      rodando = true; pendente = false;
      const lista = new Set(mudadas); mudadas.clear();
      // outra pessoa mudou algo: as leituras guardadas por alguns segundos (js/core/performance.js) não valem mais
      try { const rt = (window.parent !== window && window.parent.AcervoPerformance) || window.AcervoPerformance; rt?.invalidate(); } catch (_) { window.AcervoPerformance?.invalidate(); }
      try { await op.aoMudar(lista); } catch (e) { console.warn('[ao vivo] ' + (op.nome || ''), e?.message || e); }
      rodando = false;
      if (pendente || mudadas.size) agendar();
    }
    function agendar(ms) { if (parado) return; clearTimeout(timer); timer = setTimeout(rodar, ms ?? (op.espera || ESPERA)); }
    // só existe enquanto há recarga guardada esperando a pessoa terminar
    let espera = null;
    function tentarDepois() {
      if (espera) return;
      espera = setTimeout(() => { espera = null; if (pendente) agendar(0); }, 1500);
    }

    function aviso(tabela) { mudadas.add(tabela); agendar(); }

    async function ligar() {
      const empresa = op.empresa !== undefined ? (typeof op.empresa === 'function' ? await op.empresa() : op.empresa) : await empresaAtual();
      if (parado) return;
      const sufixo = Math.random().toString(36).slice(2, 8);
      canal = sb.channel('ao-vivo-' + (op.nome || 'tela') + '-' + sufixo);
      (op.tabelas || []).forEach((t) => {
        const tabela = typeof t === 'string' ? t : t.tabela;
        const filtro = typeof t === 'string' ? (empresa ? 'empresa_id=eq.' + empresa : undefined) : (t.filtro === null ? undefined : (t.filtro || (empresa ? 'empresa_id=eq.' + empresa : undefined)));
        const base = { schema: 'public', table: tabela };
        canal.on('postgres_changes', Object.assign({ event: 'INSERT' }, base, filtro ? { filter: filtro } : {}), () => aviso(tabela));
        canal.on('postgres_changes', Object.assign({ event: 'UPDATE' }, base, filtro ? { filter: filtro } : {}), () => aviso(tabela));
        // exclusões não aceitam filtro: chegam só com o id, de qualquer empresa (sem dados)
        canal.on('postgres_changes', Object.assign({ event: 'DELETE' }, base), () => aviso(tabela));
      });
      canal.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (jaConectou && caiu) { caiu = false; mudadas.add('*'); agendar(0); }
          jaConectou = true;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          caiu = true;
        }
      });
    }

    function aoVisivel() {
      if (document.hidden) { escondidaEm = Date.now(); return; }
      const fora = escondidaEm ? Date.now() - escondidaEm : 0;
      escondidaEm = 0;
      if (pendente || mudadas.size) { agendar(0); return; }
      if (fora > FORA_MAX) { mudadas.add('*'); agendar(0); }
    }
    function aoTerminar() { if (pendente) agendar(300); }
    function aoVoltarInternet() { mudadas.add('*'); agendar(500); }

    document.addEventListener('visibilitychange', aoVisivel);
    document.addEventListener('focusout', aoTerminar, true);
    document.addEventListener('close', aoTerminar, true);
    window.addEventListener('online', aoVoltarInternet);
    ligar().catch((e) => console.warn('[ao vivo] não conectou', e?.message || e));

    return {
      agora() { mudadas.add('*'); agendar(0); },
      parar() {
        parado = true; clearTimeout(timer); clearTimeout(espera);
        document.removeEventListener('visibilitychange', aoVisivel);
        document.removeEventListener('focusout', aoTerminar, true);
        document.removeEventListener('close', aoTerminar, true);
        window.removeEventListener('online', aoVoltarInternet);
        try { canal && sb.removeChannel(canal); } catch (_) {}
      },
    };
  }

  window.EasyLocAoVivo = { vigiar };
})();
