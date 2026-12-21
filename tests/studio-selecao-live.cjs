// 3D do pedido: contorno na seleção, Ctrl+A / Ctrl+C / Ctrl+V e "Criar formato" num clique. Usa a conta de demonstração,
// sem salvar nada. DEMO_SENHA=... node tests/studio-selecao-live.cjs
const C=require("../Scripts/demo-acervo/comum.cjs"),{abrirNavegador}=require("../Scripts/demo-acervo/navegador.cjs"),assert=require("assert"),fs=require("fs");
if(!process.env.DEMO_SENHA){console.log("pulado (DEMO_SENHA)");process.exit(0);}
(async()=>{const {sessao}=await C.sessaoDe("larissa@acervodemo.com.br",process.env.DEMO_SENHA);
const nav=await abrirNavegador(sessao,"Larissa Mendes");
await nav.ctx.route("**/catalogo-studio3d.mjs?*",r=>r.fulfill({contentType:"text/javascript",body:fs.readFileSync("Modulos/Comercial/Catalogo/catalogo-studio3d.mjs","utf8")+"\nwindow.T={studio,selecionados};"}));
const {data}=await C.sql?{data:C.sql("select id from separacoes_pedidos where empresa_id='"+C.EMPRESA+"' and numero_pedido='61'")}:{};
const p=await nav.abrir("Modulos/Comercial/Pedidos/pedido.html?pedido="+data[0].id+"&modo=editar");
const c=()=>p.frames().find(x=>new URL(x.url(),"http://x").pathname.endsWith("catalogo.html"));
await p.waitForFunction(()=>window.__pedidoIrPara&&document.querySelector(".ct-atual"),null,{timeout:30000});await p.waitForTimeout(3500);
await p.evaluate(()=>window.__pedidoIrPara("modulo3d"));
await c().waitForFunction(()=>window.T?.studio.renderer,null,{timeout:40000});
const add=i=>c().evaluate(i=>document.querySelectorAll(".studio-library-item")[i].click(),i),n=k=>c().waitForFunction(k=>T.studio.objects.length===k,k,{timeout:30000});
const st=()=>c().evaluate(()=>({obj:T.studio.objects.length,sel:T.selecionados().length,cont:T.studio.groupHelpers.filter(h=>h.visible).length,rotulo:document.getElementById("studioSelectedLabel").textContent}));
await add(0);await n(1);await add(3);await n(2);await add(6);await n(3);await p.waitForTimeout(600);
let s=await st();assert.equal(s.cont,1);console.log("ok 1 - móvel selecionado ganha o contorno",s);
await p.screenshot({path:"outputs/demo-acervo/sel1.png"});
await p.mouse.click(1200,560);await p.waitForTimeout(400);assert.equal((await st()).rotulo,"Base Aparador Collin");await p.keyboard.press("Control+c");
await p.keyboard.press("Control+v");await n(4);await p.waitForTimeout(500);
s=await st();assert.deepEqual([s.sel,s.cont],[1,1]);
const sobre=await c().evaluate(()=>{const B=T.studio.three.THREE.Box3,b=T.studio.objects.map(o=>new B().setFromObject(o).expandByScalar(-.03)),u=b.pop();return b.some(x=>x.intersectsBox(u))});assert.equal(sobre,false);
console.log("ok 2 - Ctrl+C e Ctrl+V colam ao lado, sem ficar em cima de outro móvel");
await p.keyboard.press("Control+a");s=await st();assert.deepEqual([s.sel,s.cont,s.rotulo],[4,4,"4 selecionados"]);
await p.screenshot({path:"outputs/demo-acervo/sel2.png"});
await p.keyboard.press("Control+c");await p.keyboard.press("Control+v");await n(8);await p.waitForTimeout(500);s=await st();assert.deepEqual([s.sel,s.cont],[4,4]);
console.log("ok 3 - Ctrl+A seleciona todos e o conjunto inteiro é copiado");
await c().evaluate(()=>document.querySelector('[data-studio-selecao="formato"]').click());
assert.equal(await c().evaluate(()=>document.getElementById("studioFormatDialog").open),true);assert.match(await c().locator("#studioFormatDescription").textContent(),/^4 móveis/);
await p.screenshot({path:"outputs/demo-acervo/sel3.png"});await c().evaluate(()=>document.getElementById("studioFormatDialog").close());
await c().evaluate(()=>document.querySelector('[data-studio-selecao="todos"]').click());assert.equal((await st()).sel,8);
console.log("ok 4 - Selecionar todos e Criar formato num clique");
await c().evaluate(()=>document.querySelector('[data-studio-action="remove"]').click());s=await st();assert.deepEqual([s.obj,s.cont],[0,0]);
console.log("ok 5 - remover age em toda a seleção",nav.erros);assert.equal(nav.erros.length,0);await nav.browser.close()})().catch(e=>{console.error(e.message.slice(0,700));process.exit(1)})
