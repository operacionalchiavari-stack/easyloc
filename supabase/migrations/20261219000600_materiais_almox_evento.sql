-- Materiais do Almoxarifado que acompanham itens e kits no evento (parafuso, sargento, lona...): 19/12/2026.
-- * kit_almox_materiais passa a valer para qualquer item (kit_id = item ou kit).
-- * warehouse_materials.volta_evento: volta do evento (tem conferência de retorno) ou é gasto.
-- * pedido_almox_materiais: quanto saiu e quanto voltou de cada material em cada pedido. O saldo muda por almox_estoque_mover.
alter table public.warehouse_materials add column if not exists volta_evento boolean not null default false;
update public.warehouse_materials w set volta_evento = true
 where not volta_evento and exists (select 1 from kit_almox_materiais k where k.material_id = w.id);

create table if not exists public.pedido_almox_materiais (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  pedido_id uuid not null references public.separacoes_pedidos(id) on delete cascade,
  material_id uuid not null references public.warehouse_materials(id) on delete cascade,
  separado numeric not null default 0 check (separado >= 0),
  retornado numeric not null default 0 check (retornado >= 0),
  perdido numeric not null default 0 check (perdido >= 0),
  primeira_contagem numeric,
  motivo_perda text,
  separado_por uuid, separado_por_nome text, separado_em timestamptz,
  retorno_por uuid, retorno_por_nome text, retorno_em timestamptz,
  unique (pedido_id, material_id),
  check (retornado + perdido <= separado)
);
create index if not exists pedido_almox_materiais_empresa on public.pedido_almox_materiais (empresa_id, material_id);
alter table public.pedido_almox_materiais enable row level security;
drop policy if exists ler on public.pedido_almox_materiais;
create policy ler on public.pedido_almox_materiais for select to authenticated using (public.eh_membro_empresa(empresa_id));
drop policy if exists seguranca_2fa on public.pedido_almox_materiais;
create policy seguranca_2fa on public.pedido_almox_materiais as restrictive for all to authenticated using ((select public.seguranca_2fa_ok()));
revoke insert, update, delete on public.pedido_almox_materiais from anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pedido_almox_materiais') then
    alter publication supabase_realtime add table public.pedido_almox_materiais;
  end if;
end $$;

-- Quanto cada pedido reservado precisa de cada material: ligação do próprio item/kit + a das peças do kit.
create or replace function public.almox_evento_necessidade(p_empresa uuid)
returns table (pedido_id uuid, material_id uuid, necessario numeric)
language sql stable security definer set search_path to 'public' as $$
  with linhas as (
    select s.separacao_pedido_id pid, s.item_id, sum(s.quantidade_solicitada)::numeric q
      from separacoes_itens s join separacoes_pedidos p on p.id = s.separacao_pedido_id
     where p.empresa_id = p_empresa and p.status_comercial in ('aprovado', 'enviado', 'finalizado') and coalesce(p.status, '') <> 'cancelado'
       and coalesce(p.observacoes->>'teste_cronograma', '') <> 'true'
     group by 1, 2
  ), pecas as (
    select pid, item_id, q from linhas
    union all
    select l.pid, k.item_id, l.q * k.quantidade from linhas l join kit_itens k on k.kit_id = l.item_id
  )
  select c.pid, x.material_id, sum(c.q * x.quantidade) from pecas c join kit_almox_materiais x on x.kit_id = c.item_id and x.empresa_id = p_empresa
   group by 1, 2
$$;
revoke all on function public.almox_evento_necessidade(uuid) from public, anon, authenticated;

-- Peças que saíram e ainda vão voltar (não são falta de estoque).
create or replace function public.almox_em_evento(p_material uuid) returns numeric
language sql stable security definer set search_path to 'public' as $$
  select coalesce(sum(m.separado - m.retornado - m.perdido), 0) from pedido_almox_materiais m
    join warehouse_materials w on w.id = m.material_id and w.volta_evento where m.material_id = p_material
$$;
revoke all on function public.almox_em_evento(uuid) from public, anon, authenticated;

-- Compra automática (mínimo → ideal): o que está no evento e volta não conta como falta.
do $$ declare d text; begin
  d := pg_get_functiondef('public.almox_avaliar_material(public.warehouse_materials)'::regprocedure);
  if d !~ 'almox_em_evento' then
    if d !~ 'atual numeric := coalesce\(m\.quantidade_disponivel, 0\);' then raise exception 'almox_avaliar_material mudou: revisar'; end if;
    execute replace(d, 'atual numeric := coalesce(m.quantidade_disponivel, 0);', 'atual numeric := coalesce(m.quantidade_disponivel, 0) + public.almox_em_evento(m.id);');
  end if;
end $$;

create or replace function public.almox_evento_pode(p_empresa uuid, p_editar boolean) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.eh_membro_empresa(p_empresa) and public.operacao_pode(p_empresa, case when p_editar then 'estoque.almoxarifado.movimentar' else 'estoque.almoxarifado.visualizar' end)
$$;
revoke all on function public.almox_evento_pode(uuid, boolean) from public, anon;
grant execute on function public.almox_evento_pode(uuid, boolean) to authenticated;

-- ===== Cadastro do item / kit =====
create or replace function public.item_almox_materiais(p_empresa uuid, p_item uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.eh_membro_empresa(p_empresa) then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'pode', public.operacao_pode(p_empresa, 'estoque.itens.editar'),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('material_id', w.id, 'codigo', w.codigo, 'nome', w.nome, 'unidade', w.unidade,
        'saldo', w.quantidade_disponivel, 'volta', w.volta_evento, 'quantidade', k.quantidade) order by w.nome)
      from kit_almox_materiais k join warehouse_materials w on w.id = k.material_id where k.empresa_id = p_empresa and k.kit_id = p_item), '[]'::jsonb),
    'das_pecas', coalesce((select jsonb_agg(jsonb_build_object('nome', w.nome, 'quantidade', k.quantidade * c.quantidade, 'peca', i.descricao_total) order by w.nome)
      from kit_itens c join kit_almox_materiais k on k.kit_id = c.item_id and k.empresa_id = p_empresa
      join warehouse_materials w on w.id = k.material_id join itens i on i.id = c.item_id where c.kit_id = p_item), '[]'::jsonb));
end $$;

create or replace function public.item_almox_buscar(p_empresa uuid, p_termo text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.eh_membro_empresa(p_empresa) then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x)) from (
    select w.id material_id, w.codigo, w.nome, w.unidade, w.quantidade_disponivel saldo, w.volta_evento volta from warehouse_materials w
     where w.empresa_id = p_empresa and w.status <> 'inativo'
       and not exists (select 1 from regexp_split_to_table(lower(btrim(coalesce(p_termo, ''))), '\s+') t(p) where p <> ''
                        and translate(lower(w.codigo || ' ' || w.nome), 'áàâãéêíóôõúüç', 'aaaaeeiooouuc') not like '%' || translate(p, 'áàâãéêíóôõúüç%_\', 'aaaaeeiooouuc') || '%')
     order by w.nome limit 15) x), '[]'::jsonb);
end $$;

-- p_itens = lista completa [{material_id, quantidade, volta}]; o que não vier é retirado.
create or replace function public.item_almox_salvar(p_empresa uuid, p_item uuid, p_itens jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare r jsonb; m uuid; q numeric; ids uuid[] := '{}';
begin
  if not public.eh_membro_empresa(p_empresa) or not public.operacao_pode(p_empresa, 'estoque.itens.editar') then raise exception 'Sem permissão para editar itens.' using errcode = '42501'; end if;
  if not exists (select 1 from itens where id = p_item and empresa_id = p_empresa) then raise exception 'Item não encontrado.'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    m := (r->>'material_id')::uuid; q := (r->>'quantidade')::numeric;
    if q is null or q <= 0 or q > 100000 then raise exception 'Informe a quantidade de cada material.'; end if;
    if m = any (ids) then raise exception 'O mesmo material aparece duas vezes.'; end if;
    if not exists (select 1 from warehouse_materials where id = m and empresa_id = p_empresa) then raise exception 'Material não encontrado no Almoxarifado.'; end if;
    ids := ids || m;
    insert into kit_almox_materiais (empresa_id, kit_id, material_id, quantidade) values (p_empresa, p_item, m, q)
      on conflict (kit_id, material_id) do update set quantidade = excluded.quantidade;
    if r ? 'volta' then update warehouse_materials set volta_evento = (r->>'volta')::boolean where id = m and volta_evento is distinct from (r->>'volta')::boolean; end if;
  end loop;
  delete from kit_almox_materiais where empresa_id = p_empresa and kit_id = p_item and not (material_id = any (ids));
  return public.item_almox_materiais(p_empresa, p_item);
end $$;

create or replace function public.almox_material_volta(p_material uuid, p_volta boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
declare e uuid;
begin
  select empresa_id into e from warehouse_materials where id = p_material;
  if e is null or not public.almox_evento_pode(e, true) then raise exception 'Sem permissão para editar material.' using errcode = '42501'; end if;
  update warehouse_materials set volta_evento = coalesce(p_volta, false) where id = p_material;
end $$;

-- ===== Almoxarifado › Eventos =====
create or replace function public.almox_evento_lista(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.almox_evento_pode(p_empresa, false) then raise exception 'Sem acesso ao Almoxarifado.' using errcode = '42501'; end if;
  return coalesce((
    with nec as (select * from public.almox_evento_necessidade(p_empresa)),
    base as (
      select coalesce(n.pedido_id, m.pedido_id) pid, coalesce(n.material_id, m.material_id) mid, coalesce(n.necessario, 0) necessario,
             coalesce(m.separado, 0) separado, coalesce(m.retornado, 0) retornado, coalesce(m.perdido, 0) perdido,
             m.motivo_perda, m.separado_por_nome, m.separado_em, m.retorno_por_nome, m.retorno_em
        from nec n full join (select * from pedido_almox_materiais where empresa_id = p_empresa) m on m.pedido_id = n.pedido_id and m.material_id = n.material_id
    ), ped as (
      select p.*, coalesce(p.data_entrega, p.data_evento) ini, coalesce(p.data_coleta, p.data_evento_fim, p.data_evento) fim,
             (p.status_comercial in ('aprovado', 'enviado', 'finalizado') and coalesce(p.status, '') <> 'cancelado') ativo,
             (p.operacao->'descarregamento'->>'concluido_em' is not null or p.operacao->'retorno'->>'concluido_em' is not null or p.encerrado_operacional_em is not null) voltou
        from separacoes_pedidos p where p.empresa_id = p_empresa and p.id in (select pid from base)
    ), lin as (
      select b.*, w.codigo, w.nome, w.unidade, w.foto_url, w.quantidade_disponivel saldo, w.volta_evento, pd.ativo,
             case when w.volta_evento or not pd.ativo then b.separado - b.retornado - b.perdido else 0 end fora,
             case when pd.ativo and pd.fim >= hoje and not pd.voltou then greatest(b.necessario - b.separado, 0) else 0 end a_separar
        from base b join warehouse_materials w on w.id = b.mid join ped pd on pd.id = b.pid
    ), grp as (
      select l.pid, sum(l.a_separar) a_separar, sum(l.fora) fora, sum(l.separado) separado, sum(l.perdido) perdido, max(l.retorno_em) retorno_em,
             jsonb_agg(jsonb_build_object('material_id', l.mid, 'codigo', l.codigo, 'nome', l.nome, 'unidade', l.unidade, 'foto', l.foto_url, 'saldo', l.saldo,
               'volta', l.volta_evento or not l.ativo, 'necessario', l.necessario, 'separado', l.separado, 'retornado', l.retornado, 'perdido', l.perdido,
               'fora', l.fora, 'motivo', l.motivo_perda, 'separado_por', l.separado_por_nome, 'retorno_por', l.retorno_por_nome) order by l.nome) materiais
        from lin l group by l.pid
    )
    select jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero_pedido, 'cliente', p.cliente_nome, 'local', p.local_nome,
        'foto', (select c.catalogo_logo_url from clientes_empresas c where c.empresa_id = p_empresa and c.id = p.cliente_id),
        'entrega', p.ini, 'coleta', p.fim, 'cancelado', not p.ativo, 'retorno_em', g.retorno_em, 'perdido', g.perdido, 'materiais', g.materiais,
        'fase', case when g.fora > 0 and (p.voltou or not p.ativo or p.fim <= hoje) then 'retorno'
                     when g.a_separar > 0 then 'separar' when g.fora > 0 then 'evento' else 'concluido' end)
      order by p.ini, p.numero_pedido)
    from grp g join ped p on p.id = g.pid
   where g.a_separar > 0 or g.fora > 0 or (g.separado > 0 and p.fim >= hoje - 60)), '[]'::jsonb);
end $$;

-- p_itens [{material_id, quantidade}]: quantidade TOTAL separada (pode diminuir enquanto não houver retorno).
create or replace function public.almox_evento_separar(p_pedido uuid, p_itens jsonb) returns void
language plpgsql security definer set search_path to 'public' as $$
declare p separacoes_pedidos; r jsonb; q numeric; m pedido_almox_materiais; w warehouse_materials; nec numeric; dif numeric; obs text; eu text;
begin
  select * into p from separacoes_pedidos where id = p_pedido;
  if p.id is null or not public.almox_evento_pode(p.empresa_id, true) then raise exception 'Sem permissão para separar materiais.' using errcode = '42501'; end if;
  if p.status_comercial not in ('aprovado', 'enviado', 'finalizado') or coalesce(p.status, '') = 'cancelado' then raise exception 'Só pedidos reservados são separados.'; end if;
  eu := public.almox_nome_func(auth.uid()); obs := 'Pedido ' || coalesce(p.numero_pedido, '') || ' · ' || coalesce(p.cliente_nome, '');
  for r in select * from jsonb_array_elements(p_itens) loop
    q := (r->>'quantidade')::numeric;
    if q is null or q < 0 then raise exception 'Quantidade inválida.'; end if;
    select * into w from warehouse_materials where id = (r->>'material_id')::uuid and empresa_id = p.empresa_id;
    if w.id is null then raise exception 'Material não encontrado.'; end if;
    insert into pedido_almox_materiais (empresa_id, pedido_id, material_id) values (p.empresa_id, p.id, w.id) on conflict (pedido_id, material_id) do nothing;
    select * into m from pedido_almox_materiais where pedido_id = p.id and material_id = w.id for update;
    select n.necessario into nec from public.almox_evento_necessidade(p.empresa_id) n where n.pedido_id = p.id and n.material_id = w.id;
    if q > greatest(coalesce(nec, 0), m.separado) then raise exception '%: o pedido leva %.', w.nome, trim_scale(coalesce(nec, 0)); end if;
    if q < m.retornado + m.perdido then raise exception '%: parte deste material já foi conferida no retorno.', w.nome; end if;
    dif := q - m.separado;
    if dif = 0 then continue; end if;
    update pedido_almox_materiais set separado = q, separado_por = auth.uid(), separado_por_nome = eu, separado_em = now() where id = m.id;
    perform public.almox_estoque_mover(p.empresa_id, w.id::text, abs(dif), case when dif > 0 then 'saida' else 'entrada' end, null, 'evento', null, null, null,
      obs || case when dif > 0 then ' · saída para o evento' else ' · separação corrigida' end);
  end loop;
  delete from pedido_almox_materiais where pedido_id = p.id and separado = 0;
end $$;

-- Conferência de retorno: p_itens [{material_id, voltou, primeira, motivo}]. Falta = perda (motivo obrigatório).
create or replace function public.almox_evento_retorno(p_pedido uuid, p_itens jsonb) returns void
language plpgsql security definer set search_path to 'public' as $$
declare p separacoes_pedidos; r jsonb; q numeric; m pedido_almox_materiais; w warehouse_materials; falta numeric; resta numeric; eu text;
begin
  select * into p from separacoes_pedidos where id = p_pedido;
  if p.id is null or not public.almox_evento_pode(p.empresa_id, true) then raise exception 'Sem permissão para conferir o retorno.' using errcode = '42501'; end if;
  eu := public.almox_nome_func(auth.uid());
  for r in select * from jsonb_array_elements(p_itens) loop
    q := (r->>'voltou')::numeric;
    select * into m from pedido_almox_materiais where pedido_id = p.id and material_id = (r->>'material_id')::uuid for update;
    if m.id is null then raise exception 'Este material não saiu neste pedido.'; end if;
    select * into w from warehouse_materials where id = m.material_id;
    resta := m.separado - m.retornado - m.perdido;
    if resta <= 0 then raise exception '%: o retorno já foi conferido.', w.nome; end if;
    if q is null or q < 0 then raise exception '%: informe quanto voltou.', w.nome; end if;
    if q > resta then raise exception '%: voltou mais do que saiu. Confira a contagem.', w.nome; end if;
    falta := resta - q;
    if falta > 0 and length(btrim(coalesce(r->>'motivo', ''))) < 3 then raise exception '%: informe o que aconteceu com o que faltou.', w.nome; end if;
    update pedido_almox_materiais set retornado = retornado + q, perdido = perdido + falta, primeira_contagem = coalesce((r->>'primeira')::numeric, q),
      motivo_perda = case when falta > 0 then btrim(r->>'motivo') else motivo_perda end, retorno_por = auth.uid(), retorno_por_nome = eu, retorno_em = now() where id = m.id;
    if q > 0 then
      perform public.almox_estoque_mover(p.empresa_id, w.id::text, q, 'entrada', null, 'retorno_evento', null, null, null,
        'Pedido ' || coalesce(p.numero_pedido, '') || ' · ' || coalesce(p.cliente_nome, '') || ' · voltou do evento');
    end if;
    if falta > 0 then
      select * into w from warehouse_materials where id = m.material_id;
      perform public.almox_avaliar_material(w); -- a perda pode deixar o material abaixo do mínimo
    end if;
  end loop;
end $$;

create or replace function public.almox_evento_apareceu(p_pedido uuid, p_material uuid, p_quantidade numeric) returns void
language plpgsql security definer set search_path to 'public' as $$
declare m pedido_almox_materiais; n text;
begin
  select * into m from pedido_almox_materiais where pedido_id = p_pedido and material_id = p_material for update;
  if m.id is null or not public.almox_evento_pode(m.empresa_id, true) then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if coalesce(p_quantidade, 0) <= 0 or p_quantidade > m.perdido then raise exception 'Informe até % que faltaram.', trim_scale(m.perdido); end if;
  update pedido_almox_materiais set perdido = perdido - p_quantidade, retornado = retornado + p_quantidade where id = m.id;
  select numero_pedido into n from separacoes_pedidos where id = p_pedido;
  perform public.almox_estoque_mover(m.empresa_id, p_material::text, p_quantidade, 'entrada', null, 'retorno_evento', null, null, null, 'Pedido ' || coalesce(n, '') || ' · apareceu depois do retorno');
end $$;

-- ===== Falta para os próximos 30 dias → Compras (Necessidades operacionais, origem evento_faltando) =====
-- Material que volta: compara o total (estoque + o que está em evento) com os eventos que se cruzam. Material gasto: consome na ordem das entregas.
create or replace function public.almox_evento_compras_sincronizar(p_empresa uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date; d record; reg compras_registros; prox bigint; ativos text[] := '{}'; v_falta numeric;
begin
  perform pg_advisory_xact_lock(hashtextextended('almox_evento_compras:' || p_empresa::text, 0));
  for d in
    with nec as (
      select n.pedido_id, n.material_id, n.necessario, coalesce(m.separado, 0) separado, coalesce(p.data_entrega, p.data_evento) ini,
             coalesce(p.data_coleta, p.data_evento_fim, p.data_evento) fim, p.numero_pedido, p.cliente_nome, p.local_nome
        from public.almox_evento_necessidade(p_empresa) n join separacoes_pedidos p on p.id = n.pedido_id
        left join pedido_almox_materiais m on m.pedido_id = n.pedido_id and m.material_id = n.material_id
       where p.encerrado_operacional_em is null and coalesce(p.data_coleta, p.data_evento_fim, p.data_evento) >= hoje
    ), conta as (
      select a.*, w.codigo, w.nome, w.unidade, w.quantidade_disponivel saldo,
        case when w.volta_evento
          then (select coalesce(sum(b.necessario), 0) from nec b where b.material_id = a.material_id and b.ini <= a.ini and b.fim >= a.ini
                  and (b.ini, b.numero_pedido, b.pedido_id) <= (a.ini, a.numero_pedido, a.pedido_id)) - (w.quantidade_disponivel + public.almox_em_evento(w.id))
          else (select coalesce(sum(greatest(b.necessario - b.separado, 0)), 0) from nec b where b.material_id = a.material_id
                  and (b.ini, b.numero_pedido, b.pedido_id) <= (a.ini, a.numero_pedido, a.pedido_id)) - w.quantidade_disponivel end excesso
        from nec a join warehouse_materials w on w.id = a.material_id and w.status <> 'inativo')
    select *, least(greatest(necessario - separado, 0), greatest(excesso, 0)) falta from conta where ini <= hoje + 30 order by ini, numero_pedido
  loop
    v_falta := d.falta;
    select * into reg from compras_registros where empresa_id = p_empresa and tipo = 'necessidade' and dados->>'origem' = 'evento_faltando'
      and dados->>'pedido_id' = d.pedido_id::text and dados->>'material_id' = d.material_id::text and status <> 'cancelada' order by created_at desc limit 1 for update;
    if v_falta > 0 or (reg.id is not null and reg.status <> 'pendente') then ativos := ativos || (d.pedido_id::text || '|' || d.material_id::text); end if;
    if reg.id is not null then
      if v_falta > 0 and reg.status = 'pendente' and coalesce((reg.dados->>'quantidade_comprada')::numeric, 0) = 0 and (reg.dados->>'quantidade')::numeric is distinct from v_falta then
        update compras_registros set dados = dados || jsonb_build_object('quantidade', v_falta, 'quantidade_faltante', v_falta, 'estoque_almoxarifado', d.saldo), updated_at = now() where id = reg.id;
      end if;
      continue;
    end if;
    if v_falta <= 0 then continue; end if;
    perform pg_advisory_xact_lock(hashtextextended('compras:' || p_empresa::text, 0));
    select coalesce(max(numero), 0) + 1 into prox from compras_registros where empresa_id = p_empresa and tipo = 'necessidade';
    insert into compras_registros (empresa_id, tipo, numero, status, dados) values (p_empresa, 'necessidade', prox, 'pendente', jsonb_build_object(
      'origem', 'evento_faltando', 'pcp_status', 'published', 'solicitante_nome', 'Automático (pedido ' || d.numero_pedido || ')',
      'material_id', d.material_id, 'material_codigo', d.codigo, 'material_nome', d.nome, 'unidade', coalesce(nullif(d.unidade, ''), 'un'),
      'quantidade', v_falta, 'quantidade_faltante', v_falta, 'quantidade_comprada', 0, 'estoque_almoxarifado', d.saldo,
      'pedido_id', d.pedido_id, 'order_number', d.numero_pedido, 'cliente_nome', d.cliente_nome, 'local_nome', d.local_nome, 'etapa_nome', 'Almoxarifado',
      'data_necessidade', greatest(hoje, d.ini - 3), 'observacao', 'Falta no Almoxarifado para os itens do pedido ' || d.numero_pedido || '.'));
  end loop;
  update compras_registros set status = 'cancelada', updated_at = now(), dados = dados || jsonb_build_object('cancelada_automatico', true,
      'motivo_cancelamento', 'O Almoxarifado já tem o suficiente ou o pedido não precisa mais deste material.')
   where empresa_id = p_empresa and tipo = 'necessidade' and dados->>'origem' = 'evento_faltando' and status = 'pendente'
     and coalesce((dados->>'quantidade_comprada')::numeric, 0) = 0
     and not ((coalesce(dados->>'pedido_id', '') || '|' || coalesce(dados->>'material_id', '')) = any (ativos));
end $$;
revoke all on function public.almox_evento_compras_sincronizar(uuid) from public, anon, authenticated;

create or replace function public.almox_evento_compras_rodar() returns void
language plpgsql security definer set search_path to 'public' as $$
declare e uuid; begin
  for e in select distinct empresa_id from kit_almox_materiais union select distinct empresa_id from compras_registros where dados->>'origem' = 'evento_faltando' and status = 'pendente' loop
    begin perform public.almox_evento_compras_sincronizar(e); exception when others then raise warning 'materiais do evento → compras: %', sqlerrm; end;
  end loop;
end $$;
revoke all on function public.almox_evento_compras_rodar() from public, anon, authenticated;

do $$ declare f text; begin
  foreach f in array array['item_almox_materiais(uuid,uuid)','item_almox_buscar(uuid,text)','item_almox_salvar(uuid,uuid,jsonb)','almox_material_volta(uuid,boolean)',
    'almox_evento_lista(uuid)','almox_evento_separar(uuid,jsonb)','almox_evento_retorno(uuid,jsonb)','almox_evento_apareceu(uuid,uuid,numeric)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
select cron.schedule('almox-evento-compras', '*/15 * * * *', 'select public.almox_evento_compras_rodar()');
