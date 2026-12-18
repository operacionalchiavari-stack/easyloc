// PostgreSQL real: três conexões independentes, schema temporário, nenhum dado
// de negócio da empresa é criado. Executar com RESERVA_TEST_POSTGRES=1.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process'),{Client}=require('pg');
const migration='supabase/migrations/20261216000500_reserva_concorrencia_obrigatoria.sql';

test('reservas concorrentes, remarcação, acesso direto, kits e rollback no PostgreSQL',
 {skip:process.env.RESERVA_TEST_POSTGRES!=='1',timeout:180000},async()=>{
 const raw=execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','db','dump','--linked','--dry-run'],
  {encoding:'utf8',stdio:['ignore','pipe','pipe'],windowsHide:true,timeout:45000});
 const env={};for(const m of raw.matchAll(/^export (PG\w+)="([^"\r\n]*)"/gm))env[m[1]]=m[2];
 assert.ok(env.PGHOST&&env.PGPASSWORD,'Conexão temporária indisponível');
 const config={host:env.PGHOST,port:Number(env.PGPORT),user:env.PGUSER,password:env.PGPASSWORD,database:env.PGDATABASE,
  ssl:{rejectUnauthorized:true,ca:fs.readFileSync('Scripts/supabase-root.crt','utf8')},connectionTimeoutMillis:20000};
 const schema='reserva_test_'+crypto.randomBytes(6).toString('hex'),clients=[];
 const rewrite=s=>s.replaceAll('public.',schema+'.').replace(/search_path\s*=\s*public/gi,'search_path='+schema)
  .replace(/SET search_path TO 'public'/gi,"SET search_path TO '"+schema+"'");
 const connect=async()=>{const c=new Client(config);clients.push(c);await c.connect();await c.query('set role postgres');
  await c.query(`set search_path=${schema},public; set statement_timeout='15s'; set lock_timeout='10s'`);return c;};
 let admin;
 try{
  admin=await connect();await admin.query(`create schema ${schema}`);
  for(const t of ['itens','kit_itens','separacoes_pedidos','separacoes_itens','separacoes_etiquetas','pedido_cronograma_pendencias']){
   await admin.query(`create table ${schema}.${t} (like public.${t})`);
   const cols=(await admin.query('select column_name from information_schema.columns where table_schema=$1 and table_name=$2',[schema,t])).rows;
   for(const {column_name:c} of cols)await admin.query(`alter table ${schema}.${t} alter column "${c}" drop not null`);
  }
  await admin.query(`alter table separacoes_pedidos add primary key(id);
   alter table pedido_cronograma_pendencias add primary key(pedido_id);
   alter table separacoes_itens alter column id set default gen_random_uuid();
   alter table separacoes_itens alter column quantidade_separada set default 0;
   alter table separacoes_itens alter column created_at set default now();
   create function eh_membro_empresa(uuid) returns boolean language sql as $$select true$$;
   create function funcionario_pode(uuid,uuid,text) returns boolean language sql as $$select true$$;
   create function acervo_item_bloqueado(uuid,uuid) returns boolean language sql as $$select false$$;
   create function pedido_sublocado_qtd(uuid,uuid) returns numeric language sql as $$select 0::numeric$$;
   create function operacao_bloqueios_calc(uuid,date) returns table(item_id uuid,quantidade numeric) language sql as $$select null::uuid,0::numeric where false$$;
   create function reserva_periodo(uuid,date,date) returns table(inicio date,fim date) language sql as $$select $2,greatest($2,$3)$$;`);
  // Usa a função de salvamento completa versionada, não uma imitação do salvar.
  const source=fs.readFileSync('supabase/migrations/20261029001900_pedido_extra.sql','utf8');
  const start=source.indexOf('CREATE OR REPLACE FUNCTION public.pedido_salvar_integrado_base_fluxo(');
  await admin.query(rewrite(source.slice(start,source.indexOf('create or replace function public.pedido_extra_acompanhar_principal',start))));
  const period=fs.readFileSync('supabase/migrations/20261102000200_parametros_periodo_reserva.sql','utf8');
  const lc=period.indexOf('CREATE OR REPLACE FUNCTION public.operacao_livre_calc');
  await admin.query(rewrite(period.slice(lc,period.indexOf('CREATE OR REPLACE FUNCTION public.pedido_estoque_detalhes',lc))));
  await admin.query(rewrite(fs.readFileSync('supabase/migrations/20261107000800_reserva_mensagem_simples.sql','utf8')));
  await admin.query(rewrite(fs.readFileSync(migration,'utf8')));
  const empresa=crypto.randomUUID(),item=crypto.randomUUID(),kit=crypto.randomUUID();
  await admin.query('insert into itens(id,empresa_id,tipo,produto,descricao_total,estoque_total,estoque_manutencao) values($1,$2,\'Item\',\'Mesa\',\'Mesa\',1,0),($3,$2,\'Kit\',\'Kit\',\'Kit\',0,0)',[item,empresa,kit]);
  await admin.query('insert into kit_itens(empresa_id,kit_id,item_id,quantidade) values($1,$2,$3,1)',[empresa,kit,item]);
  const a=await connect(),b=await connect(),c=await connect();
  const payload=(date,status='aprovado')=>({empresa_id:empresa,numero_pedido:crypto.randomUUID(),cliente_nome:'Cliente de teste',local_nome:'Local de teste',
   data_evento:date,data_entrega:date,data_coleta:date,status_comercial:status,pre_reserva_ate:'2099-12-31',observacoes:{}});
  const lines=(id=item,q=1)=>[{item_id:id,quantidade_solicitada:q}];
  const save=async(db,date,id=item)=> (await db.query('select pedido_salvar_integrado_base_fluxo(null,$1,$2,null) r',[payload(date),JSON.stringify(lines(id))])).rows[0].r;
  const edit=async(db,p,date,status='aprovado')=>db.query('select pedido_salvar_integrado_base_fluxo($1,$2,$3,$4)',[p.id,payload(date,status),JSON.stringify(lines()),p.revisao]);
  // A mantém a transação aberta. B e C precisam esperar antes de verificar o saldo.
  await a.query('begin');const winner=await save(a,'2090-01-10');
  const attempts=[save(b,'2090-01-10'),save(c,'2090-01-10')].map(p=>p.then(value=>({ok:true,value}),error=>({ok:false,error})));
  const pids=[b.processID,c.processID];let waiting=false;
  for(let i=0;i<30;i++){
   const r=await admin.query("select count(*)::int n from pg_stat_activity where pid=any($1::int[]) and wait_event='advisory'",[pids]);
   if(r.rows[0].n===2){waiting=true;break;}
   await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.ok(waiting,'As duas conexões precisam esperar a reserva em andamento');
  await a.query('commit');const result=await Promise.all(attempts);
  assert.ok(result.every(r=>!r.ok&&/Não há/.test(r.error.message)),JSON.stringify(result));
  assert.equal((await admin.query("select count(*)::int n from separacoes_pedidos where data_entrega='2090-01-10'")).rows[0].n,1);
  // Com duas peças, duas de três tentativas cabem, nunca três.
  await admin.query('update itens set estoque_total=2 where id=$1',[item]);
  const race=await Promise.allSettled([save(a,'2090-02-10'),save(b,'2090-02-10'),save(c,'2090-02-10')]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,2);
  assert.equal(race.filter(r=>r.status==='rejected').length,1);
  await admin.query('update itens set estoque_total=1 where id=$1',[item]);
  const other=await save(a,'2090-01-11');
  await assert.rejects(edit(b,other,'2090-01-10'),/Não há/);
  assert.equal((await admin.query('select data_entrega::text d from separacoes_pedidos where id=$1',[other.id])).rows[0].d,'2090-01-11');
  // Bypass da RPC e da flag usada internamente também precisa falhar no COMMIT.
  await b.query('begin');await b.query("set local app.pedido_salvar='sim'");
  await b.query("update separacoes_pedidos set data_entrega='2090-01-10',data_coleta='2090-01-10',data_evento='2090-01-10' where id=$1",[other.id]);
  await assert.rejects(b.query('commit'),/Não há/);await b.query('rollback');
  await b.query('begin');await b.query('update separacoes_itens set quantidade_solicitada=2 where separacao_pedido_id=$1',[winner.id]);
  await assert.rejects(b.query('commit'),/Não há/);await b.query('rollback');
  await assert.rejects(save(b,'2090-01-10',kit),/Não há/);
  // Orçamento não promete estoque; virar reserva faz a conferência obrigatória.
  const budget=(await b.query('select pedido_salvar_integrado_base_fluxo(null,$1,$2,null) r',[payload('2090-01-10','orcamento'),JSON.stringify(lines())])).rows[0].r;
  await assert.rejects(edit(b,budget,'2090-01-10','pre_reserva'),/Não há/);
  // Rollback do primeiro libera a trava e permite ao segundo concluir.
  await a.query('begin');await save(a,'2090-03-10');const afterRollback=save(b,'2090-03-10');
  await a.query('rollback');assert.ok((await afterRollback).id);
  await a.query('begin isolation level repeatable read');
  await assert.rejects(save(a,'2090-04-10'),/READ COMMITTED/);await a.query('rollback');
  // Cancelar devolve a capacidade; a última peça pode ser reservada de novo.
  await admin.query("update separacoes_pedidos set status='cancelado' where id=$1",[winner.id]);
  assert.ok((await save(c,'2090-01-10')).id);
  console.log('OK: espera real da trava; 1/3 e 2/3 vencedores; datas sem alterar itens; bypass direto; quantidades; kits; pré-reserva; rollback; isolamento; cancelamento.');
 }finally{
  for(const db of clients)try{await db.query('rollback');}catch{}
  if(admin)try{await admin.query(`drop schema if exists ${schema} cascade`);}catch(e){console.error('Falha ao remover schema de teste:',e.message);throw e;}
  await Promise.all(clients.map(db=>db.end().catch(()=>{})));
 }
});
