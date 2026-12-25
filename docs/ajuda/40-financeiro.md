---
grupo: Financeiro
rotulo: Financeiro
tela: Financeiro/financeiro,Financeiro/painel-cfo
---
# Financeiro

## Sobre este módulo

O **Financeiro** concentra o dinheiro da empresa: o que vai entrar (contas a receber dos pedidos), o que vai sair (contas a pagar de compras, fretes, freelancers, BV, contas fixas), os extratos dos bancos e cartões, o resultado (DRE) e o lucro de cada evento.

Onde fica: menu **Financeiro**. As abas ficam no topo, ao lado do título:

| Aba | Para que serve |
|---|---|
| **Fluxo de caixa** | Calendário com entradas, saídas e saldo previsto de cada dia; Agenda do dia. |
| **Previstos** | Pagamentos de pedidos ainda em pré-reserva ou orçamento (podem entrar, mas não são certos). |
| **A receber** / **Recebidos** | Parcelas dos pedidos em aberto / já recebidas. |
| **A pagar** / **Pagos** | Contas a pagar em aberto / já pagas. |
| **Fechamentos** | Conferência dos parceiros que cobram por período (fretes, Uber, sublocação, compras). |
| **Decoradores** | Conta corrente de cada decorador: BV, créditos e débitos. |
| **Lucro por evento** | Receita, custos e sobra de cada pedido. |
| **Ponto de equilíbrio** | Quanto é preciso faturar no mês para pagar os custos fixos. |
| **Posição final** | Fechamento financeiro de cada pedido depois do evento (avarias, créditos, BV). |
| **Conciliações** | Extratos dos bancos e faturas de cartão; caixa físico; gateways de pagamento. |
| **CNPJs** | Em qual CNPJ cada pedido recebe, com limites mínimos e máximos por mês. |
| **DRE** | Resultado de caixa e por competência, mês a mês e por centro de custo; plano de contas. |
| **Clara** | Assistente de IA, diretora financeira: responde perguntas e gera relatórios. |

> **Atenção:** as contas a receber nascem sozinhas do pedido. Quando o pedido vira **Reservado**, cada pagamento combinado no pedido vira uma conta a receber. Para mudar valor ou parcelas, mude no pedido (etapa Financeiro e pagamentos), não aqui.

> **Dica:** a bolinha vermelha em cada aba mostra o que precisa de atenção (contas vencidas, divergências, pedidos aguardando).

### 1. Ler o fluxo de caixa

> **Para que serve:** saber quanto entra e sai em cada dia e se o saldo vai ficar negativo.
> **Quem faz:** o Financeiro.
> **Antes de começar:** as contas bancárias precisam estar cadastradas (Conciliações → Configurar contas).

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Financeiro.** A primeira aba é o **Fluxo de caixa**: um calendário do mês. Cada dia mostra **E** (entradas), **S** (saídas) e o **Saldo** previsto no fim do dia. | ![](img/financeiro/tela.jpg) |
| 2 | **Cores do dia:** verde = saldo positivo; amarelo = no saldo mínimo das contas ou abaixo; vermelho = saldo negativo. Use as setas ‹ › para trocar de mês e **Hoje** para voltar. | — |
| 3 | **Real ou Previsto:** **Real** conta só as contas lançadas (a receber e a pagar) e a previsão das contas fixas. **Previsto** (quadro amarelo) soma também o que pode entrar de pré-reservas e orçamentos. | — |
| 4 | **Resumo e Gráfico** mostram 12 meses em tabela ou em barras (entradas × saídas e o saldo no fim de cada mês). Clicando em Real ou Previsto você volta ao calendário. | — |
| 5 | **Agenda do dia** (à direita): clique num dia para ver as abas **Entradas**, **Saídas** e **Histórico** daquele dia. Hoje também mostra as vencidas. | — |

> **Resultado esperado:** você enxerga os dias de saldo apertado com antecedência.

### 2. Trocar a data de um recebimento ou pagamento

> **Para que serve:** registrar a nova data combinada sem perder o vencimento original.
> **Quem faz:** o Financeiro (o Comercial pode pedir a troca pela tela de Contas a receber dele).

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | Na **Agenda do dia**, clique em **Alterar data** na conta. | — |
| 2 | Escolha a nova data e escreva o **motivo** (obrigatório). | — |
| 3 | A conta passa para o novo dia no calendário. O vencimento original continua guardado e a troca aparece na aba **Histórico** do dia (quem mudou, quando e por quê). | — |
| 4 | **Pedido do Comercial:** quando o Comercial pede uma troca maior do que o permitido, aparece no topo da Agenda o quadro **Troca de data pedida pelo Comercial** e a bolinha amarela "⇄". Clique em **Aprovar** ou **Recusar**. | — |

> **Atenção:** o limite de dias que o Comercial pode trocar sozinho fica em Parâmetros → Comercial → "Alterar data de recebimento".

### 3. Acompanhar as contas a receber

> **Para que serve:** ver o que cada pedido ainda deve e cobrar o que venceu.
> **Quem faz:** o Financeiro.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra A receber.** As parcelas aparecem agrupadas por pedido: número, cliente com foto, situação, total e a barra do quanto já foi pago. | ![](img/financeiro/aba-a-receber.jpg) |
| 2 | **Pesquise** por cliente, pedido ou descrição. Filtre por situação, conta, e pelos atalhos **Vencidos** e **Próximos 7 dias**. | — |
| 3 | **Ordenar por** muda a ordem (vencimento, valor, cliente…). O ícone ao lado de "+ Novo recebimento" troca para a visão **por data** (uma linha por parcela, em ordem de vencimento). | — |
| 4 | **Bolinha ao lado da data:** vermelha = vencida ou vencendo em até 3 dias; amarela = vence em 4 a 7 dias. Passe o mouse para ver quantos dias. | — |
| 5 | **Falta no pedido:** quanto falta para quitar o pedido inteiro (passe o mouse para ver o % pago e quanto fica depois desta parcela). | — |
| 6 | **Clique na linha** para abrir os detalhes da conta: de onde vem, quem gerou e quando, informações e recebimentos. | — |
| 7 | **Recebidos** mostra a mesma lista, só com o que já foi recebido. | ![](img/financeiro/aba-recebidos.jpg) |

> **Atenção:** o recebimento é registrado pela **conciliação bancária** (ou pelo PIX do link de pagamento, que dá baixa sozinho). O botão "Recebido" na linha só existe se a baixa manual estiver ligada em Parâmetros → Financeiro.

> **Dica:** o selo amarelo **✎ Obs. do Comercial** no cabeçalho do pedido traz a observação que o Comercial escreveu para o Financeiro. Passe o mouse para ler.

### 4. Ver os recebimentos previstos

> **Para que serve:** saber o que pode entrar se as pré-reservas e orçamentos fecharem.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Previstos.** Cada linha é um pagamento combinado num pedido em pré-reserva ou orçamento. Pedido sem parcelas entra com o valor total na data do evento. | ![](img/financeiro/aba-previstos.jpg) |
| 2 | Filtre por **Pré-reserva** ou **Orçamento**, por período, ou pesquise. | — |

> **Atenção:** estes valores **não** entram no saldo real. Eles só aparecem no calendário no modo **Previsto**. Quais situações entram é escolhido em Parâmetros → Financeiro → "Recebimentos previstos".

### 5. Acompanhar as contas a pagar

> **Para que serve:** pagar em dia e aprovar o que precisa de aprovação.
> **Quem faz:** o Financeiro.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra A pagar.** Cada linha: vencimento, fornecedor (com foto), descrição, conta, valor, em aberto, status e plano de contas. | ![](img/financeiro/aba-a-pagar.jpg) |
| 2 | **De onde vêm as contas:** pedidos de compra (Compras), fechamentos de fretes, Uber e freelancers, BV aprovado na Posição final, sublocação, contas lançadas à mão em **+ Novo pagamento**. | — |
| 3 | **Fatura do cartão** e **fechamento de parceiro** aparecem como uma linha só (fundo lilás), com "Várias" na competência. Clique para ver as compras de dentro. | — |
| 4 | **Clique na linha** para os detalhes: de onde vem a conta, os pedidos ligados, quem gerou, código de barras (com Copiar) e os botões **Programar pagamento**, **Editar**, **Aprovar/Reprovar** e **Cancelar conta**. | — |
| 5 | **Pagos** lista o que já foi pago. | ![](img/financeiro/aba-pagos.jpg) |

> **Atenção:** contas de parceiros que cobram por fechamento ("Vai no fechamento do parceiro") não podem ser pagas sozinhas. Elas são pagas juntas pelo fechamento do período.

### 6. Fechar o período de um parceiro

> **Para que serve:** conferir tudo o que o parceiro fez no período (fretes, corridas, sublocações) contra o que ele cobra, antes de pagar.
> **Quem faz:** o Financeiro.
> **Antes de começar:** o parceiro precisa estar marcado como "Cobra por fechamento" no Cadastro de Fornecedores, com o período (mensal, quinzenal ou semanal).

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Fechamentos.** À esquerda, os parceiros (a cor mostra o tipo: frete azul, sublocação lilás, Uber amarelo). A bolinha vermelha na foto conta as divergências esperando decisão da Logística. | ![](img/financeiro/aba-fechamentos.jpg) |
| 2 | **Escolha o parceiro e o período** nos cartões do topo (Fechada, Aberta · atual, Pagamento programado, Paga). | — |
| 3 | **Confira cada linha:** data, pedido, cliente, serviço, valor do sistema, valor cobrado e valor final. Marque o quadrado de **Conferido** em cada uma (a linha fica verde). | — |
| 4 | **Linha com bolinha vermelha** tem divergência (cobrou diferente, fora do sistema, frete não lançado). Ela só pode ser conferida depois de resolvida. Os ícones "i" mostram a explicação do parceiro e a decisão do supervisor. | — |
| 5 | **Importar cobrança:** arraste o arquivo enviado pelo parceiro (Excel, CSV, OFX ou PDF) na área de arrastar. | — |
| 6 | **Nota fiscal do fechamento:** arraste o arquivo da nota e clique em **Salvar nota**. | — |
| 7 | **Unificar no contas a pagar:** com o período fechado, escolha a forma de pagamento, as parcelas e o vencimento. O fechamento vira uma ou mais linhas no A pagar. | — |

> **Resultado esperado:** um pagamento único por parceiro e período, com cada serviço conferido.

### 7. Conta corrente dos decoradores

> **Para que serve:** ver o BV, os créditos e os débitos de cada decorador.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Decoradores.** Escolha um decorador (ou "Todos"). O quadro mostra o saldo de BV, o saldo de crédito e o total a favor. | ![](img/financeiro/aba-decoradores.jpg) |
| 2 | Cada linha é um movimento: data, pedido, local, descrição e se é **Crédito** (a favor do decorador) ou **Débito** (pago ou devolvido). | — |
| 3 | **Registrar crédito** lança um crédito à mão; filtre por período e situação. | — |

> **Atenção:** o BV só vira conta a pagar quando o Financeiro **aprova na Posição final**. Enquanto isso ele aparece no extrato, mas não entra no saldo.

### 8. Lucro por evento e ponto de equilíbrio

> **Para que serve:** saber se cada evento deu lucro e quanto a empresa precisa faturar.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Lucro por evento:** uma linha por pedido com a receita bruta, os descontos, os custos lançados (frete, Uber, equipe, sublocação), a **Sobra** e a **Margem de contribuição**. Ordene por data, maior sobra ou menor margem. | ![](img/financeiro/aba-lucro-por-evento.jpg) |
| 2 | **Ponto de equilíbrio:** o gráfico mostra, mês a mês, o faturamento contra o ponto (a linha preta). Barra verde = faturou acima; vermelha = abaixo. | ![](img/financeiro/aba-ponto-de-equilibrio.jpg) |
| 3 | **Clique num mês** do gráfico para ver embaixo os **custos fixos** daquele mês e a **margem de contribuição dos pedidos**. | — |
| 4 | **Marcar custos fixos e variáveis** abre o Plano de contas para dizer quais categorias são fixas. | — |

> **Dica:** custos de frete, Uber, freelancers e sublocação entram sozinhos no evento quando o fechamento é feito.

### 9. Posição final do pedido

> **Para que serve:** fechar o financeiro de cada pedido depois do evento.
> **Quem faz:** o Financeiro.
> **Antes de começar:** o pedido precisa ter passado pela triagem da volta.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Posição final.** À esquerda, as abas **Pendentes** e **Concluídos**. O primeiro pedido já abre. | ![](img/financeiro/aba-posicao-final.jpg) |
| 2 | **Resumo:** valor do pedido, recebido, em aberto e saldo líquido. | — |
| 3 | **Créditos e ocorrências:** itens não entregues (crédito), avariados e não encontrados (cobrança), com valor, desconto e valor final. Para cada **não entregue**, responda se vira crédito (Sim) ou não (Não, com motivo). | — |
| 4 | **BV do decorador:** responda **Aprovar o BV? Sim / Não**. Pode descontar valores (ex.: avarias) com motivo. Aprovado, vira conta a pagar. | — |
| 5 | **Confirme** a posição final. O pedido segue para o Pós-venda. | — |

> **Atenção:** confirmar exige decidir todos os não entregues e o BV.

### 10. Conciliar o extrato do banco

> **Para que serve:** registrar os recebimentos e pagamentos a partir do extrato do banco. É o jeito normal de dar baixa nas contas.
> **Quem faz:** o Financeiro.
> **Antes de começar:** baixe o extrato do banco (OFX é o melhor; também Excel, CSV ou PDF).

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Conciliações.** À esquerda, as contas e o saldo de cada uma. Escolha a conta (não dá para conciliar em "Todas as contas"). | ![](img/financeiro/aba-conciliacoes.jpg) |
| 2 | **Arraste o extrato** na área de arrastar. Na primeira vez de um banco a Clara mostra "Entendi o extrato" para você conferir período e valores. | — |
| 3 | **Para conferir:** cada linha do extrato com a sugestão (qual conta a receber ou a pagar, transferência, lançar com categoria). As **Prontas** já vêm marcadas; **Confira** precisa de olhar. | — |
| 4 | **Alterar** troca a sugestão. **Confirmar selecionadas** grava. | — |
| 5 | **Extrato** mostra o resultado oficial, dia a dia, com o saldo do dia. Só entram as conciliações finalizadas. | — |
| 6 | **Cartões:** o mesmo para a fatura do cartão de crédito. **Caixa físico** (conta tipo caixa) tem **+ Entrada / − Saída** para dinheiro. **Gateways** liga o Mercado Pago de cada conta. **Configurar contas** cadastra bancos, PIX e foto. | — |

> **Atenção:** se o saldo do banco não bater com o do sistema, aparece a diferença em amarelo. Clique em **Por que não bate?** para perguntar à Clara.

### 11. CNPJs

> **Para que serve:** definir em qual CNPJ cada pedido recebe, respeitando mínimo e máximo de cada mês.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra CNPJs.** Um cartão por CNPJ, na ordem de prioridade (↑ ↓), com o que entrou e saiu no mês contra o mínimo e o máximo. | ![](img/financeiro/aba-cnpjs.jpg) |
| 2 | **Clique num CNPJ** para ver embaixo os pedidos presos a ele e os que já pagaram nele. | — |
| 3 | **Limites** edita os valores de cada mês; **Regras** liga/desliga as regras de escolha. | — |

> **Atenção:** a conta do CNPJ precisa ter gateway (Mercado Pago) conectado para o cliente pagar o PIX pelo link do pedido.

### 12. DRE e Clara

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **DRE:** uma tabela com **Caixa** (o que entrou e saiu no período), **Competência** (o valor das contas do período, pago ou não) e a **Diferença**. Clique em qualquer valor para ver os lançamentos. | ![](img/financeiro/aba-dre.jpg) |
| 2 | **Mês a mês em % da receita bruta:** cada linha em % por mês. Vermelho = acima da média; passe o mouse para ver o motivo e pedir a análise da Clara. | — |
| 3 | **Plano de contas** organiza categorias, centros de custo, fixo/variável e a previsão das contas fixas. **Painel gerencial ↗** abre o painel do diretor financeiro. | — |
| 4 | **Clara:** escreva uma pergunta ("Quem devo cobrar primeiro?", "O caixa aguenta os próximos 90 dias?"). À direita, relatórios prontos que geram uma folha para imprimir. | ![](img/financeiro/aba-clara.jpg) |

> **Dica:** a Clara não altera nada. Ela lê os números e explica.

### Erros comuns e o que fazer

| Mensagem | O que quer dizer | O que fazer |
|---|---|---|
| "Pagamento manual desligado" / não aparece "Recebido" | A baixa manual está desligada. | Concilie pelo extrato, ou ligue em Parâmetros → Financeiro. |
| "Vai no fechamento do parceiro" | A conta é paga junto com o fechamento. | Feche o período em Fechamentos. |
| "Escolha a conta" em Conciliações | Está em "Todas as contas". | Escolha uma conta na coluna da esquerda. |
| Diferença entre saldo do banco e do sistema | Falta conciliar linhas ou o saldo inicial da conta está errado. | Concilie tudo; confira o saldo inicial em Configurar contas. |
| Linha de fechamento que não deixa conferir | Divergência em aberto. | Peça a decisão da Logística (Painel Logístico → Divergências). |
| Valor da conta a receber diferente do combinado | O pedido mudou. | Corrija no pedido; a conta acompanha. |

### Confira se aprendeu

- [ ] Sei ler o calendário e as cores do saldo.
- [ ] Sei trocar a data de uma conta com o motivo.
- [ ] Sei de onde nascem as contas a receber e as contas a pagar.
- [ ] Sei conciliar um extrato e confirmar as sugestões.
- [ ] Sei fechar o período de um parceiro.
- [ ] Sei fazer a Posição final de um pedido e aprovar o BV.

### Glossário

- **Competência:** o mês a que a conta pertence (o mês do evento, da compra), mesmo que seja paga em outro mês.
- **Conciliação:** ligar cada linha do extrato do banco à conta correspondente no sistema.
- **Fechamento:** conferência e pagamento de tudo que um parceiro fez num período.
- **BV:** comissão do decorador sobre a locação.
- **Ponto de equilíbrio:** faturamento mínimo do mês para cobrir os custos fixos.
- **Margem de contribuição:** o que sobra da receita depois dos custos do evento.
- **Previsto:** dinheiro que pode entrar de pedidos ainda não reservados.
