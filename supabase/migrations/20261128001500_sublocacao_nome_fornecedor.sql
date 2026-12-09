-- Sublocações (28/11/2026): dois nomes ligados em cada item — o nosso (produto, aparece no pedido do cliente) e
-- o do fornecedor (como ele chama e cobra o item; ajuda a conferir a cobrança no Fechamento).
alter table public.terceirizacao_itens add column if not exists nome_fornecedor text;
