-- Quem vê o cronograma ou a expedição precisa ver qual caminhão leva o pedido (nome/placa/foto); alterar continua com o planejamento.
do $$
declare d text;
begin
  select pg_get_functiondef('public.funcionario_tabela_permitida'::regproc) into d;
  d := replace(d, $x$ if p_tabela in ('itens','itens_fotos','kit_itens') and p_acao='visualizar' then return true; end if;$x$,
                  $x$ if p_tabela in ('itens','itens_fotos','kit_itens') and p_acao='visualizar' then return true; end if;
 if p_tabela='caminhoes' and p_acao='visualizar' and (public.funcionario_pode(p_empresa,auth.uid(),'logistica.cronograma.visualizar') or public.funcionario_pode(p_empresa,auth.uid(),'logistica.expedicao.visualizar')) then return true; end if;$x$);
  if d not like '%p_tabela=''caminhoes'' and p_acao%' then raise exception 'trecho não encontrado'; end if;
  execute d;
end $$;
