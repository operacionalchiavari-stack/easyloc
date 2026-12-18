const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ctx = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync('Modulos/Chiavari/CentralMetas/metas-painel.js', 'utf8'), ctx);
const situacao = ctx.window.MetasHistorico.situacao;
const hoje = '2026-12-18';
const meta = (extra = {}) => ({ id: '1', nome: 'Produção', escopo: 'setor', setor: 'Costura', status: 'ativa', inicio: '2026-12-01', fim: '2026-12-31', resultado: { valor: 5, atingida: false }, ...extra });
assert.equal(situacao(meta(), hoje).nome, 'Em andamento');
assert.equal(situacao(meta({ fim: '2026-12-17' }), hoje).nome, 'Não atingida');
assert.equal(situacao(meta({ resultado: { valor: 10, atingida: true } }), hoje).nome, 'Atingida até agora');
const fechada = meta({ id: '2', status: 'encerrada', resultado: { valor: 10, atingida: true } });
assert.equal(situacao(fechada, hoje).nome, 'Atingida');
assert.equal(situacao(meta({ resultado: { valor: null, atingida: false }, status: 'encerrada' }), hoje).nome, 'Sem dados');
for (const status of ['pausada', 'rascunho']) assert.equal(situacao(meta({ status }), hoje).cls, 'sem');
assert.equal(situacao(meta({ inicio: '2027-01-01', fim: '2027-01-31' }), hoje).nome, 'Não iniciada');
ctx.S = { data: { hoje, metas: [meta(), fechada, meta({ id: '3', escopo: 'empresa', inicio: '2026-11-01', fim: '2026-11-30' })] }, resultMonth: '', resultSector: '', resultStatus: '' };
const source = fs.readFileSync('Modulos/Chiavari/CentralMetas/metas.js', 'utf8');
vm.runInContext(source.slice(source.indexOf('function metasResultado()'), source.indexOf('function renderHistory()')), ctx);
const ids = () => Array.from(ctx.metasResultado(), (m) => m.id);
assert.deepEqual(ids(), ['1', '2', '3']);
ctx.S.resultMonth = '2026-12';
assert.deepEqual(ids(), ['1', '2']);
ctx.S.resultSector = 'Costura';
ctx.S.resultStatus = 'ok';
assert.deepEqual(ids(), ['2']);
ctx.S.resultStatus = 'nao';
assert.deepEqual(ids(), []);
ctx.S.resultMonth = '2026-11';
ctx.S.resultSector = '';
assert.deepEqual(ids(), ['3']);
const ajuda = {
  hoje, indicador: () => ({ nome: 'Produção', unidade: 'quantidade' }),
  quem: () => 'Costura', objetivo: () => 'Pelo menos 10', valor: String, data: String,
  pessoas: [
    { id: 'ana', nome: 'Ana Silva', setor: 'Costura', ativo: true, foto: 'https://example.com/ana.jpg' },
    { id: 'bia', nome: 'Bia Souza', setor: 'Costura', ativo: true },
    { id: 'inativa', nome: 'Inativa', setor: 'Costura', ativo: false },
    { id: 'outro', nome: 'Outro setor', setor: 'Solda', ativo: true },
  ],
  avatar: (id) => `https://example.com/avatar/${id}.jpg`,
};
const painelAgrupado = ctx.window.MetasPainel.html([
  meta({ id: 'setor' }), meta({ id: 'individual', escopo: 'pessoa', pessoa_id: 'ana' }), meta({ id: 'empresa', escopo: 'empresa' }),
], ajuda);
assert.match(painelAgrupado, /data-mp-escopo="empresa"[\s\S]*data-goal="empresa"[\s\S]*data-mp-escopo="setor"[\s\S]*data-goal="setor"[\s\S]*data-mp-escopo="pessoa"[\s\S]*data-goal="individual"/);
assert.equal((painelAgrupado.match(/class="mp-linha/g) || []).length, 3);
const render = (m) => ctx.window.MetasHistorico.html([m], ajuda);
const setorHtml = render(meta());
assert.match(setorHtml, /src="https:\/\/example.com\/ana.jpg"/);
assert.match(setorHtml, /src="https:\/\/example.com\/avatar\/bia.jpg"/);
assert.ok(!setorHtml.includes('aria-label="Inativa"'));
assert.ok(!setorHtml.includes('aria-label="Outro setor"'));
const individualHtml = render(meta({ escopo: 'pessoa', pessoa_id: 'ana' }));
assert.match(individualHtml, /aria-label="Ana Silva"/);
assert.ok(!individualHtml.includes('aria-label="Bia Souza"'));
assert.ok(!render(meta({ escopo: 'empresa' })).includes('class="mh-meta-avatar"'));
const parcial = render(meta({ resultado: { valor: 11, atingimento: 73.3, atingida: false } }));
assert.match(parcial, /class="mh-cumprimento"/);
assert.match(parcial, /73,3%/);
assert.match(parcial, /stroke-dasharray="73.3 100"/);
assert.ok(!parcial.includes('class="mp-trilho"'), 'barra substituída pelo círculo');
const superada = render(meta({ resultado: { valor: 20, atingimento: 133.3, atingida: true } }));
assert.match(superada, /133,3%/);
assert.match(superada, /stroke-dasharray="100 100"/);
for (const extra of [
  { resultado: { valor: null, atingimento: null } },
  { status: 'rascunho', resultado: { valor: 5, atingimento: 50 } },
  { status: 'pausada', resultado: { valor: 5, atingimento: 50 } },
]) {
  const semAvaliacao = render(meta(extra));
  assert.ok(!semAvaliacao.includes('class="mh-anel-valor"'), 'sem avaliação não preenche o círculo');
  assert.ok(!semAvaliacao.includes('NaN'));
}
console.log('OK: resultados provisórios, fechamento, falta de dados e filtros combinados de mês, setor e situação.');
