-- Brindes (14/12/2026): rota sem entregador identificado não recebe posição (um celular com a página antiga
-- aberta continuava mandando e a rota aparecia "Ao vivo" sem ninguém ter começado).
begin;
create or replace function public.brindes_rota_pub_posicao(p_token text, p_lat double precision, p_lng double precision, p_precisao double precision)
returns void language plpgsql security definer set search_path = public as $$
declare r brindes_rotas; ultimo timestamptz;
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'Posição inválida'; end if;
  r := brindes_rota_do_token(p_token);
  if nullif(btrim(coalesce(r.entregador_nome, '')), '') is null then return; end if;
  update brindes_rotas set pos_lat = p_lat, pos_lng = p_lng, pos_precisao = least(p_precisao, 99999), pos_em = now() where id = r.id;
  select max(em) into ultimo from brindes_rota_trajeto where rota_id = r.id;
  if ultimo is null or ultimo < now() - interval '20 seconds' then
    insert into brindes_rota_trajeto(empresa_id, rota_id, usuario_id, lat, lng, precisao)
    values (r.empresa_id, r.id, '00000000-0000-0000-0000-000000000000', p_lat, p_lng, least(p_precisao, 99999));
  end if;
end $$;
-- limpa a posição que chegou depois de a rota ser zerada
update brindes_rotas set pos_lat = null, pos_lng = null, pos_precisao = null, pos_em = null where entregador_nome is null and entregador_id is null;
delete from brindes_rota_trajeto t using brindes_rotas r where r.id = t.rota_id and r.entregador_nome is null and r.entregador_id is null;
commit;
