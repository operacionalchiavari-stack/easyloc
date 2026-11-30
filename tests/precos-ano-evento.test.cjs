const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

test('ano do evento seleciona preços de itens e kits, sem depender da tabela ativa ou do dia da criação', async () => {
  const db = new PGlite();
  const empresa = '10000000-0000-0000-0000-000000000001';
  const outra = '10000000-0000-0000-0000-000000000002';
  const item = '20000000-0000-0000-0000-000000000001';
  const kit = '20000000-0000-0000-0000-000000000002';
  const tabela26 = '30000000-0000-0000-0000-000000000001';
  const tabela27 = '30000000-0000-0000-0000-000000000002';
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql as $$select nullif(current_setting('teste.usuario',true),'')::uuid$$;
      create function eh_membro_empresa(uuid) returns boolean language sql as $$select $1='${empresa}'::uuid$$;
      create function funcionario_pode(uuid,uuid,text) returns boolean language sql as $$select case when $3='comercial.pedidos.valores' then coalesce(current_setting('teste.valores',true),'sim')<>'nao' else true end$$;
      create table tabelas_preco(id uuid,empresa_id uuid,nome text,ano_referencia int,ativa boolean,vigencia_inicio date,vigencia_fim date,updated_at timestamptz);
      create table itens(id uuid,empresa_id uuid,tipo text);
      create table itens_precos(empresa_id uuid,tabela_preco_id uuid,item_id uuid,valor_locacao numeric);
      insert into tabelas_preco values
        ('${tabela26}','${empresa}','TABELA 2026',2026,false,null,null,now()),
        ('${tabela27}','${empresa}','TABELA 2027',2027,true,null,null,now());
      insert into itens values ('${item}','${empresa}','Item'),('${kit}','${empresa}','Kit');
      insert into itens_precos values
        ('${empresa}','${tabela26}','${item}',100),('${empresa}','${tabela27}','${item}',110),
        ('${empresa}','${tabela26}','${kit}',500),('${empresa}','${tabela27}','${kit}',550),
        ('${outra}','${tabela27}','${item}',9999);
      set teste.usuario='40000000-0000-0000-0000-000000000001';`);
    const migration = fs.readFileSync('supabase/migrations/20261130000300_precos_ano_evento.sql','utf8');
    await db.exec(migration); await db.exec(migration);
    const consultar = async (data, emp=empresa) => (await db.query('select pedido_precos_evento($1,$2) resultado',[emp,data])).rows[0].resultado;
    for(const data of ['2026-01-01','2026-12-31']) {
      const r = await consultar(data);
      assert.equal(r.tabela_id,tabela26); assert.equal(r.precos[item],100); assert.equal(r.precos[kit],500);
    }
    for(const data of ['2027-01-01','2027-12-31']) {
      const r = await consultar(data);
      assert.equal(r.tabela_id,tabela27); assert.equal(r.precos[item],110); assert.equal(r.precos[kit],550);
    }
    await db.exec('update tabelas_preco set ativa=not ativa');
    assert.equal((await consultar('2027-02-02')).precos[item],110);
    await assert.rejects(consultar('2028-01-01'),/Cadastre a tabela de preços de 2028/);
    await assert.rejects(consultar(null),/Informe a data do evento/);
    await assert.rejects(consultar('2026-01-01',outra),/Sem permissão/);
    await db.exec(`set teste.valores='nao'`);
    assert.deepEqual((await consultar('2027-01-01')).precos,{});
    await db.exec(`set teste.usuario=''`);
    await assert.rejects(consultar('2027-01-01'),/Sem permissão/);
  } finally { await db.close(); }
});

test('consulta de preços não transforma ausência ou falha em valor zero', async () => {
  const { carregarPrecosEvento, aplicarPrecosEvento, exigirPrecoEvento } = await import('../js/pedido/precos-evento.mjs');
  const tabela = {tabela_id:'t',nome:'TABELA 2027',precos:{i:110,gratis:0}};
  const supabase = {rpc: async (nome,args) => {
    assert.equal(nome,'pedido_precos_evento'); assert.equal(args.p_data_evento,'2027-01-01');
    return {data:tabela,error:null};
  }};
  assert.equal(await carregarPrecosEvento(supabase,'e','2027-01-01'),tabela);
  assert.deepEqual(aplicarPrecosEvento([{id:'i',valor_locacao:100},{id:'faltante',valor_locacao:100}],tabela).map(i=>i.valor_locacao),[110,null]);
  assert.equal(exigirPrecoEvento({id:'gratis'},tabela).valor_locacao,0);
  assert.throws(()=>exigirPrecoEvento({id:'faltante'},tabela),/Cadastre o preço/);
  await assert.rejects(carregarPrecosEvento(supabase,'e',''),/Informe a data/);
  await assert.rejects(carregarPrecosEvento({rpc:async()=>({data:null,error:{code:'P0001',message:'Sem tabela'}})},'e','2027-01-01'),/Sem tabela/);
  await assert.rejects(carregarPrecosEvento({rpc:async()=>({data:null,error:{code:'PGRST202',message:'Could not find the function public.pedido_precos_evento'}})},'e','2027-01-01'),error => !error.message.includes('public.') && /Atualize a página/.test(error.message));
});
