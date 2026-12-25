---
grupo: Estoque e operação
rotulo: Almoxarifado
tela: Almoxarifado/almoxarifado
---
# Almoxarifado

## Sobre este módulo

O **Almoxarifado** controla os insumos: tintas, tecidos, espumas, parafusos, fitas, EPIs, ferramentas. Entra material pela compra, sai para a produção, para os eventos e para uso interno.

Onde fica: menu **Estoque → Almoxarifado**.

| Aba | Para que serve |
|---|---|
| **Insumos** | Lista dos materiais com saldo, endereço, pré-reserva, reservado e consumido. |
| **A separar** | Materiais que a produção e os eventos precisam. |
| **Pedidos a receber** | Compras que vão chegar: receber e conferir. |
| **Solicitações de compra** | Compras pedidas pelo estoque mínimo, acompanhando Compras. |
| **Contagem mensal** | Contagem dos insumos. |
| **Vínculos de insumos** | Ligação entre o produto do fornecedor e o nosso material. |
| **EPI** | Entrega e troca de equipamentos de proteção por pessoa. |
| **Histórico** | Todas as movimentações. |

Os botões **Entrada (F2)**, **Saída (F3)** e **Retirada (F4)** ficam no topo.

### 1. Consultar e cadastrar insumos

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Insumos.** Cada linha: código, produto, categoria, endereço, disponível, pré-reserva, reservado, consumido, aguardando chegada e retirado. | ![](img/almox/tela.jpg) |
| 2 | **"Abaixo do mínimo"** aparece embaixo do nome quando o saldo chegou no mínimo. | — |
| 3 | **Cadastro de insumos** cria um material (o código é gerado pelo tipo). Mínimo, ideal e custo se editam direto na linha. | — |
| 4 | **Gerenciar endereços** organiza armários, prateleiras e bancadas. | — |

> **Atenção:** o saldo só muda por Entrada, Saída, Retirada, recebimento e contagem. Nunca se digita.

> **Dica:** com a compra automática ligada (Parâmetros → Almoxarifado), material que chega no mínimo gera sozinho a solicitação até o ideal.

### 2. Separar material para a produção e os eventos

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra A separar.** Colunas Aguardando separação, Em separação e Concluído. Cartão de **produção** (pedido com personalização) ou de **evento** (materiais que vão junto, como parafusos). | ![](img/almox/aba-a-separar.jpg) |
| 2 | **Clique no cartão**, separe cada material e confirme. O material sai do estoque. | — |
| 3 | **Conferir retorno:** depois da coleta, o cartão lilás pede a contagem do que voltou do evento (às cegas). | — |

### 3. Receber uma compra

> **Para que serve:** dar entrada no que o fornecedor entregou.
> **Antes de começar:** a compra precisa ter pedido emitido em Compras.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Pedidos a receber.** Escolha o pedido e **Receber com XML** (nota) ou **Sem XML**. | ![](img/almox/aba-pedidos-a-receber.jpg) |
| 2 | **Identifique a nota → vincule os produtos → confira as quantidades → registre divergências → conclua.** O sistema salva a cada etapa. | — |
| 3 | **Avariado** fica fora do estoque e vai para Compras decidir (Divergências no recebimento). | — |

> **Resultado esperado:** o saldo aumenta e Compras vê o pedido recebido.

### 4. Solicitações de compra, contagem e vínculos

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Solicitações de compra** mostra cada pedido de compra e a situação em Compras. Só dá para **Cancelar** (com motivo) antes da cotação. | ![](img/almox/aba-solicitacoes.jpg) |
| 2 | **Contagem mensal:** conte os insumos, justifique as divergências e conclua. As contagens realizadas ficam embaixo com o relatório. | ![](img/almox/aba-contagem.jpg) |
| 3 | **Vínculos de insumos:** lembra que o produto X do fornecedor é o nosso material Y. Na próxima nota, liga sozinho. | ![](img/almox/aba-vinculos.jpg) |

### 5. Entregar EPI

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra EPI** e escolha a pessoa. Veja o que está em uso, as trocas e o histórico. Registre a entrega ou troca; **Imprimir ficha** gera a ficha para assinatura. | ![](img/almox/aba-epi.jpg) |

### 6. Histórico

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Histórico.** Filtre pelo tipo (recebimento, consumo, saída, retirada, contagem…). Cada linha mostra hora, material, quantidade, saldo, pedido e responsável. | ![](img/almox/aba-historico.jpg) |

### Erros comuns e o que fazer

| Mensagem | O que quer dizer | O que fazer |
|---|---|---|
| "Saldo insuficiente" | Não há material para a saída. | Dê entrada antes ou registre a compra. |
| Não deixa cancelar a solicitação | Compras já cotou ou comprou. | Fale com Compras. |
| Pedido não aparece em Pedidos a receber | Compras ainda não emitiu o pedido. | Confira em Compras → Pedidos. |

### Confira se aprendeu

- [ ] Sei que o saldo não se digita.
- [ ] Sei separar material da produção.
- [ ] Sei receber uma compra com ou sem XML.
- [ ] Sei registrar a entrega de EPI.

### Glossário

- **Insumo:** material consumido ou usado (tinta, parafuso, EPI).
- **Pré-reserva / Reservado:** material separado para pedidos em pré-reserva / reservados.
- **XML:** arquivo da nota fiscal eletrônica.
- **Estoque mínimo / ideal:** saldo que dispara a compra / até onde comprar.
