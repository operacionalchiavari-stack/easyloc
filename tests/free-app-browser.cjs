const {clicarAcaoVaga}=require('./free-vaga-actions.cjs');
// Fluxos do freelancer com APIs simuladas: não grava dados da empresa.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const assert=require('node:assert/strict');
const raiz=path.resolve(__dirname,'..');
async function main(){
 const servidor=http.createServer((req,res)=>{
  const arquivo=path.resolve(raiz,'.'+decodeURIComponent(req.url.split('?')[0]));
  if(!arquivo.startsWith(raiz+path.sep)||!fs.existsSync(arquivo)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg'})[path.extname(arquivo)]||'application/octet-stream');res.end(fs.readFileSync(arquivo));
 });
 await new Promise(r=>servidor.listen(0,'127.0.0.1',r));
 const navegador=await chromium.launch({channel:'msedge',headless:true});
 try{
  for(const largura of [320,390,768,1366]){
   const pagina=await navegador.newPage({viewport:{width:largura,height:844},timezoneId:'America/Sao_Paulo',reducedMotion:'reduce'});
   pagina.setDefaultTimeout(10000);
   const erros=[];pagina.on('pageerror',e=>erros.push(e.message));
   await pagina.route('https://**/*',r=>r.fulfill({body:''}));
   for(const nome of ['gas-cliente.js','operacao-sem-motor.js'])await pagina.route('**/'+nome+'*',r=>r.fulfill({body:''}));
   await pagina.addInitScript(()=>{
    localStorage.setItem('easyloc:limpeza-dados','20261026-zerado');localStorage.setItem('freeToken','token-free');
    window.chamadas=[];
    window.supabaseClient={rpc:async nome=>({data:nome==='logistica_desempenho_app'?{nota:4.8}:null})};
    const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    const data=delta=>{const d=new Date();d.setDate(d.getDate()+delta);return iso(d);};
    const vaga=(id,delta,etapa,ponto,extra={})=>({idVaga:id,dataISO:data(delta),etapa,pontoEncontro:ponto,horario:'08:00',valor:180,lider:'João da Silva',quantidade:3,confirmados:1,restantes:2,status:'ABERTA',fase:'AGUARDANDO',podeCancelar:true,...extra});
    const dados={perfil:{nome:'Carlos Oliveira',status:'APROVADO',pix:'carlos@example.test'},vagas:[vaga('vaga-longa',8,'Montagem','Espaço distante'),vaga('vaga-desmontagem',0,'Desmontagem','Centro de Convenções'),vaga('vaga-hoje',0,'Montagem','Petrópolis — Salão das Palmeiras')],minhas:[vaga('minha-hoje',0,'Montagem','Galpão Itaipava',{minhaStatus:'CONFIRMADO',fase:'CHECKIN'}),vaga('historico',-2,'Desmontagem','Evento anterior',{minhaStatus:'CONFIRMADO',fase:'CONCLUIDO',checkinEm:'07/12/2026 08:00:00',checkoutEm:'07/12/2026 18:00:00',horasTrabalhadas:'10h'})]};
    const div=[{chave:'div-1',titulo:'Check-out ausente',data:data(-2),tipo:'checkout',resolvida:false,explicacao:''}];
    window.dadosTeste=dados;
    Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(ok){ok({coords:{latitude:-22.5,longitude:-43.1,accuracy:15}});}},configurable:true});
    function responder(fn,args){
     window.chamadas.push({fn,args});
     if(fn==='FREE_appCarregar')return structuredClone(dados);
     if(fn==='FREE_appDivergencias')return structuredClone(div);
     if(fn==='FREE_appDivExplicar'){div[0].explicacao=args[2];return structuredClone(div);}
     if(fn==='FREE_appConfirmar'){
      const i=dados.vagas.findIndex(v=>v.idVaga===args[1]);const v=dados.vagas.splice(i,1)[0];v.minhaStatus='CONFIRMADO';dados.minhas.push(v);return structuredClone(dados);
     }
     if(fn==='FREE_appCancelar'){dados.minhas.find(v=>v.idVaga===args[1]).minhaStatus='CANCELADO';return structuredClone(dados);}
     if(fn==='FREE_appPresenca'){
      const v=dados.minhas.find(v=>v.idVaga===args[1]);const sair=v.fase==='TRABALHANDO';v.fase=sair?'CONCLUIDO':'TRABALHANDO';v.checkinEm='09/12/2026 08:00:00';if(sair){v.checkoutEm='09/12/2026 18:00:00';v.horasTrabalhadas='10h';}
      return {...structuredClone(dados),registroVaga:v.idVaga,registro:sair?'checkout':'checkin'};
     }
     return {};
    }
    function runner(ok,no){return new Proxy({},{get:(_,fn)=>fn==='withSuccessHandler'?f=>runner(f,no):fn==='withFailureHandler'?f=>runner(ok,f):(...args)=>Promise.resolve().then(()=>responder(fn,args)).then(r=>ok&&ok(r)).catch(e=>no&&no(e))});}
    window.google={script:{run:runner(),url:{getLocation(cb){cb({parameter:{}});}}}};
   });
   await pagina.goto(`http://127.0.0.1:${servidor.address().port}/Modulos/Chiavari/Cronograma/free.html`);
   const nav=pagina.getByRole('navigation',{name:'Navegação principal'});
   await pagina.locator('#conteudo .vaga[data-acoes*="Fazer check-in"]').waitFor();
   assert.equal(await nav.locator('[aria-current=page]').getAttribute('data-equipe-aba'),'minhas','presença de hoje tem prioridade');
   await nav.getByRole('button',{name:'Disponíveis',exact:true}).click();
   assert.equal(await pagina.locator('#conteudo .vaga').count(),3);
   await pagina.locator('#freeBusca').click();await pagina.locator('#freeBusca').fill('petropolis');assert.equal(await pagina.locator('#conteudo .vaga').count(),1,'busca sem acento');
   await pagina.getByRole('button',{name:'Limpar filtros',exact:true}).click();
   await pagina.locator('#freeBusca').click();await pagina.locator('#freeBusca').fill('inexistente');await pagina.getByText('Nenhuma vaga com esses filtros',{exact:true}).waitFor();
   await pagina.getByRole('button',{name:'Limpar filtros',exact:true}).click();
   await pagina.locator('#freeBusca').click();await pagina.locator('#freeBusca').fill('petropolis');
   await clicarAcaoVaga(pagina,"Confirmar presença");
   const folha=pagina.locator('#folhaConteudo');await folha.waitFor({state:'visible'});
   assert.equal(await pagina.locator('#telaApp').evaluate(el=>el.inert),true);
   await pagina.keyboard.press('Escape');assert.equal(await folha.isVisible(),false);
   assert.equal(await pagina.locator('#telaApp').evaluate(el=>el.inert),false);
   await clicarAcaoVaga(pagina,"Confirmar presença");
   await folha.getByRole('button',{name:'Sim, eu vou',exact:true}).click();
   await pagina.waitForFunction(()=>document.querySelector('#abaMinhas').classList.contains('ativa'));
   assert.equal(await pagina.locator('#conteudo .vaga').count(),1,'filtro conservado entre abas');
   assert.equal(await pagina.evaluate(()=>chamadas.find(c=>c.fn==='FREE_appConfirmar').args.join('|')),'token-free|vaga-hoje');
   await clicarAcaoVaga(pagina,"Não vou poder ir");
   await folha.getByRole('button',{name:'Cancelar minha presença',exact:true}).click();
   assert.equal(await pagina.evaluate(()=>chamadas.filter(c=>c.fn==='FREE_appCancelar').length),0,'cancelamento exige motivo');
   await pagina.locator('#motivoCancelamento').fill('Compromisso de família');
   await folha.getByRole('button',{name:'Cancelar minha presença',exact:true}).click();
   await pagina.waitForFunction(()=>chamadas.some(c=>c.fn==='FREE_appCancelar'));
   await folha.waitFor({state:'hidden'});await pagina.getByRole('button',{name:'Limpar filtros',exact:true}).click();
   await clicarAcaoVaga(pagina,"Fazer check-in");
   await pagina.locator('#codigoPresenca').fill('123456');await folha.getByRole('button',{name:'Confirmar check-in',exact:true}).click();
   await folha.getByText('Check-in feito às 08:00',{exact:true}).waitFor();await folha.getByRole('button',{name:'OK',exact:true}).click();
   await clicarAcaoVaga(pagina,"Fazer check-out");
   await pagina.locator('#codigoPresenca').fill('654321');await folha.getByRole('button',{name:'Confirmar check-out',exact:true}).click();
   await folha.getByText('Check-out feito às 18:00',{exact:true}).waitFor();await folha.getByRole('button',{name:'OK',exact:true}).click();
   assert.equal(await pagina.locator('.free-historico').count(),0,'histórico removido das vagas');
   const presencas=await pagina.evaluate(()=>chamadas.filter(c=>c.fn==='FREE_appPresenca'));
   assert.equal(presencas.length,2);assert.equal(presencas[0].args[3].via,'codigo');assert.equal(presencas[0].args[3].lat,-22.5);
   await nav.getByRole('button',{name:'Pendências',exact:true}).click();await pagina.locator('.div-titulo').getByText('Check-out ausente',{exact:true}).waitFor();
   assert.equal(await nav.locator('[aria-current=page]').getAttribute('data-equipe-aba'),'div');
   assert.equal(await pagina.locator('#freeFiltros').isVisible(),false);
   await pagina.getByRole('button',{name:'Explicar o que aconteceu',exact:true}).click();await pagina.locator('.div-texto').fill('Meu celular descarregou ao final do serviço.');
   await pagina.getByRole('button',{name:'Enviar explicação',exact:true}).click();await pagina.getByText('Sua explicação',{exact:true}).waitFor();
   assert.equal(await nav.locator('[data-equipe-aba=div] .free-nav-contador').isVisible(),false);
   assert.equal(await pagina.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'sem rolagem horizontal');
   assert.deepEqual(erros,[]);
   await nav.getByRole('button',{name:'Desempenho',exact:true}).click();
   assert.match(await pagina.locator('#appNota').textContent(),/4,8/);assert.equal(await pagina.locator('.free-pontuacao,.free-nota-explicacao').count(),0);
   assert.equal(await pagina.locator('#freeFiltros').isVisible(),false);
   assert.equal(await nav.locator('[aria-current=page]').getAttribute('data-equipe-aba'),'desempenho');
   assert.equal(await pagina.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'desempenho sem rolagem horizontal');
   fs.mkdirSync(path.join(raiz,'outputs/free-app'),{recursive:true});
   await nav.getByRole('button',{name:'Disponíveis',exact:true}).click();
   await pagina.screenshot({path:path.join(raiz,`outputs/free-app/vagas-${largura}.png`),fullPage:true});
   await pagina.close();console.log(`Free ${largura}px: filtros, confirmação, cancelamento, presença, pendências, foco e largura OK.`);
  }
 }finally{await navegador.close();await new Promise(r=>servidor.close(r));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
