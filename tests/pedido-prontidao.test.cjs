const {test}=require('node:test'),assert=require('node:assert/strict');
test('frete automático exige cubagem completa; ajuste manual e orçamento de serviço não dependem dela',async()=>{
 const {pendenciaCubagemFrete}=await import('../js/pedido/pedido.prontidao.mjs');
 assert.equal(pendenciaCubagemFrete([]),'');
 assert.equal(pendenciaCubagemFrete([{nome:'Mesa',volume:1.5}]),'');
 assert.match(pendenciaCubagemFrete([{nome:'Mesa',volume:1.5},{nome:'Sofá',volume:0}]),/Sofá/);
 assert.match(pendenciaCubagemFrete([{nome:'Kit',volume:null}]),/Ajustar/);
 assert.equal(pendenciaCubagemFrete([{nome:'Kit',volume:0}],true),'');
});
test('contrato identifica lacunas reais e usa endereço e razão social cadastrados',async()=>{
 const {empresaParaContrato,pendenciasEmpresaContrato}=await import('../js/pedido/pedido.prontidao.mjs');
 assert.deepEqual(pendenciasEmpresaContrato({}),['nome ou razão social','CNPJ','endereço']);
 const empresa={razao_social:'Empresa Eventos',nome_fantasia:'Marca',cnpj:'12345678000100',logradouro:'Rua A',numero:'10',cidade:'Cidade',estado:'RJ'};
 assert.equal(empresaParaContrato(empresa).nome,'Empresa Eventos');
 assert.equal(empresaParaContrato(empresa).endereco,'Rua A, 10, Cidade, RJ');
 assert.deepEqual(pendenciasEmpresaContrato(empresa),[]);
 assert.equal(empresaParaContrato({...empresa,endereco_google:'Rua B, 20'}).endereco,'Rua B, 20');
});
