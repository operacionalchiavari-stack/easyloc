// Fotos da apostila de Produção e Compras (só abre e fotografa).
const L = require("./lib.cjs");
(async () => {
  const s = await L.abrir("producao", "demo@acervo.com.br");
  await s.parte("op", async () => {
    const p = await s.ir("Modulos/Producao/ordens.html", 10000);
    await s.foto("fila", [], { tela: true });
    await p.locator("a").filter({ hasText: /Pedido #50/ }).first().click(); await s.sleep(9000);
    await s.foto("op-tela", [], { tela: true });
    await p.evaluate(() => document.scrollingElement.scrollTo(0, 700)); await s.sleep(800);
    await s.foto("op-tela-2", [], { tela: true });
  });
  await s.parte("os", async () => {
    const p = await s.ir("Modulos/Chiavari/CentralMetas/itens-danificados.html", 10000);
    await p.locator("tbody tr").first().click(); await s.sleep(3000);
    await s.foto("os-abrir", [], { tela: true });
  });
  await s.fechar();
  const c = await L.abrir("compras", "demo@acervo.com.br");
  await c.parte("pedido", async () => {
    const p = await c.ir("Modulos/Estoque/Compras/compras.html", 10000);
    await p.locator("button").filter({ hasText: /^\s*Pedidos/ }).first().click(); await c.sleep(4000);
    await p.locator("tbody tr").filter({ visible: true }).first().click(); await c.sleep(5000);
    await c.foto("pedido-tela", [], { tela: true });
  });
  await c.parte("cotacao", async () => {
    const p = await c.ir("Modulos/Estoque/Compras/compras.html", 10000);
    await p.locator("button").filter({ hasText: /^\s*Cotações/ }).first().click(); await c.sleep(4000);
    await p.locator("tbody tr").filter({ visible: true }).first().click(); await c.sleep(5000);
    await c.foto("cotacao-tela", [], { tela: true });
  });
  await c.fechar();
})();
