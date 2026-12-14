-- Brindes (14/12/2026): entregador terceirizado, sem conta no sistema. O QR da rota é um link secreto
-- (rota.html?t=<link_token>): abre a rota com o mapa, ele informa o nome uma vez, entrega com foto e manda a posição.
-- Tudo pelas funções brindes_rota_pub_* (anon), que só aceitam o token da rota. "Gerar novo link" troca o token.
begin;

alter table public.brindes_rotas
  add column if not exists link_token text,
  add column if not exists link_ativo boolean not null default true,
  add column if not exists entregador_telefone text;
update public.brindes_rotas set link_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') where link_token is null;
alter table public.brindes_rotas alter column link_token set default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
alter table public.brindes_rotas alter column link_token set not null;
create unique index if not exists brindes_rotas_link_token on public.brindes_rotas(link_token);

-- Quem fez a ação: com login, o nome da conta; pelo link, o nome que o entregador informou.
create or replace function public.brindes_quem()
returns text language sql stable security definer set search_path = public as $$
 select coalesce(
  nullif(current_setting('acervo.brindes_quem', true), ''),
  (select nullif(f.nome,'') from funcionarios_acesso f where f.id = auth.uid() limit 1),
  (select nullif(u.nome,'') from usuarios u where u.id = auth.uid() limit 1),
  (select email from auth.users where id = auth.uid()),
  'Sistema') $$;

create or replace function public.brindes_rota_do_token(p_token text)
returns brindes_rotas language plpgsql stable security definer set search_path = public as $$
declare r brindes_rotas;
begin
  select r0.* into r from brindes_rotas r0 join brindes_campanhas c on c.id = r0.campanha_id
   where r0.link_token = p_token and r0.link_ativo and not c.encerrada;
  if r.id is null or length(coalesce(p_token,'')) < 32 then raise exception 'Este link de rota não vale mais. Peça o QR novo para a Chiavari.'; end if;
  return r;
end $$;
revoke all on function public.brindes_rota_do_token(text) from public;

create or replace function public.brindes_rota_pub(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r brindes_rotas;
begin
  r := brindes_rota_do_token(p_token);
  return jsonb_build_object(
    'id', r.id, 'nome', r.nome, 'data', r.data, 'observacoes', r.observacoes, 'empresa_id', r.empresa_id,
    'entregador', r.entregador_nome, 'entregador_telefone', r.entregador_telefone,
    'galpao', (select nullif(btrim(endereco_google), '') from empresas where id = r.empresa_id),
    'empresa', (select nome from empresas where id = r.empresa_id),
    'paradas', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'nome', p.nome, 'empresa_nome', p.empresa_nome, 'quantidade', brindes_qtd_entrega(p), 'telefone', p.telefone,
      'endereco', p.endereco, 'numero', p.numero, 'complemento', p.complemento, 'bairro', p.bairro, 'cidade', p.cidade,
      'referencia', p.referencia, 'ausencia', p.ausencia, 'lat', p.lat, 'lng', p.lng, 'kit', k.nome,
      'status', p.entrega_status, 'recebido_por', p.recebido_por, 'entregue_em', p.entregue_em, 'motivo', p.nao_entregue_motivo,
      'outro_endereco', p.principal_id is not null) order by p.rota_ordem nulls last, p.nome), '[]'::jsonb)
     from brindes_pessoas p left join brindes_kits k on k.id = p.kit_id where p.rota_id = r.id and p.status = 'lista'));
end $$;

create or replace function public.brindes_rota_pub_pessoa(p_token text, p_pessoa uuid)
returns brindes_pessoas language plpgsql stable security definer set search_path = public as $$
declare r brindes_rotas; p brindes_pessoas;
begin
  r := brindes_rota_do_token(p_token);
  select * into p from brindes_pessoas where id = p_pessoa and rota_id = r.id and status = 'lista';
  if p.id is null then raise exception 'Parada não encontrada nesta rota'; end if;
  return p;
end $$;
revoke all on function public.brindes_rota_pub_pessoa(text, uuid) from public;

-- O entregador diz quem é (fica na rota; quem estava antes é trocado).
create or replace function public.brindes_rota_pub_identificar(p_token text, p_nome text, p_telefone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r brindes_rotas; v_nome text := left(btrim(coalesce(p_nome,'')), 120); v_tel text := regexp_replace(coalesce(p_telefone,''), '\D', '', 'g');
begin
  r := brindes_rota_do_token(p_token);
  if length(v_nome) < 3 then raise exception 'Escreva o seu nome completo'; end if;
  if length(v_tel) not between 10 and 13 then raise exception 'Escreva o seu telefone com DDD'; end if;
  update brindes_rotas set entregador_id = null, entregador_nome = v_nome, entregador_telefone = v_tel where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.brindes_rota_pub_entregar(p_token text, p_pessoa uuid, p_quem text, p_recebido_por text, p_foto_path text, p_lat double precision, p_lng double precision)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r brindes_rotas; p brindes_pessoas;
begin
  r := brindes_rota_do_token(p_token); p := brindes_rota_pub_pessoa(p_token, p_pessoa);
  if length(btrim(coalesce(p_recebido_por,''))) < 2 then raise exception 'Escreva o nome de quem recebeu'; end if;
  if coalesce(p_foto_path,'') not like r.empresa_id::text || '/entregas-rota/' || p_token || '/%' then raise exception 'Tire a foto de quem recebeu'; end if;
  perform set_config('acervo.brindes_quem', left(coalesce(nullif(btrim(p_quem),''), r.entregador_nome, 'Entregador'), 120), true);
  update brindes_pessoas set entrega_status = 'entregue', entregue_em = now(), entregue_por = null, entregue_por_nome = brindes_quem(),
    recebido_por = left(btrim(p_recebido_por), 160), foto_path = p_foto_path, entrega_lat = p_lat, entrega_lng = p_lng, nao_entregue_motivo = null
  where id = p.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.brindes_rota_pub_nao_entregue(p_token text, p_pessoa uuid, p_quem text, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r brindes_rotas; p brindes_pessoas;
begin
  r := brindes_rota_do_token(p_token); p := brindes_rota_pub_pessoa(p_token, p_pessoa);
  if length(btrim(coalesce(p_motivo,''))) < 3 then raise exception 'Escreva o motivo'; end if;
  perform set_config('acervo.brindes_quem', left(coalesce(nullif(btrim(p_quem),''), r.entregador_nome, 'Entregador'), 120), true);
  update brindes_pessoas set entrega_status = 'nao_entregue', nao_entregue_motivo = left(btrim(p_motivo), 300), tentativas = tentativas + 1 where id = p.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.brindes_rota_pub_saiu(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r brindes_rotas;
begin
  r := brindes_rota_do_token(p_token);
  update brindes_pessoas set entrega_status = 'em_rota' where rota_id = r.id and status = 'lista' and entrega_status in ('pendente','nao_entregue');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.brindes_rota_pub_posicao(p_token text, p_lat double precision, p_lng double precision, p_precisao double precision)
returns void language plpgsql security definer set search_path = public as $$
declare r brindes_rotas; ultimo timestamptz;
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'Posição inválida'; end if;
  r := brindes_rota_do_token(p_token);
  update brindes_rotas set pos_lat = p_lat, pos_lng = p_lng, pos_precisao = least(p_precisao, 99999), pos_em = now() where id = r.id;
  select max(em) into ultimo from brindes_rota_trajeto where rota_id = r.id;
  if ultimo is null or ultimo < now() - interval '20 seconds' then
    insert into brindes_rota_trajeto(empresa_id, rota_id, usuario_id, lat, lng, precisao)
    values (r.empresa_id, r.id, '00000000-0000-0000-0000-000000000000', p_lat, p_lng, least(p_precisao, 99999));
  end if;
end $$;

-- Foto de quem recebeu: o entregador sem login envia só para a pasta do token de uma rota que vale.
create or replace function public.brindes_rota_foto_pode(p_nome text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from brindes_rotas r join brindes_campanhas c on c.id = r.campanha_id
    where (storage.foldername(p_nome))[1] = r.empresa_id::text and (storage.foldername(p_nome))[2] = 'entregas-rota'
      and (storage.foldername(p_nome))[3] = r.link_token and r.link_ativo and not c.encerrada)
$$;
drop policy if exists brindes_rota_foto on storage.objects;
create policy brindes_rota_foto on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'brindes' and public.brindes_rota_foto_pode(name));

do $$ declare f text; begin
  foreach f in array array['brindes_rota_pub(text)','brindes_rota_pub_identificar(text,text,text)',
    'brindes_rota_pub_entregar(text,uuid,text,text,text,double precision,double precision)','brindes_rota_pub_nao_entregue(text,uuid,text,text)',
    'brindes_rota_pub_saiu(text)','brindes_rota_pub_posicao(text,double precision,double precision,double precision)','brindes_rota_foto_pode(text)'] loop
    execute 'revoke all on function public.' || f || ' from public';
    execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
end $$;

commit;
