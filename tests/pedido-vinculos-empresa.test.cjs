const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{PGlite}=require('@electric-sql/pglite');
test('pedido recusa cliente/local de outra empresa inclusive dentro de RPC privilegiada',async()=>{
 const db=new PGlite(),emp='10000000-0000-0000-0000-000000000001',outra='10000000-0000-0000-0000-000000000002',c='20000000-0000-0000-0000-000000000001',c2='20000000-0000-0000-0000-000000000002',l='30000000-0000-0000-0000-000000000001',l2='30000000-0000-0000-0000-000000000002';
 try{
  await db.exec(`create role anon;create role authenticated;
   create table clientes_empresas(id uuid primary key,empresa_id uuid not null);
   create table locais_empresas(id uuid primary key,empresa_id uuid not null);
   create table separacoes_pedidos(id int generated always as identity,empresa_id uuid,cliente_id uuid,local_id uuid,status text);
   insert into clientes_empresas values('${c}','${emp}'),('${c2}','${outra}');
   insert into locais_empresas values('${l}','${emp}'),('${l2}','${outra}');
   create function gravar_teste(uuid,uuid,uuid) returns void language sql security definer set search_path=public as $$insert into separacoes_pedidos(empresa_id,cliente_id,local_id) values($1,$2,$3)$$;
   grant usage on schema public to authenticated;grant execute on function gravar_teste(uuid,uuid,uuid) to authenticated;`);
  const migration=fs.readFileSync('supabase/migrations/20261130000200_pedido_vinculos_empresa.sql','utf8');
  await db.exec(migration);await db.exec(migration); // reaplicacao segura
  await db.exec('set role authenticated');
  await db.query('select gravar_teste($1,$2,$3)',[emp,c,l]);
  await assert.rejects(db.query('select gravar_teste($1,$2,$3)',[emp,c2,l]),/cliente cadastrado nesta empresa/);
  await assert.rejects(db.query('select gravar_teste($1,$2,$3)',[emp,c,l2]),/local cadastrado nesta empresa/);
  await assert.rejects(db.query('select gravar_teste($1,$2,$3)',[emp,c,'30000000-0000-0000-0000-000000000099']),/local cadastrado nesta empresa/);
  await db.query('select gravar_teste($1,$2,$3)',[emp,null,null]); // preserva orcamentos legados
  await db.exec('reset role');
  await assert.rejects(db.query('update separacoes_pedidos set empresa_id=$1 where id=1',[outra]),/cliente cadastrado nesta empresa/);
  await assert.rejects(db.query('update separacoes_pedidos set local_id=$1 where id=1',[l2]),/local cadastrado nesta empresa/);
  await db.exec("update separacoes_pedidos set status='orcamento' where id=1");
  const rows=(await db.query('select * from separacoes_pedidos order by id')).rows;
  assert.equal(rows.length,2);assert.equal(rows[0].empresa_id,emp);assert.equal(rows[0].local_id,l);assert.equal(rows[0].status,'orcamento');
 }finally{await db.close();}
});
