-- Classificação financeira por item, revisada em Compras e preservada nas parcelas.
begin;
alter table public.fin_pagar add column if not exists rateio jsonb;
alter table public.compras_auditoria add column if not exists detalhes jsonb;
alter table public.manutencao_predial_solicitacoes add column if not exists classificacao_financeira jsonb;

create or replace function public.compras_classificacao_contexto(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  if auth.uid() is null or not eh_membro_empresa(p_empresa) or not seguranca_2fa_ok() or not (
    funcionario_tabela_permitida(p_empresa,'almoxarifado_compras','select')
    or funcionario_pode(p_empresa,auth.uid(),'geral.solicitacoes.criar')
    or funcionario_pode(p_empresa,auth.uid(),'geral.manutencao.criar')
    or fin_pode(p_empresa,'financeiro.contas_pagar.editar')) then
    raise exception 'Sem acesso à classificação de compras' using errcode='42501';
  end if;
  return jsonb_build_object('categorias',coalesce((select jsonb_agg(jsonb_build_object(
    'id',c.id,'codigo',c.codigo,'nome',c.nome,'chave',c.chave) order by c.codigo)
    from fin_categorias c where c.empresa_id=p_empresa and c.tipo='saida' and c.ativo
    and not exists(select 1 from fin_categorias f where f.pai_id=c.id and f.empresa_id=p_empresa and f.ativo)), '[]'));
end $$;

create or replace function public.compras_classificacao_validar(p_empresa uuid,p_categoria uuid)
returns void language plpgsql stable security definer set search_path=public as $$
begin
  if p_categoria is null or not exists(select 1 from fin_categorias c where c.id=p_categoria and c.empresa_id=p_empresa
    and c.tipo='saida' and c.ativo and not exists(select 1 from fin_categorias f where f.pai_id=c.id and f.empresa_id=p_empresa and f.ativo)) then
    raise exception 'Escolha um plano de contas de despesa ativo, sem subdivisões';
  end if;
end $$;

create or replace function public.compras_classificar_itens(p_empresa uuid,p_id uuid,p_itens jsonb,p_versao timestamptz)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r compras_registros; i jsonb; e jsonb; itens jsonb:='[]'; anterior jsonb;
begin
  if auth.uid() is null or not eh_membro_empresa(p_empresa) or not seguranca_2fa_ok() or not
    funcionario_tabela_permitida(p_empresa,'almoxarifado_compras','update') then
    raise exception 'Sem permissão para revisar compras' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('compras:'||p_empresa::text,0));
  select * into r from compras_registros where id=p_id and empresa_id=p_empresa for update;
  if not found or r.tipo not in ('cotacao','pedido') or r.status in ('encerrada','cancelada','cancelado') then
    raise exception 'Compra indisponível para classificação';
  end if;
  if r.updated_at is distinct from p_versao then raise exception 'A compra foi alterada. Reabra a revisão.' using errcode='40001'; end if;
  if r.tipo='pedido' and exists(select 1 from fin_pagar where empresa_id=p_empresa and origem='compra' and origem_id=r.id and status<>'cancelado') then
    raise exception 'Esta compra já está no Financeiro. Solicite a correção por lá.';
  end if;
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens)=0
    or (select count(*)<>count(distinct x->>'id') from jsonb_array_elements(p_itens)x) then raise exception 'Itens inválidos'; end if;
  if exists(select 1 from jsonb_array_elements(p_itens)x where not exists(
    select 1 from jsonb_array_elements(r.dados->'items')y where y->>'id'=x->>'id' and not coalesce((y->>'comprado')::boolean,false))) then
    raise exception 'Item fora desta compra ou já comprado';
  end if;
  anterior:=r.dados->'items';
  for i in select value from jsonb_array_elements(anterior) loop
    select value into e from jsonb_array_elements(p_itens) where value->>'id'=i->>'id';
    if e is not null then
      perform compras_classificacao_validar(p_empresa,nullif(e->>'categoria_id','')::uuid);
      if length(trim(coalesce(e->>'finalidade',''))) not between 3 and 1000 then raise exception 'Informe a finalidade do item'; end if;
      i:=i||jsonb_build_object('financeiro_categoria_id',e->>'categoria_id','finalidade',trim(e->>'finalidade'),
        'financeiro_categoria_nome',(select nome from fin_categorias where id=(e->>'categoria_id')::uuid),
        'financeiro_revisado_por',auth.uid(),'financeiro_revisado_em',now());
    end if;
    itens:=itens||jsonb_build_array(i);
  end loop;
  update compras_registros set dados=dados||jsonb_build_object('items',itens,'classificacao_versao',1),updated_at=clock_timestamp()
    where id=r.id returning * into r;
  insert into compras_auditoria(empresa_id,acao,registro_id,detalhes) values(p_empresa,'classificacao_financeira',r.id,
    jsonb_build_object('antes',anterior,'depois',itens,'usuario',auth.uid()));
  return compras_json(r);
end $$;

-- A cotação recebe as sugestões das necessidades. A revisão acontece antes de emitir o pedido.
create or replace function public.compras_classificacao_documento()
returns trigger language plpgsql security definer set search_path=public as $$
declare i jsonb; sugestao jsonb; itens jsonb:='[]'; q compras_registros;
begin
  if new.tipo='cotacao' then
    for i in select value from jsonb_array_elements(coalesce(new.dados->'items','[]')) loop
      i:=i-'financeiro_revisado_por'-'financeiro_revisado_em';
      if nullif(i->>'financeiro_categoria_id','') is null then
        select case when count(distinct n.dados->>'financeiro_categoria_id')=1 then jsonb_build_object(
          'financeiro_categoria_id',min(n.dados->>'financeiro_categoria_id'),
          'financeiro_motivo',string_agg(distinct n.dados->>'financeiro_motivo','; '),
          'finalidade',string_agg(distinct coalesce(n.dados->>'finalidade',n.dados->>'motivo',n.dados->>'descricao_item'),'; ')) else '{}'::jsonb end
          into sugestao from jsonb_array_elements(coalesce(i->'need_allocations','[]')) a
          join compras_registros n on n.id=(a->>'purchase_request_id')::uuid and n.empresa_id=new.empresa_id
          where n.tipo='necessidade';
        i:=i||coalesce(sugestao,'{}');
      end if;
      itens:=itens||jsonb_build_array(i);
    end loop;
    new.dados:=new.dados||jsonb_build_object('items',itens);
  elsif new.tipo='pedido' and nullif(new.dados->>'quotation_id','') is not null then
    select * into q from compras_registros where id=(new.dados->>'quotation_id')::uuid and empresa_id=new.empresa_id and tipo='cotacao' for update;
    for i in select value from jsonb_array_elements(coalesce(new.dados->'items','[]')) loop
      select value into sugestao from jsonb_array_elements(q.dados->'items') where value->>'id'=i->>'quotation_item_id';
      if sugestao is null or nullif(sugestao->>'financeiro_revisado_por','') is null then
        raise exception 'Revise o plano de contas de cada item antes de emitir o pedido';
      end if;
      perform compras_classificacao_validar(new.empresa_id,nullif(sugestao->>'financeiro_categoria_id','')::uuid);
      i:=i||jsonb_build_object('financeiro_categoria_id',sugestao->>'financeiro_categoria_id','finalidade',sugestao->>'finalidade',
        'financeiro_categoria_nome',(select nome from fin_categorias where id=(sugestao->>'financeiro_categoria_id')::uuid),
        'financeiro_revisado_por',sugestao->>'financeiro_revisado_por','financeiro_revisado_em',sugestao->>'financeiro_revisado_em');
      itens:=itens||jsonb_build_array(i);
    end loop;
    new.dados:=new.dados||jsonb_build_object('items',itens,'classificacao_versao',1);
  end if;
  return new;
end $$;

-- A sugestão da manutenção acompanha a necessidade de serviço, sem aprovação automática.
do $$
declare d text;
begin
  select pg_get_functiondef('public.manutencao_predial_operar_base(uuid,text,jsonb)'::regprocedure) into d;
  if position('classificacao_financeira' in d)=0 then
    if position('criado_por,solicitante_nome)' in d)=0 then raise exception 'Manutenção: inclusão não encontrada'; end if;
    d:=replace(d,'criado_por,solicitante_nome)','criado_por,solicitante_nome,classificacao_financeira)');
    d:=replace(d,'auth.uid(),usuario_nome) returning * into r;',
      'auth.uid(),usuario_nome,jsonb_build_object(''financeiro_categoria_id'',p_dados->>''financeiro_categoria_id'',''financeiro_motivo'',left(p_dados->>''financeiro_motivo'',1000),''finalidade'',left(p_dados->>''finalidade'',1000))) returning * into r;');
    execute d;
  end if;
  select pg_get_functiondef('public.compras_manutencao_sincronizar(public.manutencao_predial_solicitacoes)'::regprocedure) into d;
  if position('classificacao_financeira' in d)=0 then
    d:=replace(d,'''origem'', ''manutencao'',','''financeiro_categoria_id'',s.classificacao_financeira->>''financeiro_categoria_id'',''financeiro_motivo'',s.classificacao_financeira->>''financeiro_motivo'',''finalidade'',coalesce(s.classificacao_financeira->>''finalidade'',s.descricao),''origem'', ''manutencao'',');
    if position('classificacao_financeira' in d)=0 then raise exception 'Manutenção: necessidade não encontrada'; end if;
    execute d;
  end if;
end $$;

-- Correções pelo Financeiro mantêm proporções, evidências e auditoria, inclusive após a baixa.
do $$ begin
  if to_regprocedure('public.fin_editar_titulo_classificacao_base(uuid,text,uuid,jsonb)') is null then
    alter function public.fin_editar_titulo(uuid,text,uuid,jsonb) rename to fin_editar_titulo_classificacao_base;
  end if;
end $$;
create or replace function public.fin_editar_titulo(p_empresa uuid,p_tipo text,p_id uuid,p_dados jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare t fin_pagar; e jsonb; itens jsonb:='[]'; i int:=0; cat uuid;
begin
  if not fin_pode(p_empresa,case when p_tipo='receber' then 'financeiro.contas_receber.editar' else 'financeiro.contas_pagar.editar' end) then
    raise exception 'Sem permissão' using errcode='42501'; end if;
  if p_tipo='pagar' then
    select * into t from fin_pagar where id=p_id and empresa_id=p_empresa for update;
    if jsonb_typeof(t.rateio)='array' and jsonb_array_length(t.rateio)>0 then
      if p_dados ? 'categoria_id' then raise exception 'Altere as categorias na composição desta conta'; end if;
      if p_dados ? 'rateio' then
        if nullif(p_dados->>'rateio_versao','')::timestamptz is distinct from t.updated_at then raise exception 'A conta foi alterada. Reabra antes de corrigir.' using errcode='40001'; end if;
        if length(trim(coalesce(p_dados->>'motivo_classificacao',''))) not between 5 and 1000 then raise exception 'Informe o motivo da correção da classificação'; end if;
        if jsonb_typeof(p_dados->'rateio') is distinct from 'array' or jsonb_array_length(p_dados->'rateio')<>jsonb_array_length(t.rateio) then
          raise exception 'A composição foi alterada. Reabra esta conta.'; end if;
        for e in select value from jsonb_array_elements(t.rateio) loop
          cat:=nullif(p_dados->'rateio'->i->>'categoria_id','')::uuid;
          perform compras_classificacao_validar(p_empresa,cat);
          itens:=itens||jsonb_build_array(e||jsonb_build_object('categoria_id',cat));
          i:=i+1;
        end loop;
      end if;
    elsif p_dados ? 'rateio' then raise exception 'Esta conta não possui composição por item'; end if;
  elsif p_dados ? 'rateio' then raise exception 'Correção de composição disponível apenas em contas a pagar'; end if;
  perform fin_editar_titulo_classificacao_base(p_empresa,p_tipo,p_id,p_dados);
  if p_tipo='pagar' and p_dados ? 'rateio' then
    -- Une categorias iguais, preservando os itens da origem.
    with partes as (select value from jsonb_array_elements(itens)),
    grupos as (select value->>'categoria_id' c,sum((value->>'fator')::numeric) f from partes group by 1)
    select jsonb_agg(jsonb_build_object('categoria_id',g.c,'categoria_nome',(select nome from fin_categorias where id=g.c::uuid),'fator',g.f,'itens',
      (select coalesce(jsonb_agg(x),'[]') from partes a cross join lateral jsonb_array_elements(coalesce(a.value->'itens','[]')) x
        where a.value->>'categoria_id'=g.c)) order by g.c) into itens from grupos g;
    update fin_pagar set rateio=itens,categoria_id=case when jsonb_array_length(itens)=1 then (itens->0->>'categoria_id')::uuid end,
      updated_at=clock_timestamp() where id=t.id and empresa_id=p_empresa;
  end if;
end $$;
revoke all on function public.fin_editar_titulo_classificacao_base(uuid,text,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.fin_editar_titulo(uuid,text,uuid,jsonb) from public,anon;
grant execute on function public.fin_editar_titulo(uuid,text,uuid,jsonb) to authenticated;
drop trigger if exists compras_classificacao_documento on public.compras_registros;
create trigger compras_classificacao_documento before insert on public.compras_registros for each row execute function public.compras_classificacao_documento();

create or replace function public.compras_rateio_financeiro(p_empresa uuid,p_pedido uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare r compras_registros; i jsonb; total numeric; resultado jsonb;
begin
  select * into r from compras_registros where id=p_pedido and empresa_id=p_empresa and tipo='pedido';
  if not found then raise exception 'Pedido de compra não encontrado'; end if;
  -- Compras antigas permanecem com sua classificação atual até revisão explícita.
  if coalesce((r.dados->>'classificacao_versao')::int,0)<>1 then return null; end if;
  for i in select value from jsonb_array_elements(r.dados->'items') loop
    perform compras_classificacao_validar(p_empresa,nullif(i->>'financeiro_categoria_id','')::uuid);
    if nullif(i->>'financeiro_revisado_por','') is null then raise exception 'Item sem revisão financeira de Compras'; end if;
    if coalesce((i->>'valor_total')::numeric,0)<0 then raise exception 'Valor de item inválido'; end if;
  end loop;
  select sum((x->>'valor_total')::numeric) into total from jsonb_array_elements(r.dados->'items')x;
  if total is null or total<=0 then raise exception 'Compra sem valor para distribuir'; end if;
  -- Frete, descontos e diferenças do recebimento são distribuídos proporcionalmente aos itens.
  select jsonb_agg(jsonb_build_object('categoria_id',cat,'categoria_nome',(select nome from fin_categorias where id=cat::uuid),'fator',valor/total,'itens',itens) order by cat) into resultado from (
    select x->>'financeiro_categoria_id' cat,sum((x->>'valor_total')::numeric) valor,
      jsonb_agg(jsonb_build_object('id',x->>'id','nome',x->>'nome','finalidade',x->>'finalidade',
        'valor_base',(x->>'valor_total')::numeric,'revisado_por',x->>'financeiro_revisado_por','revisado_em',x->>'financeiro_revisado_em')) itens
    from jsonb_array_elements(r.dados->'items')x where (x->>'valor_total')::numeric>0 group by x->>'financeiro_categoria_id') partes;
  return resultado;
end $$;

create or replace function public.fin_compra_rateio_inserir()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.origem='compra' and new.origem_id is not null then
    new.rateio:=compras_rateio_financeiro(new.empresa_id,new.origem_id);
    if new.rateio is not null then
      new.categoria_id:=case when jsonb_array_length(new.rateio)=1 then (new.rateio->0->>'categoria_id')::uuid end;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists fin_compra_rateio_inserir on public.fin_pagar;
create trigger fin_compra_rateio_inserir before insert on public.fin_pagar for each row execute function public.fin_compra_rateio_inserir();

create or replace view public.fin_pagar_dre with (security_invoker=true) as
select p.id,p.empresa_id,p.origem,p.origem_id,p.grupo,p.fornecedor_id,p.fornecedor_nome,p.documento,p.descricao,
  p.emissao,p.competencia,p.vencimento,p.valor*x.f valor,p.pago*x.f pago,p.aberto*x.f aberto,p.parcela,p.parcelas,
  p.forma,p.conta_id,coalesce(x.cat,p.categoria_id) categoria_id,p.centro_custo_id,p.status,p.observacoes,
  p.created_at,p.updated_at,p.programado_para,x.f fator
from fin_pagar p cross join lateral(select nullif(e->>'categoria_id','')::uuid cat,coalesce((e->>'fator')::numeric,1) f
  from jsonb_array_elements(case when jsonb_typeof(p.rateio)='array' and jsonb_array_length(p.rateio)>0 then p.rateio else '[{"fator":1}]' end)e)x;
grant select on public.fin_pagar_dre to authenticated;

-- As consultas de resultado abrem as partes; bancos e contas a pagar continuam com o título único.
do $$
declare nome text; d text;
begin
  foreach nome in array array['fin_dre','fin_dre_centros','fin_dre_caixa_centros','fin_dre_lancamentos','fin_extrato_dre'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname=nome;
    if d is null then raise exception 'Consulta de resultado ausente: %',nome; end if;
    d:=replace(d,'from fin_pagar g','from fin_pagar_dre g');
    d:=replace(d,'join fin_pagar g','join fin_pagar_dre g');
    if nome='fin_dre_caixa_centros' and position('b.valor * g.fator' in d)=0 then d:=replace(d,'''saida'', 0, b.valor','''saida'', 0, b.valor * g.fator'); end if;
    if nome='fin_dre_lancamentos' then d:=replace(d,'g.status::text, 1::numeric from fin_pagar_dre','g.status::text, g.fator from fin_pagar_dre'); end if;
    execute d;
  end loop;
end $$;

-- Guarda as sugestões dos assistentes sem considerá-las aprovadas.
do $$
declare d text;
begin
  select pg_get_functiondef('public.compras_galpao(uuid,text,jsonb)'::regprocedure) into d;
  if position('financeiro_categoria_id' in d)=0 then
    if position('''pcp_status'',''published''' in d)=0 then raise exception 'compras_galpao: ponto de persistência ausente'; end if;
    d:=replace(d,'''pcp_status'',''published''','''financeiro_categoria_id'',nullif(p_dados->>''financeiro_categoria_id'',''''),''financeiro_motivo'',left(p_dados->>''financeiro_motivo'',1000),''finalidade'',left(p_dados->>''finalidade'',1000),''pcp_status'',''published''');
    execute d;
  end if;
end $$;

revoke all on function public.compras_classificacao_validar(uuid,uuid), public.compras_rateio_financeiro(uuid,uuid),
  public.compras_classificacao_documento(),public.fin_compra_rateio_inserir() from public,anon,authenticated;
revoke all on function public.compras_classificacao_contexto(uuid),public.compras_classificar_itens(uuid,uuid,jsonb,timestamptz) from public,anon;
grant execute on function public.compras_classificacao_contexto(uuid),public.compras_classificar_itens(uuid,uuid,jsonb,timestamptz) to authenticated;
notify pgrst,'reload schema';
commit;
