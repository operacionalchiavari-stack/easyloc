/* Cadastro de Itens: abrir um item lá embaixo e voltar cai no mesmo lugar, com os mesmos filtros. */
const { chromium } = require('playwright'), express = require('express'), assert = require('node:assert/strict');
(async () => {
  const app = express(); app.use(express.static(process.cwd())); const s = app.listen(0); await new Promise(r => s.once('listening', r));
  const url = `http://localhost:${s.address().port}/Modulos/Estoque/CadastroItens/cadastro-itens.html`;
  const b = await chromium.launch({ channel: 'msedge' });
  try {
    const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); const erros = []; p.on('pageerror', e => erros.push(e.message));
    await p.route('**/js/core/{supabase,context,permissions,limpezaDados,companyTheme}.js*', r => r.fulfill({ contentType: 'text/javascript', body: r.request().url().includes('supabase.js') ? `
      const its=Array.from({length:700},(_,i)=>({id:'i'+i,produto:'Item '+String(i).padStart(4,'0'),descricao_total:'Item '+i+(i%9?'':' com um nome bem comprido que quebra em mais de uma linha na tabela de itens cadastrados')+' (L) 1 m (A) 1 m (P) 1 m',codigo:'C'+i,tipo:['Item','Componente','Kit'][i%3],ativo:true}));
      window.supabaseClient={auth:{getSession:async()=>({data:{session:{user:{id:'u'}}}})},from:t=>{const q=new Proxy({},{get:(_,k)=>k==='then'?(ok)=>setTimeout(()=>ok({data:t==='itens'?its:t==='usuarios_empresas'?{empresa_id:'e'}:[],error:null}),150):()=>q});return q}};window.aguardarContexto=async()=>({empresa_id:'e'});` : '' }));
    await p.route('**/item-detalhes.html*', r => r.fulfill({ contentType: 'text/html', body: '<a href="cadastro-itens.html">voltar</a>' }));
    await p.goto(url); await p.waitForSelector('#itensTableBody tr[data-id]');
    const topo = id => p.evaluate(id => document.querySelector(`tr[data-id="${id}"]`)?.getBoundingClientRect().top, id);
    const ir = async id => { for (let k = 0; k < 200 && !await p.locator(`tr[data-id="${id}"]`).count(); k++) { await p.evaluate(() => scrollTo({ top: 1e9, behavior: 'instant' })); await p.waitForTimeout(40); } await p.evaluate(id => { document.querySelector(`tr[data-id="${id}"]`).scrollIntoView({ block: 'center', behavior: 'instant' }); }, id); await p.waitForTimeout(150); };
    const idaVolta = async id => { const antes = await topo(id); await p.locator(`tr[data-id="${id}"]`).click(); await p.click('a'); await p.waitForSelector(`tr[data-id="${id}"].itens-ultimo-aberto`); await p.waitForTimeout(600); const depois = await topo(id); console.log(id, antes, depois); assert.ok(Math.abs(antes - depois) < 6); };
    await ir('i333'); await idaVolta('i333'); console.log('ok 1 volta no mesmo lugar (item)');
    await p.screenshot({ path: 'outputs/itens-voltar.png' });
    await p.selectOption('#itensTipoFilter', 'Kit'); await p.click('#itensSearchInput'); await p.keyboard.type('item 0'); await p.waitForTimeout(300);
    await ir('i95'); await idaVolta('i95');
    assert.equal(await p.inputValue('#itensTipoFilter'), 'Kit'); assert.equal(await p.inputValue('#itensSearchInput'), 'item 0');
    console.log('ok 2 mantém pesquisa e tipo (kit)');
    await p.reload(); await p.waitForSelector('#itensTableBody tr[data-id]'); assert.equal(await p.locator('.itens-ultimo-aberto').count(), 0); console.log('ok 3 abrir de novo começa normal');
    assert.deepEqual(erros, []);
  } finally { await b.close(); s.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
