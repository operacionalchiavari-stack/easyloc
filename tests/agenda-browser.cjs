const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.route('**/*',r=>r.request().url().endsWith('/js/ui/agenda.js')?r.fulfill({contentType:'text/javascript',body:fs.readFileSync('js/ui/agenda.js','utf8')}):r.request().url()==='http://agenda.teste/'?r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#f3f5f4}main{padding:32px}</style><main id="agenda"></main>'}):r.abort());
  await page.goto('http://agenda.teste/');
  // Exercita a agenda dentro do portal, incluindo os resets que afetam botões e espaçamentos.
  await page.evaluate(()=>{document.body.className='portal-shell portal-em-inicio';const root=document.querySelector('#agenda');const portal=document.createElement('div');portal.id='portalInicio';root.replaceWith(portal);portal.append(root);root.className='secao cheia';});
  for(const m of fs.readFileSync('dashboard.html','utf8').matchAll(/<link[^>]*href="(styles\/[^"?]+)[^"]*"[^>]*>/g)){
    if(fs.existsSync(m[1]))await page.addStyleTag({content:fs.readFileSync(m[1],'utf8').replace(/@import[^;]+;/g,'')});
  }
  await page.addStyleTag({content:'#portalInicio{display:block!important;position:relative!important;inset:auto!important;height:auto!important;overflow:visible!important}body{overflow:auto!important}'});
  await page.evaluate(()=>{
   const hoje=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
   window.__CONTEXT={empresa_id:'empresa',usuario_id:'usuario'};window.__nav=[];window.shellNavigate=u=>__nav.push(u);
   window.__privados=[{id:'p1',usuario_id:'usuario',empresa_id:'empresa',titulo:'Consulta pessoal',data:hoje,hora:'08:00',local:'Consultório',descricao:'Privado'},{id:'p2',usuario_id:'outra-pessoa',empresa_id:'empresa',titulo:'Segredo de outra pessoa',data:hoje}];
   window.supabaseClient={rpc:async()=>({data:[{id:'r1',titulo:'Alinhamento da equipe',inicio:hoje+'T12:00:00Z',local:'Sala de reuniões',status:'agendada',participantes:[{nome:'Ana'}]},{id:'r2',titulo:'Reunião cancelada',inicio:hoje+'T12:00:00Z',status:'cancelada'}]}),from(t){let op='select',dados,filtros=[],id;
    const q={select(){return q;},eq(k,v){filtros.push([k,v]);if(k==='id')id=v;return q;},gte(){return q;},lte(){return q;},order(){return q;},range(){return q;},single(){return q;},insert(v){op='insert';dados=v;return q;},update(v){op='update';dados=v;return q;},delete(){op='delete';return q;},then(ok,erro){
     if(t==='agenda_pessoal'){
      if(op==='insert'){dados={...dados,id:'novo'};__privados.push(dados);}
      if(op==='update')Object.assign(__privados.find(i=>i.id===id),dados);
      if(op==='delete')__privados=__privados.filter(i=>i.id!==id);
      return Promise.resolve({data:op==='select'?__privados.filter(i=>filtros.every(([k,v])=>i[k]===v)):{id:id||'novo'}}).then(ok,erro);
     }
     return Promise.resolve({data:[{id:'e1',nome:'Montagem',data:hoje,hora:'10:00',pedido:{id:'pedido',numero_pedido:'42',cliente_nome:'Evento Jardim',local_nome:'Villa',status_comercial:'aprovado',status:'separando'},pessoas:[{nome:'Maria'}]},{id:'e2',nome:'Antiga',data:hoje,pedido:null}]}).then(ok,erro);
    }};return q;}};
  });
  await page.addScriptTag({url:'http://agenda.teste/js/ui/agenda.js'});await page.evaluate(()=>AcervoAgenda.montar(document.querySelector('#agenda')));
  assert.equal(await page.locator('.na-item').count(),3);assert.equal(await page.getByText('Segredo de outra pessoa',{exact:true}).count(),0);
  assert.deepEqual(await page.locator('.na-hora').allTextContents(),['08:00','09:00','10:00']);
  await page.getByRole('button',{name:'Abrir agenda completa',exact:false}).click();assert.match((await page.evaluate(()=>__nav))[0],/Gestao\/Agenda\/agenda.html/);
  await page.getByRole('button',{name:'Alinhamento da equipe',exact:true}).click();assert.match((await page.evaluate(()=>__nav))[1],/reunioes.html\?id=r1/);
  await page.getByRole('button',{name:'Meus compromissos',exact:true}).click();assert.equal(await page.locator('.na-item').count(),1);
  await page.getByRole('button',{name:'＋ Compromisso pessoal',exact:true}).click();await page.getByLabel('Título',{exact:true}).fill('Buscar documentos');await page.getByRole('button',{name:'Salvar compromisso',exact:true}).click();await page.getByRole('button',{name:'Buscar documentos',exact:true}).waitFor();
  await page.getByRole('button',{name:'Buscar documentos',exact:true}).click();await page.getByLabel('Título',{exact:true}).fill('Buscar documentos atualizados');await page.getByRole('button',{name:'Salvar compromisso',exact:true}).click();await page.getByRole('button',{name:'Buscar documentos atualizados',exact:true}).waitFor();
  await page.getByRole('button',{name:'Buscar documentos atualizados',exact:true}).click();await page.getByRole('button',{name:'Excluir',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.na-item').length===1);
  await page.getByRole('button',{name:'Tudo',exact:true}).click();const titulo=await page.locator('.na-cal-topo h3').innerText();await page.getByRole('button',{name:'Próximo mês',exact:true}).click();assert.notEqual(await page.locator('.na-cal-topo h3').innerText(),titulo);await page.getByRole('button',{name:'Hoje',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.na-item').length===3);
  for(let n=0;n<14;n++){
   const m=await page.evaluate(()=>{const u=[...document.querySelectorAll('.na-dia')].pop().dataset.dia,d=new Date(u+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);return{u,seguinte:d.getUTCDate()};});
   assert.equal(m.seguinte,1,'calendário termina no último dia do mês: '+m.u);await page.getByRole('button',{name:'Próximo mês',exact:true}).click();
  }
  await page.getByRole('button',{name:'Hoje',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.na-item').length===3);
  assert.equal(await page.locator('.na-calendario').evaluate(el=>getComputedStyle(el).paddingTop),'24px','calendário mantém espaçamento dentro do portal');
  assert.equal(await page.locator('.na-item').first().evaluate(el=>getComputedStyle(el).paddingTop),'18px','cards não ficam comprimidos pelo reset global');
  assert.equal(await page.locator('.na-acoes .na-principal').evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)','botão principal mantém contraste');
  assert.equal(await page.locator('.na-cabecalho .na-filtros').evaluate(el=>getComputedStyle(el).marginBottom),'0px','filtros ficam no cabeçalho junto ao título');
  fs.mkdirSync('outputs/agenda',{recursive:true});await page.screenshot({path:'outputs/agenda/inicio-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'sem overflow no celular');await page.screenshot({path:'outputs/agenda/inicio-celular.png',fullPage:true});assert.deepEqual(errors,[]);
  console.log('OK: calendário, filtros, navegação, reuniões, operação, criar/editar/excluir pessoal e celular.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
