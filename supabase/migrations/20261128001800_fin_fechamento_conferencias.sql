-- (28/11/2026) Fechamentos: última conferência linha a linha (no lugar da coluna Status).
-- Cada linha da tabela do parceiro tem uma ou mais chaves (lançamento do freteiro, avulso, conta a pagar, pedido+direção+data,
-- item sublocado). Confirmar grava todas; a linha conta como conferida se qualquer chave dela estiver aqui.
create table if not exists public.fin_fechamento_conferencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  fornecedor_id uuid not null,
  chave text not null,
  conferido_por uuid,
  conferido_em timestamptz not null default now(),
  unique (empresa_id, fornecedor_id, chave)
);
alter table public.fin_fechamento_conferencias enable row level security;
revoke all on public.fin_fechamento_conferencias from anon, authenticated;

create or replace function public.fin_fech_conf_lista(p_empresa uuid, p_fornecedor uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not coalesce(eh_membro_empresa(p_empresa),false) or not coalesce(seguranca_2fa_ok(),false)
     or not coalesce(operacao_pode(p_empresa,'financeiro.fluxo.visualizar'),false) then
    raise exception 'Sem permissão' using errcode='42501';
  end if;
  return coalesce((select jsonb_object_agg(c.chave, jsonb_build_object('em',c.conferido_em,'por',
      coalesce((select f.nome from funcionarios_acesso f where f.id=c.conferido_por),(select u.nome from usuarios u where u.id=c.conferido_por),''),
      'por_id',c.conferido_por))
    from fin_fechamento_conferencias c where c.empresa_id=p_empresa and c.fornecedor_id=p_fornecedor),'{}'::jsonb);
end $$;

create or replace function public.fin_fech_conf_marcar(p_empresa uuid, p_fornecedor uuid, p_chaves text[], p_ok boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not coalesce(eh_membro_empresa(p_empresa),false) or not coalesce(seguranca_2fa_ok(),false)
     or not coalesce(operacao_pode(p_empresa,'financeiro.contas_pagar.editar'),false) then
    raise exception 'Sem permissão para conferir o fechamento' using errcode='42501';
  end if;
  if coalesce(array_length(p_chaves,1),0)=0 then raise exception 'Linha sem identificação'; end if;
  if p_ok then
    insert into fin_fechamento_conferencias(empresa_id,fornecedor_id,chave,conferido_por)
      select p_empresa,p_fornecedor,k,auth.uid() from unnest(p_chaves) k where nullif(k,'') is not null
      on conflict (empresa_id,fornecedor_id,chave) do update set conferido_por=excluded.conferido_por, conferido_em=now();
  else
    delete from fin_fechamento_conferencias where empresa_id=p_empresa and fornecedor_id=p_fornecedor and chave = any(p_chaves);
  end if;
end $$;
revoke all on function public.fin_fech_conf_lista(uuid,uuid), public.fin_fech_conf_marcar(uuid,uuid,text[],boolean) from public, anon;
grant execute on function public.fin_fech_conf_lista(uuid,uuid), public.fin_fech_conf_marcar(uuid,uuid,text[],boolean) to authenticated;
