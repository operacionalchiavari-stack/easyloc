/* Parâmetros › E-mails (18/12/2026). Junta todos os e-mails automáticos numa aba:
   - E-mails do pedido (parametros-email.js, mesmo card de antes, saiu de Comercial)
   - Relatórios do Financeiro (parametros-relatorios-financeiro.js, saiu de Financeiro)
   - Fechamento do mês da Central de Metas (este arquivo): quando um mês é fechado na Central de Metas, o resumo vai
     para os e-mails escolhidos. Banco: central_email_config_ler / _salvar (o envio é disparado pelo banco, gatilho em
     central_fechamentos). "Ver como fica" e "Enviar agora" pela Edge Function central-metas-email. */
(function () {
  'use strict';
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
  let montado = false;

  async function abrir() {
    const host = document.getElementById('pr-painel-emails');
    if (!host || montado) return;
    montado = true;
    host.innerHTML = '';
    const ctx = await window.aguardarContexto();
    const empresa = ctx.empresa_id;
    await cardMetas(host, empresa);
    await window.carregarParametrosEmailPedido?.(host, empresa);
    await window.carregarParametrosRelatoriosFinanceiro?.(host, empresa);
  }

  async function cardMetas(host, empresa) {
    const sb = window.supabaseClient;
    const card = document.createElement('section');
    card.className = 'pr-card pr-email-metas';
    card.innerHTML = '<h3>Fechamento do mês (Central de Metas)</h3><p class="pr-ajuda">Quando um mês é fechado na Central de Metas, o resumo do bônus (quanto vai para cada setor e para cada pessoa) é enviado sozinho para os e-mails abaixo. São e-mails internos.</p><p role="status">Carregando…</p>';
    host.append(card);
    let cfg, conexao;
    try {
      const [a, b] = await Promise.all([sb.rpc('central_email_config_ler', { p_empresa: empresa }), sb.rpc('email_config_ler', { p_empresa: empresa })]);
      if (a.error) throw a.error;
      cfg = a.data || {}; conexao = b.data || {};
    } catch (e) { card.querySelector('[role=status]').textContent = 'Não foi possível carregar: ' + (e.message || e); return; }
    card.querySelector('[role=status]').remove();
    const pode = !!cfg.pode_editar; const dis = pode ? '' : ' disabled';
    const situ = !conexao.configurado
      ? '<p class="prf-aviso prf-nao">A conexão de e-mail não está configurada. Configure em <b>Gestão › Integrações › E-mail</b>; sem ela nada é enviado.</p>'
      : conexao.dominio_status === 'verified' ? `<p class="prf-aviso prf-ok">Os e-mails saem de ${esc(conexao.remetente_email)}.</p>`
      : '<p class="prf-aviso prf-pend">A conexão está em modo de teste: sem domínio próprio, o Resend só entrega no e-mail da conta Resend.</p>';
    const u = cfg.ultimo;
    const ultimo = !u ? '<span class="prf-mudo">Nenhum envio ainda.</span>'
      : (() => { const em = new Date(u.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        return u.status === 'erro' ? `<span class="prf-erro" title="${esc(u.erro || '')}">Último envio falhou (${em})</span>` : `<span class="prf-mudo">Último envio: ${em}${u.para?.length ? ' para ' + esc(u.para.join(', ')) : ''}</span>`; })();
    const chip = (e) => `<span class="prf-chip" data-email="${esc(e)}">${esc(e)}${pode ? '<button type="button" aria-label="Tirar">×</button>' : ''}</span>`;
    const corpo = document.createElement('div');
    corpo.className = 'prf';
    corpo.innerHTML = situ + `<div class="prf-rel">
      <div class="prf-bloco"><label class="prf-linha"><input type="checkbox" data-ativo${cfg.ativo ? ' checked' : ''}${dis}> <b>Enviar quando o mês for fechado</b></label>${ultimo}</div>
      <div class="prf-bloco"><div class="prf-tit">Quem recebe</div><div class="prf-emails" data-emails>${(cfg.emails || []).map(chip).join('')}<input type="email" placeholder="Digite um e-mail e Enter"${dis}></div></div>
      <div class="prf-botoes"><button type="button" class="btn secondary" data-ver>Ver como fica</button>${pode ? '<button type="button" class="btn secondary" data-agora>Enviar agora para estes e-mails (teste)</button>' : ''}</div></div>
      <div class="pr-card-acoes">${pode ? '<button type="button" class="btn btn-primary" data-salvar>Salvar</button>' : ''}<span class="pr-card-status" role="status"></span></div>`;
    card.append(corpo);

    const box = corpo.querySelector('[data-emails]'); const inp = box.querySelector('input');
    const add = (valor) => {
      const ruins = [];
      String(valor || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean).forEach((e) => {
        if (!EMAIL.test(e)) { ruins.push(e); return; }
        if (!box.querySelector(`[data-email="${CSS.escape(e)}"]`)) inp.insertAdjacentHTML('beforebegin', chip(e));
      });
      if (ruins.length) window.alerta?.('E-mail inválido: ' + ruins.join(', '), 'E-mails', 'aviso');
    };
    inp.addEventListener('keydown', (e) => { if (['Enter', ',', ';', 'Tab'].includes(e.key) && inp.value.trim()) { e.preventDefault(); add(inp.value); inp.value = ''; } if (e.key === 'Backspace' && !inp.value) box.querySelector('.prf-chip:last-of-type')?.remove(); });
    inp.addEventListener('blur', () => { if (inp.value.trim()) { add(inp.value); inp.value = ''; } });
    inp.addEventListener('paste', (e) => { const t = e.clipboardData?.getData('text'); if (t && /[\s,;]/.test(t.trim())) { e.preventDefault(); add(t); } });
    box.addEventListener('click', (e) => { if (e.target.closest('.prf-chip button')) e.target.closest('.prf-chip').remove(); else inp.focus(); });
    const emails = () => { if (inp.value.trim()) { add(inp.value); inp.value = ''; } return [...box.querySelectorAll('.prf-chip')].map((c) => c.dataset.email); };

    async function chamar(body) {
      const { data, error } = await sb.functions.invoke('central-metas-email', { body: { empresa_id: empresa, ...body } });
      if (error) { let m = error.message; try { const j = await error.context?.json?.(); if (j?.error) m = j.error; } catch (_) {} throw new Error(m); }
      if (data?.error) throw new Error(data.error);
      return data;
    }
    corpo.querySelector('[data-ver]').addEventListener('click', async (ev) => {
      const b = ev.currentTarget; const t = b.textContent; b.disabled = true; b.textContent = 'Montando…';
      try { const r = await chamar({ action: 'previa' }); previa(r, emails()); }
      catch (e) { window.alerta?.('Não foi possível montar: ' + e.message, 'E-mails', 'erro'); }
      b.disabled = false; b.textContent = t;
    });
    corpo.querySelector('[data-agora]')?.addEventListener('click', async (ev) => {
      const b = ev.currentTarget; const lista = emails();
      if (!lista.length) { window.alerta?.('Coloque pelo menos um e-mail.', 'E-mails', 'aviso'); return; }
      const t = b.textContent; b.disabled = true; b.textContent = 'Enviando…';
      try { const r = await chamar({ action: 'enviar_agora', emails: lista }); window.alerta?.('Enviado para ' + r.para.join(', ') + (r.exemplo ? ' (com dados de exemplo: nenhum mês foi fechado ainda).' : '.'), 'E-mails', 'sucesso'); }
      catch (e) { window.alerta?.(e.message, 'E-mails', 'erro'); }
      b.disabled = false; b.textContent = t;
    });
    corpo.querySelector('[data-salvar]')?.addEventListener('click', async (ev) => {
      const b = ev.currentTarget; const st = corpo.querySelector('.pr-card-status');
      const ativo = corpo.querySelector('[data-ativo]').checked; const lista = emails();
      if (ativo && !lista.length) { window.alerta?.('Para ligar, coloque pelo menos um e-mail.', 'E-mails', 'aviso'); return; }
      b.disabled = true; st.textContent = 'Salvando…';
      const { error } = await sb.rpc('central_email_config_salvar', { p_empresa: empresa, p_ativo: ativo, p_emails: lista });
      b.disabled = false; st.textContent = error ? '' : 'Salvo';
      if (error) window.alerta?.(error.message, 'E-mails', 'erro');
    });
  }

  function previa(m, para) {
    const dlg = document.createElement('dialog'); dlg.className = 'prf-dlg';
    dlg.innerHTML = `<div class="prf-dlg-topo"><b>Como chega</b><span>${m.exemplo ? 'Dados de exemplo (nenhum mês foi fechado ainda)' : 'Último mês fechado'}</span><button type="button" class="prf-x" aria-label="Fechar">×</button></div>
      <div class="prf-cab"><h4>${esc(m.assunto)}</h4><p><b>Para:</b> ${esc(para.join(', ') || 'ninguém ainda')}</p></div><iframe class="prf-frame" title="E-mail" sandbox></iframe>`;
    document.body.append(dlg);
    dlg.querySelector('iframe').srcdoc = m.html;
    dlg.querySelector('.prf-x').addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => dlg.remove());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.showModal();
  }

  document.addEventListener('parametros-secao-aberta', (e) => { if (e.detail?.nome === 'emails') abrir(); });
})();
