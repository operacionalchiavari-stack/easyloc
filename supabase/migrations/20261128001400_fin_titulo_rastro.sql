-- Detalhes da conta (28/11/2026): de onde veio, quem gerou, quando e para quê.
-- Uma linha do tempo de como a conta nasceu, lida pelos detalhes de A receber e A pagar (ao clicar na linha).
create or replace function public.fin_nome_usuario_id(p_empresa uuid, p_usuario uuid)
returns text language sql stable security definer set search_path = public as $$
  select case when p_usuario is null then null else coalesce(
    (select nome from funcionarios_acesso where empresa_id = p_empresa and id = p_usuario limit 1),
    (select nome from usuarios where id = p_usuario),
    (select email from auth.users where id = p_usuario)) end
$$;
revoke all on function public.fin_nome_usuario_id(uuid, uuid) from public, anon, authenticated;

create or replace function public.fin_titulo_rastro(p_empresa uuid, p_tipo text, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  ev jsonb := '[]'::jsonb;
  r record; p record; x record;
  v_criado_por uuid; v_criado_em timestamptz; v_origem text; v_pedido uuid; v_origem_id uuid;
begin
  if not (fin_pode(p_empresa, 'financeiro.fluxo.visualizar') or fin_pode(p_empresa, 'financeiro.contas_receber.visualizar')
          or fin_pode(p_empresa, 'financeiro.contas_pagar.visualizar') or fin_pode(p_empresa, 'estoque.compras.visualizar')) then
    raise exception 'Sem permissão.';
  end if;

  if p_tipo = 'receber' then
    select criado_por, created_at, origem, pedido_id into v_criado_por, v_criado_em, v_origem, v_pedido
      from fin_receber where id = p_id and empresa_id = p_empresa;
    if not found then return null; end if;
    if v_pedido is not null then
      select numero_pedido, criado_em, criado_por, data_hora into p from separacoes_pedidos where id = v_pedido;
      if found then
        ev := ev || jsonb_build_object('quando', coalesce(p.criado_em, p.data_hora), 'quem', coalesce(fin_nome_usuario_id(p_empresa, p.criado_por),
                (select autor from comercial_historico where pedido_id = v_pedido and tipo = 'pedido' order by criado_em limit 1)),
              'quem_id', p.criado_por, 'o_que', 'Criou o pedido ' || coalesce(p.numero_pedido, ''));
        select autor, autor_id, criado_em into x from comercial_historico
          where pedido_id = v_pedido and tipo = 'status' and descricao ilike '%→ Reservado%' and criado_em <= v_criado_em + interval '5 minutes'
          order by criado_em desc limit 1;
        if found then
          ev := ev || jsonb_build_object('quando', x.criado_em, 'quem', x.autor, 'quem_id', x.autor_id, 'o_que', 'Reservou o pedido (as contas a receber nascem aqui)');
        end if;
      end if;
    end if;
    ev := ev || jsonb_build_object('quando', v_criado_em, 'quem', coalesce(fin_nome_usuario_id(p_empresa, v_criado_por), case when v_pedido is not null then 'Sistema' end),
            'quem_id', v_criado_por, 'o_que', case when v_pedido is not null then 'Conta gerada pelas parcelas do pedido' else 'Lançou a conta a receber' end, 'conta', true);
    return jsonb_build_object('eventos', ev);
  end if;

  select criado_por, created_at, origem, origem_id into v_criado_por, v_criado_em, v_origem, v_origem_id
    from fin_pagar where id = p_id and empresa_id = p_empresa;
  if not found then return null; end if;

  if v_origem = 'compra' and v_origem_id is not null then
    for r in select numero, created_at, criado_por, tipo from compras_registros where id = v_origem_id loop
      ev := ev || jsonb_build_object('quando', r.created_at, 'quem', fin_nome_usuario_id(p_empresa, r.criado_por), 'quem_id', r.criado_por,
              'o_que', 'Gerou o pedido de compra PC-' || lpad(coalesce(r.numero::text, ''), 4, '0'));
    end loop;
  end if;
  for r in select l.created_at, l.decisao_por, l.decisao_em, l.situacao, l.data, f.nome freteiro
             from frete_lancamentos l left join frete_freteiros f on f.id = l.freteiro_id where l.pagar_id = p_id loop
    ev := ev || jsonb_build_object('quando', r.created_at, 'quem', r.freteiro, 'o_que', 'Lançou o frete de ' || to_char(r.data, 'DD/MM') || ' no App do Freteiro');
    if r.decisao_em is not null then
      ev := ev || jsonb_build_object('quando', r.decisao_em, 'quem', r.decisao_por, 'o_que', 'Decidiu a divergência na Logística');
    end if;
  end loop;
  for r in select conferido_em, conferido_por, checkout_em from uber_corridas where pagar_id = p_id loop
    if r.checkout_em is not null then ev := ev || jsonb_build_object('quando', r.checkout_em, 'o_que', 'Corrida encerrada (check-out)'); end if;
    if r.conferido_em is not null then ev := ev || jsonb_build_object('quando', r.conferido_em, 'quem', r.conferido_por, 'o_que', 'Conferiu a corrida no Controle de Uber'); end if;
  end loop;
  for r in select tipo, numero, criado_por, criado_por_nome, criado_em from logistica_fechamentos where pagar_id = p_id loop
    ev := ev || jsonb_build_object('quando', r.criado_em, 'quem', coalesce(r.criado_por_nome, fin_nome_usuario_id(p_empresa, r.criado_por)), 'quem_id', r.criado_por,
            'o_que', 'Enviou ao Contas a Pagar (' || case r.tipo when 'frete' then 'FR' when 'uber' then 'UB' when 'free' then 'FL' else 'FC' end || '-' || lpad(r.numero::text, 4, '0') || ')');
  end loop;
  for r in select aprovado_por, aprovado_em from fin_bv_comissoes c
             where c.pedido_id in (select pedido_id from fin_bv_partes where pagar_id = p_id) and aprovado_em is not null loop
    ev := ev || jsonb_build_object('quando', r.aprovado_em, 'quem', fin_nome_usuario_id(p_empresa, r.aprovado_por), 'quem_id', r.aprovado_por,
            'o_que', 'Aprovou o BV na Posição final');
  end loop;
  ev := ev || jsonb_build_object('quando', v_criado_em, 'quem', coalesce(fin_nome_usuario_id(p_empresa, v_criado_por), case when v_origem <> 'manual' then 'Sistema' end),
          'quem_id', v_criado_por, 'o_que', case v_origem when 'manual' then 'Lançou a conta a pagar' when 'conciliacao' then 'Lançou pela conciliação bancária' when 'caixa' then 'Lançou pelo caixa físico' else 'Conta criada no Contas a Pagar' end, 'conta', true);
  return jsonb_build_object('eventos', ev);
end $$;
revoke all on function public.fin_titulo_rastro(uuid, text, uuid) from public, anon;
grant execute on function public.fin_titulo_rastro(uuid, text, uuid) to authenticated;
