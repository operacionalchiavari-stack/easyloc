// Transforma cada página do PDF em tiras ampliadas (a IA reduz imagens grandes: a página inteira fica ilegível e ela
// inventa), cortando sempre em linha em branco para nunca partir um item. Junto vai o texto, quando o PDF tem.
const VERSAO = "4.10.38", CDN = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${VERSAO}/`;
let pdfjs = null;
async function carregar() {
  if (!pdfjs) { pdfjs = await import(CDN + "build/pdf.min.mjs"); pdfjs.GlobalWorkerOptions.workerSrc = CDN + "build/pdf.worker.min.mjs"; }
  return pdfjs;
}
const LARGURA = 1536, ALTURA = 760, MAX_PAGINAS = 12;

function cortes(ctx, w, h) {
  const px = ctx.getImageData(0, 0, w, h).data, tinta = new Uint16Array(h);
  for (let y = 0; y < h; y++) for (let x = 60; x < w - 60; x += 3) if (px[(y * w + x) * 4 + 1] < 170) tinta[y]++;
  const out = [0];
  while (h - out.at(-1) > ALTURA + 60) {
    const alvo = out.at(-1) + ALTURA; let melhor = alvo, menor = Infinity;
    for (let y = alvo; y > alvo - 330; y--) { // a faixa mais "limpa" de 11 linhas
      let t = 0; for (let k = -5; k <= 5; k++) t += tinta[Math.min(h - 1, y + k)];
      if (t < menor) { menor = t; melhor = y; if (!t) break; }
    }
    out.push(melhor);
  }
  out.push(h);
  return { out, tinta };
}

export async function paginasDoPdf(arquivo) {
  const lib = await carregar(), pdf = await lib.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), cMapUrl: CDN + "cmaps/", cMapPacked: true, standardFontDataUrl: CDN + "standard_fonts/" }).promise;
  if (pdf.numPages > MAX_PAGINAS) throw new Error(`O PDF tem ${pdf.numPages} páginas; o limite é ${MAX_PAGINAS}.`);
  const paginas = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const pagina = await pdf.getPage(n), v = pagina.getViewport({ scale: LARGURA / pagina.getViewport({ scale: 1 }).width });
    const tela = document.createElement("canvas"); tela.width = LARGURA; tela.height = Math.round(v.height);
    const ctx = tela.getContext("2d", { willReadFrequently: true }); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, tela.width, tela.height);
    await pagina.render({ canvasContext: ctx, viewport: v }).promise;
    const conteudo = await pagina.getTextContent(), linhas = new Map();
    for (const t of conteudo.items) if (t.str?.trim()) { const y = Math.round(t.transform[5] / 3); (linhas.get(y) || linhas.set(y, []).get(y)).push([t.transform[4], t.str]); }
    const texto = [...linhas].sort((a, b) => b[0] - a[0]).map(([, l]) => l.sort((a, b) => a[0] - b[0]).map((x) => x[1]).join("  ")).join("\n").slice(0, 12000);
    const { out, tinta } = cortes(ctx, tela.width, tela.height), imagens = [];
    for (let i = 0; i < out.length - 1; i++) {
      const y = out[i], h = out[i + 1] - y; let soma = 0; for (let k = y; k < y + h; k++) soma += tinta[k];
      if (soma < 40) continue; // tira vazia
      const c = document.createElement("canvas"); c.width = LARGURA; c.height = h;
      c.getContext("2d").drawImage(tela, 0, y, LARGURA, h, 0, 0, LARGURA, h);
      imagens.push(c.toDataURL("image/jpeg", 0.85)); c.width = 0;
    }
    paginas.push({ texto, imagens }); tela.width = 0;
  }
  await pdf.destroy();
  return paginas;
}
// Mostra o PDF inteiro em "alvo", uma página embaixo da outra, sempre na largura do quadro.
export async function mostrarPdf(arquivo, alvo) {
  const lib = await carregar(), pdf = await lib.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), cMapUrl: CDN + "cmaps/", cMapPacked: true, standardFontDataUrl: CDN + "standard_fonts/" }).promise;
  alvo.replaceChildren();
  for (let n = 1; n <= pdf.numPages; n++) {
    const pagina = await pdf.getPage(n), v = pagina.getViewport({ scale: 1700 / pagina.getViewport({ scale: 1 }).width }), c = document.createElement("canvas");
    c.width = v.width; c.height = v.height; alvo.append(c);
    await pagina.render({ canvasContext: c.getContext("2d"), viewport: v }).promise;
  }
  await pdf.destroy();
}
export async function hashDoArquivo(arquivo) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await arquivo.arrayBuffer()))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
