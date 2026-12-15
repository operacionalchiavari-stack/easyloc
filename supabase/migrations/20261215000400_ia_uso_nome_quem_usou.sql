-- Time de agentes: nunca mais "Sem nome".
-- 1) O nome de quem usou fica gravado no próprio registro (vale mesmo se a conta for excluída depois).
-- 2) Os registros de contas de teste temporárias (12/12/2026, importação de pedidos) são apagados:
--    não eram de ninguém da equipe e contavam na franquia da empresa.

alter table public.ia_uso add column if not exists usuario_nome text;

create or replace function public.ia_uso_nome_de(p_usuario uuid)
returns text language sql stable security definer set search_path = public, auth as $$
  select coalesce(
    (select nullif(trim(f.nome), '') from funcionarios_acesso f where f.id = p_usuario),
    (select nullif(trim(u.nome), '') from usuarios u where u.id = p_usuario),
    (select nullif(trim(coalesce(a.raw_user_meta_data->>'nome', a.raw_user_meta_data->>'name', a.raw_user_meta_data->>'full_name')), '') from auth.users a where a.id = p_usuario),
    (select a.email from auth.users a where a.id = p_usuario)
  )
$$;
revoke all on function public.ia_uso_nome_de(uuid) from public, anon, authenticated;

create or replace function public.ia_uso_gravar_nome() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.usuario_id is not null and new.usuario_nome is null then
    new.usuario_nome := ia_uso_nome_de(new.usuario_id);
  end if;
  return new;
end $$;

drop trigger if exists ia_uso_nome on public.ia_uso;
create trigger ia_uso_nome before insert on public.ia_uso
  for each row execute function public.ia_uso_gravar_nome();

-- registros de contas temporárias de teste (contas já excluídas, sem nenhum cadastro)
delete from public.ia_uso u
 where u.usuario_id is not null and u.cliente_id is null
   and not exists (select 1 from auth.users a where a.id = u.usuario_id)
   and not exists (select 1 from public.funcionarios_acesso f where f.id = u.usuario_id)
   and not exists (select 1 from public.usuarios s where s.id = u.usuario_id);

update public.ia_uso set usuario_nome = ia_uso_nome_de(usuario_id)
 where usuario_id is not null and usuario_nome is null;

-- painel: nome atual > nome gravado > "Conta excluída" (nunca "Sem nome")
do $$
declare d text;
begin
  select pg_get_functiondef('public.ia_uso_painel'::regproc) into d;
  d := replace(d,
    'select u.usuario_id, u.cliente_id, sum(u.creditos) c, count(*) n, max(u.criado_em) ultimo from u group by 1, 2',
    'select u.usuario_id, u.cliente_id, sum(u.creditos) c, count(*) n, max(u.criado_em) ultimo, max(u.usuario_nome) nome_salvo from u group by 1, 2');
  d := replace(d,
    'coalesce(ce.nome_razao, fa.nome, us.nome, case when p.cliente_id is null and p.usuario_id is null then ''Sistema (automático)'' end, ''Sem nome'')',
    'coalesce(ce.nome_razao, nullif(trim(fa.nome), ''''), nullif(trim(us.nome), ''''), p.nome_salvo, case when p.cliente_id is null and p.usuario_id is null then ''Sistema (automático)'' when p.cliente_id is not null then ''Decorador excluído'' end, ''Conta excluída'')');
  d := replace(d,
    'coalesce(ce.nome_razao, fa.nome, us.nome, ''Sistema'')',
    'coalesce(ce.nome_razao, nullif(trim(fa.nome), ''''), nullif(trim(us.nome), ''''), u.usuario_nome, case when u.usuario_id is null and u.cliente_id is null then ''Sistema'' else ''Conta excluída'' end)');
  if position('nome_salvo' in d) = 0 or position('Sem nome' in d) > 0 then
    raise exception 'ia_uso_painel não foi atualizada como esperado';
  end if;
  execute d;
end $$;
