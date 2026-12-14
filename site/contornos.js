/* Linhas curvas de fundo do Início (14/12/2026): uma camada só, atrás de toda a página, para as linhas descerem
   contínuas de uma seção para a outra (antes cada seção tinha as suas e elas eram cortadas nas bordas). Três grupos de
   três linhas paralelas que serpenteiam de cima a baixo; redesenhado quando a altura da página muda. */
const main = document.querySelector("main");
if (main) {
  const camada = document.createElement("div");
  camada.className = "contornos-pagina";
  camada.setAttribute("aria-hidden", "true");
  main.prepend(camada);
  // Cada grupo: em que x (0–1600) a linha passa a cada "volta", alternando os lados.
  const GRUPOS = [
    { xs: [-120, 330, -60, 300, -90, 340, -40, 310], fase: 0 },
    { xs: [1760, 1250, 1700, 1180, 1740, 1220, 1690, 1260], fase: .5 },
    { xs: [620, 980, 520, 1060, 580, 940, 640, 1010], fase: .25, leve: true },
  ];
  const PASSO = 620; // distância vertical (px) entre uma curva e a próxima
  let ultimo = "";
  function desenhar() {
    const W = 1600, H = Math.max(main.scrollHeight, 1);
    const chave = Math.round(main.clientWidth) + "x" + H;
    if (chave === ultimo) return; ultimo = chave;
    const escalaY = W / Math.max(main.clientWidth, 1); // mantém as curvas com a mesma "altura" em qualquer largura
    const altura = H * escalaY;
    const linhas = [];
    for (const g of GRUPOS) {
      const n = Math.ceil(altura / PASSO) + 2;
      for (const desvio of [0, 34, 68]) {
        let d = "";
        for (let i = 0; i < n; i++) {
          const x = g.xs[i % g.xs.length] + desvio * (g.xs[0] < 800 ? 1 : -1), y = (i - g.fase) * PASSO;
          if (!i) { d = `M${x} ${y}`; continue; }
          const xa = g.xs[(i - 1) % g.xs.length] + desvio * (g.xs[0] < 800 ? 1 : -1), ya = (i - 1 - g.fase) * PASSO;
          d += `C${xa} ${ya + PASSO * .55} ${x} ${y - PASSO * .55} ${x} ${y}`;
        }
        linhas.push(`<path${g.leve ? ' class="leve"' : ""} d="${d}"/>`);
      }
    }
    camada.innerHTML = `<svg viewBox="0 0 ${W} ${Math.round(altura)}" preserveAspectRatio="none" focusable="false">${linhas.join("")}</svg>`;
  }
  new ResizeObserver(() => requestAnimationFrame(desenhar)).observe(main);
  desenhar();
}
