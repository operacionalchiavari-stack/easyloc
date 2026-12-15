// RUN_IMPORTAR_LIVE=1 PDF="C:/…/Pedido.pdf" node tests/importar-pedidos-live.cjs
// Fluxo inteiro no banco real com usuário temporário: envia o PDF, a Helena lê, confere, dá o OK, reabre o pedido e apaga tudo.
if (!process.env.RUN_IMPORTAR_LIVE) { console.log("pulado (RUN_IMPORTAR_LIVE=1 PDF=…)"); process.exit(0); }
require("dotenv").config({ quiet: true });
const { createClient } = require("@supabase/supabase-js"), { chromium } = require("playwright"), express = require("express"), assert = require("assert"), crypto = require("crypto");
const E = "bb1260f0-99cd-4d17-ab9b-23c299b4c50b", FOTOS = process.env.FOTOS || "outputs/importar-pedidos", url = process.env.SUPABASE_URL;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const ck = (r) => { if (r.error) throw Error(r.error.message || JSON.stringify(r.error)); return r.data; };
(async () => {
  const senha = "T-" + crypto.randomUUID() + "!"; let u, br, srv, pedidoId, localId, codigosAntes;
  require("fs").mkdirSync(FOTOS, { recursive: true });
  try {
    codigosAntes = new Set(ck(await admin.from("pedido_importacao_codigos").select("codigo").eq("empresa_id", E)).map((x) => x.codigo));
    u = ck(await admin.auth.admin.createUser({ email: "imp-" + crypto.randomUUID().slice(0, 8) + "@example.invalid", password: senha, email_confirm: true })).user;
    ck(await admin.from("usuarios").insert({ id: u.id, empresa_id: E, nome: "Teste Importador" }));
    ck(await admin.from("usuarios_empresas").insert({ user_id: u.id, empresa_id: E, role: "admin" }));
    localId = ck(await admin.from("locais_empresas").insert({ empresa_id: E, nome_razao: "Local Temporário ZZ", endereco: "Rua Teste, 1", tipo_pessoa: "PJ", cpf_cnpj: "", telefone: "", email: "", numero_endereco: "1", ponto_referencia: "" }).select("id").single()).id;
    const app = express(); app.use(express.static(".")); srv = app.listen(5612); br = await chromium.launch({ channel: "msedge" });
    const ctx = await br.newContext({ viewport: { width: 1600, height: 950 } }), pg = await ctx.newPage(), erros = [];
    pg.on("pageerror", (e) => erros.push(e.message)); pg.on("dialog", (d) => d.accept());
    const base = "http://localhost:5612/Modulos/Comercial/Pedidos/";
    await pg.goto(base + "importar-pedidos.html"); await pg.waitForFunction(() => window.supabaseClient);
    await pg.evaluate(async ({ e, s, E }) => { const r = await supabaseClient.auth.signInWithPassword({ email: e, password: s }); if (r.error) throw r.error; sessionStorage.login_ok = "true"; sessionStorage.empresa_id = E; sessionStorage.usuario_nome = "Teste"; }, { e: u.email, s: senha, E });
    await pg.goto(base + "CentralPedidos.html"); await pg.locator("#btnHelenaImportar").waitFor(); await pg.waitForTimeout(2500); await pg.screenshot({ path: FOTOS + "/0-central.png" });
    await pg.click("#btnHelenaImportar"); await pg.waitForURL(/importar-pedidos/); await pg.locator(".ip-abas button").first().waitFor();
    await pg.setInputFiles("#ipArquivos", process.env.PDF); await pg.getByText("A Helena está lendo").waitFor({ timeout: 30000 });
    await pg.locator("[data-conferir]").first().waitFor({ timeout: 180000 }); await pg.screenshot({ path: FOTOS + "/1-fila.png" });
    console.log("ok 1 enviado e lido");
    const imp = () => admin.from("pedido_importacoes").select("*").eq("enviado_por", u.id).single().then(ck);
    const lido = await imp(); assert.equal(lido.status, "conferir"); assert.equal(ck(await admin.from("separacoes_pedidos").select("id").contains("observacoes", { importacao: { id: lido.id } })).length, 0);
    await pg.locator(`[data-conferir="${lido.id}"]`).click(); await pg.locator("#ipOk").waitFor(); await pg.waitForTimeout(6000);
    assert(await pg.locator("#ipOk").isDisabled()); await pg.screenshot({ path: FOTOS + "/2-conferir.png" });
    console.log("ok 2 abre com o OK travado:", await pg.locator("#ipPend").textContent());
    await pg.locator('[data-picar="local"]').click(); await pg.fill("[data-busca]", "temporario zz"); await pg.locator(".ip-res button").first().click();
    if (await pg.locator('[data-vincular="cliente"]').count()) await pg.locator('[data-vincular="cliente"]').first().click();
    if (await pg.locator('[data-picar="cliente"]', { hasText: "Escolher" }).count()) { await pg.click('[data-picar="cliente"]'); await pg.fill("[data-busca]", process.env.CLIENTE || "a"); await pg.locator(".ip-res button").first().click(); }
    await pg.selectOption('[data-c="status"]', process.env.STATUS || "orcamento"); if (process.env.STATUS === "pre_reserva") await pg.fill(`[data-c="pre_reserva_ate"]`, new Date(Date.now() + 2592e6).toISOString().slice(0, 10));
    while (await pg.locator("[data-alerta]").count()) await pg.locator("[data-alerta]").first().click();
    let duvidas = 0, semItem = 0;
    while (await pg.locator("[data-item-certo]").count()) { duvidas++; await pg.locator("[data-item-certo]").first().click(); }
    while (await pg.locator("[data-servico]").count()) { semItem++; await pg.locator("[data-servico]").first().click(); }
    await pg.locator('[data-sec="itens"]').scrollIntoViewIfNeeded(); await pg.screenshot({ path: FOTOS + "/3-itens.png" });
    await pg.fill('[data-c="hora_entrega"]', "08:00"); await pg.fill('[data-c="hora_coleta"]', "09:00");
    for (let n = 0; n < await pg.locator('[data-sv="data"]').count(); n++) { await pg.locator('[data-sv="data"]').nth(n).fill(lido.leitura.data_entrega || lido.leitura.entrega.data); await pg.locator('[data-sv="hora"]').nth(n).fill("14:00"); }
    if (await pg.locator(".ip-serv").count()) { await pg.locator(".ip-serv").last().scrollIntoViewIfNeeded(); await pg.waitForTimeout(400); await pg.screenshot({ path: FOTOS + "/3b-servicos.png" }); }
    for (const s of ["dados", "itens", "valores"]) await pg.check(`[data-conferi="${s}"]`);
    await pg.screenshot({ path: FOTOS + "/4-valores.png" });
    assert(await pg.locator("#ipOk").isEnabled(), await pg.locator("#ipPend").textContent());
    // mexer numa seção conferida pede nova conferência; e o rascunho sobrevive a recarregar
    const q = pg.locator("[data-q]").first(), v = await q.inputValue(); await q.fill("99"); await q.blur(); assert(await pg.locator("#ipOk").isDisabled());
    await q.fill(v); await q.blur(); await pg.check('[data-conferi="itens"]'); await pg.waitForTimeout(2500);
    await pg.reload(); await pg.locator(`[data-conferir="${lido.id}"]`).click(); await pg.locator("#ipOk").waitFor(); assert(await pg.locator("#ipOk").isEnabled());
    console.log("ok 3 conferência, trava ao mexer e rascunho; dúvidas", duvidas, "sem item", semItem);
    pg.on("response", async (r) => { if (/pedido_importacao_confirmar/.test(r.url())) console.log("confirmar:", r.status(), r.status() > 299 ? JSON.parse(await r.text()).message : ""); });
    await pg.click("#ipOk"); await pg.waitForFunction(() => /criado\. Conferido por/.test(document.body.innerText), null, { timeout: 30000 }).catch(async (e) => { await pg.screenshot({ path: FOTOS + "/erro.png" }); throw e; }); await pg.waitForTimeout(1500);
    const fim = await imp(); pedidoId = fim.pedido_id; await pg.screenshot({ path: FOTOS + "/5-criado.png" });
    assert.equal(fim.status, "abastecido"); assert.equal(fim.conferido_por, u.id); assert.equal(fim.conferido_por_nome, "Teste Importador");
    const ped = ck(await admin.from("separacoes_pedidos").select("*").eq("id", pedidoId).single());
    assert.equal(ped.observacoes.importacao.conferido_por_nome, "Teste Importador"); console.log("ok 4 pedido", ped.numero_pedido, "criado, conferido por", fim.conferido_por_nome, "valor", ped.valor_total);
    console.log("cronograma:", JSON.stringify(ck(await admin.from("operacao_etapas").select("nome,tipo,data,hora,servico_ref").eq("pedido_id", pedidoId).order("data").order("hora"))));
    await pg.goto(base + `pedido.html?pedido=${pedidoId}&modo=editar`); await pg.waitForTimeout(9000); await pg.screenshot({ path: FOTOS + "/6-pedido.png" });
    const naTela = await pg.evaluate(() => ({ v: window.__PEDIDO_VALORES, pend: window.__pedidoPendenciaFinanceiro?.(), dados: window.__pedidoValidarDados?.() }));
    console.log("na tela do pedido:", JSON.stringify(naTela)); const total = Number(naTela.v?.total) - ped.observacoes.pagamento_config.descontoComercial; // a tela guarda o total cheio e o desconto à parte
    assert(Math.abs(total - lido.leitura.valor_total) < 0.06, `total ${total} × PDF ${lido.leitura.valor_total}`); console.log("ok 5 total na tela do pedido igual ao PDF");
    console.log("erros de página:", erros);
  } finally {
    await br?.close(); srv?.close();
    if (u) {
      const imps = ck(await admin.from("pedido_importacoes").select("id,arquivo_path,pedido_id").eq("enviado_por", u.id));
      for (const i of imps) { const p = i.pedido_id || pedidoId; await admin.from("pedido_importacoes").delete().eq("id", i.id); await admin.storage.from("pedidos-importados").remove([i.arquivo_path]); if (p) { await admin.from("pedido_cronograma_pendencias").delete().eq("pedido_id", p); const r = await admin.from("separacoes_pedidos").delete().eq("id", p); if (r.error) console.error("pedido não apagado", p, r.error.message); await admin.from("comercial_historico").delete().eq("pedido_id", p); } }
      const novos = ck(await admin.from("pedido_importacao_codigos").select("codigo").eq("empresa_id", E).eq("atualizado_por", u.id)).map((x) => x.codigo).filter((c) => !codigosAntes.has(c));
      if (novos.length) await admin.from("pedido_importacao_codigos").delete().eq("empresa_id", E).in("codigo", novos);
      await admin.from("usuarios_empresas").delete().eq("user_id", u.id); await admin.from("usuarios").delete().eq("id", u.id); await admin.from("ia_uso").delete().eq("usuario_id", u.id); await admin.auth.admin.deleteUser(u.id);
    }
    if (localId) await admin.from("locais_empresas").delete().eq("id", localId);
  }
})().catch((e) => { console.error(e); process.exit(1); });
