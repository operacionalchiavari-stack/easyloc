-- Brindes (08/12/2026): não deixa entrar na lista mais gente do que os brindes que temos.
-- Vale só quando a campanha tem pelo menos um kit com quantidade cadastrada.
-- Só confere quando a mudança AUMENTA a lista (entrar na lista ou aumentar a quantidade); diminuir sempre pode.
create or replace function public.brindes_conferir_estoque()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_aumenta boolean;
  v_total int;
  v_usados int;
  v_pessoas int;
begin
  if new.status <> 'lista' then return new; end if;
  v_aumenta := tg_op = 'INSERT' or old.status <> 'lista' or new.quantidade > old.quantidade or new.campanha_id <> old.campanha_id;
  if not v_aumenta then return new; end if;

  -- trava a campanha para dois cliques ao mesmo tempo não passarem juntos
  perform 1 from brindes_campanhas where id = new.campanha_id for update;

  select sum(quantidade) into v_total from brindes_kits where campanha_id = new.campanha_id and quantidade is not null;
  if v_total is null then return new; end if;

  select coalesce(sum(quantidade), 0), count(*) into v_usados, v_pessoas from brindes_pessoas
   where campanha_id = new.campanha_id and status = 'lista' and id <> new.id;

  if v_usados + new.quantidade > v_total then
    raise exception 'Não há brindes suficientes: temos % brindes e as % pessoas da lista já recebem %. Cadastre mais brindes na aba Brindes ou tire alguém da lista.', v_total, v_pessoas, v_usados
      using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists brindes_pessoas_estoque on public.brindes_pessoas;
create trigger brindes_pessoas_estoque before insert or update of status, quantidade, campanha_id on public.brindes_pessoas
  for each row execute function public.brindes_conferir_estoque();
