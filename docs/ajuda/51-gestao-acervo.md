---
grupo: Estoque e operação
rotulo: Gestão do acervo
tela: Estoque/Acervo
---
# Gestão do acervo

## Sobre este módulo

A **Gestão do acervo** cuida do estoque de móveis: o que vai sair nos próximos dias, se há peça suficiente, os problemas que a Triagem encontrou na separação, as contagens que não bateram e o inventário.

Onde fica: menu **Estoque → Gestão do acervo**. As abas ficam dos dois lados do título:

| Aba | Para que serve |
|---|---|
| **Próximas saídas** | O que sai dia a dia, com estoque, manutenção, reservado e livre de cada peça. |
| **Separação** | Problemas que a Triagem reportou ao separar um pedido. |
| **Divergências** | Contagens da volta que não bateram com o que saiu. |
| **Inventário e qualidade** | Contagem geral do acervo, em duas contagens às cegas. |
| **Miguel · IA** | Assistente do estoque: perguntas e relatórios. |

> **Atenção:** a bolinha vermelha de cada aba conta o que precisa de ação (itens com problema nos próximos dias, problemas da separação esperando o Acervo, contagens pendentes).

### 1. Acompanhar as próximas saídas

> **Para que serve:** ver com antecedência se vai faltar peça, para pedir conserto, sublocação ou avisar o Comercial.
> **Quem faz:** o Estoque.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra a Gestão do acervo.** A primeira aba é **Próximas saídas**: um bloco por dia e, dentro dele, por categoria. | ![](img/acervo/tela.jpg) |
| 2 | **Leia as colunas do dia:** **Estoque**, **Manutenção** (em conserto), **Fora** (aguardando voltar de outro evento), **Reservado** (todos os pedidos que seguram a peça nesse dia) e **Livre** (o que sobra). | — |
| 3 | **Cores do Livre:** verde = folga; laranja = pouca folga; vermelho = falta. Passe o mouse em Manutenção, Fora ou Reservado para ver o motivo e os pedidos. | — |
| 4 | **Sinalizações** dizem o problema em palavras: "Faltam N neste dia", "Nenhuma livre", "Bloqueado · aguardando contagem", "Sem material de proteção". | — |
| 5 | **Por item / Por pedido** muda a forma de ver; **Só itens com sinalização** mostra só o que tem problema; o período escolhe quais dias. Rolando, aparecem as próximas semanas. | — |

> **Dica:** pré-reserva aparece em amarelo: ela segura a peça, mas ainda pode não fechar.

### 2. Responder um problema da separação

> **Para que serve:** resolver o que a Triagem não conseguiu separar (peça quebrada, faltando, componente sumido).
> **Quem faz:** o Estoque.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Separação.** À esquerda os pedidos com problema; no meio o item e a quantidade; à direita a conversa com a Triagem. | ![](img/acervo/aba-separacao.jpg) |
| 2 | **Resolva** e escolha: **Enviar solução para a Triagem** (ex.: "peguem a do depósito 2") ou **Encaminhar ao Comercial** (quando é preciso trocar o item do pedido com o cliente). | — |
| 3 | **Mensagem:** escreva e clique em **Enviar mensagem**. A Triagem vê na hora. | — |
| 4 | Quando a Triagem confirmar, o problema vai para **Resolvidos**. | — |

### 3. Fazer a contagem geral de uma divergência

> **Para que serve:** quando a volta do evento não bate (faltou ou veio a mais), o sistema pede uma contagem geral da peça no galpão antes de decidir.
> **Quem faz:** o Estoque.
> **Antes de começar:** a peça fica **bloqueada** para novos pedidos até a contagem (se Parâmetros mandar).

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Divergências.** Cada linha é uma peça com o pedido e o que aconteceu ("Faltou 1 · triagem", "2 a mais · descarregamento"). | ![](img/acervo/aba-divergencias.jpg) |
| 2 | **Histórico:** o ícone mostra todas as contagens (saiu, carregamento, desmontagem, descarregamento, triagem). | — |
| 3 | **Conte a peça no galpão** e digite em "Quantas há no galpão?". Clique em **Registrar**. A contagem é às cegas: só depois aparece quanto deveria haver. | — |
| 4 | **Confirmar:** escolha o motivo (faltou de verdade, estava no galpão, veio a mais por erro) e confirme. Perda confirmada **baixa do estoque**. | — |

> **Atenção:** perda confirmada é cobrada do cliente na Posição final (valor de reposição).

### 4. Fazer o inventário

> **Para que serve:** conferir todo o acervo, categoria por categoria.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Inventário e qualidade.** À esquerda as categorias; à direita as peças. | ![](img/acervo/aba-inventario.jpg) |
| 2 | **Digite a quantidade** contada, quantas estão em revisão (com defeito, escolha o setor da manutenção), as capas de proteção e quantas precisam de capa. **Salvar** em cada linha. | — |
| 3 | **Segunda contagem:** outra pessoa conta de novo, sem ver a primeira. Só com as duas iguais o inventário é aprovado e o estoque corrigido. | — |

### 5. Perguntar ao Miguel

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Miguel · IA.** Pergunte ("o que pode faltar no próximo sábado?"). À direita, relatórios prontos que geram uma folha com foto de cada item. | ![](img/acervo/aba-miguel.jpg) |

### Erros comuns e o que fazer

| Mensagem | O que quer dizer | O que fazer |
|---|---|---|
| "Bloqueado · aguardando contagem" | Há uma divergência sem contagem geral. | Faça a contagem em Divergências. |
| Livre negativo | Há mais reserva do que peça no dia. | Avise o Comercial, conserte ou sublocar. |
| "Sem material de proteção" | A peça não tem capa/caixa cadastrada. | Cadastre no item (Material de proteção). |

### Confira se aprendeu

- [ ] Sei ler Estoque, Manutenção, Fora, Reservado e Livre.
- [ ] Sei responder um problema da separação.
- [ ] Sei fazer a contagem geral de uma divergência.
- [ ] Sei que perda confirmada baixa o estoque.

### Glossário

- **Livre:** o que sobra da peça no dia depois de tudo.
- **Fora:** peça que ainda não voltou de outro evento.
- **Divergência:** contagem da volta diferente da saída.
- **Contagem às cegas:** contar sem ver quanto deveria haver.
