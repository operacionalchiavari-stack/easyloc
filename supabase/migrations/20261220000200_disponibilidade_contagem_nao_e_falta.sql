-- Pedido já reservado não mostra falta por causa de peça bloqueada para contagem (pedido do usuário, 20/12/2026).
CREATE OR REPLACE FUNCTION public.pedido_disponibilidade_comercial(p_empresa uuid, p_pedido uuid, p_itens jsonb, p_inicio date, p_fim date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare alertas jsonb;
begin
  if p_inicio is null or p_fim is null or p_fim < p_inicio then raise exception 'Informe um período válido para reservar os materiais'; end if;
  if auth.uid() is null or not eh_membro_empresa(p_empresa) or not (
    funcionario_pode(p_empresa, auth.uid(), 'comercial.pedidos.visualizar') or funcionario_pode(p_empresa, auth.uid(), 'comercial.pedidos.criar')) then
    raise exception 'Sem permissao para consultar disponibilidade' using errcode = '42501'; end if;
  if exists (select 1 from jsonb_array_elements(p_itens) x left join itens i on i.id = (x->>'item_id')::uuid and i.empresa_id = p_empresa
     where i.id is null or coalesce((x->>'quantidade_solicitada')::numeric, 0) <= 0) then
    raise exception 'Item inválido ou não pertence à empresa'; end if;
  if exists (select 1 from jsonb_array_elements(p_itens) x join itens i on i.id = (x->>'item_id')::uuid where lower(i.tipo) = 'kit' and not exists (select 1 from kit_itens where kit_id = i.id)) then
    raise exception 'Cadastre os componentes do kit antes de reservar'; end if;
  with lista as (select (x->>'item_id')::uuid id, greatest(sum((x->>'quantidade_solicitada')::numeric)-public.pedido_sublocado_qtd(p_pedido,(x->>'item_id')::uuid),0) qtd from jsonb_array_elements(p_itens) x group by 1),
  pecas as (
    select l.id, l.qtd from lista l join itens i on i.id = l.id where coalesce(lower(i.tipo), '') <> 'kit'
    union all select k.item_id, l.qtd * k.quantidade from lista l join itens i on i.id = l.id and lower(i.tipo) = 'kit' join kit_itens k on k.kit_id = i.id
  ), nec as (select id, sum(qtd) qtd from pecas group by id),
  -- o que este pedido já reserva (mesma conta de operacao_validar_reserva)
  atual as (
    select x.id, sum(x.q) q from (
      select s.item_id id, s.quantidade_solicitada q from separacoes_itens s join separacoes_pedidos p on p.id = s.separacao_pedido_id join itens i on i.id = s.item_id
       where p.id = p_pedido and p.empresa_id = p_empresa and p.status_comercial in ('pre_reserva', 'aprovado', 'enviado', 'finalizado') and coalesce(lower(i.tipo), '') <> 'kit'
      union all select k.item_id, s.quantidade_solicitada * k.quantidade from separacoes_itens s join separacoes_pedidos p on p.id = s.separacao_pedido_id join kit_itens k on k.kit_id = s.item_id
       where p.id = p_pedido and p.empresa_id = p_empresa and p.status_comercial in ('pre_reserva', 'aprovado', 'enviado', 'finalizado')) x group by 1
  ), base as (
    select n.id, n.qtd, l.livre, n.qtd <= coalesce((select a.q from atual a where a.id = n.id), 0) ja_reservado,
           greatest(0, l.total - l.manutencao - l.reservado - l.bloqueado) livre_real
      from nec n join public.operacao_livre_calc(p_empresa, p_inicio, p_fim, p_pedido) l on l.item_id = n.id where n.qtd > l.livre
  ), faltas as (
    -- Peça só aguardando a contagem geral (divergência de outro evento) não é falta: no que o pedido já reservou não há aviso;
    -- no que ainda vai reservar, volta marcada em aguardando_contagem. Falta de verdade continua aparecendo.
    select b.id, b.qtd, case when b.qtd > b.livre_real then b.livre_real else b.livre end livre, b.qtd <= b.livre_real as contagem
      from base b where not (b.ja_reservado and b.qtd <= b.livre_real and acervo_item_bloqueado(p_empresa, b.id))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'origens', (select coalesce(jsonb_agg(distinct x->>'item_id'), '[]') from jsonb_array_elements(p_itens) x
                where (x->>'item_id')::uuid = f.id or exists (select 1 from kit_itens k join itens i on i.id = k.kit_id and lower(i.tipo) = 'kit'
                  where k.kit_id = (x->>'item_id')::uuid and k.item_id = f.id)),
    'componente_id', f.id,
    'descricao', (select coalesce(codigo || ' - ', '') || coalesce(produto, 'Item') from itens where id = f.id),
    'necessario', f.qtd, 'disponivel', f.livre, 'faltante', f.qtd - f.livre, 'aguardando_contagem', f.contagem)), '[]') into alertas from faltas f;
  return alertas;
end $function$;
