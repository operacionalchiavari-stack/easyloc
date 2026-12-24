-- O app da montagem não pede mais sacolas nem lista assinada (nov/2026): a desmontagem só exige a foto da equipe
-- e a conferência da entrega (ou o posicionamento, dos registros antigos) da montagem.
do $$
declare d text;
begin
  select pg_get_functiondef('public.operacao_validar_etapa_campo'::regproc) into d;
  d := replace(d, $x$(select count(*) from operacao_registros r where r.etapa_id=m.id and r.tipo in ('equipe','sacolas','lista_assinada'))<3$x$,
                  $x$not exists(select 1 from operacao_registros r where r.etapa_id=m.id and r.tipo='equipe')$x$);
  if d like '%lista_assinada%' then raise exception 'trecho não encontrado'; end if;
  execute d;
end $$;
