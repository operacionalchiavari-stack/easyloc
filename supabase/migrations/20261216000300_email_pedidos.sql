-- E-mails do pedido para o cliente (16/12/2026).
-- Conexão (Gestão › Integrações › E-mail): serviço Resend, chave de API cifrada pelo cofre (só a Edge Function abre),
-- remetente, e-mail que recebe as respostas e o domínio verificado. A tela nunca lê a chave.
-- Modelos (Parâmetros › Comercial): chave geral + um modelo por situação (criado, pré-reserva, reservado, alterado, cancelado).
-- Envio: ao salvar o pedido a tela pergunta "Deseja enviar um e-mail de confirmação?"; a Edge Function email-envio compara o
-- pedido com o que foi comunicado no último e-mail (pedido_email_estado) e manda o modelo certo com as alterações.

insert into public.permissoes_catalogo(chave,modulo,submodulo,acao,descricao,sensivel,ordem) values
 ('configuracoes.integracoes.email.visualizar','Gestão','Integrações','visualizar','Ver a conexão de e-mail',false,8150),
 ('configuracoes.integracoes.email.editar','Gestão','Integrações','editar','Configurar a conexão de e-mail (serviço, remetente, domínio)',true,8151)
on conflict (chave) do update set modulo=excluded.modulo, submodulo=excluded.submodulo, descricao=excluded.descricao, ordem=excluded.ordem;
do $$ declare par text[]; begin
 foreach par slice 1 in array array[['configuracoes.integracoes.email.visualizar','configuracoes.integracoes.whatsapp.visualizar'],['configuracoes.integracoes.email.editar','configuracoes.integracoes.whatsapp.editar']] loop
  insert into public.permissoes_usuario(empresa_id,usuario_id,permissao_chave,permitido,origem)
   select empresa_id,usuario_id,par[1],permitido,'email_pedidos' from public.permissoes_usuario pu where permissao_chave=par[2]
    and not exists(select 1 from public.permissoes_usuario x where x.empresa_id=pu.empresa_id and x.usuario_id=pu.usuario_id and x.permissao_chave=par[1]);
  insert into public.permissoes_perfil(empresa_id,perfil_id,permissao_chave,permitido)
   select empresa_id,perfil_id,par[1],permitido from public.permissoes_perfil pp where permissao_chave=par[2]
    and not exists(select 1 from public.permissoes_perfil x where x.empresa_id=pp.empresa_id and x.perfil_id=pp.perfil_id and x.permissao_chave=par[1]);
 end loop;
end $$;

create table if not exists public.email_config(
 empresa_id uuid primary key references public.empresas(id) on delete cascade,
 provedor text not null default 'resend' check (provedor in ('resend')),
 api_key text,                 -- cofre:v1 (contexto email:<empresa>:api_key)
 api_key_mascara text,
 remetente_nome text,
 remetente_email text,
 responder_para text,
 dominio text,
 dominio_id text,
 dominio_status text,          -- not_started | pending | verified | failed | temporary_failure
 dominio_registros jsonb,
 verificado_em timestamptz,
 atualizado_em timestamptz not null default now(),
 atualizado_por uuid,
 constraint email_config_cofre check (api_key is null or api_key like 'cofre:v1:%'));
alter table public.email_config enable row level security;  -- sem políticas: só funções

create table if not exists public.email_pedido_config(
 empresa_id uuid primary key references public.empresas(id) on delete cascade,
 ativo boolean not null default false,
 modelos jsonb not null default '{}'::jsonb,   -- {tipo: {ativo, assunto, texto}}
 atualizado_em timestamptz not null default now());
alter table public.email_pedido_config enable row level security;

create table if not exists public.pedido_email_estado(
 pedido_id uuid primary key references public.separacoes_pedidos(id) on delete cascade,
 empresa_id uuid not null,
 estado jsonb not null,
 enviado_em timestamptz not null default now());
alter table public.pedido_email_estado enable row level security;

create table if not exists public.email_envios(
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.empresas(id) on delete cascade,
 pedido_id uuid,
 tipo text not null,
 para text not null,
 assunto text not null,
 corpo_html text,
 alteracoes jsonb,
 status text not null check (status in ('enviado','erro')),
 provedor_id text,
 erro text,
 criado_por uuid,
 criado_por_nome text,
 criado_em timestamptz not null default now());
create index if not exists email_envios_pedido on public.email_envios(pedido_id, criado_em desc);
alter table public.email_envios enable row level security;
drop policy if exists ler on public.email_envios;
create policy ler on public.email_envios for select using (eh_membro_empresa(empresa_id) and operacao_pode(empresa_id,'comercial.pedidos.visualizar'));
drop policy if exists seguranca_2fa on public.email_envios;
create policy seguranca_2fa on public.email_envios as restrictive for all using ((select seguranca_2fa_ok())) with check ((select seguranca_2fa_ok()));

-- Conexão: leitura sem a chave (tela de Integrações e Parâmetros).
create or replace function public.email_config_ler(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare c public.email_config;
begin
 if not (eh_membro_empresa(p_empresa) and (operacao_pode(p_empresa,'configuracoes.integracoes.email.visualizar') or operacao_pode(p_empresa,'comercial.pedidos.visualizar') or operacao_pode(p_empresa,'configuracoes.empresa.editar'))) then
  raise exception 'Sem acesso à conexão de e-mail' using errcode='42501'; end if;
 select * into c from email_config where empresa_id = p_empresa;
 if c.empresa_id is null then return jsonb_build_object('configurado', false); end if;
 return jsonb_build_object('configurado', c.api_key is not null and c.remetente_email is not null, 'provedor', c.provedor,
  'tem_chave', c.api_key is not null, 'api_key_mascara', c.api_key_mascara, 'remetente_nome', c.remetente_nome, 'remetente_email', c.remetente_email,
  'responder_para', c.responder_para, 'dominio', c.dominio, 'dominio_status', c.dominio_status, 'dominio_registros', c.dominio_registros,
  'verificado_em', c.verificado_em, 'atualizado_em', c.atualizado_em);
end $$;
grant execute on function public.email_config_ler(uuid) to authenticated;

-- Modelos padrão (a tela usa quando a empresa ainda não salvou).
create or replace function public.email_pedido_modelos_padrao() returns jsonb language sql immutable as $$
 select jsonb_build_object(
  'criado', jsonb_build_object('ativo', true, 'assunto', 'Recebemos o seu pedido nº {numero}',
    'texto', E'Olá, {cliente}!\n\nRecebemos o seu pedido nº {numero} para o evento de {data_evento}, em {local}.\nNo link abaixo você vê o pedido completo, com todos os itens e valores.\n\nQualquer dúvida, é só responder este e-mail.'),
  'pre_reserva', jsonb_build_object('ativo', true, 'assunto', 'Pré-reserva do pedido nº {numero}',
    'texto', E'Olá, {cliente}!\n\nO seu pedido nº {numero} está em pré-reserva: os móveis ficam reservados para você até {pre_reserva_ate}.\nDepois dessa data, se o pedido não for confirmado, a reserva é liberada.\n\nQualquer dúvida, é só responder este e-mail.'),
  'reservado', jsonb_build_object('ativo', true, 'assunto', 'Pedido nº {numero} confirmado',
    'texto', E'Olá, {cliente}!\n\nO seu pedido nº {numero} está confirmado e os móveis estão reservados para o evento de {data_evento}, em {local}.\nEntrega: {data_entrega} {hora_entrega} · Coleta: {data_coleta} {hora_coleta}.\n\nQualquer dúvida, é só responder este e-mail.'),
  'alterado', jsonb_build_object('ativo', true, 'assunto', 'Pedido nº {numero} alterado',
    'texto', E'Olá, {cliente}!\n\nO seu pedido nº {numero} foi alterado. Veja o que mudou:\n\n{alteracoes}\n\nNo link abaixo você vê o pedido atualizado.'),
  'cancelado', jsonb_build_object('ativo', true, 'assunto', 'Pedido nº {numero} cancelado',
    'texto', E'Olá, {cliente}!\n\nO seu pedido nº {numero}, do evento de {data_evento}, foi cancelado.\n\nSe isso não estava combinado, é só responder este e-mail.')) $$;

create or replace function public.email_pedido_config_ler(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare c public.email_pedido_config; pad jsonb := email_pedido_modelos_padrao(); k text; out jsonb := '{}'::jsonb;
begin
 if not eh_membro_empresa(p_empresa) then raise exception 'Sem acesso' using errcode='42501'; end if;
 select * into c from email_pedido_config where empresa_id = p_empresa;
 for k in select jsonb_object_keys(pad) loop
  out := out || jsonb_build_object(k, (pad->k) || coalesce(c.modelos->k, '{}'::jsonb));
 end loop;
 return jsonb_build_object('ativo', coalesce(c.ativo,false), 'modelos', out, 'padrao', pad);
end $$;
grant execute on function public.email_pedido_config_ler(uuid) to authenticated;

create or replace function public.email_pedido_config_salvar(p_empresa uuid, p_ativo boolean, p_modelos jsonb) returns void
language plpgsql security definer set search_path=public as $$
declare k text; limpo jsonb := '{}'::jsonb; m jsonb;
begin
 if not (eh_membro_empresa(p_empresa) and operacao_pode(p_empresa,'configuracoes.empresa.editar')) then
  raise exception 'Sem permissão para alterar os e-mails do pedido' using errcode='42501'; end if;
 for k in select jsonb_object_keys(email_pedido_modelos_padrao()) loop
  m := coalesce(p_modelos->k, '{}'::jsonb);
  if length(btrim(coalesce(m->>'assunto',''))) < 3 then raise exception 'Escreva o assunto do e-mail "%"', k; end if;
  if length(btrim(coalesce(m->>'texto',''))) < 10 then raise exception 'Escreva o texto do e-mail "%"', k; end if;
  limpo := limpo || jsonb_build_object(k, jsonb_build_object('ativo', coalesce((m->>'ativo')::boolean, true),
    'assunto', left(btrim(m->>'assunto'), 200), 'texto', left(m->>'texto', 6000)));
 end loop;
 insert into email_pedido_config(empresa_id, ativo, modelos, atualizado_em) values (p_empresa, coalesce(p_ativo,false), limpo, now())
 on conflict (empresa_id) do update set ativo = excluded.ativo, modelos = excluded.modelos, atualizado_em = now();
end $$;
grant execute on function public.email_pedido_config_salvar(uuid,boolean,jsonb) to authenticated;

-- Último e-mail do pedido (aviso na tela do pedido).
create or replace function public.pedido_email_ultimo(p_empresa uuid, p_pedido uuid) returns jsonb
language sql stable security definer set search_path=public as $$
 select case when eh_membro_empresa(p_empresa) and operacao_pode(p_empresa,'comercial.pedidos.visualizar') then
  (select jsonb_build_object('em', e.criado_em, 'tipo', e.tipo, 'para', e.para, 'status', e.status, 'por', e.criado_por_nome)
     from email_envios e where e.empresa_id = p_empresa and e.pedido_id = p_pedido order by e.criado_em desc limit 1) end $$;
grant execute on function public.pedido_email_ultimo(uuid,uuid) to authenticated;
