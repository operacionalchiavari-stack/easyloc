// Painel de Complexidade e Ocorrências operacionais: carregam mais linhas ao descer, sem botões de página. Conta de demonstração, só leitura.
// DEMO_SENHA=... node tests/listas-rolagem-live.cjs
const C=require("../Scripts/demo-acervo/comum.cjs"),{abrirNavegador}=require("../Scripts/demo-acervo/navegador.cjs"),assert=require("assert");
if(!process.env.DEMO_SENHA){console.log("pulado (DEMO_SENHA)");process.exit(0);}
(async()=>{const {sessao}=await C.sessaoDe("fernanda@acervodemo.com.br",process.env.DEMO_SENHA);const nav=await abrirNavegador(sessao,"Fernanda");
const testar=async(nome,rota,linhas,info,primeiro)=>{
 const p=await nav.abrir(rota);await p.waitForSelector(linhas,{timeout:45000});await p.waitForTimeout(1500);
 const n=()=>p.locator(linhas).count(),t=async()=>(await p.locator(info).innerText()).trim();
 const ini=await n(),txt=await t();console.log(nome,"início",ini,"|",txt);
 assert.equal(await p.getByRole("button",{name:/Próxima|Anterior/}).count(),0);
 const total=Number((/de (\d+)/.exec(txt)||/(\d+)/.exec(txt))[1]);
 if(total>primeiro)assert.ok(ini<total,"não carrega tudo de uma vez");
 for(let i=0;i<40&&await n()<total;i++){await p.mouse.move(800,500);await p.mouse.wheel(0,4000);await p.waitForTimeout(250);}
 assert.equal(await n(),total);console.log(nome,"fim",await n(),"|",await t());assert.ok(!/carregando/.test(await t()));
 const chaves=await p.$$eval(linhas,l=>l.map(x=>x.dataset.caso||x.getAttribute("onclick")));assert.equal(new Set(chaves).size,chaves.length,"sem repetir");
 await p.screenshot({path:"outputs/demo-acervo/rolagem-"+nome+".png"});await p.close();};
await Promise.all([testar("complexidade","Modulos/Chiavari/Costura/costura.html",".cx-tabela-geral tbody tr","#cxFimLista .paginacao-info",20),testar("ocorrencias","Modulos/Chiavari/Ocorrencias/OcorrenciasOperacionais.html","#opLinhas tr[data-caso]","#opPaginacao",30)]);
console.log("erros",nav.erros);assert.equal(nav.erros.length,0);await nav.browser.close()})().catch(e=>{console.error(e.message.slice(0,600));process.exit(1)});
