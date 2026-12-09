-- Setores de manutenção (O.S.) e grupo de comissão vêm do cadastro de setores da empresa
-- (Parâmetros > Recursos humanos > Setores, rh_cadastro_opcoes tipo 'setor'), nunca de lista fixa no código.
alter table public.rh_cadastro_opcoes
  add column if not exists os_manutencao boolean not null default false,
  add column if not exists grupo_comissao text,
  add column if not exists descricao text;

do $$ begin
  alter table public.rh_cadastro_opcoes add constraint rh_cadastro_opcoes_grupo_comissao_ck
    check (grupo_comissao is null or grupo_comissao in ('estofados','estrutura'));
exception when duplicate_object then null; end $$;

-- O setor recebe O.S. de manutenção nesta empresa? (setor ativo, marcado, nome igual sem diferenciar maiúsculas)
create or replace function public.acervo_setor_os_valido(p_empresa uuid, p_setor text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from rh_cadastro_opcoes o
    where o.empresa_id = p_empresa and o.tipo = 'setor' and o.ativo and o.os_manutencao
      and lower(btrim(o.nome)) = lower(btrim(coalesce(p_setor,''))));
$$;
revoke all on function public.acervo_setor_os_valido(uuid,text) from public, anon;
grant execute on function public.acervo_setor_os_valido(uuid,text) to authenticated, service_role;

-- Lista para as telas e para o Marcos: setores que recebem O.S., na ordem do cadastro.
create or replace function public.acervo_setores_os(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_membro_empresa(p_empresa) then raise exception 'Sem acesso a esta empresa'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('nome', btrim(o.nome), 'descricao', coalesce(o.descricao,''))
      order by o.ordem nulls last, o.nome)
    from rh_cadastro_opcoes o where o.empresa_id = p_empresa and o.tipo = 'setor' and o.ativo and o.os_manutencao), '[]'::jsonb);
end $$;
revoke all on function public.acervo_setores_os(uuid) from public, anon;
grant execute on function public.acervo_setores_os(uuid) to authenticated, service_role;

-- Troca a lista fixa nas funções das O.S. pela conferência no cadastro.
do $$
declare
  lista text := $q$p_setor not in ('Marcenaria','Solda','Acabamento e Pintura','Costura','Forração','Limpeza de Estofados')$q$;
  f record; def text; emp text;
begin
  for f in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('acervo_os_criar','acervo_os_atualizar','acervo_os_abrir_',
      'operacao_avaria_retorno','acervo_qualidade_decidir','acervo_avaria_avulsa')
  loop
    def := pg_get_functiondef(f.oid);
    if position(lista in def) = 0 then raise exception 'Lista de setores não encontrada em %', f.proname; end if;
    emp := case when f.proname = 'operacao_avaria_retorno'
      then '(select sp.empresa_id from separacoes_pedidos sp where sp.id = p_pedido)' else 'p_empresa' end;
    execute replace(def, lista, 'not public.acervo_setor_os_valido(' || emp || ', p_setor)');
  end loop;
end $$;
