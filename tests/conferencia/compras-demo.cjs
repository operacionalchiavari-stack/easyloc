// Conferência geral, Etapa 2 · Compras na demonstração. Uso: node tests/conferencia/compras-demo.cjs <passo>
// solicitar: Camila conversa com a Carla e registra a solicitação (fita crepe para as capas)
const K = require("./kit.cjs"); const fs = require("fs"); const path = require("path");
const SAIDA = path.join(K.C.raiz, "outputs", "conferencia", "compras"); fs.mkdirSync(SAIDA, { recursive: true });
const ESTADO = path.join(K.C.raiz, ".tmp", "conf-compras.json");
const est = fs.existsSync(ESTADO) ? JSON.parse(fs.readFileSync(ESTADO, "utf8")) : {}; const salvar = () => fs.writeFileSync(ESTADO, JSON.stringify(est, null, 1));
const espera = (p, ms) => p.waitForTimeout(ms);
const passo = process.argv[2];
const RESPOSTAS = [
  [/pra que|para que|vai usar|uso/i, "É para fechar as capas de proteção dos sofás e poltronas na triagem antes de carregar o caminhão."],
  [/por que|precisa comprar|falta|acabou/i, "A fita larga acabou e sem ela as capas abrem no transporte e os estofados chegam sujos."],
  [/como.*(hoje|faz)|atual|almoxarifado|estoque|outro setor/i, "Hoje estamos usando fita fina, que não segura. Já procurei no almoxarifado e não tem mais nenhum rolo."],
  [/foto/i, "Não tenho foto agora, é só fita crepe comum, o rolo antigo acabou."],
  [/qual|exat|medida|modelo|tamanho|largura|quantidade|quant/i, "Fita crepe de 48 mm por 50 metros, 20 rolos."],
  [/quando|prazo|data|até|pressa/i, "Até dia 05/01/2027, por causa dos eventos do começo de janeiro."],
  [/pedido|evento/i, "Não é para um pedido específico, é uso geral da triagem."],
  [/similar|marca|fornecedor|link/i, "Aceito similar, qualquer marca boa serve."],
];
(async () => {
  if (passo === "solicitar") {
    const n = await K.navegadorDe("camila@acervodemo.com.br", "Camila"); const p = await n.abrir("Modulos/Geral/SolicitacoesCompra/solicitacoes.html"); await espera(p, 6000);
    const rec = p.locator('[data-as="recomecar"]'); if (await rec.isVisible().catch(() => false)) { await rec.click(); await espera(p, 1000); const c = p.locator(".el-alert-confirm button").last(); if (await c.count()) await c.click(); await espera(p, 1000); }
    const caixa = p.locator(".as-campo textarea");
    const falar = async (t) => { console.log("CAMILA:", t); await caixa.fill(t); await p.keyboard.press("Enter");
      for (let i = 0; i < 60; i++) { await espera(p, 1000); const busy = await p.locator(".as-digitando, .as-msg.digitando, [data-as-digitando]").count(); const ap = await p.locator('[data-as="aprovar"]').count(); if (!busy && i > 3) break; if (ap) break; } };
    await falar("Preciso comprar fita crepe larga para a triagem.");
    const usadas = new Set();
    for (let volta = 0; volta < 10; volta++) {
      if (await p.locator('[data-as="aprovar"]').count()) break;
      const msgs = await p.locator(".as-msg, .as-msgs > *").allInnerTexts(); const ult = (msgs[msgs.length - 1] || "").trim();
      console.log("CARLA:", ult.replace(/\s+/g, " ").slice(0, 300));
      const r = RESPOSTAS.find(([re], i) => re.test(ult) && !usadas.has(i)); const i = RESPOSTAS.indexOf(r);
      if (r) { usadas.add(i); await falar(r[1]); } else { await falar("Pode seguir, as informações são essas."); }
    }
    await p.screenshot({ path: path.join(SAIDA, "01-resumo-carla.png") });
    const resumo = await p.locator(".as-msgs").innerText(); console.log("--- resumo ---\n" + resumo.split("\n").slice(-25).join("\n"));
    if (await p.locator('[data-as="aprovar"]').count()) { await p.locator('[data-as="aprovar"]').last().click(); await espera(p, 5000); }
    console.log("depois de aprovar:", (await p.locator(".as-msgs").innerText()).split("\n").slice(-4).join(" | "));
    const s = await K.C.admin.from("compras_registros").select("id,descricao_item,quantidade,unidade,status,justificativa,motivo,data_necessidade").eq("empresa_id", K.C.EMPRESA).ilike("descricao_item", "%fita%crepe%").order("created_at", { ascending: false }).limit(1);
    console.log("no banco:", JSON.stringify(s.data)); if (s.data?.[0]) { est.solicitacao = s.data[0].id; salvar(); }
    console.log("falhas:", n.falhas); await n.browser.close();
  }
  if (passo === "cotar") {
    const n = await K.navegadorDe("vanessa@acervodemo.com.br", "Vanessa"); const p = await n.abrir("Modulos/Estoque/Compras/compras.html"); await espera(p, 7000);
    await p.locator('[data-pv-tab="needs-avulsa"]').click(); await espera(p, 1500);
    // cancelar a repetida
    const bt = p.locator(`[data-cancel-need="${est.duplicada}"]`);
    console.log("botão cancelar da repetida:", await bt.count());
    if (await bt.count()) { await bt.click(); await espera(p, 500); await p.locator(".ecs-card textarea").fill("abc"); await p.locator(".ecs-ok").click(); await espera(p, 800);
      console.log("motivo curto:", await p.locator(".ecs-erro").innerText());
      await p.locator(".ecs-card textarea").fill("Solicitação repetida: a mesma fita crepe já está na #31."); await p.locator(".ecs-ok").click(); await espera(p, 4000); }
    const c = await K.C.admin.from("compras_registros").select("status,dados").eq("id", est.duplicada).single(); console.log("repetida:", c.data.status, JSON.stringify(c.data.dados.cancelamento));
    await p.screenshot({ path: path.join(SAIDA, "02-solicitacoes.png") });
    const linha = p.locator(`tr[data-need-id="${est.solicitacao}"]`); console.log("linha #31:", await linha.count());
    await linha.locator("td").nth(2).click(); await espera(p, 600);
    await p.locator("#quoteSelectedBtn").click(); await p.waitForTimeout(6000);
    console.log("url:", p.url());
    const dlg = p.locator("#quoteBuilderDialog"); console.log("builder visível:", await dlg.isVisible().catch(() => false));
    console.log("itens:", (await p.locator("#quoteBuilderItems").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300));
    await p.locator("#quoteSupplierSearch").click(); await espera(p, 600);
    const ops = p.locator("[data-supplier-option]"); console.log("fornecedores:", await ops.count(), (await ops.allInnerTexts()).slice(0, 6));
    for (let i = 0; i < 2 && (await ops.count()); i++) { await p.locator("#quoteSupplierSearch").click(); await espera(p, 300); await p.locator("[data-supplier-option]").first().click(); await espera(p, 400); }
    await p.locator("#quoteObservations").fill("Fita crepe 48 mm x 50 m, aceita similar.");
    await p.screenshot({ path: path.join(SAIDA, "03-nova-cotacao.png"), fullPage: true });
    p.on("popup", (pp) => pp.close().catch(() => {}));
    await p.locator("#quoteBuilderSubmit").click(); await p.waitForTimeout(8000);
    console.log("depois:", p.url());
    const q = await K.C.admin.from("compras_registros").select("id,numero,status,dados").eq("empresa_id", K.C.EMPRESA).eq("tipo", "cotacao").order("created_at", { ascending: false }).limit(1);
    console.log("cotação:", q.data?.[0]?.numero, q.data?.[0]?.status, Object.keys(q.data?.[0]?.dados || {}).join(","));
    if (q.data?.[0]) { est.cotacao = q.data[0].id; salvar(); }
    await p.screenshot({ path: path.join(SAIDA, "04-cotacao.png"), fullPage: true });
    console.log("falhas:", n.falhas); await n.browser.close();
  }
  if (passo === "propostas") {
    const n = await K.navegadorDe("vanessa@acervodemo.com.br", "Vanessa"); const p = await n.abrir("Modulos/Estoque/Compras/cotacao.html?cotacao=" + est.cotacao); await espera(p, 7000);
    p.on("download", (d) => d.cancel().catch(() => {})); p.on("popup", (pp) => pp.close().catch(() => {}));
    const tabs = p.locator("[data-select-supplier]"); console.log("fornecedores:", await tabs.count());
    const precos = [[6.9, 25, "28 dd", "2026-12-30"], [7.4, 0, "à vista", "2026-12-29"]];
    for (let i = 0; i < Math.min(2, await tabs.count()); i++) {
      await tabs.nth(i).click(); await espera(p, 800);
      const [vu, frete, cond, ent] = precos[i];
      const v = p.locator("[data-item-valor]").first();
      // sem valor: deve recusar
      if (i === 0) { await p.locator("#proposalsSaveBtn").click(); await espera(p, 1200); console.log("sem valor:", (await p.locator(".el-alert, .toast, [role=alert]").allInnerTexts()).join(" | ").slice(0, 160)); const f = p.locator(".el-alert button").first(); if (await f.count()) await f.click(); }
      await v.fill(String(vu)); await v.dispatchEvent("input");
      await p.locator("#proposalFrete").fill(String(frete)); await p.locator("#proposalFrete").dispatchEvent("input");
      await p.locator("#proposalCondicao").fill(cond); await p.locator("#proposalEntrega").fill(ent); await p.locator("#proposalEntrega").dispatchEvent("input");
      console.log("total:", await p.locator("#proposalsFooterTotal").innerText(), await p.locator("#proposalsFooterPcp").innerText());
      await p.locator("#proposalsSaveBtn").click(); await espera(p, 3500);
      const f = p.locator(".el-alert button").first(); if (await f.count()) await f.click();
    }
    console.log("respostas:", await p.locator("#proposalsResponseCount").innerText());
    await p.locator('#proposalsModeTabs [data-mode="compare"]').click(); await espera(p, 1200);
    console.log("comparativo:", (await p.locator("#proposalsCompareBody").innerText()).replace(/\s+/g, " ").slice(0, 500));
    await p.screenshot({ path: path.join(SAIDA, "05-comparativo.png"), fullPage: true });
    await p.locator("#proposalsGenerateBtn").click(); await espera(p, 3000);
    // revisão do plano de contas (se aparecer)
    for (let k = 0; k < 3; k++) { const d = p.locator("dialog[open]"); if (!(await d.count())) break; console.log("janela:", (await d.innerText()).replace(/\s+/g, " ").slice(0, 200)); await d.locator("button[type=submit], .btn-primary").last().click(); await espera(p, 3000); }
    await espera(p, 5000); console.log("url:", p.url());
    const o = await K.C.admin.from("compras_registros").select("id,numero,status,dados").eq("empresa_id", K.C.EMPRESA).eq("tipo", "pedido").order("created_at", { ascending: false }).limit(1);
    const d0 = o.data?.[0]; console.log("pedido:", d0?.numero, d0?.status, d0?.dados?.fornecedor_nome, d0?.dados?.valor_total);
    if (d0) { est.pedido = d0.id; salvar(); }
    await p.screenshot({ path: path.join(SAIDA, "06-pedido.png"), fullPage: true });
    console.log("falhas:", n.falhas); await n.browser.close();
  }
  if (passo === "pagar") {
    const n = await K.navegadorDe("vanessa@acervodemo.com.br", "Vanessa"); const p = await n.abrir("Modulos/Estoque/Compras/pedido-compra.html?pedido=" + est.pedido); await espera(p, 7000);
    p.on("download", (d) => d.cancel().catch(() => {}));
    const pn = p.locator("[data-payment]"); console.log("bloco pagamento:", await pn.count());
    console.log((await pn.innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300));
    await pn.locator('[data-payment-field="forma"]').selectOption({ index: 0 }).catch(() => {});
    console.log("formas:", await pn.locator('[data-payment-field="forma"] option').allInnerTexts());
    const boleto = (await pn.locator('[data-payment-field="forma"] option').evaluateAll((os) => os.map((o) => o.value))).find((v) => /boleto/i.test(v)); if (boleto) { await p.locator('[data-payment] [data-payment-field="forma"]').selectOption(boleto); await espera(p, 600); }
    if (await p.locator('[data-payment] [data-payment-field="n"]').count()) { await p.locator('[data-payment] [data-payment-field="n"]').fill("2"); await p.locator("[data-payment] [data-payment-split]").click(); await espera(p, 800); }
    console.log("parcelas:", (await p.locator("[data-payment] [data-payment-row]").allInnerTexts()).length, await p.locator("[data-payment] [data-payment-sum]").innerText());
    await p.screenshot({ path: path.join(SAIDA, "07-pagamento.png"), fullPage: true });
    await p.locator("#orderDetailSaveBtn").click(); await espera(p, 5000);
    console.log("alerta:", (await p.locator(".el-alert").allInnerTexts()).join(" | ").replace(/\s+/g, " ").slice(0, 200));
    const f = await K.C.admin.from("fin_pagar").select("id,valor,vencimento,status,origem,documento,forma_pagamento,competencia").eq("empresa_id", K.C.EMPRESA).eq("origem_id", est.pedido);
    console.log("contas a pagar:", JSON.stringify(f.data)); est.contas = (f.data || []).map((x) => x.id); salvar();
    console.log("falhas:", n.falhas); await n.browser.close();
  }
  if (passo === "receber") {
    const n = await K.navegadorDe("andre@acervodemo.com.br", "André"); const p = await n.abrir("Modulos/Almoxarifado/almoxarifado.html?aba=recebimento"); await espera(p, 8000);
    const tab = p.locator("#tab-recebimento"); console.log("aba:", (await tab.innerText().catch(() => "(sem aba)")).replace(/\s+/g, " ").slice(0, 600));
    await p.locator("#tab-recebimento tr", { hasText: "PC-000003" }).first().click(); await espera(p, 1200);
    console.log("escolha:", (await p.locator(".receb-escolha").innerText().catch(() => "-")).replace(/\s+/g, " "));
    const continuar = p.locator(".receb-escolha [data-receb-abrir]");
    if (await continuar.count()) { await continuar.click(); await espera(p, 4000); }
    else { await p.locator(".receb-escolha [data-receb-manual]").click(); await espera(p, 1500);
      await p.locator("#recebManualDialog [name=numero]").fill("4521"); await p.locator("#recebManualDialog [type=submit]").click(); await espera(p, 5000); }
    if (process.env.SO_CONCLUIR) { await tab.locator("[data-receb-concluir]").click(); await espera(p, 1500); const c = p.locator(".el-alert-confirm button").last(); if (await c.count()) await c.click(); await espera(p, 6000); console.log("alerta:", (await p.locator(".el-alert").allInnerTexts()).join(" | ").replace(/\s+/g, " ").slice(0, 300)); await p.screenshot({ path: path.join(SAIDA, "11-concluido.png"), fullPage: true }); }
    else {
    const etapa = async () => (await tab.innerText()).replace(/\s+/g, " ").slice(0, 500);
    console.log("alerta3:", (await p.locator(".el-alert").allInnerTexts()).join(" | ").replace(/\s+/g, " ").slice(0, 300)); await p.screenshot({ path: path.join(SAIDA, "08a.png"), fullPage: true }); console.log("etapa 3:", await etapa());
    const qt = tab.locator('[data-campo="quantidade_recebida"]').first(); const av = tab.locator('[data-campo="quantidade_avariada"]').first();
    await qt.fill("20"); await qt.dispatchEvent("change"); await av.fill("2"); await av.dispatchEvent("change"); await espera(p, 800);
    await p.screenshot({ path: path.join(SAIDA, "08-conferir.png"), fullPage: true });
    await tab.locator('[data-receb-ir="4"]').click(); await espera(p, 3000);
    console.log("etapa 4:", await etapa());
    await tab.locator('[data-campo="divergencia_descricao"]').first().fill("2 rolos chegaram amassados e com a fita colada, não dá para usar.");
    await tab.locator('[data-campo="divergencia_descricao"]').first().dispatchEvent("change");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    if (await tab.locator("[data-foto-add]").count()) { await tab.locator("[data-foto-add]").first().setInputFiles({ name: "avaria.png", mimeType: "image/png", buffer: png }); await espera(p, 1500); }
    await p.screenshot({ path: path.join(SAIDA, "09-divergencia.png"), fullPage: true });
    await tab.locator('[data-receb-ir="5"]').click(); await espera(p, 3000);
    console.log("etapa 5:", await etapa());
    await p.screenshot({ path: path.join(SAIDA, "10-revisar.png"), fullPage: true });
    await tab.locator("[data-receb-concluir]").click(); await espera(p, 1500);
    const c = p.locator(".el-alert-confirm button").last(); if (await c.count()) await c.click(); await espera(p, 6000);
    console.log("alerta:", (await p.locator(".el-alert").allInnerTexts()).join(" | ").replace(/\s+/g, " ").slice(0, 300));
    }
    const r = await K.C.admin.from("almox_recebimentos").select("id,numero,etapa,status").eq("empresa_id", K.C.EMPRESA).order("created_at", { ascending: false }).limit(1); console.log("recebimento:", JSON.stringify(r.data));
    const pc = await K.C.admin.from("compras_registros").select("status,dados").eq("id", est.pedido).single(); console.log("pedido:", pc.data.status, pc.data.dados.percentual_recebido);
    const dr = await K.C.admin.from("compras_registros").select("id,numero,status").eq("empresa_id", K.C.EMPRESA).eq("tipo", "rnc").order("created_at", { ascending: false }).limit(1); console.log("divergência:", JSON.stringify(dr.data)); if (dr.data?.[0]) { est.rnc = dr.data[0].id; salvar(); }
    console.log("falhas:", n.falhas); await n.browser.close();
  }
  if (passo === "divergencia") {
    const n = await K.navegadorDe("vanessa@acervodemo.com.br", "Vanessa"); const p = await n.abrir("Modulos/Estoque/Compras/divergencia.html?rnc=" + est.rnc); await espera(p, 7000);
    const corpo = p.locator("#divergenciaConteudo"); console.log("tela:", (await corpo.innerText()).replace(/\s+/g, " ").slice(0, 700));
    await p.screenshot({ path: path.join(SAIDA, "12-divergencia.png"), fullPage: true });
    const ops = await p.locator("[name=decisao]").evaluateAll((rs) => rs.map((r) => r.closest("label")?.innerText.replace(/\s+/g, " ")));
    console.log("decisões:", ops);
    const i = ops.findIndex((t) => /abat/i.test(t || "")); await p.locator("[name=decisao]").nth(i < 0 ? 0 : i).check(); await espera(p, 500);
    if (await p.locator("[name=valor]").isVisible().catch(() => false)) await p.locator("[name=valor]").fill("13.80");
    await p.locator("[name=obs]").fill("Fornecedor abate os 2 rolos amassados (2 x R$ 6,90) na próxima cobrança.");
    await p.locator("#divergenciaConteudo [type=submit]").click(); await espera(p, 5000);
    console.log("alerta:", (await p.locator(".el-alert").allInnerTexts()).join(" | ").replace(/\s+/g, " ").slice(0, 300));
    const r = await K.C.admin.from("compras_registros").select("status,dados").eq("id", est.rnc).single(); console.log("divergência:", r.data.status, r.data.dados.decisao, r.data.dados.valor_decisao);
    const cr = await K.C.admin.from("compras_creditos").select("*").eq("empresa_id", K.C.EMPRESA).order("created_at", { ascending: false }).limit(1); console.log("crédito:", JSON.stringify(cr.data));
    await p.screenshot({ path: path.join(SAIDA, "13-decidida.png"), fullPage: true });
    console.log("falhas:", n.falhas); await n.browser.close();
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
