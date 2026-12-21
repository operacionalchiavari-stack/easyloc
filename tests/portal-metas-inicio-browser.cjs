// Início › Nossas metas: o painel da Central de Metas no lugar do antigo "Metas por setor".
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const styles=[...fs.readFileSync('dashboard.html','utf8').matchAll(/<link\b[^>]*>/g)].map(m=>m[0]).filter(s=>/stylesheet/.test(s)).join('\n');
  const BASE='http://localhost:5599/';
  await page.route('**/*',r=>{
   const u=r.request().url();
   if(u===BASE)return r.fulfill({contentType:'text/html',body:`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${styles}<style>#portalInicio{display:block!important;position:relative!important;inset:auto!important;margin:0!important}.revelar{opacity:1!important;transform:none!important}</style></head><body class="portal-shell"><main id="portalInicio"></main></body></html>`});
   if(u.startsWith(BASE)){const f=path.join(process.cwd(),decodeURIComponent(new URL(u).pathname));if(fs.existsSync(f)&&fs.statSync(f).isFile())return r.fulfill({body:fs.readFileSync(f),contentType:{'.css':'text/css','.js':'application/javascript'}[path.extname(f)]||'application/octet-stream'});return r.fulfill({status:404,body:''});}
   return r.abort();
  });
  await page.goto(BASE);
  const montar=async(resposta)=>page.evaluate(resp=>{
   window.__navegou=null;window.shellNavigate=u=>window.__navegou=u;
   window.aguardarContexto=async()=>({empresa_id:'e1'});
   window.supabaseClient={rpc:async()=>resp};
   document.getElementById('portalInicio').innerHTML=portalMural.metasTeste({premiacoes:{itens:[]}});
   portalMural.iniciarTeste();
  },resposta);
  await page.addScriptTag({content:fs.readFileSync('js/ui/portalMural.js','utf8').replace('window.portalMural = { mostrar: mostrar };','window.portalMural = { mostrar: mostrar, metasTeste:d=>metasSetoresVisaoHtml(d)+premiacoesInicioHtml(d), iniciarTeste:iniciarConquistasSetores };')});
  const M=(id,nome,at,extra={})=>({id,nome,indicador:'pecas',escopo:'empresa',status:'ativa',peso:1,regra:'minimo',alvo:10,inicio:'2026-12-01',fim:'2026-12-31',resultado:{valor:at,atingimento:at,atingida:at>=100,amostra:3},...extra});
  const dados={hoje:'2026-12-17',indicadores:[{chave:'pecas',nome:'Peças',area:'Acervo',unidade:'quantidade'}],pessoas:[],
   metas:[M('1','Concluir 15 peças',73),M('2','Limitar avarias',100),M('3','Rascunho antigo',0,{status:'rascunho'}),M('4','Fechada',90,{status:'encerrada'})]};
  await montar({data:dados,error:null});
  await page.locator('#inicioMetas .mp').waitFor();
  assert.match(await page.locator('#metasSetores .rd-titulo h2').innerText(),/Nossas\s*metas/i);
  assert.equal(await page.locator('.quadro-setor,.quadro-taca').count(),0,'sem o quadro antigo por setor');
  assert.equal(await page.locator('#inicioMetas .mp-linha').count(),2,'só as metas ativas');
  assert.equal(await page.locator('#inicioMetas .mh-det').count(),0);
  assert.equal(await page.locator('.quadro-premiacoes').count(),1,'premiações continuam embaixo');
  await page.locator('#inicioMetas .mp-linha').first().click();
  assert.equal(await page.evaluate(()=>window.__navegou),'Modulos/Chiavari/CentralMetas/central.html');
  fs.mkdirSync('.tmp',{recursive:true});
  await page.locator('#metasSetores').screenshot({path:'.tmp/portal-metas-inicio.png'});
  await page.setViewportSize({width:390,height:900});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'sem rolagem lateral no celular');
  // Sem acesso à Central de Metas: a parte das metas some
  await page.setViewportSize({width:1500,height:1000});
  await montar({data:null,error:{message:'Sem acesso à Central de Metas.'}});
  await page.waitForFunction(()=>!document.getElementById('inicioMetas'));
  assert.equal(await page.locator('.quadro-premiacoes').count(),1);
  // Sem metas ativas
  await montar({data:{...dados,metas:[]},error:null});
  await page.locator('#inicioMetas .metas-vazio').filter({hasText:'Nenhuma meta'}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('ok: Início mostra o painel de metas, sem o quadro antigo; sem acesso some; sem metas avisa; clique abre a Central');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
