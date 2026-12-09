const {test}=require('node:test'),assert=require('node:assert/strict'),{createFechamentoDB}=require('./compras-fechamento-fixture.cjs');
const emp='10000000-0000-0000-0000-000000000001',forn='30000000-0000-0000-0000-000000000001';
test('Serviço cotado tem cobrança única, atendimento operacional e pagamento após confirmação',async()=>{
 const db=await createFechamentoDB({servicos:true});try{
  const rpc=async(a,d)=>(await db.query('select manutencao_predial_operar($1,$2,$3) r',[emp,a,d])).rows[0].r;
  const s=await rpc('criar',{token:'70000000-0000-0000-0000-000000000001',titulo:'Pintura do galpão',local:'Galpão',descricao:'Pintar paredes internas'});
  await db.query('select compras_manutencao_sincronizar(s) from manutencao_predial_solicitacoes s where id=$1',[s.id]);
  const n=(await db.query("select id from compras_registros where dados->>'predial_id'=$1",[s.id])).rows[0].id;
  const dados={fornecedor_id:forn,fornecedor_nome:'Fornecedor A',valor_total:100,items:[{id:'servico1',nome:'Pintura',quantidade:1,quantidade_recebida:0,valor_unitario:100,valor_total:100,need_allocations:[{purchase_request_id:n,quantidade_alocada:1}]}]};
  const o=(await db.query("insert into compras_registros(empresa_id,tipo,numero,status,dados) values($1,'pedido',500,'aguardando_recebimento',$2) returning id",[emp,dados])).rows[0].id;
  let consulta=await rpc('consultar',{id:s.id});assert.equal(consulta.execucao_tipo,'externa');assert.equal(consulta.compras_vinculadas[0].id,o);
  await db.query("select compras_pedido_pagamento($1,$2,'boleto',$3,100,null,null,'2026-11-18')",[emp,o,[{vencimento:'2026-12-18',valor:100}]]);
  const titulo=(await db.query('select * from fin_pagar where origem_id=$1',[o])).rows[0];assert.equal(titulo.manutencao_confirmada,false);
  await assert.rejects(db.query('update fin_pagar set pago=100 where id=$1',[titulo.id]),/confirme o serviço/);
  await assert.rejects(db.query("insert into fin_pagar(empresa_id,origem,origem_id,valor) values($1,'manutencao_predial',$2,100)",[emp,s.id]),/pedido de compra/);
  await rpc('atualizar',{id:s.id,updated_at:consulta.updated_at,status:'agendada',programada_para:'2026-12-01',prioridade:'normal',responsavel:'Equipe contratada',retorno:'Fornecedor agendado'});
  consulta=await rpc('consultar',{id:s.id});assert.equal(consulta.status,'agendada');
  assert.equal(Number((await db.query("select count(*) n from fin_pagar where status<>'cancelado'")).rows[0].n),1,'salvar atendimento não gera segunda conta');
  await rpc('confirmar',{id:s.id,updated_at:consulta.updated_at});
  assert.equal((await db.query('select manutencao_confirmada from fin_pagar where id=$1',[titulo.id])).rows[0].manutencao_confirmada,true);
  const pedido=(await db.query('select status,dados from compras_registros where id=$1',[o])).rows[0];assert.equal(pedido.status,'recebido');assert.equal(pedido.dados.items[0].quantidade_recebida,1);
  await db.query('update fin_pagar set pago=100 where id=$1',[titulo.id]);
  // O caminho direto também continua válido, mas não pode gerar um segundo pedido.
  await db.exec(`update fornecedores set fechamento_mensal=true,fechamento_dia=30 where id='${forn}'`);
  const direto=await rpc('criar',{token:'70000000-0000-0000-0000-000000000002',titulo:'Revisão elétrica',local:'Galpão',descricao:'Revisar tomadas'});
  await db.query('select compras_manutencao_sincronizar(s) from manutencao_predial_solicitacoes s where id=$1',[direto.id]);
  await rpc('atualizar',{id:direto.id,updated_at:direto.updated_at,execucao_tipo:'externa',fornecedor_id:forn,valor:200,forma_pagamento:'boleto',condicao_pagamento:'Fechamento mensal',parcelas:[{vencimento:'2027-01-10',valor:200}],status:'execucao',prioridade:'normal'});
  const contaDireta=(await db.query('select *,vencimento::text venc from fin_pagar where origem_id=$1',[direto.id])).rows[0];assert.equal(contaDireta.aguardando_fechamento,true);
  const fim=(await db.query('select fim::text from fin_parceiro_periodo($1,current_date)',[forn])).rows[0].fim;assert.equal(contaDireta.venc,fim);
  const nDireta=(await db.query("select id from compras_registros where dados->>'predial_id'=$1",[direto.id])).rows[0].id;
  const repetido={...dados,items:[{...dados.items[0],need_allocations:[{purchase_request_id:nDireta,quantidade_alocada:1}]}]};
  await assert.rejects(db.query("insert into compras_registros(empresa_id,tipo,numero,status,dados) values($1,'pedido',501,'aguardando_recebimento',$2)",[emp,repetido]),/já foi contratado/);
 }finally{await db.close();}
});
test('Atendimento na tela mantém valores no pedido e permite salvar execução e confirmar serviço',async()=>{
 const {chromium}=require('playwright'),fs=require('node:fs');
 const browser=await chromium.launch({channel:'msedge',headless:true});try{
  const page=await browser.newPage();const erros=[];page.on('pageerror',e=>erros.push(e.message));
  const path=require('node:path');
  await page.route('**/*',r=>{const u=r.request().url();if(!u.startsWith('http://acervo.teste/'))return r.abort();const f=path.join(process.cwd(),decodeURIComponent(new URL(u).pathname));if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({body:fs.readFileSync(f),contentType:{'.css':'text/css','.woff2':'font/woff2'}[path.extname(f)]||'application/octet-stream'});});
  await page.setContent('<base href="http://acervo.teste/Modulos/Estoque/Compras/"><link rel="stylesheet" href="../../../styles/global.css"><link rel="stylesheet" href="compras.css"><link rel="stylesheet" href="compras-tables.css"><link rel="stylesheet" href="compras-predial.css"><link rel="stylesheet" href="compras-sistema.css"><link rel="stylesheet" href="../../Financeiro/financeiro.css"><link rel="stylesheet" href="compras-interno.css"><body class="compras-page" data-compras-pagina="servico"><input id="comprasSearch"><b id="needsServicosBadge"></b><button data-pv-tab="needs-servicos">Serviços</button><table><tbody id="predialComprasBody"></tbody></table><p id="predialComprasRetorno"></p></body>');
  await page.evaluate(({emp,forn})=>{
   window.aguardarContexto=async()=>({empresa_id:emp});window.alerta=()=>{};window.__chamadas=[];
   window.__servico={id:'servico',numero:1,gerenciar:true,titulo:'Pintura',local:'Galpão',status:'execucao',prioridade:'normal',execucao_tipo:'externa',fornecedor_id:forn,updated_at:'2026-11-29T12:00:00Z',compras_vinculadas:[{id:'pedido',numero:500}],parcelas:[]};
   window.AcervoComprasAPI={listSuppliers:async()=>[{id:forn,nome:'Fornecedor A'}]};
   window.supabaseClient={rpc:async(_,{p_acao,p_dados})=>{__chamadas.push({acao:p_acao,dados:p_dados});if(p_acao==='atualizar')Object.assign(__servico,p_dados);if(p_acao==='confirmar')Object.assign(__servico,{status:'concluida',confirmado_em:'2026-11-29T13:00:00Z'});return {data:p_acao==='listar'?{itens:[__servico]}:structuredClone(__servico),error:null};}};
  },{emp,forn});
  await page.addScriptTag({content:fs.readFileSync('Modulos/Estoque/Compras/compras-navegacao.js','utf8')});
  await page.addScriptTag({type:'module',content:fs.readFileSync('Modulos/Estoque/Compras/compras-predial.mjs','utf8')});
  await page.waitForFunction(()=>window.ComprasPredialAbrir);await page.evaluate(()=>ComprasPredialAbrir('servico'));
  const modal=page.locator('section.predial-atendimento');await modal.waitFor({state:'visible'});
  assert.equal(await page.locator('dialog[open]').count(),0);
  assert.match(await modal.innerText(),/Valores e pagamento são definidos no pedido/);
  for(const width of [1366,390]){
   await page.setViewportSize({width,height:1000});
   assert.equal(await modal.locator('h2').evaluate(e=>getComputedStyle(e).fontSize),'18px');
   assert.ok(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'servico cabe na janela em '+width);
   fs.mkdirSync('.tmp',{recursive:true});await page.screenshot({path:'.tmp/compras-servico-financeiro-'+width+'.png'});
  }
  assert.equal(await modal.locator('[name="valor"]:enabled,[name="forma_pagamento"]:enabled,[data-valor]:enabled').count(),0);
  await modal.locator('[name="retorno"]').fill('Serviço executado e conferido');await modal.getByRole('button',{name:'Salvar atendimento'}).click();
  await page.waitForFunction(()=>__chamadas.some(x=>x.acao==='atualizar'));
  const chamada=await page.evaluate(()=>__chamadas.find(x=>x.acao==='atualizar'));assert.equal(chamada.dados.retorno,'Serviço executado e conferido');assert.equal(chamada.dados.valor,undefined);assert.equal(chamada.dados.parcelas,undefined);
  await modal.locator('[data-confirmar]').click();await page.getByRole('button',{name:'Confirmar serviço realizado',exact:true}).click();
  await page.waitForFunction(()=>__chamadas.some(x=>x.acao==='confirmar'));await page.waitForSelector('.predial-atendimento [data-confirmar]',{state:'detached'});
  assert.deepEqual(erros,[]);
 }finally{await browser.close();}
});
