-- Site (13/12/2026): o que muda para quem está logado.
-- site_itens_conta(token, categoria): as mesmas peças de site_itens + o valor de locação quando a regra de Parâmetros ›
-- Catálogo deixa o decorador ver o preço E a conta não foi criada pelo próprio site (conta criada no site é "conta comum":
-- não vê preço, monta a lista e pede orçamento). Para liberar o preço a uma conta do site, tire a etiqueta "origem: Site"
-- do cliente no Cadastro de Clientes.
create or replace function public.site_conta_ve_preco(p_token text)
returns boolean language plpgsql stable security definer set search_path to 'public', 'extensions' as $$
declare s jsonb := public.catalogo_validar_sessao(coalesce(p_token,'')); v_cli uuid; v_emp uuid;
begin
  if not coalesce((s->>'valido')::boolean, false) then return false; end if;
  v_cli := (s->>'cliente_id')::uuid; v_emp := (s->>'empresa_id')::uuid;
  if exists (select 1 from clientes_empresas c where c.id = v_cli and c.tags->>'origem' = 'Site') then return false; end if;
  return public.catalogo_parametro_permite(v_emp, 'preco', 'decorador', v_cli);
end $$;
revoke all on function public.site_conta_ve_preco(text) from public;

create or replace function public.site_itens_conta(p_token text, p_categoria text)
returns jsonb language plpgsql stable security definer set search_path to 'public', 'extensions' as $$
declare s jsonb := public.catalogo_validar_sessao(coalesce(p_token,'')); v_emp uuid; v_preco boolean;
begin
  if not coalesce((s->>'valido')::boolean, false) then raise exception 'Sua sessão terminou. Entre de novo.'; end if;
  v_emp := (s->>'empresa_id')::uuid; v_preco := public.site_conta_ve_preco(p_token);
  return jsonb_build_object('ve_preco', v_preco, 'itens', (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id,
        'nome', coalesce(nullif(trim(concat_ws(' ', i.produto_base, i.produto)), ''), i.descricao_total),
        'cor', i.cor, 'material', i.material, 'subcategoria', i.subcategoria,
        'foto', i.foto_url, 'largura', i.largura, 'altura', i.altura, 'profundidade', i.profundidade,
        'valor', case when v_preco then i.valor_locacao end)
      order by i.ordem_exposicao_site nulls last, (coalesce(i.foto_url,'') = ''), i.produto), '[]'::jsonb)
    from itens i
    where i.empresa_id = v_emp and i.ativo and i.exibir_no_site and i.tipo in ('Item','Kit') and i.categoria = p_categoria));
end $$;
revoke all on function public.site_itens_conta(text, text) from public;
grant execute on function public.site_itens_conta(text, text) to anon, authenticated;
