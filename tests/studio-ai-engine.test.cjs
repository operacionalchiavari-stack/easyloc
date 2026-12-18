const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const source=stripTypeScriptTypes(fs.readFileSync('supabase/functions/studio-ai-engine/index.ts','utf8').replace(/^import .*;\r?\n/gm,''));
function engine({session={valido:true,empresa_id:'empresa',site_exclusivo:true},rows=[],photoResponse,queryError=null}={}){
  const calls=[],queries=[];
  const client={rpc:async()=>({data:session,error:null}),from:table=>{
    const query={table};queries.push(query);
    const builder={select:columns=>(query.columns=columns,builder),eq:(key,value)=>(query[key]=value,builder),in:async(key,ids)=>{query[key]=ids;return {data:rows.filter(row=>ids.includes(row.id)&&(!row.empresa_id||row.empresa_id===query.empresa_id)),error:queryError};}};
    return builder;
  }};
  const context=vm.createContext({comUsoIA:(_,handler)=>handler,createClient:()=>client,instrucoesEmpresa:async()=>'\nDiretrizes da empresa',Deno:{env:{get:name=>name==='SUPABASE_URL'?'https://storage.test':'test-key'}},serve:()=>{},FormData,Blob,Uint8Array,atob,console,URL,AbortSignal,
    fetch:async(url,options)=>{calls.push({url,options});if(!String(url).startsWith('https://api.openai.com/'))return photoResponse?photoResponse(url,options):new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/jpeg'}});return {ok:true,json:async()=>({data:[{b64_json:'result'}]})};}});
  vm.runInContext(source,context);
  return {context,calls,client,queries};
}
const image='data:image/png;base64,AA==';

test('3D por IA exige conta exclusiva da mesma empresa',async()=>{
  const req={headers:{get:()=>null}};
  for(const session of [{valido:true,empresa_id:'empresa',site_exclusivo:false},{valido:false},{valido:true,empresa_id:'outra',site_exclusivo:true}]){
    const {context,calls}=engine({session});
    const acesso=await context.validarAcessoEmpresa(req,'empresa','token');
    assert.equal(acesso.status,session.valido&&session.empresa_id==='empresa'?403:401);
    assert.equal(calls.length,0);
  }
  const {context}=engine();
  assert.equal((await context.validarAcessoEmpresa(req,'empresa','token')).catalogSession.site_exclusivo,true);
});
test('tecido envia duas imagens e preserva instrução de revestimento',async()=>{
  const {context,calls}=engine();
  const input={prompt:'Troque somente o tecido',scene:{preview:image,fabricReference:image,referencePolicy:'fabric_customization'}};
  assert.equal(context.normalizarPrompt(input).prompt,input.prompt);
  const result=await context.generateWithOpenAI(input);
  assert.equal(result.providerStatus,'ok');
  assert.equal(calls[0].options.body.getAll('image[]').length,2);
});
test('renderização preserva uma captura e política de arquitetura',async()=>{
  const {context,calls}=engine();
  await context.generateWithOpenAI({prompt:'Renderize',scene:{preview:image}});
  assert.ok(calls[0].options.body.get('image'));
  assert.match(calls[0].options.body.get('prompt'),/ARQUITETURA/);
});

test('renderização do projeto prioriza cor e luminosidade sobre contraste e diretrizes estéticas',async()=>{
  const {context,calls}=engine();
  context.instrucoesEmpresa=async()=> 'Company style: dramatic lighting and deep contrast.';
  const scene={preview:image,referencePolicy:'furniture_studio_catalog',objects:[{itemName:'Sofá verde'},{itemName:'Poltrona madeira clara'},{itemName:'Poltrona madeira clara'}]};
  await context.generateWithOpenAI({empresa_id:'e',prompt:'Lighting style: directional softbox.',scene});
  const form=calls[0].options.body,prompt=form.get('prompt');
  assert.match(prompt,/2x Poltrona madeira clara/);
  assert.match(prompt,/hue, saturation AND midtone lightness/);
  assert.match(prompt,/gentle localized contact shadows only/);
  assert.match(prompt,/Do not darken or brighten/);
  assert.ok(prompt.lastIndexOf('Color and brightness fidelity take priority')>prompt.indexOf('Company style:'),'proteção de cor encerra as instruções enviadas ao provedor');
  assert.deepEqual([...new Uint8Array(await form.get('image').arrayBuffer())],[0],'a referência original chega intacta ao provedor');
  assert.equal(form.getAll('image').length,1);
  assert.equal(form.get('n'),'1');
});

test('a proteção de cor do estúdio não interfere na troca de tecido nem na política de arquitetura',()=>{
  const {context}=engine();
  assert.match(context.normalizarPrompt({prompt:'Suave',scene:{referencePolicy:'furniture_studio_catalog'}}).prompt,/MANDATORY PRODUCT COLOR FIDELITY/);
  for(const referencePolicy of ['fabric_customization','furniture_strict_literal_scene','furniture_strict_architecture_adaptive']){
    const {prompt}=context.normalizarPrompt({prompt:'Instrução original',scene:{referencePolicy}});
    assert.doesNotMatch(prompt,/MANDATORY PRODUCT COLOR FIDELITY/);
    assert.match(prompt,/Instrução original/);
  }
});

test('o editor do projeto envia a mesma referência e pede fidelidade de cor nos dois estilos de luz',()=>{
  const cliente=fs.readFileSync('Modulos/Comercial/Catalogo/catalogo-studio3d.mjs','utf8');
  const trecho=cliente.slice(cliente.indexOf('const LUZ_ESTUDIO ='),cliente.indexOf('async function executarIA('));
  const vetor={toArray:()=>[0,0,0]};
  const context=vm.createContext({capturarFotoEstudio:()=>({src:image,largura:2160,altura:1440}),sessionStorage:{getItem:()=>null},
    studio:{empresaId:'e',objects:[],camera:{position:vetor,fov:27},orbit:{target:vetor}}});
  vm.runInContext(trecho,context);
  for(const iluminacao of ['suave','cenica']){
    const corpo=context.montarCorpoIA({iluminacao});
    assert.equal(corpo.scene.preview,image);
    assert.equal(corpo.scene.referencePolicy,'furniture_studio_catalog');
    assert.match(corpo.prompt,/hue, saturation and midtone brightness/);
  }
  assert.equal(context.montarCorpoIA().scene.options.iluminacao,'suave','renderização do projeto usa a luz suave por padrão');
});
test('tecido ausente não chama o provedor',async()=>{
  const {context,calls}=engine();
  await assert.rejects(context.generateWithOpenAI({prompt:'Tecido',scene:{preview:image,referencePolicy:'fabric_customization'}}),/tecido ausente/);
  assert.equal(calls.length,0);
});

test('convidados opcionais mantem protecao de moveis e camera',()=>{
  const {context}=engine();
  for(const convidados of ['nenhum','poucos','moderado','invalido']){
    const {prompt}=context.normalizarPrompt({prompt:'Atmosfera',scene:{options:{convidados}}});
    assert.match(prompt,/Nao mover, girar/);
    assert.match(prompt,/Bloqueie a camera/);
    if(['poucos','moderado'].includes(convidados)){
      assert.match(prompt,/Pessoas autorizadas/);
      assert.doesNotMatch(prompt,/Nao adicionar pessoas/);
    }else assert.match(prompt,/Nao adicionar pessoas/);
  }
});

const photoUrl=id=>`https://storage.test/storage/v1/object/public/itens/${id}.jpg`;
const catalogScene=objects=>({preview:image,referencePolicy:'furniture_studio_catalog',objects});

test('combina 3D e fotos reais por variante, sem repetir a foto de móveis iguais',async()=>{
  const {context,calls,client,queries}=engine({rows:[{id:'verde',produto:'Sofá',cor:'Verde',foto_url:photoUrl('verde')},{id:'branco',produto:'Sofá',cor:'Branco',foto_url:photoUrl('branco')}]});
  const objects=[{itemId:'verde',itemName:'Sofá',position:[-2,0,0]},{itemId:'branco',itemName:'Sofá',position:[2,0,0]},{itemId:'verde',itemName:'Sofá',position:[0,0,1]}];
  const result=await context.generateWithOpenAI({empresa_id:'empresa',prompt:'Suave',scene:catalogScene(objects)},client);
  const form=calls.find(c=>c.url.includes('api.openai.com')).options.body;
  assert.equal(form.get('image'),null);const images=form.getAll('image[]');assert.equal(images.length,3);
  assert.deepEqual([...new Uint8Array(await images[0].arrayBuffer())],[0],'captura 3D é a primeira imagem');
  assert.equal(images[1].name,'catalog-item-verde.jpg');assert.equal(images[2].name,'catalog-item-branco.jpg');
  const prompt=form.get('prompt');assert.match(prompt,/sole composition, geometry and camera authority/);
  assert.match(prompt,/"image":2,"itemId":"verde"/);assert.match(prompt,/"quantity":2/);
  assert.match(prompt,/"image":3,"itemId":"branco"/);assert.match(prompt,/"position":\[-2,0,0\]/);
  assert.match(prompt,/never transfer one item's upholstery/);assert.ok(prompt.indexOf('REAL CATALOG PHOTO REFERENCES')>prompt.indexOf('Diretrizes da empresa'));
  assert.equal(queries[0].table,'itens');assert.equal(queries[0].empresa_id,'empresa');
  assert.deepEqual([...queries[0].id],['verde','branco']);assert.equal(result.catalogReferences.used,2);
  assert.equal(calls.filter(c=>c.url===photoUrl('verde')).length,1);
});

test('foto ausente, ilegível ou de outra empresa mantém o 3D sem desalinhar o mapa',async()=>{
  const {context,calls,client}=engine({rows:[
    {id:'ausente',foto_url:null},{id:'quebrada',foto_url:photoUrl('quebrada')},
    {id:'outra',empresa_id:'outra-empresa',foto_url:photoUrl('outra')},{id:'valida',produto:'Mesa',foto_url:photoUrl('valida')}
  ],photoResponse:url=>new Response(new Uint8Array([1]),{status:url.includes('quebrada')?404:200,headers:{'Content-Type':'image/jpeg'}})});
  const scene=catalogScene(['ausente','quebrada','outra','valida'].map(itemId=>({itemId,photo:'https://evil.test/private'})));
  const result=await context.generateWithOpenAI({empresa_id:'empresa',prompt:'Suave',scene},client);
  const form=calls.find(c=>c.url.includes('api.openai.com')).options.body;
  assert.equal(form.getAll('image[]').length,2);
  assert.match(form.get('prompt'),/"image":2,"itemId":"valida"/);
  assert.doesNotMatch(form.get('prompt'),/"image":\d+,"itemId":"quebrada"/);
  assert.equal(result.catalogReferences.unavailable,3);assert.equal(result.catalogReferences.used,1);
  assert.equal(calls.some(c=>/evil|\/outra.jpg/.test(c.url)),false);
});

test('limita a quinze fotos e prioriza os modelos com mais instâncias',async()=>{
  const rows=Array.from({length:18},(_,i)=>({id:`item${i}`,produto:`Modelo ${i}`,foto_url:photoUrl(`item${i}`)}));
  const objects=rows.map(row=>({itemId:row.id}));objects.push({itemId:'item17'});
  const {context,calls,client}=engine({rows});
  const result=await context.generateWithOpenAI({empresa_id:'empresa',prompt:'Suave',scene:catalogScene(objects)},client);
  const form=calls.find(c=>c.url.includes('api.openai.com')).options.body;
  assert.equal(form.getAll('image[]').length,16);assert.equal(form.getAll('image[]')[1].name,'catalog-item-item17.jpg');
  assert.equal(result.catalogReferences.used,15);assert.equal(result.catalogReferences.limited,3);
});

test('recusa URLs externas, redirecionamentos, formatos indevidos e fotos grandes',async()=>{
  const rows=[{id:'externa',foto_url:'https://evil.test/storage/v1/object/public/x.jpg'},
    ...['redirect','mime','grande'].map(id=>({id,foto_url:photoUrl(id)}))];
  const {context,calls,client}=engine({rows,photoResponse:(url,options)=>{
    assert.equal(options.redirect,'error');assert.ok(options.signal);
    if(url.includes('redirect'))throw Error('redirect');
    return new Response('x',{headers:{'Content-Type':url.includes('mime')?'image/svg+xml':'image/png','Content-Length':url.includes('grande')?String(7*1024*1024):'1'}});
  }});
  const result=await context.generateWithOpenAI({empresa_id:'empresa',prompt:'Suave',scene:catalogScene(rows.map(r=>({itemId:r.id})))},client);
  assert.equal(result.providerStatus,'ok');assert.equal(result.catalogReferences.unavailable,4);
  assert.ok(calls.at(-1).options.body.get('image'));assert.equal(calls.some(c=>c.url.includes('evil.test')),false);
});

test('falha na consulta do catálogo não gera imagem sem avisar',async()=>{
  const {context,calls,client}=engine({queryError:{message:'Banco indisponível'}});
  await assert.rejects(context.generateWithOpenAI({empresa_id:'empresa',prompt:'Suave',scene:catalogScene([{itemId:'x'}])},client),/consultar as fotos/);
  assert.equal(calls.length,0);
});

test('cliente avisa sobre cobertura parcial e preserva o resultado',async()=>{
  const text=fs.readFileSync('Modulos/Comercial/Catalogo/catalogo-studio3d.mjs','utf8');
  const fn=text.slice(text.indexOf('async function executarIA('),text.indexOf('async function renderWithAI('));
  const notices=[];
  const context=vm.createContext({extractResult:()=>image,window:{CatalogCredits:{invoke:async()=>({data:{providerStatus:'ok',images:[{}],catalogReferences:{used:1,total:3}}})},catalogNotify:n=>notices.push(n)}});
  vm.runInContext(fn,context);assert.equal(await context.executarIA({}),image);
  assert.equal(notices.length,1);assert.match(notices[0].message,/1 dos 3 modelos/);
});
