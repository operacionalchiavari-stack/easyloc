// Exemplos adicionais somente em Acervo Demonstração. Sem --aplicar, apenas inspeciona.
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ quiet: true });
require('dotenv').config({ path: '.env.local', quiet: true });
const EMP = '1844507d-b5d7-4693-bfef-f27df2a3c0f4';
const MES = '2026-10';
const exemplos = [
  { id: 'ANA', nome: 'Ana Martins · Demo', descricao: 'Vale-compras para casa', valor: 120, dia: '20' },
  { id: 'BIA', nome: 'Beatriz Lima · Demo', descricao: 'Fone de ouvido', valor: 180, dia: '21' },
  { id: 'RAFAEL', nome: 'Rafael Costa · Demo', descricao: 'Kit de ferramentas', valor: 90, dia: '22' },
  { id: 'CLARA', nome: 'Clara Souza · Demo', descricao: 'Vale-livros', valor: 70, dia: '23' },
];
const ok = (r) => { if (r.error) throw Error(r.error.message); return r.data; };
(async () => {
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const empresa = ok(await sb.from('empresas').select('nome').eq('id', EMP).single());
  if (empresa.nome !== 'Acervo Demonstração') throw Error('Destino de demonstração não corresponde.');
  const f = ok(await sb.from('central_fechamentos').select('dados').eq('empresa_id', EMP).eq('mes', MES).single()).dados;
  const pessoas = [...(f.funcionariosEstofados || []), ...(f.funcionariosEstrutura || []), {
    nome: f.nomeSupervisor, chave: 'SUP:' + f.supervisorId, valorPagoFechado: f.valorPagoSupervisor,
  }];
  const anteriores = ok(await sb.from('central_premiacoes').select('id,chave,valor').eq('empresa_id', EMP).eq('mes', MES));
  const linhas = exemplos.map((e) => {
    const p = pessoas.find((p) => p.nome === e.nome);
    if (!p) throw Error('Participante de demonstração ausente: ' + e.nome);
    const id = 'PR-DEMO-PREMIOS-V2-' + e.id;
    const utilizado = anteriores.filter((i) => i.chave === p.chave && i.id !== id).reduce((t, i) => t + Math.round(Number(i.valor) * 100), 0);
    if (utilizado + e.valor * 100 > Math.round(Number(p.valorPagoFechado) * 100)) throw Error('Exemplo excede o saldo de ' + e.nome);
    return { id, empresa_id: EMP, mes: MES, chave: p.chave, nome: p.nome, descricao: 'DEMONSTRAÇÃO · ' + e.descricao + ' (fictício)', valor: e.valor, data_compra: MES + '-' + e.dia };
  });
  if (process.argv.includes('--aplicar')) {
    ok(await sb.from('central_premiacoes').upsert(linhas, { onConflict: 'id', ignoreDuplicates: true }));
    const gravados = ok(await sb.from('central_premiacoes').select('id,nome,descricao,valor,mes').eq('empresa_id', EMP).in('id', linhas.map((l) => l.id)));
    if (gravados.length !== linhas.length) throw Error('Nem todos os exemplos foram confirmados.');
    console.log(JSON.stringify({ empresa: empresa.nome, mes: MES, modo: 'Gravado e conferido', exemplos: gravados }, null, 2));
  } else {
    console.log(JSON.stringify({ empresa: empresa.nome, mes: MES, modo: 'Inspeção', exemplos: linhas.map(({ nome, descricao, valor }) => ({ nome, descricao, valor })) }, null, 2));
  }
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
