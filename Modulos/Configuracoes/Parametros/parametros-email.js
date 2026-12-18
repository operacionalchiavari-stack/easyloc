/* Parâmetros > Comercial > "E-mails do pedido" (16/12/2026). Liga/desliga o envio e edita o modelo de cada situação
   (pedido criado, pré-reserva, reservado, alterado, cancelado). O envio acontece ao salvar o pedido: a tela pergunta
   "Deseja enviar um e-mail de confirmação?" e manda para o e-mail do cliente no Cadastro de Clientes.
   A conexão (serviço, remetente, e-mail das respostas) fica em Gestão › Integrações › E-mail.
   Banco: email_pedido_config_ler / email_pedido_config_salvar; email_config_ler (só a situação da conexão). */
(function () {
  'use strict';
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const TIPOS = [
    ['criado', 'Pedido criado', 'Quando o pedido é salvo pela primeira vez como orçamento.'],
    ['pre_reserva', 'Pré-reserva', 'Quando o pedido passa para pré-reserva.'],
    ['reservado', 'Reservado (confirmado)', 'Quando o pedido é reservado.'],
    ['alterado', 'Pedido alterado', 'Quando algo mudou (datas, local, itens, valor) desde o último e-mail. A lista do que mudou entra em {alteracoes}.'],
    ['cancelado', 'Pedido cancelado', 'Quando o pedido é cancelado.'],
  ];
  const VARS = '{cliente} {numero} {tipo_evento} {data_evento} {local} {data_entrega} {hora_entrega} {data_coleta} {hora_coleta} {valor_total} {pre_reserva_ate} {alteracoes} {empresa}';

  window.carregarParametrosEmailPedido = async (host, empresa) => {
    const sb = window.supabaseClient;
    const pode = window.EasyLocPermissions?.hasPermission?.('configuracoes.empresa.editar') !== false;
    const card = document.createElement('section');
    card.className = 'pr-card pr-email-pedido';
    card.innerHTML = '<h3>E-mails do pedido</h3><p class="pr-ajuda">Ao salvar um pedido, o sistema pergunta se deve mandar um e-mail de confirmação para o cliente (o e-mail do Cadastro de Clientes). Se várias alterações forem feitas sem enviar, o próximo e-mail leva todas juntas.</p><p role="status">Carregando…</p>';
    host.append(card);
    let cfg, conexao;
    try {
      const [a, b] = await Promise.all([sb.rpc('email_pedido_config_ler', { p_empresa: empresa }), sb.rpc('email_config_ler', { p_empresa: empresa })]);
      if (a.error) throw a.error;
      cfg = a.data; conexao = b.data || {};
    } catch (e) { card.querySelector('[role=status]').textContent = 'Não foi possível carregar: ' + (e.message || e); return; }
    card.querySelector('[role=status]').remove();
    const dis = pode ? '' : ' disabled';
    const situ = !conexao.configurado
      ? '<p class="pem-aviso pem-nao">A conexão de e-mail ainda não está configurada. Configure em <b>Gestão › Integrações › E-mail</b>; sem ela nada é enviado.</p>'
      : conexao.dominio_status === 'verified'
        ? `<p class="pem-aviso pem-ok">Conexão pronta: os e-mails saem de ${esc(conexao.remetente_email)} e as respostas chegam em ${esc(conexao.responder_para)}.</p>`
        : `<p class="pem-aviso pem-pend">Falta confirmar o domínio ${esc(conexao.dominio || '')} em Gestão › Integrações › E-mail.</p>`;
    const corpo = document.createElement('div');
    corpo.className = 'pem';
    corpo.innerHTML = situ +
      `<label class="pem-liga"><input type="checkbox" name="ativo"${cfg.ativo ? ' checked' : ''}${dis}> Enviar e-mails do pedido</label>` +
      TIPOS.map(([k, nome, ajuda]) => {
        const m = cfg.modelos?.[k] || {};
        return `<details class="pem-tipo" data-tipo="${k}"><summary><label onclick="event.stopPropagation()"><input type="checkbox" data-ativo${m.ativo !== false ? ' checked' : ''}${dis}> ${esc(nome)}</label><span>${esc(ajuda)}</span></summary>
          <label>Assunto<input data-assunto value="${esc(m.assunto || '')}"${dis}></label>
          <label>Texto<textarea data-texto rows="7"${dis}>${esc(m.texto || '')}</textarea></label>
          <div class="pem-botoes"><button type="button" class="btn secondary" data-ver>Ver como o cliente recebe</button>${pode ? '<button type="button" class="btn secondary" data-padrao>Voltar ao texto padrão</button>' : ''}</div></details>`;
      }).join('') +
      `<p class="pr-ajuda pem-vars">Pode usar no texto: ${esc(VARS)}. O e-mail leva também o pedido completo: itens com foto, quantidades, valores, resumo e pagamentos.</p>` +
      '<div class="pr-card-acoes">' + (pode ? '<button type="button" class="btn btn-primary" data-salvar>Salvar</button>' : '') + '<span class="pr-card-status" role="status"></span></div>';
    card.append(corpo);
    corpo.querySelectorAll('[data-padrao]').forEach((b) => b.addEventListener('click', () => {
      const d = b.closest('[data-tipo]'); const p = cfg.padrao?.[d.dataset.tipo] || {};
      d.querySelector('[data-assunto]').value = p.assunto || ''; d.querySelector('[data-texto]').value = p.texto || '';
    }));
    corpo.querySelectorAll('[data-ver]').forEach((b) => b.addEventListener('click', async () => {
      const d = b.closest('[data-tipo]');
      b.disabled = true; const t = b.textContent; b.textContent = 'Montando…';
      try {
        const { data, error } = await sb.functions.invoke('email-envio', { body: { action: 'modelo_previa', empresa_id: empresa, tipo: d.dataset.tipo, modelo: { assunto: d.querySelector('[data-assunto]').value, texto: d.querySelector('[data-texto]').value } } });
        if (error || data?.error) throw new Error(data?.error || error.message);
        abrirPrevia(data);
      } catch (e) { window.alerta?.('Não foi possível montar o e-mail: ' + (e.message || e), 'E-mail', 'erro'); }
      b.disabled = false; b.textContent = t;
    }));
    corpo.querySelector('[data-salvar]')?.addEventListener('click', async (ev) => {
      const st = corpo.querySelector('.pr-card-status'); const b = ev.currentTarget;
      const modelos = {};
      corpo.querySelectorAll('[data-tipo]').forEach((d) => { modelos[d.dataset.tipo] = { ativo: d.querySelector('[data-ativo]').checked, assunto: d.querySelector('[data-assunto]').value, texto: d.querySelector('[data-texto]').value }; });
      b.disabled = true; st.textContent = 'Salvando…';
      const { error } = await sb.rpc('email_pedido_config_salvar', { p_empresa: empresa, p_ativo: corpo.querySelector('[name=ativo]').checked, p_modelos: modelos });
      b.disabled = false; st.textContent = error ? 'Erro: ' + error.message : 'Salvo';
    });
  };

  // Caixa de entrada simulada: como o e-mail chega para o cliente (o mesmo HTML do envio, com um pedido de exemplo).
  function abrirPrevia(m) {
    const dlg = document.createElement('dialog'); dlg.className = 'pem-dlg';
    dlg.innerHTML = `<div class="pem-dlg-topo"><b>Como o cliente recebe</b><span>Pedido de exemplo · os dados de verdade entram no lugar</span><button type="button" class="pem-x" aria-label="Fechar">×</button></div>
      <div class="pem-cab"><h4>${esc(m.assunto)}</h4><p><b>De:</b> ${esc(m.de)}</p><p><b>Para:</b> ${esc(m.para)}</p>${m.responder ? `<p><b>Responder para:</b> ${esc(m.responder)}</p>` : ''}</div>
      <iframe class="pem-frame" title="E-mail" sandbox></iframe>`;
    document.body.append(dlg);
    dlg.querySelector('iframe').srcdoc = m.html;
    dlg.querySelector('.pem-x').addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => dlg.remove());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.showModal();
  }

  const css = document.createElement('style');
  css.textContent = `.pem{display:grid;gap:10px}.pem-aviso{margin:0;padding:10px 12px;border-radius:10px;font-size:13.5px}.pem-ok{background:#e8f6ec;color:#1f6b3c}.pem-pend{background:#fdf6dd;color:#7a5a06}.pem-nao{background:#f3f5f6;color:#4f4f4f}
  .pem-liga{font-weight:600;display:flex;gap:8px;align-items:center}.pem-tipo{border:1px solid #e3e7ec;border-radius:12px;padding:10px 12px;background:#fff}
  .pem-tipo summary{cursor:pointer;display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}.pem-tipo summary label{font-weight:600;display:flex;gap:6px;align-items:center}.pem-tipo summary span{color:#6b6b6b;font-size:12.5px}
  .pem-tipo[open] summary{margin-bottom:10px}.pem-tipo > label{display:grid;gap:4px;font-size:12.5px;margin-bottom:8px}.pem-tipo input[data-assunto],.pem-tipo textarea{width:100%;box-sizing:border-box;border:1px solid #dfe4ea;border-radius:8px;padding:8px 10px;font:14px Inter,sans-serif}
  .pem-botoes{display:flex;gap:8px;flex-wrap:wrap}
  .pem-dlg{width:min(760px,calc(100vw - 32px));height:min(900px,calc(100vh - 32px));padding:0;border:0;border-radius:14px;box-shadow:0 24px 60px rgba(15,23,42,.3);flex-direction:column;overflow:hidden;font-family:Inter,sans-serif}
  .pem-dlg[open]{display:flex}.pem-dlg::backdrop{background:rgba(15,23,42,.45)}
  .pem-dlg-topo{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid #e3e7ec}.pem-dlg-topo span{color:#6b6b6b;font-size:12.5px;flex:1}
  .pem-x{width:32px;height:32px;border:1px solid #d6dce5;border-radius:50%;background:#fff;font-size:18px;cursor:pointer}
  .pem-cab{padding:12px 18px;border-bottom:1px solid #e3e7ec;background:#fafbfc}.pem-cab h4{margin:0 0 6px;font-size:17px;font-weight:600}.pem-cab p{margin:2px 0;font-size:13px;color:#4f4f4f}
  .pem-frame{flex:1;width:100%;border:0;background:#f3f5f6}`;
  document.head.append(css);
})();
