begin;
alter table public.parceiro_reservas add column quantidade_separada integer not null default 0 check(quantidade_separada>=0);

create function public.parceiro_reserva_separar(p_token text,p_reserva uuid,p_quantidade integer) returns void
language plpgsql security definer set search_path=public as $$
declare s app_sessoes:=parceiro_portal_permitir_(p_token,'operacao'); r parceiro_reservas;
begin
  perform pg_advisory_xact_lock(hashtextextended(s.fornecedor_id::text,17));
  select * into r from parceiro_reservas where id=p_reserva and fornecedor_id=s.fornecedor_id and empresa_id=s.empresa_id for update;
  if r.id is null or r.cancelada then raise exception 'Reserva indisponível.'; end if;
  if p_quantidade is null or p_quantidade<0 or p_quantidade>r.quantidade then raise exception 'Informe uma quantidade entre 0 e %.',r.quantidade; end if;
  update parceiro_reservas set quantidade_separada=p_quantidade,atualizado_em=now() where id=r.id;
  insert into parceiro_portal_registros(empresa_id,fornecedor_id,tipo,reserva_id,item_id,dados,autor,situacao)
    values(s.empresa_id,s.fornecedor_id,'separacao',r.id,r.item_id,jsonb_build_object('quantidade',p_quantidade,'anterior',r.quantidade_separada),s.nome,'conferida');
end $$;
revoke all on function public.parceiro_reserva_separar(text,uuid,integer) from public;
grant execute on function public.parceiro_reserva_separar(text,uuid,integer) to anon,authenticated;
commit;
