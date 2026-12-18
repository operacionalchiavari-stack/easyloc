/* Parâmetros › Financeiro › "Relatórios por e-mail" (17/12/2026). E-mails automáticos para a diretoria: resumo diário,
   resumo semanal, fechamento do mês e alertas. Cada um com liga/desliga, vários e-mails, horário e o que entra.
   "Ver como fica" mostra o e-mail com os dados de hoje ou com dados de exemplo; "Enviar agora" manda um teste.
   Banco: fin_relatorios_config_ler / _salvar. Envio: Edge Function financeiro-relatorios (rotina a cada 15 min). */
(function () {
  'use strict';
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
  const REL = [
    { k: 'diario', nome: 'Resumo diário', desc: 'Toda manhã: saldos, o que entrou e saiu ontem, o que vence hoje, vencidos e os próximos 7 dias.',
      secoes: [['saldos', 'Saldo das contas e total em aberto'], ['ontem', 'O que entrou e saiu ontem (com os maiores valores)'], ['hoje', 'O que vence hoje (a receber e a pagar)'], ['vencidos', 'Vencidos em aberto'], ['proximos', 'Próximos 7 dias (saldo previsto dia a dia)'], ['previstos', 'Pré-reservas e orçamentos que podem entrar'], ['aprovacao', 'Contas aguardando aprovação']] },
    { k: 'semanal', nome: 'Resumo semanal', desc: 'Toda semana: a semana que passou, a semana que vem, eventos, inadimplência e o menor saldo do mês.',
      secoes: [['saldos', 'Saldo das contas e total em aberto'], ['semana_passada', 'Semana passada: entrou, saiu, eventos realizados e pedidos fechados'], ['proxima_semana', 'Semana que vem dia a dia'], ['eventos', 'Eventos da semana que vem'], ['inadimplencia', 'Inadimplência (maiores atrasos a receber)'], ['pagar_vencidos', 'Contas a pagar vencidas'], ['menor_saldo', 'Menor saldo previsto nos próximos 30 dias']] },
    { k: 'mensal', nome: 'Fechamento do mês', desc: 'No começo de cada mês, sobre o mês que terminou: resultado, comparação, despesas, eventos e CNPJs.',
      secoes: [['dre', 'Resultado do mês (competência e caixa)'], ['comparacao', 'Comparação com o mês anterior'], ['despesas', 'As maiores despesas por categoria'], ['eventos', 'Eventos do mês: receita, custos e sobra'], ['cnpjs', 'Quanto entrou em cada CNPJ'], ['posicao', 'Vencidos e total em aberto']] },
    { k: 'alertas', nome: 'Alertas', desc: 'Na hora (o sistema confere a cada 15 minutos): cada situação é avisada uma vez só.' },
  ];
  const ALERTAS = [
    ['saldo_negativo', 'Saldo previsto ficando negativo', [['dias', 'nos próximos', 'dias']]],
    ['saldo_minimo', 'Conta abaixo do saldo mínimo cadastrado', []],
    ['pagar_grande', 'Conta a pagar alta vencendo', [['valor', 'de R$', ''], ['dias', 'em até', 'dias']]],
    ['recebimento_grande', 'Recebimento alto', [['valor', 'a partir de R$', '']]],
    ['cancelado_grande', 'Pedido cancelado de valor alto', [['valor', 'a partir de R$', '']]],
    ['atraso', 'Recebimento atrasado', [['valor', 'a partir de R$', ''], ['dias', 'há mais de', 'dias']]],
  ];
  const DIAS = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

  window.carregarParametrosRelatoriosFinanceiro = async (host, empresa) => {
    const sb = window.supabaseClient;
    const card = document.createElement('section');
    card.className = 'pr-card pr-rel-fin';
    card.innerHTML = '<h3>Relatórios do Financeiro por e-mail</h3><p class="pr-ajuda">E-mails automáticos do Financeiro para a diretoria ou quem você escolher (e-mails internos, não vão para clientes). Os números são os mesmos das telas do Financeiro.</p><p role="status">Carregando…</p>';
    host.append(card);
    let dados, conexao;
    try {
      const [a, b] = await Promise.all([sb.rpc('fin_relatorios_config_ler', { p_empresa: empresa }), sb.rpc('email_config_ler', { p_empresa: empresa })]);
      if (a.error) throw a.error;
      dados = a.data; conexao = b.data || {};
    } catch (e) { card.querySelector('[role=status]').textContent = 'Não foi possível carregar: ' + (e.message || e); return; }
    card.querySelector('[role=status]').remove();
    const cfg = dados.config; const pode = !!dados.pode_editar; const dis = pode ? '' : ' disabled';
    const situ = !conexao.configurado
      ? '<p class="prf-aviso prf-nao">A conexão de e-mail não está configurada. Configure em <b>Gestão › Integrações › E-mail</b>; sem ela nada é enviado.</p>'
      : conexao.dominio_status === 'verified' ? `<p class="prf-aviso prf-ok">Os e-mails saem de ${esc(conexao.remetente_email)}.</p>`
      : '<p class="prf-aviso prf-pend">A conexão está em modo de teste: sem domínio próprio, o Resend só entrega no e-mail da conta Resend.</p>';

    const quando = (r) => r.k === 'diario' ? `<label>Todo dia às <input type="time" data-c="hora" value="${esc(cfg.diario.hora)}"${dis}></label>`
      : r.k === 'semanal' ? `<label>Toda <select data-c="dia_semana"${dis}>${DIAS.slice(1).map((d, i) => `<option value="${i + 1}"${Number(cfg.semanal.dia_semana) === i + 1 ? ' selected' : ''}>${d}-feira`.replace('Sábado-feira', 'Sábado').replace('Domingo-feira', 'Domingo') + '</option>').join('')}</select> às <input type="time" data-c="hora" value="${esc(cfg.semanal.hora)}"${dis}></label>`
      : r.k === 'mensal' ? `<label>No dia <select data-c="dia"${dis}>${Array.from({ length: 28 }, (_, i) => `<option value="${i + 1}"${Number(cfg.mensal.dia) === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select> de cada mês às <input type="time" data-c="hora" value="${esc(cfg.mensal.hora)}"${dis}></label>`
      : '<span class="prf-mudo">Conferido a cada 15 minutos.</span>';
    const ultimo = (k) => { const u = dados.ultimos?.[k === 'alertas' ? 'alertas' : k]; if (!u) return ''; const em = new Date(u.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); return u.status === 'erro' ? `<span class="prf-erro" title="${esc(u.erro || '')}">Último envio falhou (${em})</span>` : `<span class="prf-mudo">Último envio: ${em}</span>`; };
    const corpo = document.createElement('div');
    corpo.className = 'prf';
    corpo.innerHTML = situ + REL.map((r) => {
      const c = cfg[r.k];
      const oque = r.k === 'alertas'
        ? ALERTAS.map(([a, nome, campos]) => `<label class="prf-linha"><input type="checkbox" data-alerta="${a}"${c[a]?.ativo ? ' checked' : ''}${dis}> ${esc(nome)} ${campos.map(([f, antes, depois]) => `<span class="prf-num">${esc(antes)} <input type="number" min="0" data-alerta-campo="${a}.${f}" value="${esc(c[a]?.[f] ?? '')}"${dis}> ${esc(depois)}</span>`).join('')}</label>`).join('')
        : r.secoes.map(([s, nome]) => `<label class="prf-linha"><input type="checkbox" data-secao="${s}"${c.secoes?.[s] !== false ? ' checked' : ''}${dis}> ${esc(nome)}</label>`).join('');
      return `<details class="prf-rel" data-rel="${r.k}"${c.ativo ? ' open' : ''}><summary><label onclick="event.stopPropagation()"><input type="checkbox" data-ativo${c.ativo ? ' checked' : ''}${dis}> <b>${esc(r.nome)}</b></label><span>${esc(r.desc)}</span>${ultimo(r.k)}</summary>
        <div class="prf-bloco"><div class="prf-tit">Quem recebe</div><div class="prf-emails" data-emails>${(c.emails || []).map(chip).join('')}<input type="email" placeholder="Digite um e-mail e Enter"${dis}></div></div>
        <div class="prf-bloco"><div class="prf-tit">Quando</div>${quando(r)}</div>
        <div class="prf-bloco"><div class="prf-tit">${r.k === 'alertas' ? 'Avisar quando' : 'O que entra no e-mail'}</div>${oque}</div>
        <div class="prf-botoes"><button type="button" class="btn secondary" data-ver="real">Ver com os dados de hoje</button><button type="button" class="btn secondary" data-ver="exemplo">Ver com dados de exemplo</button>${pode ? '<button type="button" class="btn secondary" data-agora>Enviar agora para estes e-mails</button>' : ''}</div></details>`;
    }).join('') + '<div class="pr-card-acoes">' + (pode ? '<button type="button" class="btn btn-primary" data-salvar>Salvar</button>' : '') + '<span class="pr-card-status" role="status"></span></div>';
    card.append(corpo);

    function chip(e) { return `<span class="prf-chip" data-email="${esc(e)}">${esc(e)}${pode ? '<button type="button" aria-label="Tirar">×</button>' : ''}</span>`; }
    function addEmail(box, valor) {
      const lista = String(valor || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
      const ruins = [];
      lista.forEach((e) => { if (!EMAIL.test(e)) { ruins.push(e); return; } if (!box.querySelector(`[data-email="${CSS.escape(e)}"]`)) box.querySelector('input').insertAdjacentHTML('beforebegin', chip(e)); });
      if (ruins.length) window.alerta?.('E-mail inválido: ' + ruins.join(', '), 'Relatórios', 'aviso');
    }
    corpo.querySelectorAll('[data-emails]').forEach((box) => {
      const inp = box.querySelector('input');
      inp.addEventListener('keydown', (e) => { if (['Enter', ',', ';', 'Tab'].includes(e.key) && inp.value.trim()) { e.preventDefault(); addEmail(box, inp.value); inp.value = ''; } if (e.key === 'Backspace' && !inp.value) box.querySelector('.prf-chip:last-of-type')?.remove(); });
      inp.addEventListener('blur', () => { if (inp.value.trim()) { addEmail(box, inp.value); inp.value = ''; } });
      inp.addEventListener('paste', (e) => { const t = e.clipboardData?.getData('text'); if (t && /[\s,;]/.test(t.trim())) { e.preventDefault(); addEmail(box, t); } });
      box.addEventListener('click', (e) => { if (e.target.closest('.prf-chip button')) e.target.closest('.prf-chip').remove(); else inp.focus(); });
    });

    function ler() {
      const out = {};
      corpo.querySelectorAll('[data-rel]').forEach((d) => {
        const k = d.dataset.rel; const r = { ativo: d.querySelector('[data-ativo]').checked, emails: [...d.querySelectorAll('.prf-chip')].map((c) => c.dataset.email) };
        const pend = d.querySelector('[data-emails] input').value.trim(); if (pend && EMAIL.test(pend.toLowerCase())) r.emails.push(pend.toLowerCase());
        d.querySelectorAll('[data-c]').forEach((i) => { r[i.dataset.c] = ['dia', 'dia_semana'].includes(i.dataset.c) ? Number(i.value) : i.value; });
        if (k === 'alertas') {
          d.querySelectorAll('[data-alerta]').forEach((i) => { r[i.dataset.alerta] = { ...(r[i.dataset.alerta] || {}), ativo: i.checked }; });
          d.querySelectorAll('[data-alerta-campo]').forEach((i) => { const [a, f] = i.dataset.alertaCampo.split('.'); r[a] = { ...(r[a] || {}), [f]: Number(i.value) || 0 }; });
        } else { r.secoes = {}; d.querySelectorAll('[data-secao]').forEach((i) => { r.secoes[i.dataset.secao] = i.checked; }); }
        out[k] = r;
      });
      return out;
    }
    async function chamar(body) {
      const { data, error } = await sb.functions.invoke('financeiro-relatorios', { body: { empresa_id: empresa, config: ler(), ...body } });
      if (error) { let m = error.message; try { const j = await error.context?.json?.(); if (j?.error) m = j.error; } catch (_) {} throw new Error(m); }
      if (data?.error) throw new Error(data.error);
      return data;
    }
    corpo.querySelectorAll('[data-ver]').forEach((b) => b.addEventListener('click', async () => {
      const tipo = b.closest('[data-rel]').dataset.rel; const t = b.textContent; b.disabled = true; b.textContent = 'Montando…';
      try { const r = await chamar({ action: 'previa', tipo, exemplo: b.dataset.ver === 'exemplo' }); abrirPrevia(r, b.dataset.ver === 'exemplo'); }
      catch (e) { window.alerta?.('Não foi possível montar: ' + e.message, 'Relatórios', 'erro'); }
      b.disabled = false; b.textContent = t;
    }));
    corpo.querySelectorAll('[data-agora]').forEach((b) => b.addEventListener('click', async () => {
      const tipo = b.closest('[data-rel]').dataset.rel; const t = b.textContent; b.disabled = true; b.textContent = 'Enviando…';
      try { const r = await chamar({ action: 'enviar_agora', tipo }); window.alerta?.('Enviado para ' + r.para.join(', ') + '.', 'Relatórios', 'sucesso'); }
      catch (e) { window.alerta?.(e.message, 'Relatórios', 'erro'); }
      b.disabled = false; b.textContent = t;
    }));
    corpo.querySelector('[data-salvar]')?.addEventListener('click', async (ev) => {
      const b = ev.currentTarget; const st = corpo.querySelector('.pr-card-status');
      b.disabled = true; st.textContent = 'Salvando…';
      const { error } = await sb.rpc('fin_relatorios_config_salvar', { p_empresa: empresa, p_config: ler() });
      b.disabled = false; st.textContent = error ? '' : 'Salvo';
      if (error) window.alerta?.(error.message, 'Relatórios', 'erro');
    });
  };

  function abrirPrevia(m, exemplo) {
    const dlg = document.createElement('dialog'); dlg.className = 'prf-dlg';
    dlg.innerHTML = `<div class="prf-dlg-topo"><b>Como chega</b><span>${exemplo ? 'Dados de exemplo' : 'Dados de hoje do sistema'}</span><button type="button" class="prf-x" aria-label="Fechar">×</button></div>
      <div class="prf-cab"><h4>${esc(m.assunto)}</h4><p><b>Para:</b> ${esc((m.para || []).join(', ') || 'ninguém ainda')}</p></div><iframe class="prf-frame" title="E-mail" sandbox></iframe>`;
    document.body.append(dlg);
    dlg.querySelector('iframe').srcdoc = m.html;
    dlg.querySelector('.prf-x').addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => dlg.remove());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.showModal();
  }

  const css = document.createElement('style');
  css.textContent = `.prf{display:grid;gap:10px}.prf-aviso{margin:0;padding:10px 12px;border-radius:10px;font-size:13.5px}.prf-ok{background:#e8f6ec;color:#1f6b3c}.prf-pend{background:#fdf6dd;color:#7a5a06}.prf-nao{background:#f3f5f6;color:#4f4f4f}
.prf-rel{border:1px solid #e3e7ec;border-radius:12px;padding:12px 14px;background:#fff}
.prf-rel summary{cursor:pointer;display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}.prf-rel summary label{display:flex;gap:6px;align-items:center}.prf-rel summary > span{color:#6b6b6b;font-size:12.5px}
.prf-rel[open] summary{margin-bottom:12px}.prf-mudo{color:#7c8795;font-size:12px}.prf-erro{color:#b42318;font-size:12px}
.prf-bloco{margin-bottom:12px}.prf-tit{font-size:12px;font-weight:600;color:#4f4f4f;margin-bottom:6px}
.prf-emails{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-height:40px;padding:5px 8px;border:1px solid #dfe4ea;border-radius:10px;cursor:text}
.prf-emails input{flex:1;min-width:180px;border:0!important;outline:0;box-shadow:none!important;height:30px!important;min-height:0!important;padding:0 4px!important;background:transparent!important;font:14px Inter,sans-serif}
.prf-chip{display:inline-flex;align-items:center;gap:4px;background:#eaf0fa;color:#123f86;border-radius:999px;padding:3px 4px 3px 10px;font-size:13px}
.prf-chip button{border:0;background:transparent;color:#123f86;font-size:15px;line-height:1;cursor:pointer;padding:0 4px}
.prf-linha{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;font-size:13.5px;padding:3px 0}
.prf-num{display:inline-flex;gap:4px;align-items:center;color:#4f4f4f}.prf-num input{width:90px;height:30px!important;min-height:0!important;padding:0 6px!important}
.prf-rel input[type=time],.prf-rel select{height:34px!important;min-height:0!important;padding:0 8px!important;margin:0 4px}
.prf-botoes{display:flex;flex-wrap:wrap;gap:8px}
.prf-dlg{width:min(800px,calc(100vw - 32px));height:min(920px,calc(100vh - 32px));padding:0;border:0;border-radius:14px;box-shadow:0 24px 60px rgba(15,23,42,.3);flex-direction:column;overflow:hidden;font-family:Inter,sans-serif}
.prf-dlg[open]{display:flex}.prf-dlg::backdrop{background:rgba(15,23,42,.45)}
.prf-dlg-topo{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid #e3e7ec}.prf-dlg-topo span{color:#6b6b6b;font-size:12.5px;flex:1}
.prf-x{width:32px;height:32px;border:1px solid #d6dce5;border-radius:50%;background:#fff;font-size:18px;cursor:pointer}
.prf-cab{padding:12px 18px;border-bottom:1px solid #e3e7ec;background:#fafbfc}.prf-cab h4{margin:0 0 6px;font-size:17px;font-weight:600}.prf-cab p{margin:2px 0;font-size:13px;color:#4f4f4f}
.prf-frame{flex:1;width:100%;border:0;background:#f3f5f6}
html:root:is(#prf#prf#prf#prf#prf,html) #parametrosPagina .prf-emails input{border:0!important;border-radius:0!important;box-shadow:none!important;background:transparent!important;outline:0!important;width:auto!important}
html:root:is(#prf#prf#prf#prf#prf,html) #parametrosPagina .prf-bloco > label,html:root:is(#prf#prf#prf#prf#prf,html) #parametrosPagina .prf-linha{text-transform:none!important;letter-spacing:0!important;font-size:13.5px!important;font-weight:400!important;color:#1f2020!important;display:flex!important;flex-wrap:wrap;align-items:center;gap:6px}
html:root:is(#prf#prf#prf#prf#prf,html) #parametrosPagina .prf-rel input[type=time]{width:120px!important}
html:root:is(#prf#prf#prf#prf#prf,html) #parametrosPagina .prf-rel select{width:auto!important}
html:root:is(#prf#prf#prf#prf#prf,html) #parametrosPagina .prf-rel input[type=checkbox]{width:16px!important;height:16px!important}`;
  document.head.append(css);
})();
