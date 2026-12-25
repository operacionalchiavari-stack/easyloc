---
grupo: Estoque e operação
rotulo: Compras
tela: Estoque/Compras
---
# Compras

## Sobre este módulo

**Compras** recebe tudo que precisa ser comprado, faz as cotações com os fornecedores, emite os pedidos de compra, cuida das divergências no recebimento e lança o pagamento no Contas a Pagar.

Onde fica: menu **Estoque → Compras**.

| Aba | Para que serve |
|---|---|
| **Personalizações** | Materiais que faltam para as personalizações dos pedidos reservados (necessidades operacionais). |
| **Solicitações de compra** | Pedidos da equipe (pela Carla), do estoque mínimo e da cartela de tecidos. |
| **Serviços** | Manutenções da empresa que precisam de fornecedor. |
| **Cotações** | Propostas pedidas aos fornecedores. |
| **Pedidos** | Pedidos de compra emitidos. |
| **Divergências no recebimento** | O que chegou errado ou avariado. |
| **Créditos** | Valores a favor da empresa com o fornecedor. |
| **Contas a pagar** | As contas das compras (só consulta). |
| **Gerencial** | Quanto se comprou, de quem e em quanto tempo. |

### 1. De onde vêm as necessidades

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Personalizações:** quando um pedido reservado tem item personalizado e falta material no Almoxarifado, o sistema cria a necessidade sozinho, com o pedido, o cliente, o item e o "Necessário em" (dias de antecedência da personalização antes do carregamento). | ![](img/compras/tela.jpg) |
| 2 | **Solicitações de compra:** cada linha mostra quem pediu, o item, para que é, a justificativa e as fotos. Passe o mouse no texto para ler inteiro; clique na foto para ampliar. | ![](img/compras/aba-solicitacoes-de-compra.jpg) |
| 3 | **Serviços:** as manutenções da empresa que vão precisar de fornecedor. **Atendimento** abre a ficha da manutenção. | ![](img/compras/aba-servicos.jpg) |

> **Dica:** o vínculo com o Almoxarifado é opcional nas solicitações. Ligue (ícone de corrente) só quando o item é controlado em estoque.

### 2. Fazer uma cotação

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Marque as linhas** (solicitações, serviços ou personalizações). Aparece embaixo **Cotar selecionadas**. | — |
| 2 | **Escolha os fornecedores** e envie. A cotação vai para a aba **Cotações**. | ![](img/compras/aba-cotacoes.jpg) |
| 3 | **Clique na cotação** para lançar a proposta de cada fornecedor: condição de pagamento, frete, validade, entrega, valor unitário de cada item (ou "Não cotado"). **Importar proposta com IA** lê o arquivo do fornecedor. | ![](img/compras/cotacao-tela.jpg) |
| 4 | **Comparativo** mostra as propostas lado a lado. Escolha a vencedora para emitir o pedido de compra. | — |

### 3. Acompanhar o pedido de compra

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Pedidos** e clique no pedido. O topo mostra fornecedor, valor, entrega prevista e empresa que compra; embaixo, o andamento (emitido, prazo, pagamento, nota fiscal, recebido). | ![](img/compras/pedido-tela.jpg) |
| 2 | **Condições de pagamento:** forma, parcelas e vencimentos. **Salvar** envia ao Contas a Pagar. No cartão, escolha o cartão e a data da compra. | — |
| 3 | **Nota fiscal:** anexe o XML. **Gerar PDF do pedido** cria o documento para mandar ao fornecedor. | — |

> **Atenção:** o recebimento (dar entrada) é feito pelo **Almoxarifado**, em Pedidos a receber.

> **Atenção:** fornecedor com fechamento por período tem o vencimento calculado pelo fim do ciclo; o Financeiro paga no fechamento.

| Nº | O que fazer | Onde |
|---|---|---|
| 4 | **Lista de pedidos** com situação, prazo e recebimento. | ![](img/compras/aba-pedidos.jpg) |

### 4. Divergências e créditos

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Divergências no recebimento:** o que o Almoxarifado recebeu errado ou avariado. Decida: aceitar, abater do valor ou devolver. | ![](img/compras/aba-divergencias.jpg) |
| 2 | **Créditos:** abater num pedido já pago gera crédito com o fornecedor. Use o crédito numa próxima conta dele ou registre a devolução. | ![](img/compras/aba-creditos.jpg) |

### 5. Contas a pagar e gerencial

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Contas a pagar:** as contas das compras, só para consulta (o pagamento é do Financeiro). | ![](img/compras/aba-contas-a-pagar.jpg) |
| 2 | **Gerencial:** valor comprado, pedidos, ticket médio, recebimentos no prazo e onde mais se comprou, comparando com o período anterior. | ![](img/compras/aba-gerencial.jpg) |

### Erros comuns e o que fazer

| Mensagem | O que quer dizer | O que fazer |
|---|---|---|
| "Aguardando vínculo" | Tecido/tinta da cartela sem material no Almoxarifado. | Vincule a um material (ou cadastre um novo). |
| Não deixa cancelar o pedido | Já houve recebimento. | Trate pela divergência ou crédito. |
| "A soma das parcelas não fecha" | Parcelas diferentes do total. | Ajuste as parcelas. |

### Confira se aprendeu

- [ ] Sei de onde vêm as necessidades.
- [ ] Sei cotar e escolher a proposta vencedora.
- [ ] Sei lançar o pagamento no Contas a Pagar.
- [ ] Sei que o recebimento é feito pelo Almoxarifado.

### Glossário

- **Necessidade operacional:** material que falta para um pedido reservado.
- **Cotação:** pedido de preço a vários fornecedores.
- **Pedido de compra (PC):** compra confirmada com um fornecedor.
- **Crédito:** valor que o fornecedor deve à empresa.
