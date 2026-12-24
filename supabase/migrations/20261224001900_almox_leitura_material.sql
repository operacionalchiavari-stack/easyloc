-- Conferência geral (24/12/2026): ler/digitar o código de um material na Saída punha no carrinho um item sem nome,
-- sem saldo e com valor zero. O 2º select into do registro trocava os nomes das colunas (codigo, nome…) e a tela
-- esperava kind/label/material_id. Agora as colunas têm nome.
create or replace function public.resolve_warehouse_scan(p_code text)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_emp uuid := public.almox_empresa(); v_code text := upper(trim(p_code)); v record;
begin
  if public.almox_funcionario() is null then raise exception 'Sessão inválida.' using errcode = '42501'; end if;
  v_code := regexp_replace(v_code, '^ACERVO[:;ÇC]ALM[:;ÇC]', '');
  select 'location'::text kind, l.id entity_id, null::uuid material_id, l.codigo code, l.nome label, 1::numeric units_per_scan,
         null::numeric current_quantity, l.id location_id, l.codigo location_code, null::text batch
    into v from public.warehouse_locations l where l.empresa_id = v_emp and l.ativo and upper(l.codigo) = v_code;
  if found then return to_jsonb(v); end if;
  select 'material'::text kind, m.id entity_id, m.id material_id, m.codigo code, m.nome label, 1::numeric units_per_scan,
         m.quantidade_disponivel current_quantity, m.location_id location_id, m.localizacao location_code, m.lote batch
    into v from public.warehouse_materials m where m.empresa_id = v_emp and (upper(m.codigo) = v_code or upper(coalesce(m.qr_code, '')) = v_code);
  return case when found then to_jsonb(v) else null end;
end $function$;
