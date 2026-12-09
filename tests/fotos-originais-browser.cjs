const { chromium } = require('playwright');
const express = require('express');
const assert = require('node:assert/strict');
(async()=>{
  const app=express();app.use(express.static(process.cwd()));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port+'/js/core/imagens.js');
    await page.setContent('<div class="foto-guia-container" style="width:240px;height:240px"><img id="itensFotoPreview"></div><input type="file" id="itensFotoInput">');
    await page.evaluate(()=>{
      window.__CONTEXT={empresa_id:'empresa'};window.__uploads=[];
      window.supabaseClient={storage:{from:()=>({upload:async(path,file,opts)=>{window.__uploads.push({path,file,opts});return {};},getPublicUrl:path=>({data:{publicUrl:location.origin+'/storage/v1/object/public/itens/'+path}})})}};
    });
    await page.evaluate(()=>import('/Modulos/Estoque/CadastroItens/itens.foto.mjs'));
    const raw=await page.evaluate(async()=>{
      const canvas=document.createElement('canvas');canvas.width=4800;canvas.height=3200;const c=canvas.getContext('2d');c.fillStyle='#82756b';c.fillRect(0,0,4800,3200);
      const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',1));window.__original=new File([blob],'fotografo.jpg',{type:'image/jpeg'});
      const dt=new DataTransfer();dt.items.add(window.__original);document.getElementById('itensFotoInput').files=dt.files;document.getElementById('itensFotoInput').dispatchEvent(new Event('change',{bubbles:true}));
      const url=await window.itens_processarFoto('item');const u=window.__uploads[0];
      const digest=async file=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))).join(',');const bitmap=await createImageBitmap(u.file);
      return {url,count:window.__uploads.length,width:bitmap.width,height:bitmap.height,bytes:u.file.size,type:u.file.type,same:await digest(u.file)===await digest(window.__original)};
    });
    assert.equal(raw.count,1);assert.equal(raw.width,4800);assert.equal(raw.height,3200);assert.equal(raw.type,'image/jpeg');assert.equal(raw.same,true);
    const edited=await page.evaluate(async()=>{
      window.itens_startZoom(1);await new Promise(r=>setTimeout(r,80));window.itens_stopZoom();
      const url=await window.itens_processarFoto('item');const last=window.__uploads.at(-1),master=window.__uploads.at(-2);const bitmap=await createImageBitmap(last.file);
      return {url,masterBytes:master.file.size,masterType:master.file.type,cropType:last.file.type,cropWidth:bitmap.width,masterUrl:window.AcervoImagens.fonte(url)};
    });
    assert.equal(edited.masterBytes,raw.bytes);assert.equal(edited.masterType,'image/jpeg');assert.equal(edited.cropType,'image/png');assert.ok(edited.cropWidth>2400);assert.match(edited.masterUrl,/\/original$/);
    // A real table requests a small variant and leaves its input model untouched.
    await page.setContent('<table><tbody id="itensTableBody"></tbody></table>');
    await page.evaluate(()=>import('/Modulos/Estoque/CadastroItens/itens.tabela.mjs'));
    const table=await page.evaluate(()=>{const url=location.origin+'/storage/v1/object/public/itens/empresa/item/original?v=1';const item={id:'1',foto_url:url,produto:'Sofa',tipo:'Item'};window.inserirItemNaTabela(item);return {src:document.querySelector('img').src,saved:item.foto_url,original:url};});
    assert.match(table.src,/render\/image\/public/);assert.match(table.src,/width=192/);assert.equal(table.saved,table.original);
    await page.setContent('<div class="foto-guia-container" style="width:240px;height:240px"><img id="itensFotoPreview"></div>');
    const requests=[];page.on('request',r=>requests.push(r.url()));
    const existing=await page.evaluate(async()=>{const url=location.origin+'/storage/v1/object/public/itens/empresa/item/actual.jpg';await window.itens_carregarFotoExistente(url);const saved=await window.itens_processarFoto('item');return {url,saved,preview:document.getElementById('itensFotoPreview').src};});
    assert.equal(existing.saved,existing.url);assert.match(existing.preview,/width=640/);
    assert.equal(requests.filter(u=>u.includes('/object/public/itens/empresa/item/actual.jpg')).length,0,'Abrir e salvar cadastro sem editar a foto nao baixa o original');
    console.log('PASS: JPEG 4800x3200 preservado byte por byte, recorte separado sem reducao, tabela usa miniatura sem alterar o modelo.');
  }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
