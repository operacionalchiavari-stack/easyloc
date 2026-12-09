-- (28/11/2026) DRE › Mês a mês: análise da Clara salva numa variação (linha + mês + regime), para ficar registrada.
create table if not exists public.fin_dre_analises (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  regime text not null check (regime in ('caixa','competencia')),
  mes date not null,
  categoria text not null,
  centro text not null default '*',
  linha text,
  percentual numeric, media numeric, valor numeric,
  texto text not null,
  criado_por uuid,
  criado_em timestamptz not null default now()
);
create index if not exists fin_dre_analises_busca on public.fin_dre_analises(empresa_id, regime, mes);
alter table public.fin_dre_analises enable row level security;
revoke all on public.fin_dre_analises from anon, authenticated;

create or replace function public.fin_dre_analises_lista(p_empresa uuid, p_ini date, p_fim date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not coalesce(eh_membro_empresa(p_empresa),false) or not coalesce(seguranca_2fa_ok(),false)
     or not coalesce(operacao_pode(p_empresa,'financeiro.fluxo.visualizar'),false) then
    raise exception 'Sem permissão' using errcode='42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'regime',a.regime,'mes',a.mes,'categoria',a.categoria,'centro',a.centro,'linha',a.linha,
      'percentual',a.percentual,'media',a.media,'valor',a.valor,'texto',a.texto,'em',a.criado_em,'por_id',a.criado_por,
      'por',coalesce((select f.nome from funcionarios_acesso f where f.id=a.criado_por),(select u.nome from usuarios u where u.id=a.criado_por),'')) order by a.criado_em desc)
    from fin_dre_analises a where a.empresa_id=p_empresa and a.mes between date_trunc('month',p_ini)::date and p_fim),'[]'::jsonb);
end $$;

create or replace function public.fin_dre_analise_salvar(p_empresa uuid, p_regime text, p_mes date, p_categoria text, p_centro text,
  p_linha text, p_percentual numeric, p_media numeric, p_valor numeric, p_texto text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v uuid;
begin
  if auth.uid() is null or not coalesce(eh_membro_empresa(p_empresa),false) or not coalesce(seguranca_2fa_ok(),false)
     or not coalesce(operacao_pode(p_empresa,'financeiro.fluxo.visualizar'),false) then
    raise exception 'Sem permissão' using errcode='42501';
  end if;
  if length(trim(coalesce(p_texto,'')))<5 then raise exception 'Análise vazia'; end if;
  insert into fin_dre_analises(empresa_id,regime,mes,categoria,centro,linha,percentual,media,valor,texto,criado_por)
  values (p_empresa,p_regime,date_trunc('month',p_mes)::date,coalesce(nullif(p_categoria,''),'-'),coalesce(nullif(p_centro,''),'*'),p_linha,p_percentual,p_media,p_valor,trim(p_texto),auth.uid())
  returning id into v;
  return v;
end $$;

create or replace function public.fin_dre_analise_excluir(p_empresa uuid, p_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not coalesce(eh_membro_empresa(p_empresa),false) or not coalesce(seguranca_2fa_ok(),false)
     or not coalesce(operacao_pode(p_empresa,'financeiro.fluxo.visualizar'),false) then
    raise exception 'Sem permissão' using errcode='42501';
  end if;
  delete from fin_dre_analises where empresa_id=p_empresa and id=p_id;
end $$;
revoke all on function public.fin_dre_analises_lista(uuid,date,date), public.fin_dre_analise_salvar(uuid,text,date,text,text,text,numeric,numeric,numeric,text), public.fin_dre_analise_excluir(uuid,uuid) from public, anon;
grant execute on function public.fin_dre_analises_lista(uuid,date,date), public.fin_dre_analise_salvar(uuid,text,date,text,text,text,numeric,numeric,numeric,text), public.fin_dre_analise_excluir(uuid,uuid) to authenticated;
