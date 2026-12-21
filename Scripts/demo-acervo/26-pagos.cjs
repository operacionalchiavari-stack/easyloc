// Etapa 26: paga as comissões (BV) e as faturas do cartão que já venceram até 02/12/11-12 e refaz o extrato dos bancos.
const C = require("./comum.cjs"), EMP = C.EMPRESA, E = C.lerEstado(), P = E.equipe["Patrícia Gomes"].id; if (E.pagos2?.ok) { console.log("já feito"); process.exit(); }
C.sql(`begin; set local session_replication_role=replica;
create temp table z as select f.id, f.empresa_id, f.vencimento d, f.aberto v, f.categoria_id, f.descricao, (select id from fin_contas where empresa_id='${EMP}' and nome ilike 'Bradesco%') conta, gen_random_uuid() b from fin_pagar f where f.empresa_id='${EMP}' and f.aberto>0 and ((f.origem='bv' and f.vencimento<='2026-12-02') or (f.cartao_id is not null and f.vencimento<='2026-11-30') or f.descricao ilike 'Energia%' and f.vencimento<'2026-12-01' or f.descricao ilike 'Honor%' and f.vencimento<'2026-12-01');
insert into fin_baixas(id,empresa_id,tipo,pagar_id,data,valor,liquido,conta_id,forma,origem,criado_por,created_at) select b,empresa_id,'pagar',id,d,v,v,conta,'PIX','manual','${P}',d+time '14:00' from z;
insert into fin_movimentos(empresa_id,tipo,direcao,data,descricao,valor,conta_id,categoria_id,baixa_id,criado_por,created_at) select empresa_id,'baixa','saida',d,descricao,v,conta,categoria_id,b,'${P}',d+time '14:00' from z;
update fin_pagar f set pago=f.valor, status='pago' from z where z.id=f.id;
update fin_cartao_faturas x set conferida_em=x.virada+2+time '10:00', conferida_por='${P}', arquivo_nome='fatura-'||to_char(x.vencimento,'YYYY-MM')||'.ofx', valor_banco=(select sum(valor) from fin_pagar f where f.fatura_id=x.id) where empresa_id='${EMP}' and vencimento<='2026-11-30';
delete from fin_extrato where empresa_id='${EMP}'; delete from fin_extrato_lotes where empresa_id='${EMP}'; update fin_baixas set extrato_id=null where empresa_id='${EMP}';
commit;`);
C.gravarEstado({ pagos2: { ok: true }, extrato: { ok: false } }); console.log("ok");
