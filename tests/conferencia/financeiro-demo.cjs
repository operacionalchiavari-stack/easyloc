// Conferência geral, Etapa 2 · Financeiro na demonstração (Patrícia). Uso: node tests/conferencia/financeiro-demo.cjs <passo>
// passos: abas (abre cada aba/sub-aba e anota erros), ...
const K = require("./kit.cjs"); const fs = require("fs"); const path = require("path");
const SAIDA = path.join(K.C.raiz, "outputs", "conferencia", "financeiro");
const passo = process.argv[2] || "abas";
const espera = (p, ms) => p.waitForTimeout(ms);
async function tela(email) {
  const n = await K.navegadorDe(email, email.split("@")[0]);
  const page = await n.abrir("Modulos/Financeiro/financeiro.html"); await espera(page, 6000);
  n.page = page; n.notas = []; page.on("dialog", (d) => d.accept(d.type() === "prompt" ? "Teste da conferência geral" : undefined));
  n.foto = async (nome) => page.screenshot({ path: path.join(SAIDA, nome + ".png"), fullPage: false });
  n.texto = () => page.evaluate(() => document.body.innerText);
  n.anota = async (nome) => { const t = await n.texto(); const av = (t.match(/(sem acesso[^\n]{0,60}|não foi possível[^\n]{0,80}|\berro\b[^\n]{0,80}|\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b)/gi) || []).slice(0, 5);
    const falhas = n.falhas.splice(0), erros = n.erros ? n.erros.splice(0) : [];
    console.log((av.length || falhas.length || erros.length ? "!! " : "ok ") + nome + (av.length ? " · txt " + av.join(" / ") : "") + (falhas.length ? " · FALHA " + falhas.join(" ; ").slice(0, 300) : "") + (erros.length ? " · ERRO " + String(erros[0]).slice(0, 200) : ""));
    await n.foto(nome.replace(/[^\w]+/g, "-")); };
  return n;
}
const aba = async (n, a) => { await n.page.click(`#finAbas [data-aba="${a}"]`); await espera(n.page, 3500); };
(async () => {
  if (passo === "abas") {
    const n = await tela("patricia@acervodemo.com.br"); const p = n.page;
    await n.anota("01 Fluxo de caixa");
    for (const v of ["resumo", "grafico"]) { const b = p.locator(`[data-vista="${v}"], [data-fluxo-vista="${v}"]`).first(); if (await b.count()) { await b.click(); await espera(p, 2500); await n.anota("01 Fluxo " + v); } }
    const prev = p.locator('[data-modo="previsto"], [data-fluxo-modo="previsto"]').first(); if (await prev.count()) { await prev.click(); await espera(p, 2500); await n.anota("01 Fluxo previsto"); }
    const abas = await p.$$eval("#finAbas [data-aba]", (b) => b.map((x) => x.dataset.aba));
    let i = 2;
    for (const a of abas.filter((x) => x !== "geral")) {
      await aba(n, a); await n.anota(String(i).padStart(2, "0") + " " + a);
      const subs = await p.$$eval("#finSubAbas [data-subaba]", (b) => b.map((x) => x.dataset.subaba)).catch(() => []);
      for (const s of subs.slice(1)) { await p.click(`#finSubAbas [data-subaba="${s}"]`); await espera(p, 3000); await n.anota(String(i).padStart(2, "0") + " " + a + " › " + s); }
      i++;
    }
    await n.browser.close();
  }
  if (passo === "datas") {
    // Alterar data de um recebimento vencido pela agenda do dia; confere a agenda do novo dia, o Histórico e volta como estava
    const n = await tela("patricia@acervodemo.com.br"); const p = n.page;
    const card = p.locator(".fin-agenda-item, li").filter({ has: p.getByRole("button", { name: "Alterar data" }) }).first();
    const titulo = (await card.innerText()).split("\n").slice(0, 2).join(" ");
    console.log("conta:", titulo);
    await card.getByRole("button", { name: "Alterar data" }).click(); await espera(p, 1500);
    const corpo = p.locator("#finModalCorpo");
    const antes = await corpo.innerText(); const orig = (antes.match(/Vencimento original: (\d\d\/\d\d\/\d{4})/) || [])[1];
    await corpo.locator('textarea[name="motivo"]').fill("ok"); await p.getByRole("button", { name: "Salvar nova data" }).click(); await espera(p, 800);
    console.log("motivo curto recusado:", /Informe a nova data/.test(await p.locator("body").innerText()));
    await corpo.locator('input[name="data"]').fill("2026-12-30");
    await corpo.locator('textarea[name="motivo"]').fill("Cliente combinou pagar no dia 30 (teste da conferência)");
    await p.getByRole("button", { name: "Salvar nova data" }).click(); await espera(p, 4000);
    await n.anota("datas 1 salvo");
    // vai para o dia 30 no calendário
    await p.locator("#finCalDias").getByText("30", { exact: true }).first().click(); await espera(p, 2000);
    const ag = await p.locator(".fin-agenda, #finAgenda, aside").first().innerText().catch(() => "");
    console.log("aparece no dia 30:", ag.includes(titulo.split(" · ")[0].replace(/^VENCIDA \S+ /, "").split(" ")[0]));
    await p.click('[data-agenda-aba="historico"]'); await espera(p, 1500);
    const ht = await p.locator("body").innerText(); console.log("histórico do dia 30 mostra a troca:", /Veio de/.test(ht));
    await n.anota("datas 2 historico");
    // volta para a data de antes (o banco guarda tudo no histórico)
    await p.click('[data-agenda-aba="receber"]'); await espera(p, 1000);
    const c2 = p.locator("li, .fin-agenda-item").filter({ hasText: titulo.split(" R$")[0].replace(/^VENCIDA \S+ /, "") }).filter({ has: p.getByRole("button", { name: "Alterar data" }) }).first();
    await c2.getByRole("button", { name: "Alterar data" }).click(); await espera(p, 1500);
    const [d, m, a] = orig.split("/"); await corpo.locator('input[name="data"]').fill(`${a}-${m}-${d}`);
    await corpo.locator('textarea[name="motivo"]').fill("Volta ao vencimento original (fim do teste)");
    console.log("histórico na janela:", /Cliente combinou/.test(await corpo.innerText()));
    await p.getByRole("button", { name: "Salvar nova data" }).click(); await espera(p, 3000); await n.anota("datas 3 voltou");
    await n.browser.close();
    console.log("original:", orig);
  }
  if (passo === "pagar") {
    // Novo pagamento em 3 parcelas com aprovação; aprovar, programar, editar, detalhes; compra no cartão; cancela tudo no fim
    const n = await tela("patricia@acervodemo.com.br"); const p = n.page; const corpo = p.locator("#finModalCorpo");
    await aba(n, "pagar");
    await p.click("#fpNovo"); await espera(p, 1200);
    await p.getByRole("button", { name: "Salvar" }).click(); await espera(p, 600);
    console.log("sem descrição recusado:", /Informe a descrição/.test(await p.locator("body").innerText()));
    await corpo.locator('[name="parte"]').fill("Ferragens Teste Conferência");
    await corpo.locator('[name="descricao"]').fill("CONF Compra de parafusos");
    await corpo.locator('[name="valor"]').fill("900,00"); await corpo.locator('[name="parcelas"]').fill("3");
    await corpo.locator('[name="vencimento"]').fill("2027-01-10");
    await corpo.locator('[name="requer_aprovacao"]').check();
    console.log("prévia:", (await p.locator("#finParcelasPrev").innerText()).trim());
    await p.getByRole("button", { name: "Salvar" }).click(); await espera(p, 4000);
    const pesq = p.locator("#finConteudo input[type=search]").first(); await pesq.click(); await pesq.fill("CONF Compra"); await espera(p, 2000);
    const linhas = p.locator("tr[data-p-linha]").filter({ hasText: "Ferragens Teste" });
    console.log("parcelas na lista:", await linhas.count(), "· botões aprovar:", await p.locator("[data-p-aprovar]").count());
    await n.anota("pagar 1 lancado");
    await p.locator("[data-p-aprovar]").first().click(); await espera(p, 3000);
    console.log("depois de aprovar, botões aprovar:", await p.locator("[data-p-aprovar]").count());
    // detalhes: programar e ver quem gerou
    await linhas.first().click(); await espera(p, 2500);
    const det = await corpo.innerText(); console.log("detalhes mostra quem gerou:", /Quem gerou/.test(det), /Patr/.test(det));
    await p.getByRole("button", { name: "Programar pagamento" }).click(); await espera(p, 1000);
    await corpo.locator('[name="data"]').fill("2027-01-08"); await p.getByRole("button", { name: "Programar", exact: true }).click(); await espera(p, 3000);
    await n.anota("pagar 2 programado");
    // compra no cartão
    await p.click("#fpNovo"); await espera(p, 1200);
    await corpo.locator('[name="parte"]').fill("Loja Teste Cartão"); await corpo.locator('[name="descricao"]').fill("CONF Compra no cartão");
    await corpo.locator('[name="forma"]').selectOption("Cartão de crédito"); await espera(p, 500);
    const opc = await corpo.locator('[name="cartao_id"] option').allInnerTexts(); console.log("cartões:", opc.slice(1));
    await corpo.locator('[name="cartao_id"]').selectOption({ index: 1 }); await corpo.locator('[name="cartao_compra_em"]').fill("2026-12-24");
    await corpo.locator('[name="valor"]').fill("400,00"); await corpo.locator('[name="parcelas"]').fill("2");
    console.log("prévia cartão:", (await p.locator("#finParcelasPrev").innerText()).trim());
    await p.getByRole("button", { name: "Salvar" }).click(); await espera(p, 4000);
    await pesq.fill("CONF"); await espera(p, 2000); await n.anota("pagar 3 cartao");
    console.log("linhas agrupadas de fatura:", await p.locator("#finConteudo").getByText(/Fatura/).count());
    await n.browser.close();
  }
  if (passo === "pagar-limpar") {
    const c = (await K.sessaoMagica("patricia@acervodemo.com.br")).client;
    const { data } = await c.from("fin_pagar").select("id,descricao,status,valor,vencimento,fatura_id").eq("empresa_id", K.C.EMPRESA).like("descricao", "CONF %");
    console.log(data.map((t) => [t.descricao, t.status, t.valor, t.vencimento, t.fatura_id ? "fatura" : ""].join(" | ")).join("\n"));
    for (const t of data.filter((t) => t.status !== "cancelado")) { const r = await c.rpc("fin_cancelar_titulo", { p_empresa: K.C.EMPRESA, p_tipo: "pagar", p_id: t.id, p_motivo: "Teste da conferência geral" }); console.log(r.error ? "ERRO " + r.error.message : "cancelada " + t.descricao); }
  }
  if (passo === "conciliacao") {
    // extrato OFX do Bradesco: PIX da Beatriz (pedido 34, R$ 3.767,04), DAS (R$ 6.813,93) e uma tarifa desconhecida
    const ofx = ["OFXHEADER:100","DATA:OFXSGML","VERSION:102","ENCODING:USASCII","CHARSET:1252","","<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL",
      "<BANKACCTFROM><BANKID>237<ACCTID>12345-6<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST><DTSTART>20261222<DTEND>20261223",
      "<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261222<TRNAMT>3767.04<FITID>CONF2026122201<MEMO>PIX RECEBIDO BEATRIZ NUNES PEDIDO 34</STMTTRN>",
      "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261222<TRNAMT>-6813.93<FITID>CONF2026122202<MEMO>PAGAMENTO DAS SIMPLES NACIONAL</STMTTRN>",
      "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261223<TRNAMT>-12.50<FITID>CONF2026122203<MEMO>TARIFA PACOTE DE SERVICOS</STMTTRN>",
      "</BANKTRANLIST><LEDGERBAL><BALAMT>0<DTASOF>20261223</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>"].join("\n");
    const arq = path.join(SAIDA, "extrato-conf-bradesco.ofx"); fs.writeFileSync(arq, ofx);
    const n = await tela("patricia@acervodemo.com.br"); const p = n.page;
    await aba(n, "bancos"); await p.click('[data-bk-conta="80494c4b-57d6-4740-a0f6-430d1825e3bb"]'); await espera(p, 2500);
    const conc = p.getByRole("button", { name: /Conciliar/ }).first(); if (await conc.count()) { await conc.click(); await espera(p, 1500); }
    await p.setInputFiles("#clArquivo", arq);
    for (let i = 0; i < 40; i++) { await espera(p, 1500); const ok = p.getByRole("button", { name: "Está certo, organizar" }); if (await ok.count()) { await ok.click(); } const t = await p.locator("#bkMain").innerText().catch(() => ""); if (/TARIFA PACOTE/.test(t) && !/organizando|lendo|Analisando/i.test(t)) break; }
    await espera(p, 2000);
    const t = await p.locator("#bkMain").innerText(); console.log(t.split("\n").filter((l) => /BEATRIZ|DAS|TARIFA|selecionada|Pronta|Confira|Sem sugest/i.test(l)).slice(0, 20).join("\n"));
    await n.anota("conciliacao 1 sugestoes");
    const conf = p.locator("#clConfirmar"); if (await conf.count()) { await conf.click(); await espera(p, 6000); }
    await n.anota("conciliacao 2 confirmado");
    const t2 = await p.locator("#bkMain").innerText(); console.log("--- depois de confirmar ---\n" + t2.split("\n").filter((l) => /BEATRIZ|DAS|TARIFA|reconhecid|pendente/i.test(l)).slice(0, 12).join("\n"));
    await n.browser.close();
  }
  if (passo === "caixa") {
    // saída em dinheiro lançada na categoria; confere no extrato do caixa e exclui
    const n = await tela("patricia@acervodemo.com.br"); const p = n.page; const corpo = p.locator("#finModalCorpo");
    await aba(n, "bancos"); await p.click('[data-bk-conta="5e0abd1f-e0ba-4205-839b-b4cdb728820c"]'); await espera(p, 3000);
    await p.click('[data-caixa-lancar="-1"]'); await espera(p, 1500);
    await corpo.locator('[name="cx_data"]').fill("2026-12-26"); await corpo.locator('[name="cx_valor"]').fill("10,00"); await corpo.locator('[name="cx_desc"]').fill("CONF futuro");
    await p.click('[data-alt-tipo="lancar"]'); await espera(p, 500); await p.getByRole("button", { name: "Registrar saída" }).click(); await espera(p, 1500);
    console.log("data futura:", (await p.locator("body").innerText()).match(/[^\n]*(futur|não pode|depois de hoje|hoje)[^\n]*/i)?.[0] || "(sem aviso)");
    await corpo.locator('[name="cx_data"]').fill("2026-12-24");
    await corpo.locator('[name="cx_valor"]').fill("37,50"); await corpo.locator('[name="cx_desc"]').fill("CONF Café e água para a equipe");
    await p.click('[data-alt-tipo="lancar"]'); await espera(p, 600);
    const sel = corpo.locator('select[name="categoria_id"]'); if (await sel.count()) await sel.selectOption({ index: 1 });
    await p.getByRole("button", { name: "Registrar saída" }).click(); await espera(p, 4000);
    const t = await p.locator("#bkMain").innerText(); console.log("no extrato do caixa:", /CONF Café/.test(t));
    await n.anota("caixa 1 saida");
    const linha = p.locator("tr").filter({ hasText: "CONF Café" }); await linha.locator("[data-caixa-excluir]").click(); await espera(p, 1200);
    console.log("confirmação:", (await p.locator(".el-alert-confirm").innerHTML()).replace(/<[^>]+>/g, " | ").replace(/\s+/g, " ").slice(0, 300)); await p.locator(".el-alert-confirm button").last().click(); await espera(p, 3500);
    console.log("excluído:", !/CONF Café/.test(await p.locator("#bkMain").innerText()));
    await n.anota("caixa 2 excluido"); await n.browser.close();
  }
  if (passo === "cnpjs") {
    const n = await tela("patricia@acervodemo.com.br"); const p = n.page; const E = K.C.EMPRESA;
    await aba(n, "cnpjs"); await n.anota("cnpjs 1 cartoes");
    console.log("pedidos do CNPJ escolhido aparecem:", await p.locator("#fcnPedidos:not([hidden])").count());
    await p.click('[data-fcn-tela="limites"]'); await espera(p, 2500); await n.anota("cnpjs 2 limites");
    const inp = p.locator('tr[data-lim] input[data-campo="entrada_max"]').first(); const antes = await inp.inputValue();
    await inp.fill("123.456,78"); await espera(p, 400); console.log("Salvar habilitado:", await p.locator("#fcnLimSalvar").isEnabled());
    await p.click("#fcnLimSalvar"); await espera(p, 3000);
    const mes = await p.locator("#fcnMes").inputValue();
    const lim = await K.C.admin.from("fin_cnpj_limites").select("entrada_max,mes").eq("empresa_id", E).gte("mes", mes + "-01").limit(3); console.log("gravado:", JSON.stringify(lim.data));
    await n.anota("cnpjs 3 limite salvo");
    const voltar = p.locator("[data-lim-voltar]").first(); if (await voltar.count()) { await voltar.click(); await espera(p, 1200); const c = p.locator(".el-alert-confirm button").last(); if (await c.count()) await c.click(); await espera(p, 2500); }
    console.log("valor depois de voltar:", await p.locator('tr[data-lim] input[data-campo="entrada_max"]').first().inputValue(), "(antes:", antes + ")");
    await p.click('[data-fcn-tela="regras"]'); await espera(p, 2500); await n.anota("cnpjs 4 regras");
    const r = p.locator('[data-regra="contar_qr"][data-v="0"]'); await r.click(); await espera(p, 2000);
    const rg = await K.C.admin.from("fin_cnpj_regras").select("*").eq("empresa_id", E).maybeSingle(); console.log("regra gravada contar_qr:", JSON.stringify(rg.data?.regras?.contar_qr ?? rg.data?.contar_qr ?? rg.data));
    await p.click('[data-regra="contar_qr"][data-v="1"]'); await espera(p, 2000); await n.anota("cnpjs 5 regra voltou");
    await n.browser.close();
  }
  if (passo === "dre") {
    const n = await tela("patricia@acervodemo.com.br"); const p = n.page;
    await aba(n, "dre"); await espera(p, 2500); await n.anota("dre 1");
    const cel = p.locator('[data-dre-prova][data-regime="caixa"]').nth(3); await cel.click(); await espera(p, 3000);
    console.log("detalhe caixa abre:", await p.locator("tr.fin-dre-det").count(), "linhas:", await p.locator("tr.fin-dre-det table tbody tr").count());
    await n.anota("dre 2 detalhe caixa");
    await cel.click(); await espera(p, 800); console.log("fecha ao clicar de novo:", await p.locator("tr.fin-dre-det").count() === 0);
    const dif = p.locator("[data-dif-cel], td.det-dif, [data-dre-dif]").first(); if (await dif.count()) { await dif.click(); await espera(p, 3000); await n.anota("dre 3 diferenca"); }
    const alta = p.locator("td.fdm-alta[data-fdm]").first();
    if (await alta.count()) { await alta.hover(); await espera(p, 1200); console.log("cartão do mês:", (await p.locator("#fdmCartao").innerText().catch(() => "")).split("\n").slice(0, 4).join(" / ")); await n.anota("dre 4 cartao mes"); }
    else console.log("nenhuma célula do mês a mês em vermelho");
    await p.click('[data-dre-modo="centros"]'); await espera(p, 3500); await n.anota("dre 5 por centro");
    await p.click('#finSubAbas [data-subaba="plano"]'); await espera(p, 2500); await n.anota("dre 6 plano");
    await n.browser.close();
  }
  if (passo === "cartao") {
    // fatura de dez/2026 do Bradesco Visa: a assinatura (já lançada), um posto (não lançado) e um estorno
    const ofx = ["OFXHEADER:100","DATA:OFXSGML","VERSION:102","","<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><CURDEF>BRL<CCACCTFROM><ACCTID>4521</CCACCTFROM><BANKTRANLIST><DTSTART>20261106<DTEND>20261205",
      "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261203<TRNAMT>-690.00<FITID>CONFCC01<MEMO>ASSINATURA SISTEMA E SOFTWARES</STMTTRN>",
      "<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261128<TRNAMT>-210.40<FITID>CONFCC02<MEMO>POSTO SHELL ITAIPAVA</STMTTRN>",
      "<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261202<TRNAMT>15.00<FITID>CONFCC03<MEMO>ESTORNO ANUIDADE</STMTTRN>",
      "</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>"].join("\n");
    const arq = path.join(SAIDA, "fatura-conf-bradesco.ofx"); fs.writeFileSync(arq, ofx);
    const n = await tela("patricia@acervodemo.com.br"); const p = n.page;
    await aba(n, "bancos"); await p.click('[data-bk-modo="cartoes"]'); await espera(p, 3000);
    await p.click('[data-cc-cartao]'); await espera(p, 2500).catch(() => {});
    const fat = p.locator('[data-cc-fat="932eb27c"], [data-cc-fat^="932eb27c"]').first(); if (await fat.count()) { await fat.click(); await espera(p, 2500); }
    await n.anota("cartao 1 fatura");
    await p.setInputFiles("#ccArquivo", arq);
    for (let i = 0; i < 40; i++) { await espera(p, 1500); const ok = p.getByRole("button", { name: /Está certo/ }); if (await ok.count()) await ok.click(); const t = await p.locator("#bkMain").innerText().catch(() => ""); if (/POSTO SHELL/.test(t) && !/organizando|lendo/i.test(t)) break; }
    await espera(p, 2000);
    const t = await p.locator("#bkMain").innerText(); console.log(t.split("\n").filter((l) => /ASSINATURA|POSTO|ESTORNO|Ligar|Lançar|Estorno|Pronta|Confira/i.test(l)).slice(0, 18).join("\n"));
    await n.anota("cartao 2 conferencia");
    await n.browser.close();
  }
  if (passo === "fechamentos") {
    const n = await tela("patricia@acervodemo.com.br"); const p = n.page;
    await aba(n, "fechamentos"); await espera(p, 2500);
    const forn = await p.$$eval("[data-fe-forn]", (b) => b.map((x) => [x.dataset.feForn, x.innerText.replace(/\s+/g, " ").slice(0, 60)]));
    console.log("parceiros:", forn.length, forn.map((f) => f[1]).join(" | ").slice(0, 400));
    for (const [id, nome] of forn.slice(0, 6)) {
      await p.click(`[data-fe-forn="${id}"]`); await espera(p, 3000);
      const per = await p.locator("[data-fe-per]").count(), linhas = await p.locator("table.fe-flat tbody tr").count(), conf = await p.locator("[data-fe-conf]").count();
      console.log(" ·", nome.slice(0, 30), "| períodos", per, "| linhas", linhas, "| caixas de conferir", conf);
      await n.anota("fech " + nome.slice(0, 20));
    }
    // marca e desmarca uma linha conferida
    const c = p.locator("[data-fe-conf]:not([disabled])").first();
    if (await c.count()) { await c.click(); await espera(p, 2000); const tr = c.locator("xpath=ancestor::tr"); console.log("linha verde depois de conferir:", /conferid|fe-ok|verde/i.test(await tr.getAttribute("class") || "")); await c.click(); await espera(p, 2000); }
    await n.browser.close();
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
