-- Sublocação com fechamento (28/11/2026): igual a frete e Uber, a conta de cada pedido vence no último dia do período
-- do parceiro (aparece assim no fluxo de caixa) até o Financeiro programar o pagamento no fechamento.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.fin_pagar_fechamento_trg()'::regprocedure);
  if position($q$new.origem in ('frete','uber') then$q$ in d) = 0 then raise exception 'trecho não encontrado em fin_pagar_fechamento_trg'; end if;
  execute replace(d, $q$new.origem in ('frete','uber') then$q$, $q$new.origem in ('frete','uber','sublocacao') then$q$);
  d := pg_get_functiondef('public.fornecedores_fechamento_trg()'::regprocedure);
  if position($q$a.origem in ('frete','uber')$q$ in d) = 0 then raise exception 'trecho não encontrado em fornecedores_fechamento_trg'; end if;
  execute replace(d, $q$a.origem in ('frete','uber')$q$, $q$a.origem in ('frete','uber','sublocacao')$q$);
  -- sublocações já lançadas e ainda à espera
  update public.fin_pagar a set vencimento = coalesce((select p.fim from public.fin_parceiro_periodo(a.fornecedor_id, coalesce(a.competencia, a.emissao, current_date)) p), a.vencimento)
   where a.origem = 'sublocacao' and a.aguardando_fechamento and a.fechamento_id is null and coalesce(a.pago,0) = 0 and a.status not in ('pago','cancelado');
end $$;
