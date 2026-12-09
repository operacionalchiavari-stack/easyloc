-- Observação (comentário) nos Recebimentos previstos do Comercial (30/11/2026).
-- O recebimento previsto não é uma conta a receber (vem das parcelas de um pedido em pré-reserva/orçamento),
-- então o comentário fica numa tabela própria, por pedido + número da parcela (0 = pedido sem parcelas).
create table if not exists public.fin_previsto_comentarios (
  empresa_id uuid not null,
  pedido_id uuid not null,
  parcela integer not null default 0,
  comentario text not null,
  comentario_por uuid,
  comentario_nome text,
  comentario_em timestamptz not null default clock_timestamp(),
  primary key (empresa_id, pedido_id, parcela)
);
alter table public.fin_previsto_comentarios enable row level security;
revoke all on public.fin_previsto_comentarios from anon, authenticated;

create or replace function public.fin_previsto_pode(p_empresa uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and eh_membro_empresa(p_empresa) and seguranca_2fa_ok()
     and (operacao_pode(p_empresa, 'comercial.pedidos.visualizar') or operacao_pode(p_empresa, 'financeiro.fluxo.visualizar'))
$$;
revoke all on function public.fin_previsto_pode(uuid) from public, anon;

create or replace function public.fin_previstos_comentarios(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not fin_previsto_pode(p_empresa) then raise exception 'Sem acesso aos comentários.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('pedido_id', pedido_id, 'parcela', parcela, 'comentario', comentario,
    'comentario_por', comentario_por, 'comentario_nome', comentario_nome, 'comentario_em', comentario_em))
    from fin_previsto_comentarios where empresa_id = p_empresa), '[]'::jsonb);
end $$;
revoke all on function public.fin_previstos_comentarios(uuid) from public, anon;
grant execute on function public.fin_previstos_comentarios(uuid) to authenticated;

create or replace function public.fin_previsto_comentar(p_empresa uuid, p_pedido uuid, p_parcela integer, p_texto text, p_versao timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_txt text := nullif(btrim(coalesce(p_texto, '')), '');
  v_antes fin_previsto_comentarios; v_par integer := coalesce(p_parcela, 0);
begin
  if not fin_previsto_pode(p_empresa) then raise exception 'Sem permissão para comentar.' using errcode = '42501'; end if;
  if length(coalesce(v_txt, '')) > 1000 then raise exception 'Comentário muito longo (até 1000 caracteres).'; end if;
  if not exists (select 1 from separacoes_pedidos where id = p_pedido and empresa_id = p_empresa) then raise exception 'Pedido não encontrado.'; end if;
  select * into v_antes from fin_previsto_comentarios where empresa_id = p_empresa and pedido_id = p_pedido and parcela = v_par for update;
  if v_antes.comentario_em is distinct from p_versao then
    raise exception 'Este comentário foi alterado por outra pessoa. Atualize a página antes de editar.' using errcode = '40001';
  end if;
  if v_txt is null then
    delete from fin_previsto_comentarios where empresa_id = p_empresa and pedido_id = p_pedido and parcela = v_par;
    return jsonb_build_object('comentario', null, 'comentario_por', null, 'comentario_nome', null, 'comentario_em', null);
  end if;
  insert into fin_previsto_comentarios as c (empresa_id, pedido_id, parcela, comentario, comentario_por, comentario_nome, comentario_em)
  values (p_empresa, p_pedido, v_par, v_txt, auth.uid(), coalesce(almox_nome_func(auth.uid()), 'Equipe'), clock_timestamp())
  on conflict (empresa_id, pedido_id, parcela) do update set comentario = excluded.comentario, comentario_por = excluded.comentario_por,
    comentario_nome = excluded.comentario_nome, comentario_em = excluded.comentario_em;
  return (select jsonb_build_object('comentario', comentario, 'comentario_por', comentario_por, 'comentario_nome', comentario_nome, 'comentario_em', comentario_em)
    from fin_previsto_comentarios where empresa_id = p_empresa and pedido_id = p_pedido and parcela = v_par);
end $$;
revoke all on function public.fin_previsto_comentar(uuid, uuid, integer, text, timestamptz) from public, anon;
grant execute on function public.fin_previsto_comentar(uuid, uuid, integer, text, timestamptz) to authenticated;
