-- O número do projeto do catálogo passa a ser o mesmo número que o pedido terá ao ser criado
-- (uma sequência só por empresa: projetos do catálogo e pedidos comerciais).
create or replace function public.projetos_atribuir_numero_catalogo()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_max_pedido bigint;
begin
  if TG_OP = 'UPDATE' then
    new.numero_catalogo := old.numero_catalogo;
    if old.numero_catalogo is not null then
      if new.empresa_id is distinct from old.empresa_id then
        raise exception 'Não é possível transferir um projeto numerado entre empresas';
      end if;
      return new;
    end if;
  else
    new.numero_catalogo := null;
  end if;
  if new.cliente_id is not null then
    select coalesce(max(numero_pedido::bigint), 0) into v_max_pedido
    from public.separacoes_pedidos
    where empresa_id = new.empresa_id
      and numero_pedido ~ '^\d{1,12}$'
      and not coalesce((observacoes->>'teste_cronograma')::boolean, false)
      and not coalesce((observacoes->>'teste_ia')::boolean, false)
      and coalesce(observacoes->>'demo_lote', '') = '';
    insert into public.projetos_numero_contadores (empresa_id, ultimo)
    values (new.empresa_id, v_max_pedido + 1)
    on conflict (empresa_id) do update
    set ultimo = greatest(projetos_numero_contadores.ultimo, v_max_pedido) + 1
    returning ultimo into new.numero_catalogo;
  end if;
  return new;
end;
$$;
revoke all on function public.projetos_atribuir_numero_catalogo() from public;

-- Sistema zerado em 09/12: o contador ficou com números de projetos apagados.
-- O único projeto da Chiavari (Kelly Khawam, nº 2) vira o nº 1, igual ao pedido que ele vai gerar.
set local session_replication_role = replica;
update public.projetos set numero_catalogo = 1
where id = '442a7899-34d8-4fd8-b8e3-cca8f5656497' and numero_catalogo = 2
  and not exists (select 1 from public.separacoes_pedidos s where s.empresa_id = projetos.empresa_id and s.numero_pedido = '1');
update public.projetos_numero_contadores c
set ultimo = coalesce((select max(numero_catalogo) from public.projetos p where p.empresa_id = c.empresa_id), 0);
