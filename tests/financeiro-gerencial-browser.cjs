// Out/2026 — Financeiro: painel gerencial (aba Gerencial, números em formato de planilha, com os lançamentos de cada
// número) e A receber com a situação do pedido (quanto falta para quitar, em cada parcela).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), assert = require("assert");
const raiz = path.resolve(__dirname, ".."), BASE = "http://acervo.teste/";
const d = new Date(), ANO = d.getFullYear(), M = d.getMonth() + 1;
const mm = (m) => ANO + "-" + String(m).padStart(2, "0");
const HOJE = d.toLocaleDateString("sv-SE");
const mesAnt = M > 1 ? M - 1 : 1;
const mock = `(() => {
  window.__rpc = [];
  const H = "${HOJE}", MA = "${mm(M)}", MP = "${mm(mesAnt)}";
  const cat = (id, codigo, nome, tipo, pai, chave, ordem) => ({ id, empresa_id: "e1", codigo, nome, tipo, pai_id: pai, chave, ativo: true, ordem });
  const banco = {
    fin_contas: [{ id: "c1", empresa_id: "e1", nome: "Itaú", tipo: "corrente", ativo: true }],
    fin_config: [{ empresa_id: "e1" }],
    fin_categorias: [
      cat("r", "1", "Receitas", "entrada", null, null, 1), cat("r1", "1.1", "Locação de mobiliário", "entrada", "r", "locacao", 2), cat("r2", "1.2", "Frete cobrado do cliente", "entrada", "r", "frete", 3),
      cat("c", "2", "Custos da operação", "saida", null, null, 4), cat("c1", "2.1", "Fretes e transporte", "saida", "c", "fretes", 5), cat("c2", "2.2", "Montadores e equipe free", "saida", "c", "equipe_free", 6),
      cat("i", "3", "Impostos", "saida", null, "impostos", 7),
      cat("a", "4", "Despesas administrativas", "saida", null, null, 8), cat("a1", "4.1", "Folha e encargos", "saida", "a", "folha", 9), cat("a2", "4.2", "Aluguel e utilidades", "saida", "a", "aluguel", 10)],
    fin_centros_custo: [{ id: "cc1", empresa_id: "e1", nome: "Operação", ativo: true }],
    fin_receber: [
      { id: "x1", empresa_id: "e1", origem: "pedido", grupo: "g1", pedido_id: "p1", pedido_numero: "7", componente: "locacao", cliente_nome: "Lis", descricao: "Pedido 7 · Locação", competencia: MA + "-05", vencimento: MA + "-05", valor: 6000, recebido: 6000, aberto: 0, parcela: 1, parcelas: 2, categoria_id: "r1", status: "recebido" },
      { id: "x2", empresa_id: "e1", origem: "pedido", grupo: "g1", pedido_id: "p1", pedido_numero: "7", componente: "locacao", cliente_nome: "Lis", descricao: "Pedido 7 · Locação", competencia: MA + "-20", vencimento: H, valor: 3000, recebido: 1000, aberto: 2000, parcela: 2, parcelas: 2, categoria_id: "r1", status: "parcial" },
      { id: "x3", empresa_id: "e1", origem: "pedido", grupo: "g1", pedido_id: "p1", pedido_numero: "7", componente: "frete", cliente_nome: "Lis", descricao: "Pedido 7 · Frete", competencia: MA + "-20", vencimento: H, valor: 1000, recebido: 0, aberto: 1000, parcela: 1, parcelas: 1, categoria_id: "r2", status: "aberto" },
      { id: "x4", empresa_id: "e1", origem: "pedido", grupo: "g2", pedido_id: "p2", pedido_numero: "8", componente: "locacao", cliente_nome: "Ana", descricao: "Pedido 8 · Locação", competencia: MP + "-10", vencimento: MP + "-10", valor: 8000, recebido: 8000, aberto: 0, parcela: 1, parcelas: 1, categoria_id: "r1", status: "recebido" }],
    fin_pagar: [
      { id: "y1", empresa_id: "e1", fornecedor_nome: "Receita Federal", descricao: "Simples Nacional", competencia: MA + "-20", vencimento: MA + "-20", valor: 1200, pago: 1200, aberto: 0, parcela: 1, parcelas: 1, categoria_id: "i", status: "pago" },
      { id: "y2", empresa_id: "e1", fornecedor_nome: "Receita Federal", descricao: "Simples Nacional", competencia: MP + "-20", vencimento: MP + "-20", valor: 800, pago: 800, aberto: 0, parcela: 1, parcelas: 1, categoria_id: "i", status: "pago" },
      { id: "y3", empresa_id: "e1", fornecedor_nome: "Transp X", descricao: "Fretes", competencia: MA + "-15", vencimento: MA + "-15", valor: 900, pago: 0, aberto: 900, parcela: 1, parcelas: 1, categoria_id: "c1", status: "aberto" },
      { id: "y4", empresa_id: "e1", fornecedor_nome: "Imobiliária", descricao: "Aluguel", competencia: MA + "-10", vencimento: MA + "-10", valor: 2500, pago: 2500, aberto: 0, parcela: 1, parcelas: 1, categoria_id: "a2", status: "pago" },
      { id: "y5", empresa_id: "e1", fornecedor_nome: "Papelaria", descricao: "Material", competencia: MA + "-12", vencimento: MA + "-12", valor: 100, pago: 0, aberto: 100, parcela: 1, parcelas: 1, categoria_id: null, status: "aberto" }],
    fornecedores: [], clientes_empresas: [],
    fin_baixas: [{ receber_id: "x1", data: MA + "-08", estornado_em: null }, { receber_id: "x2", data: MA + "-03", estornado_em: null }],
    fin_custos_evento: [{ pedido_id: "p1", categoria: "frete", descricao: "Frete ida", valor: 800, cancelado_em: null, criado_em: MA + "-25" }, { pedido_id: "p1", categoria: "equipe", descricao: "Equipe free", valor: 1200, cancelado_em: null, criado_em: MA + "-25" },
      { pedido_id: "p2", categoria: "frete", descricao: "Frete", valor: 9000, cancelado_em: null, criado_em: MP + "-12" }],
    separacoes_pedidos: [
      { id: "p1", empresa_id: "e1", numero_pedido: "7", cliente_nome: "Lis", tipo_evento: "Casamento", data_evento: MA + "-25", data_entrega: MA + "-24", data_coleta: MA + "-26", local_nome: "Villa Bisutti", valor_total: 10000, status_comercial: "aprovado" },
      { id: "p2", empresa_id: "e1", numero_pedido: "8", cliente_nome: "Ana", tipo_evento: "Festa", data_evento: MP + "-12", valor_total: 8000, status_comercial: "aprovado" }]
  };
  banco.fin_categorias.push(cat("bv", "5", "BV", "saida", null, "bv_decoradores", 11));
  banco.separacoes_pedidos[0].observacoes = {
    valores: { frete_desconto: 14.399999999999999, montagem_desconto: 600 },
    pagamento_config: { descontoComercial: 9999, descontosAreas: { locacao: 100, customizacao: 50, frete: 0, montagem: 0 } }
  };
  banco.separacoes_pedidos[1].observacoes = { pagamento_config: { descontoComercial: 200 } };
  banco.fin_custos_evento[0].pagar_id = "y3";
  banco.fin_pagar.find((t) => t.id === "y3").pedido_id = "p1";
  // Different due year: the event analysis follows the event date, not the title due date.
  banco.fin_pagar.push(
    { id: "bv1", pedido_id: "p1", categoria_id: "bv", valor: 700, status: "aberto", vencimento: "2099-01-01", descricao: "BV aprovado" },
    { id: "bv2", pedido_id: "p1", categoria_id: "bv", valor: 999, status: "cancelado", vencimento: "2099-01-01" },
    { id: "fixo", pedido_id: "p1", categoria_id: "a2", valor: 500, status: "aberto", vencimento: "2099-01-01" });
  function consulta(t){
    let linhas = (banco[t] || []).slice(), unico = false;
    const q = { select(){ return q; }, order(){ return q; }, not(){ return q; }, limit(){ return q; }, range(){ return q; },
      eq(c, v){ linhas = linhas.filter((l) => !(c in l) || String(l[c]) === String(v)); return q; },
      in(c, vs){ linhas = linhas.filter((l) => vs.map(String).includes(String(l[c]))); return q; },
      single(){ unico = true; return q; }, maybeSingle(){ unico = true; return q; },
      update(p){ q._u = p; return q; },
      then(ok, erro){ if (q._u) linhas.forEach((l) => Object.assign(l, q._u)); return Promise.resolve({ data: unico ? (linhas[0] || null) : linhas, error: null }).then(ok, erro); } };
    return q;
  }
  const respostas = { funcionario_contexto: () => ({ ativo: true, administrador_legado: true }), fin_saldos: () => [{ conta_id: "c1", saldo: 5000 }], fin_fluxo: () => [],
    fin_resultado_eventos: () => ({ eventos: [
      { id: "p1", numero_pedido: "7", cliente_nome: "Lis", data_evento: MA + "-25", valor_total: 10000, credito: 0, reposicao: 0, recebido: 7000, em_aberto: 3000, custos_revisados: true },
      { id: "p2", numero_pedido: "8", cliente_nome: "Ana", data_evento: MP + "-12", valor_total: 8000, credito: 0, reposicao: 0, recebido: 8000, em_aberto: 0, custos_revisados: false }], itens: [] }) };
  let analisesEvento = [];
  respostas.fin_evento_analises_lista = (a) => analisesEvento.filter((x) => x.inicio === a.p_inicio && x.fim === a.p_fim);
  respostas.fin_evento_analise_salvar = (a) => {
    const id = "analise-" + (analisesEvento.length + 1);
    analisesEvento.unshift({ id, pedido_id: a.p_pedido, categoria: a.p_categoria, inicio: a.p_inicio, fim: a.p_fim, texto: a.p_texto, em: "2026-11-29T12:00:00Z", por: "Teste" }); return id;
  };
  respostas.fin_evento_analise_excluir = (a) => { analisesEvento = analisesEvento.filter((x) => x.id !== a.p_id); };
  const cliente = {
    auth: { getSession: async () => ({ data: { session: { access_token: "t", user: { id: "u1" } } } }), getUser: async () => ({ data: { user: { id: "u1" } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe(){} } } }) },
    from: consulta, functions: { invoke: async (n, a) => { window.__perguntaEvento = a; return { data: { resposta: "O frete de R$ 9.000,00 supera a receita bruta de R$ 8.200,00. O lançamento Frete explica o custo de 109,8%." }, error: null }; } },
    rpc: (n, a) => ({ then: (ok, erro) => { window.__rpc.push({ n, a }); return Promise.resolve({ data: respostas[n] ? respostas[n](a) : null, error: null }).then(ok, erro); } })
  };
  window.supabase = { createClient: () => cliente };
})();`;

(async () => {
  const browser = await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const erros = [];
  page.on("pageerror", (e) => { if (!/lucide/.test(e.message)) erros.push(e.message); });
  await page.addInitScript(() => { sessionStorage.setItem("login_ok", "1"); sessionStorage.setItem("empresa_id", "e1"); });
  await page.route("**/*", (r) => {
    const u = r.request().url();
    if (u.includes("supabase-js")) return r.fulfill({ contentType: "text/javascript", body: mock });
    if (u.includes("xlsx")) { const f = path.join(raiz, "node_modules/xlsx/dist/xlsx.full.min.js"); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: "text/javascript" }) : r.continue(); }
    if (u.startsWith(BASE)) {
      const f = path.join(raiz, decodeURIComponent(new URL(u).pathname));
      if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: "" });
      return r.fulfill({ body: fs.readFileSync(f), contentType: { ".html": "text/html", ".css": "text/css" }[path.extname(f)] || "text/javascript" });
    }
    return r.abort();
  });
  await page.goto(BASE + "Modulos/Financeiro/financeiro.html?aba=receber");
  await page.waitForSelector(".fin-pedido td.fin-falta", { timeout: 15000 });
  // nov/2026: a faixa de resumo do pedido e a coluna "Recebido em" saíram de A receber
  const ped = await page.evaluate(() => {
    const a = [...document.querySelectorAll(".fin-pedido")].find((x) => x.querySelector(".fin-num-card")?.textContent.trim() === "7");
    return { resumo: a.querySelectorAll(".fin-ped-resumo").length, recEm: /Recebido em/.test(a.querySelector("thead").textContent), falta: [...a.querySelectorAll("td.fin-falta")].map((t) => t.textContent.replace(/\s+/g, " ").trim()), dica: [...a.querySelectorAll("td.fin-falta")].map((t) => (t.dataset.dica2 || "") + " " + (t.dataset.dica || "")) };
  });
  assert.strictEqual(ped.resumo, 0, "sem a faixa de resumo do pedido"); assert.ok(!ped.recEm, "sem a coluna Recebido em");
  assert.ok(ped.falta.length === 2 && ped.falta.every((t) => /R\$\s?3.000,00/.test(t)), "cada parcela em aberto mostra quanto falta no pedido: " + ped.falta);
  assert.ok(ped.dica.some((t) => /depois desta/i.test(t)), "e quanto vai faltar depois dela (no cartão ao passar o mouse)");
  await page.selectOption("#frStatus", "abertos");
  console.log("ok 1 - A receber: situação do pedido e falta em cada parcela");
  await page.click("#frModo");
  await page.waitForSelector(".fin-receber-data td.fin-falta");
  const linhaData = await page.textContent(".fin-receber-data tbody tr");
  assert.match(linhaData, /Villa Bisutti/); assert.strictEqual((await page.textContent(".fin-receber-data tbody tr td.fin-local")).trim(), "Villa Bisutti", "local em coluna própria"); assert.match(linhaData, /R\$\s?3.000,00/);
  await page.click("#frModo");
  console.log("ok 2 - por data: dados do pedido e falta no pedido");

  // ---- Gerencial
  // (28/11) o painel gerencial saiu da DRE: na DRE só fica o botão que abre o Painel do CFO (painel-cfo.html)
  assert.equal(await page.locator('#finAbas [data-aba="gerencial"]').count(), 0, "Gerencial não é mais aba do topo");
  await page.click('#finAbas [data-aba="dre"]'); await page.waitForSelector("#finSubAbas #finPainelCfo");
  assert.equal(await page.locator('#finSubAbas [data-subaba="gerencial"]').count(), 0, "sem a sub-aba Painel gerencial");
  assert.match(await page.getAttribute("#finPainelCfo", "href"), /^painel-cfo\.html\?empresa=/, "botão abre o Painel gerencial (CFO)"); assert.equal(await page.getAttribute("#finPainelCfo", "target"), "_blank");
  assert.equal(await page.locator(".gr-dre").count(), 0, "o painel não aparece dentro da DRE");
  console.log("ok 3 - DRE só com o botão do Painel gerencial");
  const col = M - 1; // Jan..Dez na ordem
  await page.click('#finAbas [data-aba="ponto"]'); await page.waitForSelector("#grPeDet .gr-pd-cols");
  // (28/11) a tabela saiu: o gráfico do Painel gerencial e, embaixo, o detalhe do mês clicado (custos fixos x margem dos pedidos)
  assert.equal(await page.locator(".gr-pe").count(), 0, "sem a tabela do ponto de equilíbrio");
  assert.equal(await page.locator("#finConteudo #cfoPainel .cfo-pe svg").count(), 1, "o gráfico do Painel gerencial");
  assert.ok(!(await page.isVisible(".gr-modo-ponto .gr-barra")), "sem ano/mês/lançado-realizado nessa aba");
  if (process.env.SP) await page.screenshot({ path: process.env.SP + "/ponto.png", fullPage: true });
  { const n = await page.locator("#cfoPainel .cfo-mes").count(); assert.ok(await page.$eval("#cfoPainel .cfo-mes:last-of-type", (g) => g.classList.contains("sel")), "começa no mês atual");
    const det = await page.textContent("#grPeDet"); assert.match(det, /Custos fixos/); assert.match(det, /Margem de contribuição dos pedidos/);
    if (M > 1) { assert.match(det, /Custos fixos\s*-?\s*R\$\s?2\.600,00/, "custos fixos do mês: " + det.slice(0, 200)); }
    // clicar em outro mês troca o detalhe
    await page.click("#cfoPainel .cfo-mes >> nth=" + (n - 2)); await page.waitForFunction((k) => document.querySelectorAll("#cfoPainel .cfo-mes")[k].classList.contains("sel"), n - 2);
    await page.click("#cfoPainel .cfo-mes >> nth=" + (n - 1)); await page.waitForFunction((k) => document.querySelectorAll("#cfoPainel .cfo-mes")[k].classList.contains("sel"), n - 1);
    if (M === 11) { const ped = await page.textContent("#grPeDet .gr-pd-ped-tab"); assert.match(ped, /7[\s\S]*Lis[\s\S]*10\.000,00[\s\S]*2\.000,00[\s\S]*8\.000,00[\s\S]*80,0%/, "pedido 7 com a margem: " + ped); } }
  console.log("ok 3b - ponto de equilíbrio: gráfico e o detalhe do mês clicado");
  // lucro por evento: pedido 7 = 10.000 − 2.000 = 8.000; pedido 8 = 8.000 − 9.000 = prejuízo
  await page.click('#finAbas [data-aba="lucro"]'); await page.waitForSelector(".gr-ev");
  assert.equal(await page.locator(".gr-bloco").count(), 1, "aba Lucro por evento só com o lucro");
  assert.equal(await page.locator('[data-gr-base]').count(), 0, "Lançado/Realizado não aparece no lucro por evento");
  const ev = await page.evaluate(() => { const t = document.querySelector(".gr-ev"); return [...t.querySelectorAll("tbody tr")].map((tr) => ({ txt: tr.textContent.replace(/s+/g, " "), alerta: tr.classList.contains("alerta") })); });
  assert.ok(ev.some((r) => /Pedido 7/.test(r.txt) && /7.300,00/.test(r.txt) && /67,8%/.test(r.txt)), JSON.stringify(ev));
  const composicao = await page.evaluate(() => {
    const t = document.querySelector('.gr-ev'), hs = [...t.querySelectorAll('thead th')].map((h) => h.textContent);
    const extrair = (tr) => {
      const cells = [...tr.children].flatMap((td) => Array(Number(td.colSpan) || 1).fill(td.textContent));
      return Object.fromEntries(hs.map((h, i) => [h, cells[i]]));
    };
    return { pedido: extrair([...t.querySelectorAll('tbody tr')].find((r) => /Pedido 7/.test(r.textContent))), legado: extrair([...t.querySelectorAll('tbody tr')].find((r) => /Pedido 8/.test(r.textContent))), total: extrair(t.querySelector('tbody tr:last-child')) };
  });
  assert.match(composicao.pedido['Receita bruta'], /10\.764,40/);
  assert.match(composicao.pedido['Desconto automático de frete'], /14,40/);
  assert.match(composicao.pedido['Desconto automático de montagem'], /600,00/);
  assert.match(composicao.pedido['Desconto comercial'], /150,00/, 'area discounts take precedence over legacy total');
  assert.match(composicao.pedido['Receita após descontos e ajustes'], /10\.000,00/, 'discounts must not be deducted twice');
  assert.match(composicao.legado['Desconto comercial'], /200,00/, 'legacy discount is supported');
  assert.match(composicao.total['Receita bruta'], /18\.964,40/);
  assert.ok(ev.some((r) => /Pedido 8/.test(r.txt) && r.alerta && /-\s?R\$\s?1\.000,00|R\$\s?-1\.000,00/.test(r.txt)), "evento com prejuízo destacado, em moeda: " + JSON.stringify(ev));
  { const th = await page.$$eval(".gr-ev thead th", (l) => l.map((x) => x.textContent.trim())); assert.ok(th.includes("Sobra") && th.includes("Margem de contribuição") && !th.includes("Lucro"), "Sobra no lugar de Lucro: " + th); assert.ok(!th.includes("Recebido") && !th.includes("Em aberto") && !th.includes("Custos"), "sem Recebido, Em aberto e Custos (28/11)"); }
  { const c = await page.evaluate(() => { const tr = document.querySelector(".gr-ev tbody tr"), cor = (s) => getComputedStyle(tr.querySelector(s)).color; return { rec: cor("td.gr-ev-rec"), cus: cor("td.gr-ev-cus:not(.vazio)"), mc: cor("td.gr-ev-mc"), foto: tr.querySelectorAll(".fin-cli-foto").length, moeda: /R\$/.test(tr.querySelector("td.gr-ev-rec").textContent) }; });
    assert.equal(c.rec, "rgb(31, 122, 68)", "receita em verde"); assert.equal(c.cus, "rgb(180, 35, 24)", "custos em vermelho"); assert.equal(c.mc, "rgb(29, 95, 180)", "margem de contribuição em azul"); assert.equal(c.foto, 1, "foto do cliente"); assert.ok(c.moeda, "em moeda"); }
  { const th = await page.textContent(".gr-ev thead"); assert.ok(th.includes("Frete") && th.includes("Equipe")); }
  await page.click(".gr-ev [data-gr-ver=\"ev:p1\"]");
  await page.waitForSelector("#finModal[open]");
  const evm = await page.textContent("#finModal"); assert.match(evm, /Frete ida/); assert.match(evm, /Equipe free/); assert.match(evm, /Lucro/);
  assert.match(evm, /Receita bruta[\s\S]*10\.764,40/);
  assert.match(evm, /Receita após descontos e ajustes[\s\S]*10\.000,00/);
  await page.click("#finModalRodape button:has-text(\"Fechar\")");
  await page.click("[data-gr-evordem=margem]"); await page.waitForFunction(() => /Pedido 8/.test(document.querySelector(".gr-ev tbody tr").textContent));
  const mini = await page.evaluate(() => {
    const table = document.querySelector('.gr-ev'), headers = [...table.querySelectorAll('thead th')];
    const frete = headers.findIndex((h) => h.textContent === 'Frete');
    const row = [...table.querySelectorAll('tbody tr')].find((r) => /Pedido 8/.test(r.textContent));
    return { media: headers[frete + 1].textContent, custo: row.children[frete].textContent, percentual: row.children[frete + 1].textContent, acima: row.children[frete + 1].classList.contains('gr-ev-acima') };
  });
  assert.match(mini.media, /51,7%/, 'weighted freight average uses gross revenue');
  assert.match(mini.custo, /9.000,00/);
  assert.match(mini.percentual, /109,8%/);
  assert.ok(!mini.percentual.includes('p.p.'), 'difference is shown only in the hover card');
  assert.ok(mini.acima, 'expense above the average is highlighted');
  await page.click('.gr-ev [data-gr-ver="ev:p1:bv"]');
  await page.waitForSelector('#finModal[open]');
  assert.match(await page.textContent('#finModal'), /BV aprovado/);
  await page.click('#finModalRodape button:has-text("Fechar")');
  if (M > 1) {
    await page.click('[data-gr-evmes="1"]');
    await page.waitForFunction(() => document.querySelectorAll('.gr-ev tbody tr').length === 2);
    assert.match(await page.textContent('.gr-ev thead'), /7,4%/, 'monthly reference uses gross revenue of the selected events');
    await page.click('[data-gr-evmes="0"]');
    await page.waitForFunction(() => document.querySelectorAll('.gr-ev tbody tr').length === 3);
  }
  console.log("ok 3c - lucro por evento");
  await page.evaluate(() => {
    window.__planilhas = [];
    window.XLSX = { utils: { book_new: () => ({}), aoa_to_sheet: (rows) => { window.__planilhas.push(rows); return {}; }, book_append_sheet() {} }, writeFile: () => { window.__exportou = true; } };
  });
  await page.click('#grExcel');
  await page.waitForFunction(() => window.__exportou);
  const excel = await page.evaluate(() => window.__planilhas.find((rows) => /Mini DRE por evento/.test(rows[0][0])));
  const coluna = (nome) => excel[2].indexOf(nome);
  const pedidoExcel = excel.find((r) => r[0] === '7');
  assert.equal(pedidoExcel[coluna('Receita bruta')], 10764.4);
  assert.equal(pedidoExcel[coluna('Desconto comercial')], -150);
  assert.equal(pedidoExcel[coluna('Receita após descontos e ajustes')], 10000);
  assert.equal(pedidoExcel[coluna('Sobra')], 7300);
  assert.equal(pedidoExcel.length, excel[2].length, 'exported columns stay aligned');
  const variacaoFrete = '[data-gr-ev-variacao="p2|frete"]';
  await page.hover(variacaoFrete);
  await page.waitForSelector('#grEvCartao:not([hidden])');
  assert.match(await page.textContent('#grEvCartao'), /Neste pedido[\s\S]*109,8%[\s\S]*Média do período[\s\S]*51,7%/);
  await page.click('#grEvCartao .fdm-pin');
  await page.mouse.move(10, 10);
  assert.ok(await page.locator('#grEvCartao').isVisible(), 'pin keeps the card open');
  await page.click('#grEvCartao .fdm-cartao-clara');
  await page.waitForSelector('.gr-ev-analise .fdm-clara-salvar');
  assert.match(await page.textContent('.gr-ev-analise'), /frete de R\$ 9.000,00/);
  const respostaVisivel = await page.locator('.gr-ev-analise .fdm-clara-caixa').boundingBox();
  assert.ok(respostaVisivel.x >= 0 && respostaVisivel.x + respostaVisivel.width <= 1440, 'inline analysis stays visible while the table is horizontally scrolled');
  if (process.env.SP) await page.screenshot({ path: process.env.SP + '/lucro-resposta.png' });
  const perguntaEvento = await page.evaluate(() => window.__perguntaEvento.body.mensagens[0].content);
  assert.match(perguntaEvento, /pedido 8/); assert.match(perguntaEvento, /Lançamentos deste custo no pedido:[\s\S]*9.000,00/);
  await page.click('.gr-ev-analise .fdm-clara-salvar');
  await page.waitForSelector(variacaoFrete + ' .fdm-salva-ic');
  const salvaEvento = await page.evaluate(() => window.__rpc.find((r) => r.n === 'fin_evento_analise_salvar'));
  assert.equal(salvaEvento.a.p_pedido, 'p2'); assert.equal(salvaEvento.a.p_categoria, 'frete');
  assert.equal(salvaEvento.a.p_inicio, ANO + '-01-01'); assert.equal(salvaEvento.a.p_fim, ANO + '-12-31');
  await page.click('#finAbas [data-aba="dre"]');
  await page.waitForFunction(() => !document.getElementById('grEvCartao'));
  await page.click('#finAbas [data-aba="lucro"]');
  await page.waitForSelector(variacaoFrete + ' .fdm-salva-ic');
  await page.hover(variacaoFrete);
  await page.waitForSelector('#grEvCartao:not([hidden]) .fdm-salva-item');
  assert.match(await page.textContent('#grEvCartao .fdm-salva-item'), /O frete de R\$ 9.000,00/);
  if (process.env.SP) await page.screenshot({ path: process.env.SP + '/lucro-analise.png' });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click(variacaoFrete);
  await page.waitForSelector('#grEvCartao:not([hidden])');
  const limites = await page.locator('#grEvCartao').boundingBox();
  assert.ok(limites.x >= 0 && limites.x + limites.width <= 390, 'card fits mobile viewport');
  assert.match(await page.textContent('#grEvCartao'), /Análises salvas/);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.hover(variacaoFrete);
  await page.waitForSelector('#grEvCartao:not([hidden])');
  await page.evaluate(() => { window.confirmarGlobal = async () => true; });
  await page.click('#grEvCartao [data-ev-excluir]');
  await page.waitForFunction((s) => !document.querySelector(s).querySelector('.fdm-salva-ic'), variacaoFrete);
  await page.keyboard.press('Escape');
  console.log('ok 3d - cartao da variacao, analise por pedido, salvar, recarregar e excluir');
  // sub-abas do Gerencial: Painel + Lançar custos dos eventos (a antiga aba Resultados)
  assert.equal(await page.locator("#finAbas [data-aba=resultados]").count(), 0, "Resultados não é mais aba própria");
  await page.click('#finAbas [data-aba="lucro"]'); await page.waitForSelector(".gr-ev");
  assert.equal(await page.locator("#finSubAbas [data-subaba=resultados]").count(), 0, "sem a sub-aba Lançar custos dos eventos (28/11)");
  await page.click('#finAbas [data-aba="ponto"]'); await page.waitForSelector("#grPeDet [data-gr-plano]");
  // plano de contas: fixo ou variável
  await page.click("[data-gr-plano]"); await page.waitForSelector("[data-cat-nat]");
  const nat = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-cat-nat]")].map((s) => [s.closest("tr").querySelector("td").firstChild.textContent.trim(), s.selectedOptions[0].textContent])));
  assert.equal(nat["3 Impostos"], "Automático (variável)"); assert.equal(nat["4.2 Aluguel e utilidades"], "Automático (fixo)"); assert.equal(nat["2.1 Fretes e transporte"], "Automático (variável)");
  const gruposPlano = () => page.evaluate(() => {
    let grupo; const grupos = {};
    for (const tr of document.querySelectorAll('.fin-plano tbody tr')) {
      if (tr.classList.contains('grupo')) { grupo = tr.textContent.trim(); grupos[grupo] = []; }
      else { const id = tr.querySelector('[data-cat-nat]')?.dataset.catNat; if (id) grupos[grupo].push(id); }
    }
    return grupos;
  });
  let grupos = await gruposPlano();
  assert.deepEqual(Object.keys(grupos), ['Entradas', 'Saídas · Custos variáveis', 'Saídas · Custos fixos']);
  assert.deepEqual(grupos['Saídas · Custos variáveis'], ['c', 'c1', 'c2', 'i', 'bv']);
  assert.deepEqual(grupos['Saídas · Custos fixos'], ['a', 'a1', 'a2']);
  await page.selectOption("[data-cat-nat=a2]", "variavel");
  await page.waitForFunction(() => document.querySelector("[data-cat-nat=a2]") && document.querySelector("[data-cat-nat=a2]").value === "variavel");
  await page.waitForFunction(() => {
    let tr = document.querySelector('[data-cat-nat=a2]').closest('tr');
    while (tr && !tr.classList.contains('grupo')) tr = tr.previousElementSibling;
    return tr?.textContent.includes('Custos variáveis');
  });
  grupos = await gruposPlano();
  assert.deepEqual(grupos['Saídas · Custos variáveis'], ['c', 'c1', 'c2', 'i', 'a2', 'bv']);
  assert.deepEqual(grupos['Saídas · Custos fixos'], ['a', 'a1'], 'filha variável sai do bloco fixo sem duplicar');
  await page.click("#finAbas [data-aba=ponto]"); await page.waitForSelector("#grPeDet .gr-pd-cols");
  if (M > 1) assert.match(await page.textContent("#grPeDet .gr-pd-col h4"), /-?\s*R\$\s?100,00/, "aluguel passou a variável: sobra só o sem categoria");
  console.log("ok 7 - sub-aba de custos dos eventos e fixo/variável no plano de contas");
  if (process.env.SP) { await page.screenshot({ path: process.env.SP + "/gerencial.png", fullPage: true }); }
  if (process.env.SP) { await page.setViewportSize({ width: 1280, height: 700 }); await page.click("#finAbas [data-aba=lucro]"); await page.waitForSelector(".gr-ev"); await page.waitForTimeout(300); await page.screenshot({ path: process.env.SP + "/lucro.png" }); await page.click("#finAbas [data-aba=dre]"); await page.waitForTimeout(400); await page.screenshot({ path: process.env.SP + "/dre.png", clip: { x: 0, y: 0, width: 1280, height: 200 } }); }
  assert.deepStrictEqual(erros, []);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
