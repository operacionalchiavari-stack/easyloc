-- Remove os 3 CNPJs de teste (as contas continuam, só deixam de estar ligadas a um CNPJ; pedidos presos a eles são soltos)
delete from fin_cnpjs where observacoes = 'TESTE-CNPJS-20261128';
