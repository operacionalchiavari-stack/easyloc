-- Observação na fila da Importação de pedidos (23/12/2026), igual ao comentário das contas do Financeiro.
alter table public.pedido_importacoes
  add column if not exists comentario text,
  add column if not exists comentario_por uuid,
  add column if not exists comentario_nome text,
  add column if not exists comentario_em timestamptz;

create or replace function public.pedido_importacao_comentar(p_id uuid, p_texto text, p_versao timestamptz)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_txt text := nullif(btrim(coalesce(p_texto, '')), '');
  v_imp pedido_importacoes;
begin
  select * into v_imp from pedido_importacoes where id = p_id for update;
  if not found then raise exception 'Importação não encontrada.'; end if;
  if not operacao_pode(v_imp.empresa_id, 'comercial.pedidos.criar') then raise exception 'Sem permissão para comentar.' using errcode = '42501'; end if;
  if length(coalesce(v_txt, '')) > 1000 then raise exception 'Comentário muito longo (até 1000 caracteres).'; end if;
  if v_imp.comentario_em is distinct from p_versao then
    raise exception 'Este comentário foi alterado por outra pessoa. Atualize a página antes de editar.' using errcode = '40001';
  end if;
  if v_txt is null then
    update pedido_importacoes set comentario = null, comentario_por = null, comentario_nome = null, comentario_em = null where id = p_id;
  else
    update pedido_importacoes set comentario = v_txt, comentario_por = auth.uid(),
      comentario_nome = coalesce(almox_nome_func(auth.uid()), 'Equipe'), comentario_em = clock_timestamp() where id = p_id;
  end if;
  return (select jsonb_build_object('comentario', comentario, 'comentario_por', comentario_por, 'comentario_nome', comentario_nome, 'comentario_em', comentario_em)
    from pedido_importacoes where id = p_id);
end $$;
revoke all on function public.pedido_importacao_comentar(uuid, text, timestamptz) from public, anon;
grant execute on function public.pedido_importacao_comentar(uuid, text, timestamptz) to authenticated;
