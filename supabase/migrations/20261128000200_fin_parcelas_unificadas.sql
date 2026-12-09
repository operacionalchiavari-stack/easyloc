-- Financeiro sem a divisão Locação / Frete / Montagem (28/11/2026, etapa 2 do recebimento por CNPJ).
-- Cada parcela do pedido vira UMA conta a receber (componente 'pedido') com o valor total da parcela. A DRE continua
-- separando locação, frete e montagem pela proporção do pedido: fin_receber.rateio = [{componente, categoria_id, fator}]
-- e a visão fin_receber_dre abre cada conta nas partes. Parcelas já pagas ficam como estão (contas de uma divisão,
-- guardadas no pedido com "fin_parcela"), as em aberto foram somadas por vencimento.

alter table public.fin_receber drop constraint if exists fin_receber_componente_check;
alter table public.fin_receber add constraint fin_receber_componente_check check (componente = any (array['locacao','frete','montagem','outro','pedido']));
alter table public.fin_receber add column if not exists rateio jsonb;

create or replace view public.fin_receber_dre with (security_invoker = true) as
select r.id, r.empresa_id, r.origem, r.grupo, r.pedido_id, r.pedido_numero, coalesce(x.comp, r.componente) componente,
       r.cliente_id, r.cliente_nome, r.documento, r.descricao, r.emissao, r.competencia, r.vencimento,
       r.valor * x.f valor, r.recebido * x.f recebido, r.parcela, r.parcelas, r.forma, r.conta_id, r.conta_manual,
       coalesce(x.cat, r.categoria_id) categoria_id, r.centro_custo_id, r.status, r.observacoes, r.created_at, r.updated_at,
       r.aberto * x.f aberto, r.programado_para, x.f fator
  from public.fin_receber r
  cross join lateral (
    select nullif(e->>'componente', '') comp, nullif(e->>'categoria_id', '')::uuid cat, coalesce((e->>'fator')::numeric, 1) f
      from jsonb_array_elements(case when jsonb_typeof(r.rateio) = 'array' and jsonb_array_length(r.rateio) > 0 then r.rateio else '[{"fator":1}]'::jsonb end) e) x;
grant select on public.fin_receber_dre to authenticated;

-- Proporção de locação / frete / montagem de um pedido, já com os descontos de cada área e os abatimentos (BV,
-- crédito), na mesma ordem da tela do pedido: o que sobra de cada divisão é o que a parcela recebe dela.
create or replace function public.fin_pedido_rateio(p separacoes_pedidos)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_total numeric := coalesce(p.valor_total, 0); v_val jsonb := p.observacoes->'valores'; cfg jsonb := coalesce(p.observacoes->'pagamento_config', '{}');
  e numeric[]; d jsonb := '{}'; restante numeric; parte numeric; i int; soma numeric; v_r jsonb := '[]'; comps text[] := array['locacao','frete','montagem'];
begin
  if v_total <= 0 then return null; end if;
  if v_val is not null and jsonb_typeof(v_val) = 'object' then
    e := array[coalesce((v_val->>'locacao')::numeric, 0), coalesce((v_val->>'frete')::numeric, 0), coalesce((v_val->>'montagem')::numeric, 0)];
  else
    e := array[0, fin_moeda(p.observacoes->'logistica_snapshot'->>'resumoFrete'), fin_moeda(p.observacoes->'logistica_snapshot'->>'resumoMontagem')];
  end if;
  e[2] := greatest(least(e[2], v_total), 0); e[3] := greatest(least(e[3], v_total - e[2]), 0);
  if abs(e[1] + e[2] + e[3] - v_total) > .01 then e[1] := greatest(v_total - e[2] - e[3], 0); end if;
  begin d := coalesce(pedido_descontos_areas(cfg), '{}'); exception when others then d := '{}'; end;
  e[1] := greatest(e[1] - coalesce((d->>'locacao')::numeric, 0) - coalesce((d->>'customizacao')::numeric, 0), 0);
  e[2] := greatest(e[2] - coalesce((d->>'frete')::numeric, 0), 0); e[3] := greatest(e[3] - coalesce((d->>'montagem')::numeric, 0), 0);
  begin
    restante := greatest(pedido_valor_financeiro(cfg->>'descontoBV'), 0) + greatest(pedido_valor_financeiro(cfg->>'abatidoBV'), 0)
      + greatest(pedido_valor_financeiro(cfg->>'creditoCliente'), 0) + greatest(pedido_valor_financeiro(cfg->>'descontoBvPedido'), 0);
  exception when others then restante := 0; end;
  for i in 1..3 loop parte := least(e[i], restante); e[i] := e[i] - parte; restante := restante - parte; end loop;
  -- parcelas antigas de uma divisão (pagas antes da mudança) já cobrem parte dela: o resto vai para as parcelas do pedido
  if jsonb_typeof(p.observacoes->'parcelas_financeiras') = 'array' then
    for i in 1..3 loop
      e[i] := greatest(e[i] - coalesce((select sum(nullif(x->>'valor', '')::numeric) from jsonb_array_elements(p.observacoes->'parcelas_financeiras') x where x->>'componente' = comps[i]), 0), 0);
    end loop;
  end if;
  soma := e[1] + e[2] + e[3];
  if soma <= 0 then return jsonb_build_array(jsonb_build_object('componente', 'locacao', 'categoria_id', fin_categoria(p.empresa_id, 'locacao'), 'fator', 1)); end if;
  for i in 1..3 loop
    if e[i] > 0 then v_r := v_r || jsonb_build_object('componente', comps[i], 'categoria_id', fin_categoria(p.empresa_id, comps[i]), 'fator', round(e[i] / soma, 6)); end if;
  end loop;
  if jsonb_array_length(v_r) > 1 then
    v_r := jsonb_set(v_r, '{0,fator}', to_jsonb(round(1 - (select sum((x->>'fator')::numeric) from jsonb_array_elements(v_r) with ordinality a(x, o) where o > 1), 6)));
  end if;
  return v_r;
end $$;
revoke all on function public.fin_pedido_rateio(separacoes_pedidos) from public, anon, authenticated;

-- Contas a receber do pedido: uma por parcela. Parcela com "componente" locacao/frete/montagem é uma conta antiga de
-- uma divisão (paga antes da mudança) e fica como está, ligada pela posição gravada em "fin_parcela".
create or replace function public.fin_sincronizar_pedido(p_pedido uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  p separacoes_pedidos%rowtype; cfg fin_config%rowtype;
  v_parc jsonb; v_n int; v_i int; v_pv numeric; v_venc date; v_forma text; v_receb numeric; v_baixa_em date;
  v_partes jsonb := '[]'; v_comp text; v_pos jsonb := '{}'; v_qtd_uni int := 0; v_uni int := 0;
  v_alvos text[] := '{}'; v_x jsonb; v_id uuid; v_conta uuid; v_cat uuid; v_count int := 0; v_rateio jsonb;
  v_ja numeric; v_dif numeric; v_aberto numeric; v_conta_b uuid; v_nparc int;
begin
  select * into p from separacoes_pedidos where id = p_pedido;
  if not found then return 0; end if;
  perform fin_semear(p.empresa_id);
  select * into cfg from fin_config where empresa_id = p.empresa_id;

  if coalesce(p.status_comercial,'') not in ('aprovado','finalizado','enviado') then
    update fin_receber set status = 'cancelado', cancelado_em = now(), cancelamento_motivo = 'Pedido ' || coalesce(p.status_comercial, '') || ' (cancelado automaticamente)'
     where pedido_id = p.id and origem = 'pedido' and status in ('aberto') and recebido = 0;
    return 0;
  end if;
  if coalesce(p.valor_total, 0) <= 0 then return 0; end if;
  v_rateio := fin_pedido_rateio(p);

  v_parc := p.observacoes->'parcelas_financeiras';
  if v_parc is null or jsonb_typeof(v_parc) <> 'array' or jsonb_array_length(v_parc) = 0 then
    v_parc := jsonb_build_array(jsonb_build_object('numero', 1, 'valor', p.valor_total, 'vencimento', coalesce(p.data_evento, current_date)));
  end if;
  v_n := jsonb_array_length(v_parc);
  for v_i in 0 .. v_n - 1 loop
    if coalesce(nullif(v_parc->v_i->>'valor','')::numeric, 0) > 0 and coalesce(v_parc->v_i->>'componente','') not in ('locacao','frete','montagem') then v_qtd_uni := v_qtd_uni + 1; end if;
  end loop;

  for v_i in 0 .. v_n - 1 loop
    v_pv := coalesce(nullif(v_parc->v_i->>'valor','')::numeric, 0);
    if v_pv <= 0 then continue; end if;
    v_venc := coalesce(nullif(left(v_parc->v_i->>'vencimento', 10), '')::date, p.data_evento, current_date);
    v_forma := nullif(v_parc->v_i->>'metodo', '');
    v_receb := greatest(coalesce(nullif(v_parc->v_i->>'valor_recebido','')::numeric, 0), coalesce(nullif(v_parc->v_i->>'recebido','')::numeric, 0), coalesce(nullif(v_parc->v_i->>'baixado','')::numeric, 0));
    -- parcela antiga de uma divisão: o recebimento dela já está no Financeiro (nunca dá baixa de novo por aqui)
    if v_parc->v_i->>'componente' in ('locacao','frete','montagem') then v_receb := 0; end if;
    v_baixa_em := coalesce(nullif(left(v_parc->v_i->>'baixado_em', 10), '')::date, current_date);
    v_comp := v_parc->v_i->>'componente';
    if v_comp in ('locacao','frete','montagem') then
      v_pos := jsonb_set(v_pos, array[v_comp], to_jsonb(coalesce((v_pos->>v_comp)::int, 0) + 1));
      v_partes := v_partes || jsonb_build_object('comp', v_comp, 'parcela', coalesce(nullif(v_parc->v_i->>'fin_parcela','')::int, (v_pos->>v_comp)::int),
        'parcelas', null, 'valor', v_pv, 'venc', v_venc, 'forma', v_forma, 'receb', v_receb, 'baixa_em', v_baixa_em);
    else
      v_uni := v_uni + 1;
      v_partes := v_partes || jsonb_build_object('comp', 'pedido', 'parcela', v_uni, 'parcelas', v_qtd_uni,
        'valor', v_pv, 'venc', v_venc, 'forma', v_forma, 'receb', v_receb, 'baixa_em', v_baixa_em);
    end if;
  end loop;

  for v_x in select * from jsonb_array_elements(v_partes) loop
    v_comp := v_x->>'comp';
    v_alvos := v_alvos || ((v_x->>'parcela') || ':' || v_comp);
    v_conta := case v_comp when 'frete' then cfg.conta_frete when 'montagem' then cfg.conta_montagem else cfg.conta_locacao end;
    v_cat := fin_categoria(p.empresa_id, case when v_comp = 'pedido' then 'locacao' else v_comp end);
    v_nparc := nullif(v_x->>'parcelas', '')::int;
    select id into v_id from fin_receber where pedido_id = p.id and origem = 'pedido' and parcela = (v_x->>'parcela')::int and componente = v_comp and status <> 'cancelado';
    if v_id is null then
      insert into fin_receber(empresa_id, origem, grupo, pedido_id, pedido_numero, componente, cliente_id, cliente_nome, documento, descricao, emissao, competencia, vencimento, valor, parcela, parcelas, forma, conta_id, categoria_id, rateio, observacoes)
      values (p.empresa_id, 'pedido', p.id, p.id, p.numero_pedido, v_comp, p.cliente_id, p.cliente_nome, p.numero_pedido,
              case v_comp when 'locacao' then 'Locação' when 'frete' then 'Frete' when 'montagem' then 'Montagem' else 'Pedido' end || ' · ' || coalesce(p.tipo_evento, 'Evento'),
              current_date, coalesce(p.data_evento, (v_x->>'venc')::date), (v_x->>'venc')::date, (v_x->>'valor')::numeric, (v_x->>'parcela')::int, coalesce(v_nparc, 1), v_x->>'forma', v_conta, v_cat,
              case when v_comp = 'pedido' then v_rateio end, 'Gerado pelo pedido')
      returning id into v_id;
      v_count := v_count + 1;
    else
      update fin_receber set valor = case when recebido = 0 then (v_x->>'valor')::numeric else valor end,
             vencimento = case when recebido = 0 then (v_x->>'venc')::date else vencimento end,
             parcelas = coalesce(v_nparc, parcelas), pedido_numero = p.numero_pedido, cliente_id = p.cliente_id, cliente_nome = p.cliente_nome,
             forma = coalesce(v_x->>'forma', forma), competencia = coalesce(p.data_evento, competencia),
             rateio = case when v_comp = 'pedido' then v_rateio else rateio end,
             conta_id = case when conta_manual or recebido > 0 then conta_id else coalesce(v_conta, conta_id) end
       where id = v_id;
    end if;

    v_receb := coalesce((v_x->>'receb')::numeric, 0);
    if v_receb > 0 then
      select coalesce(sum(b.valor), 0) into v_ja from fin_baixas b where b.receber_id = v_id and b.origem = 'gateway' and b.estornado_em is null;
      v_dif := round(v_receb - v_ja, 2);
      select aberto, coalesce(cfg.conta_gateway, conta_id) into v_aberto, v_conta_b from fin_receber where id = v_id;
      v_dif := least(v_dif, coalesce(v_aberto, 0));
      if v_dif > 0.005 and v_conta_b is not null then
        perform fin_baixar_(p.empresa_id, 'receber', v_id, (v_x->>'baixa_em')::date, v_dif, 0, 0, 0, 0, v_conta_b, 'PIX', 'PIX recebido pelo gateway', 'gateway', null);
      end if;
    end if;
  end loop;

  update fin_receber set status = 'cancelado', cancelado_em = now(), cancelamento_motivo = 'Parcela do pedido alterada'
   where pedido_id = p.id and origem = 'pedido' and status <> 'cancelado' and recebido = 0
     and not ((parcela::text || ':' || componente) = any (v_alvos));
  return v_count;
end $$;

-- Parcela com recebimento não pode mudar de valor nem de vencimento
create or replace function public.pedido_conferir_parcelas_pagas(p_pedido uuid, pp jsonb)
returns void language plpgsql stable security definer set search_path = public as $$
declare t record; v_lista jsonb := pp->'observacoes'->'parcelas_financeiras'; v_parc jsonb;
begin
  if coalesce(jsonb_typeof(v_lista), '') <> 'array' then return; end if;
  for t in select * from fin_receber where pedido_id = p_pedido and origem = 'pedido' and status <> 'cancelado' and recebido > 0 and componente in ('locacao','frete','montagem','pedido') loop
    if t.componente = 'pedido' then
      select x into v_parc from (
        select x, row_number() over (order by ord) n from jsonb_array_elements(v_lista) with ordinality a(x, ord)
         where coalesce(x->>'componente', '') not in ('locacao','frete','montagem') and coalesce(nullif(x->>'valor', '')::numeric, 0) > 0) q
       where n = t.parcela;
    else
      select x into v_parc from (
        select x, coalesce(nullif(x->>'fin_parcela', '')::int, row_number() over (order by ord)::int) n from jsonb_array_elements(v_lista) with ordinality a(x, ord)
         where x->>'componente' = t.componente and coalesce(nullif(x->>'valor', '')::numeric, 0) > 0) q
       where n = t.parcela;
    end if;
    if v_parc is null
       or abs(coalesce(nullif(v_parc->>'valor', '')::numeric, 0) - t.valor) > 0.01
       or left(coalesce(v_parc->>'vencimento', ''), 10) is distinct from t.vencimento::text then
      raise exception 'O pagamento % já tem recebimento e não pode ser alterado. Recarregue o pedido', t.parcela;
    end if;
  end loop;
end $$;

-- Desconto por área: agora confere só o total das parcelas (não há mais parcelas por divisão)
create or replace function public.pedido_conferir_parcelas_desconto_area()
returns trigger language plpgsql security definer set search_path = public as $$
declare cfg jsonb:=coalesce(new.observacoes->'pagamento_config','{}');v jsonb:=coalesce(new.observacoes->'valores','{}');
  d jsonb;esperados numeric[];desconto numeric;restante numeric;parte numeric;i integer;programado numeric;
begin
  if (nullif(cfg->>'descontoComercialArea','') is null and (cfg->'descontosAreas' is null or cfg->'descontosAreas'='null'))
    or coalesce(new.status_comercial,'')='cancelado' or coalesce(new.status,'')='cancelado' then return new;end if;
  d:=pedido_descontos_areas(cfg);select sum(value::numeric) into desconto from jsonb_each_text(d);
  if desconto=0 then return new;end if;
  esperados:=array[coalesce((v->>'locacao')::numeric,0),coalesce((v->>'frete')::numeric,0),coalesce((v->>'montagem')::numeric,0)];
  if abs(esperados[1]+esperados[2]+esperados[3]-coalesce(new.valor_total,0))>.01 then
    esperados[1]:=greatest(coalesce(new.valor_total,0)-esperados[2]-esperados[3],0);end if;
  esperados[1]:=greatest(esperados[1]-(d->>'locacao')::numeric-(d->>'customizacao')::numeric,0);
  esperados[2]:=greatest(esperados[2]-(d->>'frete')::numeric,0);esperados[3]:=greatest(esperados[3]-(d->>'montagem')::numeric,0);
  restante:=greatest(pedido_valor_financeiro(cfg->>'descontoBV'),0)+greatest(pedido_valor_financeiro(cfg->>'abatidoBV'),0)
    +greatest(pedido_valor_financeiro(cfg->>'creditoCliente'),0)+greatest(pedido_valor_financeiro(cfg->>'descontoBvPedido'),0);
  if desconto+restante>coalesce(new.valor_total,0)+.005 then raise exception 'Os descontos e saldos superam o valor restante do pedido';end if;
  for i in 1..3 loop parte:=least(esperados[i],restante);esperados[i]:=round(esperados[i]-parte,2);restante:=restante-parte;end loop;
  if jsonb_typeof(new.observacoes->'parcelas_financeiras') is distinct from 'array' then raise exception 'Programe as parcelas para aplicar o desconto';end if;
  select coalesce(sum(nullif(x->>'valor','')::numeric),0) into programado from jsonb_array_elements(new.observacoes->'parcelas_financeiras')x;
  if abs(esperados[1]+esperados[2]+esperados[3]-programado)>.01 then raise exception 'Atualize as parcelas: a soma não bate com o total do pedido com o desconto';end if;
  return new;
end $$;

-- Entrada confirmada = o primeiro pagamento do pedido quitado
create or replace function public.comercial_entrada_confirmada(p_pedido uuid)
returns boolean language sql stable security definer set search_path = public as $$
 select exists(select 1 from fin_receber where pedido_id=p_pedido and origem='pedido' and componente in ('locacao','pedido')
 and parcela=1 and status<>'cancelado' and valor>0 and recebido>=valor-0.005)
$$;
CREATE OR REPLACE FUNCTION public.fin_dre(p_empresa uuid, p_ini date, p_fim date)
 RETURNS TABLE(categoria_id uuid, codigo text, nome text, tipo text, pai_id uuid, previsto numeric, realizado numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
  with t as (
    select r.categoria_id cat, r.valor prev, r.recebido real from fin_receber_dre r where r.empresa_id = p_empresa and r.status <> 'cancelado' and coalesce(r.competencia, r.vencimento) between p_ini and p_fim
    union all
    select g.categoria_id, g.valor, g.pago from fin_pagar g where g.empresa_id = p_empresa and g.status <> 'cancelado' and coalesce(g.competencia, g.vencimento) between p_ini and p_fim)
  select c.id, c.codigo, coalesce(c.nome, 'Sem categoria'), coalesce(c.tipo, '?'), c.pai_id, sum(t.prev)::numeric, sum(t.real)::numeric
    from t left join fin_categorias c on c.id = t.cat
   group by c.id, c.codigo, c.nome, c.tipo, c.pai_id
   order by c.codigo nulls last;
end $function$;

CREATE OR REPLACE FUNCTION public.fin_dre_centros(p_empresa uuid, p_ini date, p_fim date)
 RETURNS TABLE(centro_id uuid, centro text, tipo text, categoria_id uuid, codigo text, categoria text, previsto numeric, realizado numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
  with t as (
    select r.centro_custo_id cc, r.categoria_id cat, 'entrada'::text tp, r.valor prev, r.recebido real from fin_receber_dre r where r.empresa_id = p_empresa and r.status <> 'cancelado' and coalesce(r.competencia, r.vencimento) between p_ini and p_fim
    union all
    select g.centro_custo_id, g.categoria_id, 'saida', g.valor, g.pago from fin_pagar g where g.empresa_id = p_empresa and g.status <> 'cancelado' and coalesce(g.competencia, g.vencimento) between p_ini and p_fim),
  u as (select coalesce(t.cc, c.centro_custo_id) cc2, t.* from t left join fin_categorias c on c.id = t.cat)
  select u.cc2, coalesce(cc.nome, 'Sem centro de custo'), u.tp, u.cat, c.codigo, coalesce(c.nome, 'Sem categoria'), sum(u.prev)::numeric, sum(u.real)::numeric
    from u left join fin_centros_custo cc on cc.id = u.cc2 left join fin_categorias c on c.id = u.cat
   group by u.cc2, cc.nome, u.tp, u.cat, c.codigo, c.nome
   order by cc.nome nulls last, u.tp, c.codigo nulls last;
end $function$;

CREATE OR REPLACE FUNCTION public.fin_dre_caixa_centros(p_empresa uuid, p_ini date, p_fim date)
 RETURNS TABLE(centro_id uuid, centro text, tipo text, categoria_id uuid, codigo text, categoria text, previsto numeric, realizado numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
  with t as (
    select r.centro_custo_id cc, r.categoria_id cat, 'entrada'::text tp, r.valor prev, 0::numeric real
      from fin_receber_dre r
     where r.empresa_id = p_empresa and r.status <> 'cancelado'
       and coalesce(r.programado_para, r.vencimento) between p_ini and p_fim
    union all
    select g.centro_custo_id, g.categoria_id, 'saida', g.valor, 0
      from fin_pagar g
     where g.empresa_id = p_empresa and g.status <> 'cancelado'
       and coalesce(g.programado_para, g.vencimento) between p_ini and p_fim
    union all
    select r.centro_custo_id, r.categoria_id, 'entrada', 0, b.valor * r.fator
      from fin_baixas b join fin_receber_dre r on r.id = b.receber_id
     where b.empresa_id = p_empresa and b.estornado_em is null and b.data between p_ini and p_fim
    union all
    select g.centro_custo_id, g.categoria_id, 'saida', 0, b.valor
      from fin_baixas b join fin_pagar g on g.id = b.pagar_id
     where b.empresa_id = p_empresa and b.estornado_em is null and b.data between p_ini and p_fim),
  u as (select coalesce(t.cc, c.centro_custo_id) cc2, t.* from t left join fin_categorias c on c.id = t.cat)
  select u.cc2, coalesce(cc.nome, 'Sem centro de custo'), u.tp, u.cat, c.codigo, coalesce(c.nome, 'Sem categoria'),
         sum(u.prev)::numeric, sum(u.real)::numeric
    from u left join fin_centros_custo cc on cc.id = u.cc2 left join fin_categorias c on c.id = u.cat
   group by u.cc2, cc.nome, u.tp, u.cat, c.codigo, c.nome
   order by cc.nome nulls last, u.tp, c.codigo nulls last;
end $function$;

CREATE OR REPLACE FUNCTION public.fin_dre_lancamentos(p_empresa uuid, p_ini date, p_fim date, p_regime text, p_tipo text DEFAULT NULL::text, p_categoria text DEFAULT NULL::text, p_centro text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, tipo text, competencia date, vencimento date, pago_em date, pedido_numero text, quem text, descricao text, documento text, parcela integer, parcelas integer, categoria text, centro text, conta text, valor_titulo numeric, previsto numeric, realizado numeric, status text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
  with tit as (
    select r.id, 'entrada'::text tp, r.competencia comp, r.vencimento venc, coalesce(r.programado_para, r.vencimento) prog,
           r.pedido_numero::text pn, r.cliente_nome::text qm, r.descricao::text ds, r.documento::text dc, r.parcela::int pa, r.parcelas::int ps,
           r.categoria_id cat, r.centro_custo_id cc, r.conta_id ct, r.valor vl, r.recebido qt, r.status::text st, r.fator fa from fin_receber_dre r where r.empresa_id = p_empresa and r.status <> 'cancelado'
    union all
    select g.id, 'saida', g.competencia, g.vencimento, coalesce(g.programado_para, g.vencimento),
           null, g.fornecedor_nome::text, g.descricao::text, g.documento::text, g.parcela::int, g.parcelas::int,
           g.categoria_id, g.centro_custo_id, g.conta_id, g.valor, g.pago, g.status::text, 1::numeric from fin_pagar g where g.empresa_id = p_empresa and g.status <> 'cancelado'),
  bx as (
    select coalesce(b.receber_id, b.pagar_id) tid, sum(b.valor) v, max(b.data) d
      from fin_baixas b
     where b.empresa_id = p_empresa and b.estornado_em is null and (p_regime = 'competencia' or b.data between p_ini and p_fim)
     group by 1),
  u as (
    select t.*, coalesce(t.cc, c.centro_custo_id) cc2, c.nome catn, c.codigo catc,
           case when p_regime = 'competencia' then case when t.comp between p_ini and p_fim then t.vl else 0 end
                else case when t.prog between p_ini and p_fim then t.vl else 0 end end prev,
           coalesce(bx.v, 0) * t.fa real,
           bx.d pago
      from tit t left join fin_categorias c on c.id = t.cat left join bx on bx.tid = t.id
     where case when p_regime = 'competencia' then t.comp between p_ini and p_fim
                else (t.prog between p_ini and p_fim or bx.tid is not null) end)
  select u.id, u.tp, u.comp, u.venc, u.pago, u.pn, u.qm, u.ds, u.dc, u.pa, u.ps,
         coalesce(nullif(trim(coalesce(u.catc, '') || ' ' || coalesce(u.catn, '')), ''), 'Sem categoria'),
         coalesce(cc.nome, 'Sem centro de custo'), k.nome::text, u.vl, u.prev, u.real, u.st
    from u left join fin_centros_custo cc on cc.id = u.cc2 left join fin_contas k on k.id = u.ct
   where (p_tipo is null or u.tp = p_tipo)
     and (p_categoria is null or coalesce(u.cat::text, '-') = p_categoria)
     and (p_centro is null or coalesce(u.cc2::text, '-') = p_centro)
   order by coalesce(case when p_regime = 'competencia' then u.comp else coalesce(u.pago, u.prog) end, u.venc), u.qm;
end $function$;

CREATE OR REPLACE FUNCTION public.fin_dre_descontos(p_empresa uuid, p_ini date, p_fim date)
 RETURNS TABLE(regime text, natureza text, receber_id uuid, pedido_numero text, cliente text, componente text, categoria_id uuid, categoria text, codigo text, centro_id uuid, centro text, competencia date, vencimento date, data date, valor_titulo numeric, valor numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if not fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
  with rec as (
    select r.*, p.observacoes ob
      from fin_receber_dre r join separacoes_pedidos p on p.id = r.pedido_id
     where r.empresa_id = p_empresa and r.status <> 'cancelado' and r.componente in ('locacao','frete','montagem')),
  liq as (select q.pedido_id, q.componente, sum(q.valor) total from rec q group by 1, 2),
  dsc as (
    select distinct on (r.pedido_id, r.componente) r.pedido_id, r.componente,
      greatest(0, case
        when jsonb_typeof(r.ob->'pagamento_config'->'descontosAreas') = 'object' then
          case r.componente when 'locacao' then coalesce((r.ob->'pagamento_config'->'descontosAreas'->>'locacao')::numeric, 0)
                                                + coalesce((r.ob->'pagamento_config'->'descontosAreas'->>'customizacao')::numeric, 0)
               else coalesce((r.ob->'pagamento_config'->'descontosAreas'->>r.componente)::numeric, 0) end
        when coalesce(nullif(r.ob->'pagamento_config'->>'descontoComercialArea', ''), 'locacao') in (r.componente, case when r.componente = 'locacao' then 'customizacao' end)
          then coalesce((r.ob->'pagamento_config'->>'descontoComercial')::numeric, 0)
        else 0 end) comercial,
      greatest(0, case r.componente when 'frete' then coalesce((r.ob->'valores'->>'frete_desconto')::numeric, 0)
                                     when 'montagem' then coalesce((r.ob->'valores'->>'montagem_desconto')::numeric, 0) else 0 end) automatico
      from rec r),
  base as (
    select r.id, r.pedido_numero, r.cliente_nome, r.componente, r.categoria_id, coalesce(r.centro_custo_id, c.centro_custo_id) cc,
           c.nome cat_nome, c.codigo, r.competencia, r.vencimento, r.valor, r.fator, l.total, d.comercial, d.automatico
      from rec r join liq l on l.pedido_id = r.pedido_id and l.componente = r.componente
      join dsc d on d.pedido_id = r.pedido_id and d.componente = r.componente
      left join fin_categorias c on c.id = r.categoria_id
     where l.total > 0 and (d.comercial > 0 or d.automatico > 0)),
  mov as (
    select 'competencia'::text reg, b.*, null::date dt, b.valor parte
      from base b where coalesce(b.competencia, b.vencimento) between p_ini and p_fim
    union all
    select 'caixa', b.*, x.data, x.valor * b.fator
      from base b join fin_baixas x on x.receber_id = b.id
     where x.empresa_id = p_empresa and x.estornado_em is null and x.data between p_ini and p_fim),
  nat as (
    select m.*, 'comercial'::text nt, m.comercial dv from mov m where m.comercial > 0
    union all
    select m.*, 'automatico', m.automatico from mov m where m.automatico > 0)
  select n.reg, n.nt, n.id, n.pedido_numero, n.cliente_nome, n.componente, n.categoria_id, coalesce(n.cat_nome, 'Sem categoria'), n.codigo,
         n.cc, coalesce(cc.nome, 'Sem centro de custo'), n.competencia, n.vencimento, n.dt, n.valor,
         round(n.dv * n.parte / n.total, 2)
    from nat n left join fin_centros_custo cc on cc.id = n.cc
   where round(n.dv * n.parte / n.total, 2) <> 0;
end $function$;

CREATE OR REPLACE FUNCTION public.fin_recebimentos_previstos_base(p_empresa uuid)
 RETURNS TABLE(pedido_id uuid, pedido_numero text, cliente_nome text, situacao text, pre_reserva_ate date, data_evento date, dia date, valor numeric, componente text, parcela integer, parcelas integer, forma text, sem_parcelas boolean, valor_pedido numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_sit text[];
begin
  select array_remove(array[case when coalesce(f.previsto_pre_reserva, true) then 'pre_reserva' end,
                            case when coalesce(f.previsto_orcamento, true) then 'orcamento' end], null)
    into v_sit from (select 1) x left join empresa_financeiro f on f.empresa_id = p_empresa;
  return query
  with ped as (
    select p.* from separacoes_pedidos p
     where p.empresa_id = p_empresa and p.status_comercial = any(v_sit)
       and coalesce(p.status, '') <> 'cancelado'
       and coalesce(p.observacoes->>'teste_cronograma', '') <> 'true' and coalesce(p.observacoes->>'teste_ia', '') <> 'true'
  ), parc as (
    select p.id, x, row_number() over (partition by p.id, coalesce(x->>'componente', 'pedido') order by nullif(x->>'vencimento', ''), o) n,
           count(*) over (partition by p.id, coalesce(x->>'componente', 'pedido')) t
      from ped p, jsonb_array_elements(case when jsonb_typeof(p.observacoes->'parcelas_financeiras') = 'array' then p.observacoes->'parcelas_financeiras' else '[]'::jsonb end) with ordinality as e(x, o)
     where coalesce(nullif(x->>'valor', '')::numeric, 0) > 0
  )
  select p.id, p.numero_pedido::text, p.cliente_nome::text, p.status_comercial::text, p.pre_reserva_ate, p.data_evento,
         nullif(left(pa.x->>'vencimento', 10), '')::date, nullif(pa.x->>'valor', '')::numeric,
         coalesce(pa.x->>'componente', 'pedido'), pa.n::int, pa.t::int, pa.x->>'metodo', false, p.valor_total
    from parc pa join ped p on p.id = pa.id
  union all
  select p.id, p.numero_pedido::text, p.cliente_nome::text, p.status_comercial::text, p.pre_reserva_ate, p.data_evento,
         p.data_evento, p.valor_total, 'pedido', 1, 1, null, true, p.valor_total
    from ped p
   where coalesce(p.valor_total, 0) > 0 and not exists (select 1 from parc pa where pa.id = p.id);
end $function$;

CREATE OR REPLACE FUNCTION public.app_notif_recebimento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r fin_receber;
begin
  if new.tipo <> 'receber' or new.receber_id is null then return new; end if;
  select * into r from fin_receber where id = new.receber_id;
  perform app_notif_grupo(new.empresa_id, 'financeiro.fluxo.visualizar', 'pagamento_recebido', 'Pagamento recebido · R$ ' || to_char(new.valor, 'FM999G999G990D00'),
    coalesce(nullif(r.cliente_nome, ''), 'Cliente') || coalesce(' · Pedido ' || nullif(r.pedido_numero, ''), '') || coalesce(' · ' || initcap(nullif(nullif(r.componente, ''), 'pedido')), '')
    || case new.origem when 'gateway' then chr(10) || 'PIX pelo link do pedido' when 'conciliacao' then chr(10) || 'Conciliação bancária' else '' end,
    'app.html#avisos', 'pagamento_recebido:' || new.id, new.criado_por);
  return new;
exception when others then raise warning 'app_notif_recebimento: %', sqlerrm; return new;
end $function$;

CREATE OR REPLACE FUNCTION public.comercial_hist_baixas()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rc public.fin_receber; parte text;
begin
  if new.receber_id is null then return null; end if;
  select * into rc from public.fin_receber where id = new.receber_id;
  if rc.pedido_id is null then return null; end if;
  parte := coalesce(initcap(nullif(rc.componente, 'pedido')), 'Pagamento') || coalesce(' · parcela ' || rc.parcela || coalesce('/' || rc.parcelas, ''), '');
  if tg_op = 'INSERT' then
    perform public.comercial_hist_gravar(rc.empresa_id, rc.pedido_id, 'financeiro', null,
      'Recebeu ' || public.comercial_hist_moeda(new.valor) || ' — ' || parte || coalesce(' (' || nullif(new.forma, '') || ')', '') ||
      case when new.origem ilike '%gateway%' or new.origem ilike '%pix%' then ' · baixa automática do PIX' else '' end, '{}');
  elsif new.estornado_em is not null and old.estornado_em is null then
    perform public.comercial_hist_gravar(rc.empresa_id, rc.pedido_id, 'financeiro', null,
      'Estornou o recebimento de ' || public.comercial_hist_moeda(new.valor) || ' — ' || parte || coalesce(': ' || nullif(new.estorno_motivo, ''), ''), '{}');
  end if;
  return null;
exception when others then
  raise warning 'comercial_hist_baixas: %', sqlerrm;
  return null;
end $function$;
-- Conversão dos pedidos que já existem: parcelas pagas ficam como estão (marcadas com a divisão e "fin_parcela"),
-- o que está em aberto é somado por vencimento numa parcela só do pedido.
create or replace function public.fin_converter_parcelas_unificadas(p_pedido uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_lista jsonb; v_comp boolean; v_pagas jsonb; v_abertas jsonb;
begin
  select observacoes->'parcelas_financeiras' into v_lista from separacoes_pedidos where id = p_pedido;
  if coalesce(jsonb_typeof(v_lista), '') <> 'array' then return null; end if;
  v_comp := exists (select 1 from jsonb_array_elements(v_lista) x where x->>'componente' in ('locacao','frete','montagem'));
  if not v_comp and not exists (select 1 from fin_receber where pedido_id = p_pedido and origem = 'pedido' and status <> 'cancelado' and componente in ('locacao','frete','montagem')) then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('tipo', 'Parcela', 'vencimento', r.vencimento, 'valor', r.valor,
           'metodo', coalesce(r.forma, 'PIX'), 'status', 'Programado',
           'componente', r.componente, 'fin_parcela', r.parcela) order by r.vencimento, r.parcela), '[]'::jsonb)
    into v_pagas
    from fin_receber r where r.pedido_id = p_pedido and r.origem = 'pedido' and r.status <> 'cancelado' and r.recebido > 0 and r.componente in ('locacao','frete','montagem');
  with e as (
    select x, ord, coalesce(nullif(x->>'componente', ''), 'locacao') comp, coalesce(nullif(x->>'valor', '')::numeric, 0) v,
           row_number() over (partition by coalesce(nullif(x->>'componente', ''), 'locacao') order by ord) pos_comp,
           row_number() over (order by ord) pos
      from jsonb_array_elements(v_lista) with ordinality a(x, ord)
     where coalesce(nullif(x->>'valor', '')::numeric, 0) > 0),
  aberto as (
    select left(coalesce(e.x->>'vencimento', ''), 10) venc, e.ord, coalesce(nullif(e.x->>'metodo', ''), 'PIX') metodo,
           case when v_comp then case when exists (select 1 from fin_receber r where r.pedido_id = p_pedido and r.origem = 'pedido' and r.status <> 'cancelado'
                                                     and r.recebido > 0 and r.componente = e.comp and r.parcela = e.pos_comp) then 0 else e.v end
                else e.v - coalesce((select sum(r.valor) from fin_receber r where r.pedido_id = p_pedido and r.origem = 'pedido' and r.status <> 'cancelado'
                                       and r.recebido > 0 and r.parcela = e.pos), 0) end valor
      from e),
  grupo as (
    select venc, round(sum(valor), 2) valor, (array_agg(metodo order by ord))[1] metodo, min(ord) ord from aberto where valor > 0.005 group by venc)
  select coalesce(jsonb_agg(jsonb_build_object('tipo', 'Parcela', 'vencimento', nullif(venc, ''), 'valor', valor, 'metodo', metodo, 'status', 'Programado') order by venc, ord), '[]'::jsonb)
    into v_abertas from grupo;
  return (select coalesce(jsonb_agg(x order by left(coalesce(x->>'vencimento', ''), 10), case when x ? 'fin_parcela' then 0 else 1 end), '[]'::jsonb)
            from jsonb_array_elements(v_pagas || v_abertas) x);
end $$;
revoke all on function public.fin_converter_parcelas_unificadas(uuid) from public, anon, authenticated;

create temporary table conv_ped on commit drop as
  select id, public.fin_converter_parcelas_unificadas(id) novo from public.separacoes_pedidos;
delete from conv_ped where novo is null;

set local session_replication_role = replica;
update public.separacoes_pedidos p set observacoes = jsonb_set(p.observacoes, '{parcelas_financeiras}', c.novo)
  from conv_ped c where c.id = p.id;
set local session_replication_role = origin;

select public.fin_sincronizar_pedido(id) from conv_ped;
