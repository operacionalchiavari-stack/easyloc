-- Conferência geral (24/12/2026): "Aceitar com abatimento" diz que o desconto sai do Contas a Pagar e só vira crédito se a
-- nota já foi paga. O gatilho sempre criava crédito em aberto e a conta do pedido continuava com o valor cheio.
-- Agora, se a conta do próprio pedido ainda tem saldo, o crédito é abatido nela na hora (mesmo registro de compras_credito_usar);
-- só o que não couber fica como crédito em aberto.
do $$
declare def text; antes text := $q$  on conflict (rnc_id) do nothing;
  return null;$q$;
begin
  def := pg_get_functiondef('public.compras_creditos_da_rnc()'::regprocedure);
  if position(antes in def) = 0 then raise exception 'trecho de compras_creditos_da_rnc não encontrado'; end if;
  def := replace(def, 'cr public.compras_creditos; f public.fin_pagar; usar numeric; ', '');
  def := replace(def, 'declare ord public.compras_registros; it jsonb; v numeric;', 'declare ord public.compras_registros; it jsonb; v numeric; cr public.compras_creditos; fp public.fin_pagar; usar numeric;');
  def := replace(def, antes, $q$  on conflict (rnc_id) do nothing
  returning * into cr;
  if cr.id is null then return null; end if;
  select * into fp from public.fin_pagar where empresa_id = new.empresa_id and origem_id = ord.id and status not in ('cancelado', 'pago') and aberto > 0
   order by vencimento limit 1 for update;
  if fp.id is null then return null; end if;
  usar := least(cr.saldo, fp.aberto);
  update public.fin_pagar set compensado = compensado + usar, updated_at = now(),
    observacoes = concat_ws(E'\n', nullif(observacoes, ''), 'Abatimento da divergência DR-' || new.numero || ': ' || to_char(usar, 'FM999G999G990D00') || ' · ' || coalesce(public.almox_nome_func(auth.uid()), ''))
   where id = fp.id;
  update public.compras_creditos set saldo = saldo - usar, status = case when saldo - usar <= 0 then 'usado' else 'aberto' end,
    usos = usos || jsonb_build_array(jsonb_build_object('em', now(), 'valor', usar, 'titulo', coalesce(fp.descricao, fp.documento), 'titulo_id', fp.id,
      'obs', 'Abatido na conta do próprio pedido', 'por', public.almox_nome_func(auth.uid())))
   where id = cr.id;
  return null;$q$);
  execute def;
end $$;
