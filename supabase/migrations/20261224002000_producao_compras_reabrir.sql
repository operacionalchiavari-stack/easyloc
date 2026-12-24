-- Conferência geral (24/12/2026): quando o estoque subia, a necessidade automática do material da produção era
-- cancelada; quando voltava a faltar, nascia outra com número novo (a lixa da demonstração passou por 3 numerações).
-- Agora a cancelada automaticamente (e nunca comprada) é reaberta com o mesmo número.
do $$
declare def text;
  a1 text := $q$and dados->>'pedido_id' = d.pedido_id::text and dados->>'material_id' = mat.id and status <> 'cancelada'
       order by (dados->>'origem' = 'cartela') desc, created_at desc limit 1 for update;$q$;
  b1 text := $q$and dados->>'pedido_id' = d.pedido_id::text and dados->>'material_id' = mat.id
         and (status <> 'cancelada' or (dados->>'origem' = 'op_faltando' and coalesce((dados->>'cancelada_automatico')::boolean, false)
              and coalesce((dados->>'quantidade_comprada')::numeric, 0) = 0))
       order by (status <> 'cancelada') desc, (dados->>'origem' = 'cartela') desc, created_at desc limit 1 for update;$q$;
  a2 text := $q$      if found then
        if n.status = 'pendente'$q$;
  b2 text := $q$      if found then
        if n.status = 'cancelada' then
          if falta > 0 then
            update compras_registros set status = 'pendente', dados = (dados - 'cancelada_automatico' - 'motivo_cancelamento') || jsonb_build_object('quantidade', falta, 'quantidade_faltante', falta,
                   'data_necessidade', greatest(current_date, coalesce(d.precisa_em, d.entrega - 3)), 'estoque_almoxarifado', mat.disp), updated_at = now()
             where id = n.id;
          end if;
          continue;
        end if;
        if n.status = 'pendente'$q$;
begin
  def := pg_get_functiondef('public.producao_compras_sincronizar(uuid)'::regprocedure);
  if position(a1 in def) = 0 or position(a2 in def) = 0 then raise exception 'trecho de producao_compras_sincronizar não encontrado'; end if;
  def := replace(replace(def, a1, b1), a2, b2);
  execute def;
end $$;
-- Empate de horário (gravadas juntas): fica a de número maior.
do $$
declare def text := pg_get_functiondef('public.producao_compras_sincronizar(uuid)'::regprocedure);
  a text := $q$(dados->>'origem' = 'cartela') desc, created_at desc limit 1 for update;$q$;
begin
  if position(a in def) = 0 then raise exception 'ordem não encontrada'; end if;
  execute replace(def, a, $q$(dados->>'origem' = 'cartela') desc, created_at desc, numero desc limit 1 for update;$q$);
end $$;
