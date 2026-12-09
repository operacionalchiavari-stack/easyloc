-- Brindes (08/12/2026): cada rota tem um QR Code (ACERVO:ROTA:<id>). O entregador lê o QR no app de entregas e a rota
-- passa a ser dele (entregador_id/nome), aparecendo em "Suas rotas". A rota é montada só com nome e observações.
create or replace function public.brindes_app_assumir_rota(p_empresa uuid, p_rota uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r brindes_rotas; v_nome text; v_antes text;
begin
 if auth.uid() is null or not eh_membro_empresa(p_empresa) then raise exception 'Sem acesso'; end if;
 if not (coalesce(funcionario_pode(p_empresa, auth.uid(), 'comercial.brindes.entregar'), false)
      or coalesce(funcionario_pode(p_empresa, auth.uid(), 'comercial.brindes.editar'), false)) then
  raise exception 'Você não tem permissão para fazer entregas de brindes.';
 end if;
 select r0.* into r from brindes_rotas r0 join brindes_campanhas c on c.id = r0.campanha_id
  where r0.id = p_rota and r0.empresa_id = p_empresa and not c.encerrada for update of r0;
 if r.id is null then raise exception 'Rota não encontrada (ou a campanha já foi encerrada).'; end if;
 select coalesce((select f.nome from funcionarios_acesso f where f.id = auth.uid() and f.empresa_id = p_empresa),
                 (select u.nome from usuarios u where u.id = auth.uid()), 'Entregador') into v_nome;
 v_antes := case when r.entregador_id is not null and r.entregador_id <> auth.uid() then r.entregador_nome end;
 update brindes_rotas set entregador_id = auth.uid(), entregador_nome = v_nome where id = r.id;
 return jsonb_build_object('rota', r.id, 'nome', r.nome, 'antes', v_antes);
end $$;
revoke all on function public.brindes_app_assumir_rota(uuid, uuid) from public, anon;
grant execute on function public.brindes_app_assumir_rota(uuid, uuid) to authenticated;
