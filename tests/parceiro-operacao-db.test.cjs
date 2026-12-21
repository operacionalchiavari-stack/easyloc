const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const db=new PGlite();
const uid=(n)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const emp=uid(1),forn=uid(2),other=uid(3),it=uid(4),itOther=uid(5),pedido=uid(6),conta=uid(7);
async function query(sql,args=[]){return (await db.query(sql,args)).rows;}
async function call(fn,args){const ks=Object.keys(args);return (await query(`select ${fn}(${ks.map((k,i)=>`${k}=>$${i+1}`).join(',')}) as d`,Object.values(args)))[0].d;}
before(async()=>{
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema extensions;
 create function auth.jwt() returns jsonb language sql as $$select '{"email":"Equipe"}'::jsonb$$;
 create function auth.uid() returns uuid language sql as $$select '${uid(99)}'::uuid$$;
 create function extensions.crypt(text,text) returns text language sql as $$select $1||$2$$;
 create function extensions.gen_salt(text) returns text language sql as $$select 'salt'$$;
 create function app_hash(text) returns text language sql as $$select $1$$;
 create function app_novo_token() returns text language sql as $$select gen_random_uuid()::text$$;
 create function eh_membro_empresa(uuid) returns boolean language sql as $$select current_setting('test.member',true)='on'$$;
 create function operacao_pode(uuid,text) returns boolean language sql as $$select current_setting('test.member',true)='on'$$;
 create function fin_pode(uuid,text) returns boolean language sql as $$select current_setting('test.member',true)='on'$$;
 create table empresas(id uuid primary key);
 create table fornecedores(id uuid primary key,empresa_id uuid,portal_ativo boolean default true,terceirizacao boolean default true,portal_login text,parceiro_chave uuid default gen_random_uuid());
 create table terceirizacao_itens(id uuid primary key default gen_random_uuid(),empresa_id uuid,fornecedor_id uuid,produto text,nome_fornecedor text,foto_url text,foto_path text,quantidade int default 10,qtd_manutencao int default 0,ativo boolean default true,custo numeric default 10,largura numeric,altura numeric,profundidade numeric,atualizado_em timestamptz);
 create table separacoes_pedidos(id uuid primary key,empresa_id uuid,data_entrega date,data_evento date,data_coleta date,status_comercial text,observacoes jsonb);
 create table parceiro_reservas(id uuid primary key default gen_random_uuid(),empresa_id uuid,fornecedor_id uuid,pedido_id uuid,item_id uuid,quantidade int,situacao text default 'aguardando' constraint parceiro_reservas_situacao_check check(situacao in ('aguardando','confirmado','recusado')),motivo text,respondido_em timestamptz,atualizado_em timestamptz default now(),unique(pedido_id,item_id));
 create table parceiro_estoque_mov(id uuid primary key default gen_random_uuid(),empresa_id uuid,fornecedor_id uuid,item_id uuid,tipo text,quantidade int,motivo text,por_nome text,criado_em timestamptz default now());
 create table parceiro_avarias(id uuid primary key,pedido_id uuid,item_id uuid);
 create table fin_pagar(id uuid primary key,empresa_id uuid,fornecedor_id uuid,valor numeric,competencia date,aguardando_fechamento boolean,status text);
 create table fin_baixas(id uuid primary key default gen_random_uuid(),empresa_id uuid,pagar_id uuid,data date,valor numeric,forma text,estornado_em timestamptz);
 create table fin_fechamentos(id uuid primary key default gen_random_uuid(),empresa_id uuid,fornecedor_id uuid,referencia text,status text default 'em_conferencia',periodo_ini date,periodo_fim date,valor_cobrado numeric,nf_numero text,nf_arquivo_nome text,nf_arquivo_url text,created_at timestamptz default now());
 create table fin_fechamento_linhas(id uuid primary key default gen_random_uuid(),empresa_id uuid,fechamento_id uuid,data date,descricao text,valor numeric,titulo_id uuid,situacao text);
 create table fin_fechamento_parcelas(id uuid primary key,fechamento_id uuid,numero int,vencimento date,valor numeric);
 create table app_sessoes(id uuid primary key default gen_random_uuid(),token_hash text,tipo text,empresa_id uuid,fornecedor_id uuid,nome text,perfil text,expira_em timestamptz);
 create function app_sessao(text,text) returns app_sessoes language plpgsql as $$declare s app_sessoes;begin select * into s from app_sessoes where token_hash=$1 and tipo=$2 and expira_em>now();if s.id is null then raise exception 'SESSAO_EXPIRADA';end if;return s;end$$;
 create function parceiro_sessao_(text) returns app_sessoes language sql as $$select app_sessao($1,'parceiro')$$;
 create function parceiro_login(text,text) returns jsonb language sql as $$select '{}'::jsonb$$;
 create function parceiro_estoque(p_token text,p_item uuid,p_tipo text,p_quantidade int,p_motivo text,p_por text) returns jsonb language plpgsql as $$declare s app_sessoes := parceiro_sessao_(p_token);begin update terceirizacao_itens set qtd_manutencao=qtd_manutencao+case when p_tipo='volta' then -p_quantidade else p_quantidade end where id=p_item;return '{}';end$$;
 create function parceiro_avaria(p_token text) returns void language plpgsql as $$declare s app_sessoes := parceiro_sessao_(p_token);begin null;end$$;
 create function parceiro_cobranca(p_token text) returns void language plpgsql as $$declare s app_sessoes := parceiro_sessao_(p_token);begin null;end$$;
 create function parceiro_linhas_pedidos(p_empresa uuid,p_fornecedor uuid) returns table(pedido_id uuid,item_id uuid,quantidade int) language sql as $$select p.id,(t->>'terceirizado_id')::uuid,sum((t->>'quantidade')::int)::int from separacoes_pedidos p cross join lateral jsonb_array_elements(p.observacoes->'projeto_comercial'->'dados'->'terceirizados') t where p.empresa_id=p_empresa and t->>'fornecedor_id'=p_fornecedor::text group by 1,2$$;
 create function parceiro_painel(p_token text) returns jsonb language plpgsql as $$declare s app_sessoes:=parceiro_sessao_(p_token);begin perform parceiro_reservas_sync(s.empresa_id,s.fornecedor_id);return jsonb_build_object('pedidos','[{"numero":47}]'::jsonb,'avarias','[]'::jsonb,'itens',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'custo',custo)),'[]') from terceirizacao_itens where fornecedor_id=s.fornecedor_id),'pagamentos',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'origem','sublocacao','descricao','Pedido CLIENTE','documento','Pedido 1','valor',valor,'itens_fechamento',jsonb_build_array(jsonb_build_object('nome','Cadeira','quantidade',5,'custo',10,'total',50)))),'[]') from fin_pagar where fornecedor_id=s.fornecedor_id));end$$;
 create function fin_fechamento_criar(p_empresa uuid,p_fornecedor uuid,p_referencia text,p_ini date,p_fim date) returns uuid language plpgsql as $$declare v uuid;begin insert into fin_fechamentos(empresa_id,fornecedor_id,referencia,periodo_ini,periodo_fim) values(p_empresa,p_fornecedor,p_referencia,p_ini,p_fim) returning id into v;return v;end$$;
 insert into empresas values('${emp}');insert into fornecedores(id,empresa_id,portal_login) values('${forn}','${emp}','principal'),('${other}','${emp}','outro');
 insert into terceirizacao_itens(id,empresa_id,fornecedor_id,produto) values('${it}','${emp}','${forn}','Cadeira'),('${itOther}','${emp}','${other}','Mesa');
 insert into app_sessoes(token_hash,tipo,empresa_id,fornecedor_id,nome,perfil,expira_em) values('token-a','parceiro','${emp}','${forn}','Dona Vimoso','PARCEIRO',now()+interval '1 day'),('token-b','parceiro','${emp}','${other}','Outro','PARCEIRO',now()+interval '1 day');
 insert into separacoes_pedidos values('${pedido}','${emp}',current_date+5,current_date+5,current_date+6,'aprovado',jsonb_build_object('projeto_comercial',jsonb_build_object('dados',jsonb_build_object('terceirizados',jsonb_build_array(jsonb_build_object('terceirizado_id','${it}','fornecedor_id','${forn}','quantidade',5,'custo',10))))));
 insert into fin_pagar values('${conta}','${emp}','${forn}',50,current_date,true,'aberto');
 alter table separacoes_pedidos add column data_evento_fim date;
 alter table fin_pagar add column fechamento_id uuid,add column aberto numeric default 0;
 `);
 await db.exec(fs.readFileSync('supabase/migrations/20261220001000_parceiro_operacao_integrada.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261220001100_parceiro_numero_pedido.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261220001200_parceiro_reserva_separado.sql','utf8'));
 await db.exec("alter table parceiro_avarias add column empresa_id uuid,add column fornecedor_id uuid,add column criado_em timestamptz default now(),add column quantidade integer,add column descricao text,add column fotos jsonb,add column situacao text,add column resposta text");
 await db.exec(fs.readFileSync('supabase/migrations/20261220001300_parceiro_logistica_editavel.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261220001400_parceiro_historico_completo.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261220001500_parceiro_historico_abas.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261220001600_parceiro_avaria_quantidade.sql','utf8'));
});
after(()=>db.close());
let rid;
test('creates a private reference, confirms a partial quantity and isolates supplier',async()=>{
 const d=await call('parceiro_painel',{p_token:'token-a'});rid=d.reservas_portal[0].id;
 assert(d.reservas_portal[0].referencia.startsWith('RV-'));assert.equal(d.pedidos[0].numero,47);assert(!JSON.stringify(d.pagamentos).includes('CLIENTE'));
 await call('parceiro_reserva_quantidade',{p_token:'token-a',p_reserva:rid,p_quantidade:3,p_motivo:'Tenho somente tres'});
 assert.equal((await query('select situacao from parceiro_reservas where id=$1',[rid]))[0].situacao,'parcial');
 await assert.rejects(call('parceiro_reserva_quantidade',{p_token:'token-b',p_reserva:rid,p_quantidade:2,p_motivo:'teste'}),/indispon/);
 await assert.rejects(call('parceiro_reserva_quantidade',{p_token:'token-a',p_reserva:rid,p_quantidade:8,p_motivo:'teste'}),/quantidade/);
});
test('separation saves actual quantity and validates limits and supplier scope',async()=>{
 await call('parceiro_reserva_separar',{p_token:'token-a',p_reserva:rid,p_quantidade:3});
 let d=await call('parceiro_painel',{p_token:'token-a'});
 assert.equal(d.reservas_portal[0].quantidade_separada,3);
 assert(d.registros_portal.some(r=>r.tipo==='separacao'&&r.dados.quantidade===3&&r.dados.anterior===0));
 for(const q of [-1,6,null]) await assert.rejects(call('parceiro_reserva_separar',{p_token:'token-a',p_reserva:rid,p_quantidade:q}),/quantidade/);
 await assert.rejects(call('parceiro_reserva_separar',{p_token:'token-b',p_reserva:rid,p_quantidade:1}),/indispon/);
 await call('parceiro_reserva_separar',{p_token:'token-a',p_reserva:rid,p_quantidade:0});
 d=await call('parceiro_painel',{p_token:'token-a'});assert.equal(d.reservas_portal[0].quantidade_separada,0);
});
test('availability counts daily peak and external blocks without overbooking',async()=>{
 const d=(await query('select current_date::text as d'))[0].d;
 let a=await call('parceiro_disponibilidade',{p_token:'token-a',p_inicio:d,p_fim:d});assert.equal(a[0].livre,10);
 await call('parceiro_portal_registrar',{p_token:'token-a',p_tipo:'bloqueio',p_dados:{item_id:it,inicio:d,fim:d,quantidade:4,descricao:'Outro evento'}});
 a=await call('parceiro_disponibilidade',{p_token:'token-a',p_inicio:d,p_fim:d});assert.equal(a[0].livre,6);
 await assert.rejects(call('parceiro_portal_registrar',{p_token:'token-a',p_tipo:'bloqueio',p_dados:{item_id:it,inicio:d,fim:d,quantidade:7}}),/dispon/);
 await assert.rejects(call('parceiro_portal_registrar',{p_token:'token-a',p_tipo:'bloqueio',p_dados:{item_id:itOther,inicio:d,fim:d,quantidade:1}}),/inválido/);
});
test('withdrawal and return enforce confirmed quantity and outstanding balance',async()=>{
 const reg=(tipo,q)=>call('parceiro_portal_registrar',{p_token:'token-a',p_tipo:tipo,p_dados:{reserva_id:rid,quantidade:q}});
 await reg('retirada',2);await assert.rejects(reg('retirada',2),/ultrapassa/);
 await reg('devolucao',1);await assert.rejects(reg('devolucao',2),/ultrapassa/);
});
test('editable logistics saves totals, corrections, stale writes and supplier limits',async()=>{
 const save=(tipo,q,anterior,token='token-a')=>call('parceiro_reserva_logistica_atualizar',{p_token:token,p_reserva:rid,p_tipo:tipo,p_quantidade:q,p_anterior:anterior});
 await save('separacao',3,0);
 let d=await save('retirada',4,2);assert.equal(d.pendente,3);
 d=await save('retirada',3,4);assert.equal(d.retirado,3);assert.equal(d.pendente,2);
 d=await save('devolucao',2,1);assert.equal(d.pendente,1);
 await assert.rejects(save('retirada',0,3),/devolvida/);
 await assert.rejects(save('devolucao',4,2),/devolvida/);
 await assert.rejects(save('retirada',4,2),/outro acesso/);
 await assert.rejects(save('retirada',4,3,'token-b'),/indispon/);
 for(const q of [-1,6,null])await assert.rejects(save('retirada',q,3),/quantidade/);
});
test('damage quantity persists, corrects, validates scope and appears in history',async()=>{
 const save=(q,previous,token='token-a')=>call('parceiro_reserva_logistica_atualizar',{p_token:token,p_reserva:rid,p_tipo:'avaria',p_quantidade:q,p_anterior:previous});
 let result=await save(2,0);assert.equal(result.avaria,2);assert.equal(result.pendente,1);
 const panel=await call('parceiro_painel',{p_token:'token-a'});assert.equal(panel.reservas_portal[0].quantidade_avariada,2);
 result=await save(1,2);assert.equal(result.avaria,1);
 await assert.rejects(save(3,0),/outro acesso/);
 await assert.rejects(save(1,1,'token-b'),/indispon/);
 for(const q of [-1,6,null])await assert.rejects(save(q,1),/quantidade/);
 const history=await call('parceiro_historico_completo',{p_token:'token-a',p_item:it,p_grupo:'avarias'});
 assert.equal(history.total,2);assert(history.registros.every(r=>r.tipo==='avaria_quantidade'));
});
test('changes and cancellations remain visible and preserve agreed price',async()=>{
 await query('update terceirizacao_itens set custo=99 where id=$1',[it]);
 let d=await call('parceiro_painel',{p_token:'token-a'});assert.equal(d.reservas_portal[0].custo_acordado,10);
 await query('update separacoes_pedidos set data_evento=data_evento+1 where id=$1',[pedido]);
 d=await call('parceiro_painel',{p_token:'token-a'});assert(d.registros_portal.some(r=>r.tipo==='alteracao'));assert.equal(d.reservas_portal[0].situacao,'aguardando');
 await query("update separacoes_pedidos set status_comercial='cancelado' where id=$1",[pedido]);
 d=await call('parceiro_painel',{p_token:'token-a'});assert(d.reservas_portal[0].cancelada);assert(d.registros_portal.some(r=>r.tipo==='cancelamento'));
});
test('requests closure using authoritative totals and prevents duplicate periods',async()=>{
 const d=(await query('select current_date::text as d'))[0].d;
 const id=await call('parceiro_portal_registrar',{p_token:'token-a',p_tipo:'fechamento',p_dados:{inicio:d,fim:d,total:1}});
 const r=(await query('select * from parceiro_portal_registros where id=$1',[id]))[0];assert.equal(r.dados.total,50);
 await assert.rejects(call('parceiro_portal_registrar',{p_token:'token-a',p_tipo:'fechamento',p_dados:{inicio:d,fim:d}}),/Já existe/);
 await assert.rejects(call('sublocacao_portal_decidir',{p_empresa:emp,p_id:id,p_acao:'aprovada',p_resposta:'Conferido'}),/permissão|encontrado/);
 await db.exec("set test.member='on'");
 await call('sublocacao_portal_decidir',{p_empresa:emp,p_id:id,p_acao:'aprovada',p_resposta:'Conferido'});
 assert.equal((await query('select status from fin_fechamentos'))[0].status,'em_conferencia');
 assert.equal((await query('select count(*)::int as n from fin_fechamento_linhas'))[0].n,1);
 await db.exec("set test.member='off'");
});
test('secondary roles are enforced and never expose password hashes',async()=>{
 await call('parceiro_portal_usuario',{p_token:'token-a',p_dados:{nome:'Estoquista',login:'estoquista',senha:'senha-teste-1234',perfil:'estoque'}});
 const d=await call('parceiro_painel',{p_token:'token-a'});assert.equal(d.usuarios_portal.length,1);assert(!JSON.stringify(d.usuarios_portal).includes('senha_hash'));
 const u=d.usuarios_portal[0];await query("insert into app_sessoes(token_hash,tipo,empresa_id,fornecedor_id,nome,perfil,expira_em,parceiro_usuario_id) values('token-estoque','parceiro',$1,$2,'Estoque','estoque',now()+interval '1 day',$3)",[emp,forn,u.id]);
 await assert.rejects(call('parceiro_portal_registrar',{p_token:'token-estoque',p_tipo:'fechamento',p_dados:{}}),/não permite/);
 const limited=await call('parceiro_painel',{p_token:'token-estoque'});assert.equal(limited.pagamentos,undefined);assert.equal(limited.usuarios_portal.length,0);
 assert(!limited.registros_portal.some(r=>r.dados.financeiro===true));
 await call('parceiro_portal_usuario',{p_token:'token-a',p_dados:{id:u.id,ativo:false}});
 await assert.rejects(call('parceiro_painel',{p_token:'token-estoque'}),/EXPIRADA/);
});
test('item history is paginated and cannot read another supplier',async()=>{
 await query("insert into parceiro_estoque_mov(empresa_id,fornecedor_id,item_id,tipo,quantidade) select $1,$2,$3,'entrada',1 from generate_series(1,70)",[emp,forn,it]);
 const a=await call('parceiro_historico_item',{p_token:'token-a',p_item:it});assert.equal(a.total,70);assert.equal(a.registros.length,50);
 const b=await call('parceiro_historico_item',{p_token:'token-a',p_item:it,p_offset:50});assert.equal(b.registros.length,20);
 await assert.rejects(call('parceiro_historico_item',{p_token:'token-b',p_item:it}),/não encontrado/);
});
test('maintenance records expected return and resolves returned quantities',async()=>{
 const d=(await query('select current_date::text as d'))[0].d;
 const id=await call('parceiro_portal_registrar',{p_token:'token-a',p_tipo:'manutencao',p_dados:{item_id:it,quantidade:2,previsao:d,descricao:'Pintura'}});
 await call('parceiro_manutencao_retornar',{p_token:'token-a',p_item:it,p_quantidade:1});
 let r=(await query('select dados,situacao from parceiro_portal_registros where id=$1',[id]))[0];assert.equal(r.dados.retornada,1);assert.notEqual(r.situacao,'concluida');
 await call('parceiro_manutencao_retornar',{p_token:'token-a',p_item:it,p_quantidade:1});
 r=(await query('select situacao from parceiro_portal_registros where id=$1',[id]))[0];assert.equal(r.situacao,'concluida');
});
test('catalog requests apply only after team approval and preserve reservation prices',async()=>{
 const id=await call('parceiro_portal_registrar',{p_token:'token-a',p_tipo:'catalogo',p_dados:{item_id:it,nome:'Cadeira nova',valor:'25.50',largura:'0.5',descricao:'Novo cadastro'}});
 assert.equal((await query('select custo from terceirizacao_itens where id=$1',[it]))[0].custo,'99');
 await db.exec("set test.member='on'");
 await call('sublocacao_portal_decidir',{p_empresa:emp,p_id:id,p_acao:'aprovada',p_resposta:'Cadastro conferido'});
 assert.equal(Number((await query('select custo from terceirizacao_itens where id=$1',[it]))[0].custo),25.5);
 assert.equal(Number((await query('select custo_acordado from parceiro_reservas where id=$1',[rid]))[0].custo_acordado),10);
 await db.exec("set test.member='off'");
});
test('conversations and documents cannot cross supplier boundaries',async()=>{
 const id=await call('parceiro_portal_registrar',{p_token:'token-a',p_tipo:'mensagem',p_dados:{descricao:'Conferir uma informação'}});
 await assert.rejects(call('parceiro_portal_registrar',{p_token:'token-b',p_tipo:'mensagem',p_dados:{parent_id:id,descricao:'Ler conversa de outro'}}),/inválido/);
 await assert.rejects(call('parceiro_portal_registrar',{p_token:'token-a',p_tipo:'ocorrencia',p_dados:{categoria:'falta',descricao:'Teste',fotos:['outra-empresa/foto.jpg']}}),/inválido/);
 await db.exec("set test.member='on'");
 await call('sublocacao_portal_decidir',{p_empresa:emp,p_id:id,p_acao:'respondida',p_resposta:'Vamos conferir'});
 await db.exec("set test.member='off'");
 const d=await call('parceiro_painel',{p_token:'token-a'});assert(d.registros_portal.some(r=>r.parent_id===id&&r.lado==='equipe'));
});
test('receipts attach to the supplier payment and payment detail excludes bank information',async()=>{
 await query("insert into fin_baixas(empresa_id,pagar_id,data,valor,forma) values($1,$2,current_date,15,'PIX')",[emp,conta]);
 const list=await call('parceiro_pagamento_detalhe',{p_token:'token-a',p_titulo:conta});assert.equal(list.length,1);assert.deepEqual(Object.keys(list[0]).sort(),['data','forma','valor']);
 await assert.rejects(call('parceiro_pagamento_detalhe',{p_token:'token-b',p_titulo:conta}),/não encontrado/);
});
test('internal helpers and portal tables are not exposed to anonymous database access',async()=>{
 const r=(await query("select has_function_privilege('anon','parceiro_painel_base_v3(text)','execute') as base,has_table_privilege('anon','parceiro_portal_usuarios','select') as usuarios,has_table_privilege('authenticated','parceiro_portal_registros','insert') as escrita"))[0];
 assert.equal(r.base,false);assert.equal(r.usuarios,false);assert.equal(r.escrita,false);
});

test('complete item history includes movements, maintenance, damage and requests with isolation',async()=>{
 await query("insert into parceiro_estoque_mov(empresa_id,fornecedor_id,item_id,tipo,quantidade,motivo) values($1,$2,$3,'manutencao',2,'Pintura')",[emp,forn,it]);
 await query("insert into parceiro_avarias(id,empresa_id,fornecedor_id,item_id,quantidade,descricao,situacao) values($1,$2,$3,$4,1,'Tampo riscado','aguardando')",[uid(710),emp,forn,it]);
 const d=await call('parceiro_historico_completo',{p_token:'token-a',p_item:it});
 assert(d.total>50);assert.equal(d.registros.length,50);
 assert(d.registros.some(r=>r.tipo==='avaria'&&r.motivo==='Tampo riscado'));
 assert(d.registros.some(r=>r.tipo==='manutencao'));
 const second=await call('parceiro_historico_completo',{p_token:'token-a',p_item:it,p_offset:50});assert(second.registros.length>0);
 await assert.rejects(call('parceiro_historico_completo',{p_token:'token-b',p_item:it}),/encontrado/);
});

test('history tabs filter the full history before pagination',async()=>{
 const read=group=>call('parceiro_historico_completo',{p_token:'token-a',p_item:it,p_grupo:group});
 const entries=await read('entradas');assert(entries.total>=70);assert.equal(entries.registros.length,50);assert(entries.registros.every(r=>r.tipo==='entrada'));
 const damage=await read('avarias');assert(damage.total>=1);assert(damage.registros.every(r=>['avaria','avaria_quantidade'].includes(r.tipo)));
 const maintenance=await read('manutencao');assert(maintenance.total>0);assert(maintenance.registros.every(r=>['manutencao','volta'].includes(r.tipo)));
 const exits=await read('saidas');assert(exits.registros.every(r=>r.tipo==='baixa'));
});
