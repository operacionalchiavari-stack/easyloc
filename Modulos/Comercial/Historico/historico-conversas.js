(function () {
  'use strict';
  const BUCKET = 'pedido-conversas', MAX = 15 * 1024 * 1024;
  const tipos = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let cfg;

  function ampliar(src, nome) {
    const d = document.createElement('dialog'); d.className = 'hc-imagem-dialog';
    d.innerHTML = `<button type="button" autofocus aria-label="Fechar imagem">Fechar</button><img alt="${esc(nome)}">`;
    d.querySelector('img').src = src;
    d.querySelector('button').onclick = () => d.close();
    d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
  }

  async function baixar(path, nome, botao, bucket = BUCKET) {
    botao.disabled = true;
    try {
      const r = await cfg.sb.storage.from(bucket).download(path);
      if (r.error) throw r.error;
      const url = URL.createObjectURL(r.data), a = document.createElement('a');
      a.href = url; a.download = nome; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (_) { window.alerta?.('Não foi possível baixar a imagem. Tente novamente.', 'Conversa', 'erro'); }
    finally { botao.disabled = false; }
  }

  async function carregarImagens(host, imagens) {
    const assinadas = new Map(), grupos = new Map();
    imagens.forEach(img=>{const bucket=img.bucket==='pedido-helena'?'pedido-helena':BUCKET;if(!grupos.has(bucket))grupos.set(bucket,[]);grupos.get(bucket).push(img.path);});
    await Promise.all([...grupos].map(async([bucket,paths])=>{
      try{const r=await cfg.sb.storage.from(bucket).createSignedUrls(paths,3600);paths.forEach((path,i)=>assinadas.set(bucket+':'+path,r.data?.[i]?.signedUrl));}catch{}
    }));
    if (!host.isConnected) return;
    host.replaceChildren();
    imagens.forEach((img, i) => {
      const bucket=img.bucket==='pedido-helena'?'pedido-helena':BUCKET;
      const item = document.createElement('figure'), url = assinadas.get(bucket+':'+img.path);
      item.innerHTML = `<figcaption>${i + 1}. ${esc(img.nome)}</figcaption>`;
      if (url) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'hc-print-abrir';
        b.setAttribute('aria-label', `Ampliar ${img.nome}`);
        b.innerHTML = `<img loading="lazy" alt="${esc(img.nome)}">`; b.querySelector('img').src = url;
        b.onclick = () => ampliar(url, img.nome); item.prepend(b);
        const download = document.createElement('button'); download.type = 'button'; download.textContent = 'Baixar original';
        download.onclick = () => baixar(img.path, img.nome, download, bucket); item.append(download);
      } else {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Tentar carregar imagem';
        b.onclick = () => carregarImagens(host, imagens).catch(() => { b.textContent = 'Falha ao carregar. Tentar novamente'; }); item.prepend(b);
      }
      host.append(item);
    });
  }

  function render(linhas) {
    document.querySelectorAll('[data-hc-imagens]').forEach(host => {
      const h = linhas.find(x => x.id === host.dataset.hcImagens);
      if (h?.detalhe?.imagens?.length) carregarImagens(host, h.detalhe.imagens).catch(() => {
        if (!host.isConnected) return;
        host.textContent = 'Não foi possível carregar as imagens. ';
        const b = document.createElement('button'); b.textContent = 'Tentar novamente';
        b.onclick = () => render(linhas); host.append(b);
      });
    });
  }

  async function abrir(pedido, opcoes = {}) {
    if (!pedido || document.querySelector('.hc-arquivar-dialog')) return;
    const inline = Boolean(opcoes.inlineHost);
    const d = document.createElement(inline ? 'div' : 'dialog'); d.className = 'hc-arquivar-dialog' + (inline ? ' hc-registro-inline' : '');
    d.innerHTML = `<form><header><h3>Arquivar conversa no pedido</h3><button type="button" data-cancelar aria-label="Fechar">×</button></header>
      <label>Título<input name="titulo" required maxlength="200" placeholder="Ex.: Aprovação do orçamento"></label>
      <label>Prints e imagens<input name="imagens" type="file" accept="image/png,image/jpeg,image/webp" multiple required></label>
      <p>Selecione até 20 imagens, na ordem da conversa. Os arquivos serão guardados no tamanho original (até 15 MB cada).</p>
      <ol class="hc-previas"></ol><p role="status" data-status></p>
      <footer><button type="button" class="btn secondary" data-cancelar>Cancelar</button><button type="submit" class="btn primary">Arquivar conversa</button></footer></form>`;
    if (opcoes.registro) {
      d.querySelector('h3').textContent = 'Adicionar registro ao histórico';
      d.querySelector('[type="submit"]').textContent = 'Salvar registro';
      d.querySelector('[name="imagens"]').required = false;
      d.querySelector('[name="titulo"]').placeholder = 'Ex.: Ajuste combinado com o decorador';
      const label = document.createElement('label'); label.textContent = 'Informações do pedido';
      const texto = document.createElement('textarea'); texto.name = 'texto'; texto.rows = 4; texto.maxLength = 6000;
      texto.placeholder = 'Registre o que foi solicitado ou combinado…'; label.append(texto);
      d.querySelector('[name="titulo"]').parentElement.after(label);
    }
    if (inline) {
      d.querySelector('h3').textContent = 'Adicionar ao histórico';
      d.querySelector('[name="titulo"]').parentElement.remove();
      const observacao = d.querySelector('[name="texto"]');
      if (observacao) observacao.parentElement.firstChild.textContent = 'Observação (opcional)';
      d.querySelectorAll('[data-cancelar]').forEach(b => b.remove());
      const zona = document.createElement('div'); zona.className = 'hc-colar-print'; zona.tabIndex = 0;
      zona.setAttribute('role', 'group'); zona.setAttribute('aria-label', 'Colar prints da conversa');
      zona.innerHTML = '<strong>Clique aqui e cole seu print</strong><span>Ctrl + V</span><small>Você também pode arrastar imagens ou selecionar arquivos.</small><button type="button" data-escolher-imagens>Selecionar imagens</button>';
      d.querySelector('[name="imagens"]').parentElement.before(zona);
      d.querySelector('[name="imagens"]').parentElement.hidden = true;
      zona.onclick = e => { if (e.target.closest('[data-escolher-imagens]')) d.querySelector('[name="imagens"]').click(); else zona.focus(); };
      opcoes.inlineHost.append(d);
    } else { document.body.append(d); d.showModal(); }
    const form = d.querySelector('form'), input = form.elements.imagens, status = d.querySelector('[data-status]');
    let arquivos = [], urls = [], enviados = [], busy = false, id = crypto.randomUUID(), usuario, rpcIniciado = false;
    const limparUrls = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; };
    const limparEnvios = async () => {
      if (enviados.length && !rpcIniciado) await cfg.sb.storage.from(BUCKET).remove(enviados.map(i => i.path)).catch(() => {});
    };
    d.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
    const fechar = () => { limparUrls(); limparEnvios(); d.remove(); };
    if (inline) d.close = fechar;
    else d.addEventListener('close', fechar);
    d.querySelectorAll('[data-cancelar]').forEach(b => b.onclick = () => { if (!busy) d.close(); });
    const pintarPrevias = () => {
      limparUrls(); d.querySelector('.hc-previas').replaceChildren();
      arquivos.forEach((f, i) => {
        const li = document.createElement('li'), url = URL.createObjectURL(f); urls.push(url);
        li.innerHTML = `<img alt=""><span>${esc(f.name)}</span><button type="button" aria-label="Remover imagem ${i + 1}">Remover</button>`; li.querySelector('img').src = url;
        li.querySelector('button').onclick = () => { if (busy) return; limparEnvios(); enviados = []; rpcIniciado = false; id = crypto.randomUUID(); arquivos.splice(i, 1); input.setCustomValidity(''); pintarPrevias(); };
        d.querySelector('.hc-previas').append(li);
      });
    };
    const adicionar = novos => {
      if (busy) return;
      const erro = arquivos.length + novos.length > 20 ? 'Selecione no máximo 20 imagens.'
        : novos.some(f => !tipos[f.type] || !f.size || f.size > MAX) ? 'Use imagens PNG, JPEG ou WebP de até 15 MB cada.' : '';
      input.setCustomValidity(erro);
      if (erro) { status.textContent = erro; return; }
      limparEnvios(); enviados = []; rpcIniciado = false; id = crypto.randomUUID();
      arquivos.push(...novos); status.textContent = ''; pintarPrevias();
    };
    input.onchange = () => adicionar([...input.files]);
    d.addEventListener('paste', e => {
      const imagens = [...(e.clipboardData?.items || [])].filter(i => i.kind === 'file' && i.type.startsWith('image/')).map(i => i.getAsFile()).filter(Boolean);
      if (!imagens.length) return;
      e.preventDefault(); adicionar(imagens.map((f,i) => new File([f], `print-${arquivos.length + i + 1}.${tipos[f.type] || 'png'}`, {type:f.type})));
    });
    const zona = d.querySelector('.hc-colar-print');
    if (zona) {
      zona.ondragover = e => { e.preventDefault(); if (!busy) zona.classList.add('is-arrastando'); };
      zona.ondragleave = () => zona.classList.remove('is-arrastando');
      zona.ondrop = e => { e.preventDefault(); zona.classList.remove('is-arrastando'); adicionar([...(e.dataTransfer?.files || [])]); };
    };
    form.onsubmit = async e => {
      e.preventDefault(); if (busy || !form.reportValidity()) return;
      if (!arquivos.length && !form.elements.texto?.value.trim()) { status.textContent = 'Escreva as informações ou adicione uma imagem.'; return; }
      busy = true; form.querySelectorAll('button,input,textarea').forEach(x => x.disabled = true);
      try {
        const auth = await cfg.sb.auth.getUser(); usuario = auth.data?.user?.id;
        if (auth.error || !usuario) throw Error('Entre novamente para arquivar a conversa.');
        for (let i = enviados.length; i < arquivos.length; i++) {
          status.textContent = `Enviando imagem ${i + 1} de ${arquivos.length}…`;
          const f = arquivos[i], path = `${cfg.empresa}/${pedido}/${usuario}/${id}/${i + 1}.${tipos[f.type]}`;
          const r = await cfg.sb.storage.from(BUCKET).upload(path, f, { contentType: f.type, upsert: false });
          if (r.error && String(r.error.statusCode) !== '409') throw r.error;
          enviados.push({path, nome: f.name});
        }
        status.textContent = 'Registrando no histórico…'; rpcIniciado = true;
        const texto = form.elements.texto?.value.trim() || '';
        const resumo = texto.replace(/\s+/g, ' ');
        const titulo = form.elements.titulo?.value.trim() || (resumo ? (resumo.length > 120 ? resumo.slice(0, 117) + '…' : resumo) : 'Conversa com o decorador');
        const r = await cfg.sb.rpc('pedido_conversa_arquivar', {p_empresa: cfg.empresa,p_pedido: pedido,p_id: id,p_titulo: titulo,p_imagens: enviados,p_texto: texto});
        if (r.error) throw r.error;
        enviados = []; d.close(); await cfg.recarregar();
      } catch (erro) {
        status.textContent = (erro.message || 'Não foi possível arquivar a conversa.') + ' Tente novamente; as imagens já enviadas serão aproveitadas.';
      } finally { busy = false; form.querySelectorAll('button,input,textarea').forEach(x => x.disabled = false); }
    };
  }
  window.HistoricoConversas = { iniciar(opcoes) { cfg = opcoes; }, abrir, render };
})();
