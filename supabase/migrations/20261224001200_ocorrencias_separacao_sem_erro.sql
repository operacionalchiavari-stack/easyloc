-- Quem não pode ver os problemas da separação recebe a lista vazia (antes: erro a cada abertura do Cronograma).
do $$
declare d text;
begin
  select pg_get_functiondef('public.separacao_ocorrencias_listar'::regproc) into d;
  d := replace(d, $x$operacao_pode(p_empresa,'comercial.pedidos.visualizar')) then raise exception 'Sem acesso às ocorrências';end if;$x$,
                  $x$operacao_pode(p_empresa,'comercial.pedidos.visualizar')) then return '[]'::jsonb;end if;$x$);
  if d like '%Sem acesso às ocorrências%' then raise exception 'trecho não encontrado'; end if;
  execute d;
end $$;
