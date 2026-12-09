-- Plano de contas: receita de personalização separada da locação.

create or replace function public.fin_semear(p_empresa uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r record; v_pai uuid;
begin
  for r in select * from (values
    ('1','Receitas','entrada',null,null,10),
    ('1.1','Locação de mobiliário','entrada','1','locacao',11),
    ('1.2','Frete cobrado do cliente','entrada','1','frete',12),
    ('1.3','Montagem cobrada do cliente','entrada','1','montagem',13),
    ('1.4','Personalização cobrada do cliente','entrada','1','personalizacao',14),
    ('1.9','Outras receitas','entrada','1','outras_receitas',19),
    ('2','Custos da operação','saida',null,null,20),
    ('2.1','Fretes e transporte','saida','2','fretes',21),
    ('2.2','Montadores e equipe free','saida','2','equipe_free',22),
    ('2.3','Corridas de aplicativo','saida','2','uber',23),
    ('2.4','Manutenção e reposição do acervo','saida','2','manutencao',24),
    ('2.5','Almoxarifado e insumos','saida','2','almoxarifado',25),
    ('3','Impostos','saida',null,'impostos',30),
    ('4','Despesas administrativas','saida',null,null,40),
    ('4.1','Folha e encargos','saida','4','folha',41),
    ('4.2','Aluguel e utilidades','saida','4','aluguel',42),
    ('4.3','Marketing','saida','4','marketing',43),
    ('4.9','Outras despesas','saida','4','outras_despesas',49),
    ('5','Despesas financeiras e tarifas','saida',null,'tarifas',50)
  ) as t(codigo, nome, tipo, pai, chave, ordem) order by ordem loop
    select id into v_pai from fin_categorias where empresa_id = p_empresa and codigo = r.pai;
    insert into fin_categorias(empresa_id, codigo, nome, tipo, pai_id, chave, ordem)
    values (p_empresa, r.codigo, r.nome, r.tipo, case when r.pai is null then null else v_pai end, r.chave, r.ordem)
    on conflict do nothing;
  end loop;
  insert into fin_centros_custo(empresa_id, codigo, nome) values
    (p_empresa, 'CC-01', 'Comercial'), (p_empresa, 'CC-02', 'Logística'), (p_empresa, 'CC-03', 'Estoque e manutenção'), (p_empresa, 'CC-04', 'Administrativo')
  on conflict (empresa_id, nome) do nothing;
  insert into fin_config(empresa_id) values (p_empresa) on conflict do nothing;
end $$;

-- Fração de personalização dentro da divisão histórica de locação, líquida
-- dos descontos próprios de cada área. Pedidos antigos sem o detalhe continuam em locação.
create or replace function public.fin_pedido_personalizacao_fator(p separacoes_pedidos)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare v jsonb := p.observacoes->'valores'; d jsonb; total numeric; personal numeric; locacao numeric;
begin
  if jsonb_typeof(v) is distinct from 'object' then return 0; end if;
  begin d := coalesce(pedido_descontos_areas(coalesce(p.observacoes->'pagamento_config', '{}')), '{}'); exception when others then d := '{}'; end;
  total := greatest(coalesce((v->>'locacao')::numeric, 0), 0);
  personal := least(total, greatest(coalesce((v->>'customizacoes')::numeric, 0), 0));
  locacao := greatest(total - personal - coalesce((d->>'locacao')::numeric, 0), 0);
  personal := greatest(personal - coalesce((d->>'customizacao')::numeric, 0), 0);
  if locacao + personal <= 0 then return 0; end if;
  return personal / (locacao + personal);
end $$;
revoke all on function public.fin_pedido_personalizacao_fator(separacoes_pedidos) from public, anon, authenticated;

create or replace function public.fin_pedido_rateio(p separacoes_pedidos)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_total numeric := coalesce(p.valor_total, 0); v_val jsonb := p.observacoes->'valores'; cfg jsonb := coalesce(p.observacoes->'pagamento_config', '{}');
  e numeric[]; d jsonb := '{}'; restante numeric; parte numeric; i int; soma numeric; v_r jsonb := '[]'; comps text[] := array['locacao','frete','montagem','personalizacao'];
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
  -- A locação armazenada no pedido inclui customizações. Desmembra somente
  -- após aplicar as regras existentes de abatimentos e parcelas antigas.
  e[4] := e[1] * fin_pedido_personalizacao_fator(p);
  e[1] := e[1] - e[4];
  soma := e[1] + e[2] + e[3] + e[4];
  if soma <= 0 then return jsonb_build_array(jsonb_build_object('componente', 'locacao', 'categoria_id', fin_categoria(p.empresa_id, 'locacao'), 'fator', 1)); end if;
  for i in 1..4 loop
    if e[i] > 0 then v_r := v_r || jsonb_build_object('componente', comps[i], 'categoria_id', fin_categoria(p.empresa_id, comps[i]), 'fator', round(e[i] / soma, 6)); end if;
  end loop;
  if jsonb_array_length(v_r) > 1 then
    v_r := jsonb_set(v_r, '{0,fator}', to_jsonb(round(1 - (select sum((x->>'fator')::numeric) from jsonb_array_elements(v_r) with ordinality a(x, o) where o > 1), 6)));
  end if;
  return v_r;
end $$;
revoke all on function public.fin_pedido_rateio(separacoes_pedidos) from public, anon, authenticated;

-- Disponibiliza a categoria às empresas existentes. Novas empresas passam pelo seed acima.
do $$ declare empresa uuid; begin
  for empresa in select distinct empresa_id from fin_categorias loop
    perform fin_semear(empresa);
  end loop;
end $$;

-- Atualiza somente a classificação: valores, baixas, vencimentos e contas são preservados.
update public.fin_receber r set rateio = public.fin_pedido_rateio(p)
  from public.separacoes_pedidos p
 where r.pedido_id = p.id and r.empresa_id = p.empresa_id and r.origem = 'pedido'
   and r.componente = 'pedido' and r.status <> 'cancelado';

-- Parcelas históricas de locação também exibem a personalização já recebida na DRE.
update public.fin_receber r set rateio = jsonb_build_array(
    jsonb_build_object('componente', 'locacao', 'categoria_id', fin_categoria(p.empresa_id, 'locacao'), 'fator', 1 - round(fin_pedido_personalizacao_fator(p), 6)),
    jsonb_build_object('componente', 'personalizacao', 'categoria_id', fin_categoria(p.empresa_id, 'personalizacao'), 'fator', round(fin_pedido_personalizacao_fator(p), 6)))
  from public.separacoes_pedidos p
 where r.pedido_id = p.id and r.empresa_id = p.empresa_id and r.origem = 'pedido'
   and r.componente = 'locacao' and r.status <> 'cancelado'
   and fin_pedido_personalizacao_fator(p) > 0;
