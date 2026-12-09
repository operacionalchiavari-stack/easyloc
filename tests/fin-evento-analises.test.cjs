const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const empresa = '10000000-0000-0000-0000-000000000001', outra = '10000000-0000-0000-0000-000000000002';
const pedido = '20000000-0000-0000-0000-000000000001', externo = '20000000-0000-0000-0000-000000000002';
const pessoa = '30000000-0000-0000-0000-000000000001';
test('Análises por evento: persistência, período, isolamento e permissões', async (t) => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql as $$select case when current_setting('teste.login',true)='nao' then null else '${pessoa}'::uuid end$$;
      create function eh_membro_empresa(uuid) returns boolean language sql as $$select $1='${empresa}'::uuid$$;
      create function seguranca_2fa_ok() returns boolean language sql as $$select coalesce(current_setting('teste.mfa',true),'')<>'nao'$$;
      create function operacao_pode(uuid,text) returns boolean language sql as $$select coalesce(current_setting('teste.permissao',true),'')<>'nao'$$;
      create table empresas(id uuid primary key); insert into empresas values('${empresa}'),('${outra}');
      create table separacoes_pedidos(id uuid primary key,empresa_id uuid); insert into separacoes_pedidos values('${pedido}','${empresa}'),('${externo}','${outra}');
      create table funcionarios_acesso(id uuid,nome text); insert into funcionarios_acesso values('${pessoa}','Ana Financeiro');
      create table usuarios(id uuid,nome text);`);
    await db.exec(fs.readFileSync('supabase/migrations/20261129000700_fin_evento_analises.sql', 'utf8'));
    await db.exec('set role authenticated');
    const salvar = (emp = empresa, ped = pedido, texto = 'O frete ficou acima da média.') => db.query(
      'select fin_evento_analise_salvar($1,$2,$3,$4,$5,$6,$7,$8,$9) id',
      [emp, ped, 'frete', '2026-01-01', '2026-12-31', 18, 16, 1800, texto]);
    const listar = (emp = empresa, inicio = '2026-01-01', fim = '2026-12-31') => db.query('select fin_evento_analises_lista($1,$2,$3) dados', [emp, inicio, fim]);
    let id;
    await t.test('salva dados por pedido e recarrega com autor', async () => {
      id = (await salvar()).rows[0].id;
      const lista = (await listar()).rows[0].dados;
      assert.equal(lista.length, 1); assert.equal(lista[0].pedido_id, pedido);
      assert.equal(lista[0].categoria, 'frete'); assert.equal(lista[0].por, 'Ana Financeiro');
      assert.equal(lista[0].percentual, 18); assert.equal(lista[0].media, 16); assert.equal(lista[0].valor, 1800);
      assert.equal((await listar(empresa, '2026-11-01', '2026-11-30')).rows[0].dados.length, 0, 'annual analysis does not leak into monthly comparison');
      assert.equal((await listar(empresa, '2025-01-01', '2025-12-31')).rows[0].dados.length, 0);
    });
    await t.test('não admite acesso direto nem pedidos de outra empresa', async () => {
      await assert.rejects(db.query('select * from fin_evento_analises'), /permission denied/i);
      await assert.rejects(salvar(empresa, externo), /Pedido fora da empresa/);
      await assert.rejects(salvar(outra, externo), /Sem permissão/);
      await assert.rejects(listar(outra), /Sem permissão/);
      await assert.rejects(db.query('select fin_evento_analise_excluir($1,$2)', [outra, id]), /Sem permissão/);
      assert.equal((await listar()).rows[0].dados.length, 1);
    });
    await t.test('exige sessão, 2FA e permissão financeira', async () => {
      for (const config of ['login', 'mfa', 'permissao']) {
        await db.query('select set_config($1,$2,false)', ['teste.' + config, 'nao']);
        await assert.rejects(listar(), /Sem permissão/);
        await assert.rejects(salvar(), /Sem permissão/);
        await assert.rejects(db.query('select fin_evento_analise_excluir($1,$2)', [empresa, id]), /Sem permissão/);
        await db.query('select set_config($1,$2,false)', ['teste.' + config, 'sim']);
      }
      await db.exec('reset role; set role anon');
      await assert.rejects(listar(), /permission denied/i);
      await assert.rejects(salvar(), /permission denied/i);
      await db.exec('reset role; set role authenticated');
    });
    await t.test('valida conteúdo e permite excluir somente no contexto autorizado', async () => {
      await assert.rejects(salvar(empresa, pedido, ' '), /Análise inválida/);
      await db.query('select fin_evento_analise_excluir($1,$2)', [empresa, id]);
      assert.equal((await listar()).rows[0].dados.length, 0);
    });
  } finally { await db.close(); }
});
