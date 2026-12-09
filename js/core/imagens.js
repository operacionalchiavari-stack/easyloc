(function (root) {
  'use strict';
  if (root.AcervoImagens) return;
  const formatos = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };
  function original(url) {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return url;
    try {
      const u = new URL(url);
      if (u.pathname.includes('/storage/v1/render/image/public/')) {
        u.pathname = u.pathname.replace('/storage/v1/render/image/public/', '/storage/v1/object/public/');
        for (const key of ['width', 'height', 'quality', 'resize', 'format']) u.searchParams.delete(key);
      }
      return u.href;
    } catch (_) { return url; }
  }
  function exibicao(url, largura = 192, qualidade = 74) {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return url;
    try {
      const u = new URL(original(url));
      if (!u.pathname.includes('/storage/v1/object/public/') || ['token', 'signature', 'X-Amz-Signature'].some(k => u.searchParams.has(k))) return url;
      const width = Number(largura), quality = Number(qualidade);
      if (!Number.isFinite(width) || width < 1) return url;
      u.pathname = u.pathname.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/');
      u.searchParams.set('width', String(Math.min(3000, Math.max(1, Math.round(width)))));
      u.searchParams.set('quality', String(Math.min(100, Math.max(20, Number.isFinite(quality) ? Math.round(quality) : 74))));
      u.searchParams.set('resize', 'contain');
      return u.href;
    } catch (_) { return url; }
  }
  function fonte(url) {
    const raw = original(url);
    if (typeof raw !== 'string') return raw;
    try {
      const u = new URL(raw);
      if (/\/fotos\/[^/]+\/enquadrada\.(jpg|png|webp|avif)$/.test(u.pathname)) u.pathname = u.pathname.replace(/enquadrada\.[^.\/]+$/, 'original');
      return u.href;
    } catch (_) { return raw; }
  }
  async function salvar(storage, prefixo, arquivo, enquadrada = arquivo) {
    if (!formatos[arquivo?.type] || !formatos[enquadrada?.type]) throw new Error('Use uma foto JPEG, PNG, WebP ou AVIF.');
    const id = root.crypto.randomUUID();
    const pasta = `${prefixo}/fotos/${id}`;
    const originalPath = `${pasta}/original`;
    const upload = async (path, file) => {
      const { error } = await storage.upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
      if (error) throw error;
    };
    // The selected file is uploaded unchanged, before any display copy.
    await upload(originalPath, arquivo);
    let path = originalPath;
    if (enquadrada !== arquivo) {
      path = `${pasta}/enquadrada.${formatos[enquadrada.type]}`;
      await upload(path, enquadrada);
    }
    return { path, url: storage.getPublicUrl(path).data.publicUrl, originalPath, originalUrl: storage.getPublicUrl(originalPath).data.publicUrl };
  }
  const api = { original, exibicao, fonte, salvar };
  root.AcervoImagens = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
