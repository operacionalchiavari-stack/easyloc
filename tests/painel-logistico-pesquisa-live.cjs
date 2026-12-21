// Pesquisa na linha das abas do Painel Logístico. Conta de demonstração, só leitura.
// DEMO_SENHA=... node tests/painel-logistico-pesquisa-live.cjs
const C=require("../Scripts/demo-acervo/comum.cjs"),{abrirNavegador}=require("../Scripts/demo-acervo/navegador.cjs"),assert=require("assert");
if(!process.env.DEMO_SENHA){console.log("pulado (DEMO_SENHA)");process.exit(0);}
(async()=>{const {sessao}=await C.sessaoDe("marcelo@acervodemo.com.br",process.env.DEMO_SENHA);
const nav=await abrirNavegador(sessao,"Demonstração"),p=await nav.abrir("Modulos/Logistica/PainelLogistico/painel-logistico.html");
await p.waitForSelector("tr[data-etapa-id]",{timeout:30000}).catch(async e=>{console.log(nav.erros,(await p.evaluate(()=>document.body.innerText)).slice(0,600));throw e});
const pos=await p.evaluate(()=>{const b=document.getElementById("plBusca").getBoundingClientRect(),a=document.getElementById("plTabEquipe").getBoundingClientRect(),l=document.getElementById("plTabLuisa").getBoundingClientRect(),t=document.getElementById("plTopoUnificado").getBoundingClientRect();return{dif:Math.abs(b.top+b.height/2-a.top-a.height/2),folga:t.right-b.right,sobre:b.left<l.right&&Math.abs(b.top-l.top)<30,rolagem:document.documentElement.scrollWidth-innerWidth}});
console.log(pos);assert.ok(pos.dif<14&&pos.folga<24&&!pos.sobre&&pos.rolagem<=0);
const linhas=()=>p.$$eval("tr[data-etapa-id]",l=>l.map(e=>e.innerText.replace(/\s+/g," ")));
const todas=(await linhas()).length,buscar=async v=>{await p.click("#plBusca");await p.fill("#plBusca",v);await p.waitForTimeout(700)};
await buscar("patricia");let l=await linhas();assert.ok(l.length&&l.length<todas&&l.every(x=>/Patrícia/.test(x)));console.log("ok 1 - Equipes por cliente",l.length,"de",todas);
await p.screenshot({path:"outputs/demo-acervo/painel-pesquisa.png"});
await buscar("diego ramos");l=await linhas();assert.ok(l.length&&l.every(x=>/Diego Ramos/.test(x)));console.log("ok 2 - por pessoa",l.length);
await buscar("zzzz");await p.waitForFunction(()=>/Nada encontrado/.test(document.getElementById("plDias").innerText));
await p.focus("#plBusca");await p.keyboard.press("Escape");await p.waitForTimeout(700);assert.ok((await linhas()).length>=todas);console.log("ok 3 - Esc limpa");
await p.evaluate(()=>document.getElementById("plTabEntrega").click());await p.waitForSelector("#ecPedidos .ec-pedido, #ecPedidos .ec-vazio");await p.waitForTimeout(2500);
const ec=()=>p.$$eval("#ecPedidos .ec-pedido",l=>l.map(e=>e.innerText.replace(/\s+/g," ")));let e=await ec();console.log("entregas",e.length);
if(e.length){const n=/#(\S+)/.exec(e[0])[1];await buscar(n);e=await ec();assert.ok(e.length&&e.every(x=>x.includes(n)));console.log("ok 4 - Entrega",e.length);await buscar("zzzz");assert.equal((await ec()).length,0);}
await p.evaluate(()=>document.getElementById("plTabFree").click());await p.waitForTimeout(3000);assert.equal(await p.inputValue("#plBusca"),"");
await buscar("zzzz");assert.equal(await p.$eval("#plModuloFree [data-busca]",x=>x.value),"zzzz");assert.ok(!(await p.isVisible("#plModuloFree [data-busca]")));console.log("ok 5 - Free usa a mesma pesquisa");
await p.evaluate(()=>document.getElementById("plTabParametros").click());await p.waitForTimeout(500);assert.ok(!(await p.isVisible("#plBusca")));
await p.evaluate(()=>document.getElementById("plTabEquipe").click());
for(const w of [1920,1600,1440,1366,1280,1200,390]){await p.setViewportSize({width:w,height:800});await p.waitForTimeout(400);await p.evaluate(()=>scrollTo(0,0));if(w>=1200){const m=await p.evaluate(()=>{const r=e=>document.querySelector(e).getBoundingClientRect(),h=r("#plTopoUnificado h1"),a=r("#plTabEquipe"),l=r("#plTabLuisa"),b=r(".pl-busca-topo");return{linha:Math.abs(a.top-l.top),titulo:Math.round(a.left-h.right),meio:Math.round(h.top+h.height/2-a.top-a.height/2),fim:Math.round(b.left-l.right),rolagem:document.documentElement.scrollWidth-innerWidth}});console.log(w,m);assert.ok(m.linha<2&&m.titulo>8&&m.fim>6&&Math.abs(m.meio)<12&&m.rolagem<=0);}
await p.screenshot({path:"outputs/demo-acervo/painel-pesquisa-"+w+".png",timeout:12000});}
console.log("erros",nav.erros);assert.equal(nav.erros.length,0);await nav.browser.close()})().catch(e=>{console.error(e.message.slice(0,700));process.exit(1)});
