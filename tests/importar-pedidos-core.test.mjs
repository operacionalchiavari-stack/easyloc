import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../Modulos/Comercial/Pedidos/importar-core.mjs";

const itens = C.prepararItens([
  { id: "a", tipo: "Item", codigo: "CAD1", descricao_total: "Cadeira Tiffany Madeira Imbuia (L) 0.4 m (A) 0.92 m (P) 0.4 m", ativo: true },
  { id: "b", tipo: "Item", codigo: "MES1", descricao_total: "Mesa Toalhas (L) 1.45 m (A) 0.77 m (P) 0.01 m", ativo: true },
  { id: "c", tipo: "Item", codigo: "BAR1", descricao_total: "Bar Antigo Branco (L) 2 m (A) 1 m (P) 0.5 m", ativo: false },
  { id: "d", tipo: "Componente", codigo: "TAM1", descricao_total: "Tampo Mogno", ativo: true },
]);
const leitura = {
  numero: "0500/1", cliente: "Ana Decor", telefone: "(31) 99999-0000", tipo_evento: "Casamento", data_evento: "2027-05-10", data_evento_fim: "", pre_reserva_ate: "2027-01-20",
  entrega: { data: "2027-05-09", hora: "08:00", local_nome: "Pousada Sol", endereco: "" }, coleta: { data: "2027-05-11", hora: "09:00" }, servicos: [], outros_valores: [], observacoes: "",
  ambientes: [{ nome: "Cerimônia", itens: [{ quantidade: 10, descricao: "* Cadeira Tiffany Madeira Imbuia 0.40l X 0.92a X 0.40p - KIT (3623)", codigo: "3623", valor_unitario: 13.99, valor_reposicao: 452.88 }] },
    { nome: "Bar", itens: [{ quantidade: 5, descricao: "Cadeira Tiffany Madeira Imbuia 0.40l X 0.92a X 0.40p - KIT (3623)", codigo: "3623", valor_unitario: 13.99 }, { quantidade: 1, descricao: "Estátua de Gelo", codigo: "", valor_unitario: 100 }] }],
  valor_locacao: 309.85, valor_montagem: 50, valor_frete: 40.15, desconto: 0, valor_total: 400, condicoes_pagamento: "30% + 70% / Pix",
};
const base = { itens, codigos: {}, hoje: "2026-12-12", clientes: [{ id: "cli", nome_razao: "Ana Decor", telefone: "" }], locais: [{ id: "loc", nome_razao: "Pousada Sol", endereco: "X" }] };

const sublocados = C.prepararSublocados([
  { id: "t1", produto: "Estátua de Gelo", fornecedor_id: "f1", fornecedor_nome: "Vimoso", ativo: true, custo: 40 },
  { id: "t2", produto: "Mesa Toalhas", fornecedor_id: "f2", fornecedor_nome: "Parceira", ativo: true, largura: 1.45 },
]);

test("procura no cadastro sublocado e respeita a origem escrita na linha ou observação", () => {
  const casar = (descricao, observacao = "") => C.casarLinha({ descricao, observacao }, itens, sublocados);
  assert.equal(casar("Estátua de Gelo").item.id, "t1");
  assert.equal(casar("Estátua de Gelo - Vimoso").certeza, "certa");
  assert.equal(casar("Estátua de Gelo (Sublocação)").item.id, "t1");
  assert.equal(casar("Mesa Toalhas", "ITEM SUBLOCADO").item.id, "t2");
  assert.equal(casar("Mesa Toalhas").certeza, "duvida");
  assert.equal(casar("Mesa Toalhas", "Vimoso").item, null);
  assert.equal(casar("Cadeira Tiffany Madeira Imbuia", "Sublocada").item, null);
  const duplicados = [...sublocados, ...C.prepararSublocados([{ id: "t3", produto: "Estátua de Gelo", fornecedor_nome: "Outra" }])];
  const ambiguo = C.casarLinha({ descricao: "Estátua de Gelo" }, itens, duplicados);
  assert.equal(ambiguo.certeza, "duvida");
  assert.equal(ambiguo.item, null);
  assert.equal(ambiguo.opcoes.length, 2);
  assert.equal(C.casarLinha({ descricao: "Estátua de Gelo Vimoso" }, itens, duplicados).item.id, "t1");
  assert.notEqual(casar("Mesa Toalhas 2.00l", "Sublocado").certeza, "certa");
});

test("sublocado conserva preço e ambiente, fica fora do estoque próprio e do BV", () => {
  const c = C.montarConferencia(leitura, { ...base, sublocados });
  assert.equal(c.ambientes[1].itens[1].terceirizado_id, "t1");
  assert.equal(c.ambientes[1].itens[1].item_id, "");
  c.conferido = { dados: true, itens: true, valores: true };
  assert.deepEqual(C.pendencias(c, leitura, { hoje: base.hoje }), []);
  let n = 0;
  const opcoes = { empresa: "e", porId: new Map(itens.map((i) => [i.id, i])), sublocadosPorId: new Map(sublocados.map((i) => [i.id, i])), cliente: base.clientes[0], local: base.locais[0], uuid: () => "u" + n++ };
  const r = C.montarPedido(c, leitura, opcoes), dados = r.pedido.observacoes.projeto_comercial.dados;
  assert.equal(r.itens.length, 1);
  assert.equal(r.itens[0].quantidade_solicitada, 15);
  assert.equal(dados.servicos.length, 0);
  assert.equal(dados.terceirizados[0].ambiente_id, dados.ambientes[1].id);
  assert.deepEqual([dados.terceirizados[0].valor, dados.terceirizados[0].custo, dados.terceirizados[0].quantidade], [100, 40, 1]);
  assert.deepEqual([r.pedido.valor_total, r.pedido.observacoes.valores.terceirizados, r.pedido.observacoes.valores.locacao_bv], [400, 100, 209.85]);
  assert(r.codigos.every((x) => x.item_id !== "t1"));
  assert.throws(() => C.montarPedido(c, leitura, { ...opcoes, sublocadosPorId: new Map() }), /Revise o item sublocado/);
});

test("casa pelo nome e medidas; inativo, peça de kit e desconhecido nunca entram sozinhos", () => {
  const um = (descricao, codigo = "") => C.casarItem({ descricao, codigo }, itens);
  assert.equal(um("Mesa Toalhas 1.45l X 0.77a (4314)").certeza, "certa");
  assert.match(um("Bar Antigo Branco 2.00l X 1.00a X 0.50p").motivo, /inativo/);
  assert.match(um("Tampo Mogno").motivo, /peça de kit/);
  assert.match(um("Mesa Toalhas 1.80l X 0.77a").motivo, /medidas/);
  assert.equal(um("Estátua de Gelo").item, null);
});
test("nada passa sem a conferência das três partes e sem decidir cada item", () => {
  const c = C.montarConferencia(leitura, base), p = () => C.pendencias(c, leitura, { hoje: base.hoje });
  assert.equal(c.status, "pre_reserva"); assert.equal(c.numero, "500");
  assert(p().some((x) => /Estátua/.test(x.texto)));
  c.ambientes[1].itens[1].servico = true; assert.equal(p().length, 3);
  c.conferido = { dados: true, itens: true, valores: true }; assert.deepEqual(p(), []);
  assert.equal(C.pendencias(c, leitura, { hoje: base.hoje, numeros: new Set(["500"]) }).length, 1);
  c.ambientes[0].itens[0].quantidade = 11; assert(p().some((x) => /total/.test(x.texto)));
});
test("monta o pedido: soma o mesmo item dos ambientes, mantém o preço do PDF e o que não temos vira serviço", () => {
  const c = C.montarConferencia(leitura, base); c.ambientes[1].itens[1].servico = true;
  let n = 0; const r = C.montarPedido(c, leitura, { empresa: "e", porId: new Map(itens.map((i) => [i.id, i])), cliente: base.clientes[0], local: base.locais[0], uuid: () => "u" + n++ });
  assert.equal(r.itens.length, 1); assert.equal(r.itens[0].quantidade_solicitada, 15); assert.equal(C.r2(r.itens[0].valor_locacao), 13.99);
  assert.equal(r.pedido.valor_total, 400); assert.equal(r.pedido.observacoes.valores.frete, 40.15);
  assert.equal(r.pedido.observacoes.projeto_comercial.dados.servicos[0].valor, 100);
  assert.deepEqual(r.pedido.observacoes.parcelas_financeiras.map((p) => [p.valor, p.vencimento]), [[120, "2026-12-12"], [280, "2027-04-30"]]);
  assert(r.codigos.every((x) => x.codigo === "3623" && x.item_id === "a"));
});
test("parece ser: nome parecido, mesmo telefone ou mesma rua e número", () => {
  const cli = [{ id: 1, nome_razao: "Purpurata", telefone: "" }, { id: 2, nome_razao: "Maria Flores", telefone: "(31) 99981-5401" }, { id: 3, nome_razao: "Outra", telefone: "" }];
  assert.deepEqual(C.parecidos("PURPURATA FLOR E DECOR", cli, { telefone: "31 9981-5401" }).map((x) => x.id), [1, 2]);
  const loc = [{ id: 1, nome_razao: "Solar", endereco: "R. Santíssima Trindade, 520 - Tiradentes" }, { id: 2, nome_razao: "Casa das Canoas", endereco: "Rua X, 9" }];
  assert.deepEqual(C.parecidos("Pousada Brisa", loc, { endereco: "Rua Santíssima Trindade, 520 - MG" }).map((x) => x.id), [1]);
  assert.deepEqual(C.parecidos("Pousada Brisa", loc).map((x) => x.id), []);
});
test("vínculo feito uma vez vale para o próximo PDF do mesmo cliente", () => {
  const l = { ...leitura, cliente: "Nome Só Do PDF" };
  assert.equal(C.montarConferencia(l, base).cliente_id, "");
  const c = C.montarConferencia(l, { ...base, vinculos: { cliente: { [C.chaveVinculo("NOME SÓ DO PDF")]: "cli" }, local: {} } });
  assert.equal(c.cliente_id, "cli"); assert(c.cliente_certo);
});
test("horários de entrega e coleta são obrigatórios", () => {
  const c = C.montarConferencia({ ...leitura, entrega: { ...leitura.entrega, hora: "" }, coleta: { ...leitura.coleta, hora: "" } }, base);
  assert.equal(C.pendencias(c, leitura, { hoje: base.hoje }).filter((x) => /horário/.test(x.texto)).length, 2);
});
test("montagem extra do PDF vira serviço com data e horário, sai da montagem e o total não muda", () => {
  const servicos = [{ id: "d", nome: "Desmontagem extra", etapa_operacao: "desmontagem" }, { id: "m", nome: "Montagem extra", etapa_operacao: "montagem" }, { id: "b", nome: "Baldeação", etapa_operacao: null }];
  const l = { ...leitura, servicos: [{ descricao: "MONTAGEM EXTRA OU REMONTAGEM (*) 4 meninos", quantidade: 1, valor_unitario: 30, valor_total: 30 }, { descricao: "BALDEAÇÃO (OUTROS)", quantidade: 1, valor_unitario: 5, valor_total: 5 }] };
  const c = C.montarConferencia(l, { ...base, servicos }); c.ambientes[1].itens[1].servico = true;
  assert.equal(c.montagem, 15); assert.equal(C.totais(c).total, 400);
  assert.deepEqual(c.servicos.map((s) => [s.servico_id, s.etapa, s.nome]), [["m", "montagem", "MONTAGEM EXTRA OU REMONTAGEM · 4 meninos"], ["b", "", "BALDEAÇÃO"]]);
  const p = () => C.pendencias(c, l, { hoje: base.hoje }).filter((x) => /serviço/.test(x.texto)).length; assert.equal(p(), 1);
  Object.assign(c.servicos[0], { data: "2027-05-09", hora: "14:00" }); assert.equal(p(), 0);
  const r = C.montarPedido(c, l, { empresa: "e", porId: new Map(itens.map((i) => [i.id, i])), cliente: base.clientes[0], local: base.locais[0], uuid: () => "u" });
  const s = r.pedido.observacoes.projeto_comercial.dados.servicos.find((x) => x.servico_id === "m"); assert.deepEqual([s.etapa, s.data, s.hora, s.valor], ["montagem", "2027-05-09", "14:00", 30]);
  assert.equal(r.pedido.valor_total, 400);
});
