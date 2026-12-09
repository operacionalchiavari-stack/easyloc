-- Equipe e veículos do evento (dez/2026): o cliente pede ao Comercial as placas dos caminhões e quem vai trabalhar na
-- montagem; o Comercial gera um documento (visual do pedido, com fotos) a partir da escala do Painel Logístico.
-- Sempre lido da escala no momento: mudou na Logística, o próximo documento já sai certo.

create or replace function public.pedido_equipe_evento(p_empresa uuid, p_pedido uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p separacoes_pedidos; r jsonb;
begin
  if auth.uid() is null or not eh_membro_empresa(p_empresa)
     or not (operacao_pode(p_empresa, 'comercial.pedidos.visualizar') or operacao_pode(p_empresa, 'logistica.planejamento.visualizar')) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into p from separacoes_pedidos where id = p_pedido and empresa_id = p_empresa;
  if p.id is null then raise exception 'Pedido não encontrado'; end if;

  select jsonb_build_object(
    'pedido', jsonb_build_object(
      'id', p.id, 'numero', p.numero_pedido, 'cliente_nome', p.cliente_nome, 'tipo_evento', p.tipo_evento,
      'status', p.status_comercial, 'local_nome', p.local_nome,
      'endereco', (select trim(both ', ' from coalesce(l.endereco, '') || case when nullif(l.numero_endereco, '') is not null and position(l.numero_endereco in coalesce(l.endereco, '')) = 0 then ', ' || l.numero_endereco else '' end)
                     from locais_empresas l where l.id = p.local_id),
      'data_evento', p.data_evento, 'data_evento_fim', p.data_evento_fim,
      'data_entrega', p.data_entrega, 'horario_entrega', p.observacoes->>'horario_entrega',
      'data_coleta', p.data_coleta, 'horario_coleta', p.observacoes->>'horario_coleta',
      'cliente_foto', (select c.catalogo_logo_url from clientes_empresas c where c.empresa_id = p.empresa_id
                         and (c.id = p.cliente_id or (p.cliente_id is null and lower(trim(c.nome_razao)) = lower(trim(p.cliente_nome)))) limit 1)),
    'etapas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.id, 'tipo', e.tipo, 'nome', e.nome, 'data', e.data, 'hora', to_char(e.hora, 'HH24:MI'), 'servico', e.servico_ref is not null,
        'pessoas', coalesce((select jsonb_agg(jsonb_build_object(
            'nome', coalesce(f.nome, fr.nome, ep.nome), 'papel', ep.papel,
            'funcao', case when ep.free_id is not null then 'Freelancer' else coalesce(nullif(f.cargo, ''), nullif(f.setor, ''), 'Equipe') end,
            'funcionario_id', ep.funcionario_id, 'free', ep.free_id is not null,
            'foto_path', case when ep.free_id is null then f.foto_url end,
            'foto_url', case when ep.free_id is not null then fr.foto_url end)
            order by (ep.papel = 'responsavel') desc, ep.ordem, ep.nome)
          from operacao_etapa_pessoas ep
          left join funcionarios_acesso f on f.id = ep.funcionario_id
          left join free_cadastros fr on fr.id = ep.free_id
          where ep.etapa_id = e.id), '[]'::jsonb),
        'caminhoes', coalesce((select jsonb_agg(jsonb_build_object(
            'codigo', k.codigo, 'placa', k.placa, 'modelo', k.modelo, 'foto_url', k.foto_url,
            'terceirizado', coalesce(k.tipo, '') = 'terceirizado' or k.freteiro_id is not null or k.fornecedor_id is not null,
            'empresa', coalesce(nullif(k.empresa_nome, ''), (select fo.nome_fantasia from fornecedores fo where fo.id = k.fornecedor_id)))
            order by k.codigo)
          from operacao_etapa_caminhoes ec join caminhoes k on k.id = ec.caminhao_id
          where ec.etapa_id = e.id), '[]'::jsonb))
        order by e.data, e.hora nulls last)
      from operacao_etapas e
      where e.empresa_id = p_empresa and e.pedido_id = p.id
        and e.tipo in ('carregamento', 'montagem', 'desmontagem', 'descarregamento', 'outra')), '[]'::jsonb)
  ) into r;
  return r;
end $$;

revoke all on function public.pedido_equipe_evento(uuid, uuid) from public, anon;
grant execute on function public.pedido_equipe_evento(uuid, uuid) to authenticated;

-- Foto do funcionário (bucket privado funcionarios-fotos) para quem gera o documento no Comercial:
-- só de quem está escalado em alguma etapa de pedido.
create or replace function public.comercial_foto_equipe_acesso(p_nome text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from funcionarios_acesso f
     where f.foto_url = p_nome and public.eh_membro_empresa(f.empresa_id)
       and public.funcionario_pode(f.empresa_id, auth.uid(), 'comercial.pedidos.visualizar')
       and exists (select 1 from operacao_etapa_pessoas ep where ep.funcionario_id = f.id));
$$;
drop policy if exists funcionarios_fotos_comercial on storage.objects;
create policy funcionarios_fotos_comercial on storage.objects for select to authenticated
  using (bucket_id = 'funcionarios-fotos' and public.comercial_foto_equipe_acesso(name));

notify pgrst, 'reload schema';
