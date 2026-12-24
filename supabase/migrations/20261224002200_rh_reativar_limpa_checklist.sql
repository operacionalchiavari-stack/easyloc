-- Reativar quem foi desligado: o checklist de desligamento ainda aberto e sem nenhum item feito sai
-- (antes ficava em "Em andamento" na aba Admissão e desligamento de alguém que voltou a trabalhar).
do $$
declare d text; velho text := 'update funcionarios_acesso set ativo = true, updated_at = now() where id = p_funcionario and not ativo;';
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p where proname='rh_status';
  if position(velho in d) = 0 then raise exception 'trecho não encontrado'; end if;
  d := replace(d, velho, velho || '
    delete from rh_checklists c where c.funcionario_id = p_funcionario and c.tipo = ''desligamento'' and c.concluido_em is null
      and not exists (select 1 from jsonb_array_elements(coalesce(c.itens, ''[]''::jsonb)) i where coalesce((i->>''feito'')::boolean, false));');
  execute d;
end $$;
delete from rh_checklists c using funcionarios_acesso a where a.id=c.funcionario_id and a.ativo and c.tipo='desligamento' and c.concluido_em is null
  and not exists (select 1 from jsonb_array_elements(coalesce(c.itens,'[]'::jsonb)) i where coalesce((i->>'feito')::boolean,false))
  and not exists (select 1 from rh_fichas f where f.funcionario_id=a.id and f.status='desligado');
select count(*) as n from rh_checklists c join funcionarios_acesso a on a.id=c.funcionario_id where a.nome='Wesley Prado' and c.tipo='desligamento';
