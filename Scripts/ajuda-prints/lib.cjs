// Fotos das apostilas da Central de Ajuda (docs/ajuda/*.md): abre o sistema de verdade na empresa de DEMONSTRAÇÃO
// (Acervo Demonstração, nunca a Chiavari), entra como a pessoa da função e fotografa a tela com um retângulo vermelho
// em volta do que deve ser clicado. Uso: node Scripts/ajuda-prints/<modulo>.cjs   (SO=parte1,parte2 roda só essas partes)
// As imagens vão para Modulos/Geral/Ajuda/img/<pasta>/<nome>.jpg e entram na apostila com ![](img/<pasta>/<nome>.jpg).
const fs = require("fs"), path = require("path");
const K = require("../../tests/conferencia/kit.cjs");
const RAIZ = path.join(__dirname, "..", "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function abrir(pasta, email, { celular = false, viewport = { width: 1440, height: 900 } } = {}) {
  const dir = path.join(RAIZ, "Modulos", "Geral", "Ajuda", "img", pasta);
  fs.mkdirSync(dir, { recursive: true });
  const n = await K.navegadorDe(email, null, celular ? { celular: true } : { viewport });
  // Dentro do sistema a tela roda no quadro do painel, sem o zoom próprio: aqui também (senão janelas e fundos escuros ficam menores que a tela).
  if (!celular) await n.ctx.addInitScript(() => { const pôr = () => { const st = document.createElement("style"); st.textContent = "html{zoom:1!important}"; (document.head || document.documentElement).appendChild(st); }; if (document.documentElement) pôr(); else document.addEventListener("DOMContentLoaded", pôr); });
  let p = null;
  const ir = async (rota, espera = 6000) => { if (p) await p.close().catch(() => {}); p = await n.abrir(rota); p.setDefaultTimeout(7000); await sleep(espera); return p; };
  async function marcar(boxes) {
    await p.evaluate((bs) => {
      document.querySelectorAll(".ap-mark").forEach((e) => e.remove());
      for (const b of bs) {
        const d = document.createElement("div");
        d.className = "ap-mark";
        Object.assign(d.style, { position: "fixed", left: b.x - 6 + "px", top: b.y - 6 + "px", width: b.width + 12 + "px", height: b.height + 12 + "px",
          border: "4px solid #e5191d", borderRadius: "10px", boxShadow: "0 0 0 4px rgba(229,25,29,.18)", zIndex: 2147483647, pointerEvents: "none" });
        document.body.appendChild(d);
      }
    }, boxes);
  }
  // Zoom da página (html{zoom}): as caixas de boundingBox já vêm na escala da tela.
  async function foto(nome, alvos = [], { tela = false, largura = 640, altura = 400, espera = 350, mouse = true } = {}) {
    const lista = (Array.isArray(alvos) ? alvos : [alvos]).filter(Boolean);
    const boxes = [];
    for (const [i, a] of lista.entries()) {
      try {
        if (i === 0) await a.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
        await sleep(200);
        const bx = await a.boundingBox();
        if (bx) boxes.push(bx);
      } catch (_) {}
    }
    if (lista.length && !boxes.length) console.log(`  aviso: ${nome}: alvo não encontrado`);
    if (mouse) await p.mouse.move(2, 2).catch(() => {});
    await marcar(boxes);
    await sleep(espera);
    const vp = p.viewportSize();
    let clip;
    if (!tela && boxes.length) {
      const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
      const x1 = Math.max(...boxes.map((b) => b.x + b.width)), y1 = Math.max(...boxes.map((b) => b.y + b.height));
      const w = Math.min(vp.width, Math.max(largura, x1 - x0 + 80)), h = Math.min(vp.height, Math.max(altura, y1 - y0 + 80));
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      clip = { x: Math.max(0, Math.min(vp.width - w, cx - w / 2)), y: Math.max(0, Math.min(vp.height - h, cy - h / 2)), width: w, height: h };
    }
    const arq = `${nome}.jpg`;
    await p.screenshot({ path: path.join(dir, arq), type: "jpeg", quality: 72, clip });
    await p.evaluate(() => document.querySelectorAll(".ap-mark").forEach((e) => e.remove())).catch(() => {});
    console.log(`  img/${pasta}/${arq}`);
    return `img/${pasta}/${arq}`;
  }
  const SO = (process.env.SO || "").split(",").filter(Boolean);
  async function parte(nome, fn) {
    if (SO.length && !SO.includes(nome)) return;
    console.log(`[${nome}]`);
    try { await fn(); } catch (e) { console.log(`  ERRO ${nome}: ${e.message.split("\n")[0]}`); try { await p.screenshot({ path: path.join(dir, `_erro-${nome}.png`) }); } catch (_) {} }
  }
  async function fechar() {
    await n.browser.close();
    if (n.erros.length) console.log("erros na página:\n  " + [...new Set(n.erros)].slice(0, 15).join("\n  "));
  }
  return { get p() { return p; }, ir, foto, parte, fechar, sleep, n };
}
module.exports = { abrir, sleep, RAIZ };
