-- Dez/2026, quatro pedidos do usuário:
-- 1) Cadastro de Locais: foto/vídeo da entrada e vídeo do caminho do caminhão até o evento (para a logística),
--    vinculados ao local e mostrados no pedido, no Painel Logístico e no App do Montador.
-- 2) Cancelamentos: o "Não vai fechar" passa a gravar em que situação o pedido estava (status_anterior).
-- 3) Parâmetros › Comercial: valor mínimo do pedido por faixa de distância.
-- 4) Link de pagamento: nome e CPF de quem paga, pedidos antes de gerar o PIX (CPF cifrado pelo cofre).

-- 1) Mídia de acesso do local ------------------------------------------------------------------------------------
-- { entrada: [{url, path, tipo: 'foto'|'video', nome}], trajeto: [...] }
alter table public.locais_empresas add column if not exists midia_acesso jsonb not null default '{}'::jsonb;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('locais-midia', 'locais-midia', true, 209715200,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime','video/webm','video/3gpp','video/x-m4v'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists locais_midia_ler on storage.objects;
drop policy if exists locais_midia_inserir on storage.objects;
drop policy if exists locais_midia_alterar on storage.objects;
drop policy if exists locais_midia_apagar on storage.objects;
create policy locais_midia_ler on storage.objects for select to anon, authenticated using (bucket_id = 'locais-midia');
create policy locais_midia_inserir on storage.objects for insert to authenticated
  with check (bucket_id = 'locais-midia' and exists (select 1 from public.usuarios_empresas ue
    where ue.user_id = auth.uid() and ue.empresa_id::text = (storage.foldername(name))[1]));
create policy locais_midia_alterar on storage.objects for update to authenticated
  using (bucket_id = 'locais-midia' and exists (select 1 from public.usuarios_empresas ue
    where ue.user_id = auth.uid() and ue.empresa_id::text = (storage.foldername(name))[1]));
create policy locais_midia_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'locais-midia' and exists (select 1 from public.usuarios_empresas ue
    where ue.user_id = auth.uid() and ue.empresa_id::text = (storage.foldername(name))[1]));

-- App do Montador: a etapa leva a mídia do local ("midiaLocal")
do $$
declare d text := pg_get_functiondef('public.mont_dados(text, uuid)'::regprocedure);
begin
  if position('"midiaLocal"' in d) = 0 then
    d := replace(d, 'nullif(trim(l.particularidades), '''') particularidades,',
                    'nullif(trim(l.particularidades), '''') particularidades, nullif(l.midia_acesso, ''{}''::jsonb) "midiaLocal",');
    if position('"midiaLocal"' in d) = 0 then raise exception 'mont_dados: trecho das particularidades não encontrado'; end if;
    execute d;
  end if;
end $$;

-- 2) "Não vai fechar" grava a situação em que o pedido estava -----------------------------------------------------
create or replace function public.comercial_followup_nao_fechou(p_empresa uuid, p_tipo text, p_alvo uuid, p_motivo text, p_observacao text default null)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare cfg jsonb; nome text;
begin
  if auth.uid() is null or not eh_membro_empresa(p_empresa) or not seguranca_2fa_ok()
     or not (operacao_pode(p_empresa, 'comercial.pedidos.editar') or operacao_pode(p_empresa, 'comercial.pedidos.cancelar')) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not comercial_followup_alvo_ok(p_empresa, p_tipo, p_alvo) then raise exception 'Este pedido não está mais em negociação'; end if;
  cfg := comercial_followup_cfg(p_empresa);
  if not (cfg->'motivos') ? coalesce(p_motivo, '') then raise exception 'Escolha um motivo da lista'; end if;
  nome := comercial_followup_nome();
  insert into comercial_followup_encerrados(empresa_id, alvo_tipo, alvo_id, motivo, observacao, por_nome)
  values (p_empresa, p_tipo, p_alvo, p_motivo, nullif(btrim(coalesce(p_observacao, '')), ''), nome);
  if p_tipo = 'pedido' then
    update separacoes_pedidos
       set status_comercial = 'cancelado',
           observacoes = coalesce(observacoes, '{}'::jsonb) || jsonb_build_object('cancelamento', jsonb_build_object(
             'motivo', p_motivo, 'observacao', coalesce(p_observacao, ''), 'usuario', nome,
             'data', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'origem', 'acompanhamento',
             'status_anterior', status_comercial))
     where id = p_alvo and empresa_id = p_empresa;
  end if;
end $function$;

-- 3) Valor mínimo por distância --------------------------------------------------------------------------------
-- comercial_prod_config.config.minimo_km = { ativo, base: 'locacao'|'total', faixas: [{ ate_km (null = acima), valor }] }
create or replace function public.comercial_minimo_km(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not eh_membro_empresa(p_empresa) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return coalesce((select config->'minimo_km' from comercial_prod_config where empresa_id = p_empresa), '{"ativo":false,"base":"locacao","faixas":[]}'::jsonb);
end $$;

create or replace function public.comercial_minimo_km_salvar(p_empresa uuid, p_config jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare f jsonb; faixas jsonb := '[]'::jsonb; sem_limite int := 0; base text;
begin
  if auth.uid() is null or not eh_membro_empresa(p_empresa) or not seguranca_2fa_ok()
     or not operacao_pode(p_empresa, 'configuracoes.empresa.editar') then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  base := case when p_config->>'base' = 'total' then 'total' else 'locacao' end;
  for f in select * from jsonb_array_elements(coalesce(p_config->'faixas', '[]'::jsonb)) loop
    if f->>'ate_km' is not null and (f->>'ate_km')::numeric <= 0 then raise exception 'A distância de cada faixa precisa ser maior que zero'; end if;
    if coalesce((f->>'valor')::numeric, -1) < 0 then raise exception 'Informe o valor mínimo de cada faixa'; end if;
    if f->>'ate_km' is null then sem_limite := sem_limite + 1; end if;
    faixas := faixas || jsonb_build_array(jsonb_build_object('ate_km', (f->>'ate_km')::numeric, 'valor', round((f->>'valor')::numeric, 2)));
  end loop;
  if sem_limite > 1 then raise exception 'Só uma faixa pode ficar sem limite de km'; end if;
  insert into comercial_prod_config(empresa_id) values (p_empresa) on conflict do nothing;
  update comercial_prod_config set config = config || jsonb_build_object('minimo_km',
    jsonb_build_object('ativo', coalesce((p_config->>'ativo')::boolean, false), 'base', base, 'faixas', faixas))
   where empresa_id = p_empresa;
end $$;

revoke all on function public.comercial_minimo_km(uuid), public.comercial_minimo_km_salvar(uuid, jsonb) from public, anon;
grant execute on function public.comercial_minimo_km(uuid), public.comercial_minimo_km_salvar(uuid, jsonb) to authenticated;

-- 4) Quem pagou pelo link ----------------------------------------------------------------------------------------
-- pagador_documento vem cifrado pelo cofre (contexto pagador:<empresa>); a tela mostra pagador_mascara.
alter table public.payment_gateway_payments
  add column if not exists pagador_nome text,
  add column if not exists pagador_documento text,
  add column if not exists pagador_mascara text;
alter table public.payment_gateway_payments drop constraint if exists payment_gateway_payments_pagador_cofre;
alter table public.payment_gateway_payments add constraint payment_gateway_payments_pagador_cofre
  check (pagador_documento is null or pagador_documento like 'cofre:v1:%');

notify pgrst, 'reload schema';
