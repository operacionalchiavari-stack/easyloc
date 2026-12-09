/* Parâmetros > Comercial > "Valor mínimo por distância" (dez/2026): quanto mais longe o evento, maior o valor mínimo
   para o pedido valer a pena. Faixas "até X km" com o valor mínimo; a última pode ficar sem km ("acima de").
   O pedido mostra o aviso no Financeiro e pede confirmação para reservar abaixo do mínimo (js/pedido/pedido.minimo-km.js).
   Banco: comercial_minimo_km / comercial_minimo_km_salvar (comercial_prod_config.config.minimo_km). */
(function () {
  'use strict';
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const num = (v) => { const n = Number(String(v ?? '').replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : NaN; };
  const moeda = (v) => (v == null || v === '' ? '' : typeof v === 'string' ? v : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  window.carregarParametrosMinimoKm = async (host, empresa) => {
    const sb = window.supabaseClient;
    const pode = window.EasyLocPermissions?.hasPermission?.('configuracoes.empresa.editar') !== false;
    const card = document.createElement('section');
    card.className = 'pr-card pr-minimo-km';
    card.innerHTML = '<h3>Valor mínimo por distância</h3><p class="pr-ajuda">Quanto mais longe o evento, maior o valor mínimo para o pedido valer a pena. A distância é a do frete (galpão até o local). No pedido, o Financeiro mostra se o valor atingiu o mínimo da faixa, e reservar (ou pré-reservar) abaixo dele pede confirmação.</p><p role="status">Carregando…</p>';
    host.append(card);
    let cfg = { ativo: false, base: 'locacao', faixas: [] };
    try {
      const { data, error } = await sb.rpc('comercial_minimo_km', { p_empresa: empresa });
      if (error) throw error;
      if (data) cfg = { ativo: !!data.ativo, base: data.base === 'total' ? 'total' : 'locacao', faixas: Array.isArray(data.faixas) ? data.faixas : [] };
    } catch (e) { card.querySelector('[role=status]').textContent = 'Não foi possível carregar: ' + (e.message || e); return; }
    card.querySelector('[role=status]').remove();
    if (!cfg.faixas.length) cfg.faixas = [{ ate_km: 20, valor: null }, { ate_km: 50, valor: null }, { ate_km: 100, valor: null }, { ate_km: null, valor: null }];
    const dis = pode ? '' : ' disabled';
    const corpo = document.createElement('div');
    corpo.className = 'pmk';
    corpo.innerHTML =
      '<label class="pmk-liga"><input type="checkbox" name="ativo"' + (cfg.ativo ? ' checked' : '') + dis + '> Usar valor mínimo por distância</label>' +
      '<fieldset class="pmk-base"><legend>Comparar o mínimo com</legend>' +
      '<label><input type="radio" name="base" value="locacao"' + (cfg.base !== 'total' ? ' checked' : '') + dis + '> Valor da locação (itens, serviços e sublocados, sem frete e montagem)</label>' +
      '<label><input type="radio" name="base" value="total"' + (cfg.base === 'total' ? ' checked' : '') + dis + '> Valor total do pedido</label></fieldset>' +
      '<table class="pmk-tab"><thead><tr><th>Distância do galpão</th><th>Até (km)</th><th>Valor mínimo (R$)</th><th></th></tr></thead><tbody></tbody></table>' +
      (pode ? '<button type="button" class="btn secondary" data-add>+ Faixa</button>' : '') +
      '<div class="pr-card-acoes">' + (pode ? '<button type="button" class="btn btn-primary" data-salvar>Salvar</button>' : '') + '<span class="pr-card-status" role="status"></span></div>';
    card.append(corpo);
    const tbody = corpo.querySelector('tbody');
    const ordenar = (l) => l.slice().sort((a, b) => (a.ate_km == null || a.ate_km === '' ? Infinity : Number(a.ate_km)) - (b.ate_km == null || b.ate_km === '' ? Infinity : Number(b.ate_km)));
    function ler() {
      return [...tbody.querySelectorAll('tr')].map((tr) => ({ ate_km: tr.querySelector('[name=ate]').value.trim(), valor: tr.querySelector('[name=valor]').value.trim() }));
    }
    function desenhar(lista) {
      let de = 0;
      tbody.innerHTML = ordenar(lista).map((f) => {
        const ate = f.ate_km === '' || f.ate_km == null ? null : Number(f.ate_km);
        const nome = ate == null ? 'Acima de ' + de + ' km' : (de ? 'De ' + de + ' a ' + ate + ' km' : 'Até ' + ate + ' km');
        if (ate != null) de = ate;
        return '<tr><td class="pmk-nome">' + esc(nome) + '</td><td><input name="ate" inputmode="decimal" placeholder="sem limite" value="' + esc(ate == null ? '' : ate) + '"' + dis + '></td>' +
          '<td><input name="valor" inputmode="decimal" placeholder="0,00" value="' + esc(moeda(f.valor)) + '"' + dis + '></td>' +
          '<td>' + (pode ? '<button type="button" class="pmk-x" data-rem aria-label="Tirar faixa">×</button>' : '') + '</td></tr>';
      }).join('');
    }
    desenhar(cfg.faixas);
    tbody.addEventListener('change', (e) => { if (e.target.name === 'ate') desenhar(ler()); });
    tbody.addEventListener('click', (e) => { const b = e.target.closest('[data-rem]'); if (b) { b.closest('tr').remove(); desenhar(ler()); } });
    corpo.querySelector('[data-add]')?.addEventListener('click', () => { const l = ler(); l.push({ ate_km: '', valor: '' }); desenhar(l); });
    const status = corpo.querySelector('.pr-card-status');
    corpo.querySelector('[data-salvar]')?.addEventListener('click', async (e) => {
      const faixas = [];
      const semLimite = [];
      for (const f of ler()) {
        if (f.ate_km === '' && f.valor === '') continue;
        const ate = f.ate_km === '' ? null : num(f.ate_km), valor = num(f.valor);
        if (ate != null && !(ate > 0)) { status.textContent = 'Informe a distância de cada faixa em km (maior que zero).'; status.classList.add('erro'); return; }
        if (!(valor >= 0)) { status.textContent = 'Informe o valor mínimo de cada faixa.'; status.classList.add('erro'); return; }
        if (ate == null) semLimite.push(1);
        faixas.push({ ate_km: ate, valor });
      }
      if (semLimite.length > 1) { status.textContent = 'Só uma faixa pode ficar sem limite de km (a última, "acima de").'; status.classList.add('erro'); return; }
      const kms = faixas.filter((f) => f.ate_km != null).map((f) => f.ate_km);
      if (new Set(kms).size !== kms.length) { status.textContent = 'Duas faixas com a mesma distância.'; status.classList.add('erro'); return; }
      const ativo = corpo.querySelector('[name=ativo]').checked;
      if (ativo && !faixas.length) { status.textContent = 'Cadastre pelo menos uma faixa.'; status.classList.add('erro'); return; }
      e.target.disabled = true;
      try {
        const { error } = await sb.rpc('comercial_minimo_km_salvar', { p_empresa: empresa, p_config: { ativo, base: corpo.querySelector('[name=base]:checked')?.value || 'locacao', faixas: ordenar(faixas) } });
        if (error) throw error;
        desenhar(faixas);
        status.textContent = 'Salvo.'; status.classList.remove('erro');
      } catch (err) { status.textContent = err.message || String(err); status.classList.add('erro'); }
      e.target.disabled = false;
    });
  };
})();
