-- Quem confere a expedição (carregamento/descarregamento) também pode bipar e encerrar a operação.
do $$
declare d text;
begin
  select pg_get_functiondef('public.operacao_ler_peca_sem_pagamento'::regproc) into d;
  d := replace(d, $x$not public.funcionario_tabela_permitida(p.empresa_id,'separacoes_itens','editar') then raise exception 'Sem permissão para conferir'$x$,
                  $x$not (public.funcionario_tabela_permitida(p.empresa_id,'separacoes_itens','editar') or public.operacao_pode_expedir(p.empresa_id)) then raise exception 'Sem permissão para conferir'$x$);
  if d not like '%operacao_pode_expedir%' then raise exception 'ler_peca: trecho não encontrado'; end if;
  execute d;
  select pg_get_functiondef('public.operacao_encerrar_antes_fluxo'::regproc) into d;
  d := replace(d, $x$not public.funcionario_tabela_permitida(p.empresa_id,'separacoes_pedidos','editar') then raise exception 'Sem permissão para encerrar'$x$,
                  $x$not (public.funcionario_tabela_permitida(p.empresa_id,'separacoes_pedidos','editar') or public.operacao_pode_expedir(p.empresa_id)) then raise exception 'Sem permissão para encerrar'$x$);
  if d not like '%operacao_pode_expedir%' then raise exception 'encerrar: trecho não encontrado'; end if;
  execute d;
end $$;
