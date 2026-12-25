-- 26/12/2026 (pedido do usuário): a forma de separar (Manual / QR Code / 1 clique) continua travada depois de escolhida,
-- mas pode ser trocada com a autorização de um responsável: quem tem a permissão "Autorizar a troca da forma de separar"
-- informa o PIN de 4 dígitos do Cadastro de Funcionários e o motivo. Fica registrado quem autorizou.
begin;

insert into public.permissoes_catalogo(chave,modulo,submodulo,acao,descricao,sensivel,ordem)
values ('logistica.separacao.trocar_modo','Logística','Triagem','aprovar','Autorizar a troca da forma de separar (com o PIN)',true,5023)
on conflict (chave) do nothing;
-- quem já podia finalizar a separação também pode autorizar a troca
insert into public.permissoes_usuario(empresa_id,usuario_id,permissao_chave,permitido,origem)
select empresa_id,usuario_id,'logistica.separacao.trocar_modo',permitido,'troca_modo_separacao' from public.permissoes_usuario pu
where permissao_chave='logistica.separacao.finalizar'
  and not exists(select 1 from public.permissoes_usuario x where x.empresa_id=pu.empresa_id and x.usuario_id=pu.usuario_id and x.permissao_chave='logistica.separacao.trocar_modo');
insert into public.permissoes_perfil(empresa_id,perfil_id,permissao_chave,permitido)
select empresa_id,perfil_id,'logistica.separacao.trocar_modo',permitido from public.permissoes_perfil pp
where permissao_chave='logistica.separacao.finalizar'
  and not exists(select 1 from public.permissoes_perfil x where x.empresa_id=pp.empresa_id and x.perfil_id=pp.perfil_id and x.permissao_chave='logistica.separacao.trocar_modo');

create table if not exists public.separacao_modo_trocas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  pedido_id uuid not null references public.separacoes_pedidos(id) on delete cascade,
  de text, para text not null, motivo text not null,
  autorizado_por uuid, autorizado_nome text,
  feito_por uuid default auth.uid(), feito_nome text,
  criado_em timestamptz not null default now());
alter table public.separacao_modo_trocas enable row level security;
revoke all on public.separacao_modo_trocas from anon;
drop policy if exists separacao_modo_trocas_ler on public.separacao_modo_trocas;
create policy separacao_modo_trocas_ler on public.separacao_modo_trocas for select to authenticated
  using (public.eh_membro_empresa(empresa_id) and public.funcionario_tabela_permitida(empresa_id,'separacoes_itens','visualizar'));
drop policy if exists seguranca_2fa on public.separacao_modo_trocas;
create policy seguranca_2fa on public.separacao_modo_trocas as restrictive for all to authenticated
  using ((select public.seguranca_2fa_ok())) with check ((select public.seguranca_2fa_ok()));

-- quem pode autorizar (com PIN cadastrado)
create or replace function public.separacao_autorizadores_troca(p_empresa uuid)
returns jsonb language plpgsql security definer set search_path = public as $f$
begin
  if not public.eh_membro_empresa(p_empresa) or not public.funcionario_tabela_permitida(p_empresa,'separacoes_itens','editar') then
    raise exception 'Sem permissão para separar';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'nome',f.nome,'foto',f.foto_url,'cargo',f.cargo) order by f.nome)
    from public.funcionarios_acesso f
    where f.empresa_id=p_empresa and f.ativo and f.pin_hash is not null
      and public.funcionario_pode(p_empresa,f.id,'logistica.separacao.trocar_modo')),'[]'::jsonb);
end $f$;
revoke execute on function public.separacao_autorizadores_troca(uuid) from public, anon;
grant execute on function public.separacao_autorizadores_troca(uuid) to authenticated, service_role;

-- troca: devolve {ok, modo} ou {erro}. Não usa exceção no PIN errado, senão a contagem de tentativas seria desfeita.
create or replace function public.separacao_trocar_modo(p_pedido uuid, p_modo text, p_responsavel uuid, p_pin text, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare p public.separacoes_pedidos; nome_resp text; nome_eu text;
begin
  if p_modo not in ('manual','qr','um-clique') then return jsonb_build_object('erro','Forma de separar inválida.'); end if;
  select * into p from public.separacoes_pedidos where id=p_pedido for update;
  if p.id is null then return jsonb_build_object('erro','Pedido não encontrado.'); end if;
  if auth.uid() is null or not public.eh_membro_empresa(p.empresa_id)
     or not public.funcionario_tabela_permitida(p.empresa_id,'separacoes_itens','editar') then
    return jsonb_build_object('erro','Sem permissão para separar.');
  end if;
  if p.status in ('separado','separado_com_divergencia') then
    return jsonb_build_object('erro','A separação deste pedido já foi concluída.');
  end if;
  if p.modo_separacao is not distinct from p_modo then
    return jsonb_build_object('erro','O pedido já está nessa forma de separar.');
  end if;
  if not coalesce((public.separacao_modos_disponiveis(p.empresa_id)->>p_modo)::boolean,false) then
    return jsonb_build_object('erro','Essa forma de separar não está liberada para você. Confira os Parâmetros.');
  end if;
  if length(btrim(coalesce(p_motivo,''))) < 3 then return jsonb_build_object('erro','Escreva o motivo da troca.'); end if;
  select nome into nome_resp from public.funcionarios_acesso where id=p_responsavel and empresa_id=p.empresa_id and ativo;
  if nome_resp is null or not public.funcionario_pode(p.empresa_id,p_responsavel,'logistica.separacao.trocar_modo') then
    return jsonb_build_object('erro','Essa pessoa não pode autorizar a troca.');
  end if;
  if not public.rh_pin_conferir(p.empresa_id,p_responsavel,p_pin) then
    return jsonb_build_object('erro','PIN incorreto. Depois de 5 erros o PIN fica bloqueado por 15 minutos.');
  end if;
  select coalesce(f.nome,u.nome) into nome_eu from (select auth.uid() id) a
    left join public.funcionarios_acesso f on f.id=a.id left join public.usuarios u on u.id=a.id;
  update public.separacoes_pedidos set modo_separacao=p_modo, atualizado_em=now() where id=p.id;
  insert into public.separacao_modo_trocas(empresa_id,pedido_id,de,para,motivo,autorizado_por,autorizado_nome,feito_nome)
  values(p.empresa_id,p.id,p.modo_separacao,p_modo,btrim(p_motivo),p_responsavel,nome_resp,nome_eu);
  return jsonb_build_object('ok',true,'modo',p_modo,'autorizado_por',nome_resp);
end $f$;
revoke execute on function public.separacao_trocar_modo(uuid,text,uuid,text,text) from public, anon;
grant execute on function public.separacao_trocar_modo(uuid,text,uuid,text,text) to authenticated, service_role;
commit;
