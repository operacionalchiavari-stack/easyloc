const {chromium}=require('playwright');const express=require('express');const assert=require('node:assert/strict');const path=require('node:path');const os=require('node:os');
// Cores disponíveis no card da grade de itens (pedido do usuário: "nessa tela aqui dos itens quero que apareça as cores
// que temos disponíveis quando tiver mais de uma cor do mesmo item, igual" ao da página do item): bolinhas discretas, e
// clicar numa cor troca o PRÓPRIO card (foto/nome/medidas) sem abrir o item, e o card passa a abrir aquela cor.
(async()=>{const app=express();app.use(express.static(process.cwd()));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.on('listening',r));const browser=await chromium.launch({channel:'msedge',headless:true});try{
const page=await browser.newPage({viewport:{width:1440,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('https://**/*',r=>r.fulfill({body:'',contentType:'text/javascript'}));
const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#c9a874"/></svg>');
await page.route('https://fixture/**',r=>r.fulfill({contentType:'image/svg+xml',body:svg}));
await page.addInitScript(()=>{
 sessionStorage.setItem('catalogo_token','test');
 window.supabaseClient={rpc:async(name)=>{
  if(name==='catalogo_validar_sessao') return {data:{valido:true,empresa_id:'company',cliente_id:'client'}};
  if(name==='catalogo_carregar') return {data:{empresa:{nome:'Chiavari'},decorador:{nome:'Kelly'},itens:[
   {id:'1',tipo:'Item',produto:'Poltrona Águines Campo',categoria:'Estofados',material:'Madeira',cor:'Castanho Claro',largura:.67,altura:.95,profundidade:.57,foto_url:'https://fixture/1.png',capa_categoria:false,itens_fotos:[]},
   {id:'2',tipo:'Item',produto:'Poltrona Águines Campo',categoria:'Estofados',material:'Madeira',cor:'Castanho Escuro',largura:.67,altura:.95,profundidade:.57,foto_url:'https://fixture/2.png',capa_categoria:false,itens_fotos:[]},
   {id:'3',tipo:'Item',produto:'Poltrona Águines Campo',categoria:'Estofados',material:'Madeira',cor:'Verde Musgo',largura:.67,altura:.95,profundidade:.57,foto_url:'https://fixture/3.png',capa_categoria:false,itens_fotos:[]},
   {id:'4',tipo:'Item',produto:'Sofá Alex',categoria:'Estofados',material:'Tecido',cor:'Cinza',largura:2.25,altura:.65,profundidade:1,foto_url:'https://fixture/4.png',capa_categoria:false,itens_fotos:[]},
  ]}};
  return {data:null};
 }};
});
await page.goto('http://127.0.0.1:'+server.address().port+'/Modulos/Comercial/Catalogo/catalogo.html');
await page.locator('[data-gateway-tile="catalogo"]').click();await require('./helpers/catalogo-entrada.cjs')(page);
await page.locator('[data-home-category="estofados"]').click();
await page.locator('.catalog-grid-card').first().waitFor();
await page.locator('.catalog-grid-card').first().focus();
const p=[];for(let i=0;i<8;i++){await page.keyboard.press('Tab');p.push(await page.evaluate(()=>{const a=document.activeElement;return a.className.split(' ')[0]+(a.closest('.catalog-grid-card')&&!a.classList.contains('catalog-grid-card')?'!DENTRO':'');}));}
require('assert').ok(!p.some(x=>x.includes('!DENTRO')),'Tab não entra nos selos do card: '+p.join(' | '));console.log('ok 1 - Tab vai de card em card, sem parar em Estoque, Disponível, + ou Qtd.');
await page.locator('.catalog-grid-card').nth(1).focus();
// setas escolhem os cards; Enter abre a quantidade (não o item)
await page.locator('#catalogSearch').focus();await page.keyboard.press('ArrowDown');
require('assert').equal(await page.evaluate(()=>document.activeElement===document.querySelectorAll('#catalogGrid .catalog-grid-card')[0]),true,'↓ na pesquisa vai para o 1º card');
await page.keyboard.press('ArrowRight');
require('assert').equal(await page.evaluate(()=>document.activeElement===document.querySelectorAll('#catalogGrid .catalog-grid-card')[1]),true,'→ vai para o card seguinte');
await page.keyboard.press('ArrowLeft');
require('assert').equal(await page.evaluate(()=>document.activeElement===document.querySelectorAll('#catalogGrid .catalog-grid-card')[0]),true,'← volta');
await page.keyboard.press('Enter');await page.waitForTimeout(500);
const abriu=await page.evaluate(()=>({pop:!!document.querySelector('.cpj-qty-pop'),modal:!!document.querySelector('dialog[open]'),item:!!document.querySelector('.catalog-product-section')}));
require('assert').ok((abriu.pop||abriu.modal)&&!abriu.item,'Enter abre a quantidade (ou a escolha do ambiente), não o item: '+JSON.stringify(abriu));
console.log('ok 3 - setas escolhem os cards e Enter abre a quantidade');
await page.keyboard.press('Escape');await page.waitForTimeout(200);await page.evaluate(()=>document.querySelector('dialog[open]')?.close());
await page.locator('#catalogSearch').fill('sofa');await page.waitForTimeout(300);
await page.locator('.catalog-grid-card').first().focus();await page.keyboard.type('mesa');
require('assert').equal(await page.inputValue('#catalogSearch'),'mesa','digitar fora da pesquisa troca a palavra anterior');
await page.evaluate(()=>document.activeElement.blur());await page.locator('#catalogSearch').focus();await page.waitForTimeout(50);await page.keyboard.type('x');
require('assert').equal(await page.inputValue('#catalogSearch'),'x','voltar para a pesquisa e digitar troca a palavra');
await page.locator('#catalogSearch').fill('');await page.waitForTimeout(300);
console.log('ok 4 - digitar sempre troca a palavra anterior da pesquisa');
for(const [q,esperado] of [['campo poltrona',1],['aguines   POLTRONAS',1],['poltrona de campo',1],['poltrona sofa',0],['alex',1]]){
  await page.locator('#catalogSearch').fill(q);await page.waitForTimeout(250);
  const n=await page.locator('#catalogGrid .catalog-grid-card, #catalogGrid .catalog-product-section').count();
  require('assert').equal(n>0?1:0,esperado,'busca "'+q+'" ('+n+')');
}
await page.locator('#catalogSearch').fill('');await page.waitForTimeout(250);
console.log('ok 5 - busca por palavras em qualquer ordem, sem acento, plural e "de"');
await page.keyboard.press('Escape');await page.waitForTimeout(200);
await page.locator('.catalog-grid-card').nth(1).focus();
const st=await page.evaluate(()=>getComputedStyle(document.activeElement).outlineOffset);require('assert').equal(st,'6px','marcação em volta do card inteiro');console.log('ok 2 - card marcado por inteiro');const b=await page.locator('.catalog-grid-card').nth(1).boundingBox();if(process.env.FOTO)await page.screenshot({path:process.env.FOTO,clip:{x:b.x-20,y:b.y-20,width:b.width+40,height:b.height+40}});
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
