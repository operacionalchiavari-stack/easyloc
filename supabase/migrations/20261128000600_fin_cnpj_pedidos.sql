-- Pedidos de um CNPJ (aba CNPJs, clicar no cartão): os presos a ele e os que já pagaram nas contas dele.
begin;
create or replace function public.fin_cnpj_pedidos(p_empresa uuid, p_cnpj uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (eh_membro_empresa(p_empresa) and fin_pode(p_empresa, 'financeiro.fluxo.visualizar')) then
    raise exception 'Sem acesso ao financeiro';
  end if;
  if not exists (select 1 from fin_cnpjs where id = p_cnpj and empresa_id = p_empresa) then raise exception 'CNPJ não encontrado'; end if;
  return coalesce((
    with contas as (select fin_cnpj_contas(p_cnpj) id),
    ids as (
      select pedido_id from fin_pedido_cnpj where cnpj_id = p_cnpj and empresa_id = p_empresa
      union
      select r.pedido_id from fin_baixas b join fin_receber r on r.id = b.receber_id
       where b.empresa_id = p_empresa and b.tipo = 'receber' and b.estornado_em is null and r.pedido_id is not null
         and b.conta_id in (select id from contas)
    )
    select jsonb_agg(x order by (x->>'aberto')::numeric > 0.005 desc, x->>'evento' nulls last) from (
      select jsonb_build_object(
        'pedido_id', p.id, 'numero', p.numero_pedido, 'cliente', p.cliente_nome, 'local', p.local_nome,
        'evento', p.data_evento, 'status', p.status_comercial,
        'foto', (select ce.catalogo_logo_url from clientes_empresas ce where ce.id = p.cliente_id),
        'preso', exists (select 1 from fin_pedido_cnpj pc where pc.pedido_id = p.id and pc.cnpj_id = p_cnpj),
        'preso_em', (select pc.escolhido_em from fin_pedido_cnpj pc where pc.pedido_id = p.id and pc.cnpj_id = p_cnpj),
        'valor', coalesce((select sum(r.valor) from fin_receber r where r.pedido_id = p.id and r.status <> 'cancelado'), 0),
        'aberto', coalesce((select sum(r.aberto) from fin_receber r where r.pedido_id = p.id and r.status <> 'cancelado'), 0),
        'recebido_cnpj', coalesce((select sum(coalesce(b.liquido, b.valor)) from fin_baixas b join fin_receber r on r.id = b.receber_id
            where r.pedido_id = p.id and b.tipo = 'receber' and b.estornado_em is null and b.conta_id in (select id from contas)), 0),
        'recebido_outros', coalesce((select sum(coalesce(b.liquido, b.valor)) from fin_baixas b join fin_receber r on r.id = b.receber_id
            where r.pedido_id = p.id and b.tipo = 'receber' and b.estornado_em is null and b.conta_id not in (select id from contas)), 0),
        'ultimo_recebimento', (select max(b.data) from fin_baixas b join fin_receber r on r.id = b.receber_id
            where r.pedido_id = p.id and b.tipo = 'receber' and b.estornado_em is null and b.conta_id in (select id from contas)),
        'proximo_vencimento', (select min(coalesce(r.programado_para, r.vencimento)) from fin_receber r
            where r.pedido_id = p.id and r.status <> 'cancelado' and r.aberto > 0.005)
      ) x
      from separacoes_pedidos p where p.id in (select pedido_id from ids) and p.empresa_id = p_empresa
    ) t), '[]'::jsonb);
end $$;
revoke all on function public.fin_cnpj_pedidos(uuid, uuid) from public, anon;
grant execute on function public.fin_cnpj_pedidos(uuid, uuid) to authenticated;
commit;
