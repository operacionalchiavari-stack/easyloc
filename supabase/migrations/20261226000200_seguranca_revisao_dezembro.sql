-- Revisão de segurança de dez/2026 (docs/seguranca-2026-12.md).
-- 1) Funções privilegiadas (SECURITY DEFINER): o visitante sem login (anon) só executa as que as páginas públicas usam
--    (site, link do pedido, rota e endereço dos Brindes, central do parceiro, apps do Free/Uber/Freteiro, apps Android,
--    projetos do decorador por token) e as usadas pelas regras de acesso. As internas, que nenhuma tela chama,
--    deixam de ser chamáveis também por quem está logado (continuam funcionando por dentro do banco).
-- 2) Funções novas daqui em diante não nascem liberadas para o visitante.
-- 3) O visitante não pode gravar direto em nenhuma tabela (o RLS já barrava; agora nem a permissão existe).
-- 4) search_path fixo nas funções que não tinham.
-- 5) Login do decorador no catálogo: no máximo 5 senhas erradas por e-mail a cada 15 minutos.
-- 6) Cadastros públicos dos apps (freteiro e motorista): no máximo 20 por hora.
-- 7) Arquivos: só quem é da empresa lista as pastas da própria empresa.
begin;

do $$
declare f record; anon_ok text[] := array['almox_empresa','app_android_push_atualizar','app_android_push_encerrar','app_pasta_valida','app_sair','app_sessao','biblioteca_carregar','biblioteca_publico_carregar','biblioteca_remover','biblioteca_reordenar','brindes_foto_kit_publica','brindes_link_abrir','brindes_link_enviar','brindes_pode','brindes_rota_do_token','brindes_rota_foto_pode','brindes_rota_pub','brindes_rota_pub_entregar','brindes_rota_pub_identificar','brindes_rota_pub_nao_entregue','brindes_rota_pub_pessoa','brindes_rota_pub_posicao','brindes_rota_pub_saiu','camera_disp_encerrar','camera_disp_ping','camera_disp_sinais','camera_disp_sinal','catalogo_capas_carregar','catalogo_capas_publico','catalogo_carregar','catalogo_condicoes_pagamento','catalogo_creditos_saldo','catalogo_estoque','catalogo_login','catalogo_publico_carregar','catalogo_validar_sessao','catalogo_vitrine_login','comercial_foto_equipe_acesso','complexidade_pode','configurar_acesso_catalogo','fin_pode','fornecedor_portal_salvar','free_app_cancelar','free_app_ciente','free_app_confirmar','free_app_dados','free_app_div_explicar','free_app_divergencias','free_app_foto','free_app_presenca','free_lider_qr','frete_aceitar','frete_app','frete_cadastrar','frete_desistir','frete_lanc_app','frete_lanc_contexto','frete_lanc_enviar','frete_lanc_excluir','frete_lanc_explicar','frete_lanc_salvar','frete_login','frete_perfil_salvar','frete_sair','frete_veiculo_excluir','frete_veiculo_salvar','frete_veiculos_app','layout_excluir','layout_listar','layout_salvar','logistica_desempenho_app','logistica_foto_funcionario_acesso','lounge_formato_excluir','lounge_formato_favoritar','lounge_formato_salvar','lounge_formatos_listar','mont_apontamento_finalizar','mont_apontamento_iniciar','mont_checkin_apontamento','mont_contagem_itens','mont_contagem_salvar','mont_dados','mont_entrega_itens','mont_entrega_salvar','mont_equipe_foto','mont_fotos_etapa','mont_frete_qr','mont_itens','mont_qr_vaga','mont_registro_ler','mont_registro_salvar','mont_troca_cancelar','mont_troca_solicitar','mont_uber_qr','pagamento_link_abrir','parceiro_avaria','parceiro_cobranca','parceiro_disponibilidade','parceiro_estoque','parceiro_historico_completo','parceiro_historico_item','parceiro_login','parceiro_manutencao_retornar','parceiro_pagamento_detalhe','parceiro_painel','parceiro_portal_registrar','parceiro_portal_usuario','parceiro_reserva_logistica_atualizar','parceiro_reserva_quantidade','parceiro_reserva_responder','parceiro_reserva_separar','parceiro_sair','parceiro_storage_pode','personalizacao_cartelas','personalizacao_ia_do_item','personalizacao_lista','personalizacao_precos','projeto_compartilhar','projeto_criar','projeto_definir_layout','projeto_enviar_pedido','projeto_excluir','projeto_historico','projeto_listar','projeto_locais_buscar','projeto_numero_pedido','projeto_obter','projeto_presenca','projeto_previa','projeto_publico','projeto_salvar','rastreamento_dispositivo_encerrar','rastreamento_dispositivo_enviar','rastreamento_dispositivo_ping','seguranca_2fa_ok','site_acervo','site_categorias','site_conta_ve_preco','site_entrada','site_entrada2','site_estilos_fotos2','site_estilos_pecas','site_estudio','site_exigir_exclusivo','site_inspiracoes','site_itens','site_itens_conta','site_midias','site_quem','transp_extra','transp_extra_excluir','transp_informar','transp_login','transp_sair','transp_viagens','uber_aceitar','uber_app','uber_app_div_explicar','uber_app_divergencias','uber_cadastrar','uber_desistir','uber_login','uber_perfil_salvar','uber_presenca','uber_sair']::text[]; internas text[] := array['acervo_eh_dono','acervo_eventos','acervo_falta_resolver','acervo_faltas_lista','acervo_inventario_cancelar','acervo_inventario_conferir','acervo_inventario_contar','acervo_inventario_criar','acervo_inventario_registrar_resultado','acervo_item_bloqueado','acervo_os_pode','acervo_os_vincular','acervo_pode_divergencias','acervo_qualidade_configurar','acervo_setor_os_valido','acervo_triagem_pode','almox_avaliar_material','almox_col','almox_compra_automatica_ligada','almox_evento_pode','almox_funcionario','almox_nome_func','almox_nome_usuario','almox_param','almox_pedido_existe','almox_produto_editar','almox_produto_limites','almox_receb_checar','almox_tw_pode','brindes_entregadores','brindes_ev','brindes_qtd_entrega','brindes_quem','camera_etapas','camera_pode_transmitir','capas_aviso_pedido','capas_configurar','capas_contagem_galpao','capas_contagem_lista','capas_movimentar','capas_perdas_contagem','central_email_pode','comercial_confirmar_datas_registrar','complexidade_salvar_excecoes','fin_bv_extrato','fin_cartao_fatura_conciliar','fin_categoria','fin_conciliar','fin_conciliar_novo','fin_dre_diferenca','fin_dre_proximos_meses','fin_ignorar_extrato','fin_importar_extrato','fin_inadimplencia','fin_posicao_final_salvar','fin_posicao_final_salvar_abater_saldos','fin_posicao_final_salvar_com_bv','fin_previsto_pode','free_rh_pode','frete_conciliacao','frete_definir_final','frete_fechar','ia_uso_pode','is_count_approver','logistica_anunciados_transportadoras','logistica_anuncios_lista','logistica_desempenho_excluir','logistica_nome_usuario','lounge_formato_existe','mont_apontamento_ativo','mont_login','mont_pode_ver','mont_trocas','operacao_achar_pessoa','operacao_pode_expedir','operacao_resolver_divergencia','operacao_validar_etapa','operacao_validar_etapa_campo','operacao_validar_reserva','pedido_coleta_iniciada','pedido_grupo_carregamento','pedido_importacao_nome','pedido_logistica_manual_permite','posvenda_conversa_assumir','posvenda_conversa_resultado','posvenda_mensagem_equipe','producao_separar','projeto_existe','reuniao_meu_nome','reuniao_pode_editar','rh_desempenho_parametros','rh_desempenho_parametros_salvar','separacao_ocorrencia_criar','separacao_setor_item','site_estilos_fotos','uber_adm_qr','uber_motorista_status','warehouse_blocked_qty','warehouse_count_cycle','warehouse_material_assign_code','warehouse_open_count_cycle']::text[];
begin
  for f in select p.oid::regprocedure as sig, p.proname as n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.prosecdef and p.prokind = 'f'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    if f.n = any(anon_ok) then
      execute format('grant execute on function %s to anon, authenticated, service_role', f.sig);
    elsif f.n = any(internas) then
      execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('revoke execute on function %s from public, anon', f.sig);
      execute format('grant execute on function %s to authenticated, service_role', f.sig);
    end if;
  end loop;
end $$;

alter default privileges for role postgres in schema public revoke execute on functions from public, anon;

do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p','v','m') loop
    execute format('revoke insert, update, delete, truncate, references, trigger on table public.%I from anon', t.relname);
  end loop;
end $$;
alter default privileges for role postgres in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and (p.proconfig is null or not array_to_string(p.proconfig, ',') ~ 'search_path')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('alter function %s set search_path = public, extensions', f.sig);
  end loop;
end $$;

-- 5) tentativas de login
create table if not exists public.seguranca_tentativas (
  id bigserial primary key, chave text not null, criado_em timestamptz not null default now());
create index if not exists seguranca_tentativas_chave on public.seguranca_tentativas (chave, criado_em);
alter table public.seguranca_tentativas enable row level security;
revoke all on public.seguranca_tentativas from anon, authenticated;

create or replace function public.seguranca_limite_excedido(p_chave text, p_max int, p_janela interval)
returns boolean language sql security definer set search_path = public as $f$
  select count(*) >= p_max from public.seguranca_tentativas where chave = p_chave and criado_em > now() - p_janela
$f$;
revoke execute on function public.seguranca_limite_excedido(text, int, interval) from public, anon, authenticated;

create or replace function public.catalogo_login(p_email text, p_senha text)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare v_acesso public.catalogo_acessos; v_token text; v_chave text := 'catalogo_login:' || lower(trim(coalesce(p_email, '')));
begin
  delete from public.seguranca_tentativas where criado_em < now() - interval '1 day';
  if public.seguranca_limite_excedido(v_chave, 5, interval '15 minutes') then
    raise exception 'Muitas tentativas com este e-mail. Tente de novo em 15 minutos.';
  end if;
  select * into v_acesso from public.catalogo_acessos
  where email = lower(trim(p_email)) and ativo and senha_definida and senha_hash = crypt(p_senha, senha_hash)
  order by updated_at desc limit 1;
  if v_acesso.id is null then
    insert into public.seguranca_tentativas (chave) values (v_chave);
    perform pg_sleep(0.3);
    return null;
  end if;
  delete from public.seguranca_tentativas where chave = v_chave;
  v_token := gen_random_uuid()::text || gen_random_uuid()::text;
  delete from public.catalogo_sessoes where expires_at < now();
  insert into public.catalogo_sessoes (acesso_id, token_hash, expires_at)
  values (v_acesso.id, encode(digest(v_token, 'sha256'), 'hex'), now() + interval '12 hours');
  return jsonb_build_object('token', v_token, 'cliente_id', v_acesso.cliente_id, 'empresa_id', v_acesso.empresa_id);
end;
$function$;
grant execute on function public.catalogo_login(text, text) to anon, authenticated, service_role;

-- 6) cadastros públicos dos apps
create or replace function public.seguranca_limite_cadastro_app() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if public.seguranca_limite_excedido('cadastro_app:' || tg_table_name, 20, interval '1 hour') then
    raise exception 'Muitos cadastros agora. Tente de novo mais tarde.';
  end if;
  insert into public.seguranca_tentativas (chave) values ('cadastro_app:' || tg_table_name);
  return new;
end $f$;
revoke execute on function public.seguranca_limite_cadastro_app() from public, anon, authenticated;
drop trigger if exists seguranca_limite_cadastro on public.frete_freteiros;
create trigger seguranca_limite_cadastro before insert on public.frete_freteiros for each row execute function public.seguranca_limite_cadastro_app();
drop trigger if exists seguranca_limite_cadastro on public.uber_motoristas;
create trigger seguranca_limite_cadastro before insert on public.uber_motoristas for each row execute function public.seguranca_limite_cadastro_app();

-- 7) arquivos: listar só a própria pasta
drop policy if exists "Permitir leitura logos empresa" on storage.objects;
drop policy if exists empresas_logos_select_empresa on storage.objects;
drop policy if exists "Permitir leitura publica de fotos de insumos" on storage.objects;
drop policy if exists caminhoes_fotos_ler on storage.objects;
drop policy if exists locais_midia_ler on storage.objects;
drop policy if exists operacao_fotos_ler on storage.objects;
drop policy if exists rh_fotos_storage_select_public on storage.objects;
create policy arquivos_publicos_listar_empresa on storage.objects for select to authenticated using (
  bucket_id = any (array['empresas-logos','insumos','caminhoes-fotos','locais-midia','operacao-fotos','rh-fotos'])
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and public.eh_membro_empresa(((storage.foldername(name))[1])::uuid));

-- view com dados de contato da equipe também exige a verificação em duas etapas
create or replace view public.rh_funcionarios_lista as
SELECT id, empresa_id, nome, nome AS nome_completo, setor, cargo AS funcao, telefone, email, foto_url, ativo,
  CASE WHEN ativo THEN 'Ativo'::text ELSE 'Inativo'::text END AS status, data_admissao, created_at, updated_at,
  CASE WHEN funcionario_pode(empresa_id, auth.uid(), 'rh.funcionarios.visualizar'::text) THEN cpf ELSE NULL::text END AS cpf,
  CASE WHEN funcionario_pode(empresa_id, auth.uid(), 'rh.funcionarios.visualizar'::text) THEN (dados_rh ->> 'rg'::text) ELSE NULL::text END AS rg,
  CASE WHEN funcionario_pode(empresa_id, auth.uid(), 'rh.funcionarios.visualizar'::text) THEN (NULLIF((dados_rh ->> 'data_nascimento'::text), ''::text))::date ELSE NULL::date END AS data_nascimento,
  (dados_rh ->> 'whatsapp'::text) AS whatsapp,
  CASE WHEN funcionario_pode(empresa_id, auth.uid(), 'rh.funcionarios.visualizar'::text) THEN (dados_rh ->> 'endereco'::text) ELSE NULL::text END AS endereco,
  CASE WHEN funcionario_pode(empresa_id, auth.uid(), 'rh.funcionarios.visualizar'::text) THEN (dados_rh ->> 'observacoes'::text) ELSE NULL::text END AS observacoes
FROM funcionarios_acesso f
WHERE (EXISTS (SELECT 1 FROM usuarios_empresas ue WHERE ue.empresa_id = f.empresa_id AND ue.user_id = auth.uid()))
  AND NOT (EXISTS (SELECT 1 FROM funcionarios_acesso a WHERE a.id = auth.uid() AND NOT a.ativo))
  AND public.seguranca_2fa_ok();
revoke all on public.rh_funcionarios_lista, public.rh_colaboradores, public.colaboradores, public.funcionarios_publico from anon;

commit;
