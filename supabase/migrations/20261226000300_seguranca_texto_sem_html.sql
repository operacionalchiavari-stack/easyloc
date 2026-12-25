-- Revisão de segurança (dez/2026): texto que vem de fora do sistema (conta criada no site, projetos do decorador, link de
-- endereço dos Brindes, apps do Free/Uber/Freteiro, central do parceiro, conversas com a Helena) não pode carregar HTML.
-- O banco troca "<" e ">" por "‹" e "›" ao gravar. Assim um nome como <img onerror=...> nunca vira código numa tela da
-- equipe (XSS guardado), mesmo que alguma tela esqueça de tratar o texto. Nenhum dado existente usava esses caracteres.
begin;
create or replace function public.seguranca_texto_seguro() returns trigger language plpgsql set search_path = public as $f$
declare j text := to_jsonb(new)::text;
begin
  if j ~ '[<>]' then
    new := jsonb_populate_record(new, replace(replace(j, '<', '‹'), '>', '›')::jsonb);
  end if;
  return new;
end $f$;
revoke execute on function public.seguranca_texto_seguro() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['clientes_empresas','projetos','brindes_respostas','free_cadastros','uber_motoristas','frete_freteiros',
    'frete_lancamentos','frete_veiculos','parceiro_avarias','parceiro_cobrancas','parceiro_reservas','parceiro_estoque_mov',
    'parceiro_portal_usuarios','logistica_div_explicacoes','catalogo_assistente_mensagens','free_inscricoes','uber_corridas','catalogo_acessos'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists zz_texto_seguro on public.%I', t);
      execute format('create trigger zz_texto_seguro before insert or update on public.%I for each row execute function public.seguranca_texto_seguro()', t);
    end if;
  end loop;
end $$;
commit;
