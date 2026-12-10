-- Brindes (10/12/2026): quem recebe mais de uma caixa pode ter um endereço para cada parte das caixas.
-- Cada endereço a mais é uma linha de brindes_pessoas com principal_id = a pessoa da lista. Assim rotas, app de entregas,
-- foto e "recebido por" funcionam por endereço sem mudar nada.
-- A pessoa principal guarda o TOTAL de caixas (quantidade); cada endereço a mais guarda quantas caixas vão para ele;
-- o 1º endereço (o da própria pessoa) recebe o que sobra, sempre pelo menos 1.
alter table public.brindes_pessoas add column if not exists principal_id uuid references public.brindes_pessoas(id) on delete cascade;
create index if not exists brindes_pessoas_principal on public.brindes_pessoas(principal_id);

-- Caixas que vão para o endereço desta linha.
create or replace function public.brindes_qtd_entrega(p brindes_pessoas) returns int language sql stable security definer set search_path=public as $$
 select case when p.principal_id is not null then p.quantidade
  else p.quantidade - coalesce((select sum(x.quantidade) from brindes_pessoas x where x.principal_id = p.id and x.status = 'lista'),0)::int end
$$;

-- Estoque: endereços a mais não contam (as caixas já estão no total da pessoa principal).
create or replace function public.brindes_conferir_estoque()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_aumenta boolean; v_total int; v_usados int; v_pessoas int;
begin
  if new.status <> 'lista' or new.principal_id is not null then return new; end if;
  v_aumenta := tg_op = 'INSERT' or old.status <> 'lista' or new.quantidade > old.quantidade or new.campanha_id <> old.campanha_id;
  if not v_aumenta then return new; end if;
  perform 1 from brindes_campanhas where id = new.campanha_id for update;
  select sum(quantidade) into v_total from brindes_kits where campanha_id = new.campanha_id and quantidade is not null;
  if v_total is null then return new; end if;
  select coalesce(sum(quantidade), 0), count(*) into v_usados, v_pessoas from brindes_pessoas
   where campanha_id = new.campanha_id and status = 'lista' and principal_id is null and id <> new.id;
  if v_usados + new.quantidade > v_total then
    raise exception 'Não há brindes suficientes: temos % brindes e as % pessoas da lista já recebem %. Cadastre mais brindes na aba Brindes ou tire alguém da lista.', v_total, v_pessoas, v_usados
      using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Regras dos endereços a mais (antes de gravar).
create or replace function public.brindes_enderecos_conferir() returns trigger language plpgsql security definer set search_path=public as $$
declare m brindes_pessoas; outros int;
begin
 if new.principal_id is not null then
  select * into m from brindes_pessoas where id = new.principal_id for update;
  if m.id is null or m.principal_id is not null then raise exception 'Pessoa principal não encontrada.'; end if;
  if m.campanha_id <> new.campanha_id then raise exception 'Endereço de outra campanha.'; end if;
  -- copia o que é da pessoa
  new.empresa_id := m.empresa_id; new.categoria := m.categoria; new.kit_id := m.kit_id; new.ranking_chave := null;
  if tg_op = 'INSERT' then new.nome := m.nome; end if;
  if m.status <> 'lista' then new.status := 'fora'; new.fora_motivo := coalesce(nullif(btrim(new.fora_motivo),''), m.fora_motivo, 'Pessoa fora da lista'); end if;
  if new.status = 'lista' then
   select coalesce(sum(quantidade),0) into outros from brindes_pessoas where principal_id = m.id and status = 'lista' and id <> new.id;
   if outros + new.quantidade > m.quantidade - 1 then
    raise exception '% recebe % caixa(s): o 1º endereço fica com pelo menos 1. Aumente a quantidade da pessoa ou diminua as caixas deste endereço.', m.nome, m.quantidade using errcode='P0001';
   end if;
  end if;
 elsif tg_op = 'UPDATE' and new.status = 'lista' and new.quantidade < old.quantidade then
  select coalesce(sum(quantidade),0) into outros from brindes_pessoas where principal_id = new.id and status = 'lista';
  if new.quantidade - outros < 1 then
   raise exception 'As caixas já estão divididas em % endereços. Tire um endereço ou diminua as caixas dele antes de diminuir a quantidade.', (select count(*)+1 from brindes_pessoas where principal_id = new.id and status='lista') using errcode='P0001';
  end if;
 end if;
 return new;
end $$;
drop trigger if exists brindes_enderecos_conferir on public.brindes_pessoas;
create trigger brindes_enderecos_conferir before insert or update on public.brindes_pessoas for each row execute function public.brindes_enderecos_conferir();

-- A pessoa principal mudou (saiu/voltou da lista, trocou de brinde, de nome, de categoria): os endereços a mais acompanham.
create or replace function public.brindes_enderecos_acompanhar() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.principal_id is null and exists(select 1 from brindes_pessoas where principal_id = new.id) then
  if new.status is distinct from old.status then
   if new.status = 'fora' then
    update brindes_pessoas set status='fora', fora_motivo=coalesce(new.fora_motivo,'Pessoa fora da lista'), rota_id=null, rota_ordem=null,
     entrega_status = case when entrega_status in ('em_rota','nao_entregue') then 'pendente' else entrega_status end
     where principal_id = new.id and status = 'lista';
   else
    update brindes_pessoas set status='lista' where principal_id = new.id and status = 'fora';
   end if;
  end if;
  if (new.kit_id, new.nome, new.categoria) is distinct from (old.kit_id, old.nome, old.categoria) then
   update brindes_pessoas set kit_id=new.kit_id, nome=new.nome, categoria=new.categoria where principal_id = new.id;
  end if;
 end if;
 return null;
end $$;
drop trigger if exists brindes_enderecos_acompanhar on public.brindes_pessoas;
create trigger brindes_enderecos_acompanhar after update on public.brindes_pessoas for each row execute function public.brindes_enderecos_acompanhar();

-- App de entregas: a parada leva só as caixas daquele endereço.
create or replace function public.brindes_app_rotas(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare todas boolean; res jsonb;
begin
 if auth.uid() is null or not eh_membro_empresa(p_empresa) then raise exception 'Sem acesso'; end if;
 todas := coalesce(funcionario_pode(p_empresa, auth.uid(), 'comercial.brindes.editar'), false);
 select coalesce(jsonb_agg(jsonb_build_object(
   'id', r.id, 'nome', r.nome, 'data', r.data, 'entregador', r.entregador_nome, 'minha', r.entregador_id = auth.uid(),
   'campanha', c.nome, 'observacoes', r.observacoes,
   'paradas', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'nome', p.nome, 'empresa_nome', p.empresa_nome, 'quantidade', brindes_qtd_entrega(p), 'telefone', p.telefone,
      'endereco', p.endereco, 'numero', p.numero, 'complemento', p.complemento, 'bairro', p.bairro, 'cidade', p.cidade,
      'referencia', p.referencia, 'ausencia', p.ausencia, 'observacoes', p.observacoes, 'lat', p.lat, 'lng', p.lng,
      'kit', k.nome, 'kit_foto', k.fotos->0->>'path', 'status', p.entrega_status, 'recebido_por', p.recebido_por,
      'entregue_em', p.entregue_em, 'foto_path', p.foto_path, 'motivo', p.nao_entregue_motivo, 'ordem', p.rota_ordem,
      'outro_endereco', p.principal_id is not null)
      order by p.rota_ordem nulls last, p.nome), '[]'::jsonb)
     from brindes_pessoas p left join brindes_kits k on k.id = p.kit_id where p.rota_id = r.id and p.status = 'lista'))
   order by r.data nulls last, r.nome), '[]'::jsonb) into res
 from brindes_rotas r join brindes_campanhas c on c.id = r.campanha_id
 where r.empresa_id = p_empresa and not c.encerrada and (r.entregador_id = auth.uid() or todas);
 return jsonb_build_object('rotas', res, 'todas', todas);
end $$;
grant execute on function public.brindes_app_rotas(uuid) to authenticated;
