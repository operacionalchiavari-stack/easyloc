// Central de Pedidos em blocos: abre com 20, rola e carrega mais, acha pelo número (conta de demonstração, só leitura).
// DEMO_SENHA=... node tests/central-rolagem-live.cjs
const C=require("../Scripts/demo-acervo/comum.cjs"),{abrirNavegador}=require("../Scripts/demo-acervo/navegador.cjs"),assert=require("assert");
if(!process.env.DEMO_SENHA){console.log("pulado (DEMO_SENHA)");process.exit(0);}
(async()=>{const {sessao}=await C.sessaoDe("larissa@acervodemo.com.br",process.env.DEMO_SENHA),n=await abrirNavegador(sessao,"Larissa");
let bytes=0;n.ctx.on("response",async r=>{if(/separacoes_pedidos\?/.test(r.url()))bytes+=(await r.body().catch(()=>"")).length;});
const t0=Date.now(),p=await n.abrir("Modulos/Comercial/Pedidos/CentralPedidos.html"),L="#centralPedidosTbody tr[data-pedido-id]",linhas=p.locator(L);
await linhas.first().waitFor({timeout:40000});const t1=Date.now()-t0;await p.waitForFunction(()=>!document.querySelector(".central-lendo"),null,{timeout:20000});
const ini=await linhas.count();console.log("1ª pintura",t1,"ms; detalhes",Date.now()-t0,"ms; linhas",ini,"; KB de pedidos",Math.round(bytes/1024));assert.equal(ini,20);
assert.equal(await p.locator(L+" .central-fluxo").count(),20);await p.screenshot({path:"outputs/central-rolagem.png"});
for(let i=0;i<9;i++){await p.evaluate(()=>document.querySelector(".central-sentinela")?.scrollIntoView());await p.waitForTimeout(1300);}
const tudo=await linhas.count(),ids=await linhas.evaluateAll(x=>new Set(x.map(y=>y.dataset.pedidoId)).size);console.log("depois de rolar",tudo);assert.ok(tudo>100);assert.equal(ids,tudo);assert.equal(await p.locator(".central-sentinela,.central-lendo").count(),0);
const num=(await linhas.last().locator(".pedido-numero-card").innerText()).trim();
await p.locator("#pesquisaGeralPedidos").click();await p.locator("#pesquisaGeralPedidos").fill(num);await p.waitForTimeout(900);const ach=await p.locator(L+" .pedido-numero-card").allInnerTexts();console.log("pesquisa",num,ach.slice(0,6));assert.ok(ach.map(x=>x.trim()).includes(num));
await p.locator("#pesquisaGeralPedidos").fill("");await p.waitForTimeout(500);assert.equal(await linhas.count(),20);
await p.locator('[data-situacao="finalizados"]').click();await p.waitForFunction(()=>!/Buscando os pedidos/.test(document.querySelector("#centralPedidosTbody").innerText),null,{timeout:20000});await p.waitForTimeout(1200);const fin=await linhas.count();console.log("finalizados",fin);assert.ok(fin>0);
for(const s of ["pre_reserva","orcamento","confirmar_datas","catalogo"]){await p.locator(`[data-situacao="${s}"]`).click();await p.waitForTimeout(700);console.log(s,await linhas.count());}
assert.deepEqual(n.erros,[]);console.log("ok");process.exit()})().catch(e=>{console.error(e.message.slice(0,700));process.exit(1)});
