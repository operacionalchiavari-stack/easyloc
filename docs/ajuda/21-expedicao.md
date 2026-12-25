---
grupo: Estoque e operação
rotulo: Expedição
tela: Logistica/Expedicao/expedicao,Logistica/Conferencia/conferencia
---
# Expedição

## Sobre este módulo

A **Expedição** confere o que entra no caminhão (**carregamento**, na ida) e o que sai dele quando volta do evento (**descarregamento**). Ela garante que o caminhão leve o pedido completo e registra em qual caminhão cada pedido foi.

Onde fica: menu **Logística → Expedição** (no celular: app → **Expedição**).

O pedido chega na Expedição quando a Triagem termina de separar. A forma de conferir segue a da Triagem:

| Como a Triagem separou | Como a Expedição confere |
|---|---|
| QR Code (com etiquetas) | Bipando cada etiqueta |
| Manualmente ou 1 clique | Digitando a quantidade de cada item |

### 1. Conhecer o quadro da Expedição

> **Para que serve:** ver o que precisa ser carregado, o que está carregando e o que já saiu.
> **Quem faz:** a equipe de expedição.
> **Antes de começar:** entre no sistema com o seu usuário.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Logística → Expedição.** São quatro colunas: **Aguardando conferência**, **Em conferência**, **Aguardando entrega** e **Pendências**. | ![](img/expedicao/fila-tela.jpg) |
| 2 | **Cartão de ida (IDA):** número do pedido, cliente, local, data da entrega e a forma de conferir ("Conferência por quantidade" ou por etiqueta). | ![](img/expedicao/fila-ida.jpg) |
| 3 | **Caminhões programados:** o código e a placa dos caminhões que a Logística escalou no Painel Logístico. É neles que o pedido deve ser carregado. | ![](img/expedicao/fila-caminhoes.jpg) |
| 4 | **Cartão de descarregamento:** aparece quando o pedido volta do evento. Pode trazer o aviso "Descarregamento e triagem da volta acontecem juntos". | ![](img/expedicao/fila-descarregamento.jpg) |
| 5 | **Aguardando entrega:** pedidos já carregados, com o caminhão em que foram ("Carregado em"). **Voltar** desfaz a conclusão (só antes da entrega). | ![](img/expedicao/fila-entrega.jpg) |
| 6 | **Pendências:** pedidos com divergência de descarregamento ainda aberta. | ![](img/expedicao/fila-pendencias.jpg) |

> **Atenção:** cartão apagado com **Sem caminhão programado** não abre: a Logística precisa escalar o caminhão no Painel Logístico. Cartão com **Aguardando Financeiro** espera o pagamento mínimo. Nos dois casos, avise o supervisor.

### 2. Conferir o carregamento por quantidade

> **Para que serve:** registrar quantas peças de cada item foram para o caminhão.
> **Quem faz:** a equipe de expedição.
> **Antes de começar:** o pedido precisa estar separado e com caminhão programado.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Clique no cartão do pedido.** Abre a conferência: no topo o pedido, o cliente, os caminhões programados e o progresso. Cada linha tem a quantidade do pedido, o campo **Neste caminhão**, o material de proteção e a observação. | ![](img/expedicao/ida-tela.jpg) |
| 2 | **Digite quantas peças foram carregadas** em cada item. A linha fica verde com a quantidade certa e amarela se for menos ou mais. | ![](img/expedicao/ida-qtd.jpg) |
| 3 | **Material de proteção:** conte as capas e caixas usadas. | — |
| 4 | **Escreva uma observação** se precisar (ex.: peça com arranhão já na saída). | — |
| 5 | **Imprimir lista** gera a lista em papel com caixas em branco para conferir à mão e assinaturas. | ![](img/expedicao/ida-imprimir.jpg) |
| 6 | **Clique em Concluir.** Quando o pedido vai em mais de um caminhão, conclua um caminhão de cada vez ("Concluir 1º caminhão"). O sistema pergunta em qual caminhão o pedido foi carregado (os programados já vêm marcados). | ![](img/expedicao/ida-confirmar.jpg) |

> **Resultado esperado:** o pedido passa para Aguardando entrega com o caminhão registrado.

> **Atenção:** se carregar com falta, o sistema pede para confirmar. A diferença fica registrada no pedido.

### 3. Conferir o carregamento bipando

> **Para que serve:** conferir cada peça pela etiqueta.
> **Quem faz:** a equipe de expedição (no celular ou com leitor).
> **Antes de começar:** o pedido precisa ter sido separado pelo QR Code, com etiquetas.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra o pedido** e leia cada etiqueta de envio (ou o QR fixo do móvel). | — |
| 2 | **Acompanhe o aviso:** verde = conferida; amarelo = já lida; vermelho = de outro pedido. O QR do item (sem a unidade) é recusado. | — |
| 3 | **Concluir** só libera com todas as etiquetas lidas, e então pergunta o caminhão. | — |

> **Dica:** "Só o que falta" mostra apenas as etiquetas ainda não lidas.

### 4. Devolver para a Triagem

> **Para que serve:** mandar o pedido de volta quando a separação está errada.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Clique em Devolver para a Triagem** e confirme. O pedido volta para a Triagem com o motivo "Liberado pela Expedição". | ![](img/expedicao/ida-liberar.jpg) |

### 5. Conferir o descarregamento

> **Para que serve:** contar o que saiu do caminhão quando ele voltou do evento.
> **Quem faz:** a equipe de expedição.
> **Antes de começar:** a coleta precisa estar confirmada.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Clique no cartão DESCARREGAMENTO.** A tela é a mesma do carregamento. Se a empresa escolheu **às cegas** (Parâmetros), a coluna "Esperado" não aparece. | ![](img/expedicao/descarregamento-tela.jpg) |
| 2 | **Digite o que foi descarregado** e conclua. Se algum item não bater, o sistema pede uma **2ª contagem** desses itens. | — |
| 3 | **Conclua de novo** depois da 2ª contagem. | — |

> **Resultado esperado:** o que bateu segue para a Triagem da volta; o que faltou ou sobrou vira divergência na Gestão do acervo.

### Erros comuns e o que fazer

| Mensagem que aparece | O que quer dizer | O que fazer |
|---|---|---|
| Sem caminhão programado | A Logística ainda não escalou o caminhão | Pedir ao supervisor para escalar no Painel Logístico |
| Aguardando Financeiro | O pagamento mínimo não foi atingido | Avisar o supervisor |
| Selecione o caminhão | Falta dizer em qual caminhão foi | Marcar o caminhão na janela |
| Etiqueta de outro pedido | A peça não é deste pedido | Separar a peça para o pedido certo |
| A contagem não bateu | Faltou ou sobrou peça | Fazer a 2ª contagem com calma |

### Confira se aprendeu

- [ ] Sei ler as colunas do quadro da Expedição.
- [ ] Sei conferir por quantidade e por etiqueta.
- [ ] Sei concluir escolhendo o caminhão.
- [ ] Sei devolver um pedido para a Triagem.
- [ ] Sei conferir o descarregamento e a 2ª contagem.

### Glossário

| Termo | O que quer dizer |
|---|---|
| Carregamento | Conferência das peças que entram no caminhão |
| Descarregamento | Conferência das peças que saem do caminhão na volta |
| Caminhão programado | Caminhão escalado pela Logística para o pedido |
| Às cegas | Conferência sem mostrar a quantidade esperada |
| Pendência | Divergência de descarregamento ainda não resolvida |
