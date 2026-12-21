// Central de Pedidos: um clique abre o pedido, ícone "Ver o pedido" em pé e sem título (conta de demonstração, só leitura).
// DEMO_SENHA=... node tests/central-um-clique-live.cjs
const C=require("../Scripts/demo-acervo/comum.cjs"),{abrirNavegador}=require("../Scripts/demo-acervo/navegador.cjs"),assert=require("assert");
if(!process.env.DEMO_SENHA){console.log("pulado (DEMO_SENHA)");process.exit(0);}
(async()=>{const {sessao}=await C.sessaoDe("larissa@acervodemo.com.br",process.env.DEMO_SENHA),n=await abrirNavegador(sessao,"Larissa");
const p=await n.abrir("Modulos/Comercial/Pedidos/CentralPedidos.html");await p.evaluate(()=>localStorage.setItem("pedido_layout_pdf","horizontal"));
const ver=p.locator('#centralPedidosTbody [data-action="visualizar"]').first();await ver.waitFor({timeout:40000});await p.waitForTimeout(1500);
for(const w of [1920,1600,1366]){await p.setViewportSize({width:w,height:900});await p.waitForTimeout(400);const r=await p.evaluate(()=>{const c=document.querySelector(".central-table-wrap");return{rola:c.scrollWidth-c.clientWidth,acoes:[...document.querySelector("#centralPedidosTbody .central-actions").children].map(x=>Math.round(x.getBoundingClientRect().top))}});console.log(w,r);assert.ok(r.rola<=1);await p.screenshot({path:`outputs/central-${w}.png`});}
await p.setViewportSize({width:1600,height:900});
const num=(await p.locator("#centralPedidosTbody .pedido-numero-card").first().innerText()).trim();
await ver.click();await p.waitForSelector("dialog[open] .cpj-order-paper",{timeout:20000});await p.waitForTimeout(1500);
assert.equal(await p.locator("dialog[open] .cpj-order-paper.is-horizontal, dialog[open] .cpj-order-layout, dialog[open] .cpj-modal-form>header").count(),0);
assert.match(await p.locator("dialog[open]").innerText(),new RegExp("PEDIDO Nº "+num));const m=await p.evaluate(()=>{const d=document.querySelector("dialog[open]"),b=d.querySelector(".cpj-modal-body"),f=d.querySelector("[data-pedido-fechar]").getBoundingClientRect(),r=d.getBoundingClientRect();return{lado:b.scrollWidth-b.clientWidth,dir:r.right-f.right,baixo:r.bottom-f.bottom}});console.log(m);assert.ok(m.lado<=1&&m.dir>8&&m.baixo>8);await p.screenshot({path:"outputs/central-ver.png"});
await p.locator("dialog[open] [data-pedido-fechar]").click();assert.match(p.url(),/CentralPedidos/);
await p.locator('#centralPedidosTbody [data-action="equipe-evento"]').first().click();await p.waitForSelector("dialog[open] .eqv-topo",{timeout:20000});await p.waitForTimeout(600);
assert.equal(await p.locator("dialog[open] .cpj-modal-form>header").count(),0);await p.screenshot({path:"outputs/central-equipe.png"});await p.locator("[data-eqv-fechar]").click();
await Promise.all([p.waitForURL(/pedido\.html\?/,{timeout:20000}),p.locator("#centralPedidosTbody tr[data-pedido-id]").first().locator("td").nth(3).click()]);
assert.deepEqual(n.erros,[]);console.log("ok - pedido",num);process.exit()})().catch(e=>{console.error(e.message.slice(0,700));process.exit(1)});
