const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

test('site: contas comuns, exclusivas, fotos por cliente e revogação', async () => {
  const db = new PGlite();
  const empresa = '00000000-0000-4000-8000-000000000001';
  const outraEmpresa = '00000000-0000-4000-8000-000000000002';
  const cliente = '00000000-0000-4000-8000-000000000011';
  const outro = '00000000-0000-4000-8000-000000000012';
  const comum = '00000000-0000-4000-8000-000000000013';
  const item = '00000000-0000-4000-8000-000000000021';
  const pasta = '00000000-0000-4000-8000-000000000031';
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema extensions;
      create function digest(text,text) returns bytea language sql immutable as $$ select convert_to($1,'UTF8') $$;
      create table empresas(id uuid primary key,nome text,logo_url text);
      create table clientes_empresas(id uuid primary key,empresa_id uuid,nome_razao text,tags jsonb default '{}',
        catalogo_logo_url text,catalogo_cor_primaria text,catalogo_cor_secundaria text);
      create table catalogo_acessos(id uuid primary key,empresa_id uuid,cliente_id uuid,ativo boolean default true);
      create table catalogo_sessoes(acesso_id uuid,token_hash text,expires_at timestamptz);
      create table itens_fotos(id uuid default gen_random_uuid(),empresa_id uuid,item_id uuid,cliente_id uuid,tipo text,titulo text,url text,ordem int);
      create table biblioteca_fotos(id uuid default gen_random_uuid(),empresa_id uuid,cliente_id uuid,categoria text,pasta_id uuid,
        titulo text,url text,ordem int,criado_em timestamptz default now());
      create table biblioteca_preferencias(foto_id uuid,cliente_id uuid,ordem int,removida boolean);
      create table biblioteca_pastas(id uuid,empresa_id uuid,nome text,pai_id uuid,ordem int);
      create table acervo_fixture(empresa_id uuid,payload jsonb);
      create function catalogo_empresa_publica(uuid default null) returns uuid language sql stable as $$ select coalesce($1,'${empresa}'::uuid) $$;
      create function catalogo_acervo(uuid) returns jsonb language sql stable as $$ select payload from acervo_fixture where empresa_id=$1 $$;
      create function catalogo_exibir(uuid,text,uuid default null) returns jsonb language sql stable as $$ select '{}'::jsonb $$;
      create function catalogo_aplicar_regras(jsonb,uuid,text,uuid) returns jsonb language sql stable as $$ select $1 $$;
      create function biblioteca_pastas_acervo(uuid) returns jsonb language sql stable as $$
        select coalesce(jsonb_agg(jsonb_build_object('id',id,'nome',nome,'pai_id',pai_id)),'[]') from biblioteca_pastas where empresa_id=$1 $$;
      create function lounge_formatos_listar(p_token text default null,p_empresa_id uuid default null)
        returns jsonb language plpgsql security definer as $$ begin return '[]'::jsonb; end $$;
      insert into empresas values ('${empresa}','Chiavari',null),('${outraEmpresa}','Outra',null);
      insert into clientes_empresas(id,empresa_id,nome_razao) values ('${cliente}','${empresa}','Cliente A'),('${outro}','${empresa}','Cliente B'),('${comum}','${empresa}','Conta comum');
      insert into catalogo_acessos(id,empresa_id,cliente_id) select id,empresa_id,id from clientes_empresas;
      insert into catalogo_sessoes select id,encode(digest(nome_razao,'sha256'),'hex'),now()+interval '1 hour' from clientes_empresas;
      insert into biblioteca_pastas values('${pasta}','${empresa}','Casamentos',null,0);
      insert into biblioteca_fotos(empresa_id,cliente_id,pasta_id,titulo,url) values
        ('${empresa}',null,'${pasta}','Compartilhada','publica.jpg'),
        ('${empresa}','${cliente}','${pasta}','Cliente A','a.jpg'),
        ('${empresa}','${outro}','${pasta}','Cliente B','b.jpg'),
        ('${outraEmpresa}',null,null,'Outra empresa','outra.jpg');
      insert into itens_fotos(empresa_id,item_id,cliente_id,tipo,url,ordem) values
        ('${empresa}','${item}','${cliente}','galeria','a-item.jpg',0),
        ('${empresa}','${item}','${outro}','galeria','b-item.jpg',0);
    `);
    const helper = fs.readFileSync('supabase/migrations/20260914000300_catalogo_fotos_decorador.sql','utf8');
    await db.exec(helper.slice(helper.indexOf('create or replace function'),helper.indexOf('revoke all')));
    await db.query('insert into acervo_fixture values($1,$2::jsonb)',[empresa,JSON.stringify([{id:item,itens_modelos_3d:[{url:'modelo.glb'}],itens_fotos:[{tipo:'galeria',url:'publica-item.jpg'},{tipo:'detalhe',url:'detalhe.jpg'}]}])]);
    await db.exec(fs.readFileSync('supabase/migrations/20261214000300_site_exclusivos_inspiracoes.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261214000400_site_foto_perfil.sql','utf8'));
    await db.query('update clientes_empresas set catalogo_logo_url=$1 where id=$2',['https://fixture/cliente-a.jpg',cliente]);
    await db.query('update clientes_empresas set site_exclusivo=true where id=any($1::uuid[])',[[cliente,outro]]);
    const rpc = async (fn,token) => (await db.query(`select ${fn}($1) as resultado`,[token])).rows[0].resultado;
    assert.equal((await rpc('site_quem','Conta comum')).exclusivo,false);
    assert.equal((await rpc('site_quem','Cliente A')).modulo3d,true);
    assert.equal((await rpc('site_quem','Cliente A')).foto_url,'https://fixture/cliente-a.jpg');
    assert.equal((await rpc('site_quem','Cliente B')).foto_url,null);
    assert.equal(await rpc('site_quem','inexistente'),null);
    await assert.rejects(rpc('site_exigir_exclusivo','Conta comum'),/liberado/);
    await assert.rejects(rpc('lounge_formatos_listar','Conta comum'),/liberado/);
    assert.deepEqual(await rpc('lounge_formatos_listar','Cliente A'),[]);
    const privado = await rpc('site_acervo','Cliente A');
    assert.equal(privado.itens[0].itens_modelos_3d[0].url,'modelo.glb');
    assert.deepEqual(privado.itens[0].itens_fotos.map(f=>f.url),['detalhe.jpg','a-item.jpg']);
    const publico = await rpc('site_acervo',null), normal = await rpc('site_acervo','Conta comum');
    for (const dados of [publico,normal]) {
      assert.equal('itens_modelos_3d' in dados.itens[0],false);
      assert.deepEqual(dados.itens[0].itens_fotos.map(f=>f.url),['publica-item.jpg','detalhe.jpg']);
    }
    for (const token of [null,'Conta comum']) assert.deepEqual((await rpc('site_inspiracoes',token)).fotos.map(f=>f.url),['publica.jpg']);
    assert.deepEqual(new Set((await rpc('site_inspiracoes','Cliente A')).fotos.map(f=>f.url)),new Set(['publica.jpg','a.jpg']));
    assert.deepEqual(new Set((await rpc('biblioteca_carregar','Cliente B')).fotos.map(f=>f.url)),new Set(['publica.jpg','b.jpg']));
    await assert.rejects(db.query('select site_acervo($1,$2)',['Cliente A',outraEmpresa]),/outro site/);
    await assert.rejects(rpc('site_acervo','expirado'),/expirada/);
    await db.query('update clientes_empresas set site_exclusivo=false where id=$1',[cliente]);
    await assert.rejects(rpc('site_exigir_exclusivo','Cliente A'),/liberado/);
    assert.equal('itens_modelos_3d' in (await rpc('site_acervo','Cliente A')).itens[0],false);
    assert.deepEqual((await rpc('site_inspiracoes','Cliente A')).fotos.map(f=>f.url),['publica.jpg']);
    await db.query('update catalogo_acessos set ativo=false where cliente_id=$1',[outro]);
    assert.equal(await rpc('site_quem','Cliente B'),null);
  } finally { await db.close(); }
});
