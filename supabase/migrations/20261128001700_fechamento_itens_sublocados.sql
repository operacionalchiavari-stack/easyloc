-- Fechamentos (28/11/2026): cada conta de sublocação traz os itens sublocados daquele pedido com os dois nomes
-- (o nosso e o do fornecedor), a quantidade e o custo, para conferir com a cobrança.
do $$
declare d text; a text := $q$'aberto',coalesce(fp.aberto,fp.valor),'situacao',case when fp.aguardando_fechamento$q$;
begin
  d := pg_get_functiondef('public.fin_parceiro_movimentos(uuid,uuid)'::regprocedure);
  if position(a in d) = 0 then raise exception 'trecho não encontrado'; end if;
  d := replace(d, a, $q$'aberto',coalesce(fp.aberto,fp.valor),'itens_sub',case when fp.origem='sublocacao' then (
        select coalesce(jsonb_agg(jsonb_build_object('nome',t->>'nome','nome_fornecedor',coalesce(nullif(t->>'nome_fornecedor',''),(select i.nome_fornecedor from terceirizacao_itens i where i.id=nullif(t->>'terceirizado_id','')::uuid)),
          'quantidade',(t->>'quantidade')::numeric,'custo',(t->>'custo')::numeric,'foto',t->>'foto') order by t->>'nome'),'[]'::jsonb)
          from jsonb_array_elements(case when jsonb_typeof(p.observacoes->'projeto_comercial'->'dados'->'terceirizados')='array' then p.observacoes->'projeto_comercial'->'dados'->'terceirizados' else '[]'::jsonb end) t
         where nullif(t->>'fornecedor_id','')::uuid = p_fornecedor) end,'situacao',case when fp.aguardando_fechamento$q$);
  execute d;
end $$;
