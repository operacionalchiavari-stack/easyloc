-- Cliente e local devem pertencer a mesma empresa do pedido, inclusive em RPCs
-- SECURITY DEFINER. Nao exige vinculo em orcamentos antigos que so tinham nome.
create or replace function public.pedido_conferir_vinculos_empresa()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.cliente_id is not null and not exists (
    select 1 from public.clientes_empresas c
    where c.id = new.cliente_id and c.empresa_id = new.empresa_id
  ) then
    raise exception 'Selecione um cliente cadastrado nesta empresa.' using errcode = '23514';
  end if;
  if new.local_id is not null and not exists (
    select 1 from public.locais_empresas l
    where l.id = new.local_id and l.empresa_id = new.empresa_id
  ) then
    raise exception 'Selecione um local cadastrado nesta empresa.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.pedido_conferir_vinculos_empresa() from public, anon, authenticated;

drop trigger if exists a00_pedido_vinculos_empresa on public.separacoes_pedidos;
create trigger a00_pedido_vinculos_empresa
before insert or update of empresa_id, cliente_id, local_id on public.separacoes_pedidos
for each row execute function public.pedido_conferir_vinculos_empresa();
