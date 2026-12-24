// Conferência geral, Etapa 2 · RH na demonstração (Simone). Uso: node tests/conferencia/rh-demo.cjs <passo>
const K = require("./kit.cjs"); const fs = require("fs"); const path = require("path");
const SAIDA = path.join(K.C.raiz, "outputs", "conferencia", "rh"); fs.mkdirSync(SAIDA, { recursive: true });
const espera = (p, ms) => p.waitForTimeout(ms); const passo = process.argv[2];
const alertas = async (p) => (await p.locator(".el-alert").allInnerTexts().catch(() => [])).join(" | ").replace(/\s+/g, " ").slice(0, 300);
(async () => {
  const n = await K.navegadorDe("simone@acervodemo.com.br", "Simone"); const p = await n.abrir("Modulos/RH/Pessoas/pessoas.html"); await espera(p, 8000);
  const erros = []; p.on("pageerror", (e) => erros.push(e.message)); p.on("console", (m) => m.type() === "error" && erros.push("console: " + m.text().slice(0, 160)));
  if (passo === "abas") {
    for (const a of await p.locator("[data-aba]").evaluateAll((b) => b.map((x) => x.dataset.aba))) {
      await p.locator(`[data-aba="${a}"]`).first().click(); await espera(p, 5000);
      let txt = (await p.locator("main").innerText()).replace(/\s+/g, " ");
      const fr = p.frames().filter((f) => f !== p.mainFrame() && f.url() !== "about:blank").pop();
      if (fr && (await p.locator(".rh-embutida:visible").count())) txt += " ‖ QUADRO: " + (await fr.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ");
      console.log(`== ${a}:`, txt.slice(0, 380)); await p.screenshot({ path: path.join(SAIDA, `aba-${a}.png`), fullPage: true });
    }
  }
  if (passo === "sofia") {
    await p.locator('[data-aba="sofia"]').click(); await espera(p, 6000);
    const fr = p.frames().find((f) => /agente\.html/.test(f.url())); console.log("quadro:", fr?.url());
    console.log("botões topo:", await fr.locator(".ia-topo button, header button").evaluateAll((b) => b.map((x) => (x.getAttribute("aria-label") || x.title || "") + "=" + x.innerHTML.slice(0, 60))));
    const caixa = fr.locator("textarea").first(); await caixa.fill("Quais férias estão vencidas e quem precisa tirar primeiro?"); await caixa.press("Enter");
    for (let i = 0; i < 60; i++) { await espera(p, 1500); const t = await fr.locator("body").innerText(); if (/vencid/i.test(t.split("Quais férias estão vencidas")[1] || "") && !(await fr.locator(".digitando, [data-digitando], .ag-digitando").count())) break; }
    console.log("resposta:", (await fr.locator("body").innerText()).split("Quais férias estão vencidas e quem precisa tirar primeiro?").pop().replace(/\s+/g, " ").slice(0, 900));
    await p.screenshot({ path: path.join(SAIDA, "sofia.png"), fullPage: true });
  }
  console.log("erros:", erros.slice(0, 10)); console.log("falhas:", JSON.stringify(n.falhas).slice(0, 600)); await n.browser.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
