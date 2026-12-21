// Pedido extra na importação (21/12/2026): regras de pendência e montagem do pedido.
import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../Modulos/Comercial/Pedidos/importar-core.mjs";

const principal = { id: "p1", numero_pedido: "1845", status_comercial: "aprovado", pedido_origem_id: null, data_coleta: "2027-01-20" };
const base = () => ({ numero: "1845", extra: true, data_entrega: "2027-01-18" });

test("extra sem o principal no sistema pede para importar antes", () => {
  assert.deepEqual(C.pendenciasExtra(base(), null), ["Importe primeiro o pedido 1845: o extra só entra depois dele"]);
});
test("principal precisa estar Reservado e não pode ser extra", () => {
  assert.match(C.pendenciasExtra(base(), { ...principal, status_comercial: "orcamento" })[0], /precisa estar Reservado/);
  assert.match(C.pendenciasExtra(base(), { ...principal, pedido_origem_id: "x" })[0], /já é um pedido extra/);
});
test("entrega do extra até a coleta do principal", () => {
  assert.deepEqual(C.pendenciasExtra(base(), principal), []);
  assert.match(C.pendenciasExtra({ ...base(), data_entrega: "2027-01-21" }, principal)[0], /até a coleta/);
});
test("sem marcar extra, nada muda", () => {
  assert.deepEqual(C.pendenciasExtra({ ...base(), extra: false }, null), []);
});
