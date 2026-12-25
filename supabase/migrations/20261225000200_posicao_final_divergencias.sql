-- 25/12/2026: a Posição final mostra as divergências de contagem ainda abertas (falta / sobra da volta e do
-- descarregamento) e não deixa confirmar enquanto houver alguma: se a peça ficou no evento, o cliente precisa ser acionado.
create or replace function public.fin_posicao_divergencias(p_empresa uuid, p_pedido uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.fin_pode(p_empresa, 'financeiro.fluxo.visualizar') then raise exception 'Sem permissão'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', o.id, 'tipo', o.tipo, 'etapa', o.etapa, 'quantidade', o.quantidade,
             'esperado', o.esperado, 'conferido', o.conferido, 'descricao', o.descricao, 'criado_em', o.criado_em,
             'item_id', o.item_id, 'item_nome', coalesce(i.descricao_total, i.produto, o.descricao), 'foto', i.foto_url,
             'pedido_numero', p.numero_pedido) order by o.criado_em)
      from operacao_ocorrencias o
      left join itens i on i.id = o.item_id
      left join separacoes_pedidos p on p.id = o.pedido_id
     where o.empresa_id = p_empresa and o.tipo in ('falta','sobra') and o.resolvida_em is null
       and (o.pedido_id = p_pedido or o.pedido_id in (select e.id from separacoes_pedidos e where e.pedido_origem_id = p_pedido))), '[]'::jsonb);
end $$;
grant execute on function public.fin_posicao_divergencias(uuid, uuid) to authenticated;
revoke execute on function public.fin_posicao_divergencias(uuid, uuid) from anon;

alter function public.fin_posicao_final_salvar_unificada(uuid,uuid,text,integer,jsonb,boolean,jsonb,date)
  rename to fin_posicao_final_salvar_unificada_sem_divergencia;
revoke execute on function public.fin_posicao_final_salvar_unificada_sem_divergencia(uuid,uuid,text,integer,jsonb,boolean,jsonb,date) from authenticated, anon, public;

create function public.fin_posicao_final_salvar_unificada(p_empresa uuid, p_pedido uuid, p_fonte text, p_versao integer,
  p_decisoes jsonb, p_confirmar boolean default false, p_bv jsonb default null, p_vencimento date default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  if p_confirmar then
    select count(*) into n from operacao_ocorrencias o
     where o.empresa_id = p_empresa and o.tipo in ('falta','sobra') and o.resolvida_em is null
       and (o.pedido_id = p_pedido or o.pedido_id in (select e.id from separacoes_pedidos e where e.pedido_origem_id = p_pedido));
    if n > 0 then
      raise exception 'Há % divergência(s) de contagem em aberto neste pedido. Resolva na Gestão do acervo antes de confirmar a posição final.', n;
    end if;
  end if;
  return public.fin_posicao_final_salvar_unificada_sem_divergencia(p_empresa, p_pedido, p_fonte, p_versao, p_decisoes, p_confirmar, p_bv, p_vencimento);
end $$;
grant execute on function public.fin_posicao_final_salvar_unificada(uuid,uuid,text,integer,jsonb,boolean,jsonb,date) to authenticated;
revoke execute on function public.fin_posicao_final_salvar_unificada(uuid,uuid,text,integer,jsonb,boolean,jsonb,date) from anon;
