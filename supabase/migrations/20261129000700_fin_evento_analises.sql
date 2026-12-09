-- Análises de variações da mini DRE, vinculadas ao pedido, custo e período de comparação.
create table public.fin_evento_analises (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  pedido_id uuid not null references public.separacoes_pedidos(id),
  categoria text not null,
  inicio date not null,
  fim date not null check (fim >= inicio),
  percentual numeric not null,
  media numeric not null,
  valor numeric not null,
  texto text not null check (length(trim(texto)) between 5 and 20000),
  criado_por uuid not null,
  criado_em timestamptz not null default now()
);
create index fin_evento_analises_busca on public.fin_evento_analises(empresa_id,inicio,fim,pedido_id,categoria);
alter table public.fin_evento_analises enable row level security;
revoke all on public.fin_evento_analises from public,anon,authenticated;

create function public.fin_evento_analises_lista(p_empresa uuid,p_inicio date,p_fim date)
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  if auth.uid() is null or not coalesce(eh_membro_empresa(p_empresa),false)
    or not coalesce(seguranca_2fa_ok(),false) or not coalesce(operacao_pode(p_empresa,'financeiro.fluxo.visualizar'),false)
    then raise exception 'Sem permissão' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'pedido_id',a.pedido_id,'categoria',a.categoria,
    'inicio',a.inicio,'fim',a.fim,'percentual',a.percentual,'media',a.media,'valor',a.valor,'texto',a.texto,
    'em',a.criado_em,'por',coalesce((select f.nome from funcionarios_acesso f where f.id=a.criado_por),
      (select u.nome from usuarios u where u.id=a.criado_por),'')) order by a.criado_em desc)
    from fin_evento_analises a where a.empresa_id=p_empresa and a.inicio=p_inicio and a.fim=p_fim),'[]'::jsonb);
end $$;

create function public.fin_evento_analise_salvar(p_empresa uuid,p_pedido uuid,p_categoria text,p_inicio date,p_fim date,
  p_percentual numeric,p_media numeric,p_valor numeric,p_texto text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v uuid;
begin
  if auth.uid() is null or not coalesce(eh_membro_empresa(p_empresa),false)
    or not coalesce(seguranca_2fa_ok(),false) or not coalesce(operacao_pode(p_empresa,'financeiro.fluxo.visualizar'),false)
    then raise exception 'Sem permissão' using errcode='42501'; end if;
  if not exists(select 1 from separacoes_pedidos where id=p_pedido and empresa_id=p_empresa)
    then raise exception 'Pedido fora da empresa'; end if;
  if p_inicio is null or p_fim is null or p_fim<p_inicio or length(trim(coalesce(p_categoria,''))) not between 1 and 200
    or length(trim(coalesce(p_texto,''))) not between 5 and 20000 or p_percentual is null or p_media is null or p_valor is null
    or p_percentual::text in ('NaN','Infinity','-Infinity') or p_media::text in ('NaN','Infinity','-Infinity')
    or p_valor::text in ('NaN','Infinity','-Infinity') then raise exception 'Análise inválida'; end if;
  insert into fin_evento_analises(empresa_id,pedido_id,categoria,inicio,fim,percentual,media,valor,texto,criado_por)
    values(p_empresa,p_pedido,trim(p_categoria),p_inicio,p_fim,p_percentual,p_media,p_valor,trim(p_texto),auth.uid()) returning id into v;
  return v;
end $$;

create function public.fin_evento_analise_excluir(p_empresa uuid,p_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or not coalesce(eh_membro_empresa(p_empresa),false)
    or not coalesce(seguranca_2fa_ok(),false) or not coalesce(operacao_pode(p_empresa,'financeiro.fluxo.visualizar'),false)
    then raise exception 'Sem permissão' using errcode='42501'; end if;
  delete from fin_evento_analises where empresa_id=p_empresa and id=p_id;
end $$;
revoke all on function public.fin_evento_analises_lista(uuid,date,date),
  public.fin_evento_analise_salvar(uuid,uuid,text,date,date,numeric,numeric,numeric,text),
  public.fin_evento_analise_excluir(uuid,uuid) from public,anon;
grant execute on function public.fin_evento_analises_lista(uuid,date,date),
  public.fin_evento_analise_salvar(uuid,uuid,text,date,date,numeric,numeric,numeric,text),
  public.fin_evento_analise_excluir(uuid,uuid) to authenticated;
