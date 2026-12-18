const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{PGlite}=require('@electric-sql/pglite');
const id=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
test('Helena: confirmação grava pedido + print atomicamente, sem duplicar, com empresa, permissão e revisão verificadas',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create function auth.uid()returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
 create function seguranca_2fa_ok()returns boolean language sql stable as $$select current_setting('test.twofa',true) is distinct from 'off'$$;
 create function eh_membro_empresa(uuid)returns boolean language sql stable as $$select $1='${id(1)}'$$;
 create function funcionario_pode(uuid,uuid,text)returns boolean language sql stable as $$select $1='${id(1)}' and ($2='${id(10)}' or $3 like '%.visualizar')$$;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text,metadata jsonb);alter table storage.objects enable row level security;
 grant usage on schema storage,auth to authenticated;grant select,insert,delete on storage.objects to authenticated;
 create table separacoes_pedidos(id uuid primary key default gen_random_uuid(),empresa_id uuid,numero_pedido text,cliente_nome text,observacoes jsonb,revisao bigint default 0);
 create table comercial_historico(id uuid primary key,empresa_id uuid,pedido_id uuid,pedido_numero text,cliente_nome text,autor text,autor_id uuid,autor_tipo text,tipo text,descricao text,detalhe jsonb);
 create function comercial_hist_autor(uuid,out autor text,out autor_id uuid,out autor_tipo text)language sql as $$select 'Ana',auth.uid(),'equipe'$$;
 create function pedido_salvar_integrado(p_id uuid,p_pedido jsonb,p_itens jsonb,p_revisao bigint)returns jsonb language plpgsql as $$
 declare r bigint;v uuid:=p_id;begin
 if v is null then insert into separacoes_pedidos(empresa_id,numero_pedido,cliente_nome,observacoes)values((p_pedido->>'empresa_id')::uuid,'124','Cliente',p_pedido->'observacoes')returning id into v;
 else select revisao into r from separacoes_pedidos where id=v for update;if r is distinct from p_revisao then raise exception 'Pedido alterado em outro aparelho';end if;
 update separacoes_pedidos set observacoes=p_pedido->'observacoes',revisao=revisao+1 where id=v;end if;
 return(select jsonb_build_object('id',id,'revisao',revisao)from separacoes_pedidos where id=v);end $$;
 create function falhar_hist()returns trigger language plpgsql as $$begin if current_setting('test.falhar',true)='sim' then raise exception 'Falha no arquivo';end if;return new;end $$;
 create trigger falha before insert on comercial_historico for each row execute function falhar_hist();
 insert into separacoes_pedidos values('${id(30)}','${id(1)}','123','Cliente','{}',0);
 select set_config('test.uid','${id(10)}',false);`);
 await db.exec(fs.readFileSync('supabase/migrations/20261215000300_helena_pedido_revisao.sql','utf8'));
 const path=`${id(1)}/${id(10)}/print.png`,img={bucket:'pedido-helena',path,nome:'Print original.png'};
 await db.query("insert into storage.objects values('pedido-helena',$1,$2)",[path,{mimetype:'image/png',size:5000}]);
 const pp={empresa_id:id(1),observacoes:{projeto_comercial:{dados:{ambientes:[{nome:'Lounge',itens:[{item_id:'i1',quantidade:5}]}]}}}};
 const evidencia={id:id(50),imagens:[img],resumo:'Sofá · Lounge: 3 → 5'};
 const save=(p=id(30),ev=evidencia,rev=0,pedido=pp)=>db.query('select pedido_salvar_revisao_helena($1,$2,$3,$4,$5) r',[p,pedido,[],rev,ev]);
 await db.exec('set role authenticated');
 await db.exec("select set_config('test.falhar','sim',false)");await assert.rejects(save(),/Falha no arquivo/);
 await db.exec('reset role');assert.equal((await db.query('select revisao from separacoes_pedidos')).rows[0].revisao,0);assert.equal((await db.query('select count(*)::int n from comercial_historico')).rows[0].n,0);
 await db.exec("set role authenticated;select set_config('test.falhar','nao',false)");
 const saved=(await save()).rows[0].r;assert.deepEqual((await save()).rows[0].r,saved,'repetir após perda de conexão não reaplica');
 assert.equal((await db.query('delete from storage.objects returning name')).rows.length,0,'print arquivado não pode ser removido');
 await assert.rejects(save(id(30),{...evidencia,id:id(51)},0),/outro aparelho/);
 await assert.rejects(save(id(30),{...evidencia,id:id(51),imagens:[{...img,path:`${id(1)}/${id(11)}/print.png`}]},1),/inválida/);
 await assert.rejects(save(id(30),{...evidencia,id:id(51)},1,{...pp,empresa_id:id(2)}),/permissão/);
 await db.exec(`select set_config('test.uid','${id(11)}',false)`);await assert.rejects(save(),/permissão/);
 assert.equal((await db.query('select count(*)::int n from storage.objects')).rows[0].n,1,'equipe autorizada consulta evidência aprovada');
 await db.exec(`select set_config('test.uid','${id(10)}',false);select set_config('test.twofa','off',false)`);await assert.rejects(save(),/permissão/);
 await db.exec("select set_config('test.twofa','on',false)");
 const novo=(await save(null,{...evidencia,id:id(52)},null)).rows[0].r;assert.ok(novo.id);assert.notEqual(novo.id,id(30));
 await db.exec('reset role');const hs=(await db.query('select * from comercial_historico')).rows;assert.equal(hs.length,2);assert.deepEqual(hs[0].detalhe.imagens,[img]);assert.equal(hs[0].autor_id,id(10));
 }finally{await db.close();}
});
