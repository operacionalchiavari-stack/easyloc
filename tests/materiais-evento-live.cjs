// Materiais do Almoxarifado nos eventos, pela tela (conta de demonstração): cadastro → separar → retorno com segunda contagem → apareceu.
// DEMO_SENHA=... node tests/materiais-evento-live.cjs   (desfaz tudo no fim: ligação, saldo e registros do pedido)
const C = require("../Scripts/demo-acervo/comum.cjs"), { abrirNavegador } = require("../Scripts/demo-acervo/navegador.cjs");
const assert = require("assert"), fs = require("fs"), { execSync } = require("child_process");
if (!process.env.DEMO_SENHA) { console.log("pulado (DEMO_SENHA)"); process.exit(0); }
const ITEM = "638acef4-1039-49b5-add9-030556136d72", MAT = process.env.MATERIAL, PED = "43", E = C.EMPRESA;
const sql = (t) => { fs.writeFileSync(".tmp/mev.sql", t); const s = execSync("npx supabase db query --linked -f .tmp/mev.sql -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); const i = s.search(/[\[{]/); if (i < 0) return []; const j = JSON.parse(s.slice(i, Math.max(s.lastIndexOf("}"), s.lastIndexOf("]")) + 1)); return j.rows || j; };
const inicio = new Date().toISOString();
let m0 = null, nav;
const ler = () => sql(`select id, nome, quantidade_disponivel q, volta_evento v from warehouse_materials where empresa_id='${E}' and codigo='${MAT}'`)[0];
const limpar = () => sql(`delete from pedido_almox_materiais where material_id='${m0.id}' and pedido_id in (select id from separacoes_pedidos where empresa_id='${E}' and numero_pedido='${PED}');
delete from kit_almox_materiais where kit_id='${ITEM}' and material_id='${m0.id}';
delete from compras_registros where empresa_id='${E}' and dados->>'origem'='evento_faltando' and dados->>'material_id'='${m0.id}' and created_at>='${inicio}';
delete from warehouse_movements where material_id='${m0.id}' and op_numero='${PED}' and origem in ('evento','retorno_evento') and created_at>=now()-interval '1 hour';
update warehouse_materials set volta_evento=${m0.v} where id='${m0.id}';`);
(async () => {
  m0 = ler(); assert.ok(m0, "material não encontrado"); const antes = Number(m0.q); console.log("material", m0.nome, antes);
  const { sessao } = await C.sessaoDe("fernanda@acervodemo.com.br", process.env.DEMO_SENHA);
  nav = await abrirNavegador(sessao, "Fernanda");
  const p = await nav.abrir("Modulos/Estoque/CadastroItens/item-detalhes.html?id=" + ITEM);
  await p.waitForSelector(".mac-novo", { timeout: 45000 }); await p.locator(".mac-novo").scrollIntoViewIfNeeded();
  await p.fill(".mac-novo", m0.nome.split(" ")[0]); await p.locator("[data-achado]").filter({ hasText: MAT }).first().click();
  await p.locator(".mac-qtd").last().fill("2"); await p.locator(".mac-qtd").last().blur(); await p.waitForTimeout(1200);
  if (!m0.v) { await p.locator(".mac-volta").last().click(); await p.waitForTimeout(1200); }
  await p.locator("#materiaisAlmoxItem").screenshot({ path: ".tmp/mev-cadastro.png" }); await p.close(); console.log("ok 1 - ligado no cadastro");
  const a = await nav.abrir("Modulos/Almoxarifado/almoxarifado.html?aba=eventos");
  const k = a.locator("[data-ev-pedido]").filter({ has: a.locator(".separacao-order-number", { hasText: /^Pedido 43$/ }) }), c = a.locator("#eventosPainel [data-ped]");
  const coluna = async () => k.evaluate((x) => [...x.closest(".mp-board").children].indexOf(x.closest(".separacao-lane")));
  const voltou = () => a.waitForFunction(() => document.getElementById("eventosPainel").hidden);
  await k.waitFor({ timeout: 45000 }); await a.waitForTimeout(1500); assert.equal(await coluna(), 0); assert.ok(await a.locator("[data-mp-pedido]").count(), "produção no mesmo quadro");
  await a.screenshot({ path: ".tmp/mev-quadro.png" }); await k.click(); await c.waitFor(); await c.locator("[data-tudo]").click(); const n = Number(await c.locator(".aev-passo input").first().inputValue()); assert.ok(n > 2);
  await a.screenshot({ path: ".tmp/mev-separar.png" });
  for (const w of [1920, 1280, 390]) { await a.setViewportSize({ width: w, height: 850 }); await a.waitForTimeout(350); const r = await a.evaluate(() => ({ rola: document.documentElement.scrollWidth - innerWidth, abas: new Set([...document.querySelectorAll("[data-tab]")].filter((x) => x.offsetParent).map((x) => Math.round(x.getBoundingClientRect().top))).size })); console.log(w, JSON.stringify(r)); if (w < 1920) await a.screenshot({ path: ".tmp/mev-" + w + ".png" }); }
  await a.setViewportSize({ width: 1440, height: 850 });
  await c.locator("[data-separar]").click(); await voltou(); assert.equal(Number(ler().q), antes - n); console.log("ok 2 - separou " + n + ", saiu do estoque");
  assert.equal(await coluna(), 2); assert.match(await k.innerText(), /NO EVENTO/);
  // traz a coleta para hoje só nesta página (nada muda no banco)
  await a.route("**/rpc/almox_evento_lista*", async (r) => { const x = await r.fetch(), j = await x.json(); j.forEach((z) => { if (String(z.numero) === "43" && z.fase === "evento") z.fase = "retorno"; }); await r.fulfill({ response: x, json: j }); });
  await a.evaluate(() => AlmoxEventos.atualizar()); await k.filter({ hasText: "CONFERIR RETORNO" }).waitFor(); assert.equal(await coluna(), 0); await a.screenshot({ path: ".tmp/mev-quadro2.png" }); await k.click(); await c.waitFor(); assert.ok(!(await c.locator(".aev-linhas").innerText()).includes(String(n)), "conferência às cegas");
  await c.locator("[data-voltou]").fill(String(n - 4)); await c.locator("[data-concluir]").click(); await a.waitForSelector(".aev-aviso"); assert.equal(await c.locator("[data-voltou]").inputValue(), "");
  await c.locator("[data-voltou]").fill(String(n - 1)); await c.locator("[data-concluir]").click(); await c.locator("[data-motivo]").fill("Ficou no local"); await a.screenshot({ path: ".tmp/mev-retorno.png" });
  await c.locator("[data-concluir]").click(); await voltou(); assert.equal(Number(ler().q), antes - 1); console.log("ok 3 - segunda contagem e falta de 1 com motivo");
  await k.click(); await c.waitFor(); assert.match(await c.innerText(), /Faltou 1[\s\S]*Ficou no local/); await a.screenshot({ path: ".tmp/mev-concluido.png" });
  await c.locator("[data-apareceu]").click(); await a.waitForFunction(() => !document.querySelector("[data-apareceu]")); assert.equal(Number(ler().q), antes); console.log("ok 4 - apareceu, estoque igual ao começo");
  assert.deepEqual(nav.erros, []); console.log("sem erros na tela");
})().catch((e) => { console.error(String(e.message).slice(0, 800)); process.exitCode = 1; }).finally(async () => { await nav?.browser.close(); if (m0) { limpar(); console.log("desfeito; saldo", ler().q); } process.exit(); });
