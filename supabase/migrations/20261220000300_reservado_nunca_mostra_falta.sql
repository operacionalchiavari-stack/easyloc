-- Pedido já reservado não mostra falta no que já reservou e continua podendo ser salvo (pedido do usuário, 20/12/2026).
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
           -- o período pedido cabe no que o pedido já tinha reservado
           exists (select 1 from separacoes_pedidos p where p.id = p_pedido and p_inicio >= coalesce(p.data_entrega, p.data_evento)
                     and p_fim <= coalesce(p.data_coleta, p.data_evento_fim, p.data_evento)) mesmo_periodo,
           greatest(0, l.total - l.manutencao - l.reservado - l.bloqueado) livre_real
      from nec n join public.operacao_livre_calc(p_empresa, p_inicio, p_fim, p_pedido) l on l.item_id = n.id where n.qtd > l.livre
  ), faltas as (
    -- O que o pedido já reservou nunca aparece como falta (a peça estava livre na reserva): se ela se perdeu depois, quem
    -- resolve é o estoque, em Gestão do acervo > Próximas saídas. Reserva nova, aumento ou datas maiores continuam avisando.
    select b.id, b.qtd, case when b.qtd > b.livre_real then b.livre_real else b.livre end livre, b.qtd <= b.livre_real as contagem
      from base b where not (b.ja_reservado and (b.mesmo_periodo or (b.qtd <= b.livre_real and acervo_item_bloqueado(p_empresa, b.id))))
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

CREATE OR REPLACE FUNCTION public.pedido_salvar_integrado_base_fluxo(p_id uuid, p_pedido jsonb, p_itens jsonb, p_revisao bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p public.separacoes_pedidos; novo public.separacoes_pedidos; r record; alvo record; etq record; permitido numeric; saldo_linha numeric;
  empresa uuid := (p_pedido->>'empresa_id')::uuid;
  quantidade numeric; anterior numeric; reserva boolean; reduziu boolean:=false; mudou boolean:=false; finalizado boolean;
begin
  if not public.eh_membro_empresa(empresa) or not public.funcionario_pode(empresa,auth.uid(),case when p_id is null then 'comercial.pedidos.criar' else 'comercial.pedidos.editar' end) then raise exception 'Sem permissão para salvar pedido'; end if;
  perform public.reserva_travar_empresa(empresa);
  if coalesce(jsonb_typeof(p_itens),'')<>'array' then raise exception 'Lista de itens inválida'; end if;
  if exists(select 1 from jsonb_array_elements(p_itens) x where x->>'quantidade_solicitada' is null or (x->>'quantidade_solicitada')::numeric<=0 or (x->>'quantidade_solicitada')::numeric='NaN'::numeric or x->>'item_id' is null) then raise exception 'Quantidade inválida'; end if;
  if exists(select 1 from jsonb_array_elements(p_itens) x left join public.itens i on i.id=(x->>'item_id')::uuid and i.empresa_id=empresa where i.id is null) then raise exception 'Item não pertence à empresa'; end if;
  if p_id is not null then
    select * into strict p from public.separacoes_pedidos where id=p_id and empresa_id=empresa for update;
    if p_revisao is null or p.revisao<>p_revisao then raise exception 'Pedido alterado em outro aparelho. Reabra o pedido antes de salvar'; end if;
  end if;
  reserva := coalesce(p_pedido->>'status_comercial','orcamento') in ('pre_reserva','aprovado','enviado','finalizado');
  -- Pré-reserva tem validade (out/2026): obrigatória, e não pode ser informada/trocada para uma data que já passou.
  if p_pedido->>'status_comercial'='pre_reserva' then
    if nullif(p_pedido->>'pre_reserva_ate','') is null then raise exception 'Informe até quando vale a pré-reserva'; end if;
    if (p_pedido->>'pre_reserva_ate')::date<current_date and (p_pedido->>'pre_reserva_ate')::date is distinct from p.pre_reserva_ate then
      raise exception 'A validade da pré-reserva não pode ser uma data que já passou';
    end if;
  end if;
  -- Dados obrigatórios do pedido (out/2026, pedido do usuário): sem cliente, local e as datas não dá pra saber a
  -- disponibilidade nem montar a logística. Vale para qualquer situação, inclusive orçamento.
  if nullif(btrim(coalesce(p_pedido->>'cliente_nome','')),'') is null or lower(btrim(p_pedido->>'cliente_nome')) in ('cliente nao informado','cliente não informado') then
    raise exception 'Informe o cliente do pedido'; end if;
  if nullif(btrim(coalesce(p_pedido->>'local_nome','')),'') is null then raise exception 'Informe o local do evento'; end if;
  if nullif(p_pedido->>'data_evento','') is null then raise exception 'Informe a data do evento'; end if;
  if nullif(p_pedido->>'data_entrega','') is null then raise exception 'Informe a data de entrega'; end if;
  if nullif(p_pedido->>'data_coleta','') is null then raise exception 'Informe a data de coleta'; end if;
  if nullif(p_pedido->>'pedido_origem_id','') is not null then
    -- pedido extra: a entrega pode ser até a coleta (o evento já pode estar acontecendo)
    if (p_pedido->>'data_entrega')::date > (p_pedido->>'data_coleta')::date then raise exception 'A entrega do pedido extra precisa ser até a coleta'; end if;
  elsif (p_pedido->>'data_entrega')::date > (p_pedido->>'data_evento')::date then raise exception 'A entrega precisa ser no dia do evento ou antes'; end if;
  if (p_pedido->>'data_coleta')::date < coalesce(nullif(p_pedido->>'data_evento_fim','')::date, (p_pedido->>'data_evento')::date) then
    raise exception 'A coleta precisa ser no último dia do evento ou depois'; end if;
  if reserva and jsonb_array_length(p_itens)=0 then raise exception 'Adicione materiais antes de reservar o pedido'; end if;
  finalizado := p.status in ('separado','separado_com_divergencia') or coalesce(p.status_operacional,'')<>'';
  for r in select item_id,sum(quantidade_solicitada) qtd,sum(quantidade_separada) separada from public.separacoes_itens where separacao_pedido_id=p.id group by item_id loop
    select coalesce(sum((x->>'quantidade_solicitada')::numeric),0) into quantidade from jsonb_array_elements(p_itens) x where (x->>'item_id')::uuid=r.item_id;
    if not reserva then quantidade:=0; end if;
    reduziu:=reduziu or quantidade<r.qtd; mudou:=mudou or quantidade<>r.qtd;
    if quantidade<r.separada then raise exception 'A triagem precisa desfazer a separação das peças antes de reduzir a quantidade'; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_itens) x where not exists(select 1 from public.separacoes_itens i where i.separacao_pedido_id=p.id and i.item_id=(x->>'item_id')::uuid)) and reserva then mudou:=true; end if;
  if finalizado and mudou then raise exception 'Separação finalizada: não é permitido acrescentar, retirar ou substituir materiais'; end if;
  if p.status in ('em_separacao','pausado') and reduziu and p.reducao_liberada_em is null then raise exception 'Apenas acréscimos são permitidos. Solicite liberação de retirada na triagem'; end if;
  if p.status in ('em_separacao','pausado') and (p_pedido->>'status_comercial' is distinct from p.status_comercial) then raise exception 'Não altere o status comercial durante a separação'; end if;
  novo:=jsonb_populate_record(p,p_pedido - array['id','status','status_operacional','operacao','revisao','reducao_liberada_em','reducao_liberada_por','encerrado_operacional_em']);
  if p.status in ('em_separacao','pausado') and
    row(novo.cliente_id,novo.cliente_nome,novo.local_id,novo.local_nome,novo.data_evento,novo.data_evento_fim,novo.data_entrega,novo.data_coleta)
      is distinct from row(p.cliente_id,p.cliente_nome,p.local_id,p.local_nome,p.data_evento,p.data_evento_fim,p.data_entrega,p.data_coleta) then
    raise exception 'Durante a separação, altere somente os materiais. Dados e datas do pedido estão bloqueados';
  end if;
  -- Pedido que já reservava as mesmas peças no mesmo período não passa de novo pela conferência: se uma peça se perdeu depois,
  -- o estoque resolve (Próximas saídas); o resto do pedido continua podendo ser salvo. Mudou peça, quantidade, datas ou
  -- passou a reservar agora: confere aqui e de novo no fim (gatilho reserva_saldo_obrigatorio).
  if reserva and (p_id is null or mudou or coalesce(p.status_comercial,'orcamento') not in ('pre_reserva','aprovado','enviado','finalizado')
     or row(coalesce(novo.data_entrega,novo.data_evento),coalesce(novo.data_coleta,novo.data_evento_fim,novo.data_evento))
        is distinct from row(coalesce(p.data_entrega,p.data_evento),coalesce(p.data_coleta,p.data_evento_fim,p.data_evento))) then
    perform public.operacao_validar_reserva(empresa,p.id,p_itens,coalesce(novo.data_entrega,novo.data_evento),coalesce(novo.data_coleta,novo.data_evento_fim,novo.data_evento));
  end if;
  perform set_config('app.pedido_salvar','sim',true);
  if p_id is null then
    novo.id:=gen_random_uuid();novo.status:='pendente';novo.revisao:=0;novo.criado_em:=now();novo.operacao:='{}';
    insert into public.separacoes_pedidos select novo.*;
    p.id:=novo.id;
  else
    update public.separacoes_pedidos set cliente_id=novo.cliente_id,cliente_nome=novo.cliente_nome,contato_cliente=novo.contato_cliente,
      tipo_evento=novo.tipo_evento,local_id=novo.local_id,local_nome=novo.local_nome,data_evento=novo.data_evento,data_evento_fim=novo.data_evento_fim,
      data_entrega=novo.data_entrega,data_coleta=novo.data_coleta,data_hora=novo.data_hora,valor_total=novo.valor_total,status_comercial=novo.status_comercial,
      pre_reserva_ate=novo.pre_reserva_ate,
      observacoes=novo.observacoes,revisao=revisao+1,atualizado_em=now(),
      reducao_liberada_em=null,reducao_liberada_por=null where id=p.id;
  end if;
  if reserva then
    for r in select (x->>'item_id')::uuid item_id,sum((x->>'quantidade_solicitada')::numeric) qtd,min(x->>'item_nome') nome,min(x->>'codigo_item') codigo,min(x->>'foto_url') foto from jsonb_array_elements(p_itens) x group by (x->>'item_id')::uuid loop
      select coalesce(sum(quantidade_solicitada),0) into anterior from public.separacoes_itens where separacao_pedido_id=p.id and item_id=r.item_id;
      if r.qtd>anterior then
        select id into alvo from public.separacoes_itens where separacao_pedido_id=p.id and item_id=r.item_id order by created_at,id limit 1;
        if found then update public.separacoes_itens set quantidade_solicitada=quantidade_solicitada+r.qtd-anterior,atualizado_em=now() where id=alvo.id;
        else insert into public.separacoes_itens(empresa_id,separacao_pedido_id,item_id,item_nome,codigo_item,foto_url,quantidade_solicitada) values(empresa,p.id,r.item_id,r.nome,r.codigo,r.foto,r.qtd); end if;
      end if;
    end loop;
  end if;
  -- Reduz somente a parcela ainda não separada; etiquetas já lidas impedem a retirada.
  for r in select item_id,sum(quantidade_solicitada) qtd from public.separacoes_itens where separacao_pedido_id=p.id group by item_id loop
    select coalesce(sum((x->>'quantidade_solicitada')::numeric),0) into quantidade from jsonb_array_elements(p_itens) x where (x->>'item_id')::uuid=r.item_id;
    if not reserva then quantidade:=0; end if;
    anterior:=r.qtd-quantidade;
    if anterior<=0 then continue; end if;
    for alvo in select * from public.separacoes_itens where separacao_pedido_id=p.id and item_id=r.item_id order by created_at desc,id for update loop
      quantidade:=least(anterior,alvo.quantidade_solicitada-alvo.quantidade_separada);
      if quantidade<=0 then continue; end if;
      saldo_linha:=alvo.quantidade_solicitada-quantidade;
      if exists(select 1 from jsonb_each(coalesce(alvo.componentes,'{}')) c join public.kit_itens k on k.kit_id=alvo.item_id and k.item_id=c.key::uuid
        where coalesce((c.value->>'separado')::numeric,0)>saldo_linha*k.quantidade) then raise exception 'A triagem precisa desmarcar os componentes excedentes antes da retirada'; end if;
      for etq in select distinct item_id from public.separacoes_etiquetas where separacao_item_id=alvo.id loop
        permitido:=saldo_linha*case when etq.item_id=alvo.item_id then 1 else coalesce((select max(k.quantidade) from public.kit_itens k where k.kit_id=alvo.item_id and k.item_id=etq.item_id),0) end;
        if exists(select 1 from public.separacoes_etiquetas where separacao_item_id=alvo.id and item_id=etq.item_id and sequencia>permitido and (lida_separacao_em is not null or lida_carregamento_em is not null)) then raise exception 'A triagem precisa desmarcar as etiquetas excedentes antes da retirada'; end if;
        delete from public.separacoes_etiquetas where separacao_item_id=alvo.id and item_id=etq.item_id and sequencia>permitido;
        update public.separacoes_etiquetas set total_item=permitido::integer where separacao_item_id=alvo.id and item_id=etq.item_id;
      end loop;
      if quantidade=alvo.quantidade_solicitada then delete from public.separacoes_itens where id=alvo.id;
      elsif quantidade>0 then update public.separacoes_itens set quantidade_solicitada=quantidade_solicitada-quantidade,atualizado_em=now() where id=alvo.id; end if;
      anterior:=anterior-quantidade;exit when anterior<=0;
    end loop;
  end loop;
  perform set_config('app.pedido_salvar','nao',true);
  insert into public.pedido_cronograma_pendencias(pedido_id,empresa_id,revisao)
    select id,empresa_id,revisao from public.separacoes_pedidos where id=p.id
    on conflict(pedido_id) do update set revisao=excluded.revisao,criado_em=now();
  return (select jsonb_build_object('id',id,'revisao',revisao) from public.separacoes_pedidos where id=p.id);
end $function$;
