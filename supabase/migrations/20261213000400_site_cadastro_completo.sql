-- Cadastro do site com os dados que abastecem o Cadastro de Clientes (13/12/2026): tipo de pessoa, CPF/CNPJ (cifrado pelo
-- cofre na Edge Function site-cadastro — a chave não fica no banco), inscrição estadual, endereço do Google, número,
-- complemento, ponto de referência e foto (opcional). Só a Edge Function chama site_cadastrar_completo (service_role);
-- a antiga site_cadastrar deixa de ser pública, senão daria para criar conta sem CPF.
create or replace function public.site_cadastrar_completo(p_dados jsonb)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  v_empresa uuid := public.catalogo_empresa_publica(nullif(p_dados->>'empresa_id','')::uuid);
  v_email text := lower(trim(coalesce(p_dados->>'email','')));
  v_nome text := regexp_replace(trim(coalesce(p_dados->>'nome','')), '\s+', ' ', 'g');
  v_tel text := regexp_replace(coalesce(p_dados->>'telefone',''), '\D', '', 'g');
  v_perfil text := p_dados->>'perfil';
  v_tipo text := case when p_dados->>'tipo_pessoa' = 'PJ' then 'PJ' else 'PF' end;
  v_cliente uuid; v_acesso uuid; v_token text;
begin
  if v_empresa is null then raise exception 'Site indisponível'; end if;
  if v_perfil not in ('decorador','cliente_final') then raise exception 'Escolha se você é decorador(a) ou cliente final'; end if;
  if length(v_nome) < 5 or position(' ' in v_nome) = 0 then raise exception 'Informe o nome completo'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Informe um e-mail válido'; end if;
  if length(v_tel) not between 10 and 11 then raise exception 'Informe o telefone com DDD'; end if;
  if length(coalesce(p_dados->>'senha','')) < 6 then raise exception 'A senha precisa ter pelo menos 6 caracteres'; end if;
  if coalesce(p_dados->>'cpf_cnpj','') not like 'cofre:v1:%' or coalesce(p_dados->>'cpf_cnpj_hash','') = '' then raise exception 'Informe o CPF ou CNPJ'; end if;
  if length(trim(coalesce(p_dados->>'endereco',''))) < 5 then raise exception 'Escolha o endereço na lista do Google'; end if;
  if length(trim(coalesce(p_dados->>'numero',''))) < 1 then raise exception 'Informe o número do endereço'; end if;
  if exists (select 1 from catalogo_acessos a where a.empresa_id = v_empresa and a.email = v_email) then
    raise exception 'Já existe uma conta com este e-mail. Use "Entrar".';
  end if;
  if exists (select 1 from clientes_empresas c where c.empresa_id = v_empresa and c.cpf_cnpj_hash = p_dados->>'cpf_cnpj_hash') then
    raise exception 'Já temos um cadastro com este %. Fale com a nossa equipe para receber o seu acesso.', case v_tipo when 'PJ' then 'CNPJ' else 'CPF' end;
  end if;
  if (select count(*) from clientes_empresas c where c.empresa_id = v_empresa and c.tags->>'origem' = 'Site' and c.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Muitos cadastros agora. Tente de novo em alguns minutos.';
  end if;
  insert into clientes_empresas(empresa_id, tipo_pessoa, nome_razao, cpf_cnpj, cpf_cnpj_hash, cofre_mascaras, inscricao_estadual,
                                email, telefone, endereco, numero_endereco, ponto_referencia, status, tags)
  values (v_empresa, v_tipo, v_nome, p_dados->>'cpf_cnpj', p_dados->>'cpf_cnpj_hash',
          jsonb_build_object('cpf_cnpj', coalesce(p_dados->>'mascara','')),
          case when v_tipo = 'PJ' then nullif(trim(coalesce(p_dados->>'inscricao_estadual','')), '') end,
          v_email, v_tel, trim(p_dados->>'endereco'),
          trim(p_dados->>'numero') || coalesce(' · ' || nullif(trim(coalesce(p_dados->>'complemento','')), ''), ''),
          nullif(trim(coalesce(p_dados->>'ponto_referencia','')), ''), 'Ativo',
          jsonb_build_object('origem', 'Site', 'perfil', case v_perfil when 'decorador' then 'Decorador(a)' else 'Cliente final' end))
  returning id into v_cliente;
  insert into catalogo_acessos(empresa_id, cliente_id, email, senha_hash, ativo, senha_definida)
  values (v_empresa, v_cliente, v_email, crypt(p_dados->>'senha', gen_salt('bf')), true, true) returning id into v_acesso;
  v_token := gen_random_uuid()::text || gen_random_uuid()::text;
  insert into catalogo_sessoes(acesso_id, token_hash, expires_at) values (v_acesso, encode(digest(v_token,'sha256'),'hex'), now() + interval '12 hours');
  return jsonb_build_object('token', v_token, 'cliente_id', v_cliente, 'empresa_id', v_empresa, 'nome', v_nome);
end $$;
revoke all on function public.site_cadastrar_completo(jsonb) from public, anon, authenticated;
grant execute on function public.site_cadastrar_completo(jsonb) to service_role;
revoke execute on function public.site_cadastrar(uuid, text, text, text, text, text) from public, anon, authenticated;
