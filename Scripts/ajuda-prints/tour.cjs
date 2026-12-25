// Fotos gerais de uma tela e de cada aba (ponto de partida das apostilas).
// Uso: node Scripts/ajuda-prints/tour.cjs <pasta> <rota> "Aba 1|Aba 2" [espera] [email]
const L = require("./lib.cjs");
const [pasta, rota, abas = "", espera = "9000", email = "demo@acervo.com.br"] = process.argv.slice(2);
(async () => {
  const s = await L.abrir(pasta, email);
  const p = await s.ir(rota, Number(espera));
  await s.foto("tela", [], { tela: true });
  const lista = await p.evaluate(() => [...document.querySelectorAll("button,a,[role=tab],h1,h2,h3,label,th")].filter((e) => e.offsetParent).map((e) => `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""} ${(e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 50)}`).filter((t) => t.length > 3).slice(0, 120).join("\n"));
  console.log(lista);
  for (const a of abas.split("|").filter(Boolean)) {
    try {
      const b = p.locator("button,a,[role=tab]").filter({ hasText: new RegExp("^\\s*" + a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).filter({ visible: true }).first();
      await b.click(); await s.sleep(6000);
      await s.foto("aba-" + a.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), [], { tela: true });
    } catch (e) { console.log("sem aba", a, e.message.split("\n")[0]); }
  }
  await s.fechar();
})();
