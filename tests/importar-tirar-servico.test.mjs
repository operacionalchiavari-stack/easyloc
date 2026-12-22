import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../Modulos/Comercial/Pedidos/importar-core.mjs";

test("tirar serviço somado na montagem devolve o valor para a montagem", () => {
  const leitura = { servicos: [{ descricao: "MONTAGEM EXTRA", quantidade: 2, valor_unitario: 150 }], outros_valores: [{ descricao: "Baldeação", valor: 80 }] };
  const sv = C.servicosDoPdf(leitura, []);
  const c = { servicos: sv, montagem: 500, frete: 0, desconto: 0, ambientes: [], parcelas: [] };
  const antes = C.totais(c).bruto;
  C.tirarServico(c, 0, leitura);
  assert.equal(c.montagem, 800); assert.equal(c.servicos.length, 1); assert.equal(C.totais(c).bruto, antes);
  C.tirarServico(c, 0, leitura);
  assert.equal(c.montagem, 800); assert.equal(c.servicos.length, 0); assert.equal(C.totais(c).bruto, antes - 80);
});
test("rascunho antigo sem marca segue o bloco Serviços do PDF", () => {
  const c = { servicos: [{ nome: "x", quantidade: 1, valor: 100 }], montagem: 0 };
  C.tirarServico(c, 0, { servicos: [{}] }); assert.equal(c.montagem, 100);
});
test("serviço lido duas vezes (Serviços e outros valores) conta uma vez só", () => {
  const leitura = { servicos: [{ descricao: "MONTAGEM EXTRA OU REMONTAGEM", quantidade: 1, valor_unitario: 820, valor_total: 820 }], outros_valores: [{ descricao: "MONTAGEM EXTRA OU REMONTAGEM", valor: 820 }, { descricao: "Taxa de estacionamento", valor: 50 }] };
  assert.equal(C.outrosSemRepetir(leitura).length, 1);
  assert.equal(C.servicosDoPdf(leitura, []).length, 2);
});
test("pedido zerado não pede pagamento", () => {
  assert.deepEqual(C.parcelasDoTexto("A VISTA / Pix", 0, "2027-02-17", "2026-12-22"), []);
  assert.equal(C.parcelasDoTexto("A VISTA / Pix", 100, "2027-02-17", "2026-12-22").length, 1);
});
