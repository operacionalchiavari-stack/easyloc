# Recebimento por CNPJ (prioridade e meta mensal) — EM ESPERA

Combinado com o usuário em 25/11/2026. **Nada foi feito no código.** Em espera até ele falar com o contador
(dúvida: um mesmo pedido pode ter pagamentos em dois CNPJs? Em nome de quem saem contrato e nota fiscal?).

## O que foi pedido
- Acabar com a divisão Locação / Frete / Montagem no financeiro. Frete e montagem continuam aparecendo no pedido,
  mas as parcelas (Financeiro e pagamentos do pedido), Contas a receber e Contas a pagar ficam com o valor total
  unificado. Link do cliente passa a mostrar "Pagamento 1 de 3". Converter também os pedidos que já existem
  (parcelas pagas ficam como estão, sem rótulo de divisão; em aberto com o mesmo vencimento são somadas) e montar
  uma simulação com parcelas para ver o painel.
- Aba nova no Financeiro para os CNPJs: razão social, CNPJ, contas ligadas (por ora uma conta por CNPJ),
  prioridade, mínimo e máximo mensal de ENTRADA e de SAÍDA (valores passados pelo contador) e um painel
  (recebido/pago no mês × mínimo × máximo, qual CNPJ está recebendo agora). Criar e editar contas sai de
  "Bancos e cartões", que fica só para conciliação. Cartões de crédito não entram (são saída).
- Meta = o que foi RECEBIDO no mês (data em que o dinheiro entrou), recomeça do zero todo mês.
- A conta é escolhida só na hora em que o cliente gera o QR (PIX) ou paga com cartão pelo link. Não há boleto
  nem transferência. Ordem: primeiro enche o MÍNIMO de cada CNPJ na prioridade (1, 2, 3...), depois volta ao
  primeiro e enche até os MÁXIMOS. Com todos cheios, vai para o último mesmo passando do teto (provisório).
  O pagamento vai inteiro para um CNPJ; se não cabe no máximo, vai para o próximo (um valor menor depois pode
  voltar ao primeiro). QR em aberto reserva o valor no CNPJ enquanto vale; expirou, volta.
- Saída: mesma lógica de mínimo e máximo; no dia do pagamento o sistema indica de qual CNPJ pagar.
- Cartão: o usuário não soube dizer se conta o bruto ou o líquido. Proposta: valor bruto, no mês do pagamento.
- DRE continua separando locação, frete e montagem (pela proporção do pedido).

## Alternativa levantada (para decidir com o contador)
- Opção A: um CNPJ por pedido inteiro, escolhido quando o pedido é fechado, pela mesma prioridade e metas.
  Contrato e nota saem no nome desse CNPJ. Mais simples e mais segura.
- Opção B: CNPJ escolhido a cada pagamento (o desenho acima). Cada CNPJ emite nota da parte que recebeu e o
  contrato precisa estar em nome dos CNPJs envolvidos.
- Nas duas: relatório "Notas a emitir" por CNPJ e mês (cliente, CPF/CNPJ do cliente final, pedido, data, valor,
  locação ou serviço), com exportação para Excel.

## Perguntas para o contador
1. Um mesmo pedido pode ter pagamentos recebidos por dois CNPJs? Se sim, em nome de quem sai o contrato?
2. Algum CNPJ só pode receber locação e outro só frete e montagem (serviço com ISS)?
3. Mínimo e máximo valem por recebimento (caixa) ou por nota emitida?

## Respostas do usuário (28/11/2026)
- Pedido sem parcelamento mostra só "Pagamento" (sem "1 de 1"); "Pagamento 1 de 3" só quando há parcelas.
- **O pedido fica preso ao CNPJ do primeiro pagamento**: a primeira parcela paga escolhe o CNPJ (pela prioridade
  e metas) e todas as parcelas seguintes do mesmo pedido vão para ele. Ou seja, nem A nem B: o CNPJ é do pedido,
  escolhido no primeiro pagamento.
- Não há separação entre CNPJs por tipo (locação, frete ou montagem); o que importa é bater os valores nas contas.
- Mínimo e máximo valem pelo que entrou no caixa (data do recebimento).

## Regras como parâmetros Sim/Não (pedido do usuário, 28/11/2026)
O usuário não soube responder o que fazer em cada caso: as regras abertas viram parâmetros com Sim/Não
dentro da própria aba de CNPJs do Financeiro, para quem cuida do financeiro escolher. Proposta:
1. Escolher o CNPJ olhando o valor do pedido inteiro (conferindo mês a mês o vencimento de cada parcela)?
   Não = olha só a parcela que está sendo paga.
2. Parcela seguinte que passaria do máximo do CNPJ do pedido vai para ele mesmo assim (com aviso no painel)?
   Não = essa parcela vai para o próximo CNPJ com espaço.
3. Escolher o CNPJ quando o pedido vira Reservado (contrato já sai no nome dele)? Não = no primeiro pagamento.
4. Com todos os CNPJs no máximo, mandar para o último da prioridade? Não = para o que passou menos do máximo.
5. Cartão conta o valor bruto (Não = líquido, sem a taxa)?

## Etapa 1 FEITA (28/11/2026): aba CNPJs
Ver o resumo no CLAUDE.md ("Financeiro › aba CNPJs"). As regras Sim/Não já ficam gravadas, mas só passam a valer
nas etapas 3 (link de pagamento) e 4 (saída). Próximas: 2) fim da divisão Locação/Frete/Montagem; 3) link de
pagamento escolhendo o CNPJ e prendendo o pedido nele; 4) saída indicando o CNPJ no Contas a pagar.

## Etapa 2 FEITA (28/11/2026): fim da divisão Locação / Frete / Montagem no financeiro
Ver CLAUDE.md ("Financeiro sem a divisão Locação / Frete / Montagem"). Próximas: 3) link de pagamento escolhendo o CNPJ
e prendendo o pedido nele (as contas a receber do pedido hoje vão todas para a conta de Locação de "Para onde vai o
dinheiro do pedido", que sai na etapa 3); 4) saída indicando o CNPJ no Contas a pagar.

## Etapa 3 FEITA (28/11/2026): link escolhe o CNPJ e prende o pedido. Ver CLAUDE.md. Falta: etapa 4 (saída indica o
CNPJ no Contas a pagar); contrato com o CNPJ do pedido; botão de PIX dentro da tela do pedido ainda usa a conexão "Geral".
Etapa 4 (saída indicando o CNPJ no Contas a pagar) ADIADA pelo usuário em 28/11/2026: "sobre pagamento a gente analisa depois".
