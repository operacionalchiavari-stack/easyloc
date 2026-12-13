/* Nossa história: um fio claro, em segundo plano, desce em curvas de uma foto à outra conforme a página rola. */
const raiz = document.querySelector(".caminho"), passos = [...raiz.querySelectorAll(".passo")], calmo = matchMedia("(prefers-reduced-motion:reduce)").matches;
const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), fio = document.createElementNS(NS, "path");
svg.setAttribute("class", "fio"); svg.setAttribute("aria-hidden", "true"); svg.append(fio); raiz.prepend(svg); raiz.classList.add("anda");
let total = 1, tabela = [], atual = 0, alvo = 0, rodando = false;

const lugar = (el) => { let x = 0, y = 0; for (let e = el; e && e !== raiz; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return { x: x + el.offsetWidth / 2, y: y + el.offsetHeight / 2, w: el.offsetWidth, h: el.offsetHeight }; };
function tracar() {
  const W = raiz.clientWidth, H = raiz.clientHeight, cel = W <= 760, ini = raiz.querySelector(".comeco"), y0 = ini.offsetTop + ini.offsetHeight + 4;
  let d = `M${W / 2} ${y0}`, p = [W / 2, y0];
  const ir = (x, y, c) => { d += ` C${c} ${x} ${y}`; p = [x, y]; };
  passos.forEach((s, i) => {
    const f = lugar(s.querySelector(".foto")), topo = f.y - f.h / 2, pe = f.y + f.h / 2;
    if (cel) {
      // celular: desce pela beirada e troca de lado escondido atrás da foto
      const x = i % 2 ? 11 : W - 11, o = W - x, m = (topo - p[1]) * .6;
      ir(x, topo + 20, `${p[0]} ${p[1] + m} ${x} ${topo - m}`); ir(o, pe - 20, `${x} ${f.y} ${o} ${f.y}`);
    } else {
      // computador: um S na faixa livre entre a foto e o texto; dentro da foto o fio passa escondido
      const lado = f.x > W / 2 ? 1 : -1, x = f.x - lado * (f.w / 2 - 4), v = Math.abs(x - p[0]);
      ir(x, topo + 6, i ? `${p[0] + lado * v * 1.05} ${p[1]} ${x - lado * v * 1.05} ${topo + 6}` : `${p[0]} ${topo + 30} ${x - lado * v * .7} ${topo + 6}`);
      ir(x, pe - 6, `${f.x} ${topo + 6} ${f.x} ${pe - 6}`);
    }
  });
  if (cel) ir(p[0], H, `${p[0]} ${p[1] + 60} ${p[0]} ${H - 60}`); else ir(W / 2, H, `${W * .47} ${p[1]} ${W / 2} ${H - 70}`);
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); fio.setAttribute("d", d); total = fio.getTotalLength(); fio.style.strokeDasharray = total;
  tabela = Array.from({ length: 161 }, (_, i) => [fio.getPointAtLength(total * i / 160).y, total * i / 160]);
  mirar(); if (!rodando) pintar();
}
function mirar() {
  const y = innerHeight * .72 - raiz.getBoundingClientRect().top;
  alvo = calmo ? total : (tabela.findLast((t) => t[0] <= y) || [0, 0])[1];
  for (const s of passos) if (calmo || s.offsetTop < y + innerHeight * .16) s.classList.add("chegou");
}
const pintar = () => { fio.style.strokeDashoffset = total - atual; };
function andar() {
  const d = alvo - atual; atual = Math.abs(d) < .6 ? alvo : atual + d * .06; pintar();
  if (atual !== alvo) requestAnimationFrame(andar); else rodando = false;
}
const rolar = () => { mirar(); if (atual !== alvo && !rodando) { rodando = true; requestAnimationFrame(andar); } };
addEventListener("scroll", rolar, { passive: true });
new ResizeObserver(() => { tracar(); rolar(); }).observe(raiz);
