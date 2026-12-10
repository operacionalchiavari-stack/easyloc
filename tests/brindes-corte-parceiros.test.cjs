const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function tela() {
  const source = fs.readFileSync('Modulos/Comercial/Brindes/brindes.js', 'utf8');
  const trecho = (inicio, fim) => source.slice(source.indexOf(inicio), source.indexOf(fim, source.indexOf(inicio)));
  const parceiro = { id: 'parceiro', nome: 'Parceiro', categoria: 'parceiro', quantidade: 3, status: 'fora' };
  const S = {
    aba: 'ranking', busca: '', filtroRank: 'todos', ordem: 'liq', pode: true,
    pessoas: [parceiro, { id: 'decorador', ranking_chave: 'd0', quantidade: 2, status: 'lista' }],
    kits: [{ id: 'kit', quantidade: 10 }],
    ranking: Array.from({ length: 15 }, (_, i) => ({ chave: 'd' + i, nome: 'Decorador ' + i, liq: 15 - i })),
  };
  let marcador, falhar = false;
  const linhas = S.ranking.map((g, i) => ({ dataset: { rankLinha: g.chave }, insertAdjacentHTML: (_, html) => { marcador = { indice: i, html }; } }));
  const tbody = { querySelectorAll: (seletor) => seletor === 'tr.bd-corte' ? (marcador ? [{ remove: () => { marcador = null; } }] : []) : linhas };
  const painel = { querySelector: () => ({ scrollTop: 0 }), innerHTML: '' };
  const ctx = {
    S, document: { activeElement: null, querySelector: () => tbody },
    $: () => painel, chave: (v) => v, int: String,
    rankingOrdenado: () => S.ranking,
    pessoaDoRanking: (k) => S.pessoas.find((p) => p.ranking_chave === k),
    outrosCandidatos: () => [{ chave: 'parceiro', atual: parceiro }], outrosHtml: () => '',
    pintarContadores() {}, pintarFlutuante() {}, avisar() {}, semBrinde: () => false,
    q: async () => { if (falhar) throw Error('Falha simulada'); },
  };
  S.sb = { from: () => ({ update: () => ({ eq: () => ({}) }) }) };
  vm.createContext(ctx);
  vm.runInContext('let abaNaTela = "ranking", geracao = 1, geracaoNaTela = 0;\n' + [
    trecho('  function estoque()', '  // Não deixa passar'),
    trecho('  function rankCtx()', '  const medalha'),
    trecho('  function pintarOutros()', '  // Pedidos (eventos)'),
    trecho('  function atualizarCorteRank(', '  // Troca só a linha'),
    trecho('  async function mudarQtdPessoa(', '  const copiaEndereco'),
  ].join('\n'), ctx);
  return { ctx, parceiro, linhas, marcador: () => marcador, falhar: () => { falhar = true; } };
}

test('aprovar, alterar quantidade e desmarcar parceiro atualizam saldo e posição do corte', async () => {
  const t = tela();
  const conferir = (saldo) => {
    assert.equal(t.marcador().indice, saldo + 1);
    assert.ok(t.marcador().html.includes(saldo + ' brindes que sobram'));
  };
  t.ctx.pintarOutros(); conferir(8);
  await t.ctx.aprovarOutro('parceiro'); conferir(5);
  await t.ctx.mudarQtdPessoa(t.parceiro, 1); conferir(4);
  await t.ctx.mudarQtdPessoa(t.parceiro, -1); conferir(5);
  await t.ctx.desmarcarOutro('parceiro'); conferir(8);
});

test('falha ao salvar parceiro restaura também o corte exibido', async () => {
  const t = tela(); t.falhar();
  await t.ctx.aprovarOutro('parceiro');
  assert.equal(t.parceiro.status, 'fora');
  assert.ok(t.marcador().html.includes('8 brindes que sobram'));
});

test('corte fora das linhas já desenhadas fica atualizado para os próximos blocos', async () => {
  const t = tela(); t.linhas.splice(3);
  await t.ctx.aprovarOutro('parceiro');
  assert.equal(t.marcador(), undefined);
  const [[indice, html]] = t.ctx.S.rankCtx.cortes;
  assert.equal(indice, 6);
  assert.ok(html.includes('5 brindes que sobram'));
});
