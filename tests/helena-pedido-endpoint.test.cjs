const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');
const fonte=fs.readFileSync('supabase/functions/catalogo-assistente/index.ts','utf8');
const trecho=fonte.slice(fonte.indexOf('async function conversar(ctx:'),fonte.indexOf('// Áudio (mensagem de voz',fonte.indexOf('async function conversar(ctx:')));
async function rodar({names=['criar_projeto','adicionar_ao_pedido'],completa=true,erroTool=false,ambigua=false}={}){
 const executadas=[],passadas=[{id:'foto1',papel:'user',conteudo:'Solicitação',anexos:[{tipo:'arquivo',bucket:'pedido-helena',path:'empresa/usuario/print.png',mime:'image/png',nome:'print.png'}]}];
 let rodada=0,mensagensModelo,ferramentasModelo;
 const consulta={select(){return this;},eq(){return this;},gte(){return this;},maybeSingle(){return this;},then(ok){return Promise.resolve({data:{nome:'Chiavari'},count:0}).then(ok);}};
 const env={JSON,Map,Set,Date,String,Number,Boolean,Math,console,
  json:(body,status=200)=>({body,status}),arquivosValidos:()=>[],carregarAcervo:async()=>[],carregarPerfil:async()=>({}),historico:async()=>passadas,
  limparProjeto:p=>structuredClone(p),carregarFormatos:async()=>[],gravarMensagem:async(ctx,papel,conteudo,anexos)=>({id:'m',papel,conteudo,anexos}),
  mapaDisponibilidade:async()=>new Map(),promptDoSistema:()=>'',OBJETIVIDADE:'',instrucoesEmpresa:async()=>'',textoComArquivos:m=>m.conteudo,
  locaisDaMensagem:()=>'',pecasDaMensagem:()=>'',partesDosArquivos:async()=>[{type:'image_url',image_url:{url:'privado'}}],
  FERRAMENTAS:()=>['buscar_itens','adicionar_ao_pedido','criar_projeto','apagar_foto'].map(name=>({function:{name}})),
  pecasRecentes:()=>[],pecasCitadas:()=>[],acharItem:()=>null,normalizar:s=>String(s).toLowerCase(),extrairGostos:async()=>null,
  criarExecutor:(ctx,E)=>async(nome)=>{executadas.push(nome);if(erroTool)return {erro:'Sem disponibilidade'};if(ambigua)E.opcoes={ids:['i1','i2']};if(nome==='adicionar_ao_pedido')E.acoes.push({tipo:'quantidade',item_id:'i1',quantidade:5,ambiente:'Lounge'});return {ok:true,itens:Array(40).fill({nome:'Item do catálogo'})};},
  chamarOpenAI:async(messages,tools)=>{mensagensModelo=messages;ferramentasModelo=tools;
   const name=names[rodada++];
   return name?{role:'assistant',tool_calls:[{id:'t'+rodada,function:{name,arguments:JSON.stringify({completa})}}]}:{role:'assistant',content:'Preparei a alteração para revisar.'};
  },NOME_ASSISTENTE:'Helena'
 };
 vm.createContext(env);vm.runInContext(stripTypeScriptTypes(trecho)+'\nthis.handler=conversar;',env);
 const r=await env.handler({usuarioId:'usuario',empresaId:'empresa',service:{from:()=>consulta}},{modo:'pedido',mensagem:'Pode conferir a solicitação?',projeto:{id:'pedido',ambientes:[],evento:{}}});
 return {r,executadas,mensagensModelo,ferramentasModelo};
}
test('endpoint de foto mantém revisão em retomadas e bloqueia ferramenta fora da proposta',async()=>{
 const {r,executadas,mensagensModelo,ferramentasModelo}=await rodar();
 assert.equal(r.body.revisao_necessaria,true,'retomar conversa com print continua exigindo revisão');
 assert.deepEqual(executadas,['adicionar_ao_pedido'],'ferramenta que criaria projeto no banco foi bloqueada');
 assert.ok(!ferramentasModelo.some(t=>t.function.name==='criar_projeto'));
 assert.equal(r.body.acoes[0].quantidade,5);
 assert.match(mensagensModelo.find(m=>m.role==='system'&&m.content.includes('REVISÃO')).content,/nada foi alterado ou salvo/);
 assert.equal(r.body.aplicacao_automatica,false);
});

test('solicitação completa libera salvar automaticamente, inclusive com buscas extensas',async()=>{
 const {r,executadas}=await rodar({names:['buscar_itens','adicionar_ao_pedido','concluir_solicitacao_imagem']});
 assert.equal(r.body.aplicacao_automatica,true);assert.equal(r.body.acoes[0].quantidade,5);
 assert.deepEqual(executadas,['buscar_itens','adicionar_ao_pedido'],'concluir análise não executa mutações no banco');
});
test('não salva automaticamente uma interpretação incompleta, ambígua, com erro ou alterada após concluir',async()=>{
 for(const options of [
  {names:['adicionar_ao_pedido','concluir_solicitacao_imagem'],completa:false},
  {names:['adicionar_ao_pedido','concluir_solicitacao_imagem'],ambigua:true},
  {names:['adicionar_ao_pedido','concluir_solicitacao_imagem'],erroTool:true},
  {names:['concluir_solicitacao_imagem','adicionar_ao_pedido']},
  {names:['concluir_solicitacao_imagem']}
 ])assert.equal((await rodar(options)).r.body.aplicacao_automatica,false);
});

const upload=fonte.slice(fonte.indexOf('async function urlDeUpload('),fonte.indexOf('// Fotos da conversa:',fonte.indexOf('async function urlDeUpload(')));
test('print de pedido usa exclusivamente upload privado com empresa, autor e permissão',async()=>{
 let allowed=true,uploads=[];
 const env={String,Number,crypto:require('node:crypto').webcrypto,json:(body,status=200)=>({body,status}),TIPOS_ARQUIVO:{'image/png':'png','image/jpeg':'jpg','image/webp':'webp'},BUCKET:'catalogo-assistente',pastaArquivos:()=>{throw Error('Não pode enviar print para pasta pública');}};
 vm.createContext(env);vm.runInContext(stripTypeScriptTypes(upload)+'\nthis.upload=urlDeUpload;',env);
 const ctx={usuarioId:'autor',empresaId:'empresa',service:{rpc:async()=>({data:allowed}),storage:{from:bucket=>({createSignedUploadUrl:async path=>{uploads.push({bucket,path});return {data:{token:'privado'}};}})}}};
 const r=await env.upload(ctx,{revisao_foto:true,mime:'image/png',tamanho:2000});
 assert.equal(r.body.bucket,'pedido-helena');assert.equal(r.body.url,undefined);assert.match(uploads[0].path,/^empresa\/autor\/[^/]+\.png$/);
 allowed=false;assert.equal((await env.upload(ctx,{revisao_foto:true,mime:'image/png',tamanho:2000})).status,403);
 allowed=true;for(const tamanho of [0,-1,15728641])assert.equal((await env.upload(ctx,{revisao_foto:true,mime:'image/png',tamanho})).status,400);
 assert.equal(uploads.length,1);
});
