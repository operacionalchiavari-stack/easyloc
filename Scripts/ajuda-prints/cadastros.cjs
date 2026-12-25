// Fotos das apostilas de cadastros (clientes, locais, fornecedores, itens, personalizações). Só abre e fotografa; não salva nada.
const L = require("./lib.cjs");
const E = "demo@acervo.com.br";
const rolar = async (p, y) => { await p.evaluate((y) => { const el = document.scrollingElement; el.scrollTo(0, y); }, y); await L.sleep(600); };
async function telaCheia(s, nome, max = 4) { // fotografa a página inteira em partes de altura de tela
  const p = s.p; const alt = await p.evaluate(() => document.scrollingElement.scrollHeight);
  for (let i = 0, y = 0; y < alt && i < max; i++, y += 820) { await rolar(p, y); await s.foto(`${nome}-${i + 1}`, [], { tela: true }); }
  await rolar(p, 0);
}
(async () => {
  const pastas = { clientes: "Modulos/Comercial/CadastroClientes/cadastro-clientes.html", locais: "Modulos/Comercial/CadastroLocais/cadastro-locais.html", fornecedores: "Modulos/Estoque/CadastroFornecedores/fornecedores.html", itens: "Modulos/Estoque/CadastroItens/cadastro-itens.html", personalizacoes: "Modulos/Estoque/Personalizacoes/estoque-personalizacoes.html" };
  for (const [pasta, rota] of Object.entries(pastas)) {
    if (process.env.SO_PASTA && !process.env.SO_PASTA.split(",").includes(pasta)) continue;
    const s = await L.abrir(pasta, E);
    await s.parte("lista", async () => {
      const p = await s.ir(rota, 9000);
      await s.foto("busca", p.locator("input[type=search], input[placeholder*=esquis], input[placeholder*=usca]").first());
      const add = p.locator("button").filter({ hasText: /Adicionar|Montar kit/ }).filter({ visible: true });
      await s.foto("botao-adicionar", add.first());
      await s.foto("linha", p.locator("tbody tr").first(), { largura: 1200, altura: 260 });
    });
    await s.parte("abrir", async () => {
      const p = await s.ir(rota, 9000);
      await p.locator("tbody tr").first().click(); await s.sleep(7000);
      await telaCheia(s, "registro");
      const abas = await p.locator("[role=tab], .tab-btn, .item-tab, nav button").filter({ visible: true }).allTextContents().catch(() => []);
      console.log("abas:", abas.map((a) => a.trim()).filter(Boolean).join(" | "));
    });
    await s.parte("novo", async () => {
      const p = await s.ir(rota, 9000);
      await p.locator("button").filter({ hasText: /^\s*\+?\s*Adicionar/ }).filter({ visible: true }).first().click(); await s.sleep(5000);
      await telaCheia(s, "novo", 3);
      const campos = await p.evaluate(() => [...document.querySelectorAll("label")].filter((e) => e.offsetParent).map((e) => e.textContent.trim().replace(/\s+/g, " ").slice(0, 40)).join(" | "));
      console.log("campos:", campos);
    });
    await s.fechar();
  }
})();
