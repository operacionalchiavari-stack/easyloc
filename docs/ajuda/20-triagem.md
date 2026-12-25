---
grupo: Estoque e operação
rotulo: Triagem
tela: SeparacaoMateriais/separacao-materiais
---
# Triagem

## Sobre este módulo

A **Triagem** separa no galpão os itens de cada pedido **antes** de sair (ida) e confere o que **voltou** do evento (volta). É ela que garante que o caminhão leve exatamente o que o cliente contratou e que nada se perca no retorno.

Onde fica: menu **Logística → Triagem** (no celular: app → **Triagem**). A tela tem duas abas: **Triagem** e **Controle de qualidade**.

Os pedidos chegam sozinhos: todo pedido **Reservado** aparece na coluna Aguardando quando faltam poucos dias para o evento (o número de dias é definido em Parâmetros → Logística e operação → "Separação liberada").

> **Atenção:** pedido em **Pré-reserva** aparece só para consulta. Só pedido **Reservado** pode ser separado.

### 1. Conhecer a fila da Triagem

> **Para que serve:** ver o que precisa ser separado, o que está em andamento e o que já terminou.
> **Quem faz:** a equipe do galpão.
> **Antes de começar:** entre no sistema com o seu usuário.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Logística → Triagem.** São quatro colunas: **Aguardando**, **Em triagem**, **Concluído** e **Divergências**. O número de cada coluna mostra quantos pedidos ela tem. | ![](img/triagem/fila-tela.jpg) |
| 2 | **Cartão de ida (selo IDA):** número do pedido, cliente com a foto, tipo e local do evento, data, setor e quantas peças. A bolinha vermelha no canto avisa que o pedido tem um **problema de separação** ainda sem resposta. | ![](img/triagem/fila-ida.jpg) |
| 3 | **Cartão de volta (selo RETORNO, em lilás):** aparece depois que o pedido foi carregado. Mostra a data da coleta e "Conferência às cegas" (você não vê quantas peças deveriam voltar). | ![](img/triagem/fila-retorno.jpg) |
| 4 | **Concluído:** pedidos separados. Ficam aqui até a Expedição começar a carregar. **Reabrir triagem** volta o pedido para separação. | ![](img/triagem/fila-concluido.jpg) |
| 5 | **Divergências:** pedidos da volta em que faltou ou sobrou alguma peça. A falta é resolvida na Gestão do acervo, com a contagem geral. | ![](img/triagem/fila-divergencias.jpg) |
| 6 | **Pesquise** pelo número do pedido, cliente, evento ou local. | ![](img/triagem/fila-busca.jpg) |

> **Resultado esperado:** você sabe qual pedido separar primeiro (o de data mais próxima fica no topo).

> **Atenção:** cartão apagado com o aviso **Aguardando Financeiro** não abre: o pedido ainda não atingiu o pagamento mínimo exigido. Avise o supervisor.

### 2. Escolher a forma de separar

> **Para que serve:** começar a separação de um pedido.
> **Quem faz:** a equipe do galpão.
> **Antes de começar:** o pedido precisa estar Reservado e liberado para separação.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Clique no cartão do pedido** na coluna Aguardando. Abre a janela **Escolha o modo**. | ![](img/triagem/modo-janela.jpg) |
| 2 | **Manualmente:** você digita, item por item, quantas peças separou. Indicado para pedidos pequenos. | ![](img/triagem/modo-manual.jpg) |
| 3 | **QR Code:** você lê a etiqueta de cada peça com o leitor ou a câmera do celular. O sistema conta sozinho e não deixa ler a mesma peça duas vezes. | ![](img/triagem/modo-qr.jpg) |
| 4 | **1 clique:** marca tudo como separado de uma vez (o sistema pede confirmação). Use só quando conferiu tudo fisicamente. | ![](img/triagem/modo-clique.jpg) |
| 5 | **Imprimir etiquetas de envio:** imprime uma etiqueta por peça (com o número do pedido, o cliente e o item) para colar no móvel. | ![](img/triagem/modo-etiquetas.jpg) |
| 6 | **Imprimir relatório:** lista em papel, separada pelo local do estoque, com caixas para marcar à mão e as assinaturas. | ![](img/triagem/modo-relatorio.jpg) |

> **Atenção:** **a forma escolhida vale até o fim da separação deste pedido**. Se começou no QR, termina no QR. Depois de escolher, o pedido passa para Em triagem.

> **Dica:** o que você escolher aqui também decide a conferência da Expedição: separado pelo QR é conferido bipando; separado manualmente ou em 1 clique é conferido por quantidade.

### 3. Separar manualmente

> **Para que serve:** marcar quantas peças de cada item já foram separadas.
> **Quem faz:** a equipe do galpão.
> **Antes de começar:** ter escolhido "Manualmente".

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **A tela mostra todos os itens do pedido.** No topo: o pedido, o cliente e o **progresso** (quantos separados e quantos faltam). Cada linha traz a quantidade pedida (QTD), a foto, o nome, o código, o setor e, se for peça de kit, de qual kit ela faz parte. | ![](img/triagem/manual-tela.jpg) |
| 2 | **Digite a quantidade separada** ou use − e +. Aperte **Enter** para ir para a linha de baixo (Shift+Enter volta). A linha fica verde quando chega na quantidade pedida. | ![](img/triagem/manual-qtd.jpg) |
| 3 | **Acompanhe o progresso** no topo. | ![](img/triagem/manual-progresso.jpg) |
| 4 | **Clique em Salvar.** Se faltar alguma peça, o sistema guarda o que foi feito e o pedido continua Em triagem; com tudo separado, a triagem é finalizada. | ![](img/triagem/manual-salvar.jpg) |
| 5 | **Voltar** fecha a tela e volta para a fila. | ![](img/triagem/manual-voltar.jpg) |

> **Resultado esperado:** com todas as peças separadas, o pedido vai para Concluído e aparece na Expedição.

> **Atenção:** a triagem **só termina completa**. Se faltar uma peça, use **Reportar problema** (lição 6); não dá para finalizar com falta.

### 4. Separar pelo QR Code

> **Para que serve:** separar lendo a etiqueta de cada peça, sem digitar.
> **Quem faz:** a equipe do galpão (no computador com leitor ou no celular).
> **Antes de começar:** ter escolhido "QR Code" e, de preferência, ter impresso as etiquetas de envio.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Leia a etiqueta** com o leitor (o cursor já fica na caixa de leitura) ou clique em **Ler com a câmera**. | — |
| 2 | **Confira o aviso de cada leitura:** verde = leu; amarelo = já tinha sido lida ou o item já está completo; vermelho = não é deste pedido ou o código não existe. No celular a tela pisca na cor e mostra a foto do item. | — |
| 3 | **Kit:** leia cada peça do kit (o código do kit sozinho não conta). | — |
| 4 | **Salve** quando terminar. | — |

> **Dica:** etiqueta de envio (ACERVO:ENV) conta uma unidade; o QR fixo do móvel (patrimônio) conta aquele móvel uma vez só.

### 5. Itens personalizados e separação por setor

> **Para que serve:** entender os itens que dependem da Produção e os que são de outros setores.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Item em produção** aparece em lilás com "Em produção". Quando a Produção termina, aparece **Confirmar recebimento**: clique quando a peça chegar ao galpão. | — |
| 2 | **Separação por setor** (se ligada em Parâmetros): você vê só os itens dos seus setores. Quando a sua parte acaba, o sistema avisa "Sua parte está separada" e a triagem termina quando o último setor separar. | — |

> **Atenção:** a triagem não finaliza enquanto a Produção não entregar e a peça não for confirmada.

### 6. Reportar um problema na separação

> **Para que serve:** avisar o Comercial e o Acervo quando falta uma peça, ela está danificada ou é diferente do pedido.
> **Quem faz:** a equipe do galpão.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Clique em Reportar problema** na linha do item. Um assistente pergunta o que aconteceu (pode escrever ou mandar foto). | ![](img/triagem/manual-problema.jpg) |
| 2 | **Acompanhe a resposta:** o item passa a mostrar **Acompanhar problema** (piscando) e quem está com ele ("Aguardando Comercial", "Aguardando Acervo"). Quando a solução volta, confirme na própria linha. | — |
| 3 | **Peça danificada:** depois de salvar o problema, o sistema pergunta para qual setor de manutenção mandar e abre a O.S. | — |

> **Resultado esperado:** o Comercial vê o problema na Central de Pedidos (aba Ocorrências da separação) e responde.

### 7. Devolver ao Comercial e reabrir

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Devolver ao Comercial:** quando o pedido precisa mudar itens, a Triagem libera para o Comercial editar. O pedido fica em Aguardando até o Comercial abrir para edição. Dá para cancelar a liberação. | — |
| 2 | **Reabrir triagem:** no cartão em Concluído, volta o pedido para separar de novo (só antes de a Expedição começar a carregar). | ![](img/triagem/fila-concluido.jpg) |

### 8. Triagem da volta (o que voltou do evento)

> **Para que serve:** contar o que voltou, registrar peças danificadas e mandá-las para manutenção.
> **Quem faz:** a equipe do galpão.
> **Antes de começar:** o caminhão precisa ter voltado e o descarregamento estar feito.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Clique no cartão RETORNO** do pedido. A conferência é **às cegas**: aparecem os itens, mas não a quantidade que deveria voltar. | ![](img/triagem/volta-tela.jpg) |
| 2 | **Digite a 1ª contagem** de cada item. | — |
| 3 | **Material de proteção:** conte as capas e caixas que voltaram (o sistema mostra quantas unidades por material). | — |
| 4 | **Danificados:** digite quantas peças voltaram danificadas e clique em **Escolher setor** (Marcenaria, Solda, Forração…). Se não souber o setor, pergunte à IA. A foto é opcional. | — |
| 5 | **Clique em Confirmar triagem da volta.** Se algum item não bateu com o que saiu, o sistema pede uma **2ª contagem** só desses itens. | — |
| 6 | **Faça a 2ª contagem** e confirme de novo. | — |

> **Resultado esperado:** o que bateu fica liberado para novos pedidos; o que faltou ou sobrou vira **divergência** na Gestão do acervo; o danificado vira uma **O.S.** no setor escolhido.

> **Atenção:** enquanto a divergência não for resolvida na Gestão do acervo, a peça pode ficar bloqueada para novas reservas.

### 9. Controle de qualidade

> **Para que serve:** aprovar a peça que voltou da manutenção antes de ela voltar a ser alugada.
> **Quem faz:** a equipe do galpão (conferente).

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra a aba Controle de qualidade.** Cada linha é uma peça com O.S. concluída: de onde veio, a O.S. e o setor, o que o setor fez e as fotos do dano. | ![](img/triagem/qualidade-tela.jpg) |
| 2 | **Aprovar** libera a peça para o estoque. **Reprovar** pede o motivo e o setor, e devolve a mesma O.S. para manutenção. | ![](img/triagem/qualidade-aprovar.jpg) |

### 10. Peça danificada achada no depósito

> **Para que serve:** mandar para a manutenção uma peça que você viu estragada no galpão, fora de um pedido.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Clique em Peça danificada? Falar com o Marcos.** | ![](img/triagem/fila-marcos.jpg) |
| 2 | **Mande a foto do dano** (obrigatória) e responda as perguntas do Marcos: qual é o item, quantas peças e onde estava. Ele descreve o dano e sugere o setor. | ![](img/triagem/marcos-tela.jpg) |
| 3 | **Confira o resumo** e clique em "Está certo, mandar para o setor". | — |

> **Resultado esperado:** a peça fica bloqueada e a O.S. aparece no setor, com a foto do dano.

### Erros comuns e o que fazer

| Mensagem que aparece | O que quer dizer | O que fazer |
|---|---|---|
| Aguardando Financeiro | O pedido não atingiu o pagamento mínimo | Avisar o supervisor; o cartão libera sozinho |
| Ainda faltam N itens | A triagem não termina com falta | Separar o que falta ou reportar o problema |
| Aguardando a Produção | Item personalizado ainda não ficou pronto | Esperar a Produção e confirmar o recebimento |
| Este item é do setor X | O item não é do seu setor | Deixar para a pessoa daquele setor |
| Kit: leia cada componente | O código lido é do kit inteiro | Ler a etiqueta de cada peça |
| Já conferido / Item já completo | Essa peça já foi contada | Seguir para a próxima |
| Não é deste pedido | A etiqueta é de outro pedido | Separar a peça para o pedido certo |
| Recuperar alterações? | Há um rascunho não salvo | Sim para continuar |

### Confira se aprendeu

- [ ] Sei qual pedido separar primeiro na fila.
- [ ] Sei escolher entre Manualmente, QR Code e 1 clique.
- [ ] Sei separar com Enter indo para a linha de baixo.
- [ ] Sei reportar e acompanhar um problema.
- [ ] Sei fazer a triagem da volta às cegas e a 2ª contagem.
- [ ] Sei mandar uma peça danificada para o setor certo.
- [ ] Sei aprovar ou reprovar no Controle de qualidade.

### Glossário

| Termo | O que quer dizer |
|---|---|
| Ida | Separação antes de o pedido sair para o evento |
| Volta / Retorno | Conferência do que voltou do evento |
| Às cegas | Conferência sem ver a quantidade esperada |
| 2ª contagem | Recontagem pedida quando a 1ª não bateu |
| Divergência | Peça que faltou ou sobrou na volta |
| Etiqueta de envio | Etiqueta com QR colada em cada peça do pedido |
| Patrimônio | QR fixo do próprio móvel |
| O.S. | Ordem de serviço da manutenção |
| Material de proteção | Capas e caixas que protegem o móvel no transporte |
