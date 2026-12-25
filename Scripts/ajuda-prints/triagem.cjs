// Fotos da apostila "Triagem" (docs/ajuda/20-triagem.md). Conta: administrador da demonstração.
// Atenção: escolher "Manualmente" num pedido da demonstração grava a forma de separar (só na empresa de demonstração).
const L = require("./lib.cjs");
const TELA = "Modulos/Estoque/SeparacaoMateriais/separacao-materiais.html";
(async () => {
  const s = await L.abrir("triagem", "demo@acervo.com.br");
  const { foto, parte, sleep } = s;
  const cartao = (n) => s.p.getByText(new RegExp(`^\\s*Pedido ${n}\\s*$`)).first().locator("xpath=ancestor::*[contains(@class,'card')][1]");

  await parte("fila", async () => {
    const p = await s.ir(TELA, 9000);
    await foto("fila-tela", [], { tela: true });
    await foto("fila-busca", p.locator("#separacaoBuscaPedido"));
    await foto("fila-colunas", ["Aguardando", "Em triagem", "Concluído", "Divergências"].map((t) => p.getByRole("heading", { name: new RegExp(t) }).first()), { largura: 1400, altura: 120 });
    await foto("fila-ida", cartao(47), { largura: 520, altura: 260 });
    await foto("fila-retorno", cartao(39), { largura: 520, altura: 260 });
    await foto("fila-concluido", p.getByRole("button", { name: /Reabrir triagem/ }).first(), { largura: 520, altura: 300 });
    await foto("fila-divergencias", p.getByRole("heading", { name: /Divergências/ }).first(), { largura: 420, altura: 400 });
    await foto("fila-marcos", p.locator("#sqEnviarManutencao"));
    await foto("fila-abas", p.locator("button").filter({ hasText: /Controle de qualidade/ }).first(), { largura: 520, altura: 160 });
  });

  await parte("modo", async () => {
    const p = await s.ir(TELA, 9000);
    await cartao(49).click(); await sleep(3000);
    await foto("modo-janela", p.locator(".modal, [role=dialog]").filter({ hasText: /Escolha o modo/i }).first(), { largura: 640, altura: 400 });
    await foto("modo-manual", p.getByRole("button", { name: /Manualmente/ }).first());
    await foto("modo-qr", p.getByRole("button", { name: /QR Code/ }).first());
    await foto("modo-clique", p.getByRole("button", { name: /1 clique/ }).first());
    await foto("modo-etiquetas", p.getByRole("button", { name: /etiquetas de envio/i }).first());
    await foto("modo-relatorio", p.getByRole("button", { name: /Imprimir relatório/i }).first());
  });

  await parte("manual", async () => {
    const p = await s.ir(TELA, 9000);
    await cartao(48).click(); await sleep(3000);
    await p.getByRole("button", { name: /Manualmente/ }).first().click({ timeout: 3000 }).catch(() => {}); await sleep(5000); // já escolhido: abre direto
    await foto("manual-tela", [], { tela: true });
    await foto("manual-qtd", p.locator("[data-manual-qty]").first());
    await foto("manual-progresso", p.locator(".separacao-progresso-topo").first(), { largura: 700, altura: 200 });
    await foto("manual-problema", p.locator("[data-so-item], button").filter({ hasText: /Reportar problema/ }).first());
    await foto("manual-salvar", p.getByRole("button", { name: /Salvar/ }).first());
    await foto("manual-voltar", p.getByRole("button", { name: /Voltar/ }).first());
  });

  await parte("volta", async () => {
    const p = await s.ir(TELA, 9000);
    await cartao(40).click(); await sleep(8000);
    await foto("volta-tela", [], { tela: true });
  });

  await parte("qualidade", async () => {
    const p = await s.ir(TELA, 9000);
    await p.locator("button").filter({ hasText: /Controle de qualidade/ }).first().click(); await sleep(4000);
    await foto("qualidade-tela", [], { tela: true });
    await foto("qualidade-aprovar", p.getByRole("button", { name: /Aprovar/ }).first(), { largura: 700, altura: 360 });
  });

  await parte("marcos", async () => {
    const p = await s.ir(TELA, 9000);
    await p.locator("#sqEnviarManutencao").click(); await sleep(3500);
    await foto("marcos-tela", [], { tela: true });
  });
  await s.fechar();
})();
