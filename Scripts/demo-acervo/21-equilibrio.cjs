// Etapa 21: põe folha, encargos, aluguel e impostos no tamanho do faturamento da empresa (~R$ 110 mil/mês) e acerta os
// pagamentos já feitos e os movimentos da conta junto.
const C = require("./comum.cjs"), EMP = C.EMPRESA; const E = C.lerEstado(); if (E.equilibrio?.ok) { console.log("já feito"); process.exit(); }
C.sql(`begin; set local session_replication_role=replica;
create temp table n as select f.id, f.valor antes, case when f.descricao ilike 'Folha%' then round(f.valor*0.6178,2) when f.descricao ilike 'FGTS%' then round(f.valor*0.6028,2) when f.descricao ilike 'Aluguel%' then 9800
  when f.descricao ilike 'Simples%' then round(coalesce((select sum(p.valor_total) from separacoes_pedidos p where p.empresa_id=f.empresa_id and p.status_comercial='aprovado' and date_trunc('month',p.data_evento)=date_trunc('month',f.vencimento)-interval '1 month'),0)*0.06,2) end v
 from fin_pagar f where f.empresa_id='${EMP}' and f.origem='manual' and (f.descricao ilike 'Folha%' or f.descricao ilike 'FGTS%' or f.descricao ilike 'Aluguel%' or f.descricao ilike 'Simples%');
delete from n where coalesce(v,0)<=0;
update fin_movimentos m set valor=n.v from fin_baixas b join n on n.id=b.pagar_id where m.baixa_id=b.id;
update fin_baixas b set valor=n.v, liquido=n.v from n where n.id=b.pagar_id;
update fin_pagar f set valor=n.v, pago=case when f.pago>0 then n.v else f.pago end from n where n.id=f.id;
update fin_contas set saldo_inicial=38000 where empresa_id='${EMP}' and nome ilike 'Bradesco%';
commit;`);
C.gravarEstado({ equilibrio: { ok: true } }); console.log("ok");
