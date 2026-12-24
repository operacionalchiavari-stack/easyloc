// Conferência geral, Etapa 2 · Almoxarifado na demonstração (André). Uso: node tests/conferencia/almox-demo.cjs <passo>
const K = require("./kit.cjs"); const fs = require("fs"); const path = require("path");
const SAIDA = path.join(K.C.raiz, "outputs", "conferencia", "almox"); fs.mkdirSync(SAIDA, { recursive: true });
const espera = (p, ms) => p.waitForTimeout(ms); const passo = process.argv[2];
const saldo = async (cod) => (await K.C.admin.from("warehouse_materials").select("quantidade_disponivel,valor_unitario").eq("empresa_id", K.C.EMPRESA).eq("codigo", cod).single()).data;
const alertas = async (p) => (await p.locator(".el-alert, .toast, .almox-toast").allInnerTexts().catch(() => [])).join(" | ").replace(/\s+/g, " ").slice(0, 300);
(async () => {
  const n = await K.navegadorDe("andre@acervodemo.com.br", "André"); const p = await n.abrir("Modulos/Almoxarifado/almoxarifado.html"); await espera(p, 8000);
  if (passo === "abas") {
    for (const t of await p.locator("[data-tab]").evaluateAll((b) => b.map((x) => x.dataset.tab))) {
      await p.locator(`[data-tab="${t}"]`).first().click(); await espera(p, 3500);
      const txt = (await p.locator("main").innerText()).replace(/\s+/g, " ");
      console.log(`== ${t}:`, txt.slice(0, 260)); await p.screenshot({ path: path.join(SAIDA, `aba-${t}.png`), fullPage: true });
    }
  }
  if (passo === "entrada") {
    const antes = await saldo("EMB-002-01"); console.log("antes:", antes);
    await p.locator("#entryBtn").click(); await espera(p, 1500);
    await p.locator("#entryMaterial").fill("Fita crepe"); await espera(p, 800);
    const op = p.locator("#entryMaterialList option, #entryMaterialList [data-id], #entryMaterialList li"); console.log("sugestões:", await op.count());
    const valores = await p.locator("#entryMaterialList option").evaluateAll((o) => o.map((x) => x.value));
    const v = valores.find((x) => x.includes("EMB-002-01")); console.log("opção:", v);
    await p.locator("#entryMaterial").fill(v); await p.locator("#entryMaterial").dispatchEvent("change"); await espera(p, 500);
    await p.locator("#entryQty").fill("10"); await p.locator("#entryUnitValue").fill("9.50");
    await p.locator("#entryAddItemBtn").click(); await espera(p, 800);
    console.log("carrinho:", (await p.locator("#entryCartBody").innerText()).replace(/\s+/g, " "));
    await p.locator("#entryReason").selectOption({ label: "Compra avulsa" }).catch(async () => console.log("motivos:", await p.locator("#entryReason option").allInnerTexts()));
    await p.locator("#entryNotes").fill("Compra avulsa no mercado do bairro (teste da conferência).");
    await p.screenshot({ path: path.join(SAIDA, "entrada.png"), fullPage: true });
    await p.locator("#saveEntryBtn").click(); await espera(p, 2500);
    if (await p.locator("#movementPinModal").isVisible().catch(() => false)) { await p.locator("#movementPinInput").fill("2113"); await p.locator("#confirmMovementPinBtn").click(); await espera(p, 3000); }
    console.log("alerta:", await alertas(p)); console.log("depois:", await saldo("EMB-002-01"));
  }
  if (passo === "saida") {
    const antes = await saldo("EMB-002-01"); console.log("antes:", antes);
    await p.locator("#exitBtn").click(); await espera(p, 2000);
    await p.locator("#exitScanCode").fill("EMB-002-01"); await p.locator("#exitScanBtn").click(); await espera(p, 1000);
    console.log("lido:", (await p.locator("#exitScannedMaterial").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200));
    console.log("opções:", (await p.locator("#exitMaterialOptions").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200));
    console.log("carrinho1:", (await p.locator("#exitCartBody").innerText()).replace(/\s+/g, " "));
    const q = p.locator(".exit-cart-qty").first(); await q.fill("999"); await q.dispatchEvent("input"); await q.dispatchEvent("change"); await espera(p, 600); console.log("aviso 999:", await p.locator("#exitWarning").innerText().catch(() => ""), "valor:", await q.inputValue());
    await q.fill("3"); await q.dispatchEvent("input"); await q.dispatchEvent("change");
    console.log("pedidos:", (await p.locator("#exitOp option").evaluateAll((o) => o.map((x) => x.value + "=" + x.textContent))).slice(0, 4));
    const ops = await p.locator("#exitOp option").evaluateAll((o) => o.map((x) => x.value).filter(Boolean)); if (ops[0]) await p.locator("#exitOp").selectOption(ops[0]);
    console.log("carrinho:", (await p.locator("#exitCartBody").innerText()).replace(/\s+/g, " "));
    await p.screenshot({ path: path.join(SAIDA, "saida.png"), fullPage: true });
    await p.locator("#saveExitBtn").click(); await espera(p, 2000);
    console.log("pin visível:", await p.locator("#movementPinModal").isVisible().catch(() => false), (await p.locator("#movementPinModal").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200));
    await p.locator("#movementPinInput").fill("9999"); await p.locator("#confirmMovementPinBtn").click(); await espera(p, 2000); console.log("pin errado:", await p.locator("#movementPinError").innerText().catch(() => ""));
    await p.locator("#movementPinInput").fill("2111"); await p.locator("#confirmMovementPinBtn").click(); await espera(p, 3500);
    console.log("alerta:", await alertas(p)); console.log("depois:", await saldo("EMB-002-01"));
    const m = await K.C.admin.from("warehouse_movements").select("*").eq("empresa_id", K.C.EMPRESA).order("created_at", { ascending: false }).limit(1); console.log("movimento:", JSON.stringify(m.data?.[0]).slice(0, 500));
  }
  if (passo === "separar") {
    await p.locator('[data-tab="toseparate"]').click(); await espera(p, 3000);
    await p.locator("main button", { hasText: "Pedido 50" }).first().click(); await espera(p, 4000);
    const tela = async () => (await p.locator("main").innerText()).replace(/\s+/g, " ");
    const t = await tela(); console.log("aberto:", t.slice(t.indexOf("Retirada") + 8, t.indexOf("Retirada") + 1300));
    await p.screenshot({ path: path.join(SAIDA, "separar-1.png"), fullPage: true });
    const antes = await K.C.admin.from("warehouse_materials").select("codigo,quantidade_disponivel,quantidade_reservada").eq("empresa_id", K.C.EMPRESA).in("codigo", ["TIN-001-01", "TIN-002-01", "TIN-003-01"]); console.log("antes:", JSON.stringify(antes.data));
    await p.locator("button:visible", { hasText: "Manualmente" }).first().click(); await espera(p, 3000);
    const dlg = async () => (await p.locator("dialog[open], [role=dialog]:visible").last().innerText().catch(() => "")).replace(/\s+/g, " ");
    console.log("manual:", (await dlg()).slice(0, 900));
    await p.screenshot({ path: path.join(SAIDA, "separar-2.png"), fullPage: true });
    const campos = p.locator(".mp-root input:visible"); console.log("campos:", await campos.count());
    const alvo = ["13.8", "138"]; for (let i = 0; i < await campos.count(); i++) { await campos.nth(i).fill(alvo[i] || "1"); await campos.nth(i).dispatchEvent("input"); await campos.nth(i).dispatchEvent("change"); await espera(p, 300); }
    console.log("depois de preencher:", (await p.locator("main").innerText()).replace(/\s+/g, " ").match(/\d+%[^A-Z]*/)?.[0]);
    const fin = p.locator("[data-mp-finalizar]"); console.log("botão:", await fin.innerText(), await fin.isEnabled());
    await fin.click(); await espera(p, 2500); const c = p.locator(".el-alert-confirm button").last(); if (await c.count()) await c.click(); await espera(p, 4000);
    console.log("alerta:", await alertas(p));
    await p.screenshot({ path: path.join(SAIDA, "separar-3.png"), fullPage: true });
    const depois = await K.C.admin.from("warehouse_materials").select("codigo,quantidade_disponivel,quantidade_reservada").eq("empresa_id", K.C.EMPRESA).in("codigo", ["TIN-001-01", "CON-001-01"]); console.log("depois:", JSON.stringify(depois.data));
  }
  if (passo === "retirada") {
    const antes = await saldo("FRM-002-01"); console.log("antes:", antes);
    await p.locator("#withdrawalBtn").click(); await espera(p, 2500);
    console.log("tela:", (await p.locator("#withdrawalsWorkspaceTab").innerText()).replace(/\s+/g, " ").slice(0, 400));
    await p.locator("#loanRetiradoPorTrigger").click(); await espera(p, 600); await p.locator("#loanRetiradoPorSearch").fill("Lucas"); await espera(p, 600);
    await p.locator("#loanRetiradoPorOptions button, #loanRetiradoPorOptions [role=option], #loanRetiradoPorOptions li").first().click(); await espera(p, 600);
    console.log("pessoa:", await p.locator("#loanRetiradoPorName").innerText(), "|", await p.locator("#loanSectorName").innerText().catch(() => ""));
    const val = (await p.locator("#referenceMaterialDatalist option").evaluateAll((o) => o.map((x) => x.value))).find((v) => /Parafusadeira/i.test(v)); console.log("opção:", val);
    const mi = p.locator(".loan-item-material-input").first(); await mi.fill(val); await mi.dispatchEvent("input"); await mi.dispatchEvent("change"); await espera(p, 500);
    await p.locator("#loanExpectedReturn").fill("2026-12-28").catch(async () => { await p.locator("#loanExpectedReturn").fill("28/12/2026"); });
    await p.locator("#loanNotes").fill("Montagem de prateleiras na marcenaria (teste).");
    console.log("salvar habilitado:", await p.locator("#saveLoanBtn").isEnabled());
    await p.screenshot({ path: path.join(SAIDA, "retirada-1.png"), fullPage: true });
    await p.locator("#saveLoanBtn").click(); await espera(p, 2000);
    if (await p.locator("#movementPinModal").isVisible().catch(() => false)) { await p.locator("#movementPinInput").fill("2116"); await p.locator("#confirmMovementPinBtn").click(); await espera(p, 3500); }
    console.log("alerta:", await alertas(p)); console.log("depois:", await saldo("FRM-002-01"));
    const l = await K.C.admin.from("warehouse_loans").select("*").eq("empresa_id", K.C.EMPRESA).order("created_at", { ascending: false }).limit(1); console.log("retirada:", JSON.stringify(l.data?.[0]).slice(0, 400));
    console.log("lista:", (await p.locator("#loanItemsTableBody").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 400));
    await p.screenshot({ path: path.join(SAIDA, "retirada-2.png"), fullPage: true });
  }
  if (passo === "devolver") {
    await p.locator("#withdrawalBtn").click(); await espera(p, 2500);
    const linha = p.locator("#loanItemsTableBody tr", { hasText: "Montagem de prateleiras" }).first();
    await linha.locator("button", { hasText: "Devolver" }).click(); await espera(p, 1500);
    console.log("janela:", (await p.locator("dialog[open], .tw-modal:visible, [role=dialog]:visible").last().innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 400));
    await p.screenshot({ path: path.join(SAIDA, "devolver-1.png"), fullPage: true });
    const ok = p.locator("dialog[open] button, [role=dialog]:visible button", { hasText: /Confirmar|Devolver|Registrar/ }).last(); if (await ok.count()) { await ok.click(); await espera(p, 2000); }
    if (await p.locator("#movementPinModal").isVisible().catch(() => false)) { await p.locator("#movementPinInput").fill("2116"); await p.locator("#confirmMovementPinBtn").click(); await espera(p, 3000); }
    console.log("alerta:", await alertas(p)); console.log("depois:", await saldo("FRM-002-01"));
    console.log("lista:", (await p.locator("#loanItemsTableBody").innerText()).replace(/\s+/g, " ").slice(0, 200));
  }
  if (passo === "contagem") {
    await p.locator('[data-tab="count"]').click(); await espera(p, 3500);
    const mats = (await K.C.admin.from("warehouse_materials").select("id,codigo,quantidade_disponivel").eq("empresa_id", K.C.EMPRESA)).data;
    const linhas = p.locator(".blind-count-row"); const total = await linhas.count(); console.log("para contar:", total);
    if (total) for (let i = 0; i < total; i++) { const l = linhas.nth(i); const id = await l.getAttribute("data-material-id"); const m = mats.find((x) => x.id === id);
      const v = m.codigo === "LIM-001-01" ? Number(m.quantidade_disponivel) - 2 : Number(m.quantidade_disponivel);
      const inp = l.locator(".count-qty-input"); await inp.fill(String(v)); await inp.dispatchEvent("input"); }
    await p.screenshot({ path: path.join(SAIDA, "contagem-1.png"), fullPage: true });
    if (total) { await p.locator("#saveCountBtn").click(); await espera(p, 2500); }
    if (await p.locator("#movementPinModal").isVisible().catch(() => false)) { await p.locator("#movementPinInput").fill("2113"); await p.locator("#confirmMovementPinBtn").click(); await espera(p, 3000); }
    const c = p.locator(".el-alert-confirm button").last(); if (await c.count()) { await c.click(); await espera(p, 3000); }
    console.log("alerta:", await alertas(p));
    const txt = (await p.locator("#countTab, [data-tab-panel=count], main").first().innerText()).replace(/\s+/g, " "); console.log("depois:", txt.slice(txt.indexOf("Retirada") + 8, txt.indexOf("Retirada") + 900));
    const j = p.locator("[data-count-justification]").first(); console.log("justificar:", await j.count());
    for (let k = 0; k < 4 && (await p.locator("[data-count-justification]").count()); k++) { await p.locator("[data-count-justification]").first().selectOption({ index: k % 2 ? 3 : 1 }); await p.locator("[data-count-justify]").first().click(); await espera(p, 3000); console.log("alerta j:", await alertas(p)); const cc = p.locator(".el-alert-confirm button").last(); if (await cc.count()) { await cc.click(); await espera(p, 2000); } }
    const con = p.locator("[data-count-conclude]"); console.log("concluir:", await con.isEnabled(), await con.getAttribute("title"));
    await p.screenshot({ path: path.join(SAIDA, "contagem-2.png"), fullPage: true });
    const cs = await K.C.admin.from("warehouse_counts").select("*").eq("empresa_id", K.C.EMPRESA).order("created_at", { ascending: false }).limit(2); console.log("contagens:", JSON.stringify(cs.data).slice(0, 600));
  }
  if (passo === "aprovar") {
    await p.locator('[data-tab="count"]').click(); await espera(p, 3500);
    await p.locator('[data-count-result-tab="aprovacao"]').click().catch(() => {}); await espera(p, 800);
    const painel = p.locator('[data-count-result-panel="aprovacao"]'); console.log("aguardando:", (await painel.innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 500));
    const bts = await painel.locator("[data-count-review]").evaluateAll((b) => b.map((x) => x.dataset.countReview + ":" + x.textContent.trim())); console.log("botões:", bts);
    const notas = painel.locator("[data-count-review-note]"); for (let i = 0; i < await notas.count(); i++) await notas.nth(i).fill("Conferido pessoalmente no almoxarifado.");
    const aprov = painel.locator("[data-count-review]", { hasText: /Aprovar/ }); const n0 = await aprov.count();
    for (let i = 0; i < n0; i++) { await painel.locator("[data-count-review]", { hasText: /Aprovar/ }).first().click(); await espera(p, 2500); const c = p.locator(".el-alert-confirm button").last(); if (await c.count()) { await c.click(); await espera(p, 2500); } console.log("alerta:", await alertas(p)); }
    console.log("saldos:", JSON.stringify((await K.C.admin.from("warehouse_materials").select("codigo,quantidade_disponivel").eq("empresa_id", K.C.EMPRESA).in("codigo", ["TIN-001-01", "CON-001-01"])).data));
    const con = p.locator("[data-count-conclude]"); console.log("concluir:", await con.isEnabled());
    if (await con.isEnabled() && process.env.CONCLUIR) { await con.click(); await espera(p, 2500); const c = p.locator("button", { hasText: "Concluir e gerar relatório" }); if (await c.count()) { await c.click(); await espera(p, 4000); } console.log("alerta concluir:", await alertas(p)); }
    await p.screenshot({ path: path.join(SAIDA, "contagem-3.png"), fullPage: true });
    console.log("ciclo:", JSON.stringify((await K.C.admin.from("warehouse_count_cycles").select("*").eq("empresa_id", K.C.EMPRESA).order("created_at", { ascending: false }).limit(1)).data).slice(0, 300));
  }
  if (passo === "epi") {
    await p.locator('[data-tab="epi"]').click(); await espera(p, 3500);
    console.log("epi:", (await p.locator("#tab-epi, [data-tab-panel=epi], main").first().innerText()).replace(/\s+/g, " ").slice(0, 700));
    await p.screenshot({ path: path.join(SAIDA, "epi-1.png"), fullPage: true });
    const antes = await saldo("EPI-002-01"); console.log("bota antes:", antes);
    await p.locator("#exitBtn").click(); await espera(p, 2000);
    await p.locator("#exitScanCode").fill("EPI-002-01"); await p.locator("#exitScanBtn").click(); await espera(p, 1000);
    console.log("carrinho:", (await p.locator("#exitCartBody").innerText()).replace(/\s+/g, " "));
    await p.locator("#exitPurpose").selectOption("setor"); await espera(p, 400); console.log("campo pedido visível:", await p.locator("#exitOpField").isVisible());
    await p.locator("#saveExitBtn").click(); await espera(p, 2000);
    console.log("pin?", await p.locator("#movementPinModal").isVisible().catch(() => false), "| alerta:", await alertas(p));
    if (await p.locator("#movementPinModal").isVisible().catch(() => false)) { await p.locator("#movementPinInput").fill("2108"); await p.locator("#confirmMovementPinBtn").click(); await espera(p, 3500); }
    console.log("alerta2:", await alertas(p)); console.log("bota depois:", await saldo("EPI-002-01"));
    const e = await K.C.admin.from("rh_epi_entregas").select("*").eq("empresa_id", K.C.EMPRESA).order("created_at", { ascending: false }).limit(1); console.log("entrega:", JSON.stringify(e.data?.[0]).slice(0, 400));
    await p.locator("#exitModal [data-close], #exitModal .modal-close, #exitModal button[aria-label=Fechar]").first().click().catch(() => {});
  }
  console.log("falhas:", JSON.stringify(n.falhas).slice(0, 800)); await n.browser.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
