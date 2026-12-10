-- Brindes (10/12/2026): brindes_link_enviar devolve o id da resposta gravada; o link só mostra "Recebemos" com esse id.
create or replace function public.brindes_link_enviar(p_slug text, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c brindes_campanhas; tel text := regexp_replace(coalesce(p_dados->>'telefone',''),'\D','','g'); n int; rid uuid;
 mail text := lower(btrim(coalesce(p_dados->>'email','')));
 cpf text := regexp_replace(coalesce(p_dados->>'cpf',''),'\D','','g');
 f text := nullif(btrim(coalesce(p_dados->>'nome','')),'');
begin
 select * into c from brindes_campanhas where (link_slug = p_slug or link_curto = lower(btrim(p_slug)));
 if c.id is null then return jsonb_build_object('erro','Link não encontrado.'); end if;
 if not c.link_ativo or c.encerrada or (c.link_prazo is not null and c.link_prazo < (now() at time zone 'America/Sao_Paulo')::date) then
  return jsonb_build_object('erro','Este link não está mais recebendo respostas.'); end if;
 if f is null or length(f) < 5 or position(' ' in f) = 0 then return jsonb_build_object('erro','Escreva o seu nome completo.'); end if;
 if length(cpf) <> 11 or not public.free_cpf_valido(cpf) then return jsonb_build_object('erro','CPF inválido. Confira os números.'); end if;
 if length(tel) < 10 or length(tel) > 13 then return jsonb_build_object('erro','Informe um telefone com DDD.'); end if;
 if mail !~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' or length(mail) > 160 then return jsonb_build_object('erro','Informe um e-mail válido.'); end if;
 if length(btrim(coalesce(p_dados->>'endereco',''))) < 5 then return jsonb_build_object('erro','Escolha o endereço na lista de sugestões.'); end if;
 if length(btrim(coalesce(p_dados->>'complemento',''))) < 1 then return jsonb_build_object('erro','Informe o complemento (apto, bloco, casa).'); end if;
 if length(btrim(coalesce(p_dados->>'referencia',''))) < 3 then return jsonb_build_object('erro','Conte um ponto de referência perto do endereço.'); end if;
 if length(btrim(coalesce(p_dados->>'ausencia',''))) < 2 then return jsonb_build_object('erro','Diga para quem podemos entregar na sua ausência.'); end if;
 select count(*) into n from brindes_respostas where campanha_id = c.id and regexp_replace(telefone,'\D','','g') = tel and created_at > now() - interval '1 hour';
 if n >= 5 then return jsonb_build_object('erro','Recebemos várias respostas deste telefone. Tente de novo mais tarde.'); end if;
 select count(*) into n from brindes_respostas where campanha_id = c.id and created_at > now() - interval '1 minute';
 if n >= 30 then return jsonb_build_object('erro','Muitas respostas ao mesmo tempo. Tente de novo em um minuto.'); end if;
 insert into brindes_respostas(empresa_id,campanha_id,cpf,email,nome,empresa_nome,telefone,endereco,numero,complemento,bairro,cidade,uf,cep,lat,lng,place_id,referencia,ausencia,observacoes)
 values(c.empresa_id,c.id,cpf,mail,left(f,160),left(nullif(btrim(p_dados->>'empresa_nome'),''),160),tel,left(btrim(p_dados->>'endereco'),300),
  left(nullif(btrim(p_dados->>'numero'),''),30),left(nullif(btrim(p_dados->>'complemento'),''),120),left(nullif(btrim(p_dados->>'bairro'),''),120),
  left(nullif(btrim(p_dados->>'cidade'),''),120),left(nullif(btrim(p_dados->>'uf'),''),2),left(nullif(btrim(p_dados->>'cep'),''),12),
  nullif(p_dados->>'lat','')::double precision, nullif(p_dados->>'lng','')::double precision, left(nullif(p_dados->>'place_id',''),300),
  left(nullif(btrim(p_dados->>'referencia'),''),300), left(btrim(p_dados->>'ausencia'),300), left(nullif(btrim(p_dados->>'observacoes'),''),1000))
 returning id into rid;
 if rid is null then return jsonb_build_object('erro','Não foi possível gravar agora. Tente de novo em instantes.'); end if;
 return jsonb_build_object('ok', true, 'id', rid);
end $$;
