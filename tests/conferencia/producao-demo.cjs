// Conferência geral, Etapa 2 · Produção na demonstração. Uso: node tests/conferencia/producao-demo.cjs <email> <pedido> [acao...]
const K = require("./kit.cjs"); const fs = require("fs"); const path = require("path");
const SAIDA = path.join(K.C.raiz, "outputs", "conferencia", "producao"); fs.mkdirSync(SAIDA, { recursive: true });
const espera = (p, ms) => p.waitForTimeout(ms); const [email, numero, ...acoes] = process.argv.slice(2);
(async () => {
  const n = await K.navegadorDe(email, email.split("@")[0]);
  const { data: ped } = await K.C.admin.from("separacoes_pedidos").select("id").eq("empresa_id", K.C.EMPRESA).eq("numero_pedido", numero).single();
  const fila = await n.abrir("Modulos/Producao/ordens.html"); await espera(fila, 7000);
  const erros = []; fila.on("pageerror", (e) => erros.push(e.message));
  console.log("fila:", (await fila.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 600));
  await fila.screenshot({ path: path.join(SAIDA, "fila-" + email.split("@")[0] + ".png"), fullPage: true });
  const p = await n.abrir("Modulos/Producao/pedido.html?pedido=" + ped.id); await espera(p, 7000);
  p.on("pageerror", (e) => erros.push(e.message));
  const estado = async () => (await p.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 900);
  console.log("ordem:", await estado());
  console.log("ações:", await p.locator("[data-acao]:visible").evaluateAll((b) => b.map((x) => x.dataset.acao + "=" + x.textContent.trim().slice(0, 30))));
  for (const a of acoes) {
    if (a.startsWith("qtd=")) { const c = p.locator("[data-quantidade-feita]").first(); await c.fill(a.slice(4)); await c.press("Enter"); await espera(p, 4000);
      console.log("  -> quantidade", a.slice(4), (await p.locator(".el-alert").allInnerTexts().catch(() => [])).join(" | ").replace(/\s+/g, " ").slice(0, 200)); continue; }
    const b = p.locator(`[data-acao="${a}"]:visible`).first();
    if (!(await b.count())) { console.log("  sem botão", a); continue; }
    await b.click(); await espera(p, 1200);
    const dlg = p.locator("dialog[open]").last();
    if (await dlg.count()) {
      const ta = dlg.locator("textarea"); if (await ta.count()) await ta.first().fill("Teste da conferência");
      console.log("  janela:", (await dlg.innerText()).replace(/\s+/g, " ").slice(0, 200));
      await dlg.locator("button").last().click(); await espera(p, 2500);
    }
    console.log("  ->", a, (await p.locator(".el-alert").allInnerTexts().catch(() => [])).join(" | ").replace(/\s+/g, " ").slice(0, 200));
    await espera(p, 2500);
  }
  if (acoes.length) { console.log("depois:", await estado()); console.log("ações:", await p.locator("[data-acao]:visible").evaluateAll((b) => b.map((x) => x.dataset.acao))); }
  await p.screenshot({ path: path.join(SAIDA, "ordem-" + numero + ".png"), fullPage: true });
  console.log("erros:", erros.slice(0, 8)); console.log("falhas:", JSON.stringify(n.falhas).slice(0, 500)); await n.browser.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
