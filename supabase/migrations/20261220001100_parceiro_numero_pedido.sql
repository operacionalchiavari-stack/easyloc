-- O parceiro passa a identificar cada item pelo número do pedido.
-- Preserva o escopo por fornecedor e os demais filtros do painel.
do $$
declare definition text; updated text;
begin
  select pg_get_functiondef('public.parceiro_painel(text)'::regprocedure) into definition;
  updated:=replace(definition,
    $line$d:=jsonb_set(d,'{pedidos}',(select coalesce(jsonb_agg(x-'numero'),'[]') from jsonb_array_elements(d->'pedidos') x));$line$,
    '-- Mantém o número do pedido já fornecido pelo painel base.');
  if updated=definition then
    raise exception 'Não foi encontrado o filtro de número do pedido no painel do parceiro.';
  end if;
  execute updated;
end $$;
