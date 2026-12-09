-- Competência pode ser revisada sem alterar vencimento, pagamento ou recebimento.
-- Mantém as permissões, a auditoria e as demais regras das funções existentes.
do $$
declare d text; anterior text; novo text;
begin
  select pg_get_functiondef('public.fin_editar_titulo(uuid,text,uuid,jsonb)'::regprocedure) into d;
  if position('Informe a competência.' in d) = 0 then
    anterior := '  if p_tipo = ''receber'' then';
    if position(anterior in d) = 0 then raise exception 'fin_editar_titulo: validação não encontrada'; end if;
    d := replace(d, anterior, E'  if p_dados ? ''competencia'' and nullif(p_dados->>''competencia'', '''') is null then\n    raise exception ''Informe a competência.'';\n  end if;\n' || anterior);
    anterior := E'      conta_id = case when p_dados ? ''conta_id''';
    novo := E'      competencia = case when p_dados ? ''competencia'' then (p_dados->>''competencia'')::date else competencia end,\n' || anterior;
    if (length(d) - length(replace(d, anterior, ''))) / length(anterior) <> 2 then
      raise exception 'fin_editar_titulo: esperadas as duas atualizações de títulos';
    end if;
    d := replace(d, anterior, novo);
    execute d;
  end if;

  select pg_get_functiondef('public.fin_assist_aplicar_base(uuid,uuid,jsonb)'::regprocedure) into d;
  anterior := 'v_desc, e.data, e.data, e.data, abs(e.valor)';
  novo := 'v_desc, e.data, coalesce(nullif(p_acao->>''competencia'','''')::date, e.data), e.data, abs(e.valor)';
  if position(novo in d) = 0 then
    if (length(d) - length(replace(d, anterior, ''))) / length(anterior) <> 2 then
      raise exception 'fin_assist_aplicar_base: esperados os dois lançamentos do extrato';
    end if;
    execute replace(d, anterior, novo);
  end if;
end $$;
