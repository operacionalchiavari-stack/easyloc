const { test } = require('node:test');
const assert = require('node:assert/strict');
const fotos = require('../js/core/imagens.js');
const url = 'https://example.supabase.co/storage/v1/object/public/itens/empresa/item/foto.jpg?v=123';
test('miniatura mantem proporcao e versao sem modificar o endereco original', () => {
  const small = new URL(fotos.exibicao(url, 192));
  assert.match(small.pathname, /render\/image\/public/);
  assert.equal(small.searchParams.get('width'), '192');
  assert.equal(small.searchParams.get('resize'), 'contain');
  assert.equal(small.searchParams.get('v'), '123');
  assert.equal(fotos.original(small.href), url);
  assert.equal(new URL(fotos.exibicao(small.href, 320)).searchParams.getAll('width').length, 1);
});
test('transformacao respeita limites e deixa midia externa ou assinada intacta', () => {
  assert.equal(new URL(fotos.exibicao(url, 8000)).searchParams.get('width'), '3000');
  for (const src of ['data:image/png;base64,x', 'blob:https://local/id', 'https://externo/foto.jpg', url+'&token=assinado', url.replace('/public/', '/sign/')]) assert.equal(fotos.exibicao(src), src);
});
test('upload preserva os bytes e o MIME do fotografo sem criar miniatura no navegador', async () => {
  const file = new Blob([new Uint8Array([255, 216, 11, 22, 33, 255, 217])], {type:'image/jpeg'}), calls=[];
  const storage = { upload:async(...args)=>{calls.push(args);return {};}, getPublicUrl:p=>({data:{publicUrl:'https://storage/'+p}}) };
  const a=await fotos.salvar(storage,'empresa/item/principal',file);
  const b=await fotos.salvar(storage,'empresa/item/principal',file);
  assert.notEqual(a.path,b.path);
  assert.equal(calls.length,2);
  assert.equal(calls[0][1],file);
  assert.deepEqual(new Uint8Array(await calls[0][1].arrayBuffer()),new Uint8Array(await file.arrayBuffer()));
  assert.equal(calls[0][2].contentType,'image/jpeg');
  assert.equal(calls[0][2].upsert,false);
  assert.equal(calls[0][2].cacheControl,'31536000');
  assert.equal(a.path,a.originalPath);
});
test('recorte fica separado e referencia o primeiro original', async () => {
  const master = new Blob(['original'],{type:'image/jpeg'}), crop = new Blob(['crop'],{type:'image/png'}), calls=[];
  const storage={upload:async(...args)=>{calls.push(args);return {};},getPublicUrl:p=>({data:{publicUrl:'https://example.supabase.co/storage/v1/object/public/itens/'+p}})};
  const saved=await fotos.salvar(storage,'empresa/item/principal',master,crop);
  assert.equal(calls[0][1],master);assert.equal(calls[1][1],crop);
  assert.match(saved.path,/enquadrada\.png$/);
  assert.equal(fotos.fonte(fotos.exibicao(saved.url)),saved.originalUrl);
});
test('falha no original impede publicar recorte e falha no recorte preserva o original', async()=>{
  const master=new Blob(['master'],{type:'image/jpeg'}),crop=new Blob(['crop'],{type:'image/png'});
  let calls=0;
  await assert.rejects(fotos.salvar({upload:async()=>{calls++;return {error:Error('falha')};}},'empresa/item',master,crop),/falha/);
  assert.equal(calls,1);calls=0;
  await assert.rejects(fotos.salvar({upload:async()=>++calls===2?{error:Error('falha crop')}:{ }},'empresa/item',master,crop),/falha crop/);
  assert.equal(calls,2);
});
