// Etapa 8: pedidos criados NA TELA DO PEDIDO (frete, montagem, valores e parcelas calculados pela tela), pelos vendedores
// Larissa (pares) e Rafael (ímpares). Uso: node Scripts/demo-acervo/8-pedidos.cjs [P001 P002 ...]
const C = require("./comum.cjs");
const { abrirNavegador } = require("./navegador.cjs");
const { chromium } = require("playwright");
const SENHA = process.env.DEMO_SENHA;
const TIPO_RE = { "casamento": /casamento/i, "15 anos": /15|debut/i, "aniversário": /anivers/i, "corporativo": /corporativ/i, "bodas": /bodas|anivers/i };

async function criarPedido(abrir, p) {
  const ped = await abrir("Modulos/Comercial/Pedidos/pedido.html");
  try {
    await ped.waitForSelector(".pedido-entrada", { timeout: 60000 });
    await ped.waitForFunction(() => typeof window.pedidoAdicionarDoCatalogo === "function" && window.__CONTEXT?.empresa_id, null, { timeout: 60000 });
    await ped.fill("#clienteInput", p.cli);
    await ped.locator(".autocomplete-item", { hasText: p.cli }).first().click({ timeout: 20000 });
    const tipos = await ped.$$eval("#tipoEventoSelect option", (os) => os.map((o) => [o.value, o.textContent.trim()]).filter((o) => o[0]));
    const tipo = tipos.find(([, t]) => TIPO_RE[p.tipo].test(t)) || tipos[0];
    if (tipo) await ped.selectOption("#tipoEventoSelect", tipo[0]);
    await ped.fill("#dataEvento", p.ev); await ped.locator("#dataEvento").dispatchEvent("change");
    await ped.fill("#dataEntrega", p.entrega); await ped.locator("#dataEntrega").dispatchEvent("change");
    await ped.fill("#horaEntrega", ["08:00", "09:30", "10:00", "13:00"][p.k.charCodeAt(3) % 4]);
    await ped.fill("#dataColeta", p.coleta); await ped.locator("#dataColeta").dispatchEvent("change");
    await ped.fill("#horaColeta", ["09:00", "10:00", "08:30"][p.k.charCodeAt(3) % 3]);
    for (let i = 0; i < 3; i++) { const b = ped.locator(".el-alert-confirm .el-alert__actions button").last(); if (await b.isVisible().catch(() => false)) await b.click(); else break; }
    await ped.fill("#localInput", p.local);
    await ped.locator("#localLista .autocomplete-item", { hasText: p.local }).first().click({ timeout: 20000 });
    await ped.waitForFunction(() => document.getElementById("localIdHidden")?.value, null, { timeout: 15000 });
    const tel = ped.locator("#telefoneInput, #clienteTelefone, [data-campo=telefone]").first();
    if (await tel.count() && !(await tel.inputValue().catch(() => ""))) await tel.fill("24999990000");
    // itens pelo catálogo do pedido (mesmo caminho do "+")
    await ped.evaluate(() => window.__pedidoIrPara?.("catalogo"));
    await ped.waitForFunction(() => { const w = document.querySelector("iframe.pedido-catalogo-real")?.contentWindow; return w?.catalogAssistenteProjeto && typeof w.sincronizarPedidoCatalogo === "function"; }, null, { timeout: 120000 });
    await ped.evaluate(async (itens) => {
      const w = document.querySelector("iframe.pedido-catalogo-real").contentWindow;
      for (const [item, qtd, amb] of itens) await w.catalogAssistenteProjeto.quantidade({ item_id: item, quantidade: qtd, ambiente: amb });
      await w.sincronizarPedidoCatalogo();
    }, p.itens);
    // clientes finais (contrato) — etapa Contrato
    if (p.finais?.length) {
      await ped.click(".comercial-trilha [data-etapa=contrato]").catch(() => {});
      await ped.waitForSelector('[data-cf-pessoa="0"] [data-cf="nome"]', { timeout: 20000 }).catch(() => {});
      for (const [i, [nome, seed, pj]] of p.finais.entries()) {
        if (!(await ped.locator('[data-cf-pessoa="0"]').count())) break;
        if (i > 0) await ped.click("[data-cf-add]");
        const b = `[data-cf-pessoa="${i}"]`;
        await ped.fill(`${b} [data-cf="nome"]`, nome);
        await ped.fill(`${b} [data-cf="documento"]`, pj ? C.cnpj("demo-final" + seed) : C.cpf("demo-final" + seed));
        if (!pj) await ped.fill(`${b} [data-cf="rg"]`, String(10000000 + seed * 731113).slice(0, 9));
        await ped.fill(`${b} [data-cf="telefone"]`, "2499" + String(8100000 + seed * 3917).slice(0, 7));
        await ped.fill(`${b} [data-cf="email"]`, nome.split(" ")[0].toLowerCase().normalize("NFD").replace(/[^a-z]/g, "") + seed + "@exemplo.com.br");
        await ped.fill(`${b} [data-cf="endereco"]`, ["Rua Montecaseros, 120 - Centro, Petrópolis - RJ", "Av. Atlântica, 2100 - Copacabana, Rio de Janeiro - RJ", "Rua Dr. Sá Earp, 45 - Itaipava, Petrópolis - RJ"][seed % 3]);
      }
    }
    // financeiro: completa os pagamentos (como o "+ Parcela")
    await ped.click(".comercial-trilha [data-etapa=financeiro]");
    await ped.waitForSelector(".pedido-etapa-financeiro:not([hidden])", { timeout: 20000 });
    await ped.waitForFunction(() => document.querySelectorAll("#cronogramaParcelas .pg-grupo").length >= 1, null, { timeout: 40000 });
    await ped.waitForTimeout(3500);
    for (let volta = 0; volta < 2; volta++) {
      for (const comp of await ped.$$eval("#cronogramaParcelas .pg-grupo", (gs) => gs.map((g) => g.dataset.componente))) {
        const falta = (await ped.textContent(`#cronogramaParcelas .pg-grupo[data-componente=${comp}] [data-pg-grupo-falta]`).catch(() => "")).trim();
        if (/Falta/i.test(falta)) await ped.click(`#cronogramaParcelas [data-pg-add=${comp}]`);
      }
      await ped.waitForTimeout(1500);
    }
    await ped.evaluate(() => { document.querySelectorAll("#cronogramaParcelas tr.pg-linha select").forEach((s) => { const o = [...s.options].find((x) => /pix/i.test(x.textContent)); if (o && s.value !== o.value) { s.value = o.value; s.dispatchEvent(new Event("change", { bubbles: true })); } }); });
    await ped.selectOption("#pedidoStatusComercial", p.st);
    await ped.waitForFunction((st) => window.__PEDIDO_STATUS_ATUAL === st, p.st, { timeout: 45000 }).catch(async () => { throw Error("status não mudou: " + (await ped.evaluate(() => [...document.querySelectorAll(".el-alert")].map(a => a.innerText).join(" / ")))); });
    if (p.st === "pre_reserva") { await ped.fill("#preReservaAte", C.dia(p.ate || 5)); await ped.locator("#preReservaAte").dispatchEvent("change"); }
    await ped.evaluate(() => { window.__alertas = []; const o = window.alerta; window.alerta = (...a) => { window.__alertas.push(a.slice(0, 2).join(" · ")); return o?.(...a); }; });
    await ped.click(".ct-avancar");
    await ped.waitForFunction(() => window.__PEDIDO_ATUAL_ID, null, { timeout: 60000 }).catch(() => {});
    const id = await ped.evaluate(() => window.__PEDIDO_ATUAL_ID);
    if (!id) throw Error("não salvou: " + (await ped.evaluate(() => (window.__alertas || []).join(" / "))));
    // pergunta do e-mail (se aparecer): não enviar
    const nao = ped.locator("button", { hasText: /Não enviar/i }).first(); if (await nao.isVisible().catch(() => false)) await nao.click();
    await ped.waitForTimeout(2500);
    return id;
  } finally { await ped.close(); }
}

(async () => {
  const E = C.lerEstado();
  E.pedidos ||= {};
  const so = process.argv.slice(2);
  const browser = await chromium.launch({ channel: "msedge" });
  const nav = {};
  for (const nome of ["Larissa Mendes", "Rafael Nogueira"]) { const s = await C.sessaoDe(E.equipe[nome].email, SENHA); nav[nome] = await abrirNavegador(s.sessao, nome, { browser }); }
  try {
    for (const [n, p] of E.planoPedidos.entries()) {
      if (so.length && !so.includes(p.k)) continue;
      if (E.pedidos[p.k]) continue;
      const vend = n % 2 ? "Rafael Nogueira" : "Larissa Mendes";
      const t0 = Date.now();
      try {
        const id = await criarPedido(nav[vend].abrir, p);
        const atual = C.check(await C.admin.from("separacoes_pedidos").select("numero_pedido,valor_total,status_comercial").eq("id", id).single());
        E.pedidos[p.k] = { id, numero: atual.numero_pedido, vendedor: vend }; C.gravarEstado({ pedidos: { [p.k]: E.pedidos[p.k] } });
        console.log(`ok - ${p.k} pedido ${atual.numero_pedido} · ${p.ev} · ${p.cli} · ${atual.status_comercial} · R$ ${atual.valor_total} · ${vend} (${Math.round((Date.now() - t0) / 1000)}s)`);
      } catch (e) { console.log(`FALHOU ${p.k}: ${e.message.split("\n")[0]}`); }
    }
    for (const v of Object.values(nav)) if (v.erros.length) console.log("Erros de tela:", [...new Set(v.erros)].slice(0, 6).join(" | "));
  } finally { await browser.close(); }
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
