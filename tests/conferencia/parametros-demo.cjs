// Conferência geral, Etapa 2 · Parâmetros (todas as abas, só leitura). Uso: node tests/conferencia/parametros-demo.cjs
const K = require("./kit.cjs"); const fs = require("fs"); const path = require("path");
const SAIDA = path.join(K.C.raiz, "outputs", "conferencia", "parametros"); fs.mkdirSync(SAIDA, { recursive: true });
const espera = (p, ms) => p.waitForTimeout(ms);
(async () => {
  const n = await K.navegadorDe("demo@acervo.com.br", "Demonstração"); const p = await n.abrir("Modulos/Configuracoes/Parametros/parametros.html"); await espera(p, 8000);
  const erros = []; p.on("pageerror", (e) => erros.push(e.message)); p.on("console", (m) => m.type() === "error" && erros.push("console: " + m.text().slice(0, 160)));
  const abas = await p.locator('.pr-abas [role="tab"]').evaluateAll((b) => b.map((x) => x.id));
  for (const id of abas) {
    await p.locator("#" + id).click(); await espera(p, 4500);
    const painel = p.locator('[role="tabpanel"]:visible').first();
    const t = (await painel.innerText().catch(() => "")).replace(/\s+/g, " ");
    const cards = await painel.locator(".pr-card").count().catch(() => 0);
    const vazios = await painel.locator(".pr-card").evaluateAll((c) => c.filter((x) => x.innerText.trim().length < 25).length).catch(() => 0);
    console.log(`== ${id}: ${cards} cards, ${vazios} vazios |`, t.slice(0, 220));
    await p.screenshot({ path: path.join(SAIDA, id + ".png"), fullPage: true });
  }
  console.log("erros:", [...erros, ...n.erros].slice(0, 12)); console.log("falhas:", JSON.stringify(n.falhas).slice(0, 800)); await n.browser.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
