-- Dados de teste para ver a DRE mês a mês preenchida (27/11/2026). Marca: documento 'TESTE-DRE'.
-- 12 meses (dez/2025 a nov/2026) de receitas (locação, frete, montagem) e despesas por categoria, com competência no
-- mês e recebimentos/pagamentos (fin_baixas) para a DRE de caixa. Não cria movimentos de conta: os saldos dos bancos
-- não mudam. Gatilhos desligados durante a carga (sem notificações nem histórico).
-- Apagar: npx supabase db query --linked -f Scripts/remover-teste-dre-meses.sql
begin;
set local session_replication_role = replica;
do $$
declare
  emp uuid := (select empresa_id from separacoes_pedidos group by 1 order by count(*) desc limit 1);
  hoje date := current_date;
  m int; ini date; fat numeric; sazo numeric; rid uuid; v numeric; d1 date; d2 date; cat uuid; ch text; pct numeric;
  despesas jsonb := '[
    ["bv_decoradores",0.030,0],["fretes",0.040,0],["equipe_free",0.035,0],["uber",0.006,0],["manutencao",0.020,0],
    ["almoxarifado",0.045,0],["impostos",0.062,0],["folha",0,21800],["aluguel",0,10300],["marketing",0.012,0],
    ["outras_despesas",0.004,0],["tarifas",0.006,600]]';
  x jsonb;
  cta uuid;
begin
  cta := (select id from fin_contas where empresa_id = emp and ativo order by created_at limit 1);
  for m in 0..11 loop
    ini := date_trunc('month', date '2025-12-01' + make_interval(months => m))::date;
    -- sazonalidade de eventos: forte em dez, mai-jun e set-nov; fraca em fev-mar
    sazo := (array[1.25,0.85,0.62,0.70,0.95,1.10,1.18,0.92,0.88,1.05,1.15,1.20])[m + 1];
    fat := round(78000 * sazo * (1 + 0.04 * sin(m * 1.7)::numeric), 2);
    -- receitas: locação 88%, frete 4%, montagem 8%; 65% recebe no mês, 35% no mês seguinte (se já passou)
    foreach ch in array array['locacao','frete','montagem'] loop
      pct := case ch when 'locacao' then 0.88 when 'frete' then 0.04 else 0.08 end;
      v := round(fat * pct, 2);
      cat := (select id from fin_categorias where empresa_id = emp and chave = ch limit 1);
      d1 := least(ini + 9, hoje); d2 := (ini + interval '1 month' + interval '7 day')::date;
      insert into fin_receber (empresa_id, origem, componente, cliente_nome, documento, descricao, emissao, competencia, vencimento, valor, recebido, categoria_id, status, observacoes)
      values (emp, 'manual', ch, 'Teste DRE', 'TESTE-DRE', 'Teste DRE · ' || ch, ini, ini + 14, ini + 14, v,
              case when d2 <= hoje then v else round(v * 0.65, 2) end, cat,
              case when d2 <= hoje then 'recebido' else 'parcial' end, 'TESTE-DRE-20261127')
      returning id into rid;
      insert into fin_baixas (empresa_id, tipo, receber_id, data, valor, liquido, conta_id, forma, origem, observacoes)
      values (emp, 'receber', rid, d1, round(v * 0.65, 2), round(v * 0.65, 2), cta, 'pix', 'manual', 'TESTE-DRE-20261127');
      if d2 <= hoje then
        insert into fin_baixas (empresa_id, tipo, receber_id, data, valor, liquido, conta_id, forma, origem, observacoes)
        values (emp, 'receber', rid, d2, v - round(v * 0.65, 2), v - round(v * 0.65, 2), cta, 'pix', 'manual', 'TESTE-DRE-20261127');
      end if;
    end loop;
    -- despesas: % da receita do mês (com variação) + parte fixa; pagas no mês (dia 20, ou hoje se ainda não chegou)
    for x in select * from jsonb_array_elements(despesas) loop
      ch := x->>0;
      v := round(fat * (x->>1)::numeric * (1 + 0.18 * sin(m * 2.3 + length(ch))::numeric) + (x->>2)::numeric * (1 + 0.01 * m), 2);
      if ch = 'manutencao' and m = 6 then v := v * 2.6; end if;   -- conserto grande em jun/26
      if ch = 'marketing' and m = 9 then v := v * 3.2; end if;    -- campanha em set/26
      if ch = 'almoxarifado' and m = 11 then v := v * 1.7; end if; -- compra grande em nov/26
      continue when v <= 0;
      cat := (select id from fin_categorias where empresa_id = emp and chave = ch limit 1);
      continue when cat is null;
      d1 := least(ini + 19, hoje);
      insert into fin_pagar (empresa_id, origem, fornecedor_nome, documento, descricao, emissao, competencia, vencimento, valor, pago, categoria_id, status, observacoes)
      values (emp, 'manual', 'Teste DRE', 'TESTE-DRE', 'Teste DRE · ' || ch, ini, ini + 19, ini + 19, v, v, cat, 'pago', 'TESTE-DRE-20261127')
      returning id into rid;
      insert into fin_baixas (empresa_id, tipo, pagar_id, data, valor, liquido, conta_id, forma, origem, observacoes)
      values (emp, 'pagar', rid, d1, v, v, cta, 'pix', 'manual', 'TESTE-DRE-20261127');
    end loop;
  end loop;
end $$;
commit;
-- depois desta carga, rode também Scripts/teste-dre-meses-centros.sql
