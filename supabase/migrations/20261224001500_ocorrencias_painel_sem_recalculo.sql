-- O painel de ocorrências refazia o cálculo inteiro da empresa a cada abertura (~2,3 s).
-- Não precisa: cada gravação já recalcula no fim do comando (ocorrencias_recalcular_fim) e a rotina
-- ocorrencias-operacionais-automaticas recalcula a cada minuto (ocorrências que dependem do relógio).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.ocorrencias_painel(uuid)'::regprocedure);
  if position(' perform public.ocorrencias_sincronizar(p_empresa);' in d) = 0 then raise exception 'trecho não encontrado'; end if;
  execute replace(d, ' perform public.ocorrencias_sincronizar(p_empresa);', '');
end $$;
