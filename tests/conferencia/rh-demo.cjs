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
  const modalOk = async (rotulo) => { await p.locator("#rhModalRodape button", { hasText: rotulo }).click(); await espera(p, 3000);
    const aberto = await p.locator("#rhModal[open]").count(); const msg = (await p.locator("#rhModalCorpo .fin-erro, #rhModalCorpo .rh-erro").allInnerTexts().catch(() => [])).join(" ");
    console.log("  ->", rotulo, aberto ? "JANELA CONTINUA ABERTA " + msg : "ok", await alertas(p)); if (aberto) await p.locator("#rhModal [data-fechar]").click(); };
  if (passo === "ferias") {
    await p.locator('[data-aba="ferias"]').click(); await espera(p, 4000);
    await p.locator('[data-acao="programar-ferias"][data-periodo]').first().click(); await espera(p, 1500);
    console.log("pessoa:", await p.locator('#rhModalCorpo [name="pessoa"] option:checked').innerText(), "| período:", await p.locator('#rhModalCorpo [name="periodo"] option:checked').innerText());
    await p.fill('#rhModalCorpo [name="dias"]', "40"); await modalOk("Programar");
    await p.locator('[data-acao="programar-ferias"][data-periodo]').first().click(); await espera(p, 1500);
    await p.fill('#rhModalCorpo [name="inicio"]', "2027-01-11"); await p.fill('#rhModalCorpo [name="dias"]', "10");
    console.log("info:", await p.locator("#rhFeriasInfo").innerText()); await modalOk("Programar");
    await p.screenshot({ path: path.join(SAIDA, "ferias-programada.png"), fullPage: true });
  }
  if (passo === "exame") {
    await p.locator('[data-aba="vencimentos"]').click(); await espera(p, 4000);
    await p.locator('[data-topo-acao="novo-exame"]').click(); await espera(p, 1500);
    await p.selectOption('#rhModalCorpo [name="pessoa"]', { index: 2 }); await p.selectOption('#rhModalCorpo [name="cad"]', { index: 1 }); await espera(p, 500);
    console.log("validade:", await p.locator("#rhExameVal").innerText()); await modalOk("Salvar");
  }
  if (passo === "beneficio") {
    await p.locator('[data-aba="beneficios"]').click(); await espera(p, 4000);
    await p.locator('[data-topo-acao="novo-beneficio"]').click(); await espera(p, 1500);
    await modalOk("Salvar");
    await p.locator('[data-topo-acao="novo-beneficio"]').click(); await espera(p, 1500);
    await p.fill('#rhModalCorpo [name="nome"]', "Vale-alimentação (teste conferência)"); await p.fill('#rhModalCorpo [name="valor"]', "450,00"); await p.fill('#rhModalCorpo [name="carencia"]', "3");
    await modalOk("Salvar"); console.log("lista:", (await p.locator("#rhConteudo").innerText()).replace(/\s+/g, " ").slice(0, 400));
  }
  if (passo === "ocorrencia") {
    await p.locator('[data-aba="controle"]').click(); await espera(p, 6000);
    const fr = p.frames().find((f) => /ControleRH\/rh\.html/.test(f.url())); console.log("quadro:", fr?.url());
    const antes = await fr.locator("#tbody tr").count();
    await fr.evaluate(() => abrirModalSenhaRH("ocorrencia")); await espera(p, 1500);
    await fr.locator("#funcionario").selectOption({ index: 3 }); await espera(p, 800);
    console.log("setor:", await fr.locator("#setor").inputValue(), "| responsável:", await fr.locator("#responsavel").inputValue());
    await fr.locator("button.tipoBtn", { hasText: "Atraso" }).evaluate((b) => b.click()); await fr.fill("#observacao", "Teste da conferência: chegou 20 min atrasado.");
    p.on("dialog", (d) => console.log("dialog:", d.message()));
    await p.screenshot({ path: path.join(SAIDA, "ocorrencia-modal.png") }); await fr.locator("button.btnLote").evaluate((b) => b.click()); await espera(p, 800); console.log("lote:", (await fr.locator("#listaLote").innerText()).replace(/\s+/g, " "));
    await fr.locator("button.btnEnviar").evaluate((b) => b.click()); await espera(p, 5000);
    console.log("linhas:", antes, "->", await fr.locator("#tbody tr").count(), "| alerta:", (await fr.locator(".el-alert").allInnerTexts().catch(() => [])).join(" ").replace(/\s+/g, " ").slice(0, 200));
    await p.screenshot({ path: path.join(SAIDA, "ocorrencia.png"), fullPage: true });
  }
  if (passo === "desligar") {
    const alvo = "Wesley Prado";
    await p.locator('[data-aba="movimentacoes"]').click(); await espera(p, 4000);
    await p.locator('[data-topo-acao="desligar-escolher"]').click(); await espera(p, 1200);
    const v = await p.locator('#rhModalCorpo [name="pessoa"] option', { hasText: alvo }).getAttribute("value");
    await p.selectOption('#rhModalCorpo [name="pessoa"]', v); await p.locator("#rhModalRodape button", { hasText: "Continuar" }).click(); await espera(p, 1500);
    console.log("título:", await p.locator("#rhModalTitulo").innerText(), "| motivos:", await p.locator('#rhModalCorpo [name="motivo_lista"] option').allInnerTexts());
    await p.locator("#rhModalRodape button").last().click(); await espera(p, 1500);
    console.log("sem motivo:", (await p.locator("#rhModalCorpo").innerText()).replace(/\s+/g, " ").slice(-120), await alertas(p));
    await p.selectOption('#rhModalCorpo [name="motivo_lista"]', { index: 1 }); await p.fill('#rhModalCorpo [name="motivo_obs"]', "Teste da conferência");
    p.on("dialog", (d) => console.log("dialog:", d.message()));
    const bts = await p.locator("#rhModalRodape button").allInnerTexts(); console.log("botões:", bts);
    await p.locator("#rhModalRodape button").last().click(); await espera(p, 3000);
    const conf = p.locator(".el-alert-confirm button"); if (await conf.count()) { console.log("confirma:", (await p.locator(".el-alert").innerText()).replace(/\s+/g, " ").slice(0, 200)); await conf.last().click(); await espera(p, 4000); }
    console.log("após:", await alertas(p));
    const { data } = await K.C.admin.from("funcionarios_acesso").select("ativo").eq("id", v).single(); console.log("ativo no banco:", data.ativo);
    const { data: ch } = await K.C.admin.from("rh_checklists").select("tipo,concluido_em,itens").eq("funcionario_id", v).order("created_at", { ascending: false }).limit(1); console.log("checklist:", JSON.stringify(ch).slice(0, 300));
    console.log("tela:", (await p.locator("#rhConteudo").innerText()).replace(/\s+/g, " ").slice(0, 500));
    await p.screenshot({ path: path.join(SAIDA, "desligamento.png"), fullPage: true });
  }
  if (passo === "reativar") {
    const { data: f } = await K.C.admin.from("funcionarios_acesso").select("id").eq("empresa_id", K.C.EMPRESA).eq("nome", "Wesley Prado").single();
    await p.goto(p.url().split("?")[0] + "?pessoa=" + f.id); await espera(p, 6000);
    await p.locator('[data-acao="reativar"]').first().click(); await espera(p, 1500);
    await p.locator(".el-alert-confirm button").last().click(); await espera(p, 4000); console.log("após:", await alertas(p));
    const { data } = await K.C.admin.from("funcionarios_acesso").select("ativo").eq("id", f.id).single(); console.log("ativo no banco:", data.ativo);
  }
  if (passo === "admissao") {
    const c = await n.abrir("Modulos/RH/CadastroFuncionarios/cadastro-funcionarios.html?novo=1"); await espera(c, 6000);
    c.on("pageerror", (e) => erros.push(e.message));
    console.log("form aberto:", await c.locator("#funcionarioFormCard").isVisible(), "| acesso desabilitado:", await c.locator("#funcAcesso").isDisabled());
    await c.locator("#saveFuncionarioBtn").click(); await espera(c, 1500);
    console.log("vazio:", (await c.locator("#funcMessage").innerText().catch(() => "")).replace(/\s+/g, " "), await alertas(c));
    await c.fill("#funcNome", "Teste Conferência Admissão"); await c.selectOption("#funcSetor", { index: 1 }).catch(() => c.fill("#funcSetor", "Logística"));
    await c.selectOption("#funcCargo", { index: 1 }).catch(() => c.fill("#funcCargo", "Auxiliar"));
    await c.fill("#funcCpf", "529.982.247-25"); await c.fill("#funcAdmissao", "2026-12-24"); await c.fill("#funcWarehousePin", "2190");
    await c.locator("#saveFuncionarioBtn").click(); await espera(c, 5000);
    console.log("salvar:", (await c.locator("#funcMessage").innerText().catch(() => "")).replace(/\s+/g, " "), await alertas(c));
    const { data } = await K.C.admin.from("funcionarios_acesso").select("id,nome,setor,cargo,ativo").eq("empresa_id", K.C.EMPRESA).eq("nome", "Teste Conferência Admissão");
    console.log("no banco:", JSON.stringify(data));
    const { data: ch } = await K.C.admin.from("rh_checklists").select("tipo").in("funcionario_id", (data || []).map((x) => x.id)); console.log("checklist:", JSON.stringify(ch));
    await c.screenshot({ path: path.join(SAIDA, "admissao.png"), fullPage: true });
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
