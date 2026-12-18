const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict'), fs = require('node:fs');
const id = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
(async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated; create role anon;
      create function eh_membro_empresa(e uuid) returns boolean language sql stable as $$select e::text=current_setting('test.empresa',true)$$;
      create function metas_pode(e uuid) returns boolean language sql stable as $$select coalesce(current_setting('test.metas',true),'true')='true'$$;
      create function metas_contexto(e uuid) returns jsonb language sql stable as $$select current_setting('test.contexto')::jsonb$$;
      create table separacoes_pedidos(id uuid primary key,empresa_id uuid,pedido_origem_id uuid,status_comercial text,data_evento date,observacoes jsonb,operacao jsonb);
      create table posvenda_conversas(id uuid,empresa_id uuid,contato_id uuid,status text,encerrada_em timestamptz,resultado jsonb);
      create table posvenda_contato_pedidos(contato_id uuid,pedido_id uuid);
      create table operacao_casos_automaticos(empresa_id uuid,dados jsonb);`);
    const hoje = (await db.query("select to_char(now() at time zone 'America/Sao_Paulo','YYYY-MM') mes")).rows[0].mes;
    const data = hoje + '-01', instante = data + 'T12:00:00-03:00';
    await db.query("select set_config('test.empresa',$1,false)", [id(1)]);
    const meta = (extra={}) => ({ inicio:data,fim:data,status:'ativa',resultado:{atingida:true},...extra });
    await db.query("select set_config('test.contexto',$1,false)",[JSON.stringify({metas:[meta(),meta({status:'encerrada',resultado:{atingida:false}}),meta({status:'rascunho'}),meta({status:'pausada'}),meta({inicio:'2000-01-01',fim:'2000-01-31'})]})]);
    const inserir = async (n, op={}) => db.query('insert into separacoes_pedidos values($1,$2,null,$3,$4,$5,$6)', [id(n),op.empresa||id(1),op.status||'enviado',data,JSON.stringify(op.teste?{teste_ia:true}:{}),JSON.stringify({carregamento:{concluido_em:op.data||instante,...(op.semConferencia?{}:{faltando:op.faltas||[]})}})]);
    await inserir(10); await inserir(11,{faltas:[{faltam:1}]}); await inserir(12); await inserir(13);
    await inserir(14,{semConferencia:true}); await inserir(15,{teste:true}); await inserir(16,{empresa:id(2)});
    await inserir(17,{data:'2000-01-01T12:00:00Z'}); await inserir(18,{status:'cancelado'});
    for (const [pedido,status] of [[12,'resolvida'],[13,'cancelada']]) await db.query('insert into operacao_casos_automaticos values($1,$2)',[id(1),JSON.stringify({pedido_id:id(pedido),etapa:'carregamento',status})]);
    for (const [n,pedido,status,elogios,empresa,quando] of [
      [20,10,'concluida',['Ótimo','Ótimo','',null,{}],id(1),instante],
      [21,10,'encerrada',['Bom atendimento'],id(1),instante],
      [22,15,'concluida',['Teste'],id(1),instante],
      [23,10,'ativa',['Não concluída'],id(1),instante],
      [24,10,'concluida',['Outra empresa'],id(2),instante],
      [25,10,'concluida',['Antigo'],id(1),'2000-01-01T12:00:00Z'],
    ]) {
      await db.query('insert into posvenda_conversas values($1,$2,$1,$3,$4,$5)',[id(n),empresa,status,quando,JSON.stringify({elogios})]);
      await db.query('insert into posvenda_contato_pedidos values($1,$2)',[id(n),id(pedido)]);
    }
    const migration = fs.readFileSync('supabase/migrations/20261218000100_portal_numeros_conquistas.sql','utf8');
    await db.exec(migration); await db.exec(migration);
    await db.exec('set role authenticated');
    const ler = async () => (await db.query('select portal_numeros_mes($1) r',[id(1)])).rows[0].r;
    const r = await ler();
    assert.deepEqual(r.metas,{atingidas:1,total:2});
    assert.deepEqual(r.carregamentos,{sem_erros:2,total:5});
    assert.equal(r.elogios,2);
    assert.equal(r.eventos,6);
    await db.query("select set_config('test.metas','false',false)");
    assert.equal((await ler()).metas,null);
    await assert.rejects(() => db.query('select portal_numeros_mes($1)',[id(2)]), /Sem acesso/);
    await db.exec('reset role; set role anon');
    await assert.rejects(ler,/permission denied/);
    console.log('OK: conquistas do mês, dados reais, conferência obrigatória, ocorrências resolvidas, elogios deduplicados, exclusão de testes e isolamento por empresa.');
  } finally { await db.close(); }
})().catch(e => { console.error(e); process.exit(1); });
