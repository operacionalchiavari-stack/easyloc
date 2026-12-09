import test from "node:test";
import assert from "node:assert/strict";
import { chaveCodigo, validarRascunho, lerColagem, escreverColagem, linhaParaDados, mapearColunas, CAMPOS_ITEM } from "../Modulos/Importacao/ImportarItens/importar-itens-core.mjs";

const base = { produto: "Cadeira", categoria: "Cadeiras", largura: "0,5", altura: 0.9, profundidade: "0.5", kit_raw: "ITEM" };
const P = [{ chave: "p0", nomeTabela: "TABELA 2026", ano: 2026 }];

test("linha completa fica pronta e a que falta campo marca a célula", () => {
  const r = validarRascunho([
    { dados: { ...base, referencia: "CAD001", p0: 10 } },
    { dados: { ...base, referencia: "CAD002", categoria: "", profundidade: "" } },
  ], P);
  assert.equal(r[0].status, "pronta");
  assert.equal(r[1].status, "pendente");
  assert.deepEqual(Object.keys(r[1].celulas).sort(), ["categoria", "profundidade"]);
  assert.equal(r[1].celulas.categoria[0].msg, "Obrigatório");
});

test("código repetido e peça de kit inexistente", () => {
  const r = validarRascunho([
    { dados: { ...base, referencia: "A1" } },
    { dados: { ...base, referencia: "a1" } },
    { dados: { ...base, referencia: "K1", kit_raw: "KIT\n2|A1\n1|XYZ" } },
  ], P);
  assert.ok(r[0].celulas.referencia && r[1].celulas.referencia);
  assert.match(r[2].celulas.kit_raw[0].msg, /XYZ/);
});

test("peça do cadastro vale; peça do rascunho com pendência trava o kit", () => {
  const r = validarRascunho([
    { dados: { ...base, referencia: "P1", categoria: "" } },
    { dados: { ...base, referencia: "K1", kit_raw: "KIT\n1|P1\n1|EXISTE" } },
  ], P, { referenciasExistentes: new Set(["EXISTE"]) });
  assert.equal(r[1].status, "pendente");
  assert.match(r[1].celulas.kit_raw[0].msg, /ainda tem pendência/);
  const r2 = validarRascunho([{ dados: { ...base, referencia: "K1", kit_raw: "KIT\n1|EXISTE" } }], P, { referenciasExistentes: new Set(["EXISTE"]) });
  assert.equal(r2[0].status, "pronta");
});

test("linha já importada não conta como pendente", () => {
  const r = validarRascunho([{ dados: { referencia: "X" }, situacao: "importada" }], P);
  assert.equal(r[0].status, "importada");
});

test("fornecedor não cadastrado é só aviso", () => {
  const r = validarRascunho([{ dados: { ...base, referencia: "C1", fornecedor_nome: "Fulano" } }], P, { fornecedores: [] });
  assert.equal(r[0].status, "pronta");
  assert.equal(r[0].celulas.fornecedor_nome[0].tipo, "aviso");
});

test("colar do Excel com quebra de linha dentro da célula", () => {
  const m = lerColagem('A\t"KIT\n1|B"\tC\r\nD\tE\tF\r\n');
  assert.deepEqual(m, [["A", "KIT\n1|B", "C"], ["D", "E", "F"]]);
  assert.deepEqual(lerColagem(escreverColagem(m)), m);
});

test("linha do arquivo vira objeto do rascunho com os preços", () => {
  const header = CAMPOS_ITEM.map((c) => c.header).concat(["Val Unitário Locação"]);
  const { indices } = mapearColunas(header);
  const arr = header.map(() => "");
  arr[indices.referencia] = "APA001"; arr[indices.largura] = 0.84; arr[header.length - 1] = 288.75;
  const d = linhaParaDados(arr, indices, [{ colIndex: header.length - 1 }]);
  assert.deepEqual(d, { referencia: "APA001", largura: 0.84, p0: 288.75 });
});

test("peça do kit casa mesmo com espaço ou traço diferente", () => {
  assert.equal(chaveCodigo("SM012 ALM Ass"), chaveCodigo("sm012–alm ass"));
  const r = validarRascunho([
    { dados: { ...base, referencia: "SM012 ALM Ass", kit_raw: "COMPONENTE" } },
    { dados: { ...base, referencia: "BAR039-MARSALLA", kit_raw: "COMPONENTE" } },
    { dados: { ...base, referencia: "K9", kit_raw: "KIT\n1|SM012-ALM Ass\n1|BAR039- MARSALLA" } },
  ], P);
  assert.equal(r[2].status, "pronta");
});
