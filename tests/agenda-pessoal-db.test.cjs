const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
const {PGlite}=require('@electric-sql/pglite');
test('agenda pessoal restringe leitura e escrita ao proprietário e à empresa',async()=>{
 const db=new PGlite();try{
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create table empresas(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select current_setting('teste.uid')::uuid$$;create function eh_membro_empresa(uuid) returns boolean language sql stable as $$select $1=current_setting('teste.empresa')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;
  insert into auth.users values('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');insert into empresas values('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002');`);
  await db.exec(fs.readFileSync('supabase/migrations/20261219000200_agenda_pessoal.sql','utf8'));
  await db.exec(`set teste.uid='00000000-0000-0000-0000-000000000001';set teste.empresa='10000000-0000-0000-0000-000000000001';set role authenticated;
   insert into agenda_pessoal(empresa_id,titulo,data) values('10000000-0000-0000-0000-000000000001','Meu compromisso','2026-12-19');`);
  assert.equal((await db.query('select * from agenda_pessoal')).rows.length,1);
  await assert.rejects(db.exec(`insert into agenda_pessoal(empresa_id,usuario_id,titulo,data) values('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','Outro','2026-12-19')`),/row-level security/);
  await assert.rejects(db.exec(`insert into agenda_pessoal(empresa_id,titulo,data) values('10000000-0000-0000-0000-000000000002','Outra empresa','2026-12-19')`),/row-level security/);
  await db.exec(`set teste.uid='00000000-0000-0000-0000-000000000002'`);assert.equal((await db.query('select * from agenda_pessoal')).rows.length,0);
  assert.equal((await db.query("update agenda_pessoal set titulo='Alterado' returning id")).rows.length,0);assert.equal((await db.query('delete from agenda_pessoal returning id')).rows.length,0);
  await db.exec(`set teste.uid='00000000-0000-0000-0000-000000000001'`);assert.equal((await db.query('select titulo from agenda_pessoal')).rows[0].titulo,'Meu compromisso');
 }finally{await db.close();}
});
