import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../Modulos/Comercial/Pedidos/importar-core.mjs";
import { normalizarLeitura, conferirSomas } from "../supabase/functions/pedido-importador/leitura.mjs";
import { dadosApresentacao } from "../Modulos/Comercial/Catalogo/projeto-apresentacao.mjs";

const item = { id: "bar", tipo: "Item", descricao_total: "Bar Bistrô G Madeira Customizável (Tampo Vidro)", ativo: true };
const base = { itens: C.prepararItens([item]), codigos: {}, clientes: [], locais: [], hoje: "2026-12-18" };
const leitura = (linha) => ({ numero: "3511", ambientes: [{ nome: "Bar", itens: [{ descricao: item.descricao_total, observacao: "*** VERDE PADRÃO ***", quantidade: 2, valor_unitario: 923.08, ...linha }] }], valor_total: 1846.16, valor_montagem: 0, valor_frete: 0, desconto: 0 });
const montar = (c, l) => { let n = 0; return C.montarPedido(c, l, { empresa: "e", porId: new Map([[item.id, item]]), cliente: { id: "c", nome_razao: "Cliente" }, local: { id: "l", nome_razao: "Local" }, uuid: () => `u${n++}` }); };

test("exemplo do bar: VERDE PADRÃO vira personalização zerada sem alterar R$ 1.846,16", () => {
  const l = leitura(), c = C.montarConferencia(l, base), r = montar(c, l);
  assert.deepEqual(c.ambientes[0].itens[0].personalizacao, { nome: "VERDE PADRÃO", valor: 0 });
  const linha = r.pedido.observacoes.projeto_comercial.dados.ambientes[0].itens[0];
  assert.equal(linha.personalizacao_importada, true);
  assert.equal(linha.personalizacao_nome, "VERDE PADRÃO");
  assert.equal(linha.personalizacao_valor, 0);
  assert.equal(r.pedido.valor_total, 1846.16);
  assert.equal(r.itens[0].valor_locacao, 923.08);
});

test("valor explicitamente discriminado sai da locação do móvel sem duplicar cobrança", () => {
  const l = leitura({ personalizacao_nome: "VERDE PADRÃO", personalizacao_valor: 100 });
  const c = C.montarConferencia(l, base), r = montar(c, l), v = r.pedido.observacoes.valores;
  assert.equal(r.itens[0].valor_locacao, 823.08);
  assert.equal(v.customizacoes, 200);
  assert.equal(v.locacao_bv, 1646.16);
  assert.equal(v.locacao, 1846.16);
  assert.equal(r.pedido.valor_total, 1846.16);
});

test("leituras e rascunhos antigos reconhecem indicação e valor; recados não viram personalização", () => {
  assert.deepEqual(C.personalizacaoDaLinha({ descricao: "Bar Customizável", observacao: "Personalização: Verde padrão - R$ 1.200,50" }), { nome: "Verde padrão", valor: 1200.5 });
  assert.equal(C.personalizacaoDaLinha({ descricao: "Bar Customizável", observacao: "*** ENTREGAR À TARDE ***" }).nome, "");
  assert.equal(C.personalizacaoDaLinha({ descricao: "Cadeira", observacao: "*** ENTREGAR À TARDE ***" }).nome, "");
  assert.equal(C.personalizacaoDaLinha({ descricao: "Bar Customizável" }).nome, "");
  const c = C.montarConferencia(leitura(), base); delete c.ambientes[0].itens[0].personalizacao;
  c.conferido.itens = true; C.completarPersonalizacoes(c);
  assert.equal(c.ambientes[0].itens[0].personalizacao.nome, "VERDE PADRÃO");
  assert.equal(c.conferido.itens, false);
  c.ambientes[0].itens[0].personalizacao.valor = 25; C.completarPersonalizacoes(c);
  assert.equal(c.ambientes[0].itens[0].personalizacao.valor, 25);
});

test("normalização vincula cobrança separada ao móvel e mantém as somas do PDF", () => {
  const l = normalizarLeitura({ linhas: [
    { tipo: "titulo", titulo: "Bar" },
    { tipo: "item", descricao: item.descricao_total, quantidade: 2, valor_unitario: 823.08, valor_total: 1646.16 },
    { tipo: "personalizacao", descricao: "Pintura verde padrão", personalizacao_nome: "VERDE PADRÃO", quantidade: 2, valor_unitario: 100, valor_total: 200 },
  ], valor_locacao: 1846.16, valor_total: 1846.16 });
  assert.equal(l.ambientes[0].itens.length, 1);
  assert.equal(l.ambientes[0].itens[0].personalizacao_valor, 100);
  assert.deepEqual(conferirSomas(l), []);
  const r = montar(C.montarConferencia(l, base), l);
  assert.equal(r.itens[0].valor_locacao, 823.08);
  assert.equal(r.pedido.observacoes.valores.customizacoes, 200);
});

test("cores distintas do mesmo móvel conservam seus vínculos e quantidade de estoque total", () => {
  const l = leitura(), linha = l.ambientes[0].itens[0];
  l.ambientes[0].itens.push({ ...linha, observacao: "*** AZUL PADRÃO ***" });
  const c = C.montarConferencia(l, base), r = montar(c, l);
  assert.equal(r.itens[0].quantidade_solicitada, 4);
  assert.deepEqual(r.pedido.observacoes.projeto_comercial.dados.ambientes[0].itens.map((i) => [i.personalizacao_nome, i.quantidade]), [["VERDE PADRÃO", 2], ["AZUL PADRÃO", 2]]);
  const projeto = r.pedido.observacoes.projeto_comercial;
  projeto.dados.ambientes[0].itens.forEach((i, n) => { i.personalizacao_id = `pers${n}`; });
  const modelo = dadosApresentacao(projeto, () => ({ name: "Bar", rentalPrice: 923.08 }));
  assert.deepEqual(modelo.ambientes[0].itens.map((i) => [i.personalizacaoNome, i.quantidade]), [["VERDE PADRÃO", 2], ["AZUL PADRÃO", 2]]);
  c.ambientes[0].itens[0].personalizacao.valor = 1000;
  assert(C.pendencias(c, l, { hoje: base.hoje }).some((p) => /valor da personalização/.test(p.texto)));
});
