/* Mantém os HTMLs das páginas sincronizados com o shell e os formulários de Compras. */
const fs=require('node:fs'),path=require('node:path');
const pasta=path.resolve(__dirname,'../Modulos/Estoque/Compras');
const fonte=fs.readFileSync(path.join(pasta,'compras.html'),'utf8');
const paginas=[['pedido','pedido-compra.html','Pedido de compra','orderDetailDialog'],['cotacao','cotacao.html','Cotação','proposalsDialog'],['nova-cotacao','nova-cotacao.html','Nova cotação','quoteBuilderDialog'],['servico','servico.html','Serviço'],['divergencia','divergencia.html','Divergência no recebimento']];
for(const [tipo,arquivo,titulo,alvo] of paginas){
 let html=fonte.replace('<title>Compras</title>',`<title>${titulo} · Compras</title>`)
  .replace('<body class="compras-page el-page">',`<body class="compras-page el-page" data-compras-pagina="${tipo}">`)
  .replace('<main class="compras-main"','<main hidden aria-hidden="true" class="compras-main"')
  .replace('</main>','</main><div class="compras-pagina-estado" data-pagina-estado role="status">Carregando '+titulo.toLowerCase()+'…</div>');
 if(alvo){
  const start=html.indexOf('<dialog id="'+alvo+'"');if(start<0)throw Error('Tela ausente: '+alvo);
  const fim=html.indexOf('</dialog>',start);
  const trecho=html.slice(start,fim+9).replace('<dialog ','<section hidden ').replace('class="pv-dialog','class="compras-pagina pv-dialog').replace('</dialog>','</section>');
  html=html.slice(0,start)+trecho+html.slice(fim+9);
 }
 html='<!-- Gerado por Scripts/gerar-paginas-compras.cjs a partir de compras.html. -->\n'+html;
 fs.writeFileSync(path.join(pasta,arquivo),html);
}
console.log('Páginas de Compras atualizadas: '+paginas.map(x=>x[1]).join(', '));
