// Conferência geral, Etapa 2 · app do celular (390px). Uso: node tests/conferencia/app-demo.cjs <email> [modulo...]
const K = require("./kit.cjs"); const fs = require("fs"); const path = require("path");
const SAIDA = path.join(K.C.raiz, "outputs", "conferencia", "app"); fs.mkdirSync(SAIDA, { recursive: true });
const espera = (p, ms) => p.waitForTimeout(ms); const [email, ...mods] = process.argv.slice(2); const quem = email.split("@")[0];
(async () => {
  const n = await K.navegadorDe(email, quem, { celular: true }); const p = await n.abrir("app.html"); await espera(p, 8000);
  const erros = []; p.on("pageerror", (e) => erros.push(e.message));
  const larg = async () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log("início:", (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 500), "| sobra lateral:", await larg());
  await p.screenshot({ path: path.join(SAIDA, quem + "-inicio.png") });
  const cartoes = await p.locator("a[href], button").evaluateAll((b) => b.filter((x) => x.offsetParent).map((x) => (x.textContent.trim().slice(0, 30) + " → " + (x.getAttribute("href") || x.dataset.ir || "")).replace(/\s+/g, " ")));
  console.log("toques:", cartoes.slice(0, 30));
  for (const m of mods) {
    const alvo = p.locator(`a:has-text("${m}"), button:has-text("${m}")`).first();
    if (!(await alvo.count())) { console.log("sem", m); continue; }
    await alvo.click(); await espera(p, 9000);
    const pg = n.ctx.pages().at(-1);
    console.log(`== ${m}:`, pg.url().replace(/^.*5599\//, ""), "|", (await pg.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 500), "| sobra lateral:", await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth));
    await pg.screenshot({ path: path.join(SAIDA, quem + "-" + m.replace(/\W+/g, "_") + ".png") });
    if (pg !== p) await pg.close(); else { await p.goto("http://localhost:5599/app.html"); await espera(p, 5000); }
  }
  console.log("erros:", [...erros, ...n.erros].slice(0, 10)); console.log("falhas:", JSON.stringify(n.falhas).slice(0, 600)); await n.browser.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
