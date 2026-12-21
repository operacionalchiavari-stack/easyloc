// Etapa 22: extrato dos bancos. Cada mês até novembro entra como um arquivo já conciliado (as linhas são os recebimentos e
// pagamentos reais do sistema); dezembro entra como conciliação em aberto, com linhas para a pessoa reconhecer.
const C = require("./comum.cjs"), EMP = C.EMPRESA; const E = C.lerEstado(), P = E.equipe["Patrícia Gomes"].id; if (E.extrato?.ok) { console.log("já feito"); process.exit(); }
C.sql(`begin; set local session_replication_role=replica;
create temp table cb as select c.id conta, c.nome, c.saldo_inicial si from fin_contas c where c.empresa_id='${EMP}' and c.tipo='corrente' and exists(select 1 from fin_movimentos m where m.conta_id=c.id);
create temp table l as select gen_random_uuid() id, cb.conta, b.id baixa, b.data, case when b.tipo='receber' then b.liquido else -b.liquido end valor,
  case when b.tipo='receber' then 'PIX RECEBIDO - '||upper(coalesce(r.cliente_nome,'CLIENTE'))||coalesce(' PED '||p.numero_pedido,'') when f.descricao ilike 'Folha%' then 'PAGTO SALARIOS LOTE' when f.forma ilike '%boleto%' then 'PAGTO BOLETO - '||upper(coalesce(f.fornecedor_nome,f.descricao)) else 'PAGTO ELETRONICO - '||upper(coalesce(f.fornecedor_nome,f.descricao)) end descr,
  coalesce(r.cliente_nome,f.fornecedor_nome) contra, jsonb_build_object('tipo','baixar','resumo',case when b.tipo='receber' then 'Recebimento de '||coalesce(r.cliente_nome,'')||coalesce(' · pedido '||p.numero_pedido,'') else 'Pagamento: '||f.descricao end) acao
  from fin_baixas b join cb on cb.conta=b.conta_id left join fin_receber r on r.id=b.receber_id left join separacoes_pedidos p on p.id=r.pedido_id left join fin_pagar f on f.id=b.pagar_id
  where b.empresa_id='${EMP}' and b.estornado_em is null and b.data between '2026-06-01' and '2026-12-11';
create temp table o as select l.*, row_number() over(partition by conta order by data, valor desc, id) seq, to_char(data,'YYYY-MM') mes from l;
create temp table s as select o.*, cb.si+sum(o.valor) over(partition by o.conta order by o.seq) saldo from o join cb on cb.conta=o.conta;
create temp table lt as select gen_random_uuid() lote, conta, mes, min(data) ini, max(data) fim, count(*) n from s group by conta,mes;
insert into fin_extrato_lotes(id,empresa_id,conta_id,arquivo_nome,formato,banco_detectado,periodo_ini,periodo_fim,linhas,novas,saldo_banco,saldo_data,criado_por,created_at,status,finalizado_em,finalizado_por)
 select lote,'${EMP}',lt.conta,'extrato-'||case when cb.nome ilike 'brad%' then 'bradesco' else 'itau' end||'-'||mes||'.ofx','ofx',split_part(cb.nome,' ',1),(mes||'-01')::date,case when mes='2026-12' then fim else (date_trunc('month',ini)+interval '1 month - 1 day')::date end,n,n,(select saldo from s where s.conta=lt.conta and s.mes=lt.mes order by seq desc limit 1),fim,'${P}',least(now(),(fim+2)+time '13:00'),'finalizado',least(now(),(fim+2)+time '14:10'),'${P}' from lt join cb on cb.conta=lt.conta;
insert into fin_extrato(id,empresa_id,conta_id,fitid,data,valor,descricao,baixa_id,created_at,contraparte,saldo,lote_id,conciliado_em,conciliado_por,conciliado_acao,ordem)
 select s.id,'${EMP}',s.conta,'demo-'||replace(s.id::text,'-',''),s.data,s.valor,left(s.descr,300),s.baixa,least(now(),(lt.fim+2)+time '13:00'),s.contra,s.saldo,lt.lote,least(now(),(lt.fim+2)+time '14:00'),'${P}',s.acao,s.seq from s join lt on lt.conta=s.conta and lt.mes=s.mes;
update fin_baixas b set extrato_id=s.id, origem='conciliacao', forma='Extrato' from s where s.baixa=b.id;
commit;`);
// conciliação em aberto: baixas de 12/12 em diante voltam a ficar em aberto? não: entram linhas novas de contas ainda em aberto
(async () => {
  const sb = (await C.sessaoDe(E.equipe["Patrícia Gomes"].email, process.env.DEMO_SENHA)).client; const conta = C.sql(`select conta_id id, max(saldo) s from fin_extrato where empresa_id='${EMP}' group by conta_id order by count(*) desc limit 1`)[0].id;
  let saldo = Number(C.sql(`select saldo from fin_extrato where conta_id='${conta}' order by ordem desc limit 1`)[0].saldo);
  const bx = C.sql(`select b.id,b.data,b.tipo,b.liquido v,coalesce(r.cliente_nome,f.fornecedor_nome,f.descricao) nome,p.numero_pedido num from fin_baixas b left join fin_receber r on r.id=b.receber_id left join separacoes_pedidos p on p.id=r.pedido_id left join fin_pagar f on f.id=b.pagar_id where b.conta_id='${conta}' and b.estornado_em is null and b.data>'2026-12-11' order by b.data,b.id`);
  const rec = C.sql(`select r.aberto v, r.cliente_nome nome, p.numero_pedido num from fin_receber r join separacoes_pedidos p on p.id=r.pedido_id where r.empresa_id='${EMP}' and r.aberto>0 and r.vencimento<=current_date+20 order by r.vencimento limit 3`);
  const pag = C.sql(`select f.aberto v, coalesce(f.fornecedor_nome,f.descricao) nome from fin_pagar f where f.empresa_id='${EMP}' and f.aberto>0 and f.vencimento<=current_date and f.cartao_id is null and not coalesce(f.aguardando_fechamento,false) order by f.vencimento limit 3`);
  const L = [...rec.map((x, i) => ({ d: C.dia(-i), v: +x.v, t: `PIX RECEBIDO - ${x.nome.toUpperCase()} PED ${x.num}`, c: x.nome })), ...pag.map((x, i) => ({ d: C.dia(-1 - i), v: -x.v, t: `PAGTO BOLETO - ${x.nome.toUpperCase()}`, c: x.nome })), { d: C.dia(-3), v: -38.9, t: "TARIFA MANUTENCAO CONTA" }, { d: C.dia(-2), v: -2.1, t: "TARIFA PIX QR CODE" }, { d: C.dia(-2), v: -286.4, t: "POSTO SERRA AZUL LTDA", c: "Posto Serra Azul" }, { d: C.dia(-1), v: 350, t: "PIX RECEBIDO - MARCOS V ALMEIDA", c: "Marcos V Almeida" }].sort((a, b) => a.d.localeCompare(b.d));
  console.log("linhas em aberto:", L.length, "· baixas recentes do sistema ainda sem extrato:", bx.length);
  const linhas = L.map((x, i) => { saldo = Math.round((saldo + x.v) * 100) / 100; return { fitid: "demo-dez-" + i, data: x.d, valor: x.v, descricao: x.t, contraparte: x.c || null, saldo, seq: 1000 + i }; });
  const { data, error } = await sb.rpc("fin_importar_extrato_lote", { p_empresa: EMP, p_conta: conta, p_linhas: linhas, p_lote: { arquivo: "extrato-bradesco-2026-12-2a-quinzena.ofx", formato: "ofx", banco: "Bradesco", periodo_ini: C.dia(-6), periodo_fim: C.dia(0), saldo_banco: saldo, saldo_data: C.dia(0) } }); if (error) throw Error(error.message);
  C.gravarEstado({ extrato: { ok: true } }); console.log("ok -", JSON.stringify(data));
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
