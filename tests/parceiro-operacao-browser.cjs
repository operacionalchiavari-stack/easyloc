const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve('.');
const photo='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="180"><rect x="20" y="10" width="60" height="100" fill="#c6a269"/><path d="M20 110v60M80 110v60" stroke="#76532d" stroke-width="6"/></svg>');
const fixture={parceiro:{nome:'Vimoso',chave:'chave'},empresa:{id:'empresa'},perfil:'administrador',autor:'Responsável',itens:[{id:'item',nome:'CADEIRA VIMOSO',ativo:true,quantidade:20,manutencao:2,disponivel:18,largura:0.4,altura:0.9,profundidade:0.4,custo:10,foto:photo}],pedidos:[{id:'pedido',numero:47,situacao:'aprovado',entrega:'2027-01-10',evento:'2027-01-11',coleta:'2027-01-12',local:'Local do evento',itens:[{item_id:'item',reserva_id:'reserva',nome:'CADEIRA VIMOSO',quantidade:5,resposta:'aguardando',foto:photo}]}],reservas_portal:[{id:'reserva',referencia:'RV-12345678',item_id:'item',quantidade:5,quantidade_confirmada:0,situacao:'aguardando',prazo_confirmacao:'2027-01-09T15:00:00Z',snapshot:{entrega:'2027-01-10',evento:'2027-01-11',coleta:'2027-01-12',custo:10}}],registros_portal:[],pagamentos:[{id:'titulo',origem:'sublocacao',descricao:'Locação de itens',competencia:'2027-01-11',vencimento:'2027-01-30',valor:50,pago:0,aberto:50,aguardando_fechamento:true,itens_fechamento:[{nome:'CADEIRA VIMOSO',foto:photo,evento:'2027-01-11',quantidade:5,custo:10,total:50}]}],avarias:[],estoque:[],cobrancas:[],usuarios_portal:[],fechamentos_portal:[]};
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
  const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>{errors.push('Unexpected dialog: '+d.message());d.dismiss();});
  await page.route('**/*',async r=>{
   const url=new URL(r.request().url());
   if(url.hostname!=='portal.teste'){return r.fulfill({status:200,body:''});}
   if(url.pathname==='/team-test')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><main id="team"></main>'});
   const name=path.resolve(root,'.'+decodeURIComponent(url.pathname));
   if(!name.startsWith(root+path.sep)||!fs.existsSync(name))return r.fulfill({status:404,body:''});
   const ext=path.extname(name),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png'}[ext]||'application/octet-stream';
   return r.fulfill({contentType:mime,body:fs.readFileSync(name)});
  });
  await page.addInitScript((data)=>{
   localStorage.setItem('central_parceiro_token','test-token');window.__fixture=data;window.__calls=[];
   window.supabaseClient={rpc:async(name,args)=>{
    window.__calls.push({name,args});
    if(name==='parceiro_painel')return {data:JSON.parse(JSON.stringify(window.__fixture))};
    if(name==='parceiro_reserva_quantidade'){
     const r=window.__fixture.reservas_portal[0];r.quantidade_confirmada=args.p_quantidade;r.situacao='parcial';return {data:null};
    }
    if(name==='parceiro_reserva_logistica_atualizar'){
     const r=window.__fixture.reservas_portal[0],rows=window.__fixture.registros_portal;
     if(args.p_tipo==='separacao')r.quantidade_separada=args.p_quantidade;
     else if(args.p_tipo==='avaria')r.quantidade_avariada=args.p_quantidade;
     else rows.push({reserva_id:r.id,tipo:args.p_tipo,lado:'parceiro',situacao:'enviada',dados:{quantidade:args.p_quantidade-args.p_anterior}});
     const count=t=>rows.filter(x=>x.tipo===t).reduce((n,x)=>n+x.dados.quantidade,0);
     return {data:{separado:r.quantidade_separada||0,avaria:r.quantidade_avariada||0,retirado:count('retirada'),devolvido:count('devolucao'),pendente:count('retirada')-count('devolucao')}};
    }
    if(name==='parceiro_historico_item')return {data:{registros:[{tipo:'entrada',quantidade:20,por_nome:'Dona Vimoso',criado_em:'2026-12-20T12:00:00Z'}],total:1}};
    if(name==='parceiro_manutencao_retornar'){
     const item=window.__fixture.itens.find(i=>i.id===args.p_item);item.manutencao-=args.p_quantidade;item.disponivel+=args.p_quantidade;return {data:null};
    }
    if(name==='parceiro_historico_completo'){const registros=[{tipo:'entrada',quantidade:20,por_nome:'Dona Vimoso',criado_em:'2026-12-20T12:00:00Z'},{tipo:'avaria',quantidade:1,motivo:'Tampo riscado',situacao:'aguardando',criado_em:'2026-12-20T12:10:00Z'},{tipo:'manutencao',quantidade:2,motivo:'Pintura',criado_em:'2026-12-20T12:20:00Z'}];
     const types={entradas:['entrada'],saidas:['baixa'],manutencao:['manutencao','volta'],avarias:['avaria'],cadastro:['catalogo','substituicao']};
     const filtered=registros.filter(r=>!types[args.p_grupo]||types[args.p_grupo].includes(r.tipo));
     return {data:{registros:filtered,total:filtered.length}};
    }
    if(name==='parceiro_disponibilidade')return {data:[{id:'item',nome:'CADEIRA VIMOSO',total:20,manutencao:2,comprometido:5,livre:13}]};
    if(name==='parceiro_portal_registrar'){
     if(['retirada','devolucao'].includes(args.p_tipo))window.__fixture.registros_portal.push({reserva_id:args.p_dados.reserva_id,tipo:args.p_tipo,lado:'parceiro',situacao:'enviada',dados:args.p_dados});
     return {data:'registro'};
    }
    return {data:{}};
   },storage:{from:()=>({createSignedUrls:async()=>({data:[]})})}};
  },fixture);
  await page.goto('http://portal.teste/Modulos/Comercial/Terceirizacoes/parceiro.html');
  await page.locator('#pcApp').waitFor({state:'visible'});
  const navigate=async(key)=>{
    if(await page.locator('#pcMenuAbrir').isVisible() && await page.locator('#pcMenuAbrir').getAttribute('aria-expanded')!=='true')await page.locator('#pcMenuAbrir').click();
    const target=page.locator(`[data-aba="${key}"]`);
    await target.click();
    await page.locator('#pcConteudo').waitFor({state:'visible'});
    assert.equal(await page.locator('#pcModuloAtual, .pc-titulo-central').count(),0);
    assert.equal(await target.getAttribute('aria-current'),'page');
    assert.equal(await page.locator('#pcAbas details').count(),0);
    assert.equal(await page.locator('#pcWorkspace').getAttribute('inert'),null);
  };

  assert.equal(await page.locator('.pc-reservas-mes th').first().innerText(),'Item');
  assert.deepEqual(await page.locator('.pc-reservas-mes th').allTextContents(),['Item','Qtd.','Pedido','Situação','Retirada prevista','Devolução prevista','Separado','Retirado','Devolvido','Pendente','Avaria']);
  assert.equal(await page.locator('.pc-reservas-mes .pc-num').innerText(),'47');
  assert.equal(await page.locator('.pc-reservas-mes [data-avaria-item]').count(),0);
  assert.equal(await page.locator('.pc-reservas-mes [data-logistica="avaria"]').inputValue(),'0');

  assert.equal(await page.locator('[data-aba="agenda"], [data-aba="cobrancas"]').count(),0);
  const search=page.locator('#pcBusca');
  await search.fill('47');
  assert.equal(await page.locator('.pc-reservas-mes tbody tr').count(),1);
  await search.fill('inexistente');
  await page.getByText('Nada encontrado com essa pesquisa neste mês.',{exact:true}).waitFor();
  await search.fill('');
  assert.equal(await page.getByRole('button',{name:'Confirmar quantidade',exact:true}).count(),0);
  const edit=async(type,value)=>{
    const field=page.locator(`[data-logistica="${type}"]`);
    await field.fill(String(value));await field.press('Tab');
    await page.waitForFunction(({type,value})=>document.querySelector(`[data-logistica="${type}"]`)?.dataset.anterior===String(value),{type,value});
    assert.equal(await field.inputValue(),String(value));
  };
  assert.equal(await page.locator('[data-op="separacao"], [data-op="retirada"], [data-op="devolucao"]').count(),0);
  await edit('separacao',3);
  await edit('avaria',2);
  await page.locator('#pcAtualizar').click();
  await page.waitForFunction(()=>document.querySelector('[data-logistica="avaria"]')?.value==='2');
  assert.equal(await page.locator('#pcModal').getAttribute('open'),null);
  await edit('avaria',1);
  await navigate('estoque');
  await page.getByText('Seu valor unitário',{exact:true}).waitFor();
  await page.locator('#pcHistoricoLateral').getByText('Dona Vimoso',{exact:true}).waitFor();
  assert(await page.locator('.pc-estoque-layout.pc-historico-aberto').isVisible());
  const historyTabs=page.locator('#pcHistoricoLateral');
  await historyTabs.getByRole('tab',{name:'Entradas',exact:true}).click();
  await historyTabs.getByText('Dona Vimoso',{exact:true}).waitFor();
  assert.equal(await historyTabs.getByText('Tampo riscado',{exact:true}).count(),0);
  await historyTabs.getByRole('tab',{name:'Saídas',exact:true}).click();
  await historyTabs.getByText('Nenhum registro deste item.',{exact:true}).waitFor();
  await historyTabs.getByRole('tab',{name:'Manutenção',exact:true}).click();
  await historyTabs.getByText('Pintura',{exact:true}).waitFor();
  assert.equal(await historyTabs.getByText('Dona Vimoso',{exact:true}).count(),0);
  await historyTabs.getByRole('tab',{name:'Todos',exact:true}).click();
  await historyTabs.getByText('Tampo riscado',{exact:true}).waitFor();
  assert.equal(await historyTabs.locator('h2').count(),0);
  assert.equal(await historyTabs.getByText('Histórico do item',{exact:true}).count(),0);
  assert.equal(await historyTabs.getByRole('tablist').count(),1);
  assert.equal(await historyTabs.getByRole('tabpanel').count(),1);
  assert.deepEqual(await historyTabs.locator('.pc-historico-tabela th').allTextContents(),['Data e hora','Tipo','Quantidade','Descrição','Situação','Responsável']);
  assert.equal(await historyTabs.locator('.pc-historico-tabela tbody tr').count(),3);
  const historyFits=()=>page.locator('#pcHistoricoLateral, #pcHistoricoLateral .pc-planilha-wrap, #pcHistoricoLateral .pc-historico-abas').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1));
  for(const width of [1920,1600,1280]) {
    await page.setViewportSize({width,height:1000});
    assert(await historyFits(),`History must fit at ${width}px`);
  }
  await page.setViewportSize({width:1600,height:1000});
  await historyTabs.getByRole('tab',{name:'Todos',exact:true}).press('ArrowRight');
  await historyTabs.getByRole('tabpanel').getByText('Dona Vimoso',{exact:true}).waitFor();
  assert.equal(await historyTabs.getByRole('tab',{name:'Entradas',exact:true}).getAttribute('aria-selected'),'true');
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'pcHistoricoAba-entradas');
  await historyTabs.getByRole('tab',{name:'Entradas',exact:true}).press('Home');
  await historyTabs.getByRole('tabpanel').getByText('Tampo riscado',{exact:true}).waitFor();
  assert.deepEqual(await page.locator('.pc-estoque-lista .pc-planilha th').allTextContents(),['','Item','Seu valor unitário','Total','Em manutenção','Disponível']);
  assert((await page.locator('[data-historico-item="item"] td').nth(1).innerText()).includes('L: 0,4 m · A: 0,9 m · P: 0,4 m'));
  assert.equal(await page.locator('#pcAbas [data-aba="avarias"]').count(),0);
  assert.equal(await page.locator('.pc-estoque-lista [data-mov],.pc-estoque-lista [data-op="catalogo"],.pc-estoque-lista [data-avaria-pedido]').count(),0);
  const toolbarRows=await page.locator('.pc-estoque-ferramentas > button').evaluateAll(nodes=>nodes.map(n=>Math.round(n.getBoundingClientRect().top)));
  assert.equal(new Set(toolbarRows).size,1);
  for(const tipo of ['baixa','entrada']) {
    await page.locator(`.pc-estoque-ferramentas [data-mov="${tipo}"]`).click();
    await page.locator('#pcModal select[name="item"]').selectOption('item');
    await page.locator('#pcModal input[name="qtd"]').fill('2');
    await page.locator('#pcModal textarea[name="motivo"]').fill('Ajuste do estoque');
    await page.locator('#pcModalRodape').getByRole('button',{name:'Salvar',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#pcModal').open);
    assert(await page.evaluate(tipo=>__calls.some(c=>c.name==='parceiro_estoque'&&c.args.p_tipo===tipo&&c.args.p_item==='item'&&c.args.p_quantidade===2),tipo));
  }
  await page.locator('.pc-estoque-ferramentas [data-op="catalogo"]').click();
  await page.locator('#pcModal select[name="item"]').selectOption('item');
  assert.equal(await page.locator('#pcModal select[name="item"]').inputValue(),'item');
  await page.locator('#pcModalRodape').getByRole('button',{name:'Cancelar',exact:true}).click();
  await page.locator('.pc-estoque-ferramentas [data-op="manutencao-escolher"]').click();
  assert.equal(await page.getByRole('button',{name:'Retorno da manutenção',exact:true}).count(),0);
  await page.locator('#pcModal').getByRole('button',{name:'Colocar em manutenção',exact:true}).click();
  await page.locator('#pcModal select[name="item"]').selectOption('item');
  await page.locator('#pcModalRodape').getByRole('button',{name:'Continuar',exact:true}).click();
  assert(await page.locator('#pcModal input[name="previsao"]').isVisible());
  await page.locator('#pcModalRodape').getByRole('button',{name:'Cancelar',exact:true}).click();
  await page.evaluate(()=>{
    __fixture.itens.push({id:'outro',nome:'MESA EM MANUTENCAO',quantidade:3,manutencao:1,disponivel:2},{id:'livre',nome:'MESA DISPONIVEL',quantidade:3,manutencao:0,disponivel:3});
  });
  await page.locator('#pcAtualizar').click();
  await page.locator('[data-historico-item="outro"]').waitFor();
  await page.locator('.pc-estoque-ferramentas [data-op="manutencao-escolher"]').click();
  await page.locator('#pcModal').getByRole('button',{name:'Retirar da manutenção',exact:true}).click();
  assert.equal(await page.locator('#pcModal [data-retorno-item]').count(),2);
  assert.equal(await page.locator('#pcModal [data-retorno-item="livre"]').count(),0);
  await page.locator('#pcModalRodape').getByRole('button',{name:'Retirar selecionados',exact:true}).click();
  await page.getByText('Selecione pelo menos um item.',{exact:true}).waitFor();
  for(const id of ['item','outro']) {
    const row=page.locator(`[data-retorno-item="${id}"]`);
    await row.locator('[data-retorno-selecionar]').check();
    await row.locator('[data-retorno-quantidade]').fill('1');
  }
  await page.locator('#pcModalRodape').getByRole('button',{name:'Retirar selecionados',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('#pcModal').open);
  assert(await page.evaluate(()=>['item','outro'].every(id=>__calls.some(c=>c.name==='parceiro_manutencao_retornar'&&c.args.p_item===id&&c.args.p_quantidade===1))));
  await page.evaluate(()=>__fixture.itens.forEach(i=>i.manutencao=0));
  await page.locator('#pcAtualizar').click();
  await page.waitForFunction(()=>document.querySelector('[data-historico-item="item"]').cells[4].textContent==='0');
  await page.locator('.pc-estoque-ferramentas [data-op="manutencao-escolher"]').click();
  await page.locator('#pcModal').getByRole('button',{name:'Retirar da manutenção',exact:true}).click();
  await page.getByText('Nenhum item em manutenção.',{exact:true}).waitFor();
  await page.locator('#pcModalRodape').getByRole('button',{name:'Fechar',exact:true}).click();
  await page.evaluate(()=>{__fixture.itens=__fixture.itens.filter(i=>i.id==='item');__fixture.itens[0].manutencao=2;__fixture.itens[0].disponivel=18;});
  await page.locator('#pcAtualizar').click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-historico-item]').length===1);
  assert.equal(await page.locator('.pc-estoque-ferramentas [data-avaria-pedido]').count(),0);
  await page.screenshot({path:'tests/parceiro-estoque-desktop.png',fullPage:true});
  await page.locator('.pc-estoque-lista [data-historico-item="item"]').click();
  const side=page.locator('#pcHistoricoLateral');
  await side.getByText('Dona Vimoso',{exact:true}).waitFor();
  await side.getByText('Tampo riscado',{exact:true}).waitFor();
  await side.getByText('Pintura',{exact:true}).waitFor();
  assert.equal(await page.locator('#pcModal').getAttribute('open'),null);
  const listBox=await page.locator('.pc-estoque-lista').boundingBox(),sideBox=await side.boundingBox();
  assert(sideBox.x>=listBox.x+listBox.width,'History appears beside the stock list');
  await page.screenshot({path:'tests/parceiro-estoque-historico-desktop.png',fullPage:true});
  assert(await side.isVisible());
  await page.locator('.pc-estoque-lista [data-historico-item="item"]').press('Enter');
  await side.getByText('Tampo riscado',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  assert(await side.isVisible());
  assert.equal(await page.locator('#pcAbas [data-aba="manutencao"]').count(),0);
  await navigate('fechamentos');
  await page.getByRole('button',{name:'Questionar item',exact:true}).click();
  await page.locator('#pcModal textarea[name="descricao"]').fill('Conferir a quantidade deste item');
  await page.locator('#pcModalRodape').getByRole('button',{name:'Enviar',exact:true}).click();
  assert(await page.evaluate(()=>__calls.some(c=>c.name==='parceiro_portal_registrar'&&c.args.p_tipo==='divergencia'&&c.args.p_dados.descricao.startsWith('CADEIRA VIMOSO:'))));
  await page.getByRole('button',{name:'Solicitar fechamento',exact:true}).click();
  await page.locator('#pcModal input[name="inicio"]').fill('2027-01-01');
  await page.locator('#pcModal input[name="fim"]').fill('2027-01-31');
  await page.locator('#pcModal input[name="fim"]').press('Tab');
  await page.locator('[data-previa-fechamento]').getByText('CADEIRA VIMOSO',{exact:true}).waitFor();
  assert((await page.locator('[data-previa-fechamento]').innerText()).includes('50,00'));
  await page.locator('#pcModalRodape').getByRole('button',{name:'Cancelar',exact:true}).click();
  await navigate('reservas');
  await edit('retirada',2);
  await edit('devolucao',1);
  assert.equal(await page.locator('[data-pendente="reserva"]').innerText(),'1');
  await edit('retirada',3);
  assert.equal(await page.locator('[data-pendente="reserva"]').innerText(),'2');
  await edit('retirada',2);
  assert.equal(await page.locator('[data-pendente="reserva"]').innerText(),'1');
  await navigate('disponibilidade');
  await page.locator('#pcDisponibilidade').getByRole('button',{name:'Consultar',exact:true}).click();
  await page.locator('#pcDisponibilidadeResultado').getByText('13',{exact:true}).waitFor();
  await navigate('ocorrencias');
  await page.getByRole('button',{name:'+ Registrar ocorrência',exact:true}).click();
  await page.locator('#pcModal select[name="categoria"]').selectOption('troca');
  await page.locator('#pcModal textarea[name="descricao"]').fill('Recebemos um modelo diferente');
  await page.locator('#pcModalRodape').getByRole('button',{name:'Enviar',exact:true}).click();
  assert(await page.evaluate(()=>__calls.some(c=>c.name==='parceiro_portal_registrar'&&c.args.p_tipo==='ocorrencia')));
  await navigate('acessos');
  await page.getByRole('button',{name:'+ Novo acesso',exact:true}).click();
  assert(await page.locator('#pcModal input[name="senha"]').isVisible());
  await page.locator('#pcModalRodape').getByRole('button',{name:'Cancelar',exact:true}).click();
  await navigate('reservas');
  await page.screenshot({path:'tests/parceiro-operacao-desktop.png',fullPage:true});
  const menuRows=await page.locator('#pcAbas > button').evaluateAll(nodes=>nodes.filter(n=>!n.hidden).map(n=>Math.round(n.getBoundingClientRect().top)));
  assert.equal(new Set(menuRows).size,1,'Modules must remain side by side');
  await page.screenshot({path:'tests/parceiro-menu-desktop.png',fullPage:true});
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:390,height:844});
  await navigate('estoque');
  await page.locator('.pc-estoque-lista [data-historico-item="item"]').click();
  await side.getByText('Tampo riscado',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  assert(await historyFits(),'History must fit on mobile');
  await page.screenshot({path:'tests/parceiro-estoque-historico-mobile.png',fullPage:true});
  assert(await side.isVisible());
  await page.locator('#pcMenuAbrir').click();
  assert.equal(await page.locator('#pcWorkspace').getAttribute('inert'),'');
  await page.screenshot({path:'tests/parceiro-menu-mobile.png',fullPage:true});
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#pcMenuAbrir').getAttribute('aria-expanded'),'false');
  await navigate('reservas');
  await page.screenshot({path:'tests/parceiro-operacao-mobile.png',fullPage:true});
  const hasOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
  assert.equal(hasOverflow,false,'The whole page must not overflow on mobile');
  await page.evaluate(()=>{__fixture.perfil='estoque';});
  await page.locator('#pcAtualizar').click();
  await page.locator('[data-aba="estoque"][aria-current="page"]').waitFor({state:'attached'});
  assert.equal(await page.locator('[data-aba="fechamentos"]').getAttribute('hidden'),'');
  assert.equal(await page.locator('[data-aba="acessos"]').getAttribute('hidden'),'');
  await page.goto('http://portal.teste/team-test');
  await page.addScriptTag({content:fs.readFileSync('Modulos/Comercial/Terceirizacoes/central-parceiros-equipe.js','utf8')});
  await page.evaluate(async()=>{
    window.__teamCalls=[];
    const dados={pode_comercial:true,pode_financeiro:true,chave:'chave',itens:[{id:'item',nome:'Cadeira'}],reservas:[{id:'reserva',item_id:'item',referencia:'RV-12345678'}],pagamentos:[{id:'titulo',valor:50,competencia:'2027-01-11'}],registros:[{id:'solicitacao',tipo:'fechamento',situacao:'enviada',lado:'parceiro',autor:'Vimoso',criado_em:'2026-12-20T12:00:00Z',dados:{inicio:'2027-01-01',fim:'2027-01-31',total:50,linhas:[{itens:[{nome:'Cadeira',quantidade:5,custo:10,total:50}]}]}}]};
    window.teamSb={rpc:async(name,args)=>{__teamCalls.push({name,args});return {data:name==='sublocacao_portal_listar'?dados:null};},storage:{from:()=>({createSignedUrls:async()=>({data:[]})})}};
    await CentralParceirosEquipe.pintar({sb:teamSb,emp:'empresa',fornecedor:'forn',sub:'operacao',alvo:document.getElementById('team'),pode:true});
  });
  await page.locator('[data-portal-registro="solicitacao"] [data-portal-resposta]').fill('Conferido para abrir análise financeira');
  await page.getByRole('button',{name:'Aprovar',exact:true}).click();
  assert(await page.evaluate(()=>__teamCalls.some(c=>c.name==='sublocacao_portal_decidir'&&c.args.p_acao==='aprovada')));
  await page.getByText('Prazo para confirmar reservas',{exact:true}).click();
  await page.locator('[data-portal-prazo] input[name="prazo"]').fill('2027-01-08T12:00');
  await page.getByRole('button',{name:'Salvar prazo',exact:true}).click();
  assert(await page.evaluate(()=>__teamCalls.some(c=>c.name==='sublocacao_reserva_prazo')));
  assert.deepEqual(errors,[]);
  console.log('OK: reservations, partial quantity, item history, maintenance, closure preview, logistics, availability, occurrences, users and mobile.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
