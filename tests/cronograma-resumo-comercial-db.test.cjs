const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

test('resumo do dia usa pedidos comerciais válidos e preserva o histórico da agenda', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create function gs_empresa_dona() returns text language sql as $$ select 'empresa-a'::text $$;
      create function eh_membro_empresa(text) returns boolean language sql as $$ select coalesce(current_setting('teste.membro', true), 'sim') = 'sim' $$;
      create table separacoes_pedidos(id text, empresa_id text, numero_pedido text, cliente_nome text, local_nome text, status_comercial text, status text);
      create table operacao_etapas(id text, empresa_id text, pedido_id text, nome text, hora time, data date);
      create table operacao_etapa_caminhoes(etapa_id text, caminhao_id text);
      create table caminhoes(id text, codigo text);
      create table operacao_etapa_pessoas(etapa_id text, nome text, papel text, ordem integer);
      create table operacao_agenda(descricao text);
      insert into operacao_agenda values ('Histórico preservado');
      insert into separacoes_pedidos values
        ('p1','empresa-a','101','Ana','Salão','aprovado','separando'),
        ('p2','empresa-a','102','Bruno','Salão','aprovado','cancelado'),
        ('p3','empresa-a','103','Carla','Salão','rascunho','separando'),
        ('p4','empresa-b','104','Dora','Salão','aprovado','separando');
      insert into operacao_etapas values
        ('e1','empresa-a','p1','Montagem','09:00','2026-12-19'),
        ('e2','empresa-a','p2','Montagem','08:00','2026-12-19'),
        ('e3','empresa-a','p3','Montagem','07:00','2026-12-19'),
        ('e4','empresa-a',null,'Antiga','06:00','2026-12-19'),
        ('e5','empresa-b','p4','Montagem','10:00','2026-12-19'),
        ('e6','empresa-a','p4','Montagem','10:00','2026-12-19');
      insert into operacao_etapa_pessoas values ('e1','João','responsavel',0),('e1','Maria','equipe',1);
      insert into caminhoes values ('c1','G');
      insert into operacao_etapa_caminhoes values ('e1','c1');
    `);
    await db.exec(fs.readFileSync('supabase/migrations/20261219000100_resumo_dia_somente_pedidos.sql', 'utf8'));
    const { rows } = await db.query("select operacao_resumo_dia('2026-12-19') as resumo");
    assert.equal(rows[0].resumo.etapas.length, 1);
    assert.equal(rows[0].resumo.etapas[0].pedido, '101');
    assert.equal(rows[0].resumo.etapas[0].responsavel, 'João');
    assert.equal(rows[0].resumo.etapas[0].equipe, 'Maria');
    assert.equal(rows[0].resumo.etapas[0].caminhao, 'G');
    assert.equal('agenda' in rows[0].resumo, false);
    assert.equal((await db.query('select count(*)::int as n from operacao_agenda')).rows[0].n, 1);
    await db.exec("set teste.membro = 'nao'");
    assert.equal((await db.query("select operacao_resumo_dia('2026-12-19') as resumo")).rows[0].resumo, null);
  } finally {
    await db.close();
  }
});
