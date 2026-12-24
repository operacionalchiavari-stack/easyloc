-- Conferência geral (24/12/2026): Pagamento de Freelancer mostrava "Pedido -", sem cliente e sem local para o RH.
-- free_vagas_v roda com o acesso de quem consulta (security_invoker) e o RH não lê separacoes_pedidos.
-- O número, o cliente e o local do pedido de uma vaga vêm de uma função que só exige ser da empresa.
create or replace function public.free_vaga_pedido_info(p_pedido uuid)
 returns table(numero text, cliente text, local text)
 language sql stable security definer set search_path to 'public' as $$
  select s.numero_pedido::text, s.cliente_nome, coalesce(s.local_nome, '')
    from public.separacoes_pedidos s
   -- auth.uid() vazio: chamada de dentro das funções dos apps (free, montador) ou do servidor, que já conferem o acesso
   where s.id = p_pedido and (auth.uid() is null or public.eh_membro_empresa(s.empresa_id))
$$;
revoke all on function public.free_vaga_pedido_info(uuid) from public, anon;
grant execute on function public.free_vaga_pedido_info(uuid) to authenticated;
do $$
declare def text := pg_get_viewdef('public.free_vagas_v'::regclass);
begin
  if position('LEFT JOIN separacoes_pedidos s ON ((s.id = e.pedido_id))' in def) = 0 then raise exception 'junção não encontrada'; end if;
  def := replace(def, 'LEFT JOIN separacoes_pedidos s ON ((s.id = e.pedido_id))', 'LEFT JOIN LATERAL public.free_vaga_pedido_info(e.pedido_id) s(numero, cliente, local) ON (true)');
  def := replace(def, 's.numero_pedido AS pedido', 's.numero AS pedido');
  def := replace(def, 's.cliente_nome AS cliente', 's.cliente AS cliente');
  def := replace(def, 'COALESCE(s.local_nome, ''''::text) AS local', 'COALESCE(s.local, ''''::text) AS local');
  execute 'create or replace view public.free_vagas_v with (security_invoker = true) as ' || def;
end $$;
