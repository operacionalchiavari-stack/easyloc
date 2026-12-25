// Fotos da apostila "Expedição" (docs/ajuda/21-expedicao.md). Conta: administrador da demonstração.
// Abrir a conferência de um pedido marca o início do carregamento (só na empresa de demonstração). Nunca conclui.
const L = require("./lib.cjs");
const TELA = "Modulos/Logistica/Expedicao/expedicao.html";
(async () => {
  const s = await L.abrir("expedicao", "demo@acervo.com.br");
  const { foto, parte, sleep } = s;
  const cartao = (n) => s.p.getByText(new RegExp(`^\\s*Pedido ${n}\\s*$`)).first().locator("xpath=ancestor::*[contains(@class,'card')][1]");

  await parte("fila", async () => {
    const p = await s.ir(TELA, 9000);
    await foto("fila-tela", [], { tela: true });
    await foto("fila-ida", cartao(44), { largura: 520, altura: 300 });
    await foto("fila-caminhoes", p.getByText(/Caminhões programados/i).first(), { largura: 520, altura: 260 });
    await foto("fila-descarregamento", cartao(39), { largura: 520, altura: 320 });
    await foto("fila-entrega", cartao(43), { largura: 520, altura: 300 });
    await foto("fila-voltar", p.locator(".exp-reabrir").first());
    await foto("fila-pendencias", p.getByRole("heading", { name: /Pendências/ }).first(), { largura: 420, altura: 300 });
    await foto("fila-busca", p.locator("#expBusca"));
  });

  await parte("ida", async () => {
    const p = await s.ir(TELA, 9000);
    await cartao(45).click(); await sleep(9000);
    await foto("ida-tela", [], { tela: true });
    await foto("ida-qtd", p.locator("input[type=number], .cf-qtd-input").first());
    await foto("ida-caminhoes", p.locator("#cfCaminhoes").first(), { largura: 900, altura: 200 });
    await foto("ida-imprimir", p.getByRole("button", { name: /Imprimir lista/ }).first());
    await foto("ida-liberar", p.getByRole("button", { name: /Devolver|Liberar/ }).first());
    await foto("ida-confirmar", p.getByRole("button", { name: /Confirmar|Concluir/ }).first());
  });

  await parte("descarregamento", async () => {
    const p = await s.ir(TELA, 9000);
    await cartao(39).click(); await sleep(9000);
    await foto("descarregamento-tela", [], { tela: true });
  });
  await s.fechar();
})();
