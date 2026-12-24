-- A coluna personalizacoes.importada_bestloc (marca da importação de pedidos, 18/12) entrou no retrato da personalização
-- guardado em cada ordem: toda ordem já iniciada passou a pedir "O Comercial alterou esta ordem" sem nada ter mudado.
create or replace function public.producao_cadastro_snapshot(p personalizacoes)
 returns jsonb language sql immutable as $function$
 select to_jsonb(p)-array['custo_hora','complexidade','margem','preco_manual_ativo','preco_manual','custo_total','preco_sugerido','dias_antecedencia','importada_bestloc','created_at','updated_at'];
$function$;
-- Ordens presas só por isso (o que ficou pendente é igual ao que já estava): solta a revisão e atualiza o retrato.
update producao_itens i set revisao=false, pendente=null,
  snapshot=jsonb_set(i.snapshot,'{personalizacao}',producao_cadastro_snapshot(pe))
from personalizacoes pe
where pe.id=(i.origem->>'personalizacao_id')::uuid and i.revisao and i.pendente is not null and i.pendente=i.origem
  and (i.snapshot->'personalizacao')-array['importada_bestloc','created_at','updated_at'] = producao_cadastro_snapshot(pe);
select count(*) as n from producao_itens where revisao;
-- Os retratos já guardados perdem as mesmas chaves, senão a próxima sincronização veria todas as ordens como alteradas.
update producao_itens set snapshot=jsonb_set(snapshot,'{personalizacao}',(snapshot->'personalizacao')-array['importada_bestloc','created_at','updated_at'])
where snapshot->'personalizacao' ?| array['importada_bestloc','created_at','updated_at'];
