const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const emp = '10000000-0000-0000-0000-000000000001';
const id = '20000000-0000-0000-0000-000000000001';
const read = (file) => fs.readFileSync('supabase/migrations/' + file, 'utf8');
const extract = (file, name) => read(file).match(new RegExp('create or replace function public\\.' + name + '\\([\\s\\S]*?end \\$\\$;', 'i'))[0];

test('Competência editável: títulos quitados, conciliação, datas e permissões', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth;
      create function auth.uid() returns uuid language sql as $$select null::uuid$$;
      create function fin_pode(uuid,text) returns boolean language sql as $$select coalesce(current_setting('teste.permitir',true),'sim') <> 'nao'$$;
      create table fin_receber(id uuid primary key default gen_random_uuid(), empresa_id uuid, origem text, cliente_nome text,
        descricao text, emissao date, competencia date not null, vencimento date, valor numeric, recebido numeric default 0,
        aberto numeric default 100, conta_id uuid, conta_manual boolean, documento text, forma text, categoria_id uuid,
        centro_custo_id uuid, observacoes text, criado_por uuid);
      create table fin_pagar(like fin_receber including defaults including constraints);
      alter table fin_pagar add primary key(id);
      alter table fin_pagar add pago numeric default 0, add fornecedor_id uuid, add fornecedor_nome text, add codigo_barras text;
      create table fin_extrato(id uuid primary key,empresa_id uuid,data date,valor numeric,conta_id uuid,descricao text,
        baixa_id uuid,transferencia_grupo uuid,conciliado_em timestamptz,conciliado_por uuid,conciliado_acao jsonb,ignorado boolean);
      create table fin_categorias(id uuid,empresa_id uuid,tipo text);
      create table fin_centros_custo(id uuid,empresa_id uuid);
      create table auditoria(dados jsonb);
      create function fin_auditar(uuid,text,uuid,text,jsonb,jsonb,text) returns void language sql as $$insert into auditoria values($6)$$;
      create function fin_categoria(uuid,text) returns uuid language sql as $$select null::uuid$$;
      create function fin_assist_aprender_(uuid,fin_extrato,text,jsonb) returns void language sql as $$select$$;
      create table baixas(tipo text,titulo uuid,data date,valor numeric);
      create function fin_baixar_(uuid,text,uuid,date,numeric,integer,integer,integer,integer,uuid,text,text,text,uuid)
      returns uuid language sql as $$insert into baixas values($2,$3,$4,$5); select gen_random_uuid()$$;`);
    await db.exec(extract('20261018000100_financeiro.sql', 'fin_editar_titulo'));
    await db.exec(extract('20261029002600_fin_assistente_conciliacao.sql', 'fin_assist_aplicar').replace('public.fin_assist_aplicar(', 'public.fin_assist_aplicar_base('));
    const migration = read('20261129000900_fin_competencia_editavel.sql');
    await db.exec(migration);
    await db.exec(migration); // reaplicar é seguro
    for (const tipo of ['receber', 'pagar']) {
      await db.query(`insert into fin_${tipo}(id,empresa_id,competencia,vencimento,valor,${tipo === 'pagar' ? 'pago' : 'recebido'}) values($1,$2,'2026-11-10','2026-11-20',100,100)`, [id, emp]);
      await db.query('select fin_editar_titulo($1,$2,$3,$4)', [emp, tipo, id, { competencia: '2026-10-10' }]);
      const row = (await db.query(`select competencia::text,vencimento::text,valor::float8 from fin_${tipo} where id=$1`, [id])).rows[0];
      assert.deepEqual(row, { competencia: '2026-10-10', vencimento: '2026-11-20', valor: 100 });
      await assert.rejects(db.query('select fin_editar_titulo($1,$2,$3,$4)', [emp, tipo, id, { competencia: '' }]), /Informe a competência/);
      await assert.rejects(db.query('select fin_editar_titulo($1,$2,$3,$4)', [emp, tipo, id, { competencia: '2026-02-31' }]));
      await assert.rejects(db.query('select fin_editar_titulo($1,$2,$3,$4)', ['10000000-0000-0000-0000-000000000002', tipo, id, { competencia: '2026-09-10' }]), /Título não encontrado/);
    }
    await db.exec("set teste.permitir='nao'");
    await assert.rejects(db.query('select fin_editar_titulo($1,$2,$3,$4)', [emp, 'pagar', id, { competencia: '2026-09-10' }]), /Sem permissão/);
    await db.exec("set teste.permitir='sim'");
    for (const [index, valor, competencia] of [[2, -35, '2026-10-01'], [3, 45, '2026-10-15'], [4, -10, undefined]]) {
      const extrato = `30000000-0000-0000-0000-00000000000${index}`;
      await db.query("insert into fin_extrato(id,empresa_id,data,valor) values($1,$2,'2026-11-20',$3)", [extrato, emp, valor]);
      const acao = { tipo: 'lancar', descricao: 'Teste', competencia };
      await db.query('select fin_assist_aplicar_base($1,$2,$3)', [emp, extrato, acao]);
      const titulo = (await db.query(`select competencia::text,vencimento::text,emissao::text from fin_${valor > 0 ? 'receber' : 'pagar'} where origem='conciliacao' and valor=$1`, [Math.abs(valor)])).rows[0];
      assert.deepEqual(titulo, { competencia: competencia || '2026-11-20', vencimento: '2026-11-20', emissao: '2026-11-20' });
      await assert.rejects(db.query('select fin_assist_aplicar_base($1,$2,$3)', [emp, extrato, acao]), /já foi conciliada/);
    }
    assert.equal((await db.query('select count(*)::int n from baixas where data=\'2026-11-20\'')).rows[0].n, 3);
    assert.equal((await db.query('select count(*)::int n from auditoria')).rows[0].n, 2);
  } finally { await db.close(); }
});
