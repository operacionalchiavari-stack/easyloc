-- Brindes (14/12/2026): a página pública da rota mostra a foto do kit (antes, um emoji de presente).
-- As fotos dos kits ficam no bucket privado "brindes"; quem abre a rota sem login pode ver (link assinado)
-- só as fotos que são de um kit de campanha não encerrada. As fotos das entregas continuam fechadas.
begin;

create or replace function public.brindes_foto_kit_publica(p_nome text)
returns boolean language sql stable security definer set search_path = public as $$
  select 'kits' = any(storage.foldername(p_nome)) and exists(
    select 1 from brindes_kits k join brindes_campanhas c on c.id = k.campanha_id
     where not c.encerrada and k.fotos @> jsonb_build_array(jsonb_build_object('path', p_nome)))
$$;
revoke all on function public.brindes_foto_kit_publica(text) from public;
grant execute on function public.brindes_foto_kit_publica(text) to anon, authenticated;

drop policy if exists brindes_kit_foto_publica on storage.objects;
create policy brindes_kit_foto_publica on storage.objects for select to anon
  using (bucket_id = 'brindes' and public.brindes_foto_kit_publica(name));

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
      'referencia', p.referencia, 'ausencia', p.ausencia, 'lat', p.lat, 'lng', p.lng, 'kit', k.nome, 'kit_foto', k.fotos->0->>'path',
      'status', p.entrega_status, 'recebido_por', p.recebido_por, 'entregue_em', p.entregue_em, 'motivo', p.nao_entregue_motivo,
      'outro_endereco', p.principal_id is not null) order by p.rota_ordem nulls last, p.nome), '[]'::jsonb)
     from brindes_pessoas p left join brindes_kits k on k.id = p.kit_id where p.rota_id = r.id and p.status = 'lista'));
end $$;

commit;
