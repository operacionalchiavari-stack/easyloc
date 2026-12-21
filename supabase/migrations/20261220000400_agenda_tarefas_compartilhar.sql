-- Agenda (19/12/2026): marcar compromisso com outras pessoas (vira reunião, mesmo convite do módulo Reuniões)
-- e passar tarefas para uma ou várias pessoas. As duas ações exigem permissão.

insert into public.permissoes_catalogo(chave,modulo,submodulo,acao,descricao,sensivel,ordem) values
 ('geral.agenda.compartilhar','Geral','Agenda','editar','Marcar compromissos com outras pessoas pela agenda',false,1005),
 ('geral.agenda.tarefas','Geral','Agenda','editar','Passar tarefas para outras pessoas pela agenda',false,1006)
on conflict (chave) do nothing;

-- Tarefas avulsas moram na mesma tabela das tarefas das reuniões (sem reunião ligada).
alter table public.reuniao_tarefas alter column reuniao_id drop not null;
alter table public.reuniao_tarefas add column if not exists criado_por uuid;
alter table public.reuniao_tarefas add column if not exists criado_por_nome text;
alter table public.reuniao_tarefas add column if not exists prazo_hora time;
alter table public.reuniao_tarefas add column if not exists observacao text check (observacao is null or length(observacao) <= 4000);
alter table public.reuniao_tarefas add column if not exists grupo_id uuid;
alter table public.reuniao_tarefas drop constraint if exists reuniao_tarefas_origem_check;
alter table public.reuniao_tarefas add constraint reuniao_tarefas_origem_check check (origem in ('ia','manual','agenda'));
create index if not exists reuniao_tarefas_grupo on public.reuniao_tarefas(grupo_id) where grupo_id is not null;
create index if not exists reuniao_tarefas_criador on public.reuniao_tarefas(criado_por) where criado_por is not null;

drop policy if exists reuniao_tarefas_ler on public.reuniao_tarefas;
create policy reuniao_tarefas_ler on public.reuniao_tarefas for select to authenticated using (
  (reuniao_id is not null and reuniao_pode_ver(reuniao_id))
  or (reuniao_id is null and eh_membro_empresa(empresa_id) and (responsavel_id = auth.uid() or criado_por = auth.uid())));

create or replace function public.agenda_permissoes(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
 if not eh_membro_empresa(p_empresa) then return jsonb_build_object('compartilhar',false,'tarefas',false); end if;
 return jsonb_build_object(
  'compartilhar', coalesce(funcionario_pode(p_empresa, auth.uid(), 'geral.agenda.compartilhar'), false),
  'tarefas', coalesce(funcionario_pode(p_empresa, auth.uid(), 'geral.agenda.tarefas'), false));
end $$;

create or replace function public.agenda_tarefa_criar(p_empresa uuid, p_descricao text, p_prazo date, p_hora time,
  p_observacao text, p_responsaveis uuid[]) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare v_grupo uuid := gen_random_uuid(); v_nome text; v_resp uuid; v_rnome text; quando text;
begin
 if not eh_membro_empresa(p_empresa) then raise exception 'Sem acesso a esta empresa.'; end if;
 if not coalesce(funcionario_pode(p_empresa, auth.uid(), 'geral.agenda.tarefas'), false) then
   raise exception 'Você não tem permissão para passar tarefas.'; end if;
 if length(btrim(coalesce(p_descricao,''))) < 2 then raise exception 'Descreva a tarefa.'; end if;
 if p_prazo is null then raise exception 'Escolha o prazo da tarefa.'; end if;
 if coalesce(array_length(p_responsaveis,1),0) = 0 then raise exception 'Escolha pelo menos uma pessoa.'; end if;
 v_nome := reuniao_meu_nome(p_empresa);
 quando := to_char(p_prazo,'DD/MM') || coalesce(' às ' || to_char(p_hora,'HH24:MI'), '');
 foreach v_resp in array (select array_agg(distinct x) from unnest(p_responsaveis) x) loop
   select nome into v_rnome from funcionarios_acesso where id = v_resp and empresa_id = p_empresa and ativo;
   if v_rnome is null then continue; end if;
   insert into reuniao_tarefas(reuniao_id, empresa_id, descricao, responsavel_id, responsavel_nome, prazo, prazo_hora,
     observacao, origem, criado_por, criado_por_nome, grupo_id)
   values (null, p_empresa, btrim(p_descricao), v_resp, v_rnome, p_prazo, p_hora,
     nullif(btrim(coalesce(p_observacao,'')),''), 'agenda', auth.uid(), v_nome, v_grupo);
   if v_resp <> auth.uid() then
     insert into app_push_fila(user_id, empresa_id, titulo, corpo, url, chave)
     values (v_resp, p_empresa, 'Nova tarefa para você', btrim(p_descricao) || ' · até ' || quando || chr(10) || 'Passada por ' || v_nome,
       'Modulos/Gestao/Agenda/agenda.html', 'tarefa:' || v_grupo || ':' || v_resp)
     on conflict (chave) do nothing;
   end if;
 end loop;
 if not exists(select 1 from reuniao_tarefas where grupo_id = v_grupo) then raise exception 'Nenhuma das pessoas escolhidas está ativa.'; end if;
 begin perform app_push_disparar(); exception when others then null; end;
 return v_grupo;
end $$;

-- Tarefas que aparecem na agenda: as minhas (de qualquer origem, com prazo) e as que eu passei.
create or replace function public.agenda_tarefas(p_empresa uuid, p_de date, p_ate date) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
 if not eh_membro_empresa(p_empresa) then raise exception 'Sem acesso a esta empresa.'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'grupo_id', coalesce(t.grupo_id, t.id), 'descricao', t.descricao,
     'prazo', t.prazo, 'hora', to_char(t.prazo_hora,'HH24:MI'), 'observacao', t.observacao, 'concluida', t.concluida,
     'concluida_em', t.concluida_em, 'responsavel_id', t.responsavel_id, 'responsavel_nome', t.responsavel_nome,
     'criado_por', t.criado_por, 'criado_por_nome', t.criado_por_nome, 'reuniao_id', t.reuniao_id, 'reuniao_titulo', r.titulo)
     order by t.prazo, t.prazo_hora nulls first)
   from reuniao_tarefas t left join reunioes r on r.id = t.reuniao_id
   where t.empresa_id = p_empresa and t.prazo between p_de and p_ate
     and (r.id is null or r.status <> 'cancelada')
     and (t.responsavel_id = auth.uid() or (t.reuniao_id is null and t.criado_por = auth.uid()))), '[]'::jsonb);
end $$;

create or replace function public.agenda_tarefa_excluir(p_grupo uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
 if not exists(select 1 from reuniao_tarefas where grupo_id = p_grupo and reuniao_id is null and criado_por = auth.uid()) then
   raise exception 'Só quem passou a tarefa pode excluí-la.'; end if;
 delete from reuniao_tarefas where grupo_id = p_grupo and reuniao_id is null and criado_por = auth.uid();
end $$;

create or replace function public.reuniao_tarefa_concluir(p_id uuid, p_concluida boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
declare t reuniao_tarefas;
begin
 select * into t from reuniao_tarefas where id = p_id;
 if t.id is null or not (
   t.responsavel_id = auth.uid()
   or (t.reuniao_id is not null and reuniao_pode_editar(t.reuniao_id))
   or (t.reuniao_id is null and t.criado_por = auth.uid())) then raise exception 'Sem acesso a esta tarefa.'; end if;
 update reuniao_tarefas set concluida = p_concluida, concluida_em = case when p_concluida then now() end where id = p_id;
end $$;

create or replace function public.reunioes_minhas_tarefas(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
 if not eh_membro_empresa(p_empresa) then raise exception 'Sem acesso a esta empresa.'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'descricao', t.descricao, 'prazo', t.prazo, 'concluida', t.concluida,
     'reuniao_id', r.id, 'reuniao_titulo', r.titulo, 'reuniao_inicio', r.inicio, 'criado_por_nome', t.criado_por_nome)
     order by t.prazo nulls last, r.inicio desc nulls last)
   from reuniao_tarefas t left join reunioes r on r.id = t.reuniao_id
   where t.empresa_id = p_empresa and t.responsavel_id = auth.uid() and not t.concluida
     and (r.id is null or r.status <> 'cancelada')), '[]'::jsonb);
end $$;

revoke all on function public.agenda_permissoes(uuid), public.agenda_tarefa_criar(uuid,text,date,time,text,uuid[]),
  public.agenda_tarefas(uuid,date,date), public.agenda_tarefa_excluir(uuid) from public, anon;
grant execute on function public.agenda_permissoes(uuid), public.agenda_tarefa_criar(uuid,text,date,time,text,uuid[]),
  public.agenda_tarefas(uuid,date,date), public.agenda_tarefa_excluir(uuid) to authenticated;
