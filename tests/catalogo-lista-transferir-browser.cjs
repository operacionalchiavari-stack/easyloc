// Nov/2026 — transferir item entre ambientes na Lista Completa do pedido: arrastando o item pela alça até outro ambiente.
// Uma página "pai" imita a tela do pedido (as funções que o catálogo chama em window.parent).
const { chromium } = require('playwright'); const express = require('express'); const assert = require('node:assert/strict');
const { installMock } = require('./mock-projetos.cjs');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
function fakeGlbTriangle(){
  const json=JSON.stringify({asset:{version:"2.0"},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0},indices:1,mode:4}]}],
    buffers:[{byteLength:42}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36,target:34962},{buffer:0,byteOffset:36,byteLength:6,target:34963}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:"VEC3",max:[1,1,0],min:[0,0,0]},{bufferView:1,componentType:5123,count:3,type:"SCALAR",max:[2],min:[0]}]});
  const jb=Buffer.from(json,'utf8');const jp=Buffer.concat([jb,Buffer.alloc((4-(jb.length%4))%4,0x20)]);
  const pos=Buffer.alloc(36);[0,0,0,1,0,0,0,1,0].forEach((v,i)=>pos.writeFloatLE(v,i*4));
  const idx=Buffer.alloc(6);[0,1,2].forEach((v,i)=>idx.writeUInt16LE(v,i*2));
  const bin=Buffer.concat([pos,idx]);const bp=Buffer.concat([bin,Buffer.alloc((4-(bin.length%4))%4,0)]);
  const jh=Buffer.alloc(8);jh.writeUInt32LE(jp.length,0);jh.writeUInt32LE(0x4E4F534A,4);
  const bh=Buffer.alloc(8);bh.writeUInt32LE(bp.length,0);bh.writeUInt32LE(0x004E4942,4);
  const h=Buffer.alloc(12);h.writeUInt32LE(0x46546C67,0);h.writeUInt32LE(2,4);h.writeUInt32LE(12+8+jp.length+8+bp.length,8);
  return Buffer.concat([h,jh,jp,bh,bp]);
}
const CENA = { version: 1, roomWidth: 10, roomDepth: 10, wallHeight: 4, floorFinish: 'neutral', gridVisible: true, walls: {}, customWalls: [],
  objects: [{ itemId: '1', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }], camera: { position: [0, 1.2, 7], target: [0, .5, 0], topView: false } };
const P = (p) => 'https://fixture/storage/v1/object/public/projetos/' + p;
const RENDERS = [
  { id: 'r1', url: P('e/ped-1/renders/print1.jpg'), path: 'e/ped-1/renders/print1.jpg', origem: 'Print 3D Livre', cena: { url: 'https://fixture/cenas/c1.json', path: 'e/ped-1/cenas/c1.json', tipo: 'print' } },
  { id: 'r2', url: P('e/ped-1/renders/print2.jpg'), path: 'e/ped-1/renders/print2.jpg', origem: 'Print 3D Livre', cena: { url: 'https://fixture/cenas/c2.json', path: 'e/ped-1/cenas/c2.json', tipo: 'print' } },
  { id: 'r3', url: P('e/ped-1/renders/ia.jpg'), path: 'e/ped-1/renders/ia.jpg', origem: '3D Livre', cena: { url: 'https://fixture/cenas/c3.json', path: 'e/ped-1/cenas/c3.json', tipo: 'ia' } },
  { id: 'r4', url: P('e/ped-1/renders/velho.jpg'), path: 'e/ped-1/renders/velho.jpg', origem: 'Print 3D Livre' },
];
(async () => {
  const app = express();
  app.get('/host-pedido.html', (req, res) => {
    const renders = req.query.renders ? RENDERS : [];
    res.type('html').send(`<!doctype html><html><body style="margin:0"><script src="/js/core/linkPagamento.js"></script>
<script>
  const rpcOriginal=window.supabaseClient.rpc.bind(window.supabaseClient);window.supabaseClient.rpc=(n,a)=>n==='pagamento_link_obter'?Promise.resolve({data:{slug:'link-teste',pin:'123456',pagamentos:0},error:null}):rpcOriginal(n,a);
  window.__publicacao=[];window.__PEDIDO_ATUAL_ID='ped-salvo';window.__pedidoGravarProjetoComercial=async p=>{if(window.__retardarGravacao)await new Promise(r=>window.__liberarGravacao=r);if(window.__falharGravacao)throw Error('Falha simulada de sincronização');window.__projetoGravado=p;window.__publicacao.push('projeto');return true;};
  window.__pedidoLinkPlantas=async plantas=>{await new Promise(r=>setTimeout(r,80));window.__plantasLink=plantas;window.__publicacao.push('plantas');return true;};
  window.__pedidoAbrirLink=({preparar}={})=>window.EasyLocLinkPagamento.abrir({empresaId:'company',pedidoId:window.__PEDIDO_ATUAL_ID,numero:'2178',preparar:async()=>{await preparar?.();window.__linkAbertoCom=structuredClone(window.__projetoGravado);window.__linkPlantas=structuredClone(window.__plantasLink);window.__publicacao.push('link');}});
  window.__pedidoClienteAtual = { nome: 'Lis Baêtas', foto: 'https://fixture/lis.png' };
  const projeto = { id: 'ped-1', noivos: 'Lis Baêtas', data_evento: '2026-11-11', data_evento_fim: '2026-11-13', local_evento: 'Vale dos Desejos', status: 'rascunho',
    dados: { ambientes: [{ id: 'a1', nome: 'Lounge', itens: [{ item_id: '1', quantidade: 2 }], renders: ${JSON.stringify(renders)}, notas: '' },{ id: 'a2', nome: 'Bar', itens: [], renders: [], notas: '' }], plantas: [] } };
  window.__sincronizados = [];
  window.pedidoProjetoCatalogo = () => structuredClone(projeto);
  window.pedidoMetadadosCatalogo = () => ({ noivos: projeto.noivos, data_evento: projeto.data_evento, data_evento_fim: projeto.data_evento_fim, local_evento: projeto.local_evento });
  window.pedidoSincronizarProjetoCatalogo = async (p) => { window.__sincronizados.push(structuredClone(p)); };
  window.__pedidoFinanceiroResumo = () => ({ resumo: [{ rotulo: 'Valor de locação', valor: 700 }, { rotulo: 'Desconto', valor: 0 }, { rotulo: 'Frete', valor: 180 }, { rotulo: 'Montagem', valor: 120 }], total: 1000, parcelas: [{ componente: 'locacao', numero: '1', tipo: 'Parcela 1', vencimento: '2026-11-01', valor: 350, metodo: 'PIX' }, { componente: 'locacao', numero: '2', tipo: 'Parcela 2', vencimento: '2026-12-01', valor: 350, metodo: 'Boleto' }, { componente: 'frete', numero: '1', tipo: 'Parcela 1', vencimento: '2026-11-10', valor: 180, metodo: 'PIX' }] });
  window.__pedidoLocalAtual = { nome: 'Vale dos Desejos', endereco: 'Estrada União e Indústria, 15500 - Itaipava, Petrópolis - RJ' };
  window.__pedidoIrPara = (d) => { if (d === 'pedido') document.getElementById('cat').contentWindow.abrirPedidoComercialPedido(); }; window.__pedidoSincronizarEtapa = () => {}; window.__salvarPedidoOperacional = async () => {};
</script>
<span id="orcamentoNumero" hidden>2178</span><select id="pedidoStatusComercial" hidden><option value="pre_reserva" selected>Pré-reserva</option></select><input id="preReservaAte" type="hidden" value="2026-11-05"><input id="localInput" type="hidden" value="Vale dos Desejos"><input id="dataEntrega" type="hidden" value="2026-11-10"><input id="horaEntrega" type="hidden" value="08:00"><input id="dataColeta" type="hidden" value="2026-11-14"><iframe id="cat" src="/Modulos/Comercial/Catalogo/catalogo.html?comercial=pedido" style="width:100vw;height:100vh;border:0"></iframe></body></html>`);
  });
  app.use(express.static(process.cwd()));
  const server = app.listen(0, '127.0.0.1'); await new Promise((r) => server.on('listening', r));
  const browser = await chromium.launch({ channel: 'msedge', headless: true });

  async function abrir(query){
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await context.route('https://**/*', (r) => r.fulfill({ body: '', contentType: 'text/javascript' }));
    await context.route('https://fixture/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
    await context.route('https://fixture/modelos/**', (r) => r.fulfill({ contentType: 'model/gltf-binary', body: fakeGlbTriangle() }));
    await context.route('https://fixture/cenas/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(CENA) }));
    await context.addInitScript(() => { sessionStorage.setItem('login_ok', '1'); try { localStorage.clear(); } catch {} });
    await context.addInitScript(installMock, { staff: true, modelos: true });
    // IA simulada (mesma resposta do teste do editor de cena) e registro do que vai pro Storage.
    await context.addInitScript(() => {
      window.__ia = [];
      window.supabaseClient.functions = { invoke: async (name, opt) => { window.__ia.push({ name, body: opt.body }); await new Promise((r) => setTimeout(r, 300));
        return { data: { providerStatus: 'ok', images: [{ base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }] }, error: null }; } };
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/host-pedido.html' + query);
    const frame = () => page.frames().find((f) => f.url().includes('catalogo.html'));
    await page.waitForFunction(() => typeof document.getElementById('cat').contentWindow.abrirProjetoComercialPedido === 'function', null, { timeout: 20000 });
    await frame().evaluate(() => window.abrirProjetoComercialPedido());
    const cat = page.frameLocator('#cat');
    await cat.locator('.cpj-geral-title').waitFor({ timeout: 15000 });
    return { context, page, cat, frame, errors };
  }

  const { page, frame, cat } = await abrir('');
  await page.waitForTimeout(800);
  assert.equal(await cat.locator('[data-cpj="item-transferir"], .pa-transferir').count(), 0, 'sem o botão Transferir de ambiente');
  console.log('ok 1 - o botão saiu (transfere arrastando)');
  // arrastar para o Bar e depois de volta para o Lounge
  { const h = cat.locator('[data-pa-drag]').first(); const b = await h.boundingBox(); const alvo = await cat.locator('[data-pa-grupo="a2"]').boundingBox();
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2); await page.mouse.down(); await page.mouse.move(alvo.x+200,alvo.y+30,{steps:8}); await page.mouse.move(alvo.x+210,alvo.y+40,{steps:3}); await page.mouse.up(); await page.waitForTimeout(600);
    assert.equal(await frame().evaluate(()=>[...document.querySelectorAll('[data-pa-item]')].map(r=>r.dataset.paAmb+':'+r.querySelector('.pa-qtd-input')?.value).join(',')), 'a2:2', 'arrastou para o Bar'); }
  // arrastar de volta para o Lounge
  const h = cat.locator('[data-pa-drag]').first(); const b = await h.boundingBox();
  const alvo = await cat.locator('[data-pa-grupo="a1"]').boundingBox();
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2); await page.mouse.down();
  await page.mouse.move(alvo.x+200,alvo.y+30,{steps:8}); await page.mouse.move(alvo.x+210,alvo.y+40,{steps:3}); await page.mouse.up();
  await page.waitForTimeout(600);
  assert.equal(await frame().evaluate(()=>[...document.querySelectorAll('[data-pa-item]')].map(r=>r.dataset.paAmb+':'+r.querySelector('.pa-qtd-input')?.value).join(',')), 'a1:2', 'arrastar o item até o Lounge transfere de volta');
  console.log('ok 2 - arrastar o item até outro ambiente');
  await browser.close(); server.close();
})().catch(e=>{console.error(e);process.exit(1);});
