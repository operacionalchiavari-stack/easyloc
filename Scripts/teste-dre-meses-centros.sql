-- Dá aos lançamentos de teste da DRE o centro de custo mais usado nos lançamentos reais da mesma categoria
-- (só quando a categoria não tem centro padrão). Parte de Scripts/teste-dre-meses.sql.
begin;
set local session_replication_role = replica;
with reais as (
  select categoria_id, centro_custo_id from fin_pagar where observacoes is distinct from 'TESTE-DRE-20261127' and centro_custo_id is not null
  union all
  select categoria_id, centro_custo_id from fin_receber where observacoes is distinct from 'TESTE-DRE-20261127' and centro_custo_id is not null),
mais as (select distinct on (categoria_id) categoria_id, centro_custo_id from reais group by 1, 2 order by categoria_id, count(*) desc)
update fin_pagar g set centro_custo_id = mais.centro_custo_id from mais, fin_categorias c
 where g.observacoes = 'TESTE-DRE-20261127' and g.categoria_id = mais.categoria_id and c.id = g.categoria_id and c.centro_custo_id is null and g.centro_custo_id is null;
commit;
