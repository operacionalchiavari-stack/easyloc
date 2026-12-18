import assert from 'node:assert/strict';
import { extratoPremiacao, funcionariosPremiacao, ilustracaoPremio } from '../Modulos/Chiavari/CentralMetas/bonus-premiacoes.mjs';

const pessoa = (bonus, saldoAnterior, itens = []) => ({ chave: 'RH:ana', nome: 'Ana', bonus, saldoAnterior, itens });
const painel = { meses: [
  { mes: '2026-09', fechado: true, pessoas: [pessoa(100.25, 50, [{ id: 'p1', descricao: 'Livro', valor: 30.1 }])] },
  { mes: '2026-10', fechado: true, pessoas: [pessoa(200, 120.15, [{ id: 'p2', descricao: 'Fone', valor: 80.15 }])] },
  { mes: '2026-12', fechado: false, pessoas: [pessoa(999, 240)] },
] };
const extrato = extratoPremiacao([painel, painel], 'RH:ana', '2026-12');
assert.equal(extrato.entradas, 300.25);
assert.equal(extrato.saidas, 110.25);
assert.equal(extrato.saldo, 240);
assert.deepEqual(extrato.linhas.map(l => l.saldo), [50, 150.25, 120.15, 320.15, 240]);
assert.deepEqual(extrato.presentes.map(p => p.id), ['p2', 'p1']);
assert.equal(extratoPremiacao([painel], 'RH:ana', '2026-09').saldo, 120.15);
assert.equal(extratoPremiacao([painel], 'RH:jose', '2026-12').linhas.length, 0);
const anterior = { meses: [{ mes: '2025-10', fechado: true, pessoas: [pessoa(50, 0)] }] };
assert.equal(extratoPremiacao([painel, anterior], 'RH:ana', '2026-12').saldo, 240);
const historicoIncompleto = { meses: [painel.meses[1]] };
assert.equal(extratoPremiacao([historicoIncompleto, anterior], 'RH:ana', '2026-12').saldo, 240);
const funcionarios = funcionariosPremiacao({ pessoas: [
  { id: 'ana', nome: 'Ana atualizada' }, { id: 'sup', nome: 'Clara' },
  { id: 'jose', nome: 'José sem bônus' }, { id: 'zeca', nome: 'Zeca', ativo: false },
] }, { supervisorId: 'sup', nomeSupervisor: 'Clara' }, [painel]);
assert.equal(funcionarios.length, 4);
assert.equal(funcionarios.find(p => p.id === 'sup').chave, 'SUP:sup');
assert.equal(funcionarios.find(p => p.id === 'ana').nome, 'Ana atualizada');
assert.equal(funcionarios.find(p => p.id === 'zeca').ativo, false);
assert.match(ilustracaoPremio('DEMONSTRAÇÃO · Fone'), /demonstração/);
console.log('ok extrato: créditos, débitos, saldo acumulado, histórico sem duplicação e todos os funcionários');
