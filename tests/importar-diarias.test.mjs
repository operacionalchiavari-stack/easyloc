// Diárias (21/12/2026): evento de vários dias cobra a locação dos móveis por diária (10/01 a 14/01 = 4).
import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../Modulos/Comercial/Pedidos/importar-core.mjs";

const conf = (extra = {}) => ({ data_evento: "2027-01-10", data_evento_fim: "2027-01-14", frete: 100, montagem: 50, desconto: 0, parcelas: [],
  servicos: [{ quantidade: 1, valor: 30 }], ambientes: [{ itens: [{ quantidade: 2, valor_unitario: 500 }, { quantidade: 1, valor_unitario: 20, servico: true }] }], ...extra });

test("diárias pelas datas: 10/01 a 14/01 = 4; um dia = 1", () => {
  assert.equal(C.diariasAuto(conf()), 4);
  assert.equal(C.diariasAuto(conf({ data_evento_fim: "" })), 1);
  assert.equal(C.diariasDe(conf({ diarias: "3" })), 3);
});
test("multiplica só a locação dos móveis", () => {
  const t = C.totais(conf());
  assert.equal(t.locacao, 4000); // 2 × 500 × 4
  assert.equal(t.servicos, 50);  // serviço do PDF e serviço adicional uma vez
  assert.equal(t.bruto, 4200);   // + frete e montagem uma vez
  assert.equal(C.totais(conf({ diarias: 2 })).locacao, 2000);
});
