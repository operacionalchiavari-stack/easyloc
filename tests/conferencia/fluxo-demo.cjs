// Conferência geral (dez/2026): um pedido do começo ao fim na empresa de DEMONSTRAÇÃO, cada etapa feita pela pessoa
// da função, pelas telas reais (arquivos do computador). Roda em passos e guarda o andamento em .tmp/conf-fluxo.json,
// para repetir um passo depois de corrigir um defeito.
// Uso: node tests/conferencia/fluxo-demo.cjs <passo|de-ate>   ex.: 1  |  1-3  |  novo (começa um pedido novo)
// Nunca roda na Chiavari: tudo usa a empresa Acervo Demonstração.
const K = require("./kit.cjs"), fs = require("fs"), path = require("path"), assert = require("node:assert/strict");
const C = K.C, EMP = C.EMPRESA;
// Cenário (noite de testes, 25/12/2026): FLUXO_CENARIO = arquivo .json com cliente, local, itens, datas, parcelas, contrato,
// modo da triagem e o que dá errado na volta. Sem ele, o cenário de sempre (pedido 106).
const CEN = process.env.FLUXO_CENARIO ? JSON.parse(fs.readFileSync(process.env.FLUXO_CENARIO, "utf8")) : null;
const arqEstado = process.env.FLUXO_ESTADO || path.join(C.raiz, ".tmp", "conf-fluxo.json");
const fotos = process.env.FLUXO_FOTOS || path.join(C.raiz, "outputs", "conferencia", "fluxo");
const D = CEN || {
  cliente: "Ateliê Flor de Lis", local: "Villa Itaipava", tipo: "Casamento",
  itens: [{ id: "4e06b6a4-e068-4fe7-a50f-ed4b6e2739a7", nome: "Argus", qtd: 6, ambiente: "Cerimônia" },
          { id: "75814d7e-8488-4c6a-aa42-870b5fee5ea0", nome: "Dior", qtd: 4, ambiente: "Mesa de convidados" }],
  faltas: [{ nome: "Argus", item: "4e06b6a4-e068-4fe7-a50f-ed4b6e2739a7", qtd: 1 }],
  modo: "manual", parcelas: 1, contrato: false,
};
D.faltas = D.faltas || []; D.modo = D.modo || "manual";
// item que falta na volta (pelo nome mostrado na tela)
const faltaDe = (texto) => { const f = D.faltas.find((x) => new RegExp(x.nome, "i").test(texto || "")); return f ? f.qtd : 0; };
const est = () => { try { return JSON.parse(fs.readFileSync(arqEstado, "utf8")); } catch { return {}; } };
const gravar = (e) => { fs.mkdirSync(path.dirname(arqEstado), { recursive: true }); fs.writeFileSync(arqEstado, JSON.stringify({ ...est(), ...e }, null, 1)); };
const dia = (n) => C.dia(n);
const achados = [];
const nota = (m) => { achados.push(m); console.log("  · " + m); };
fs.mkdirSync(fotos, { recursive: true });

async function abrirComo(email, rota, w = 1600) {
  const n = await K.navegadorDe(email, email.split("@")[0]);
  const p = await n.abrir(rota);
  await p.setViewportSize({ width: w, height: 950 });
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|favicon|net::|Google Maps|Geocod/i.test(m.text())) n.erros.push(rota + " (console): " + m.text().slice(0, 300)); });
  return { n, p, fim: async () => { if (n.erros.length) nota("erros na tela " + rota + ": " + n.erros.join(" | ").slice(0, 600)); await n.browser.close(); } };
}
function responsavel(etapaId) {
  const r = C.sql(`select u.email, f.nome from operacao_etapa_pessoas ep join funcionarios_acesso f on f.id=ep.funcionario_id join auth.users u on u.id=f.id where ep.etapa_id='${etapaId}' and ep.papel='responsavel' limit 1`)[0];
  if (!r) { console.log("  · etapa sem responsável com login; usando o padrão"); return null; }
  return r;
}
const foto = (p, nome) => p.screenshot({ path: path.join(fotos, nome + ".png") }).catch(() => {});
const q = (t) => C.sql(t);
// leituras repetidas (esperar algo mudar) direto pela API: o terminal do Supabase leva até 1 min por consulta com o computador cheio
const ped = async (id, cols) => (await C.admin.from("separacoes_pedidos").select(cols).eq("id", id).single()).data || {};

const PASSOS = {
  // 1. Comercial (Larissa): pedido novo na tela do pedido, itens pelo catálogo do pedido, pagamentos, Reservado, salvar
  async 1() {
    const { n, p, fim } = await abrirComo("larissa@acervodemo.com.br", "Modulos/Comercial/Pedidos/pedido.html");
    await p.waitForSelector(".pedido-entrada", { timeout: 60000 });
    await foto(p, "01a-abertura");
    // tela "Qual história vamos criar hoje?" → novo pedido
    const novo = p.locator(".pedido-entrada [data-entrada-novo], .pedido-entrada button:has-text('Novo')").first();
    if (await novo.count()) await novo.click().catch(() => {});
    await p.waitForFunction(() => typeof window.pedidoAdicionarDoCatalogo === "function" && window.__CONTEXT?.empresa_id, null, { timeout: 60000 });
    await p.fill("#clienteInput", D.cliente.slice(0, 8));
    await p.locator(`#clienteLista .autocomplete-item:has-text("${D.cliente}")`).first().click({ timeout: 20000 });
    await p.waitForFunction(() => document.getElementById("clienteIdHidden")?.value, null, { timeout: 10000 });
    if (!(await p.inputValue("#telefoneInput"))) await p.fill("#telefoneInput", "24992214580");
    await p.selectOption("#tipoEventoSelect", { label: D.tipo || "Casamento" }).catch(async () => { const v = await p.$$eval("#tipoEventoSelect option", (o) => o.map((x) => x.value).filter(Boolean)); await p.selectOption("#tipoEventoSelect", v[0]); });
    const E = est(); const evento = E.evento || dia(D.diaEvento ?? 46), entrega = E.entrega || dia((D.diaEvento ?? 46) - (D.antes ?? 1)), coleta = E.coleta || dia((D.diaEvento ?? 46) + (D.dias || 0) + (D.depois ?? 1)), eventoFim = D.dias ? dia((D.diaEvento ?? 46) + D.dias) : "";
    if (eventoFim) { await p.locator("button[data-modo=periodo]").first().click().catch(() => nota("não achei o botão Vários dias")); }
    await p.fill("#dataEvento", evento); await p.locator("#dataEvento").dispatchEvent("change");
    if (eventoFim) { await p.fill("#dataEventoFim", eventoFim).catch(() => nota("sem campo do último dia")); await p.locator("#dataEventoFim").dispatchEvent("change").catch(() => {}); }
    await p.fill("#dataEntrega", entrega); await p.locator("#dataEntrega").dispatchEvent("change"); await p.fill("#horaEntrega", D.horaEntrega || "08:00");
    await p.fill("#dataColeta", coleta); await p.locator("#dataColeta").dispatchEvent("change"); await p.fill("#horaColeta", D.horaColeta || "10:00");
    await p.fill("#localInput", D.local.slice(0, 6));
    await p.locator(`#localLista .autocomplete-item:has-text("${D.local}")`).first().click({ timeout: 20000 });
    await p.waitForFunction(() => document.getElementById("localIdHidden")?.value, null, { timeout: 10000 });
    await foto(p, "01b-dados");
    // catálogo do pedido
    await p.click(".comercial-trilha [data-etapa=catalogo]").catch(() => {});
    await p.waitForFunction(() => { const w = document.querySelector("iframe.pedido-catalogo-real")?.contentWindow; return w?.catalogAssistenteProjeto && typeof w.sincronizarPedidoCatalogo === "function"; }, null, { timeout: 120000 });
    const r1 = await p.evaluate(async (itens) => {
      const w = document.querySelector("iframe.pedido-catalogo-real").contentWindow; const res = [];
      for (const it of itens) { try { const r = await w.catalogAssistenteProjeto.quantidade({ item_id: it.id, quantidade: it.qtd, ambiente: it.ambiente }); res.push(r && r.erro ? it.nome + ": " + r.erro : null); } catch (e) { res.push(it.nome + ": " + e.message); } }
      await w.sincronizarPedidoCatalogo(); return res.filter(Boolean);
    }, D.itens);
    if (r1.length) nota("catálogo do pedido recusou: " + r1.join(" | "));
    await p.waitForTimeout(1500);
    await foto(p, "01c-catalogo");
    // lista completa
    await p.click(".comercial-trilha [data-etapa=lista]").catch(() => {});
    await p.waitForTimeout(2500);
    // serviços adicionais (o que entra no cronograma pede data e horário)
    for (const sv of D.servicos || []) {
      const fr = p.frameLocator("iframe.pedido-catalogo-real");
      await fr.locator('[data-cpj="add-servico"]').first().click({ timeout: 15000 }).catch(() => nota("lista: sem o botão + Serviço"));
      const dlg = fr.locator("dialog[open]").last();
      await dlg.waitFor({ timeout: 15000 }).catch(() => {});
      const radios = dlg.locator("input[name=servico]"); const nr = await radios.count();
      if (!nr) { nota("serviço: a janela não listou serviços"); continue; }
      await radios.nth(sv.i % nr).check(); await dlg.locator("input[name=quantidade]").fill(String(sv.qtd || 1));
      if (await dlg.locator("[data-servico-quando]:not([hidden])").count()) { await dlg.locator("input[name=data]").fill(entrega); await dlg.locator("input[name=hora]").fill("14:00"); }
      await dlg.locator("button[type=submit], button:has-text('Adicionar')").last().click(); await p.waitForTimeout(1500);
      if (await dlg.isVisible().catch(() => false)) { nota("serviço: a janela não fechou: " + (await dlg.innerText()).replace(/\s+/g, " ").slice(0, 160)); await dlg.locator("button:has-text('Cancelar')").click().catch(() => {}); }
    }
    await foto(p, "01d-lista");
    // financeiro: uma parcela com o total
    await p.click(".comercial-trilha [data-etapa=financeiro]");
    await p.waitForSelector(".pedido-etapa-financeiro:not([hidden])", { timeout: 20000 });
    await p.waitForTimeout(3000);
    if (D.desconto) { const d = p.locator("#descontoAreaLocacao"); if (await d.count()) { await d.fill(String(D.desconto).replace(".", ",")); await d.dispatchEvent("input"); await d.dispatchEvent("change"); await p.waitForTimeout(1500); } else nota("financeiro: sem o campo de desconto da locação"); }
    for (let i = 0; i < 3; i++) {
      const falta = await p.textContent("#pgResumoFaltaDistribuir").catch(() => "");
      if (/R\$\s*0,00/.test(falta)) break;
      await p.click("#cronogramaParcelas [data-pg-add]"); await p.waitForTimeout(800);
    }
    await foto(p, "01e-financeiro");
    // contrato: sem contrato neste teste (o contrato é testado à parte)
    await p.click(".comercial-trilha [data-etapa=contrato]").catch(() => {});
    await p.waitForTimeout(1200);
    if (D.contrato) {
      // cliente final do contrato (obrigatório para Reservado com contrato)
      const sim = p.locator("[data-tem-contrato='sim'], button:has-text('Sim')").first(); if (await sim.count()) await sim.click().catch(() => {});
      const nome = p.locator('[data-cf-pessoa] [data-cf="nome"]').first();
      if (await nome.count()) { await nome.fill(D.clienteFinal?.nome || "Ana Paula Ribeiro"); await p.locator('[data-cf-pessoa] [data-cf="documento"]').first().fill(D.clienteFinal?.cpf || "52998224725"); await p.waitForTimeout(800); }
      else nota("contrato: não achei o campo do cliente final");
    } else {
      const temContrato = p.locator("[data-tem-contrato='nao'], input[name=temContrato][value=nao], button:has-text('Não')").first();
      if (await temContrato.count()) await temContrato.click().catch(() => {});
    }
    await foto(p, "01f-contrato");
    await p.selectOption("#pedidoStatusComercial", D.status || "aprovado");
    if ((D.status || "aprovado") === "pre_reserva") { await p.waitForTimeout(600); await p.fill("#preReservaAte", dia(D.validade || 5)).catch(() => nota("pré-reserva: sem o campo Até")); await p.locator("#preReservaAte").dispatchEvent("change").catch(() => {}); }
    await p.evaluate(() => { window.__alertas = []; const o = window.alerta; window.alerta = (...a) => { window.__alertas.push(a.slice(0, 2).join(" · ")); return o?.(...a); }; });
    await p.click(".ct-avancar");
    for (let i = 0; i < 40; i++) {
      await p.waitForTimeout(700);
      const naoEnviar = p.locator("dialog[open] button:has-text('Não enviar'), .el-alert-confirm button:has-text('Não enviar')").first();
      if (await naoEnviar.isVisible().catch(() => false)) { await naoEnviar.click(); }
      if (await p.evaluate(() => window.__PEDIDO_ATUAL_ID)) break;
    }
    await p.waitForTimeout(2000);
    const id = await p.evaluate(() => window.__PEDIDO_ATUAL_ID);
    await foto(p, "01g-salvo");
    if (!id) { const a = await p.evaluate(() => (window.__alertas || []).join(" / ") + " | " + document.querySelector(".ct-erro")?.innerText); throw Error("pedido não salvo: " + a); }
    const ped = q(`select numero_pedido, status_comercial, valor_total from separacoes_pedidos where id='${id}'`)[0];
    console.log("ok 1 - pedido", ped.numero_pedido, ped.status_comercial, ped.valor_total);
    gravar({ pedidoId: id, numero: ped.numero_pedido, evento, entrega, coleta });
    await fim();
  },

  // 2. Triagem (Camila): abre o pedido pelo quadro, separação manual, Enter de linha em linha, finaliza
  async 2() {
    const E = est();
    const { p, fim } = await abrirComo("camila@acervodemo.com.br", "Modulos/Estoque/SeparacaoMateriais/separacao-materiais.html");
    await p.waitForSelector(".separacao-order-card", { timeout: 60000 }).catch(() => {});
    await p.click("#separacaoBuscaPedido"); await p.fill("#separacaoBuscaPedido", String(E.numero)); await p.waitForTimeout(1500);   // como a equipe faz: pesquisa o número
    await p.waitForSelector(`[data-pedido-id="${E.pedidoId}"], .separacao-card:has-text("Pedido ${E.numero}")`, { timeout: 60000 }).catch(() => nota("triagem: pedido " + E.numero + " não apareceu na fila"));
    await foto(p, "02a-fila");
    await p.locator(`[data-pedido-id="${E.pedidoId}"]`).first().click().catch(async () => p.locator(`text=Pedido ${E.numero}`).first().click());
    await p.waitForSelector("#separacaoModoModal:not(.hidden), #separacaoManualModal:not(.hidden), #separacaoUmCliqueModal:not(.hidden)", { timeout: 30000 });
    await foto(p, "02b-modo");
    if (await p.locator("#separacaoModoModal:not(.hidden)").count()) await p.click(`[data-separacao-modo="${D.modo === "um-clique" ? "um-clique" : "manual"}"]`);
    const conf = p.locator("dialog[open] button:has-text('Sim'), .el-alert-confirm .el-alert__actions button").last();
    if (await conf.isVisible().catch(() => false)) await conf.click();
    if (D.modo === "um-clique") {
      await p.waitForSelector("#separacaoUmCliqueModal:not(.hidden)", { timeout: 30000 });
      await foto(p, "02c-um-clique"); await p.click("#btnConfirmarUmCliqueSeparacao");
      for (let i = 0; i < 120; i++) { await p.waitForTimeout(1000); const ok = p.locator(".el-alert-confirm .el-alert__actions button").last(); if (await ok.isVisible().catch(() => false)) await ok.click().catch(() => {}); if ((await ped(E.pedidoId, "status")).status === "separado") break; }
      const r = await ped(E.pedidoId, "status, modo_separacao");
      await foto(p, "02d-final"); assert.equal(r.status, "separado", "triagem 1 clique: " + JSON.stringify(r));
      console.log("ok 2 - triagem 1 clique finalizada"); await fim(); return;
    }
    await p.waitForSelector("#separacaoManualModal:not(.hidden) [data-manual-qty]", { timeout: 30000 });
    await p.evaluate(() => { window.__alertas = []; const o = window.alerta; window.alerta = (...a) => { window.__alertas.push(new Date().toISOString().slice(11, 19) + " " + a.slice(0, 2).join(" · ")); return o?.(...a); }; });
    const campos = p.locator("#separacaoManualModal [data-manual-qty]:not(:disabled)");
    const nCampos = await campos.count();
    if (!nCampos) throw Error("triagem: nenhuma linha editável. Aviso: " + (await p.locator("#separacaoManualModal").innerText()).replace(/\s+/g, " ").slice(0, 200));
    for (let i = 0; i < nCampos; i++) {
      const c = campos.nth(i); const max = await c.getAttribute("max");
      await c.click(); await c.fill(String(max)); await c.press("Enter"); await p.waitForTimeout(900);
      const v = await campos.nth(i).inputValue(); if (v !== String(max)) nota("triagem: linha " + (i + 1) + " ficou com " + v + " depois de digitar " + max);
    }
    // linha que perdeu a quantidade: registra os avisos da tela e digita de novo
    await p.waitForTimeout(1500);
    for (let i = 0; i < nCampos; i++) { const c = campos.nth(i); const max = await c.getAttribute("max"); if ((await c.inputValue()) !== String(max)) { nota("triagem: linha " + (i + 1) + " com " + (await c.inputValue()) + " de " + max + "; avisos: " + (await p.evaluate(() => (window.__alertas || []).join(" / "))).slice(0, 300)); await c.click(); await c.fill(String(max)); await c.press("Tab"); await p.waitForTimeout(1500); } }
    // material de proteção: 1 por linha que pede (0 também é aceito)
    const capas = p.locator("#separacaoManualModal input[data-capas-campo]:visible:not(:disabled)");
    for (let i = 0; i < await capas.count(); i++) { await capas.nth(i).fill("1"); await capas.nth(i).dispatchEvent("change"); }
    await p.waitForTimeout(1500);
    await foto(p, "02c-manual");
    await p.click("#btnSalvarManualSeparacao");
    for (let i = 0; i < 20; i++) {
      await p.waitForTimeout(600);
      const ok = p.locator("dialog[open] [type=submit], .el-alert-confirm .el-alert__actions button").last();
      if (await ok.isVisible().catch(() => false)) await ok.click().catch(() => {});
      const r = await ped(E.pedidoId, "status");
      if (r.status === "separado") break;
    }
    const r = q(`select status, modo_separacao from separacoes_pedidos where id='${E.pedidoId}'`)[0];
    await foto(p, "02d-final");
    assert.equal(r.status, "separado", "triagem finalizada: " + JSON.stringify(r));
    console.log("ok 2 - triagem manual finalizada (" + nCampos + " linhas, modo " + r.modo_separacao + ")");
    await fim();
  },

  // 3. Expedição (Thiago) vê o pedido travado pelo Financeiro; Financeiro (Patrícia) registra a entrada no caixa físico
  async 3() {
    const E = est();
    { const { p, fim } = await abrirComo("thiago@acervodemo.com.br", "Modulos/Logistica/Expedicao/expedicao.html"); await p.waitForSelector(".separacao-order-card",{timeout:60000}).catch(()=>{}); await p.click("#expBusca").catch(()=>{}); await p.fill("#expBusca", String(E.numero)).catch(()=>{}); await p.waitForTimeout(1500);
      await p.waitForTimeout(9000); await foto(p, "03a-expedicao-travada");
      const card = p.locator(`.separacao-order-card[data-pedido-id="${E.pedidoId}"], .separacao-order-card[data-pedido="${E.pedidoId}"]`).first().or(p.locator(".separacao-order-card").filter({ hasText: new RegExp("\\b" + E.numero + "\\b") }).first());
      const txt = (await card.innerText().catch(() => "")).replace(/\s+/g, " ");
      const travado = await card.evaluate((c) => c.classList.contains("is-bloqueado-fin") || !!c.querySelector(".exp-aviso-fin, [data-motivo]")).catch(() => false);
      if (!travado) nota("expedição: o cartão do pedido não aparece travado pelo Financeiro (" + txt.slice(0, 120) + ")");
      await fim(); }
    const { p, fim } = await abrirComo("patricia@acervodemo.com.br", "Modulos/Financeiro/financeiro.html?aba=receber");
    await p.waitForTimeout(8000); await foto(p, "03b-a-receber");
    const tt = q(`select id, aberto valor from fin_receber where pedido_id='${E.pedidoId}' and status<>'cancelado' and aberto>0.004 order by vencimento`);
    const t = tt[0]; if (!t) throw Error("pedido sem contas a receber em aberto");
    const conta = q(`select id from fin_contas where empresa_id='${EMP}' and tipo='caixa' and ativo limit 1`)[0];
    const r = await p.evaluate(async ({ emp, conta, t, hoje }) => {
      const { data, error } = await window.supabaseClient.rpc("fin_caixa_lancar", { p_empresa: emp, p_conta: conta, p_data: hoje, p_valor: Number(t.valor), p_descricao: "Pagamento do pedido (conferência)", p_acao: { tipo: "baixar", titulos: [{ tipo: "receber", id: t.id, valor: Number(t.valor) }], resumo: "Recebimento do pedido" } });
      return error ? { erro: error.message } : { ok: data };
    }, { emp: EMP, conta: conta.id, t, hoje: dia(0) });
    assert.ok(r.ok !== undefined, "caixa: " + r.erro);
    for (const t2 of tt.slice(1)) { const r2 = await p.evaluate(async ({ emp, conta, t, hoje }) => { const { error } = await window.supabaseClient.rpc("fin_caixa_lancar", { p_empresa: emp, p_conta: conta, p_data: hoje, p_valor: Number(t.valor), p_descricao: "Parcela do pedido (conferência)", p_acao: { tipo: "baixar", titulos: [{ tipo: "receber", id: t.id, valor: Number(t.valor) }], resumo: "Recebimento do pedido" } }); return error?.message; }, { emp: EMP, conta: conta.id, t: t2, hoje: dia(0) }); if (r2) nota("caixa (parcela " + t2.id + "): " + r2); }
    await p.reload(); await p.waitForTimeout(8000); await foto(p, "03c-recebido");
    const sit = q(`select pedido_pagamento_situacao('${E.pedidoId}','carregamento') s`)[0].s;
    assert.ok(sit.liberada, "carregamento liberado depois do pagamento: " + JSON.stringify(sit));
    console.log("ok 3 - pagamento de " + t.valor + " pelo caixa; carregamento liberado");
    await fim();
  },

  // 4. Carregamento (Thiago): conferência por quantidade (separado no modo manual), escolha do caminhão
  async 4() {
    const E = est();
    const { p, fim } = await abrirComo("thiago@acervodemo.com.br", "Modulos/Logistica/Conferencia/conferencia.html?pedido=" + E.pedidoId + "&etapa=carregamento&de=expedicao");
    await p.waitForSelector(".cf-qtd-input", { timeout: 40000 });
    await p.waitForTimeout(1500); await foto(p, "04a-carregamento");
    const inputs = p.locator(".cf-qtd-input");
    const n = await inputs.count();
    for (let i = 0; i < n; i++) { const max = await inputs.nth(i).getAttribute("max"); await inputs.nth(i).fill(String(max)); await inputs.nth(i).press("Enter"); }
    const capas = p.locator("input[data-capas-campo]:visible:not(:disabled)");
    for (let i = 0; i < await capas.count(); i++) { await capas.nth(i).fill("1"); await capas.nth(i).dispatchEvent("change"); }
    await p.waitForTimeout(800); await foto(p, "04b-preenchido");
    await p.evaluate(() => { window.__alertas = []; const o = window.alerta; window.alerta = (...a) => { window.__alertas.push(a.slice(0, 2).join(" · ")); return o?.(...a); }; });
    await p.click("#cfQtdConfirmar");
    for (let i = 0; i < 30; i++) {
      await p.waitForTimeout(700);
      const esc = p.locator("dialog.cf-escolha-caminhao[open]");
      if (await esc.isVisible().catch(() => false)) {
        await foto(p, "04c-caminhao");
        if (!(await esc.locator("input[type=radio]:checked").count())) { const livres = esc.locator("label.cf-escolha-item:has(input:not(:disabled))"); if (!(await esc.locator("label.is-programado:has(input:disabled)").count())) nota("carregamento: o caminhão programado não veio marcado"); await livres.first().click(); }
        await esc.locator("[data-ok]").click(); continue;
      }
      const conf = p.locator("dialog.cf-confirmacao[open] [type=submit], .el-alert-confirm .el-alert__actions button").last();
      if (await conf.isVisible().catch(() => false)) { await conf.click(); continue; }
      const r = await ped(E.pedidoId, "operacao"); if (r.operacao?.carregamento?.concluido_em) break;
    }
    await p.waitForTimeout(1500); await foto(p, "04d-carregado");
    const r = q(`select status_operacional, operacao->'carregamento' c from separacoes_pedidos where id='${E.pedidoId}'`)[0];
    if (!r.c?.concluido_em) nota("avisos da tela: " + (await p.evaluate(() => (window.__alertas || []).join(" / "))));
    assert.ok(r.c?.concluido_em, "carregamento concluído: " + JSON.stringify(r).slice(0, 300));
    console.log("ok 4 - carregamento conferido (" + n + " linhas), status " + r.status_operacional + ", caminhões " + JSON.stringify(r.c.caminhoes || r.c.cargas || "").slice(0, 120));
    await fim();
  },
  // 5. Montagem (Bruno, responsável): App do Montador pela conta do sistema, foto da equipe, conferência da entrega, encerrar
  async 5() {
    const E = est();
    const et = q(`select id from operacao_etapas where pedido_id='${E.pedidoId}' and tipo='montagem' and servico_ref is null`)[0];
    const resp = responsavel(et.id) || { email: "bruno@acervodemo.com.br", nome: "Bruno Lacerda" };
    const n = await K.navegadorDe(resp.email, resp.nome);
    await n.ctx.grantPermissions(["geolocation"]); await n.ctx.setGeolocation({ latitude: -22.3989, longitude: -43.1301, accuracy: 15 });
    const p = await n.abrir("Modulos/Chiavari/Cronograma/montador.html?app=1");
    await p.setViewportSize({ width: 412, height: 900 });
    await p.locator("#telaInicio.ativa").waitFor({ timeout: 60000 });
    await p.waitForTimeout(2500); await foto(p, "05a-app-inicio");
    const cartao = p.locator(`#telaInicio .etapa[onclick*="${et.id}"]`).first();
    if (!(await cartao.count())) {
      const txt = (await p.locator("#telaInicio").innerText()).replace(/\s+/g, " ").slice(0, 400);
      if ((new Date(E.entrega) - Date.now()) / 864e5 < 6) nota("app do montador: a montagem do pedido " + E.numero + " não aparece no início. Tela: " + txt);  // o app mostra só os próximos 7 dias
      // tenta pelo endereço direto
      await p.goto(p.url().split("?")[0] + "?app=1&etapa=" + et.id);
      await p.waitForTimeout(4000);
    } else if ((D.servicos || []).length) { await p.goto(p.url().split("?")[0] + "?app=1&etapa=" + et.id); await p.waitForTimeout(4000); }
    else await cartao.click();
    await p.locator("#telaEtapa.ativa").waitFor({ timeout: 30000 });
    await p.waitForTimeout(1500); await foto(p, "05b-etapa");
    await p.click('[data-etapa-aba="equipe"]').catch(() => {}); await p.click('[data-eq-aba="equipe"]').catch(() => {});
    await p.waitForTimeout(2000);
    if (!(await p.locator("#passo_equipe.concluido").count())) {
      await p.locator("#regFotoEquipe input").setInputFiles(path.join(C.raiz, "slide2.jpg"));
      await p.waitForSelector("#regFotoEquipe.tem", { timeout: 20000 });
      await p.getByRole("button", { name: "Enviar foto da equipe", exact: true }).click();
      await p.waitForSelector("#passo_equipe.concluido", { timeout: 40000 });
    }
    await foto(p, "05c-equipe");
    await p.click('[data-etapa-aba="lista"]');
    await p.locator(".entrega-item").first().waitFor({ timeout: 30000 });
    const linhas = p.locator(".entrega-item");
    const nl = await linhas.count();
    for (let i = 0; i < nl; i++) {
      const l = linhas.nth(i);
      const todos = l.locator("button:has-text('Todos')");
      if (await todos.count()) await todos.first().click();
      else { const t = (await l.innerText()).match(/(?:Previsto|Esperado|Saiu|Enviado)\D*(\d+)/i); await l.locator("[data-entregue]").fill(t ? t[1] : "1"); }
    }
    await foto(p, "05d-lista");
    await p.getByRole("button", { name: "Salvar conferência", exact: true }).click();
    await p.waitForSelector(".conferencia-enviada", { timeout: 30000 });
    await p.waitForTimeout(1500); await foto(p, "05e-conferida");
    await p.click('[data-etapa-aba="equipe"]').catch(() => {}); await p.waitForTimeout(1000);
    const enc = p.locator(".encerrar-evento");
    if (await enc.isVisible().catch(() => false)) { await enc.click(); await p.waitForTimeout(1200); const ok = p.locator("#folha button:has-text('Encerrar'), .el-alert-confirm .el-alert__actions button").last(); if (await ok.isVisible().catch(() => false)) await ok.click(); await p.waitForTimeout(3000); }
    else nota("app do montador: botão Encerrar montagem não apareceu depois da conferência");
    await foto(p, "05f-encerrada");
    const r = q(`select tipo, dados->>'enviado' env from operacao_registros where etapa_id='${et.id}' order by tipo`);
    const ap = q(`select status from operacao_apontamentos where etapa_id='${et.id}' order by inicio desc limit 1`)[0];
    console.log("ok 5 - montagem: " + nl + " linhas conferidas; registros " + r.map((x) => x.tipo).join(",") + "; apontamento " + (ap?.status || "—"));
    if (n.erros.length) nota("erros no app do montador: " + n.erros.join(" | ").slice(0, 600));
    if (n.falhas.length) nota("consultas que falharam no app: " + [...new Set(n.falhas)].join(" | ").slice(0, 600));
    await n.browser.close();
  },
  // 7. Desmontagem (Rodrigo, responsável): foto da equipe, lista conferida, contagem (falta 1 Cadeira Argus), concluir
  async 7() {
    const E = est();
    const et = q(`select id from operacao_etapas where pedido_id='${E.pedidoId}' and tipo='desmontagem' and servico_ref is null`)[0];
    const resp = responsavel(et.id) || { email: "rodrigo@acervodemo.com.br", nome: "Rodrigo Teixeira" };
    const n = await K.navegadorDe(resp.email, resp.nome);
    await n.ctx.grantPermissions(["geolocation"]); await n.ctx.setGeolocation({ latitude: -22.3989, longitude: -43.1301, accuracy: 15 });
    const p = await n.abrir("Modulos/Chiavari/Cronograma/montador.html?app=1");
    await p.setViewportSize({ width: 412, height: 900 });
    p.on("dialog", (d) => d.accept());
    await p.locator("#telaInicio.ativa").waitFor({ timeout: 60000 });
    await p.waitForTimeout(2500); await foto(p, "07a-app-inicio");
    const cartao = p.locator(`#telaInicio .etapa[onclick*="${et.id}"]`).first();
    if (!(await cartao.count()) && (new Date(E.coleta) - Date.now()) / 864e5 < 6) nota("desmontagem: o pedido não aparece no início do app do Rodrigo: " + (await p.locator("#telaInicio").innerText()).replace(/\s+/g, " ").slice(0, 300));
    if ((D.servicos || []).length || !(await cartao.count())) { await p.goto(p.url().split("?")[0] + "?app=1&etapa=" + et.id); await p.waitForTimeout(4000); } else await cartao.click();
    await p.waitForTimeout(1500);
    const confirma = p.locator("#folha button:has-text('Abrir'), #folha button:has-text('Continuar'), .el-alert-confirm .el-alert__actions button").last();
    if (await confirma.isVisible().catch(() => false)) { nota("desmontagem: aviso ao abrir etapa de outro dia (" + (await p.locator("#folha, .el-alert").first().innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 160) + ")"); await confirma.click(); }
    await p.locator("#telaEtapa.ativa").waitFor({ timeout: 30000 });
    await p.click('[data-etapa-aba="equipe"]').catch(() => {}); await p.click('[data-eq-aba="equipe"]').catch(() => {});
    await p.waitForTimeout(2000); await foto(p, "07b-etapa");
    if (!(await p.locator("#passo_equipe.concluido").count())) {
      await p.locator("#regFotoEquipe input").setInputFiles(path.join(C.raiz, "slide2.jpg"));
      await p.waitForSelector("#regFotoEquipe.tem", { timeout: 20000 });
      await p.getByRole("button", { name: "Enviar foto da equipe", exact: true }).click();
      await p.waitForSelector("#passo_equipe.concluido", { timeout: 40000 }).catch(async () => { await foto(p, "07x-erro"); throw Error("foto da equipe: " + await p.locator("#toast").innerText().catch(() => "")); });
    }
    for (const aba of ["lista", "equipe", "registros"]) { if (await p.locator("#passo_conferida button:has-text('Enviar todas as páginas')").isVisible().catch(() => false)) break; await p.click(`[data-etapa-aba="${aba}"]`).catch(() => {}); await p.waitForTimeout(800); }
    if (!(await p.locator("#passo_conferida.concluido").count())) {
      await p.locator("#regPaginaInput").setInputFiles(path.join(C.raiz, "slide2.jpg"));
      await p.waitForTimeout(1500);
      await p.locator("#passo_conferida button:has-text('Enviar todas as páginas')").click();
      await p.locator("#folha button:has-text('Sim, enviar')").click({ timeout: 10000 });
      await p.waitForSelector("#passo_conferida.concluido", { timeout: 40000 });
    }
    for (const aba of ["equipe", "lista"]) { await p.click(`[data-etapa-aba="${aba}"]`).catch(() => {}); await p.waitForTimeout(1500); if (await p.locator("#regContagemItens .contagem-qtd").first().isVisible().catch(() => false)) break; }
    await foto(p, "07b2-contagem-aba");
    await p.locator("#regContagemItens .contagem-qtd").first().waitFor({ timeout: 30000 });
    const campos = p.locator("#regContagemItens .contagem-qtd");
    const nc = await campos.count(); const conta = [];
    for (let i = 0; i < nc; i++) {
      const bloco = p.locator("#regContagemItens .contagem-linha").nth(i);
      const t = await bloco.innerText(); const saiu = Number((t.match(/Saiu:\s*(\d+)/) || [])[1] || 0);
      const volta = Math.max(0, saiu - faltaDe(t.split("\n")[0])); conta.push(t.split("\n")[0].slice(0, 30) + " " + volta + "/" + saiu);
      await campos.nth(i).fill(String(volta));
    }
    await foto(p, "07c-contagem");
    await p.click("#regBtnContagem");
    await p.waitForTimeout(800); if (await p.locator("#folha .acoes button").first().isVisible().catch(() => false)) { nota("contagem: pergunta antes de enviar: " + (await p.locator("#folha").innerText()).replace(/\s+/g, " ").slice(0, 200)); await p.locator("#folha .acoes button").first().click(); }
    await p.waitForSelector("#passo_contagem.concluido", { timeout: 40000 }).catch(async () => { await foto(p, "07x-contagem"); throw Error("contagem: " + await p.locator("#toast").innerText().catch(() => "")); });
    await p.waitForFunction(() => !document.getElementById("regBtnConcluir")?.disabled, null, { timeout: 30000 });
    await p.click("#regBtnConcluir");
    await p.waitForTimeout(800);
    const sim = p.locator("#folha .acoes button:has-text('Concluir')").first();
    if (await sim.isVisible().catch(() => false)) await sim.click();
    await p.waitForSelector("#passo_conclusao.concluido", { timeout: 40000 }).catch(() => nota("desmontagem: o passo Concluir não ficou concluído"));
    await p.waitForTimeout(2000); await foto(p, "07d-concluida");
    const r = q(`select tipo from operacao_registros where etapa_id='${et.id}' order by tipo`).map((x) => x.tipo);
    console.log("ok 7 - desmontagem: contagem " + conta.join("; ") + " · registros " + r.join(","));
    if (n.erros.length) nota("erros no app (desmontagem): " + n.erros.join(" | ").slice(0, 600));
    if (n.falhas.length) nota("consultas que falharam (desmontagem): " + [...new Set(n.falhas)].join(" | ").slice(0, 600));
    await n.browser.close();
  },

  // 9. Descarregamento (Thiago) e 10. Triagem da volta (Camila): conferência por quantidade; volta 1 Cadeira Argus a menos
  async 9() { await conferirVolta("thiago@acervodemo.com.br", "descarregamento", "09"); },
  async 10() { await conferirVolta("camila@acervodemo.com.br", "retorno", "10"); },

  // 11. Gestão do acervo (Camila): contagem geral da Cadeira Argus (a peça não está no galpão) e confirmar a perda
  async 11() {
    const E = est();
    if (!D.faltas.length) { console.log("ok 11 - sem faltas neste cenário"); return; }
    const { n, p, fim } = await abrirComo("camila@acervodemo.com.br", "Modulos/Estoque/Acervo/acervo.html?aba=divergencias");
    p.on("dialog", (d) => d.accept());
    await p.waitForSelector("[data-contar], [data-confirmar-item]", { timeout: 60000 }).catch(async () => { await foto(p, "11x"); throw Error("divergências: " + (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300)); });
    await p.waitForTimeout(1500); await foto(p, "11a-divergencias");
    // quanto o galpão deveria ter (calculado pelo próprio sistema) menos a peça que sumiu
    const dados = await p.evaluate(async (emp) => (await window.supabaseClient.rpc("acervo_divergencias", { p_empresa: emp })).data, EMP);
    if (!D.faltas.length) { console.log("ok 11 - sem faltas neste cenário"); await fim(); return; }
    for (const F of D.faltas) {
    const cont = (dados.contagens || dados.pendentes || []).find((c) => c.item_id === F.item) || {};
    const deveria = Number(q(`select greatest(coalesce(estoque_total,0)-coalesce(estoque_manutencao,0)-acervo_pecas_fora('${EMP}',id),0) d from itens where id='${F.item}'`)[0].d);
    const form = p.locator(`[data-contar="${cont.id}"]`);
    if (await form.count()) { await form.locator("input").fill(String(Math.max(0, deveria - F.qtd))); await foto(p, "11b-contagem"); await form.locator("button").click(); await p.waitForTimeout(3000); }
    else nota("acervo: não achei o formulário da contagem geral da Cadeira Argus (contagem " + JSON.stringify(cont).slice(0, 200) + ")");
    await foto(p, "11c-depois-contagem");
    const conf = p.locator(`[data-confirmar-item="${F.item}"]`);
    await conf.waitFor({ timeout: 30000 });
    for (const sel of await conf.locator("select[data-motivo-grupo]").all()) { const ops = await sel.locator("option").evaluateAll((o) => o.map((x) => x.value).filter(Boolean)); if (ops.length) await sel.selectOption(ops[0]); }
    await foto(p, "11d-motivo");
    await conf.locator("button").last().click();
    await p.waitForTimeout(1500);
    const ok = p.locator(".el-alert-confirm .el-alert__actions button, dialog[open] [type=submit]").last();
    if (await ok.isVisible().catch(() => false)) await ok.click();
    await p.waitForTimeout(4000); await foto(p, "11e-resolvida");
    }
    const r = q(`select resultado, resolvida_em is not null r, segunda_contagem from operacao_ocorrencias where pedido_id='${E.pedidoId}' and tipo='falta'`);
    console.log("ok 11 - divergências " + JSON.stringify(r));
    await fim();
  },

  // 12. Posição final (Patrícia): cobra a cadeira perdida, decide o BV se houver e confirma
  async 12() {
    const E = est();
    const { p, fim } = await abrirComo("patricia@acervodemo.com.br", "Modulos/Financeiro/financeiro.html?aba=posicao");
    await p.waitForSelector(".pf-lista", { timeout: 60000 });
    await p.waitForTimeout(3000);
    const item = p.locator(`.pf-lista [data-id="${E.pedidoId}"]`);
    if (!(await item.count())) { await foto(p, "12x"); throw Error("posição final: o pedido não está na lista: " + (await p.locator(".pf-lista").innerText()).replace(/\s+/g, " ").slice(0, 300)); }
    await item.click(); await p.waitForSelector(".pf-cabecalho", { timeout: 30000 }); await p.waitForTimeout(2500);
    await foto(p, "12a-posicao");
    // cada linha de ocorrência: cobrar (avaria/perda) ou dar crédito (não entregue)
    for (const g of await p.locator(".pf-cobrar-botoes").all()) { const b = g.locator("button").first(); if ((await b.getAttribute("aria-pressed")) !== "true") await b.click(); }
    const bv = p.locator("[data-bv-decisao], .pf-bv button:has-text('Sim')").first();
    if (await bv.isVisible().catch(() => false)) { await bv.click(); nota("posição final: decisão do BV pedida"); }
    const venc = p.locator("[data-pf-vencimento-receber]:visible");
    if (await venc.count()) await venc.fill(dia(10));
    const dataBv = p.locator("[data-bv-data-pagamento]:visible");
    if (await dataBv.count()) await dataBv.fill(dia(15));
    await foto(p, "12b-decidido");
    await p.click("[data-confirmar]");
    await p.waitForTimeout(1200);
    const ok = p.locator(".el-alert-confirm .el-alert__actions button:has-text('Confirmar'), dialog[open] button:has-text('Confirmar')").last();
    if (await ok.isVisible().catch(() => false)) await ok.click();
    await p.waitForTimeout(4000); await foto(p, "12c-confirmada");
    const erro = await p.locator(".pf-erro:not([hidden])").innerText().catch(() => "");
    const r = q(`select status from fin_posicoes_finais where pedido_id='${E.pedidoId}' order by versao desc limit 1`)[0];
    if (!r || r.status !== "confirmado") nota("posição final: " + (erro || "não confirmou") );
    assert.ok(r?.status === "confirmado", "posição final confirmada: " + JSON.stringify(r) + " " + erro);
    const cob = q(`select descricao, valor, status from fin_receber where pedido_id='${E.pedidoId}' and status<>'cancelado' order by vencimento`);
    console.log("ok 12 - posição final confirmada; contas a receber " + JSON.stringify(cob));
    await fim();
  },

  // 13. Pós-venda (Larissa): abre a ligação do cliente e registra as respostas
  async 13() {
    const E = est();
    // a ligação nasce quando a lista do Pós-venda é aberta (posvenda_gerar): abre a tela e só então confere
    const { p, fim } = await abrirComo("larissa@acervodemo.com.br", "Modulos/Chiavari/Feedback/feedback.html");
    let c;
    for (let i = 0; i < 12 && !c; i++) {
      await p.waitForTimeout(5000);
      const lig = (await C.admin.from("posvenda_contato_pedidos").select("contato_id").eq("pedido_id", E.pedidoId)).data?.[0];
      if (lig) c = (await C.admin.from("posvenda_contatos").select("id, disponivel_em").eq("id", lig.contato_id).single()).data;
    }
    assert.ok(c, "pós-venda criado para o pedido");
    const linha = p.locator(`[data-abrir-lig="${c.id}"]`).first();
    await linha.waitFor({ timeout: 60000 }).catch(async () => { await foto(p, "13x"); throw Error("pós-venda: a ligação não aparece"); });
    await p.waitForTimeout(1500); await foto(p, "13a-lista");
    await linha.click(); await p.waitForTimeout(2500); await foto(p, "13b-ligacao");
    // responde cada pergunta (aba por aba) com a primeira opção
    const abas = p.locator("[data-form-aba], #pvFormulario [role=tab]");
    const na = await abas.count();
    for (let a = 0; a < Math.max(na, 1); a++) {
      if (na) await abas.nth(a).click().catch(() => {});
      await p.waitForTimeout(300);
      for (const fs of await p.locator("#pvFormulario [data-perg]:visible").all()) { const i = fs.locator("input").first(); if (await i.count() && !(await fs.locator("input:checked").count())) await i.check({ force: true }); }
    }
    const obs = p.locator('#pvFormulario [name="__obs"]');
    if (await obs.count()) { if (na) await abas.last().click().catch(() => {}); await obs.fill("Cliente gostou; avisado sobre a cadeira não encontrada.").catch(() => {}); }
    await foto(p, "13c-respondido");
    await p.locator("#pvFormulario button[type=submit]:visible, #pvFormulario button:visible:has-text('Salvar ligação')").first().click();
    await p.waitForTimeout(3000); await foto(p, "13d-salvo");
    const erro = await p.locator("#pvFormErro").innerText().catch(() => "");
    const r = q(`select status, atencao from posvenda_contatos where id='${c.id}'`)[0];
    if (r.status !== "concluido") nota("pós-venda: " + (erro || "não concluiu"));
    assert.equal(r.status, "concluido", "ligação registrada: " + erro);
    console.log("ok 13 - pós-venda registrado (atenção: " + r.atencao + ")");
    await fim();
  },

  // 6/9. Entrega e coleta (Marcelo, logística): Painel Logístico › Entrega/Coleta, confere e confirma
  async 6() { await confirmarEtapa("entrega", "06"); },
  async 8() { await confirmarEtapa("coleta", "08"); },
};

async function conferirVolta(email, etapa, pref) {
  const E = est();
  if ((await ped(E.pedidoId, "operacao")).operacao?.[etapa]?.concluido_em) { console.log("ok - " + etapa + " já estava concluído"); return; }
  const { p, fim } = await abrirComo(email, "Modulos/Logistica/Conferencia/conferencia.html?pedido=" + E.pedidoId + "&etapa=" + etapa + "&de=expedicao");
  await p.waitForSelector(".cf-qtd-input", { timeout: 40000 }).catch(async () => { await foto(p, pref + "x"); throw Error(etapa + ": a lista não abriu: " + (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300)); });
  p.on("crash", () => nota(etapa + ": a página travou (crash) — passo " + pref));
  await p.waitForTimeout(1500); await foto(p, pref + "a-" + etapa);
  const carregado = {}; for (const it of (q(`select operacao->'carregamento'->'itens' i from separacoes_pedidos where id='${E.pedidoId}'`)[0]?.i || [])) carregado[it.chave] = { n: Number(it.conferido) || 0, nome: it.item };
  const faltasUsadas = {}, decisoes = {};
  const preencher = async () => {
    const linhas = p.locator(".cf-qtd-input");
    for (let i = 0; i < await linhas.count(); i++) {
      const inp = linhas.nth(i); if (await inp.isDisabled() || await inp.getAttribute("readonly") !== null) continue;
      const nome = await inp.getAttribute("aria-label"), ch = await inp.getAttribute("data-chave");
      const base = carregado[ch]; if (!base) nota(etapa + ": linha sem registro no carregamento (" + nome + ")");
      // pedido em mais de um caminhão: cada caminhão tem a sua quantidade (coluna do caminhão, "N unidade(s)")
      const linhaTxt = await inp.evaluate((e) => (e.closest("tr, .cf-qtd-linha, [data-chave]")?.innerText || "").replace(/\s+/g, " "));
      const mCam = linhaTxt.match(/(\d+) unidade\(s\)(?! por)/);
      const nomeF = base?.nome || nome; const jaFaltou = faltasUsadas[nomeF] || 0;
      const total = mCam ? Number(mCam[1]) : (base?.n ?? 0);
      const chaveDec = ch + "|" + ((linhaTxt.match(/\b[A-Z]{3}\d[A-Z0-9]\d{2}\b/) || [""])[0]);   // mesma linha e caminhão: mesma conta (2ª contagem)
      if (!(chaveDec in decisoes)) { const tirar = Math.min(total, Math.max(0, faltaDe(nomeF) - jaFaltou)); faltasUsadas[nomeF] = jaFaltou + tirar; decisoes[chaveDec] = Math.max(0, total - tirar); }
      const v = decisoes[chaveDec]; await inp.fill(String(v)); await inp.press("Enter");
    }
    const capas = p.locator("input[data-capas-campo]:visible:not(:disabled)");
    for (let i = 0; i < await capas.count(); i++) { if (!(await capas.nth(i).inputValue())) { await capas.nth(i).fill("1"); await capas.nth(i).dispatchEvent("change"); } }
  };
  await preencher();
  await p.waitForTimeout(800); await foto(p, pref + "b-preenchido");
  let segunda = 0;
  for (let i = 0; i < 40; i++) {
    const r = await ped(E.pedidoId, "operacao"); if (r.operacao?.[etapa]?.concluido_em) break;
    const seg = p.locator("dialog[open] button:has-text('Começar a segunda contagem')");
    if (await seg.isVisible().catch(() => false)) { segunda++; await foto(p, pref + "c-segunda"); await seg.click(); await p.waitForTimeout(1000); await preencher(); continue; }
    const conf = p.locator("dialog[open] [type=submit], dialog[open] [data-ok], .el-alert-confirm .el-alert__actions button").last();
    if (await conf.isVisible().catch(() => false)) { await conf.click(); await p.waitForTimeout(800); continue; }
    const fin = p.locator("[data-finalizar-pendencias]:visible");
    if (await fin.count()) { await foto(p, pref + "c2-finalizar"); await fin.first().click({ timeout: 5000 }).catch(() => {}); await p.waitForTimeout(1500); continue; }
    const esc = p.locator("dialog.cf-escolha-caminhao[open]");
    if (await esc.isVisible().catch(() => false)) {
      if (!(await esc.locator("input[type=radio]:checked").count())) await esc.locator("label.cf-escolha-item:has(input:not(:disabled))").first().click();
      await esc.locator("[data-ok]").click(); await p.waitForTimeout(1500); continue;
    }
    const prox = p.locator("button:has-text('Concluir 2º caminhão'), button:has-text('Concluir 3º caminhão')").first();
    if (await prox.isVisible().catch(() => false)) {
      if (!(await prox.isEnabled().catch(() => false))) { await preencher(); await p.waitForTimeout(800); }
      if (await prox.isEnabled().catch(() => false)) { await foto(p, pref + "c3-proximo-caminhao"); await prox.click(); await p.waitForTimeout(1500); continue; }
    }
    const btn = p.locator("#cfQtdConfirmar");
    if (i % 3 === 0 && await btn.isVisible().catch(() => false) && await btn.isEnabled().catch(() => false)) await btn.click();
    await p.waitForTimeout(800);
  }
  await p.waitForTimeout(1500); await foto(p, pref + "d-concluido");
  const r = q(`select status_operacional, operacao->'${etapa}' c from separacoes_pedidos where id='${E.pedidoId}'`)[0];
  assert.ok(r.c?.concluido_em, etapa + " concluído: " + JSON.stringify(r).slice(0, 300));
  const div = q(`select tipo, esperado, conferido, (resolvida_em is not null) resolvida from operacao_ocorrencias where pedido_id='${E.pedidoId}' and etapa='${etapa}'`);
  console.log("ok - " + etapa + " concluído (" + (segunda ? "com 2ª contagem" : "sem 2ª contagem") + "), status " + r.status_operacional + "; divergências: " + JSON.stringify(div));
  await fim();
}

async function confirmarEtapa(etapa, pref) {
  const E = est();
  const { p, fim } = await abrirComo("marcelo@acervodemo.com.br", "Modulos/Logistica/PainelLogistico/painel-logistico.html");
  await p.waitForSelector("#plTabEntrega", { timeout: 60000 });
  const aba = etapa === "entrega" ? "#plTabEntrega" : "#plTabColeta";
  await p.waitForTimeout(4000);
  for (let i = 0; i < 10 && (await p.getAttribute(aba, "aria-selected")) !== "true"; i++) { await p.click(aba); await p.waitForTimeout(1000); }
  await p.waitForTimeout(1500); await p.click("#plBusca"); await p.waitForTimeout(300); await p.fill("#plBusca", E.numero); await p.locator("#plBusca").dispatchEvent("input");
  const card = p.locator(`#ecPedidos [data-pedido="${E.pedidoId}"][data-operacao="${etapa}"]:visible`).first();
  await p.waitForTimeout(2500); await foto(p, pref + "0-lista");
  await card.waitFor({ timeout: 40000 }).catch(async () => { nota(etapa + ": o pedido não aparece na lista. Lista: " + (await p.locator("#ecPedidos").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300)); });
  await card.click();
  await p.waitForSelector("#ecForm", { timeout: 40000 });
  await p.waitForTimeout(2500); await foto(p, pref + "a-" + etapa);
  // confere o que veio preenchido; o que estiver vazio recebe o previsto
  const vazios = await p.evaluate((ent) => {
    const r = []; document.querySelectorAll("#ecForm tr[data-item-index]").forEach((tr) => {
      const prev = Number(tr.querySelector(".ec-num")?.textContent || 0);
      const nome = tr.querySelector("strong")?.textContent;
      tr.querySelectorAll("input[type=number]").forEach((inp, k) => { if (inp.value === "") { inp.value = k === 0 ? String(prev) : "0"; inp.dispatchEvent(new Event("input", { bubbles: true })); inp.dispatchEvent(new Event("change", { bubbles: true })); r.push(nome + "#" + k); } });
    }); return r;
  }, etapa === "entrega");
  if (vazios.length && etapa === "entrega") nota("entrega: campos não vieram preenchidos pelo App do Montador: " + vazios.join(", "));
  // motivo nas linhas com diferença (a primeira opção da lista) e foto quando a linha pedir
  const motivos = p.locator('#ecForm select[name="motivo"]:visible');
  for (let i = 0; i < await motivos.count(); i++) {
    const sel = motivos.nth(i); const linha = sel.locator("xpath=ancestor::tr[1]");
    const cor = await linha.evaluate((tr) => getComputedStyle(tr.querySelector("td:last-child") || tr).backgroundColor).catch(() => "");
    const ops = await sel.locator("option").evaluateAll((o) => o.map((x) => x.value).filter(Boolean));
    if (ops.length && !(await sel.inputValue())) { await sel.selectOption(ops[0]); nota(etapa + ": motivo escolhido numa linha com diferença"); }
  }
  const botoesFoto = p.locator('#ecForm button:visible:has-text("Foto"), #ecForm label:visible:has-text("Foto")');
  for (let i = 0; i < await botoesFoto.count(); i++) { const ch = p.waitForEvent("filechooser", { timeout: 5000 }).catch(() => null); await botoesFoto.nth(i).click().catch(() => {}); const fc = await ch; if (fc) { await fc.setFiles(path.join(C.raiz, "slide2.jpg")); nota(etapa + ": foto pedida numa linha"); await p.waitForTimeout(1500); } }
  await foto(p, pref + "b-preenchido");
  await p.click("#ecForm [type=submit]");
  for (let i = 0; i < 20; i++) {
    await p.waitForTimeout(800);
    const { count } = await C.admin.from("logistica_confirmacoes").select("id", { count: "exact", head: true }).eq("pedido_id", E.pedidoId).eq("etapa", etapa);
    if (count) break;
    const conf = p.locator(".el-alert-confirm .el-alert__actions button, dialog[open] [type=submit]").last();
    if (await conf.isVisible().catch(() => false)) await conf.click();
  }
  await p.waitForTimeout(1500); await foto(p, pref + "c-confirmado");
  const r = q(`select versao, responsavel from logistica_confirmacoes where pedido_id='${E.pedidoId}' and etapa='${etapa}' order by versao desc limit 1`)[0];
  if (!r) nota(etapa + ": mensagem da tela: " + (await p.locator("#ecMensagem, .ec-mensagem").first().innerText().catch(() => "")));
  assert.ok(r, etapa + " confirmada");
  console.log("ok - " + etapa + " confirmada por " + r.responsavel + " (versão " + r.versao + ")");
  await fim();
}

(async () => {
  const arg = process.argv[2] || "1";
  if (arg === "novo") { fs.rmSync(arqEstado, { force: true }); console.log("estado apagado"); return; }
  const [a, b] = arg.split("-").map(Number);
  for (let s = a; s <= (b || a); s++) { if (!PASSOS[s]) throw Error("passo " + s + " não existe"); console.log("== passo " + s); await PASSOS[s](); }
  if (achados.length) console.log("ACHADOS:\n- " + achados.join("\n- "));
  process.exit(0);
})().catch((e) => { console.error("FALHOU:", e.message); if (achados.length) console.log("ACHADOS:\n- " + achados.join("\n- ")); process.exit(1); });
