-- Toda demanda confirmada precisa caber no estoque no COMMIT, inclusive por
-- gravação direta, mudança só de datas e mudança de situação comercial.
begin;

create function public.reserva_mudanca_relevante(tabela text, antes jsonb, depois jsonb)
returns boolean language sql immutable set search_path=public,pg_temp as $$
 select antes is null or depois is null or case when tabela='separacoes_pedidos' then
   jsonb_build_array(antes->'empresa_id',antes->'status_comercial',antes->'status',antes->'encerrado_operacional_em',antes->'data_entrega',antes->'data_coleta',antes->'data_evento',antes->'data_evento_fim')
   is distinct from
   jsonb_build_array(depois->'empresa_id',depois->'status_comercial',depois->'status',depois->'encerrado_operacional_em',depois->'data_entrega',depois->'data_coleta',depois->'data_evento',depois->'data_evento_fim')
 else
   jsonb_build_array(antes->'empresa_id',antes->'separacao_pedido_id',antes->'item_id',antes->'quantidade_solicitada')
   is distinct from
   jsonb_build_array(depois->'empresa_id',depois->'separacao_pedido_id',depois->'item_id',depois->'quantidade_solicitada')
 end;
$$;

create function public.reserva_travar_empresa(p_empresa uuid)
returns void language plpgsql volatile security definer set search_path=public,pg_temp as $$
begin
 -- Uma fotografia anterior à espera da trava não pode confirmar uma reserva.
 if current_setting('transaction_isolation') <> 'read committed' then
   raise exception 'Reserva exige uma transação READ COMMITTED. Atualize e tente novamente.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_empresa::text,0));
end $$;

create function public.reserva_travar_gravacao()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare a jsonb; n jsonb;
begin
 if tg_op <> 'INSERT' then a:=to_jsonb(old); end if;
 if tg_op <> 'DELETE' then n:=to_jsonb(new); end if;
 if not reserva_mudanca_relevante(tg_table_name,a,n) then return new; end if;
 if a is not null and n is not null and (a->>'empresa_id') is distinct from (n->>'empresa_id') then
   raise exception 'Não é permitido transferir pedidos ou itens entre empresas.';
 end if;
 perform reserva_travar_empresa(coalesce(n->>'empresa_id',a->>'empresa_id')::uuid);
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;

-- O nome garante a trava antes das demais rotinas BEFORE de cada linha.
create trigger a_reserva_travar before insert or update or delete on public.separacoes_pedidos
for each row execute function public.reserva_travar_gravacao();
create trigger a_reserva_travar before insert or update or delete on public.separacoes_itens
for each row execute function public.reserva_travar_gravacao();

create function public.reserva_conferir_gravacao()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare a jsonb; n jsonb; pedido uuid; p public.separacoes_pedidos; lista jsonb;
begin
 if tg_op <> 'INSERT' then a:=to_jsonb(old); end if;
 if tg_op <> 'DELETE' then n:=to_jsonb(new); end if;
 if not reserva_mudanca_relevante(tg_table_name,a,n) then return null; end if;
 pedido:=case when tg_table_name='separacoes_pedidos' then coalesce(n->>'id',a->>'id')::uuid
              else coalesce(n->>'separacao_pedido_id',a->>'separacao_pedido_id')::uuid end;
 select * into p from public.separacoes_pedidos where id=pedido;
 if not found or coalesce(p.status_comercial,'') not in ('pre_reserva','aprovado','enviado','finalizado')
   or coalesce(p.status,'')='cancelado' or p.encerrado_operacional_em is not null then return null; end if;
 perform reserva_travar_empresa(p.empresa_id);
 select coalesce(jsonb_agg(jsonb_build_object('item_id',s.item_id,'quantidade_solicitada',s.quantidade_solicitada)),'[]')
 into lista from public.separacoes_itens s where s.separacao_pedido_id=p.id;
 if jsonb_array_length(lista)=0 then raise exception 'Adicione materiais antes de reservar o pedido.'; end if;
 if exists(select 1 from public.separacoes_itens s where s.separacao_pedido_id=p.id
     and (s.empresa_id<>p.empresa_id or s.quantidade_solicitada is null or s.quantidade_solicitada<=0 or s.quantidade_solicitada='NaN'::numeric)) then
   raise exception 'Empresa ou quantidade inválida nos materiais do pedido.';
 end if;
 -- Conferir o estado FINAL: cabeçalho e linhas são gravados na mesma transação.
 perform public.operacao_validar_reserva(p.empresa_id,p.id,lista,
   coalesce(p.data_entrega,p.data_evento),coalesce(p.data_coleta,p.data_evento_fim,p.data_evento));
 return null;
end $$;

create constraint trigger reserva_saldo_obrigatorio after insert or update or delete on public.separacoes_pedidos
deferrable initially deferred for each row execute function public.reserva_conferir_gravacao();
create constraint trigger reserva_saldo_obrigatorio after insert or update or delete on public.separacoes_itens
deferrable initially deferred for each row execute function public.reserva_conferir_gravacao();

-- Correção antecipada no fluxo oficial, sem depender apenas do gatilho final.
-- A trava entra antes do FOR UPDATE do pedido, mantendo uma ordem consistente.
do $$ declare d text; novo text;
begin
 select pg_get_functiondef('public.pedido_salvar_integrado_base_fluxo(uuid,jsonb,jsonb,bigint)'::regprocedure) into d;
 novo:=replace(d,'if reserva and mudou then','if reserva then');
 if novo=d then raise exception 'Condição de validação do pedido inesperada'; end if;
 d:=novo;
 novo:=replace(d,'if coalesce(jsonb_typeof(p_itens)', E'perform public.reserva_travar_empresa(empresa);\n  if coalesce(jsonb_typeof(p_itens)');
 if novo=d then raise exception 'Ponto de trava do pedido inesperado'; end if;
 execute novo;
end $$;

revoke all on function public.reserva_mudanca_relevante(text,jsonb,jsonb),public.reserva_travar_empresa(uuid),
 public.reserva_travar_gravacao(),public.reserva_conferir_gravacao() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
