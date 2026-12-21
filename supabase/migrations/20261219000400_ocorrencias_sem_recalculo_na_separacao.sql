-- Cada quantidade gravada na Triagem regrava o pedido só com status 'em_separacao' e atualizado_em, e isso refazia todas
-- as ocorrências da empresa (~2 s por item). Nenhuma fonte de ocorrência lê essas colunas: nesses casos não recalcula.
create or replace function public.ocorrencias_fonte_mudou()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare ignorar text[];
begin
 if tg_op = 'UPDATE' then
  ignorar := case when tg_table_name = 'separacoes_pedidos'
    then array['atualizado_em','updated_at','status','modo_separacao','revisao'] else array['atualizado_em','updated_at'] end;
  if (to_jsonb(new) - ignorar) = (to_jsonb(old) - ignorar) then return new; end if;
 end if;
 insert into public.ocorrencias_recalcular (empresa_id) values (case when tg_op = 'DELETE' then old.empresa_id else new.empresa_id end) on conflict do nothing;
 if tg_op = 'DELETE' then return old; end if; return new;
end $$;
