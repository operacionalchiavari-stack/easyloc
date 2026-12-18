import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepararRevisaoPedido} from '../Modulos/Comercial/Catalogo/assistente-pedido-revisao.mjs';
const original=()=>({id:'p1',data_evento:'2026-12-20',dados:{evento:{hora_entrega:'09:00',obs_entrega:'Entrada A'},ambientes:[{id:'a1',nome:'Lounge',notas:'Preservar',renders:[{url:'render.png'}],itens:[{item_id:'i1',quantidade:3,personalizacao_id:'cor-azul'},{item_id:'i2',quantidade:2}]}]}});
const find=id=>['i1','i2'].includes(id)?{name:id==='i1'?'Sofá':'Mesa'}:null;
test('proposta fica numa cópia: quantidades, remoção, ambiente novo e dados originais preservados',()=>{
 const p=original(),antes=structuredClone(p);
 const r=prepararRevisaoPedido(p,[{tipo:'quantidade',ambiente:'Lounge',item_id:'i1',quantidade:5},{tipo:'quantidade',ambiente:'Lounge',item_id:'i2',quantidade:0},{tipo:'criar_ambiente',nome:'Bar'},{tipo:'quantidade',ambiente:'Bar',item_id:'i2',quantidade:4}],find);
 assert.deepEqual(p,antes);assert.equal(r.projeto.dados.ambientes[0].itens.length,1);assert.equal(r.projeto.dados.ambientes[0].itens[0].personalizacao_id,'cor-azul');
 assert.equal(r.projeto.dados.ambientes[0].renders[0].url,'render.png');assert.equal(r.mudancas[0].antes,3);assert.equal(r.mudancas[0].depois,5);
 assert.equal(r.projeto.dados.ambientes[1].itens[0].quantidade,4);
});
test('dados do evento mesclam somente os campos aceitos, sem perder observações',()=>{
 const p=original();const r=prepararRevisaoPedido(p,[{tipo:'atualizar_evento',evento:{hora_entrega:'14:00',empresa_id:'outra'}}],find);
 assert.equal(p.dados.evento.hora_entrega,'09:00');assert.equal(r.projeto.dados.evento.hora_entrega,'14:00');assert.equal(r.projeto.dados.evento.obs_entrega,'Entrada A');assert.equal(r.projeto.dados.evento.empresa_id,undefined);
 const limpar=prepararRevisaoPedido(p,[{tipo:'atualizar_evento',evento:{obs_entrega:''}}],find);assert.equal(limpar.projeto.dados.evento.obs_entrega,'');assert.equal(p.dados.evento.obs_entrega,'Entrada A');
});
test('não aceita peça inexistente, quantidade inválida, ambiente ambíguo ou ações fora da revisão',()=>{
 for(const acao of [{tipo:'quantidade',ambiente:'Lounge',item_id:'inexistente',quantidade:2},{tipo:'quantidade',ambiente:'Lounge',item_id:'i1',quantidade:1.5},{tipo:'quantidade',item_id:'i1',quantidade:2},{tipo:'usar_projeto',projeto_id:'outro'}])assert.throws(()=>prepararRevisaoPedido(original(),[acao],find));
});
