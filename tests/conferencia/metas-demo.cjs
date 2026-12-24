// Conferência geral, Etapa 2 · Central de Metas e Bônus. Uso: node tests/conferencia/metas-demo.cjs <email>
const K = require("./kit.cjs"); const fs = require("fs"); const path = require("path");
const SAIDA = path.join(K.C.raiz, "outputs", "conferencia", "metas"); fs.mkdirSync(SAIDA, { recursive: true });
const espera = (p, ms) => p.waitForTimeout(ms); const email = process.argv[2] || "demo@acervo.com.br"; const quem = email.split("@")[0];
(async () => {
  const n = await K.navegadorDe(email, quem); const p = await n.abrir("Modulos/Chiavari/CentralMetas/central.html"); await espera(p, 9000);
  const erros = []; p.on("pageerror", (e) => erros.push(e.message)); p.on("console", (m) => m.type() === "error" && erros.push("console: " + m.text().slice(0, 160)));
  const texto = async () => (await p.locator("main, body").first().innerText()).replace(/\s+/g, " ");
  const sub = await p.locator("[data-metas-aba], [data-mtab], .metas-abas button").evaluateAll((b) => b.map((x) => x.textContent.trim())).catch(() => []);
  console.log("metas:", (await texto()).slice(0, 700), "| sub-abas:", sub);
  await p.screenshot({ path: path.join(SAIDA, quem + "-metas.png"), fullPage: true });
  for (const b of ["apuracao", "distribuicao", "premios"]) {
    const bt = p.locator(`[data-btab="${b}"]`); if (!(await bt.count())) { console.log("sem aba", b); continue; }
    await bt.first().click(); await espera(p, 6000);
    console.log(`== ${b}:`, (await texto()).slice(0, 700)); await p.screenshot({ path: path.join(SAIDA, quem + "-" + b + ".png"), fullPage: true });
  }
  console.log("erros:", erros.slice(0, 10)); console.log("falhas:", JSON.stringify(n.falhas).slice(0, 600)); await n.browser.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
