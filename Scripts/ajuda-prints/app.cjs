// Fotos da apostila "App do celular" (docs/ajuda/30-app-celular.md). Celular simulado, administrador da demonstração.
const L = require("./lib.cjs");
(async () => {
  const s = await L.abrir("app", process.env.EMAIL || "demo@acervo.com.br", { celular: true });
  const { foto, parte, sleep } = s;
  const pequeno = { largura: 390, altura: 300 };
  await parte("inicio", async () => {
    const p = await s.ir("app.html", 9000);
    await foto("inicio", [], { tela: true });
    await foto("inicio-abas", p.locator("nav, .ap-abas, #apAbas").last(), { largura: 390, altura: 200 });
  });
  for (const [hash, nome] of [["#agentes", "agentes"], ["#avisos", "avisos"], ["#config", "ajustes"]]) {
    await parte(nome, async () => { await s.ir("app.html" + hash, 9000); await foto(nome, [], { tela: true }); });
  }
  for (const [rota, nome, espera] of [
    ["Modulos/Estoque/TriagemApp/triagem.html?app=1", "triagem", 10000],
    ["Modulos/Logistica/ExpedicaoApp/expedicao.html?app=1", "expedicao", 10000],
    ["Modulos/Chiavari/Cronograma/montador.html?app=1", "montador", 12000],
    ["Modulos/Gestao/GerencialApp/gerencial.html", "gerencial", 12000],
    ["Modulos/Logistica/CameraApp/camera.html?app=1", "camera", 8000],
    ["Modulos/Chiavari/Cronograma/montador.html?app=1&tela=bonus", "bonus", 12000],
  ]) {
    await parte(nome, async () => { await s.ir(rota, espera); await foto(nome, [], { tela: true }); });
  }
  await parte("triagem-pedido", async () => {
    const p = await s.ir("Modulos/Estoque/TriagemApp/triagem.html?app=1", 10000);
    await p.locator(".ec").first().click(); await sleep(6000);
    await foto("triagem-pedido", [], { tela: true });
  });
  await parte("montador-etapa", async () => {
    const p = await s.ir("Modulos/Chiavari/Cronograma/montador.html?app=1", 12000);
    await p.locator(".ec").first().click(); await sleep(7000);
    await foto("montador-etapa", [], { tela: true });
    await p.evaluate(() => window.scrollTo(0, 700)); await sleep(800);
    await foto("montador-etapa-2", [], { tela: true });
  });
  await s.fechar();
})();
