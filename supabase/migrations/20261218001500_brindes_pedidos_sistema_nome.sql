-- Brindes com os pedidos do sistema (campanhas a partir de 2027) não abriam: clientes_empresas não tem a coluna nome.
CREATE OR REPLACE FUNCTION public.brindes_pedidos_sistema(p_empresa uuid, p_ano integer)
 RETURNS TABLE(data_evento date, cliente text, chave text, valor_locacao numeric, desconto numeric, valor_liquido numeric, valor_total numeric, quitado numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if not (eh_membro_empresa(p_empresa) and operacao_pode(p_empresa,'comercial.brindes.visualizar')) then raise exception 'Sem acesso'; end if;
 return query
 with ped as (
  select p.id, p.data_evento::date de, coalesce(pr.cliente_id, p.cliente_id) cli, coalesce(pr.cliente_nome, p.cliente_nome) clinome,
         coalesce(nullif(p.observacoes->>'equipe_id',''), nullif(pr.observacoes->>'equipe_id','')) eq,
         coalesce((p.observacoes->'valores'->>'locacao')::numeric, 0) loc,
         coalesce(p.valor_total,0)::numeric tot
  from separacoes_pedidos p left join separacoes_pedidos pr on pr.id = p.pedido_origem_id
  where p.empresa_id = p_empresa and p.status_comercial in ('aprovado','finalizado','enviado')
    and extract(year from p.data_evento) = p_ano
    and coalesce(p.observacoes->>'teste_cronograma','') <> 'true' and coalesce(p.observacoes->>'teste_ia','') <> 'true'
    and not (p.observacoes ? 'demo_lote') and not (p.observacoes ? 'demo_diretoria'))
 select ped.de,
  coalesce(tc.nome_razao, c.nome_razao, ped.clinome, 'Sem cliente')::text,
  coalesce(eq.titular_id, ped.cli)::text,
  ped.loc, 0::numeric, ped.loc, ped.tot,
  coalesce((select sum(r.valor - r.aberto) from fin_receber r where r.pedido_id = ped.id and r.status <> 'cancelado'),0)::numeric
 from ped
 left join clientes_equipes eq on eq.id::text = ped.eq
 left join clientes_empresas tc on tc.id = eq.titular_id
 left join clientes_empresas c on c.id = ped.cli;
end $function$

;
