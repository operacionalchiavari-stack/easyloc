/* Prévia do Módulo 3D na Home do site: um lounge pronto; arrastar move, tocar abre trocar/girar/tirar, a bandeja acrescenta. */
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { rpc, foto } from "./site.js?v=20261215-marketing";

// l = largura real em metros (os modelos vêm em escalas diferentes)
const PECAS = {
  gomus: { n: "Sofá Gomus", g: "sofa", l: 2.65 }, orka: { n: "Sofá Orka", g: "sofa", l: 2.4 }, haus: { n: "Poltrona Haus", g: "poltrona", l: .72 },
  elo: { n: "Mesa Elô", g: "centro", l: 1.1 }, carvalho: { n: "Mesa Carvalho", g: "lateral", l: .6 }, cerimony: { n: "Aparador Cerimony", g: "fundo", l: 1.67 },
};
// peça, x, z, giro em graus
// O marketing pode trocar cada lugar por outro móvel com 3D do acervo (modo edição do site, tabela site_estudio_pecas).
const ORIGINAIS = Object.fromEntries(Object.entries(PECAS).map(([k, v]) => [k, { ...v }]));
function aplicarTroca(k, d) {
  PECAS[k] = { ...ORIGINAIS[k] };
  if (!d?.glb) return;
  Object.assign(PECAS[k], { n: d.nome || PECAS[k].n, url: d.glb, img: d.foto ? foto(d.foto, 200) : null, item: d.item_id });
  if (Number(d.largura) > 0.015) PECAS[k].l = Number(d.largura);
}
const trocas = rpc("site_estudio").then((t) => { for (const [k, d] of Object.entries(t || {})) if (PECAS[k]) aplicarTroca(k, d); }).catch(() => {});
const LOUNGE = [["gomus", 0, -.75, 0], ["elo", 0, .75, 0], ["haus", -1.85, .85, 62], ["haus", 1.85, .85, -62], ["carvalho", 1.85, -.75, 0]];
const PISOS = [["branco", "#ffffff", "branco"], ["madeira", "#b98d5f", "de madeira"], ["pedra", "#b9b5ac", "de pedra"], ["grama", "#7d9a58", "de grama"], ["bege", "#e6dac8", "carpete claro"], ["verde", "#2f5a45", "carpete verde"]];
const LIMITE = 8;

const raiz = document.querySelector(".estudio"), cena = raiz.querySelector(".cena"), bandeja = raiz.querySelector(".pecas"), pisos = raiz.querySelector(".pisos div"), ajuste = raiz.querySelector(".ajuste"), espera = raiz.querySelector(".espera");
const calmo = matchMedia("(prefers-reduced-motion:reduce)").matches;
const gesto = raiz.querySelector(".gesto-estudio");
let gestoUsado = false;
const ocultarGesto = () => { gestoUsado = true; raiz.classList.remove("com-gesto"); };
raiz.addEventListener("pointerdown", ocultarGesto, { capture: true, once: true });
raiz.addEventListener("keydown", ocultarGesto, { once: true });

async function iniciar() {
  const render = new T.WebGLRenderer({ antialias: true, alpha: true });
  render.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  render.shadowMap.enabled = true; render.shadowMap.type = T.VSMShadowMap; render.shadowMap.autoUpdate = false;
  render.toneMapping = T.NoToneMapping;
  const tela = render.domElement; tela.tabIndex = 0; tela.setAttribute("aria-label", "Ambiente em 3D. Arraste os móveis para mover e selecione uma peça para trocar ou girar."); cena.append(tela);
  const mundo = new T.Scene(); // sem fundo: as linhas decorativas da página aparecem atrás do 3D
  mundo.environment = new T.PMREMGenerator(render).fromScene(new RoomEnvironment(render), .04).texture;
  mundo.environmentIntensity = .56;
  const sol = new T.DirectionalLight(0xfff4e4, 1.65); sol.position.set(3.5, 7, 4.5); sol.castShadow = true;
  sol.shadow.mapSize.set(1024, 1024); sol.shadow.radius = 5; sol.shadow.blurSamples = 12; sol.shadow.bias = -.0004; sol.shadow.normalBias = .02;
  Object.assign(sol.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 18 }); mundo.add(sol);

  const camera = new T.PerspectiveCamera(30, 1, .1, 60), orb = new OrbitControls(camera, tela);
  // sem zoom pela roda: ela continua rolando a página
  Object.assign(orb, { enableZoom: false, enablePan: false, enableDamping: true, dampingFactor: .07, minPolarAngle: .75, maxPolarAngle: 1.5, rotateSpeed: .6 });
  tela.style.touchAction = "pan-y";
  // só redesenha quando algo mudou: a página rola leve e o computador não fica trabalhando à toa
  let zoom = 1, comecou = false, mudou = true; const mexer = () => { mudou = true; };
  const enquadrar = () => {
    const w = cena.clientWidth, h = cena.clientHeight; if (!w || !h) return;
    mexer(); render.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    const dir = comecou ? camera.position.clone().sub(orb.target) : new T.Vector3(1.5, 2.5, 6.4); comecou = true;
    // cabe a largura do lounge e sobra altura para a frase em cima e a bandeja embaixo
    const tan = Math.tan(T.MathUtils.degToRad(15)), dist = Math.max(2.75 / (tan * camera.aspect), 7.4) / zoom;
    orb.target.set(0, .34, .1); camera.position.copy(orb.target).add(dir.setLength(dist));
  };

  // piso redondo que se desfaz no branco da página
  const mascara = document.createElement("canvas"); mascara.width = mascara.height = 512;
  const mc = mascara.getContext("2d"), grad = mc.createRadialGradient(256, 256, 70, 256, 256, 254);
  grad.addColorStop(0, "#fff"); grad.addColorStop(.6, "#fff"); grad.addColorStop(1, "#000"); mc.fillStyle = grad; mc.fillRect(0, 0, 512, 512);
  const chao = new T.Mesh(new T.CircleGeometry(5.4, 72), new T.MeshStandardMaterial({ transparent: true, alphaMap: new T.CanvasTexture(mascara), roughness: .95 }));
  chao.rotation.x = -Math.PI / 2; chao.position.y = -.004; chao.receiveShadow = true;
  const sombra = new T.Mesh(new T.PlaneGeometry(14, 14), new T.ShadowMaterial({ opacity: .2 })); sombra.rotation.x = -Math.PI / 2; sombra.receiveShadow = true;
  mundo.add(chao, sombra);

  const trama = (tipo, cor) => {
    const c = document.createElement("canvas"); c.width = c.height = 512;
    const x = c.getContext("2d"), r = Math.random, tom = (d) => d > 0 ? `rgba(255,255,255,${d})` : `rgba(0,0,0,${-d})`;
    x.fillStyle = cor; x.fillRect(0, 0, 512, 512);
    if (tipo === "madeira") for (let l = 0; l < 8; l++) {
      x.fillStyle = tom(r() * .16 - .08); x.fillRect(0, l * 64, 512, 64);
      for (let k = 0; k < 26; k++) { x.fillStyle = `rgba(70,40,15,${r() * .08})`; x.fillRect(r() * 300, l * 64 + r() * 62, 120 + r() * 260, 1); }
      x.fillStyle = "rgba(50,28,10,.42)"; x.fillRect(0, l * 64, 512, 1.5); x.fillRect((l * 187) % 512, l * 64, 1.5, 64);
    }
    if (tipo === "pedra") for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      x.fillStyle = tom(r() * .12 - .06); x.fillRect(a * 128, b * 128, 128, 128); x.strokeStyle = "rgba(60,55,48,.3)"; x.lineWidth = 2; x.strokeRect(a * 128, b * 128, 128, 128);
    }
    const mato = tipo === "grama";
    for (let k = 0; k < (mato ? 26000 : 9000); k++) { x.fillStyle = r() > .5 ? `rgba(255,255,255,${r() * .12})` : `rgba(0,0,0,${r() * (mato ? .26 : .08)})`; x.fillRect(r() * 512, r() * 512, 1.3, mato ? 4 : 1.3); }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(4.4, 4.4); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
  };
  const texturas = {};
  const pisar = (id) => {
    mexer(); const [k, cor] = PISOS.find((p) => p[0] === id); chao.visible = k !== "branco"; sombra.visible = !chao.visible;
    if (chao.visible) { chao.material.map = texturas[k] ??= trama(k, cor); chao.material.needsUpdate = true; }
    pisos.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.piso === id));
  };

  const carregador = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), modelos = {};
  const modelo = (id) => modelos[id] ??= carregador.loadAsync(PECAS[id].url || `modelos/${id}.glb`).then(({ scene }) => {
    const cx = new T.Box3().setFromObject(scene), tam = cx.getSize(new T.Vector3()), meio = cx.getCenter(new T.Vector3());
    scene.traverse((o) => {
      if (!o.isMesh) return; o.castShadow = o.receiveShadow = true;
      // sem mipmap: o desenho do tecido não "racha" nas emendas da textura
      for (const t of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap"]) { const m = o.material[t]; if (m) { m.generateMipmaps = false; m.minFilter = T.LinearFilter; m.needsUpdate = true; } }
    });
    const dentro = new T.Group(); dentro.position.set(-meio.x, -cx.min.y, -meio.z); dentro.add(scene);
    const g = new T.Group(); g.add(dentro); g.scale.setScalar(PECAS[id].l / tam.x); return g;
  }).catch((e) => { delete modelos[id]; throw e; });

  const pecas = []; let sel = null;
  async function por(id, x, z, graus = 0) {
    const m = (await modelo(id)).clone(), g = new T.Group(); g.add(m); g.position.set(x, 0, z); g.rotation.y = T.MathUtils.degToRad(graus);
    g.userData = { id, t: 0 }; pecas.push(g); mundo.add(g); return g;
  }
  const irmaos = (id) => Object.keys(PECAS).filter((k) => PECAS[k].g === PECAS[id].g);
  function escolher(g) {
    mexer();
    sel = g; ajuste.hidden = !g; if (!g) return;
    ajuste.querySelector("b").textContent = PECAS[g.userData.id].n; ajuste.querySelector("[data-a=trocar]").hidden = irmaos(g.userData.id).length < 2;
  }
  async function trocar(g) {
    const l = irmaos(g.userData.id), id = l[(l.indexOf(g.userData.id) + 1) % l.length]; g.userData.id = id;
    const m = (await modelo(id)).clone(); if (g.userData.id !== id || !pecas.includes(g)) return;
    g.clear(); g.add(m); g.userData.t = 0; mexer(); if (sel === g) escolher(g);
  }
  const tirar = (g) => { mexer(); mundo.remove(g); pecas.splice(pecas.indexOf(g), 1); if (sel === g) escolher(null); };
  const livre = () => [[0, 2.1], [-2.6, -.5], [2.7, -.6], [0, -2.1], [-1.6, 2.2], [1.6, 2.2], [-2.5, -1.9], [2.5, -1.9]].find(([x, z]) => !pecas.some((p) => Math.hypot(p.position.x - x, p.position.z - z) < .95)) || [0, 2.2];

  ajuste.addEventListener("click", (e) => {
    const a = e.target.closest("button")?.dataset.a; if (!a || !sel) return;
    if (a === "trocar") trocar(sel); else if (a === "tirar") tirar(sel);
    else sel.userData.giro = (sel.userData.giro ?? sel.rotation.y) + (a === "dir" ? 1 : -1) * Math.PI / 8;
  });
  const pintarBandeja = () => { bandeja.innerHTML = Object.entries(PECAS).map(([id, p]) => `<button type="button" data-peca="${id}"><img src="${p.img || `modelos/${id}.webp`}" alt="" width="84" height="62">${p.n}</button>`).join(""); };
  pintarBandeja();
  // Modo edição: o marketing trocou o móvel de um lugar; troca na bandeja e nas peças que já estão no ambiente.
  window.addEventListener("site-estudio", async (e) => {
    const { chave, dados } = e.detail; if (!PECAS[chave]) return;
    aplicarTroca(chave, dados); delete modelos[chave]; pintarBandeja();
    for (const g of pecas.filter((p) => p.userData.id === chave)) {
      const m = (await modelo(chave)).clone(); g.clear(); g.add(m); g.userData.t = 0; mexer();
    }
    if (sel?.userData.id === chave) escolher(sel);
  });
  window.siteEstudio = { pecas: PECAS, originais: ORIGINAIS };
  bandeja.addEventListener("click", async (e) => {
    const id = e.target.closest("button")?.dataset.peca; if (!id) return;
    if (pecas.length >= LIMITE) tirar(pecas[0]);
    const atras = PECAS[id].g === "fundo" && !pecas.some((p) => PECAS[p.userData.id].g === "fundo"), [x, z] = atras ? [0, -1.85] : livre();
    escolher(await por(id, x, z));
  });
  pisos.innerHTML = PISOS.map(([id, cor, n]) => `<button type="button" data-piso="${id}" style="background:${cor}" title="Piso ${n}" aria-label="Piso ${n}"></button>`).join("");
  pisos.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) pisar(b.dataset.piso); });
  raiz.querySelector(".lupa").addEventListener("click", (e) => { const z = e.target.closest("button")?.dataset.z; if (z) { zoom = T.MathUtils.clamp(zoom * (z === "mais" ? 1.15 : 1 / 1.15), .75, 1.8); enquadrar(); } });

  const raio = new T.Raycaster(), pt = new T.Vector2(), plano = new T.Plane(new T.Vector3(0, 1, 0), 0), alvo = new T.Vector3(); let pega = null;
  const mirar = (e) => { const r = tela.getBoundingClientRect(); pt.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); raio.setFromCamera(pt, camera); };
  const achar = (e) => { mirar(e); let o = raio.intersectObjects(pecas, true)[0]?.object; while (o && !pecas.includes(o)) o = o.parent; return o || null; };
  // na captura, antes do giro da câmera: em cima de uma peça o gesto move a peça
  cena.addEventListener("pointerdown", (e) => {
    const g = achar(e); pega = { g, x: e.clientX, y: e.clientY, andou: false }; orb.enabled = !g;
    if (g) { raio.ray.intersectPlane(plano, alvo); pega.d = g.position.clone().sub(alvo); tela.setPointerCapture(e.pointerId); tela.classList.add("arrastando"); }
  }, true);
  tela.addEventListener("touchstart", (e) => { if (e.touches.length === 1 && achar(e.touches[0])) e.preventDefault(); }, { passive: false });
  tela.addEventListener("pointermove", (e) => {
    if (!pega) { if (e.pointerType === "mouse") tela.classList.toggle("sobre", !!achar(e)); return; }
    if (Math.hypot(e.clientX - pega.x, e.clientY - pega.y) > 5) pega.andou = true;
    if (!pega.g || !pega.andou) return;
    mirar(e); if (raio.ray.intersectPlane(plano, alvo)) { mexer(); alvo.add(pega.d); pega.g.position.set(T.MathUtils.clamp(alvo.x, -3.4, 3.4), 0, T.MathUtils.clamp(alvo.z, -2.8, 2.8)); }
  });
  const soltar = () => { if (pega && (pega.g || !pega.andou)) escolher(pega.g); pega = null; orb.enabled = true; tela.classList.remove("arrastando"); };
  tela.addEventListener("pointerup", soltar); tela.addEventListener("pointercancel", soltar);
  tela.addEventListener("keydown", (e) => { const a = { Delete: "tirar", ArrowLeft: "esq", ArrowRight: "dir" }[e.key]; if (e.key === "Escape") escolher(null); if (a && sel) ajuste.querySelector(`[data-a=${a}]`).click(); });

  const relogio = new T.Clock(), ponta = new T.Vector3(), cx = new T.Box3(); let visivel = true;
  const quadro = () => {
    if (!visivel) return; requestAnimationFrame(quadro); const d = Math.min(relogio.getDelta(), .05);
    for (const g of pecas) {
      const u = g.userData;
      if (u.t < 1) { mexer(); u.t = calmo ? 1 : Math.min(1, u.t + d * 1.7); const s = 1 - (1 - u.t) ** 4; g.scale.setScalar(.86 + .14 * s); g.children[0].position.y = (1 - s) * .28; }
      if (u.giro != null) { mexer(); g.rotation.y += (u.giro - g.rotation.y) * Math.min(1, d * 11); if (Math.abs(u.giro - g.rotation.y) < .001) { g.rotation.y = u.giro; u.giro = null; } }
    }
    const girou = orb.update(); if (!mudou && !girou) return;
    if (mudou) render.shadowMap.needsUpdate = true; mudou = false; render.render(mundo, camera);
    if (gesto && !gestoUsado && pecas.length && raiz.classList.contains("com-gesto")) {
      cx.setFromObject(pecas[0]).getCenter(ponta); ponta.project(camera);
      gesto.style.left = T.MathUtils.clamp((ponta.x + 1) / 2 * cena.clientWidth, 50, cena.clientWidth - 50) + "px";
      gesto.style.top = T.MathUtils.clamp((1 - ponta.y) / 2 * cena.clientHeight, 130, cena.clientHeight - 150) + "px";
    }
    if (!sel) return;
    cx.setFromObject(sel); ponta.set(sel.position.x, cx.max.y + .1, sel.position.z).project(camera);
    const w = cena.clientWidth, h = cena.clientHeight, m = ajuste.offsetWidth / 2 + 8;
    ajuste.style.left = T.MathUtils.clamp((ponta.x + 1) / 2 * w, m, w - m) + "px"; ajuste.style.top = Math.max(64, (1 - ponta.y) / 2 * h) + "px";
  };
  new IntersectionObserver(([e]) => { const antes = visivel; visivel = e.isIntersecting; if (visivel && !antes) { mexer(); relogio.getDelta(); quadro(); } }).observe(raiz);
  new ResizeObserver(enquadrar).observe(cena); enquadrar(); pisar("madeira"); quadro();

  let n = 0;
  await trocas;
  Promise.allSettled(LOUNGE.map((l) => modelo(l[0]).finally(() => espera.style.setProperty("--p", ++n / LOUNGE.length)))).then(async () => {
    raiz.classList.add("pronto");
    for (const l of LOUNGE) { await por(...l).catch(() => {}); if (!calmo) await new Promise((r) => setTimeout(r, 130)); }
    if (!gestoUsado && pecas.length) { raiz.classList.add("com-gesto"); mexer(); }
  });
  window.__estudio = { pecas, camera, escolher: (i) => escolher(pecas[i]) };
}
iniciar().catch((e) => { console.error(e); espera.textContent = "Seu navegador não abriu o 3D. Conheça os móveis no catálogo."; });
