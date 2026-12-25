---
grupo: Estoque e operação
rotulo: Painel Logístico
tela: Logistica/PainelLogistico
---
# Painel Logístico

## Sobre este módulo

O **Painel Logístico** é onde o supervisor de logística monta a operação de cada pedido: **quem vai** (responsável e equipe), **em qual caminhão**, se precisa de **Uber**, e confirma a **entrega** e a **coleta**. Também é onde se acompanham os fretes, os freelancers e os motoristas anunciados nos aplicativos e se resolvem as divergências deles.

Onde fica: menu **Logística → Painel Logístico**.

As etapas aparecem sozinhas: todo pedido **Reservado** gera as etapas no cronograma (triagem, carregamento, montagem, desmontagem, descarregamento, triagem da volta) com as datas e horários do pedido. A **escala automática** já sugere responsável, equipe e caminhão (pelas regras de Parâmetros → Logística e operação).

> **Atenção:** a data e o horário das etapas vêm do pedido. Para mudar, mude no pedido (Comercial); o Painel não altera datas.

### 1. Conhecer a aba Equipes

> **Para que serve:** ver e ajustar a escala de cada montagem e desmontagem.
> **Quem faz:** o supervisor de logística.
> **Antes de começar:** entre no sistema com o seu usuário.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Logística → Painel Logístico.** A aba **Equipes** mostra um quadro por dia. Cada linha é uma etapa: pedido, cliente e local, responsável, equipe, caminhão e Uber. | ![](img/painel/eq-tela.jpg) |
| 2 | **As abas** levam às outras partes do painel. A bolinha vermelha conta o que falta planejar ou resolver. | ![](img/painel/eq-abas.jpg) |
| 3 | **Coluna do pedido:** número, data e horário. A cor da coluna mostra o tipo de etapa (montagem ou desmontagem). A bolinha diz se o Comercial já **confirmou as datas** com o cliente: amarela piscando = aguardando; laranja = precisa reconfirmar; verde = confirmado. | ![](img/painel/eq-pedido.jpg) |
| 4 | **Pesquise** por pedido, cliente ou local. Se não achar nos dias abertos, a pesquisa olha os próximos dias. | ![](img/painel/eq-pesquisa.jpg) |
| 5 | **Ver dias que passaram** mostra as etapas já realizadas (elas não podem mais ser alteradas). | — |

> **Resultado esperado:** você sabe quais etapas estão com a equipe completa e quais têm **vaga aberta**.

### 2. Ajustar responsável, equipe e caminhão

> **Para que serve:** trocar ou completar a escala sugerida pelo sistema.
> **Quem faz:** o supervisor de logística.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Responsável:** clique na pessoa para trocar. Só aparecem pessoas marcadas como **líder** no Cadastro de Funcionários. | ![](img/painel/eq-responsavel.jpg) |
| 2 | **Equipe:** cada foto é uma pessoa escalada; "Vaga aberta" é um lugar ainda sem ninguém. Clique em **+ Pessoa** para escolher (funcionários da equipe de montagem e freelancers aprovados). | ![](img/painel/eq-pessoa.jpg) |
| 3 | **Caminhão:** **+ Caminhão** escolhe outro veículo. A janela mostra se ele é próprio ou terceirizado. | ![](img/painel/eq-caminhao.jpg) |
| 4 | **Uber:** **Gerenciar** pede carros de aplicativo para a equipe (ida ou ida e volta, horário, ponto de encontro e km; o valor sai da tabela de Parâmetros). | ![](img/painel/eq-uber.jpg) |
| 5 | **Conflito:** se a pessoa ou o caminhão já estiver em outra etapa no mesmo horário, aparece **Conflito na escala**. Dá para desistir ou salvar mesmo assim. | — |

> **Resultado esperado:** a etapa fica com responsável, equipe e caminhão. A Expedição só libera o carregamento de pedido com caminhão programado.

> **Dica:** clique no número do pedido para ver, ao lado, o pedido completo (itens, particularidades e fotos de acesso do local), sem sair da escala.

| Nº | O que fazer | Onde |
|---|---|---|
| 6 | **Pedido ao lado:** com o pedido aberto, a escala fica mais estreita e mostra só as fotos. Feche no × ou com Esc. | ![](img/painel/eq-pedido-aberto.jpg) |

### 3. Confirmar a entrega

> **Para que serve:** registrar o que foi entregue no local do evento.
> **Quem faz:** o supervisor (com as informações do responsável da montagem).
> **Antes de começar:** o carregamento precisa estar concluído.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra a aba Entrega.** À esquerda ficam os pedidos aguardando confirmação. | ![](img/painel/entrega-tela.jpg) |
| 2 | **Clique no pedido.** Aparece o documento com o responsável da montagem, as datas, as particularidades do local e cada item com os campos **Entregue**, **Danificados** e **Desistência** (o cliente desistiu do item no local). As quantidades lançadas pelo App do Montador já vêm preenchidas para conferir. | ![](img/painel/entrega-aberta.jpg) |
| 3 | **Imprimir pedido** gera a lista para a equipe, na vertical ou na horizontal, com quadradinhos para marcar à mão. | ![](img/painel/entrega-imprimir.jpg) |
| 4 | **Danificado ou desistência** pede a foto e o motivo (lista de Parâmetros). | — |
| 5 | **Confirme a entrega.** | — |

> **Resultado esperado:** o pedido segue no fluxo para a coleta.

### 4. Confirmar a coleta

> **Para que serve:** registrar o que foi recolhido no fim do evento.
> **Quem faz:** o supervisor.
> **Antes de começar:** a entrega precisa estar confirmada.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra a aba Coleta e clique no pedido.** A lista soma o que foi entregue (também dos pedidos extras). A contagem feita no App do Montador na desmontagem já vem preenchida, e o danificado marcado no app vem com as fotos. | ![](img/painel/coleta-aberta.jpg) |
| 2 | **Confira, ajuste se precisar e confirme a coleta.** | — |

> **Atenção:** a coleta de um pedido com extras fica travada até todos os extras terem a entrega confirmada.

### 5. Fretes, Free e Uber anunciados

> **Para que serve:** acompanhar quem aceitou cada serviço nos aplicativos, a presença e o valor.
> **Quem faz:** o supervisor.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Fretes anunciados:** fretes publicados no App do Freteiro e caminhões de transportadoras escalados. **+ Solicitação interna** / **+ Frete avulso** cria um frete fora de um pedido. | ![](img/painel/fretes-tela.jpg) |
| 2 | **Realizados** mostra os dos últimos 90 dias. | ![](img/painel/fretes-realizados.jpg) |
| 3 | **Free anunciados:** por pedido, cada vaga com o freelancer, se confirmou, o **QR Code** de presença (Abrir QR), check-in, check-out, duração, **local do check-in** (verde perto do evento, vermelho longe) e o valor. "Vaga em aberto" = ninguém aceitou. | ![](img/painel/free-realizados.jpg) |
| 4 | **Uber anunciados:** o mesmo para os motoristas. | ![](img/painel/uber-realizados.jpg) |

> **Dica:** com o **Free automático** ligado (Parâmetros do painel), a vaga vai sozinha para o App do Freelancer quando o Comercial confirma as datas, primeiro para os escalados e depois para todos.

### 6. Resolver divergências

> **Para que serve:** decidir o que fazer quando o combinado com o parceiro não bate com o registrado.
> **Quem faz:** o supervisor (a palavra final é dele).

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Divergências.** Filtre por serviço (frete, free, Uber), tipo e situação. Cada linha mostra o que aconteceu, a **explicação do parceiro** (escrita no app dele) e a **decisão do supervisor**. | ![](img/painel/divergencias-tela.jpg) |
| 2 | **Clique em Registrar decisão** (ou Aceitar / Corrigir valor / Recusar, no frete) e escreva o motivo. | — |

> **Resultado esperado:** o Financeiro e o RH veem a decisão; o pagamento segue com o valor decidido.

### 7. Parâmetros do painel

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Parâmetros.** Ficam aqui: publicação dos anúncios (anunciar só com as datas confirmadas pelo Comercial), equipes fixas, restrições de equipe (pessoas que não podem trabalhar juntas), Uber automático, Free automático e Frete automático. | ![](img/painel/parametros-tela.jpg) |

### 8. Perguntar à Luísa

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Luísa · IA** e pergunte sobre as montagens (ex.: "o que deu errado nas montagens deste mês?"). Ela lê a escala e o relato que as equipes fazem no App do Montador. | ![](img/painel/luisa-tela.jpg) |

### Erros comuns e o que fazer

| Mensagem que aparece | O que quer dizer | O que fazer |
|---|---|---|
| Conflito na escala | A pessoa ou o caminhão já está em outro lugar no mesmo horário | Escolher outra pessoa/caminhão ou salvar mesmo assim |
| Sem caminhão | A etapa ainda não tem caminhão | Usar + Caminhão |
| Vaga aberta | Falta gente na equipe | Usar + Pessoa ou deixar o Free automático anunciar |
| Data e horário só mudam pelo pedido | O Painel não muda datas | Pedir ao Comercial para mudar no pedido |
| Aguardando confirmação do Comercial | O cliente ainda não confirmou as datas | Esperar a confirmação para anunciar |

### Confira se aprendeu

- [ ] Sei ler a escala de um dia na aba Equipes.
- [ ] Sei trocar o responsável, completar a equipe e escolher o caminhão.
- [ ] Sei pedir Uber para a equipe.
- [ ] Sei confirmar a entrega e a coleta.
- [ ] Sei acompanhar os freelancers pelo QR e o check-in.
- [ ] Sei registrar a decisão de uma divergência.

### Glossário

| Termo | O que quer dizer |
|---|---|
| Escala | Quem trabalha e em qual caminhão em cada etapa |
| Responsável | Líder da equipe naquela etapa |
| Vaga aberta | Lugar na equipe ainda sem pessoa |
| Free | Freelancer (pessoa de fora contratada por diária) |
| Check-in / Check-out | Chegada e saída registradas pelo QR no app |
| Desistência | Item que o cliente não quis receber no local |
| Divergência | Diferença entre o combinado e o registrado num serviço |
