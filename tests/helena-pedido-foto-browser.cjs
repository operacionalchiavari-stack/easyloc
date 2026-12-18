const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),BASE='http://acervo.teste/';
const fonte=fs.readFileSync(path.join(__dirname,'pedido-historico-browser.cjs'),'utf8').replace(/\r\n/g,'\n');
let mock=vm.runInNewContext(fonte.slice(0,fonte.indexOf('\n(async()=>{'))+'\nmock;',{require,__dirname,Buffer,process});
mock=mock.replace('const canal =',"banco.itens.forEach(i=>{i.tipo='Item';i.ativo=true;});const canal =");
mock+=`\n(() => {
 const criar=window.supabase.createClient;
 window.supabase.createClient=(...args)=>{
  const c=criar(...args),rpc=c.rpc,from=c.storage.from;
  c.storage.from=(bucket)=>({...from(bucket),uploadToSignedUrl:async(path,token,blob)=>{window.__uploadOriginal={bucket,path,mime:blob.type,size:blob.size};return {data:{path}};}});
  c.rpc=async(nome,args)=>{
   if(nome==='pedido_salvar_revisao_helena'){
    if(window.__falharHelena){window.__falharHelena=false;return {error:{message:'Falha simulada ao arquivar o print'}};}
    const count=Number(localStorage.getItem('helena-salvou')||0)+1;localStorage.setItem('helena-salvou',count);localStorage.setItem('helena-parametros',JSON.stringify(args));
    localStorage.setItem('historico-pedido',JSON.stringify([{id:args.p_evidencia.id,tipo:'conversa',descricao:'Solicitação por imagem · Helena · Revisada e salva',detalhe:{imagens:args.p_evidencia.imagens,texto:args.p_evidencia.resumo},autor:'Ana',quando:'2026-12-15T14:00:00Z'}]));
    return {data:{id:args.p_id||'pedido-novo',revisao:1}};
   }
   return rpc(nome,args);
  };
  c.functions.invoke=async(nome,{body})=>{
   window.__helenaUltimo=body;
   if(body.action==='historico')return {data:{nome:'Helena',mensagens:[]}};
   if(body.action==='arquivo_upload')return {data:{path:'e1/u1/solicitacao.png',bucket:'pedido-helena',token:'upload'}};
   if(body.action==='conversar')return {data:{nome:'Helena',revisao_necessaria:true${process.env.HELENA_AUTO?',aplicacao_automatica:true':process.env.HELENA_AMBIGUA?',aplicacao_automatica:false':''},mensagem:{papel:'assistant',conteudo:${JSON.stringify(process.env.HELENA_AMBIGUA?'Em qual ambiente devo alterar o sofá?':'Preparei a alteração solicitada no print.')},anexos:[]},acoes:[{tipo:'quantidade',item_id:'i1',ambiente:'Lounge',quantidade:5}]}};
   return {data:{}};
  };
  return c;
 };
})();`;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
(async()=>{
 const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{channel:'msedge'});try{
  const page=await browser.newPage({viewport:{width:1440,height:900}}),erros=[];
  page.on('pageerror',e=>{if(!/lucide/.test(e.message))erros.push(e.message);});
  await page.addInitScript(()=>{if(location.origin!=='http://acervo.teste')return;sessionStorage.setItem('login_ok','1');sessionStorage.setItem('empresa_id','e1');if(!crypto.randomUUID)crypto.randomUUID=()=> 'teste-'+Math.random().toString(36).slice(2);});
  await page.route('**/*',r=>{
   const u=r.request().url();if(u.includes('supabase-js'))return r.fulfill({body:mock,contentType:'text/javascript'});
   if(u.startsWith('https://fixture/'))return r.fulfill({body:png,contentType:'image/png'});
   if(!u.startsWith(BASE))return r.abort();const file=path.join(root,decodeURIComponent(new URL(u).pathname));
   if(!fs.existsSync(file))return r.fulfill({status:404,body:''});
   return r.fulfill({body:fs.readFileSync(file),contentType:{'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream'});
  });
  await page.goto(BASE+'Modulos/Comercial/Pedidos/pedido.html?projeto=pj1&modo=editar');
  await page.waitForFunction(()=>document.querySelectorAll('tr.item-row[data-item-id]').length===2);
  await page.fill('#horaColeta','16:00');await page.selectOption('#tipoEventoSelect','casamento');
  await page.evaluate(novo=>{document.getElementById('localIdHidden').value='local-fixture';window.__pedidoClienteAtual={nome:'Lis Baêtas',foto:'https://fixture/decoradora.png'};window.__PEDIDO_ATUAL_ID=novo?null:'pedido-123';window.__PEDIDO_DADOS_ATUAL={...(window.__PEDIDO_DADOS_ATUAL||{}),revisao:0};if(novo)window.__pedidoProjetoComercial.dados.ambientes=[];},Boolean(process.env.HELENA_NOVO));
  await page.locator('.ct-linha [data-etapa="lista"]').click();
  await page.evaluate(()=>{const alerta=window.alerta;window.__avisosHelena=[];window.alerta=(...args)=>{window.__avisosHelena.push(args);return alerta(...args);};});
  const frame=page.frameLocator('iframe.pedido-catalogo-real');await frame.locator('#catalogAssistenteBotao').click();
  await frame.locator('[data-cas-input]').waitFor();
  const antes=await frame.locator('body').evaluate(()=>JSON.stringify(window.catalogAssistenteProjeto.retrato()));
  if(process.env.HELENA_FALHA)await page.evaluate(()=>window.__falharHelena=true);
  await frame.locator('.cas-lado-retrato img').waitFor();
  assert.equal(await frame.locator('.cas-lado-retrato img').getAttribute('src'),'https://fixture/decoradora.png');
  if(!process.env.HELENA_NOVO){
    const linha=frame.locator('.cas-lado-item').first();
    assert.equal(await linha.locator(':scope > :first-child').getAttribute('class'),'cas-lado-quantidade');
    assert.match(await linha.locator('.cas-lado-unitario').innerText(),/300,00/);assert.match(await linha.locator('.cas-lado-valor-total').innerText(),/600,00/);
  }
  await frame.locator('[data-cas-arquivo]').setInputFiles({name:'solicitacao.png',mimeType:'image/png',buffer:png});
  await frame.locator('[data-cas-form] [type="submit"]').click();
  if(process.env.HELENA_AMBIGUA){
    await frame.getByText('Em qual ambiente devo alterar o sofá?',{exact:true}).waitFor();
    assert.equal(await frame.locator('.cas-revisao').count(),0,'não oferece aplicar proposta parcial');
    assert.equal(await page.evaluate(()=>localStorage.getItem('helena-salvou')),null);
    assert.equal(await frame.locator('body').evaluate(()=>JSON.stringify(window.catalogAssistenteProjeto.retrato())),antes);
    assert.deepEqual(erros,[]);console.log('OK: print ambíguo pede esclarecimento sem alterar nem salvar parcialmente.');return;
  }
  if(process.env.HELENA_AUTO){
    if(process.env.HELENA_FALHA){
      await frame.locator('.cas-revisao [role=alert]').waitFor();
      assert.equal(await page.evaluate(()=>localStorage.getItem('helena-salvou')),null,'falha ao arquivar não salva o pedido');
      assert.equal(await frame.locator('body').evaluate(()=>JSON.stringify(window.catalogAssistenteProjeto.retrato())),antes,'falha restaura itens anteriores');
      await frame.locator('[data-cas-confirmar-revisao]').click();
    }
    await page.waitForFunction(()=>localStorage.getItem('helena-salvou')==='1',null,{timeout:20000}).catch(async error=>{console.log('Resposta:',await frame.locator('[data-cas-coluna]').innerText());throw error;});
    const original=await frame.locator('body').evaluate(()=>window.__uploadOriginal);assert.equal(original.bucket,'pedido-helena');assert.equal(original.size,png.length);
    const salvo=await page.evaluate(()=>JSON.parse(localStorage.getItem('helena-parametros')));
    assert.equal(salvo.p_id,process.env.HELENA_NOVO?null:'pedido-123');assert.equal(salvo.p_evidencia.imagens[0].path,'e1/u1/solicitacao.png');
    assert.equal(salvo.p_pedido.observacoes.projeto_comercial.dados.ambientes[0].itens[0].quantidade,5);
    await frame.locator('.cas-revisao').waitFor({state:'detached'});
    assert.match(await frame.locator('[data-cas-coluna]').innerText(),/original.*Histórico/);
    await page.locator('[data-etapa="historico"]').click();await page.locator('.pedido-historico-lista .hc-prints img').waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem('helena-salvou')),'1','um envio produz um salvamento e um histórico');
    assert.deepEqual(erros,[]);console.log('OK: print privado → aplicação automática → pedido salvo com evidência no histórico, sem confirmação adicional.');return;
  }
  await frame.locator('.cas-revisao').waitFor({timeout:15000}).catch(async error=>{console.log('Resposta:',await frame.locator('[data-cas-coluna]').innerText());throw error;});
  assert.match(await frame.locator('.cas-revisao').innerText(),/Sofá Berlim/);
  assert.equal(await frame.locator('body').evaluate(()=>JSON.stringify(window.catalogAssistenteProjeto.retrato())),antes,'análise não aplica ações nem autosave');
  assert.equal(await page.evaluate(()=>localStorage.getItem('helena-salvou')),null);
  const original=await frame.locator('body').evaluate(()=>window.__uploadOriginal);assert.equal(original.bucket,'pedido-helena');assert.equal(original.mime,'image/png');assert.equal(original.size,png.length,'print enviado sem compressão');
  await frame.locator('[data-cas-ajustar-revisao]').click();assert.equal(await frame.locator('.cas-revisao').count(),0);
  assert.equal(await frame.locator('body').evaluate(()=>JSON.stringify(window.catalogAssistenteProjeto.retrato())),antes);
  await frame.locator('[data-cas-input]').fill('Isso, mas confirme a quantidade antes de salvar.');await frame.locator('[data-cas-form] [type="submit"]').click();
  await frame.locator('.cas-revisao').waitFor();
  await page.evaluate(()=>window.__PEDIDO_DADOS_ATUAL.revisao++);
  await frame.locator('[data-cas-confirmar-revisao]').click();
  await frame.locator('.cas-revisao [role="alert"]').waitFor();
  assert.match(await frame.locator('.cas-revisao [role="alert"]').innerText(),/pedido mudou/i);
  assert.equal(await page.evaluate(()=>localStorage.getItem('helena-salvou')),null,'proposta desatualizada não é salva');
  await frame.locator('[data-cas-ajustar-revisao]').click();
  await frame.locator('[data-cas-input]').fill('Confira novamente a alteração com o pedido atual.');await frame.locator('[data-cas-form] [type="submit"]').click();
  await frame.locator('.cas-revisao').waitFor();
  await page.setViewportSize({width:390,height:844});
  await frame.locator('[data-cas-pedido]').click();
  await page.waitForFunction(()=>{const f=document.querySelector('iframe.pedido-catalogo-real'),r=f?.contentDocument.querySelector('.cas-lado-item')?.getBoundingClientRect();return r && r.left>=0 && r.right<=f.contentWindow.innerWidth+1;},null,{timeout:4000}).catch(async e=>{console.log(await frame.locator('.cas-lado-item').first().evaluate(el=>({linha:el.getBoundingClientRect().toJSON(),painel:el.closest('.cas-lado').getBoundingClientRect().toJSON(),largura:innerWidth})));throw e;});
  assert.ok(await frame.locator('.cas-lado-item').first().evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1;}),'colunas cabem no celular');
  assert.equal(await frame.locator('.cas-lado-retrato img').isVisible(),true);
  await frame.locator('[data-cas-pedido-fechar]').click();await page.setViewportSize({width:1440,height:900});
  if(process.env.SHOT)await page.screenshot({path:process.env.SHOT,fullPage:true});
  await frame.locator('[data-cas-confirmar-revisao]').click();
  await page.waitForFunction(()=>localStorage.getItem('helena-salvou')==='1',null,{timeout:15000}).catch(async error=>{
   console.log('Avisos:',await page.evaluate(()=>window.__avisosHelena));console.log('Revisão:',await frame.locator('.cas-revisao').allTextContents());throw error;
  });
  const salvo=await page.evaluate(()=>JSON.parse(localStorage.getItem('helena-parametros')));
  assert.equal(salvo.p_id,process.env.HELENA_NOVO?null:'pedido-123');
  assert.equal(salvo.p_evidencia.imagens[0].path,'e1/u1/solicitacao.png');assert.equal(salvo.p_pedido.observacoes.projeto_comercial.dados.ambientes[0].itens[0].quantidade,5);
  await frame.locator('.cas-revisao').waitFor({state:'detached'});
  await page.locator('[data-etapa="historico"]').click();await page.locator('.pedido-historico-lista .hc-prints img').waitFor();
  assert.match(await page.locator('.pedido-historico-lista').innerText(),/Revisada e salva/);
  assert.deepEqual(erros,[]);console.log('OK: '+(process.env.HELENA_NOVO?'pedido novo':'pedido existente')+', print privado original, revisão sem mutação, pedir ajuste, proposta desatualizada bloqueada, confirmação e imagem no histórico.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
