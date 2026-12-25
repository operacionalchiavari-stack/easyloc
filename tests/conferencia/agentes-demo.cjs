// Conferência geral, Etapa 2 · Agentes de IA (perguntas reais). Uso: node tests/conferencia/agentes-demo.cjs <email> <ag> "<pergunta>"
const K = require("./kit.cjs"); const fs = require("fs"); const path = require("path");
const SAIDA = path.join(K.C.raiz, "outputs", "conferencia", "agentes"); fs.mkdirSync(SAIDA, { recursive: true });
const espera = (p, ms) => p.waitForTimeout(ms); const [email, ag, pergunta] = process.argv.slice(2);
(async () => {
  const n = await K.navegadorDe(email, email.split("@")[0], { celular: true });
  const p = await n.abrir("Modulos/Gestao/AgentesApp/agente.html?app=1&ag=" + ag); await espera(p, 7000);
  const erros = []; p.on("pageerror", (e) => erros.push(e.message));
  const caixa = p.locator("textarea").first(); await caixa.fill(pergunta); await p.evaluate(() => document.getElementById("agForm").requestSubmit());
  let ultimo = ""; for (let i = 0; i < 60; i++) { await espera(p, 2000); const t = await p.locator("body").innerText(); const r = t.split(pergunta).pop(); if (r.length > 80 && r === ultimo) break; ultimo = r; }
  console.log("resposta:", ultimo.replace(/\s+/g, " ").slice(0, 1400));
  await p.screenshot({ path: path.join(SAIDA, ag + "-" + email.split("@")[0] + ".png"), fullPage: true });
  console.log("erros:", erros.slice(0, 6)); console.log("falhas:", JSON.stringify(n.falhas).slice(0, 400)); await n.browser.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
