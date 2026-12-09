-- A conta ligada ao CNPJ pode ser a conta do banco (onde o gateway está conectado) OU a conta do próprio gateway
-- ("Mercado Pago · Conta Frete", a que recebe pelo gateway). As duas valem como "tem gateway".
begin;

create or replace function public.fin_conta_conexao(p_conta uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select g.id from payment_gateway_connections g
   where g.status = 'conectado' and (g.conta_id = p_conta or g.recebe_conta_id = p_conta)
   order by (g.conta_id = p_conta) desc, g.updated_at desc nulls last limit 1;
$$;
revoke all on function public.fin_conta_conexao(uuid) from public, anon, authenticated;

create or replace function public.fin_cnpj_contas(p_cnpj uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select k.id from fin_contas k where k.cnpj_id = p_cnpj
  union
  select g.recebe_conta_id from payment_gateway_connections g join fin_contas k on k.id = g.conta_id
   where k.cnpj_id = p_cnpj and g.recebe_conta_id is not null
  union
  select g.conta_id from payment_gateway_connections g join fin_contas k on k.id = g.recebe_conta_id
   where k.cnpj_id = p_cnpj and g.conta_id is not null;
$$;
revoke all on function public.fin_cnpj_contas(uuid) from public, anon, authenticated;

create or replace function public.fin_cnpj_conta(p_cnpj uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select k.id from fin_contas k where k.cnpj_id = p_cnpj and k.ativo
   order by (fin_conta_conexao(k.id) is not null) desc, k.nome limit 1;
$$;
revoke all on function public.fin_cnpj_conta(uuid) from public, anon, authenticated;

do $$
declare d text;
begin
  d := pg_get_functiondef('public.pagamento_link_preparar(text,text,uuid)'::regprocedure);
  d := replace(d, 'select * into g from payment_gateway_connections where empresa_id = r.empresa_id and conta_id = r.conta_id and status = ''conectado'' limit 1;',
                  'select * into g from payment_gateway_connections where id = fin_conta_conexao(r.conta_id);');
  if position('fin_conta_conexao' in d) = 0 then raise exception 'preparar não alterado'; end if;
  execute d;

  d := pg_get_functiondef('public.pagamento_link_itens(uuid)'::regprocedure);
  d := replace(d, 'exists (select 1 from payment_gateway_connections g where g.empresa_id = r.empresa_id and g.status = ''conectado''
                               and g.conta_id = coalesce(', 'fin_conta_conexao(coalesce(');
  d := replace(d, '::uuid end, r.conta_id)),', '::uuid end, r.conta_id)) is not null,');
  if position('fin_conta_conexao' in d) = 0 then raise exception 'itens não alterado'; end if;
  execute d;

  d := pg_get_functiondef('public.fin_cnpjs_painel(uuid,date)'::regprocedure);
  d := replace(d, '''gateway'', exists (select 1 from public.payment_gateway_connections g where g.conta_id = k.id and g.status = ''conectado''))',
                  '''gateway'', public.fin_conta_conexao(k.id) is not null)');
  if position('fin_conta_conexao' in d) = 0 then raise exception 'painel não alterado'; end if;
  execute d;
end $$;

commit;
