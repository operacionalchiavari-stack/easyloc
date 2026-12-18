# Reservas e concorrência

Uma consulta de disponibilidade não segura estoque. Orçamentos e projetos
enviados pelo site continuam sendo solicitações. A confirmação só pode ser
comunicada depois que o banco concluir uma pré-reserva ou reserva com sucesso.
Não foram introduzidas reservas temporárias ao selecionar uma peça.

A migração `20261216000500_reserva_concorrencia_obrigatoria.sql` reforça o
salvamento existente:

- A trava de transação por empresa entra antes da gravação das reservas.
  Tentativas concorrentes esperam a transação anterior concluir ou desfazer.
- O salvamento oficial verifica saldo mesmo sem alteração da lista de itens,
  cobrindo mudanças só de datas ou da situação comercial.
- Gatilhos obrigatórios em `separacoes_pedidos` e `separacoes_itens` conferem
  o estado final no término da transação. Eles também cobrem gravações diretas
  e não são desativados pela flag interna `app.pedido_salvar`.
- A verificação usa o cálculo compartilhado de período, margens, componentes
  de kits, sublocação, manutenção, reservas e bloqueios. O próprio pedido é
  excluído dos outros pedidos na comparação.
- Uma falha desfaz toda a gravação; o cliente recebe erro e não deve apresentar
  uma reserva concluída. Transações com isolamento diferente de READ COMMITTED
  são rejeitadas nesses caminhos, evitando validar uma fotografia anterior à
  espera da trava.
- Atualizações de campos sem efeito sobre a reserva, como observações e
  quantidade separada, não disparam a nova conferência final.

Isso impede confirmar demanda concorrente acima do saldo. Não substitui a
conferência física nem transforma uma solicitação do site em reserva.

## Verificação

No PowerShell:

```powershell
$env:RESERVA_TEST_POSTGRES='1'
node --test tests/reserva-concorrencia-postgres.test.cjs
```

O teste usa três conexões independentes ao PostgreSQL vinculado e um schema
isolado, removido ao terminar, sem copiar dados nem criar pedidos nas empresas.
Verifica espera real da trava, uma vencedora para uma peça, duas vencedoras
para duas peças, alteração só de datas, gravação direta, aumento de quantidade,
kit disputando um componente avulso, conversão de orçamento em pré-reserva,
rollback, isolamento e cancelamento. Sem a variável, o teste fica explicitamente
marcado como ignorado, pois PGlite não comprova concorrência entre sessões.
