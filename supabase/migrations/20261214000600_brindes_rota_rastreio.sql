-- Brindes (14/12/2026): o celular do entregador manda a posição enquanto a rota está aberta no sistema;
-- a aba Entregas dos Brindes mostra onde ele está e o caminho que já fez.
begin;

alter table public.brindes_rotas
  add column if not exists pos_lat double precision,
  add column if not exists pos_lng double precision,
  add column if not exists pos_precisao double precision,
  add column if not exists pos_em timestamptz;

create table if not exists public.brindes_rota_trajeto(
  id bigserial primary key,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  rota_id uuid not null references public.brindes_rotas(id) on delete cascade,
  usuario_id uuid not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  precisao double precision,
  em timestamptz not null default now());
create index if not exists brindes_rota_trajeto_rota on public.brindes_rota_trajeto(rota_id, em);

alter table public.brindes_rota_trajeto enable row level security;
revoke all on public.brindes_rota_trajeto from anon, authenticated;
grant select on public.brindes_rota_trajeto to authenticated;
drop policy if exists ler on public.brindes_rota_trajeto;
create policy ler on public.brindes_rota_trajeto for select
  using (eh_membro_empresa(empresa_id) and operacao_pode(empresa_id, 'comercial.brindes.visualizar'));
drop policy if exists seguranca_2fa on public.brindes_rota_trajeto;
create policy seguranca_2fa on public.brindes_rota_trajeto as restrictive for all
  using ((select seguranca_2fa_ok())) with check ((select seguranca_2fa_ok()));

-- Só quem está com a rota manda a posição. Guarda um ponto no trajeto a cada 20 s, no máximo.
create or replace function public.brindes_app_posicao(p_rota uuid, p_lat double precision, p_lng double precision, p_precisao double precision)
returns void language plpgsql security definer set search_path = public as $$
declare r brindes_rotas; ultimo timestamptz;
begin
  if auth.uid() is null or p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Posição inválida'; end if;
  select * into r from brindes_rotas where id = p_rota;
  if r.id is null or not eh_membro_empresa(r.empresa_id) then raise exception 'Rota não encontrada'; end if;
  if r.entregador_id is distinct from auth.uid() then return; end if;
  update brindes_rotas set pos_lat = p_lat, pos_lng = p_lng, pos_precisao = least(p_precisao, 99999), pos_em = now() where id = r.id;
  select max(em) into ultimo from brindes_rota_trajeto where rota_id = r.id;
  if ultimo is null or ultimo < now() - interval '20 seconds' then
    insert into brindes_rota_trajeto(empresa_id, rota_id, usuario_id, lat, lng, precisao)
    values (r.empresa_id, r.id, auth.uid(), p_lat, p_lng, least(p_precisao, 99999));
  end if;
end $$;
revoke all on function public.brindes_app_posicao(uuid, double precision, double precision, double precision) from public;
grant execute on function public.brindes_app_posicao(uuid, double precision, double precision, double precision) to authenticated;

commit;
