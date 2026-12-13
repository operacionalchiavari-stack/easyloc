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
