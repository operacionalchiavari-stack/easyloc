-- Trocou o telefone no Cadastro de Clientes → o contato muda também nos pedidos reservados
-- (aprovado/finalizado/enviado) do cliente cujo evento ainda não aconteceu (nov/2026).
-- Pedidos já realizados, orçamentos, pré-reservas e cancelados ficam como estão.
create or replace function public.cliente_telefone_pedidos()
returns trigger language plpgsql security definer set search_path = public as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if coalesce(nullif(regexp_replace(new.telefone, '\D', '', 'g'), ''), '') = ''
     or regexp_replace(coalesce(new.telefone, ''), '\D', '', 'g') = regexp_replace(coalesce(old.telefone, ''), '\D', '', 'g') then
    return new;
  end if;
  update separacoes_pedidos p
     set contato_cliente = new.telefone
   where p.empresa_id = new.empresa_id
     and p.cliente_id = new.id
     and p.status_comercial in ('aprovado', 'finalizado', 'enviado')
     and p.encerrado_operacional_em is null
     and coalesce(p.data_evento_fim, p.data_evento) >= hoje
     and regexp_replace(coalesce(p.contato_cliente, ''), '\D', '', 'g') is distinct from regexp_replace(new.telefone, '\D', '', 'g');
  return new;
exception when others then
  raise warning 'cliente_telefone_pedidos: %', sqlerrm;
  return new;
end $$;

drop trigger if exists cliente_telefone_pedidos on public.clientes_empresas;
create trigger cliente_telefone_pedidos after update of telefone on public.clientes_empresas
  for each row execute function public.cliente_telefone_pedidos();
