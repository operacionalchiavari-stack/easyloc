// Fotos da apostila "Painel Logístico" (docs/ajuda/22-painel-logistico.md). Conta: administrador da demonstração. Só abre, nunca salva.
const L = require("./lib.cjs");
const TELA = "Modulos/Logistica/PainelLogistico/painel-logistico.html";
(async () => {
  const s = await L.abrir("painel", "demo@acervo.com.br");
  const { foto, parte, sleep } = s;
  const aba = async (id, espera = 6000) => { await s.p.locator("#" + id).click(); await sleep(espera); };

  await parte("equipes", async () => {
    const p = await s.ir(TELA, 12000);
    await foto("eq-tela", [], { tela: true });
    await foto("eq-abas", p.locator("#plTabEquipe").locator("xpath=.."), { largura: 1100, altura: 120 });
    await foto("eq-pedido", p.locator(".crono-tabela-pedido-tag").first(), { largura: 520, altura: 300 });
    await foto("eq-responsavel", p.locator("td").filter({ hasText: "Rodrigo Teixeira" }).filter({ hasNotText: "Vaga" }).first(), { largura: 520, altura: 300 });
    await foto("eq-equipe", p.locator("td").filter({ hasText: "Vaga aberta" }).first(), { largura: 700, altura: 300 });
    await foto("eq-pessoa", p.getByText(/^\s*\+\s*Pessoa/).first());
    await foto("eq-caminhao", p.getByText(/^\s*\+\s*Caminhão/).first());
    await foto("eq-uber", p.getByText(/Gerenciar/).first());
    await foto("eq-pesquisa", p.locator("input[placeholder*='Pesquisar']").first());
    await p.locator(".crono-tabela-pedido-tag").first().click(); await sleep(5000);
    await foto("eq-pedido-aberto", [], { tela: true });
  });

  for (const [id, nome] of [["plTabEntrega", "entrega"], ["plTabColeta", "coleta"], ["plTabFretes", "fretes"], ["plTabFree", "free"], ["plTabUber", "uber"], ["plTabDivergencias", "divergencias"], ["plTabParametros", "parametros"], ["plTabLuisa", "luisa"]]) {
    await parte(nome, async () => {
      await s.ir(TELA, 12000);
      await aba(id, 7000);
      await foto(`${nome}-tela`, [], { tela: true });
    });
  }

  await parte("entrega-aberta", async () => {
    const p = await s.ir(TELA, 12000);
    await aba("plTabEntrega", 7000);
    await p.getByText(/Pedido #\d+/).first().click(); await sleep(7000);
    await foto("entrega-aberta", [], { tela: true });
    await foto("entrega-imprimir", p.locator("#ecImprimir").first());
  });
  await parte("coleta-aberta", async () => {
    const p = await s.ir(TELA, 12000);
    await aba("plTabColeta", 7000);
    await p.getByText(/Pedido #\d+/).first().click(); await sleep(7000);
    await foto("coleta-aberta", [], { tela: true });
  });
  for (const [id, nome] of [["plTabFretes", "fretes"], ["plTabFree", "free"], ["plTabUber", "uber"]]) {
    await parte(nome + "-realizados", async () => {
      const p = await s.ir(TELA, 12000);
      await aba(id, 7000);
      await p.locator("button, [role=tab]").filter({ hasText: /^\s*Realizados/ }).filter({ visible: true }).first().click(); await sleep(5000);
      await foto(`${nome}-realizados`, [], { tela: true });
    });
  }
  await s.fechar();
})();
