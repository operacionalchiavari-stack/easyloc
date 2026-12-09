// Dez/2026 — Importar Itens: o arquivo vira rascunho, a equipe completa numa tabela tipo Excel e importa as linhas prontas.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const raiz = path.resolve(__dirname, "..");
const BASE = "http://localhost:5598/";

const mock = `
(() => {
  const banco = JSON.parse(sessionStorage.getItem("__banco") || "null") || {
    itens_importacao_lotes: [], itens_importacao_linhas: [], itens: [{ id: "it-exist", empresa_id: "e1", referencia: "PEC-EXIST" }],
    fornecedores: [], tabelas_preco: [], itens_precos: [], kit_itens: []
  };
  const guardar = () => sessionStorage.setItem("__banco", JSON.stringify(banco));
  window.__banco = banco;
  let seq = Number(sessionStorage.getItem("__seq") || 1);
  const novoId = () => { const id = "id" + (seq++); sessionStorage.setItem("__seq", seq); return id; };
  function consulta(tabela){
    banco[tabela] ||= [];
    let filtros = [], unico = false, acao = null, payload = null, contar = false, so = false, faixa = null, ordem = null;
    const passa = (l) => filtros.every(([op, c, v]) => op === "eq" ? String(l[c]) === String(v) : op === "neq" ? String(l[c]) !== String(v) : op === "notnull" ? l[c] != null : op === "in" ? v.map(String).includes(String(l[c])) : true);
    const q = {
      select(_c, o){ if(o?.count) contar = true; if(o?.head) so = true; return q; },
      order(c, o){ ordem = [c, o?.ascending !== false]; return q; },
      range(a, b){ faixa = [a, b]; return q; },
      eq(c, v){ filtros.push(["eq", c, v]); return q; }, neq(c, v){ filtros.push(["neq", c, v]); return q; },
      not(c){ filtros.push(["notnull", c]); return q; }, in(c, v){ filtros.push(["in", c, v]); return q; },
      single(){ unico = true; return q; }, maybeSingle(){ unico = true; return q; },
      insert(p){ acao = "insert"; payload = p; return q; }, update(p){ acao = "update"; payload = p; return q; },
      upsert(p){ acao = "upsert"; payload = p; return q; }, delete(){ acao = "delete"; return q; },
      then(ok, erro){
        let r;
        if(acao === "insert"){ const lista = (Array.isArray(payload) ? payload : [payload]).map((p) => ({ id: novoId(), situacao: tabela === "itens_importacao_linhas" ? "pendente" : undefined, status: tabela === "itens_importacao_lotes" ? "rascunho" : undefined, criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString(), ...p })); banco[tabela].push(...lista); r = { data: unico ? lista[0] : lista, error: null }; }
        else if(acao === "update"){ banco[tabela].filter(passa).forEach((l) => Object.assign(l, payload)); r = { data: null, error: null }; }
        else if(acao === "upsert"){ (Array.isArray(payload) ? payload : [payload]).forEach((p) => { const chave = p.id ? (l) => l.id === p.id : (l) => l.tabela_preco_id === p.tabela_preco_id && l.item_id === p.item_id; const ex = banco[tabela].find(chave); if(ex) Object.assign(ex, p); else banco[tabela].push({ id: novoId(), ...p }); }); r = { data: null, error: null }; }
        else if(acao === "delete"){ banco[tabela] = banco[tabela].filter((l) => !passa(l)); r = { data: null, error: null }; }
        else {
          let linhas = banco[tabela].filter(passa);
          if(ordem) linhas.sort((a, b) => (a[ordem[0]] > b[ordem[0]] ? 1 : -1) * (ordem[1] ? 1 : -1));
          if(faixa) linhas = linhas.slice(faixa[0], faixa[1] + 1);
          r = so ? { count: linhas.length, data: null, error: null } : { data: unico ? (linhas[0] || null) : linhas, count: contar ? linhas.length : null, error: null };
        }
        if(acao) guardar();
        return Promise.resolve(r).then(ok, erro);
      }
    };
    return q;
  }
  const cliente = {
    auth: { getSession: async () => ({ data: { session: { access_token: "t", user: { id: "u1" } } } }), getUser: async () => ({ data: { user: { id: "u1", email: "a@b" } } }), signOut: async () => {}, onAuthStateChange: () => ({ data: { subscription: { unsubscribe(){} } } }) },
    from: consulta,
    rpc: (nome) => ({ then: (ok, erro) => Promise.resolve({ data: nome === "funcionario_contexto" ? { ativo: true, administrador_legado: true } : [], error: null }).then(ok, erro) }),
    storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: (p) => ({ data: { publicUrl: p } }) }) }
  };
  window.supabase = { createClient: () => cliente };
})();`;

// Monta o .xlsx de teste no próprio navegador (a página já carrega a SheetJS do CDN).
async function planilhaTeste(page) {
  const bytes = await page.evaluate(() => {
    const h = ["Código", "PRODUTO", "ESPECIFICAÇÃO", "CATEGORIA", "LARGURA ou DIÂMETRO", "ALTURA", "PROFUNDIDADE", "KIT", "Qt", "Val Unitário Locação"];
    const g = ["", "", "", "", "", "", "", "", "", "TABELA 2027"];
    const rows = [
      ["CAD001", "Cadeira", "Tiffany", "Cadeiras", 0.4, 0.9, 0.4, "ITEM", 10, 25],
      ["MES001", "Mesa", "Redonda", "", 1.2, 0.75, 1.2, "COMPONENTE", 2, ""],
      ["KIT001", "Conjunto", "Jantar", "Conjuntos", 1.2, 0.9, 1.2, ["KIT", "1|MES001", "4|CAD001", "1|NAOEXISTE"].join(String.fromCharCode(10)), "", 120],
    ];
    const ws = XLSX.utils.aoa_to_sheet([g, h, ...rows]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Itens");
    return Array.from(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })));
  });
  return { name: "teste-rascunho.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(bytes) };
}

(async () => {
  const browser = await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
  const erros = []; page.on("pageerror", (e) => { if (!/lucide/.test(e.message)) erros.push(e.message); });
  if (process.env.DEBUG) page.on("console", (m) => console.log("console:", m.text()));
  await page.addInitScript(() => { sessionStorage.setItem("login_ok", "1"); sessionStorage.setItem("empresa_id", "e1"); window.confirmarGlobal = async () => true; window.__alertas = []; Object.defineProperty(window, "alerta", { configurable: true, get(){ return (m) => { window.__alertas.push(m); console.log("ALERTA:", m); }; }, set(){} }); });
  await page.route("**/*", (rota) => {
    const url = rota.request().url();
    if (url.includes("supabase-js")) return rota.fulfill({ contentType: "text/javascript", body: mock });
    if (url.includes("cdn.jsdelivr.net/npm/xlsx")) return rota.continue();
    if (url.startsWith(BASE)) {
      const f = path.join(raiz, decodeURIComponent(new URL(url).pathname));
      if (!fs.existsSync(f)) return rota.fulfill({ status: 404, body: "" });
      return rota.fulfill({ contentType: ({ ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css" })[path.extname(f)] || "application/octet-stream", body: fs.readFileSync(f) });
    }
    return rota.abort();
  });
  await page.goto(BASE + "Modulos/Importacao/ImportarItens/importar-itens.html");
  await page.waitForFunction(() => /Nenhuma importação ainda/.test(document.querySelector("#listaLotes")?.textContent || ""), null, { timeout: 15000 });
  console.log("ok 1 - lista vazia");

  await page.setInputFiles("#importFileInput", await planilhaTeste(page));
  await page.waitForSelector(".imp-tabela", { timeout: 15000 });
  const banco = () => page.evaluate(() => window.__banco);
  let b = await banco();
  assert.equal(b.itens_importacao_lotes.length, 1);
  assert.equal(b.itens_importacao_linhas.length, 3, "3 linhas no rascunho");
  assert.equal(b.itens_importacao_lotes[0].colunas_preco[0].nomeTabela, "TABELA 2027");
  const contagem = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".imp-filtro")].map((x) => [x.dataset.filtro, +x.querySelector("b").textContent])));
  assert.deepEqual(await contagem(), { todas: 3, pendente: 2, pronta: 1, importada: 0 });
  console.log("ok 2 - rascunho criado: 1 pronta, 2 com pendência");

  // célula vermelha da categoria (linha 2) e da peça que não existe (kit)
  const col = (titulo) => page.evaluate((t) => [...document.querySelector("#grade").shadowRoot.querySelectorAll(".imp-tabela thead th[data-hc]")].find((th) => th.textContent.startsWith(t)).dataset.hc, titulo);
  const cCat = await col("Categoria"), cKit = await col("Tipo / KIT"), cQt = await col("Qt");
  assert.ok(await page.locator(`td[data-r="1"][data-c="${cCat}"].erro`).count(), "categoria vazia em vermelho");
  assert.ok(await page.locator(`td[data-r="2"][data-c="${cKit}"].erro`).count(), "kit com peça inexistente em vermelho");
  await page.click(`td[data-r="2"][data-c="${cKit}"]`);
  assert.match(await page.textContent("#rodapeCelula"), /NAOEXISTE/);
  console.log("ok 3 - pendências marcadas na célula e explicadas no rodapé");

  // digitar na célula: categoria
  await page.click(`td[data-r="1"][data-c="${cCat}"]`);
  await page.keyboard.type("Mesas");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector('.imp-filtro[data-filtro="pronta"] b').textContent === "2");
  await page.waitForTimeout(900);
  b = await banco();
  assert.equal(b.itens_importacao_linhas.find((l) => l.dados.referencia === "MES001").dados.categoria, "Mesas", "salvou sozinho");
  assert.equal(await page.textContent("#statusSalvo"), "Tudo salvo");
  console.log("ok 4 - digitar corrige a linha e salva sozinho");

  // editar o kit (F2) tirando a peça inexistente: Shift+Enter pula linha
  await page.click(`td[data-r="2"][data-c="${cKit}"]`);
  await page.keyboard.press("F2");
  await page.fill(".imp-editor", "KIT\n1|MES001\n4|CAD001");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector('.imp-filtro[data-filtro="pronta"] b').textContent === "3");
  console.log("ok 5 - kit corrigido, todas prontas");

  // colar do Excel (2 linhas x 1 coluna) na coluna Qt
  await page.click(`td[data-r="0"][data-c="${cQt}"]`);
  await page.evaluate(() => { const dt = new DataTransfer(); dt.setData("text/plain", "7\r\n8\r\n"); document.querySelector("#grade").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true })); });
  await page.waitForTimeout(100);
  assert.equal(await page.textContent(`td[data-r="0"][data-c="${cQt}"]`), "7");
  assert.equal(await page.textContent(`td[data-r="1"][data-c="${cQt}"]`), "8");
  // Ctrl+D: seleciona Qt das 3 linhas e preenche para baixo
  await page.click(`td[data-r="0"][data-c="${cQt}"]`);
  await page.click(`td[data-r="2"][data-c="${cQt}"]`, { modifiers: ["Shift"] });
  await page.keyboard.press("Control+d");
  assert.equal(await page.textContent(`td[data-r="2"][data-c="${cQt}"]`), "7");
  await page.keyboard.press("Control+z");
  assert.equal(await page.textContent(`td[data-r="2"][data-c="${cQt}"]`), "");
  console.log("ok 6 - colar do Excel, preencher para baixo e desfazer");

  // importar
  await page.waitForTimeout(800);
  await page.click("#btnImportarProntas");
  assert.match(await page.textContent("#importarResumo"), /3[\s\S]*linha/);
  await page.click("#btnConfirmarImportacao");
  await page.waitForFunction(() => !document.querySelector("#resultSection").classList.contains("hidden"), null, { timeout: 15000 });
  b = await banco();
  const refs = b.itens.map((i) => i.referencia).sort();
  assert.deepEqual(refs, ["CAD001", "KIT001", "MES001", "PEC-EXIST"]);
  const kit = b.itens.find((i) => i.referencia === "KIT001");
  assert.equal(b.kit_itens.filter((k) => k.kit_id === kit.id).length, 2, "kit com as 2 peças");
  assert.equal(b.itens.find((i) => i.referencia === "CAD001").estoque_total, 7);
  assert.equal(b.itens_precos.length, 2, "preço da cadeira e do kit");
  assert.ok(b.itens_importacao_linhas.every((l) => l.situacao === "importada"), "linhas marcadas como importadas");
  assert.equal(b.itens_importacao_lotes[0].status, "importado");
  console.log("ok 7 - importou itens, kit com peças, preços e marcou o rascunho");

  // reabrir: tudo importado e travado
  await page.click("#btnNovaImportacao");
  await page.waitForSelector("[data-abrir-lote]");
  assert.match(await page.textContent("#listaLotes"), /Importada/);
  await page.click("button[data-abrir-lote]");
  await page.waitForSelector(".imp-tabela");
  assert.deepEqual(await contagem(), { todas: 3, pendente: 0, pronta: 0, importada: 3 });
  assert.equal(await page.locator("td.imp-c.travada").count() > 0, true);
  console.log("ok 8 - reabrir mostra as linhas importadas, travadas");

  assert.deepEqual(erros, [], "sem erro de página");
  await browser.close();
  console.log("tudo certo");
})().catch((e) => { console.error(e); process.exit(1); });
