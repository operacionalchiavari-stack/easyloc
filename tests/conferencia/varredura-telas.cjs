// Conferência geral, 1ª etapa: abre todas as telas do menu que a pessoa enxerga (empresa de demonstração), espera
// carregar e anota erros de tela, consultas que falharam, avisos de "sem acesso"/"não foi possível" e tela vazia.
// Uso: node tests/conferencia/varredura-telas.cjs <email> [filtro]   → outputs/conferencia/varredura-<conta>.json + fotos
const K = require("./kit.cjs"), fs = require("fs"), path = require("path");
const email = process.argv[2], filtro = (process.argv[3] || "").toLowerCase();
(async () => {
  const conta = email.split("@")[0], pasta = path.join(K.C.raiz, "outputs", "conferencia", conta);
  fs.mkdirSync(pasta, { recursive: true });
  const nav = await K.navegadorDe(email, conta);
  const dash = await nav.abrir("dashboard.html");
  await dash.waitForFunction(() => window.ACERVO_MENU && window.shellNavigate, null, { timeout: 90000 });
  await dash.evaluate(async()=>{ if(window.EasyLocPermissions?.load) await window.EasyLocPermissions.load(); }).catch(()=>{});
  await dash.waitForFunction(()=>document.querySelectorAll("#appMenu button, #appMenu a").length>2,null,{timeout:60000}).catch(()=>{});
  await dash.waitForTimeout(3000);
  const itens = await dash.evaluate(() => {
    const vis = new Set([...document.querySelectorAll("#appMenu [data-href], #appMenu [data-legado-html], #appMenu a, #appMenu button")].map((b) => b.dataset.href || b.getAttribute("href") || b.dataset.legadoHtml).filter(Boolean));
    const out = [];
    const andar = (lista, cat) => (lista || []).forEach((i) => {
      if (i.oculto) return;
      if (i.grupo) return andar(i.grupo, cat + " > " + i.rotulo);
      if (i.itens) return andar(i.itens, cat + " > " + i.rotulo);
      if ((i.href || i.legado) && !i.novaAba) out.push({ nome: cat + " > " + i.rotulo, href: i.href || null, legado: i.legado || null });
    });
    for (const c of window.ACERVO_MENU.categorias) { if (c.href) out.push({ nome: c.rotulo, href: c.href }); andar(c.itens, c.rotulo); }
    const pode = (h) => !window.EasyLocPermissions || window.EasyLocPermissions.canNavigate(h);
    return out.filter((i) => pode(i.href || i.legado.html)).concat([{ nome: "Início", inicio: true }]);
  });
  const vistos = new Set(), rel = [];
  let n = 0;
  for (const it of itens) {
    const chave = it.href || it.legado?.html || "inicio";
    if (vistos.has(chave) || (filtro && !it.nome.toLowerCase().includes(filtro))) continue;
    vistos.add(chave); n++;
    const e0 = nav.erros.length, f0 = nav.falhas.length, pe = [];
    const ouvir = (e) => pe.push(e.message); dash.on("pageerror", ouvir);
    try {
      if (it.inicio) await dash.evaluate(() => window.portalIrInicio && window.portalIrInicio());
      else if (it.href) await dash.evaluate((h) => window.shellNavigate(h), it.href);
      else await dash.evaluate((l) => window.carregarNaMain(l.html, l.js, null, l.css), it.legado);
    } catch (e) { pe.push("abrir: " + e.message); }
    await dash.waitForTimeout(10000);
    const info = await dash.evaluate((TEXTO) => {
      const fr = document.getElementById("appModuleFrame");
      const ok = fr && fr.offsetParent !== null && fr.contentDocument;
      const doc = ok ? fr.contentDocument : document;
      const raiz = ok ? doc.body : (document.querySelector("#main-content:not([hidden])") || document.getElementById("portalInicio") || document.body);
      const txt = raiz?.innerText || "";
      const avisos = (txt.match(/(sem acesso[^\n]{0,60}|não foi possível[^\n]{0,80}|\berro\b[^\n]{0,80}|Carregando[^\n]{0,30}|\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b)/g) || []).slice(0, 8);
      const alertas = [...document.querySelectorAll(".alerta-global, .el-alert, [role=alert]")].map((a) => a.innerText.trim()).filter(Boolean).slice(0, 3);
      const sc = doc.scrollingElement; const rola = sc ? sc.scrollWidth - sc.clientWidth : 0;
      return { avisos, alertas, tamanho: txt.length, rolaLado: rola, texto: TEXTO ? txt.slice(0, 60000) : undefined };
    }, !!process.env.TEXTO).catch((e) => ({ avisos: ["(leitura falhou: " + e.message + ")"], alertas: [], tamanho: 0, rolaLado: 0 }));
    const arq = String(n).padStart(2, "0") + "-" + it.nome.replace(/[^\wÀ-ú]+/g, "-").slice(0, 60) + ".png";
    await dash.screenshot({ path: path.join(pasta, arq) }).catch(() => {});
    dash.off("pageerror", ouvir);
    const r = { tela: it.nome, arq, ...info, erros: [...pe, ...nav.erros.slice(e0)].slice(0, 6), falhas: [...new Set(nav.falhas.slice(f0))].slice(0, 8) };
    rel.push(r);
    const flag = r.erros.length || r.falhas.length || r.alertas.length || r.rolaLado > 2;
    console.log(`${flag ? "!!" : "ok"} ${n} ${it.nome}${r.erros.length ? " · ERRO " + r.erros[0].slice(0, 160) : ""}${r.falhas.length ? " · FALHA " + r.falhas.join(" ; ").slice(0, 300) : ""}${r.alertas.length ? " · ALERTA " + r.alertas[0].slice(0, 120) : ""}${r.rolaLado > 2 ? " · ROLA " + r.rolaLado : ""}${r.avisos.length ? " · txt " + r.avisos.join(" / ").slice(0, 160) : ""}`);
  }
  fs.writeFileSync(path.join(K.C.raiz, "outputs", "conferencia", "varredura-" + conta + (process.env.TEXTO ? "-texto" : "") + ".json"), JSON.stringify(rel, null, 1));
  await nav.browser.close(); process.exit(0);
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
