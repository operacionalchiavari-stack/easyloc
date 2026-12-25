// Fotos da apostila "Pedidos" (docs/ajuda/10-pedido.md). Conta: Larissa (Comercial) da demonstração. Só abre telas, nunca salva.
const L = require("./lib.cjs");
const PED = "8e098871-4372-422c-8a4f-3a7a7c2daa77"; // pedido 103 (orçamento de teste da demonstração)
(async () => {
  const s = await L.abrir("pedido", "larissa@acervodemo.com.br");
  const { foto, parte, sleep } = s;
  // pedido aberto; responde "Não" se aparecer "Recuperar alterações" (rascunho de outra abertura)
  const abrirPed = async (fotoRascunho) => {
    const p = await s.ir(`Modulos/Comercial/Pedidos/pedido.html?pedido=${PED}&modo=editar`, 14000);
    const nao = p.getByRole("button", { name: /^\s*Não\s*$/ }).filter({ visible: true }).first();
    if (await nao.count()) { if (fotoRascunho) await foto("rascunho", nao.locator("xpath=ancestor::*[contains(@class,'alerta') or @role='dialog'][1]").first(), { largura: 700, altura: 300 }); await nao.click().catch(() => {}); await sleep(1500); }
    return p;
  };
  const passo = async (re) => { await s.p.locator(".ct-passo").filter({ hasText: re }).first().click(); await sleep(6500); };

  await parte("central", async () => {
    const p = await s.ir("Modulos/Comercial/Pedidos/CentralPedidos.html", 10000);
    await foto("central-tela", [], { tela: true });
    await foto("central-novo", p.locator("#btnNovoPedidoCentral"));
    await foto("central-pesquisa", p.locator("#pesquisaGeralPedidos"));
    await foto("central-abas", p.locator(".central-situacoes, #centralSituacoes").first(), { largura: 1200, altura: 160 });
    await foto("central-fluxo", p.locator("tbody tr").first(), { largura: 1300, altura: 220 });
    await foto("central-acoes", p.locator("tbody tr").first().locator("td").last(), { largura: 520, altura: 260 });
    await p.locator("#btnFiltrosPedidos").click(); await sleep(1500);
    await foto("central-filtros", [], { tela: true });
  });

  await parte("novo", async () => {
    const p = await s.ir("Modulos/Comercial/Pedidos/CentralPedidos.html", 9000);
    await p.locator("#btnNovoPedidoCentral").click(); await sleep(9000);
    await foto("novo-entrada", [], { tela: true });
  });

  await parte("dados", async () => {
    const p = await abrirPed();
    await foto("dados-tela", [], { tela: true });
    await foto("dados-cliente", p.locator("#clienteInput"));
    await foto("dados-datas", [p.locator("#dataEvento"), p.locator("#dataEntrega"), p.locator("#dataColeta")], { largura: 900, altura: 260 });
    await foto("dados-varios-dias", p.locator("button", { hasText: "Vários dias" }).first());
    await foto("dados-tipo", p.locator("#tipoEventoSelect"));
    await foto("dados-obs", [p.locator("#observacoesEntrega"), p.locator("#observacoesColeta"), p.locator("#observacoesSeparacao")], { largura: 760, altura: 260 });
    await foto("dados-local", p.locator("#localInput"));
    await foto("dados-situacao", p.locator("#pedidoStatusComercial"));
    await foto("dados-salvar", p.locator(".ct-avancar"));
    await foto("dados-etapas", p.locator(".ct-passo").first().locator("xpath=.."), { largura: 1100, altura: 120 });
    await foto("dados-numero", p.getByText(/^PEDIDO$/i).first());
  });

  await parte("catalogo", async () => {
    const p = await abrirPed();
    await passo(/^\s*Catálogo/);
    await foto("cat-tela", [], { tela: true });
    const f = p.frameLocator("iframe.pedido-catalogo-real");
    await foto("cat-pesquisa", f.locator("#catalogSearch").first());
    await foto("cat-filtro", f.locator(".catalog-home-filters").first(), { largura: 700, altura: 200 });
    await foto("cat-ambiente", f.locator("#catalogProjetoDock").first());
    await f.locator(".catalog-home-card").filter({ hasText: /cadeiras/i }).first().click(); await sleep(5000);
    await foto("cat-categoria", [], { tela: true });
    const card = f.locator(".catalog-grid-card").first();
    await card.hover(); await sleep(600);
    await foto("cat-card", card, { largura: 520, altura: 420 });
    await card.hover(); await sleep(500);
    await foto("cat-mais", card.locator("[data-projeto-add]").first(), { largura: 520, altura: 380, mouse: false });
    await card.hover(); await sleep(500);
    await foto("cat-qtd", card.locator("[data-projeto-qty]").first(), { largura: 520, altura: 380, mouse: false });
    await card.hover(); await card.locator("[data-projeto-qty]").first().click({ force: true }); await sleep(1200);
    await foto("cat-qtd-janela", [], { tela: true });
    await s.p.keyboard.press("Escape"); await sleep(500);
  });

  await parte("lista", async () => {
    const p = await abrirPed();
    await passo(/Ambientes e lista/);
    await foto("lista-tela", [], { tela: true });
    const f = p.frameLocator("iframe.pedido-catalogo-real");
    await foto("lista-ambiente", f.locator("button").filter({ hasText: /^\W*Ambiente\s*$/ }).first());
    await foto("lista-botoes", f.getByRole("button", { name: /Sublocação/ }).first(), { largura: 700, altura: 200 });
    await foto("lista-qtd", f.locator("[data-cpj-qtd-input]").first());
    await foto("lista-arrastar", f.locator("[data-pa-drag], .pa-alca, [data-pa-drag-amb]").first());
    await foto("lista-renomear", f.locator("[data-cpj-amb-renomear], [title*='Renomear']").first());
    await foto("lista-ia", f.getByRole("button", { name: /Renderizar com IA/ }).first());
    await foto("lista-servicos", f.getByText(/Serviços adicionais/).first(), { largura: 900, altura: 220 });
  });

  await parte("plantas", async () => {
    await abrirPed();
    await passo(/^\s*Plantas/);
    await foto("plantas-tela", [], { tela: true });
    const f = s.p.frameLocator("iframe.pedido-catalogo-real");
    await foto("plantas-nova", f.getByText(/Nova planta/).first());
  });

  await parte("financeiro", async () => {
    const p = await abrirPed();
    await passo(/Financeiro/);
    await foto("fin-tela", [], { tela: true });
    await foto("fin-montagem", p.locator("#cardMontagemPedido").first(), { largura: 600, altura: 360 });
    await foto("fin-frete", p.locator("#cardLogisticaPedido").first(), { largura: 600, altura: 360 });
    await foto("fin-ajustar", p.getByText(/^Ajustar$/).first());
    await foto("fin-bv", p.getByText(/BV do decorador/).first(), { largura: 600, altura: 360 });
    await foto("fin-desconto", p.getByText(/Desconto no pedido/).first(), { largura: 600, altura: 420 });
    await foto("fin-resumo", p.getByText(/Resumo do pedido/).first(), { largura: 520, altura: 420 });
    const pag = p.getByText(/^Pagamentos$/).first();
    await pag.evaluate((e) => e.scrollIntoView({ block: "start" })); await sleep(800);
    await foto("fin-pagamentos", [], { tela: true });
    await foto("fin-parcela", p.locator(".pg-grupo-add").first());
    await foto("fin-cobranca", p.locator("#cronogramaParcelas tr.pg-linha").first(), { largura: 1000, altura: 220 });
    await foto("fin-abatimento", p.locator("#btnAdicionarAbatimento"));
    await foto("fin-obs", p.locator("#pagamentoObservacaoFinanceira"), { largura: 1000, altura: 220 });
  });

  await parte("contrato", async () => {
    const p = await abrirPed();
    await passo(/^\s*Contrato/);
    await foto("contrato-pergunta", p.getByText(/Este pedido tem contrato/).first(), { largura: 600, altura: 200 });
    await p.locator("button", { hasText: /^Sim$/ }).first().click(); await sleep(3500);
    await foto("contrato-tela", [], { tela: true });
    await p.locator("button", { hasText: /^Não$/ }).first().click(); await sleep(800);
  });

  await parte("documento", async () => {
    const p = await abrirPed();
    await passo(/^\s*Pedido\s*$/);
    await foto("doc-tela", [], { tela: true });
    const f = p.frameLocator("iframe.pedido-catalogo-real");
    await foto("doc-imprimir", f.getByRole("button", { name: /Imprimir/ }).first(), { largura: 520, altura: 360 });
    await foto("doc-link", f.getByRole("button", { name: /Link do pedido/ }).first(), { largura: 520, altura: 360 });
    await foto("doc-pdf", f.getByRole("button", { name: /Gerar PDF/ }).first(), { largura: 520, altura: 360 });
    await foto("doc-mostrar", f.getByText(/Mostrar no pedido/i).first(), { largura: 520, altura: 300 });
    await foto("doc-layout", f.getByText(/Fotos no final/).first(), { largura: 520, altura: 300 });
  });

  await parte("historico", async () => {
    await abrirPed();
    await passo(/^\s*Histórico/);
    await foto("historico-tela", [], { tela: true });
  });

  await s.fechar();
})();
