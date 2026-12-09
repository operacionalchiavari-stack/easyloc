-- Simulação de sublocações em novembro/2026 para ver o Fechamento (28/11/2026). Marca: "simulacao":"TESTE-SUBLOC-20261128"
-- em cada item sublocado. Acrescenta itens das 3 empresas de teste de Sublocações aos pedidos de demonstração 7 a 14
-- (eventos de 07/11 a 22/11), liga o fechamento mensal das 3 empresas e gera as contas a pagar de cada pedido
-- (fin_sublocacoes_sincronizar), que caem em Financeiro › Fechamentos, período de novembro.
-- Apagar: npx supabase db query --linked -f Scripts/remover-teste-sublocacoes-fechamento.sql
begin;
-- nome de cada item no fornecedor (ligado ao nosso nome)
update terceirizacao_itens t set nome_fornecedor = v.nf from (values
  ('ec62fb11-604a-4514-9dce-007a07b7da36'::uuid,'Cadeira Tiffany Gold c/ almofada'),('afbfda8c-1e3e-460c-90f5-2744098ba30d','Cadeira X-Back Tabaco'),
  ('a3e7deb1-667c-4c66-bb23-0ccea5218b22','Banqueta Bistrô Alta Preta'),('23402350-d003-434a-8836-f8b6c6690c90','Mesa Redonda 160cm Pinus'),
  ('e6901c7d-8ea9-4f68-858e-8612f5b8bc13','Sofá Lounge Rosé 2,10m'),('14211019-b099-4a6e-961c-2a2e2eddb022','Poltrona Bowl Off'),
  ('9ac7bea3-2ddf-4ea0-b167-db75a0f6a957','Mesa Centro Travertino Romano'),('2c9a13dc-3684-406a-bf71-2ff81793397b','Aparador Espelho Champ.'),
  ('daa351ee-b425-4f6b-80c9-71b721d7b1a5','Tenda Piramidal 5x5 Branca'),('2de7a665-f471-4b79-8d5a-c1c6e9e2ea91','Tenda Cristal 10x10 Transparente'),
  ('629924dc-b6c0-462a-848b-0d0819f64c31','Tablado Madeira m2')) v(id, nf)
where t.id = v.id and t.nome_fornecedor is null;
update fornecedores set fechamento_mensal = true, fechamento_periodo = 'mensal', fechamento_dia = null where observacoes = 'TESTE-TERCEIRIZACOES';

set local session_replication_role = replica; -- sem histórico, avisos e sincronizações do pedido nesta mudança
with plano(numero, item_id, qtd) as (values
  ('7','ec62fb11-604a-4514-9dce-007a07b7da36'::uuid,120),('7','23402350-d003-434a-8836-f8b6c6690c90',12),('7','e6901c7d-8ea9-4f68-858e-8612f5b8bc13',2),
  ('8','14211019-b099-4a6e-961c-2a2e2eddb022',4),('8','9ac7bea3-2ddf-4ea0-b167-db75a0f6a957',2),('8','a3e7deb1-667c-4c66-bb23-0ccea5218b22',20),
  ('9','daa351ee-b425-4f6b-80c9-71b721d7b1a5',2),
  ('10','afbfda8c-1e3e-460c-90f5-2744098ba30d',80),('10','2c9a13dc-3684-406a-bf71-2ff81793397b',1),
  ('11','ec62fb11-604a-4514-9dce-007a07b7da36',200),
  ('12','e6901c7d-8ea9-4f68-858e-8612f5b8bc13',1),('12','14211019-b099-4a6e-961c-2a2e2eddb022',2),
  ('13','2de7a665-f471-4b79-8d5a-c1c6e9e2ea91',1),('13','629924dc-b6c0-462a-848b-0d0819f64c31',50),
  ('14','23402350-d003-434a-8836-f8b6c6690c90',15),('14','afbfda8c-1e3e-460c-90f5-2744098ba30d',150)),
novos as (
  select p.id, jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'terceirizado_id', i.id, 'nome', i.produto, 'nome_fornecedor', i.nome_fornecedor,
           'foto', coalesce(i.foto_url,''), 'codigo', coalesce(i.codigo,''), 'fornecedor_id', i.fornecedor_id, 'fornecedor_nome', coalesce(nullif(f.nome_fantasia,''), f.nome_razao_social),
           'ambiente_id', p.observacoes->'projeto_comercial'->'dados'->'ambientes'->0->>'id', 'quantidade', pl.qtd, 'valor', i.valor_locacao, 'custo', i.custo,
           'valor_reposicao', i.valor_reposicao, 'simulacao', 'TESTE-SUBLOC-20261128')) itens
    from plano pl join separacoes_pedidos p on p.numero_pedido = pl.numero and p.empresa_id = 'bb1260f0-99cd-4d17-ab9b-23c299b4c50b'
    join terceirizacao_itens i on i.id = pl.item_id join fornecedores f on f.id = i.fornecedor_id
   group by p.id)
update separacoes_pedidos p set observacoes = jsonb_set(p.observacoes, '{projeto_comercial,dados,terceirizados}',
         coalesce(p.observacoes->'projeto_comercial'->'dados'->'terceirizados','[]'::jsonb) || n.itens)
  from novos n where p.id = n.id;
set local session_replication_role = origin;
select public.fin_sublocacoes_sincronizar('bb1260f0-99cd-4d17-ab9b-23c299b4c50b') contas_criadas;
commit;
