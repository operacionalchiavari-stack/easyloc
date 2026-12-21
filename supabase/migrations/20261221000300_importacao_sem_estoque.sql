-- Importação de pedidos (21/12/2026, pedido do usuário): pedidos que já estavam fechados no sistema anterior entram em
-- qualquer situação (orçamento, pré-reserva, reservado) mesmo faltando peça no estoque. A conferência mostra a falta em
-- amarelo e o estoque vê em Gestão do acervo > Próximas saídas. Pedidos feitos no sistema continuam travando.
CREATE OR REPLACE FUNCTION public.operacao_validar_reserva(p_empresa uuid, p_pedido uuid, p_itens jsonb, p_inicio date, p_fim date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$

declare d record; identificacao text;

begin

  if p_inicio is null or p_fim is null or p_fim < p_inicio then raise exception 'Informe um período válido para reservar os materiais'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_empresa::text, 0));

  if exists (select 1 from jsonb_array_elements(p_itens) x join itens i on i.id = (x->>'item_id')::uuid where lower(i.tipo) = 'kit' and not exists (select 1 from kit_itens where kit_id = i.id)) then

    raise exception 'Cadastre os componentes do kit antes de reservar'; end if;

  if exists (select 1 from jsonb_array_elements(p_itens) x left join itens i on i.id = (x->>'item_id')::uuid and i.empresa_id = p_empresa where i.id is null) then

    raise exception 'Componente não pertence à empresa'; end if;
  -- Importação de pedidos (21/12/2026): pedidos já fechados no sistema anterior entram mesmo faltando peça (o estoque vê a
  -- falta em Gestão do acervo > Próximas saídas). A marca só é ligada por pedido_importacao_confirmar_sem_personalizacoes.
  if coalesce(current_setting('acervo.importacao_sem_estoque', true), '') = 'sim' then return; end if;

  for d in

    with lista as (select (x->>'item_id')::uuid id, greatest(sum((x->>'quantidade_solicitada')::numeric)-public.pedido_sublocado_qtd(p_pedido,(x->>'item_id')::uuid),0) qtd from jsonb_array_elements(p_itens) x group by 1),

    pecas as (

      select l.id, l.qtd from lista l join itens i on i.id = l.id where coalesce(lower(i.tipo), '') <> 'kit'

      union all select k.item_id, l.qtd * k.quantidade from lista l join itens i on i.id = l.id and lower(i.tipo) = 'kit' join kit_itens k on k.kit_id = i.id

    ), nec as (select id, sum(qtd) qtd from pecas group by id),

    atual as (

      select x.id, sum(x.q) q from (

        select s.item_id id, s.quantidade_solicitada q from separacoes_itens s join itens i on i.id = s.item_id where s.separacao_pedido_id = p_pedido and coalesce(lower(i.tipo), '') <> 'kit'

        union all select k.item_id, s.quantidade_solicitada * k.quantidade from separacoes_itens s join kit_itens k on k.kit_id = s.item_id where s.separacao_pedido_id = p_pedido) x group by 1)

    select n.id, n.qtd, l.total, l.manutencao, l.reservado, l.bloqueado, l.livre

      from nec n join public.operacao_livre_calc(p_empresa, p_inicio, p_fim, p_pedido) l on l.item_id = n.id

     where n.qtd > l.livre and not (public.acervo_item_bloqueado(p_empresa, n.id) and n.qtd <= coalesce((select a.q from atual a where a.id = n.id), 0))

  loop

    select coalesce(nullif(btrim(descricao_total),''), nullif(btrim(produto),''), 'Item') into identificacao from itens where id = d.id;

    if public.acervo_item_bloqueado(p_empresa, d.id) then

      raise exception 'O item "%" está em contagem no estoque (faltou ou sobrou numa volta de evento) e não entra em novos pedidos até o estoque contar. Fale com o estoque.', identificacao;

    end if;

    raise exception 'Não há "%" suficiente nessas datas: o pedido precisa de % e há % livre(s) no período (estoque %, em manutenção %, já reservado em outros pedidos %, em contagem %). Em kits, a conta é por peça do kit.',

      identificacao, trim_scale(d.qtd), trim_scale(d.livre), trim_scale(d.total), trim_scale(d.manutencao), trim_scale(d.reservado), trim_scale(d.bloqueado);

  end loop;

end $function$;

create or replace function public.pedido_importacao_confirmar_sem_personalizacoes(p_id uuid, p_pedido jsonb, p_itens jsonb, p_codigos jsonb, p_conferencia jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare x pedido_importacoes; r jsonb; quem text; principal separacoes_pedidos;
begin
  select * into x from pedido_importacoes where id=p_id for update;
  if not found or not operacao_pode(x.empresa_id,'comercial.pedidos.criar') then raise exception 'Sem permissão para conferir este pedido' using errcode='42501'; end if;
  if x.status='abastecido' then raise exception 'Este pedido já foi conferido por % e está no sistema', x.conferido_por_nome; end if;
  if x.status<>'conferir' then raise exception 'Este pedido ainda não está pronto para conferência'; end if;
  if (p_pedido->>'empresa_id')::uuid is distinct from x.empresa_id then raise exception 'Empresa inválida'; end if;
  if coalesce(p_pedido->>'pedido_origem_id','')<>'' then
    select * into principal from separacoes_pedidos where id=(p_pedido->>'pedido_origem_id')::uuid and empresa_id=x.empresa_id;
    if not found then raise exception 'O pedido principal não foi encontrado'; end if;
    if principal.pedido_origem_id is not null then raise exception 'O pedido % já é um pedido extra', principal.numero_pedido; end if;
    if principal.numero_pedido is distinct from p_pedido->>'numero_pedido' then
      raise exception 'O pedido extra precisa ter o mesmo número do principal (%)', principal.numero_pedido; end if;
  elsif exists(select 1 from separacoes_pedidos where empresa_id=x.empresa_id and numero_pedido=p_pedido->>'numero_pedido') then
    raise exception 'Já existe um pedido número % no sistema', p_pedido->>'numero_pedido'; end if;
  quem:=pedido_importacao_nome(x.empresa_id);
  -- pedido do sistema anterior: entra mesmo sem estoque livre (vale só nesta transação; ver operacao_validar_reserva)
  perform set_config('acervo.importacao_sem_estoque', 'sim', true);
  r:=pedido_salvar_integrado(null, jsonb_set(p_pedido,'{observacoes,importacao}', jsonb_build_object('id',x.id,'arquivo',x.arquivo_nome,
      'numero_origem',x.numero_origem,'conferido_por',auth.uid(),'conferido_por_nome',quem,'conferido_em',now())), p_itens, null);
  insert into pedido_importacao_codigos(empresa_id,codigo,item_id,atualizado_por)
    select distinct on (c->>'codigo') x.empresa_id,c->>'codigo',i.id,auth.uid() from jsonb_array_elements(coalesce(p_codigos,'[]')) c
      join itens i on i.id=(c->>'item_id')::uuid and i.empresa_id=x.empresa_id where coalesce(c->>'codigo','')<>''
    on conflict(empresa_id,codigo) do update set item_id=excluded.item_id,atualizado_em=now(),atualizado_por=excluded.atualizado_por;
  update pedido_importacoes set status='abastecido',pedido_id=(r->>'id')::uuid,conferencia=p_conferencia,
    conferido_por=auth.uid(),conferido_por_nome=quem,conferido_em=now() where id=x.id;
  return r || jsonb_build_object('conferido_por',quem);
end $$;
