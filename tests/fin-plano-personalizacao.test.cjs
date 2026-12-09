const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const emp = '10000000-0000-0000-0000-000000000001';
const ped = '20000000-0000-0000-0000-000000000001';
const migration = fs.readFileSync('supabase/migrations/20261129000800_fin_plano_personalizacao.sql', 'utf8');

test('Plano: personalização separada, descontos, parcelas antigas e totais preservados', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated;
      create table fin_categorias(id uuid default gen_random_uuid() primary key, empresa_id uuid, codigo text, nome text, tipo text, pai_id uuid, chave text, ordem int, ativo boolean default true, unique(empresa_id,nome,tipo));
      create unique index on fin_categorias(empresa_id,chave) where chave is not null;
      create table fin_centros_custo(empresa_id uuid,codigo text,nome text,unique(empresa_id,nome));
      create table fin_config(empresa_id uuid primary key);
      create table separacoes_pedidos(id uuid primary key,empresa_id uuid,valor_total numeric,observacoes jsonb);
      create table fin_receber(id uuid default gen_random_uuid(),empresa_id uuid,pedido_id uuid,origem text,componente text,status text,valor numeric,recebido numeric,rateio jsonb);
      create function fin_categoria(uuid,text) returns uuid language sql stable as $$select id from fin_categorias where empresa_id=$1 and chave=$2 and ativo limit 1$$;
      create function fin_moeda(text) returns numeric language sql as $$select coalesce(nullif($1,'')::numeric,0)$$;
      create function pedido_valor_financeiro(text) returns numeric language sql as $$select coalesce(nullif($1,'')::numeric,0)$$;
      create function pedido_descontos_areas(jsonb) returns jsonb language sql as $$select coalesce($1->'descontosAreas','{}')$$;
      insert into fin_categorias(empresa_id,codigo,nome,tipo,ordem) values('${emp}','1','Receitas','entrada',10);
      insert into separacoes_pedidos values('${ped}','${emp}',1500,'{"valores":{"locacao":1200,"customizacoes":200,"frete":200,"montagem":100}}');
      insert into fin_receber(empresa_id,pedido_id,origem,componente,status,valor,recebido) values('${emp}','${ped}','pedido','pedido','recebido',1500,1500);`);
    await db.exec(migration);
    const rateio = async (valores, config = {}, antigas = []) => {
      await db.query('update separacoes_pedidos set valor_total=$1, observacoes=$2 where id=$3',
        [valores.locacao + valores.frete + valores.montagem, JSON.stringify({ valores, pagamento_config: config, parcelas_financeiras: antigas }), ped]);
      return (await db.query('select fin_pedido_rateio(p) r from separacoes_pedidos p')).rows[0].r;
    };
    const validar = (r, esperado) => {
      assert.ok(Math.abs(r.reduce((s, x) => s + x.fator, 0) - 1) < 1e-10);
      for (const [comp, fator] of Object.entries(esperado)) assert.ok(Math.abs((r.find(x => x.componente === comp)?.fator || 0) - fator) < 0.000002, comp);
      for (const x of r) assert.ok(x.categoria_id, x.componente + ' com categoria');
    };
    validar((await db.query('select rateio r from fin_receber')).rows[0].r, { locacao: 1000 / 1500, personalizacao: 200 / 1500, frete: 200 / 1500, montagem: 100 / 1500 });
    assert.deepEqual((await db.query('select valor::float8 valor,recebido::float8 recebido,status from fin_receber')).rows[0], { valor: 1500, recebido: 1500, status: 'recebido' });
    validar(await rateio({ locacao: 1200, customizacoes: 200, frete: 200, montagem: 100 }, { descontosAreas: { locacao: 100, customizacao: 50 } }), { locacao: 900 / 1350, personalizacao: 150 / 1350 });
    validar(await rateio({ locacao: 1200, customizacoes: 200, frete: 200, montagem: 100 }, { descontosAreas: { customizacao: 200 } }), { personalizacao: 0, locacao: 1000 / 1300 });
    validar(await rateio({ locacao: 1000, frete: 200, montagem: 100 }), { locacao: 1000 / 1300, personalizacao: 0 });
    validar(await rateio({ locacao: 200, customizacoes: 200, frete: 0, montagem: 0 }), { personalizacao: 1 });
    validar(await rateio({ locacao: 1200, customizacoes: 200, frete: 200, montagem: 100 }, { creditoCliente: 600 }), { personalizacao: 100 / 900, locacao: 500 / 900 });
    validar(await rateio({ locacao: 1200, customizacoes: 200, frete: 200, montagem: 100 }, {}, [{ componente: 'locacao', valor: 600 }]), { personalizacao: 100 / 900, locacao: 500 / 900 });
    await db.exec(`insert into fin_receber(empresa_id,pedido_id,origem,componente,status,valor,recebido) values('${emp}','${ped}','pedido','locacao','recebido',600,600)`);
    await db.exec(migration);
    validar((await db.query("select rateio r from fin_receber where componente='locacao'")).rows[0].r, { personalizacao: 1 / 6, locacao: 5 / 6 });
    await db.exec(migration);
    assert.equal((await db.query("select count(*)::int n from fin_categorias where chave='personalizacao'")).rows[0].n, 1);
    await db.query('select fin_semear($1)', ['10000000-0000-0000-0000-000000000002']);
    assert.equal((await db.query("select count(*)::int n from fin_categorias where chave='personalizacao'")).rows[0].n, 2);
  } finally { await db.close(); }
});
