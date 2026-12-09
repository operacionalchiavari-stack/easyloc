-- Revisão de Compras: competência, fechamento de parceiros, cancelamento e créditos.
begin;

-- Não recriar o rateio da compra nas cópias do fechamento: o Financeiro pode tê-lo corrigido.
create or replace function public.fin_compra_rateio_inserir()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.origem='compra' and new.origem_id is not null and not new.fechamento_copia then
    new.rateio:=compras_rateio_financeiro(new.empresa_id,new.origem_id);
    if new.rateio is not null then
      new.categoria_id:=case when jsonb_array_length(new.rateio)=1 then (new.rateio->0->>'categoria_id')::uuid end;
    end if;
  end if;
  return new;
end $$;

-- Cancelar qualquer pedido também cancela suas contas, com proteção das baixas e conferências.
create or replace function public.compras_cancelar_titulos() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.tipo='pedido' and new.status='cancelado' and old.status<>'cancelado' then
    perform 1 from fin_pagar where empresa_id=new.empresa_id and origem='compra' and origem_id=new.id for update;
    if exists(select 1 from fin_pagar where empresa_id=new.empresa_id and origem='compra' and origem_id=new.id
      and status<>'cancelado' and (pago>0 or compensado>0)) then
      raise exception 'Esta compra tem pagamento ou crédito aplicado. Ajuste no Financeiro antes de cancelar.';
    end if;
    if exists(select 1 from fin_fechamento_linhas l join fin_fechamentos f on f.id=l.fechamento_id
      where f.empresa_id=new.empresa_id and f.status<>'cancelado' and
      (l.po_id=new.id or l.titulo_id in(select id from fin_pagar where empresa_id=new.empresa_id and origem='compra' and origem_id=new.id))) then
      raise exception 'Esta compra está em um fechamento. Retire suas linhas da conferência no Financeiro antes de cancelar.';
    end if;
    update fin_pagar set status='cancelado',cancelado_em=now(),cancelado_por=auth.uid(),cancelamento_motivo='Compra cancelada'
      where empresa_id=new.empresa_id and origem='compra' and origem_id=new.id and status<>'cancelado';
  end if;
  return new;
end $$;

-- A competência informada prevalece; compras registradas com data anterior não viram despesa de hoje.
-- O mesmo bloqueio protege o pedido que já está em conferência, antes de ser unificado.
do $$ declare d text; begin
  d:=pg_get_functiondef('public.compras_pagamento_aplicar(uuid,uuid,text,jsonb,numeric,text,uuid,date)'::regprocedure);
  if position('teste.compras' in d)>0 then raise exception 'Definição de teste não permitida'; end if;
  if position('compras_revisao_fechamento' in d)=0 then
    d:=replace(d,'  -- cartão: com cartões cadastrados', $patch$
  -- compras_revisao_fechamento: nenhum crédito ou vínculo da conferência pode ser perdido ao refazer.
  if exists(select 1 from fin_pagar where empresa_id=p_empresa and origem='compra' and origem_id=p.id and status<>'cancelado' and compensado>0) then
    raise exception 'Esta compra tem crédito aplicado. Ajuste no Financeiro antes de refazer.';
  end if;
  if exists(select 1 from fin_fechamento_linhas l join fin_fechamentos f on f.id=l.fechamento_id
    where f.empresa_id=p_empresa and f.status<>'cancelado' and
    (l.po_id=p.id or l.titulo_id in(select id from fin_pagar where empresa_id=p_empresa and origem='compra' and origem_id=p.id))) then
    raise exception 'Esta compra está em um fechamento. Retire suas linhas da conferência no Financeiro antes de refazer.';
  end if;
  -- cartão: com cartões cadastrados$patch$);
    d:=replace(d,'doc, desc_, current_date, current_date,',
      'doc, desc_, coalesce(nullif(p.dados->>''data_compra'','''')::date,current_date), coalesce(nullif(p.dados->>''competencia'','''')::date,nullif(p.dados->>''data_compra'','''')::date,current_date),');
    d:=replace(d,'if p_forma not in','if p_forma is null or p_forma not in');
    d:=replace(d,'jsonb_typeof(p_parcelas) <> ''array'' or jsonb_array_length(p_parcelas) = 0',
      'jsonb_typeof(p_parcelas) is distinct from ''array'' or jsonb_array_length(p_parcelas) not between 1 and 48');
    d:=replace(d,'sum((x->>''valor'')::numeric)','sum(round((x->>''valor'')::numeric,2))');
    d:=replace(d,'coalesce((x->>''valor'')::numeric, 0) <= 0',
      'coalesce(x->>''valor'','''') in ('''',''NaN'',''Infinity'',''-Infinity'') or round((x->>''valor'')::numeric,2) <= 0');
    d:=replace(d,'coalesce(p_total, 0) <= 0','coalesce(p_total, 0) <= 0 or p_total::text in (''NaN'',''Infinity'',''-Infinity'')');
    d:=replace(d,'abs(soma - p_total) > 0.05','soma <> round(p_total,2)');
    if position('compras_revisao_fechamento' in d)=0 or position('p.dados->>''competencia''' in d)=0 then raise exception 'Ponto de alteração do pagamento não encontrado'; end if;
    execute d;
  end if;
end $$;

drop function if exists public.compras_pedido_pagamento(uuid,uuid,text,jsonb,numeric,uuid,date);
create or replace function public.compras_pedido_pagamento(p_empresa uuid,p_pedido uuid,p_forma text,p_parcelas jsonb,p_total numeric default null,
  p_cartao uuid default null,p_cartao_compra date default null,p_competencia date default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p compras_registros;
begin
  if auth.uid() is null or not coalesce(eh_membro_empresa(p_empresa),false) or not coalesce(seguranca_2fa_ok(),false)
    or not coalesce(funcionario_tabela_permitida(p_empresa,'almoxarifado_compras','update'),false) then
    raise exception 'Sem permissão para definir o pagamento do pedido.' using errcode='42501';
  end if;
  select * into p from compras_registros where id=p_pedido and empresa_id=p_empresa and tipo='pedido' for update;
  if not found then raise exception 'Pedido de compra não encontrado.'; end if;
  if p_competencia is not null then
    update compras_registros set dados=dados||jsonb_build_object('competencia',p_competencia) where id=p.id;
  end if;
  return compras_pagamento_aplicar(p_empresa,p.id,p_forma,p_parcelas,coalesce(p_total,(p.dados->>'valor_total')::numeric),'Compras',p_cartao,p_cartao_compra);
end $$;
revoke all on function public.compras_pedido_pagamento(uuid,uuid,text,jsonb,numeric,uuid,date,date) from public,anon;
grant execute on function public.compras_pedido_pagamento(uuid,uuid,text,jsonb,numeric,uuid,date,date) to authenticated;

-- A compra mensal tem vencimento provisório no fim de seu ciclo, até o Financeiro combinar as parcelas.
do $$ declare d text; begin
  d:=pg_get_functiondef('public.fin_pagar_fechamento_trg()'::regprocedure);
  d:=replace(d,'new.cartao_id is null and new.fornecedor_id','new.cartao_id is null and new.forma is distinct from ''cartao'' and new.fornecedor_id');
  d:=replace(d,'new.origem in (''frete'',''uber'',''sublocacao'') then','new.origem in (''compra'',''frete'',''uber'',''sublocacao'') then');
  if position('new.origem in (''compra'',''frete'',''uber'',''sublocacao'') then' in d)=0 then raise exception 'Gatilho do período do parceiro não encontrado'; end if;
  execute d;
end $$;

do $$ declare d text; begin
  d:=pg_get_functiondef('public.fornecedores_fechamento_trg()'::regprocedure);
  if position('forma is distinct from' in d)=0 then d:=replace(d,'and cartao_id is null','and cartao_id is null and forma is distinct from ''cartao'''); end if;
  d:=replace(d,'a.origem in (''frete'',''uber'',''sublocacao'')','a.origem in (''compra'',''frete'',''uber'',''sublocacao'')');
  execute d;
end $$;

-- O crédito só pode ser usado com o fornecedor que o concedeu, inclusive em chamadas diretas à API.
do $$ declare d text; begin
  d:=pg_get_functiondef('public.compras_credito_usar(uuid,uuid,numeric,uuid,text)'::regprocedure);
  if position('Crédito e conta devem ser do mesmo fornecedor' in d)=0 then
    d:=replace(d,'  select * into c from',
      '  if auth.uid() is null or not coalesce(eh_membro_empresa(p_empresa),false) or not coalesce(seguranca_2fa_ok(),false) then raise exception ''Sem permissão'' using errcode=''42501''; end if;
  select * into c from');
    d:=replace(d,'    if p_valor > f.aberto then', $patch$
    if (c.fornecedor_id is not null and f.fornecedor_id is distinct from c.fornecedor_id)
      or (c.fornecedor_id is null and (nullif(trim(c.fornecedor_nome),'') is null or f.fornecedor_nome is distinct from c.fornecedor_nome)) then
      raise exception 'Crédito e conta devem ser do mesmo fornecedor.';
    end if;
    if f.fechamento_id is not null then
      raise exception 'Esta conta já está em um fechamento. Desfaça a unificação no Financeiro antes de aplicar o crédito.';
    end if;
    if p_valor > f.aberto then$patch$);
    if position('Crédito e conta devem ser do mesmo fornecedor' in d)=0 then raise exception 'Ponto de validação do crédito não encontrado'; end if;
    execute d;
  end if;
end $$;

-- Não oferecer na lista contas que já têm pagamento unificado.
do $$ declare d text; begin
  d:=pg_get_functiondef('public.compras_creditos_lista(uuid)'::regprocedure);
  d:=replace(d,'and f.aberto > 0','and f.aberto > 0 and f.fechamento_id is null');
  execute d;
end $$;

alter table public.fin_fechamento_itens add column if not exists dados_antes jsonb;

-- Saldo líquido para a cobrança; competência e valor bruto continuam preservados para a DRE.
create or replace function public.fin_fech_compra_valor(p_po uuid,p_titulo uuid)
returns numeric language sql stable set search_path=public as $$
  select coalesce(sum(a.aberto),0) from fin_pagar a where a.status<>'cancelado' and coalesce(a.pago,0)=0
    and ((p_po is not null and a.origem='compra' and a.origem_id=p_po) or (p_po is null and a.id=p_titulo));
$$;

create or replace function public.fin_fechamento_unificar(p_empresa uuid,p_id uuid,p_parcelas jsonb,p_forma text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare f fin_fechamentos; t fin_pagar; p record; x jsonb; v_n int; v_k int:=0; v_total numeric; v_soma numeric;
  v_rest numeric; v_cap numeric; v_caps numeric; v_part numeric; primeiro boolean; v_contas int:=0;
begin
  if auth.uid() is null or not coalesce(eh_membro_empresa(p_empresa),false) or not coalesce(seguranca_2fa_ok(),false)
    or not coalesce(fin_pode(p_empresa,'financeiro.contas_pagar.editar'),false) then raise exception 'Sem permissão' using errcode='42501'; end if;
  select * into f from fin_fechamentos where id=p_id and empresa_id=p_empresa for update;
  if not found or f.status<>'em_conferencia' then raise exception 'Fechamento indisponível para unificação.'; end if;
  if nullif(p_forma,'') is null or p_forma not in ('boleto','pix','transferencia','dinheiro') then raise exception 'Escolha a forma de pagamento do fechamento.'; end if;
  if (f.periodo_ini is null)<>(f.periodo_fim is null) or f.periodo_fim<f.periodo_ini then raise exception 'Período do fechamento inválido.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cobranca_frete:'||p_empresa||':'||f.fornecedor_id,0));
  perform 1 from fin_fechamento_linhas where fechamento_id=f.id for update;
  if exists(select 1 from fin_fechamento_linhas where fechamento_id=f.id and situacao in ('pendente','divergente')) then
    raise exception 'Ainda há linhas da cobrança para decidir.';
  end if;
  if not exists(select 1 from fin_fechamento_linhas where fechamento_id=f.id and situacao in ('conferida','ajustada','lancada')) then
    raise exception 'Nenhuma conta conferida neste fechamento.';
  end if;
  -- Inclui as contas canceladas na verificação: uma conferência antiga não pode ser liquidada silenciosamente.
  if exists(select 1 from fin_fechamento_linhas l left join compras_registros o on o.id=l.po_id
    where l.fechamento_id=f.id and l.situacao in ('conferida','ajustada','lancada') and
    ((l.po_id is not null and (o.id is null or o.empresa_id<>p_empresa or o.status='cancelado'))
     or (l.po_id is null and not exists(select 1 from fin_pagar a where a.id=l.titulo_id and a.empresa_id=p_empresa and a.fornecedor_id=f.fornecedor_id
       and a.status<>'cancelado' and a.pago=0 and a.aguardando_fechamento and a.fechamento_id is null)))) then
    raise exception 'Uma conta da conferência mudou ou está indisponível. Reabra a conferência.';
  end if;
  perform 1 from fin_pagar a where a.empresa_id=p_empresa and a.id in(select tt.id from fin_fechamento_linhas l
    cross join lateral fin_fech_titulos_(l.po_id,l.titulo_id) tt where l.fechamento_id=f.id and l.situacao in ('conferida','ajustada','lancada')) for update;
  if exists(select 1 from fin_fechamento_linhas l where l.fechamento_id=f.id and l.situacao in ('conferida','ajustada','lancada')
    and (not exists(select 1 from fin_fech_titulos_(l.po_id,l.titulo_id)) or abs(l.valor-fin_fech_compra_valor(l.po_id,l.titulo_id))>0.009)) then
    raise exception 'O saldo de uma conta mudou desde a conferência. Confira novamente antes de unificar.';
  end if;
  if exists(select 1 from fin_pagar a where a.id in(select tt.id from fin_fechamento_linhas l
    cross join lateral fin_fech_titulos_(l.po_id,l.titulo_id) tt where l.fechamento_id=f.id and l.situacao in ('conferida','ajustada','lancada'))
    and (a.empresa_id<>p_empresa or a.fornecedor_id is distinct from f.fornecedor_id or not a.aguardando_fechamento or a.fechamento_id is not null or a.cartao_id is not null
      or (f.periodo_ini is not null and coalesce(a.competencia,a.emissao,a.vencimento) not between f.periodo_ini and f.periodo_fim))) then
    raise exception 'Conta fora do fornecedor ou período deste fechamento, ou já vinculada a outro pagamento.';
  end if;
  if jsonb_typeof(p_parcelas) is distinct from 'array' or jsonb_array_length(p_parcelas) not between 1 and 48 then raise exception 'Informe as parcelas combinadas.'; end if;
  v_n:=jsonb_array_length(p_parcelas);
  if exists(select 1 from jsonb_array_elements(p_parcelas)y where nullif(y->>'vencimento','') is null
    or coalesce(y->>'valor','') in ('','NaN','Infinity','-Infinity') or round((y->>'valor')::numeric,2)<=0) then raise exception 'Revise vencimentos e valores das parcelas.'; end if;
  select sum(round((y->>'valor')::numeric,2)) into v_soma from jsonb_array_elements(p_parcelas)y;
  select coalesce(sum(a.aberto),0) into v_total from fin_pagar a where a.empresa_id=p_empresa and a.id in(
    select tt.id from fin_fechamento_linhas l cross join lateral fin_fech_titulos_(l.po_id,l.titulo_id) tt
    where l.fechamento_id=f.id and l.situacao in ('conferida','ajustada','lancada'));
  if v_total<=0 or v_soma<>v_total then raise exception 'A soma das parcelas precisa ser igual ao saldo conferido (%).',v_total; end if;
  for x in select value from jsonb_array_elements(p_parcelas) order by (value->>'vencimento')::date loop
    v_k:=v_k+1;
    insert into fin_fechamento_parcelas(empresa_id,fechamento_id,numero,vencimento,valor) values(p_empresa,f.id,v_k,(x->>'vencimento')::date,round((x->>'valor')::numeric,2));
  end loop;
  for t in select a.* from fin_pagar a where a.empresa_id=p_empresa and a.id in(
    select tt.id from fin_fechamento_linhas l cross join lateral fin_fech_titulos_(l.po_id,l.titulo_id) tt
    where l.fechamento_id=f.id and l.situacao in ('conferida','ajustada','lancada')) order by a.aberto desc,a.id loop
    v_contas:=v_contas+1;
    insert into fin_fechamento_itens(empresa_id,fechamento_id,titulo_id,valor_antes,vencimento_antes,parcela_antes,dados_antes)
      values(p_empresa,f.id,t.id,t.valor,t.vencimento,t.parcela,jsonb_build_object('forma',t.forma,'documento',t.documento,'programado_para',t.programado_para));
    v_rest:=t.aberto; primeiro:=true;
    for p in select * from fin_fechamento_parcelas where fechamento_id=f.id order by numero loop
      select p.valor-coalesce(sum(a.aberto),0) into v_cap from fin_pagar a where a.fechamento_parcela_id=p.id and a.status<>'cancelado';
      select coalesce(sum(q.valor),0)-(select coalesce(sum(a.aberto),0) from fin_pagar a join fin_fechamento_parcelas q on q.id=a.fechamento_parcela_id
        where q.fechamento_id=f.id and q.numero>=p.numero and a.status<>'cancelado') into v_caps from fin_fechamento_parcelas q where q.fechamento_id=f.id and q.numero>=p.numero;
      v_part:=case when v_caps>0 then greatest(v_rest-(v_caps-v_cap),least(v_cap,v_rest,round(v_rest*v_cap/v_caps,2))) else 0 end;
      if v_part<=0 and not (primeiro and t.aberto=0) then continue; end if;
      v_rest:=v_rest-v_part;
      if primeiro then
        update fin_pagar set valor=v_part+coalesce(t.compensado,0),vencimento=p.vencimento,programado_para=null,fechamento_id=f.id,fechamento_parcela_id=p.id,
          aguardando_fechamento=false,forma=coalesce(nullif(p_forma,''),forma),documento=coalesce(f.nf_numero,documento) where id=t.id;
        primeiro:=false;
      else
        insert into fin_pagar(empresa_id,origem,origem_id,grupo,fornecedor_id,fornecedor_nome,documento,descricao,emissao,competencia,vencimento,
          valor,parcela,parcelas,forma,conta_id,categoria_id,centro_custo_id,requer_aprovacao,aprovacao,observacoes,criado_por,
          fechamento_id,fechamento_parcela_id,aguardando_fechamento,fechamento_copia,rateio)
        values(t.empresa_id,t.origem,t.origem_id,t.grupo,t.fornecedor_id,t.fornecedor_nome,coalesce(f.nf_numero,t.documento),t.descricao,t.emissao,t.competencia,p.vencimento,
          v_part,1000*p.numero+coalesce(t.parcela,1),t.parcelas,coalesce(nullif(p_forma,''),t.forma),t.conta_id,t.categoria_id,t.centro_custo_id,t.requer_aprovacao,t.aprovacao,t.observacoes,auth.uid(),f.id,p.id,false,true,t.rateio);
      end if;
      if v_rest=0 then exit; end if;
    end loop;
    if v_rest<>0 then raise exception 'Não foi possível distribuir o saldo da conta.'; end if;
  end loop;
  if exists(select 1 from fin_fechamento_parcelas q where q.fechamento_id=f.id
    and q.valor<>(select coalesce(sum(a.aberto),0) from fin_pagar a where a.fechamento_parcela_id=q.id and a.status<>'cancelado')) then
    raise exception 'O saldo das parcelas não corresponde ao fechamento.';
  end if;
  update fin_fechamentos set status='unificado',forma_pagamento=nullif(p_forma,''),unificado_em=now(),unificado_por=auth.uid(),valor_cobrado=coalesce(valor_cobrado,v_total),updated_at=now() where id=f.id;
  perform fin_auditar(p_empresa,'fin_fechamentos',f.id,'unificado',null,jsonb_build_object('total',v_total,'parcelas',p_parcelas,'contas',v_contas),null);
  return jsonb_build_object('total',v_total,'parcelas',v_n,'contas',v_contas);
end $$;

-- Desfazer restaura também os dados que a unificação havia sobrescrito.
do $$ declare d text; begin
  d:=pg_get_functiondef('public.fin_fechamento_desfazer(uuid,uuid)'::regprocedure);
  if position('i.dados_antes' in d)=0 then
    d:=replace(d,'fechamento_parcela_id = null, aguardando_fechamento = true where id = i.titulo_id;',
      'fechamento_parcela_id = null, aguardando_fechamento = true,
       forma = case when i.dados_antes is not null then i.dados_antes->>''forma'' else forma end,
       documento = case when i.dados_antes is not null then i.dados_antes->>''documento'' else documento end,
       programado_para = case when i.dados_antes is not null then nullif(i.dados_antes->>''programado_para'','''')::date else programado_para end where id = i.titulo_id;');
    if position('i.dados_antes' in d)=0 then raise exception 'Restauração do fechamento não encontrada'; end if;
    execute d;
  end if;
end $$;

-- A conferência preparada pelo Financeiro usa o saldo após os créditos.
do $$ declare d text; begin
  d:=pg_get_functiondef('public.fin_fechamento_preparar(uuid,uuid,text,date,date)'::regprocedure);
  d:=replace(d,'titulo.descricao,titulo.valor,titulo.id','titulo.descricao,titulo.aberto,titulo.id');
  execute d;
end $$;

revoke all on function public.fin_compra_rateio_inserir(),public.compras_cancelar_titulos() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
