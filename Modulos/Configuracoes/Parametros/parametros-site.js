/* Parâmetros › Catálogo › "Site: fotos da entrada" (13/12/2026). Fotos da primeira tela do site (site/index.html),
   mostradas uma depois da outra. Arquivos no bucket público empresas-logos, pasta <empresa>/site/. Tabela site_entrada_fotos. */
(function () {
  'use strict';
  const sb = () => window.supabaseClient;
  async function montar() {
    const painel = document.getElementById('pr-painel-catalogo');
    if (!painel || painel.querySelector('.pr-site-entrada')) return;
    await window.aguardarContexto?.();
    const empresa = window.__CONTEXT?.empresa_id || sessionStorage.getItem('empresa_id');
    if (!empresa) return;
    const pode = window.EasyLocPermissions?.hasPermission?.('configuracoes.empresa.editar') !== false;
    const card = document.createElement('section');
    card.className = 'pr-card pr-site-entrada';
    card.innerHTML = '<h3>Site: fotos da entrada</h3><p class="pr-ajuda">A primeira tela do site mostra estas fotos, uma depois da outra (6 segundos cada). Use fotos deitadas, de pelo menos 1920 px de largura. Sem nenhuma foto aqui, o site usa a foto do Portal do catálogo.</p>' +
      '<div class="pse-lista" role="list"></div>' +
      (pode ? '<div class="pr-acoes"><label class="btn primary pse-add">Adicionar fotos<input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden></label></div>' : '') +
      '<p class="pse-status" role="status"></p>';
    painel.append(card);
    if (!document.getElementById('pseEstilo')) document.head.insertAdjacentHTML('beforeend', '<style id="pseEstilo">.pse-lista{display:flex;flex-wrap:wrap;gap:14px;margin:12px 0}.pse-f{width:220px;border:1px solid #e3e7ec;border-radius:10px;overflow:hidden;background:#fff}.pse-f img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}.pse-f div{display:flex;align-items:center;gap:6px;padding:8px}.pse-f span{flex:1;font-size:12px;color:#6b6b6b}.pse-f button{border:1px solid #dfe4ea;background:#fff;border-radius:8px;padding:4px 9px;cursor:pointer}.pse-f button:disabled{opacity:.35;cursor:default}.pse-add{cursor:pointer}</style>');
    const lista = card.querySelector('.pse-lista'), status = card.querySelector('.pse-status');
    let fotos = [];
    const ler = async () => {
      const { data, error } = await sb().from('site_entrada_fotos').select('id,url,path,ordem').eq('empresa_id', empresa).order('ordem').order('criado_em');
      if (error) { status.textContent = 'Não foi possível carregar as fotos: ' + error.message; return; }
      fotos = data || []; pintar();
    };
    const pintar = () => {
      lista.innerHTML = fotos.length ? fotos.map((f, i) => '<div class="pse-f" role="listitem"><img src="' + f.url + '" alt="Foto ' + (i + 1) + ' da entrada"><div><span>' + (i + 1) + 'ª foto</span>' +
        (pode ? '<button type="button" data-m="-1" data-i="' + i + '" aria-label="Mover para antes"' + (i ? '' : ' disabled') + '>←</button><button type="button" data-m="1" data-i="' + i + '" aria-label="Mover para depois"' + (i < fotos.length - 1 ? '' : ' disabled') + '>→</button><button type="button" data-x="' + i + '" aria-label="Tirar esta foto">✕</button>' : '') +
        '</div></div>').join('') : '<p class="pr-ajuda">Nenhuma foto ainda.</p>';
    };
    const reordenar = async () => { for (let i = 0; i < fotos.length; i++) await sb().from('site_entrada_fotos').update({ ordem: i }).eq('id', fotos[i].id); };
    lista.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.m) { const i = +b.dataset.i, j = i + +b.dataset.m; [fotos[i], fotos[j]] = [fotos[j], fotos[i]]; pintar(); await reordenar(); status.textContent = 'Ordem salva.'; return; }
      const f = fotos[+b.dataset.x];
      if (!(await (window.confirmarGlobal ? window.confirmarGlobal('Tirar esta foto da entrada do site?') : confirm('Tirar esta foto da entrada do site?')))) return;
      const { error } = await sb().from('site_entrada_fotos').delete().eq('id', f.id);
      if (error) { status.textContent = 'Não foi possível tirar: ' + error.message; return; }
      if (f.path) await sb().storage.from('empresas-logos').remove([f.path]);
      fotos = fotos.filter((x) => x !== f); pintar(); await reordenar(); status.textContent = 'Foto tirada do site.';
    });
    const reduzir = async (file) => {
      const bmp = await createImageBitmap(file); const k = Math.min(1, 2600 / bmp.width);
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
      return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
    };
    card.querySelector('input[type=file]')?.addEventListener('change', async (e) => {
      const arqs = [...e.target.files]; e.target.value = ''; if (!arqs.length) return;
      for (const [n, file] of arqs.entries()) {
        status.textContent = 'Enviando ' + (n + 1) + ' de ' + arqs.length + '…';
        try {
          if (file.size > 25 * 1024 * 1024) throw Error(file.name + ' passa de 25 MB.');
          const blob = await reduzir(file), path = empresa + '/site/entrada-' + crypto.randomUUID() + '.jpg';
          const up = await sb().storage.from('empresas-logos').upload(path, blob, { contentType: 'image/jpeg' }); if (up.error) throw up.error;
          const url = sb().storage.from('empresas-logos').getPublicUrl(path).data.publicUrl;
          const { data, error } = await sb().from('site_entrada_fotos').insert({ empresa_id: empresa, url, path, ordem: fotos.length }).select('id,url,path,ordem').single();
          if (error) throw error; fotos.push(data); pintar();
        } catch (err) { status.textContent = 'Não foi possível enviar: ' + (err.message || err); return; }
      }
      status.textContent = 'Fotos adicionadas. Já aparecem no site.';
    });
    ler();
  }
  const tentar = () => { if (document.getElementById('pr-painel-catalogo')) montar(); else setTimeout(tentar, 300); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tentar); else tentar();
})();

/* Parâmetros › Catálogo › "Site: foto de cada estilo" (14/12/2026). A seção de estilos da Home mostra, ao lado dos móveis
   do estilo, uma foto deles num ambiente. Uma foto por estilo (tabela site_estilo_fotos, chave = estilo sem acento e em
   minúsculas, "personalizaveis" para a aba Personalizáveis). Arquivos em empresas-logos/<empresa>/site/. */
(function () {
  'use strict';
  const sb = () => window.supabaseClient;
  const chave = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  async function montar() {
    const painel = document.getElementById('pr-painel-catalogo');
    if (!painel || painel.querySelector('.pr-site-estilos')) return;
    await window.aguardarContexto?.();
    const empresa = window.__CONTEXT?.empresa_id || sessionStorage.getItem('empresa_id');
    if (!empresa) return;
    const pode = window.EasyLocPermissions?.hasPermission?.('configuracoes.empresa.editar') !== false;
    const card = document.createElement('section');
    card.className = 'pr-card pr-site-estilos';
    card.innerHTML = '<h3>Site: foto de cada estilo</h3><p class="pr-ajuda">Na página inicial do site, cada estilo mostra os móveis e, ao lado, uma foto com eles num ambiente. Escolha uma foto para cada estilo (de preferência em pé ou quadrada). Sem foto, o site usa uma foto ambientada de algum móvel do estilo, ou a foto da entrada.</p>' +
      '<div class="pst-lista" role="list"></div><p class="pse-status" role="status"></p>';
    const depois = painel.querySelector('.pr-site-entrada');
    depois ? depois.after(card) : painel.append(card);
    if (!document.getElementById('pstEstilo')) document.head.insertAdjacentHTML('beforeend', '<style id="pstEstilo">.pst-lista{display:flex;flex-wrap:wrap;gap:14px;margin:12px 0}.pst-e{width:200px;border:1px solid #e3e7ec;border-radius:12px;overflow:hidden;background:#fff}.pst-e .pst-foto{display:grid;place-items:center;height:240px;background:#f3f5f6;color:#6b6b6b;font-size:12px;text-align:center;padding:10px}.pst-e img{width:100%;height:240px;object-fit:cover;display:block}.pst-e div{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:8px 10px;font-size:13px}.pst-e b{font-weight:600}.pst-e .pst-acoes{display:flex;gap:6px}.pst-e label,.pst-e button{font-size:12px;cursor:pointer;border:1px solid #dfe4ea;border-radius:8px;background:#fff;padding:4px 8px}</style>');
    const lista = card.querySelector('.pst-lista'), status = card.querySelector('.pse-status');
    let estilos = [], fotos = {};
    const ler = async () => {
      const [it, ft] = await Promise.all([
        sb().from('itens').select('estilo,personalizable,customizavel').eq('empresa_id', empresa).eq('ativo', true).eq('exibir_no_site', true).range(0, 4999),
        sb().from('site_estilo_fotos').select('estilo,url,path').eq('empresa_id', empresa),
      ]);
      if (it.error || ft.error) { status.textContent = 'Não foi possível carregar: ' + (it.error || ft.error).message; return; }
      const mapa = new Map();
      (it.data || []).forEach((r) => String(r.estilo || '').split(/[;,|]/).forEach((v) => { const n = v.trim(); if (n && !mapa.has(chave(n))) mapa.set(chave(n), n); }));
      estilos = [...mapa.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
      if ((it.data || []).some((r) => r.personalizable || r.customizavel)) estilos.push(['personalizaveis', 'Personalizáveis']);
      fotos = Object.fromEntries((ft.data || []).map((f) => [f.estilo, f]));
      pintar();
    };
    const pintar = () => {
      lista.innerHTML = estilos.length ? estilos.map(([k, nome]) => {
        const f = fotos[k];
        return '<div class="pst-e" role="listitem">' + (f ? '<img src="' + esc(f.url) + '" alt="Foto do estilo ' + esc(nome) + '">' : '<span class="pst-foto">Sem foto</span>') +
          '<div><b>' + esc(nome) + '</b>' + (pode ? '<span class="pst-acoes"><label>' + (f ? 'Trocar' : 'Escolher') + '<input type="file" accept="image/jpeg,image/png,image/webp" hidden data-k="' + esc(k) + '"></label>' + (f ? '<button type="button" data-x="' + esc(k) + '" aria-label="Tirar a foto do estilo ' + esc(nome) + '">Tirar</button>' : '') + '</span>' : '') + '</div></div>';
      }).join('') : '<p class="pr-ajuda">Nenhum móvel do site tem estilo cadastrado ainda (campo Estilo no Cadastro de Itens).</p>';
    };
    const reduzir = async (file) => {
      const bmp = await createImageBitmap(file); const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
      return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
    };
    lista.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-x]'); if (!b) return;
      const f = fotos[b.dataset.x];
      if (!(await (window.confirmarGlobal ? window.confirmarGlobal('Tirar a foto deste estilo do site?') : confirm('Tirar a foto deste estilo do site?')))) return;
      const { error } = await sb().from('site_estilo_fotos').delete().eq('empresa_id', empresa).eq('estilo', b.dataset.x);
      if (error) { status.textContent = 'Não foi possível tirar: ' + error.message; return; }
      if (f?.path) await sb().storage.from('empresas-logos').remove([f.path]);
      delete fotos[b.dataset.x]; pintar(); status.textContent = 'Foto tirada do site.';
    });
    lista.addEventListener('change', async (e) => {
      const input = e.target.closest('input[type=file]'); if (!input?.files?.[0]) return;
      const file = input.files[0], k = input.dataset.k, antiga = fotos[k];
      try {
        if (file.size > 25 * 1024 * 1024) throw Error(file.name + ' passa de 25 MB.');
        status.textContent = 'Enviando…';
        const blob = await reduzir(file), path = empresa + '/site/estilo-' + crypto.randomUUID() + '.jpg';
        const up = await sb().storage.from('empresas-logos').upload(path, blob, { contentType: 'image/jpeg' }); if (up.error) throw up.error;
        const url = sb().storage.from('empresas-logos').getPublicUrl(path).data.publicUrl;
        const { error } = await sb().from('site_estilo_fotos').upsert({ empresa_id: empresa, estilo: k, url, path }, { onConflict: 'empresa_id,estilo' });
        if (error) throw error;
        if (antiga?.path) await sb().storage.from('empresas-logos').remove([antiga.path]);
        fotos[k] = { estilo: k, url, path }; pintar(); status.textContent = 'Foto salva. Já aparece no site.';
      } catch (err) { status.textContent = 'Não foi possível enviar: ' + (err.message || err); }
    });
    ler();
  }
  const tentar = () => { if (document.getElementById('pr-painel-catalogo')) montar(); else setTimeout(tentar, 300); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tentar); else tentar();
})();
