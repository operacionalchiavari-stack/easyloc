-- Gerado por node Scripts/gerar-central-metas.cjs. Fontes em metas-indicadores.cjs.
-- Catálogo amplo, metas por empresa e apuração reproduzível, sem alterar bônus.
begin;
create table public.metas_indicadores(chave text primary key,definicao jsonb not null);
create table public.metas_planos(
 id uuid primary key default gen_random_uuid(),empresa_id uuid not null references public.empresas(id) on delete cascade,
 requisicao uuid not null,unique(empresa_id,requisicao),
 indicador text not null references public.metas_indicadores(chave),nome text not null,
 escopo text not null check(escopo in ('empresa','setor','pessoa')),pessoa_id uuid,setor text,
 inicio date not null,fim date not null,regra text not null check(regra in ('minimo','maximo','faixa')),
 alvo numeric not null,limite numeric,peso numeric not null default 1,amostra_minima integer not null default 1,
 observacao text not null default '',status text not null check(status in ('rascunho','ativa','pausada','encerrada')),
 revisao integer not null default 1,criado_em timestamptz not null default now(),criado_por uuid,
 atualizado_em timestamptz not null default now(),atualizado_por uuid,
 check(fim>=inicio and fim-inicio<=366),check(alvo>=0 and alvo<>'NaN'::numeric),
 check(peso>0 and peso<=100),check(amostra_minima between 1 and 100000),
 check((regra='faixa' and limite>=alvo) or (regra<>'faixa' and limite is null)),
 check((escopo='pessoa' and pessoa_id is not null and setor is null) or
       (escopo='setor' and setor is not null and pessoa_id is null) or
       (escopo='empresa' and setor is null and pessoa_id is null))
);
create index metas_planos_empresa on public.metas_planos(empresa_id,status,inicio);
create table public.metas_auditoria(
 id bigint generated always as identity primary key,empresa_id uuid not null references public.empresas(id) on delete cascade,
 plano_id uuid not null references public.metas_planos(id),acao text not null,autor uuid,em timestamptz not null default now(),definicao jsonb not null
);
create table public.metas_resultados(
 plano_id uuid primary key references public.metas_planos(id),empresa_id uuid not null references public.empresas(id) on delete cascade,
 fechado_em timestamptz not null default now(),fechado_por uuid,definicao jsonb not null,resultado jsonb not null
);
alter table public.metas_indicadores enable row level security;
alter table public.metas_planos enable row level security;
alter table public.metas_auditoria enable row level security;
alter table public.metas_resultados enable row level security;
revoke all on public.metas_indicadores,public.metas_planos,public.metas_auditoria,public.metas_resultados from public,anon,authenticated;
-- @CATALOGO

create function public.metas_pode(p_empresa uuid,p_editar boolean default false)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select auth.uid() is not null and public.eh_membro_empresa(p_empresa) and public.seguranca_2fa_ok()
 and public.funcionario_pode(p_empresa,auth.uid(),'gestao.central_metas.visualizar')
 and (not p_editar or public.funcionario_pode(p_empresa,auth.uid(),'configuracoes.empresa.editar'));
$$;
create function public.metas_pode_indicador(p_empresa uuid,p_indicador text)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select public.metas_pode(p_empresa) and coalesce((select
 public.funcionario_pode(p_empresa,auth.uid(),definicao->>'permissao') and
 (definicao->>'permissao_extra' is null or public.funcionario_pode(p_empresa,auth.uid(),definicao->>'permissao_extra'))
 from public.metas_indicadores where chave=p_indicador),false);
$$;

create function public.metas_fatos(p_empresa uuid,p_indicador text,p_inicio date,p_fim date)
returns table(referencia text,dia date,pessoa_id uuid,setor text,valor numeric,base numeric,descricao text)
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 case p_indicador
-- @FONTES
 else raise exception 'Indicador não encontrado.'; end case;
end $$;

create function public.metas_validar_definicao(p_empresa uuid,p_def jsonb)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare i jsonb; esc text:=p_def->>'escopo';ini date;fim date;alvo numeric;lim numeric;amostra integer;peso numeric;
begin
 if not public.metas_pode_indicador(p_empresa,p_def->>'indicador') then raise exception 'Sem acesso aos dados desse indicador.' using errcode='42501';end if;
 select definicao into i from public.metas_indicadores where chave=p_def->>'indicador';
 if not coalesce(i->'escopos' ? esc,false) then raise exception 'Esse indicador não permite o acompanhamento escolhido.';end if;
 if length(btrim(coalesce(p_def->>'nome',''))) not between 3 and 120 then raise exception 'Dê um nome à meta, com 3 a 120 caracteres.';end if;
 ini:=(p_def->>'inicio')::date;fim:=(p_def->>'fim')::date;
 if ini is null or fim is null or fim<ini or fim-ini>366 then raise exception 'Escolha um período de até 367 dias.';end if;
 if coalesce(p_def->>'regra','') not in ('minimo','maximo','faixa') then raise exception 'Escolha como comparar o resultado.';end if;
 alvo:=(p_def->>'alvo')::numeric;lim:=nullif(p_def->>'limite','')::numeric;
 if alvo is null or alvo<0 or alvo in ('NaN'::numeric,'Infinity'::numeric) or (i->>'unidade'='percentual' and alvo>100) then raise exception 'Informe um objetivo válido para esse indicador.';end if;
 if p_def->>'regra'='faixa' and (lim is null or lim<alvo or lim in ('NaN'::numeric,'Infinity'::numeric) or (i->>'unidade'='percentual' and lim>100)) then raise exception 'O limite da faixa deve ser igual ou maior que o objetivo.';end if;
 amostra:=coalesce((p_def->>'amostra_minima')::integer,1);peso:=coalesce((p_def->>'peso')::numeric,1);
 if amostra not between 1 and 100000 or peso<=0 or peso>100 or peso='NaN'::numeric then raise exception 'Confira a amostra mínima e o peso da meta.';end if;
 if esc='pessoa' and not exists(select 1 from public.funcionarios_acesso where empresa_id=p_empresa and id=nullif(p_def->>'pessoa_id','')::uuid and ativo) then raise exception 'Escolha uma pessoa ativa desta empresa.';end if;
 if esc='setor' and (length(btrim(coalesce(p_def->>'setor',''))) not between 1 and 120 or not exists(
 select 1 from public.rh_cadastro_opcoes where empresa_id=p_empresa and tipo='setor' and ativo and lower(btrim(nome))=lower(btrim(p_def->>'setor'))
 union all select 1 from public.funcionarios_acesso where empresa_id=p_empresa and lower(btrim(setor))=lower(btrim(p_def->>'setor'))
 union all select 1 from public.producao_etapas where empresa_id=p_empresa and lower(btrim(setor))=lower(btrim(p_def->>'setor'))
 union all select 1 from public.acervo_os where empresa_id=p_empresa and lower(btrim(setor))=lower(btrim(p_def->>'setor')))) then raise exception 'Escolha um setor cadastrado nesta empresa.';end if;
 if length(coalesce(p_def->>'observacao',''))>1000 then raise exception 'Use até 1.000 caracteres na orientação.';end if;
 return p_def||jsonb_build_object('nome',btrim(p_def->>'nome'),'inicio',ini,'fim',fim,'alvo',alvo,
 'limite',case when p_def->>'regra'='faixa' then lim end,'peso',peso,'amostra_minima',amostra,
 'pessoa_id',case when esc='pessoa' then nullif(p_def->>'pessoa_id','')::uuid end,
 'setor',case when esc='setor' then btrim(p_def->>'setor') end,'observacao',coalesce(p_def->>'observacao',''));
end $$;

create function public.metas_apurar(p_empresa uuid,p_def jsonb)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare i jsonb;r record;v numeric;ok boolean;alc numeric;hoje date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
 if not public.metas_pode_indicador(p_empresa,p_def->>'indicador') then raise exception 'Sem acesso a esse resultado.' using errcode='42501';end if;
 select definicao into i from public.metas_indicadores where chave=p_def->>'indicador';
 with fatos as materialized (
 select * from public.metas_fatos(p_empresa,p_def->>'indicador',(p_def->>'inicio')::date,(p_def->>'fim')::date) f
 where (p_def->>'escopo'<>'pessoa' or f.pessoa_id=nullif(p_def->>'pessoa_id','')::uuid)
 and (p_def->>'escopo'<>'setor' or lower(btrim(f.setor))=lower(btrim(p_def->>'setor')))
 ), validos as (select * from fatos where valor is not null and valor not in ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric) and base>0)
 select (select count(*) from fatos) total,count(*) amostra,sum(valor) soma,sum(base) denominador,
 coalesce((select jsonb_agg(to_jsonb(e) order by e.dia desc,e.referencia) from (select referencia,dia,valor,descricao from fatos order by dia desc,referencia limit 50) e),'[]') evidencias into r from validos;
 if r.amostra>=coalesce((p_def->>'amostra_minima')::integer,1) then
 v:=case i->>'agregacao' when 'percentual' then 100*r.soma/nullif(r.denominador,0) when 'media' then r.soma/nullif(r.amostra,0) else r.soma end;
 end if;
 if v is not null then
 ok:=case p_def->>'regra' when 'minimo' then v>=(p_def->>'alvo')::numeric when 'maximo' then v<=(p_def->>'alvo')::numeric else v between (p_def->>'alvo')::numeric and (p_def->>'limite')::numeric end;
 alc:=case when ok then 100 when p_def->>'regra'='minimo' and (p_def->>'alvo')::numeric>0 then greatest(0,least(100,100*v/(p_def->>'alvo')::numeric))
 when p_def->>'regra'='maximo' and v>0 then greatest(0,least(100,100*(p_def->>'alvo')::numeric/v)) else 0 end;
 end if;
 return jsonb_build_object('valor',round(v,2),'atingida',ok,'atingimento',round(alc,1),'amostra',r.amostra,'registros',r.total,
 'incompletos',r.total-r.amostra,'numerador',r.soma,'denominador',r.denominador,'evidencias',r.evidencias,'limite_evidencias',50,
 'situacao',case when hoje<(p_def->>'inicio')::date then 'nao_iniciada' when v is null then 'sem_dados' when ok then 'atingida' when hoje>(p_def->>'fim')::date then 'nao_atingida' else 'em_andamento' end,
 'apurado_em',now(),'versao_calculo',i->'versao_calculo','indicador',i);
end $$;

create function public.metas_simular(p_empresa uuid,p_def jsonb)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not public.metas_pode(p_empresa) then raise exception 'Sem acesso à Central de Metas.' using errcode='42501';end if;
 return public.metas_apurar(p_empresa,public.metas_validar_definicao(p_empresa,p_def));
end $$;

create function public.metas_salvar(p_empresa uuid,p_def jsonb,p_id uuid default null,p_revisao integer default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare d jsonb;p public.metas_planos;pedido uuid;st text;
begin
 if not public.metas_pode(p_empresa,true) then raise exception 'Sem permissão para configurar metas.' using errcode='42501';end if;
 d:=public.metas_validar_definicao(p_empresa,p_def);st:=coalesce(d->>'status','ativa');
 if st not in ('rascunho','ativa') then raise exception 'Situação inválida para salvar a meta.';end if;
 if p_id is null then
 pedido:=coalesce(nullif(d->>'requisicao','')::uuid,gen_random_uuid());
 perform pg_advisory_xact_lock(hashtextextended('metas:'||p_empresa::text||':'||pedido::text,0));
 select * into p from public.metas_planos where empresa_id=p_empresa and requisicao=pedido;
 if found then
 if row(p.indicador,p.nome,p.escopo,p.pessoa_id,p.setor,p.inicio,p.fim,p.regra,p.alvo,p.limite,p.peso,p.amostra_minima,p.observacao,p.status)
 is distinct from row(d->>'indicador',d->>'nome',d->>'escopo',(d->>'pessoa_id')::uuid,d->>'setor',(d->>'inicio')::date,(d->>'fim')::date,d->>'regra',
 (d->>'alvo')::numeric,(d->>'limite')::numeric,(d->>'peso')::numeric,(d->>'amostra_minima')::integer,d->>'observacao',st)
 then raise exception 'Essa solicitação já foi salva com outra definição. Atualize a Central antes de continuar.';end if;
 return to_jsonb(p);
 end if;
 end if;
 if p_id is not null then
 select * into p from public.metas_planos where empresa_id=p_empresa and id=p_id for update;
 if not found then raise exception 'Meta não encontrada.';end if;
 if p.revisao is distinct from p_revisao then raise exception 'A meta foi alterada por outra pessoa. Atualize antes de salvar.';end if;
 if p.status<>'rascunho' then raise exception 'Essa meta já foi ativada. Duplique para criar outra regra sem alterar o histórico.';end if;
 update public.metas_planos set indicador=d->>'indicador',nome=d->>'nome',escopo=d->>'escopo',pessoa_id=(d->>'pessoa_id')::uuid,setor=d->>'setor',
 inicio=(d->>'inicio')::date,fim=(d->>'fim')::date,regra=d->>'regra',alvo=(d->>'alvo')::numeric,limite=(d->>'limite')::numeric,peso=(d->>'peso')::numeric,
 amostra_minima=(d->>'amostra_minima')::integer,observacao=d->>'observacao',status=st,revisao=revisao+1,atualizado_em=now(),atualizado_por=auth.uid()
 where id=p.id returning * into p;
 else
 insert into public.metas_planos(empresa_id,requisicao,indicador,nome,escopo,pessoa_id,setor,inicio,fim,regra,alvo,limite,peso,amostra_minima,observacao,status,criado_por,atualizado_por)
 values(p_empresa,pedido,d->>'indicador',d->>'nome',d->>'escopo',(d->>'pessoa_id')::uuid,d->>'setor',(d->>'inicio')::date,(d->>'fim')::date,d->>'regra',(d->>'alvo')::numeric,
 (d->>'limite')::numeric,(d->>'peso')::numeric,(d->>'amostra_minima')::integer,d->>'observacao',st,auth.uid(),auth.uid()) returning * into p;
 end if;
 insert into public.metas_auditoria(empresa_id,plano_id,acao,autor,definicao) values(p_empresa,p.id,case when p_id is null then 'criada' else 'atualizada' end,auth.uid(),to_jsonb(p));
 return to_jsonb(p);
end $$;

create function public.metas_alterar_status(p_empresa uuid,p_id uuid,p_status text,p_revisao integer)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare p public.metas_planos;d jsonb;
begin
 if not public.metas_pode(p_empresa,true) then raise exception 'Sem permissão para alterar metas.' using errcode='42501';end if;
 select * into p from public.metas_planos where empresa_id=p_empresa and id=p_id for update;
 if not found or not public.metas_pode_indicador(p_empresa,p.indicador) then raise exception 'Meta não encontrada ou sem acesso.' using errcode='42501';end if;
 if p.revisao is distinct from p_revisao then raise exception 'A meta foi alterada. Atualize antes de continuar.';end if;
 if p.status='encerrada' then raise exception 'O resultado já está fechado e não pode ser alterado.';end if;
 if p_status not in ('ativa','pausada','encerrada') or (p.status='rascunho' and p_status='pausada') then raise exception 'Mudança de situação inválida.';end if;
 if p_status='ativa' then perform public.metas_validar_definicao(p_empresa,to_jsonb(p));end if;
 if p_status='encerrada' then
 if p.status='rascunho' then raise exception 'Ative a meta antes de fechar o resultado.';end if;
 if p.fim>(now() at time zone 'America/Sao_Paulo')::date then raise exception 'Aguarde o término do período para fechar o resultado.';end if;
 d:=public.metas_apurar(p_empresa,to_jsonb(p));
 insert into public.metas_resultados(plano_id,empresa_id,fechado_por,definicao,resultado) values(p.id,p_empresa,auth.uid(),to_jsonb(p),d);
 end if;
 update public.metas_planos set status=p_status,revisao=revisao+1,atualizado_em=now(),atualizado_por=auth.uid() where id=p.id returning * into p;
 insert into public.metas_auditoria(empresa_id,plano_id,acao,autor,definicao) values(p_empresa,p.id,p_status,auth.uid(),to_jsonb(p));
 return to_jsonb(p);
end $$;

create function public.metas_detalhe(p_empresa uuid,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare p public.metas_planos;r jsonb;hist jsonb;
begin
 select * into p from public.metas_planos where empresa_id=p_empresa and id=p_id;
 if not found or not public.metas_pode_indicador(p_empresa,p.indicador) then raise exception 'Meta não encontrada ou sem acesso.' using errcode='42501';end if;
 if p.status='encerrada' then select resultado into r from public.metas_resultados where plano_id=p.id;else r:=public.metas_apurar(p_empresa,to_jsonb(p));end if;
 select coalesce(jsonb_agg(jsonb_build_object('acao',a.acao,'em',a.em,'revisao',a.definicao->'revisao') order by a.em desc,a.id desc),'[]') into hist from public.metas_auditoria a where a.plano_id=p.id;
 return jsonb_build_object('meta',to_jsonb(p),'resultado',r,'historico',hist);
end $$;

create function public.metas_contexto(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare catalogo jsonb;planos jsonb;pessoas jsonb;setores jsonb;
begin
 if not public.metas_pode(p_empresa) then raise exception 'Sem acesso à Central de Metas.' using errcode='42501';end if;
 select jsonb_agg(definicao||jsonb_build_object('pode_consultar',public.metas_pode_indicador(p_empresa,chave)) order by definicao->>'area',definicao->>'nome') into catalogo from public.metas_indicadores;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.fim desc,x.criado_em desc),'[]') into planos from (
 select p.*,case when p.status='encerrada' then r.resultado else public.metas_apurar(p_empresa,to_jsonb(p)) end resultado
 from public.metas_planos p left join public.metas_resultados r on r.plano_id=p.id
 where p.empresa_id=p_empresa and public.metas_pode_indicador(p_empresa,p.indicador)
 ) x;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'nome',nome,'setor',setor,'ativo',ativo) order by nome),'[]') into pessoas from public.funcionarios_acesso where empresa_id=p_empresa;
 select coalesce(jsonb_agg(s order by s),'[]') into setores from (
 select distinct btrim(nome) s from public.rh_cadastro_opcoes where empresa_id=p_empresa and tipo='setor' and ativo
 union select distinct btrim(setor) from public.funcionarios_acesso where empresa_id=p_empresa
 union select distinct btrim(setor) from public.producao_etapas where empresa_id=p_empresa
 union select distinct btrim(setor) from public.acervo_os where empresa_id=p_empresa
 ) q where s is not null and s<>'';
 return jsonb_build_object('indicadores',catalogo,'metas',planos,'pessoas',pessoas,'setores',setores,
 'pode_editar',public.metas_pode(p_empresa,true),'hoje',(now() at time zone 'America/Sao_Paulo')::date,'atualizado_em',now());
end $$;

revoke all on function public.metas_pode(uuid,boolean),public.metas_pode_indicador(uuid,text),public.metas_fatos(uuid,text,date,date),
 public.metas_validar_definicao(uuid,jsonb),public.metas_apurar(uuid,jsonb),public.metas_simular(uuid,jsonb),
 public.metas_salvar(uuid,jsonb,uuid,integer),public.metas_alterar_status(uuid,uuid,text,integer),public.metas_detalhe(uuid,uuid),public.metas_contexto(uuid)
 from public,anon,authenticated;
grant execute on function public.metas_contexto(uuid),public.metas_simular(uuid,jsonb),public.metas_salvar(uuid,jsonb,uuid,integer),
 public.metas_alterar_status(uuid,uuid,text,integer),public.metas_detalhe(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
