---
grupo: Comercial
rotulo: Pedidos
tela: Pedidos/CentralPedidos,Pedidos/pedido.html
---
# Pedidos

## Sobre este módulo

O **pedido** é o coração do sistema. Tudo começa nele: o Comercial escolhe o cliente, as datas, o local e os móveis; o sistema calcula frete e montagem; você monta os pagamentos e o contrato. A partir do momento em que o pedido vira **Pré-reserva** ou **Reservado**, os móveis ficam guardados para aquela data e o pedido aparece no **Cronograma**, no **Painel Logístico**, na **Triagem** e no **Financeiro**.

Onde fica: menu **Comercial → Central de Pedidos**. O pedido abre numa tela própria, dividida em etapas (Dados do pedido, Catálogo, Ambientes e lista, Plantas, Financeiro e pagamentos, Contrato, Pedido e Histórico).

As três situações que mais importam:

| Situação | O que quer dizer | Reserva os móveis? |
|---|---|---|
| Orçamento | Proposta enviada ao cliente. Os preços acompanham a tabela de preços do ano do evento. | Não |
| Pré-reserva | O cliente está decidindo. Os móveis ficam guardados até a data de validade escolhida. | Sim, até a validade |
| Reservado | Pedido fechado. Entra na operação (triagem, carregamento, entrega) e no Financeiro. | Sim |

> **Atenção:** a partir da Pré-reserva o pedido fica **congelado**: os preços dos móveis, as regras de frete e montagem e os dados da empresa não mudam mais, mesmo que a tabela de preços mude depois.

### 1. Conhecer a Central de Pedidos

> **Para que serve:** achar qualquer pedido, ver em que etapa ele está e abrir.
> **Quem faz:** o Comercial (e quem tiver a permissão "Central de Pedidos").
> **Antes de começar:** entre no sistema com o seu usuário.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Comercial → Central de Pedidos.**<br>Cada linha é um pedido: número (cartão vermelho), cliente com a foto, local, data do evento, entrega, coleta, o **fluxo** (de 1 Comercial a 10 Finalizado), o valor com o **% pago** e as ações. | ![](img/pedido/central-tela.jpg) |
| 2 | **Use as abas para filtrar.** Todos, Reservado, Pré-reserva (avisa as que estão vencendo), Orçamento, Catálogo (pedidos enviados pelos decoradores), **Confirmar datas**, Ocorrências da separação e Finalizados. A bolinha vermelha mostra quantos precisam de atenção. | ![](img/pedido/central-abas.jpg) |
| 3 | **Pesquise** pelo número do pedido, nome do cliente ou local. A pesquisa vale para todos os pedidos, não só para os que aparecem na tela. | ![](img/pedido/central-pesquisa.jpg) |
| 4 | **Leia o fluxo.** O número em azul é a etapa atual; o verde com ✓ já foi feito. Embaixo aparece a validade da pré-reserva ("Vence em 2 dias", "Válida até 30/12"). | ![](img/pedido/central-fluxo.jpg) |
| 5 | **Ações da linha:** WhatsApp do cliente, **Ver o pedido** (o documento) e **Equipe e veículos** (quem vai trabalhar e as placas, para mandar ao cliente ou ao local). | ![](img/pedido/central-acoes.jpg) |
| 6 | **Filtros** abre a busca detalhada (cliente, local, situação, período). | ![](img/pedido/central-filtros.jpg) |
| 7 | **Clique na linha** para abrir o pedido. Clicar no nome do cliente ou do local abre o cadastro deles. | — |

> **Resultado esperado:** você achou o pedido e sabe em que etapa ele está.

> **Dica:** a lista mostra 20 pedidos e carrega mais conforme você desce a tela. Não precisa trocar de página.

### 2. Começar um pedido novo

> **Para que serve:** registrar um orçamento ou um pedido com cliente, datas e local.
> **Quem faz:** o Comercial.
> **Antes de começar:** o cliente e o local precisam estar cadastrados (Comercial → Cadastros). Se não estiverem, dá para cadastrar na hora.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Clique em Novo Pedido** na Central. O pedido já ganha um número (aparece no canto direito, "PEDIDO 107"), mas só é gravado quando você clicar em **Salvar**. | ![](img/pedido/central-novo.jpg) |
| 2 | **Escolha o cliente.** Digite o nome e escolha na lista. A foto e as etiquetas do cadastro (estilo, canal, horário…) aparecem no topo; o telefone vem preenchido. | ![](img/pedido/dados-cliente.jpg) |
| 3 | **Preencha as datas.** Primeiro a **data do evento**; depois **entrega** (data e horário) e **coleta** (data e horário). A entrega não pode ser depois do evento e a coleta não pode ser antes. "Coletar no dia do evento" copia a data. A tabela de preços usada aparece embaixo da data do evento (a do ano do evento). | ![](img/pedido/dados-datas.jpg) |
| 4 | **Evento de vários dias:** clique em **Vários dias** e informe o primeiro e o último dia. Aparece o campo **Diárias** (dias entre o primeiro e o último), que multiplica só a locação dos móveis. | ![](img/pedido/dados-varios-dias.jpg) |
| 5 | **Escolha o tipo de evento** (Casamento, Aniversário, 15 Anos, Corporativo…). | ![](img/pedido/dados-tipo.jpg) |
| 6 | **Escolha o local** digitando o nome e clicando na lista. O endereço, as condições (baldeação, escada, caminhão perto…), as particularidades e as fotos de acesso aparecem embaixo, com o mapa. Local novo: **+ Cadastrar como novo local**. | ![](img/pedido/dados-local.jpg) |
| 7 | **Escreva as observações** de entrega, de coleta e de separação (o que a equipe precisa saber). Elas vão para o Painel Logístico, o App do Montador e a Triagem. | ![](img/pedido/dados-obs.jpg) |
| 8 | **Avance pelas etapas** clicando no nome delas no topo (ou Alt 1 a 7). Sem cliente, local e datas o sistema não deixa abrir o catálogo, porque não tem como calcular a disponibilidade. | ![](img/pedido/dados-etapas.jpg) |

> **Resultado esperado:** os dados do pedido estão completos e o catálogo libera os móveis com a disponibilidade daquelas datas.

> **Atenção:** para **salvar** são obrigatórios: cliente, telefone, tipo de evento, local, data do evento, entrega (data e horário) e coleta (data e horário). Só as observações podem ficar em branco.

### 3. Escolher os móveis no Catálogo

> **Para que serve:** colocar os móveis no pedido já sabendo se estão disponíveis nas datas.
> **Quem faz:** o Comercial.
> **Antes de começar:** os dados do pedido precisam estar preenchidos.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra a etapa Catálogo.** Aparecem as categorias. No canto direito, a pílula **Ambiente** diz em que ambiente os móveis vão entrar (Cerimônia, Lounge, Bar…) e quantas peças já estão nele. | ![](img/pedido/cat-tela.jpg) |
| 2 | **Pesquise** pelo nome, cor, material ou código (F4 leva direto à pesquisa). As palavras podem estar em qualquer ordem. | ![](img/pedido/cat-pesquisa.jpg) |
| 3 | **Filtre** por estilo, material ou personalizáveis. | ![](img/pedido/cat-filtro.jpg) |
| 4 | **Troque de ambiente** clicando na pílula Ambiente: dá para escolher outro, criar um novo (tecla **+**) ou renomear. | ![](img/pedido/cat-ambiente.jpg) |
| 5 | **Abra uma categoria.** Cada cartão mostra a foto, as medidas, o preço da tabela do ano, o **estoque** e o **disponível no período** (entrega até coleta). "Esgotado no período" em vermelho = não há peças livres; "Bloqueado · em contagem" = o estoque está contando aquela peça. | ![](img/pedido/cat-categoria.jpg) |
| 6 | **Coloque no pedido:** passe o mouse no cartão e clique em **+** (soma 1) ou no número / **Qtd.** para digitar a quantidade. | ![](img/pedido/cat-qtd.jpg) |
| 7 | **Digite a quantidade e aperte Enter.** Zero tira o item do ambiente. Se pedir mais do que está livre, o sistema avisa e não coloca. | ![](img/pedido/cat-qtd-janela.jpg) |

> **Resultado esperado:** os móveis aparecem no ambiente com a quantidade certa e o contador da pílula Ambiente aumenta.

> **Dica:** dentro de uma categoria, as setas do teclado andam pelos cartões e o Enter abre a quantidade. Móvel com várias cores pergunta "Qual cor?" antes.

> **Atenção:** item que é **Componente** (peça de um kit) não aparece no catálogo. Use **+ Componente** na Lista Completa.

### 4. Conferir a Lista Completa (ambientes e itens)

> **Para que serve:** revisar tudo o que vai no evento, ambiente por ambiente, e acrescentar o que não está no catálogo.
> **Quem faz:** o Comercial.
> **Antes de começar:** ter colocado pelo menos um móvel.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Ambientes e lista.** Cada ambiente mostra os itens com foto, medidas, código, reposição (valor da peça se for perdida), valor unitário e total. À direita fica a foto renderizada do ambiente, quando houver. | ![](img/pedido/lista-tela.jpg) |
| 2 | **+ Ambiente** cria um ambiente novo (vazio). O lápis renomeia e a lixeira exclui o ambiente. | ![](img/pedido/lista-ambiente.jpg) |
| 3 | **Mude a quantidade** direto na caixa e saia do campo. O × tira o item. Embaixo de cada item dá para escrever uma observação. | ![](img/pedido/lista-qtd.jpg) |
| 4 | **Reorganize arrastando** pela alça ⠿: muda a ordem do item, leva para outro ambiente (o ambiente de destino fica tracejado) ou muda a ordem dos ambientes. | ![](img/pedido/lista-arrastar.jpg) |
| 5 | **Sublocação** busca itens das empresas parceiras (entram com o nome que o cliente vê). **+ Componente** busca peças avulsas. **+ Serviço** coloca serviços adicionais (montagem extra, baldeação, limpeza…). | ![](img/pedido/lista-botoes.jpg) |
| 6 | **Serviço que vai para o cronograma** (montagem extra, desmontagem extra) pede **data e horário**: o pedido não salva sem eles. | ![](img/pedido/lista-servicos.jpg) |
| 7 | **Renderizar com IA** transforma os prints 3D do pedido em fotos realistas (para isso, monte a composição no **3D**, botão no topo, e use "Adicionar ao projeto"). | ![](img/pedido/lista-ia.jpg) |

> **Resultado esperado:** a lista está igual ao que o cliente pediu, ambiente por ambiente.

> **Atenção:** a faixa vermelha "Há peças aguardando contagem no estoque" avisa que alguma peça está bloqueada até o estoque terminar a contagem. Ela só pode ser reservada depois. Em pedido já reservado, a quantidade que já estava reservada não é bloqueada.

> **Dica:** no campo **N jogos** da foto renderizada, mudar de 1 para 3 soma 2 vezes cada móvel da foto no ambiente.

### 5. Montar as plantas

> **Para que serve:** mostrar à equipe de montagem o que vai em cada lugar do salão.
> **Quem faz:** o Comercial.
> **Antes de começar:** tenha a imagem da planta baixa (PNG ou JPEG) e, de preferência, as fotos renderizadas dos ambientes.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Plantas.** | ![](img/pedido/plantas-tela.jpg) |
| 2 | **Clique em + Nova planta** e escolha a imagem. | ![](img/pedido/plantas-nova.jpg) |
| 3 | **Clique em cada ponto da planta** e escolha o formato (a foto renderizada) daquele lugar. A legenda sai com as fotos. Na coluna da esquerda você ajusta o tamanho da planta, da imagem e das fotos, e pode **mover a planta**. | — |

> **Resultado esperado:** a planta aparece no documento do pedido (aba Pedido e PDF), uma página por planta.

### 6. Financeiro e pagamentos

> **Para que serve:** conferir frete e montagem, aplicar descontos e montar a programação de pagamento do cliente.
> **Quem faz:** o Comercial.
> **Antes de começar:** itens, local e datas preenchidos (o frete depende da distância e do volume).

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Financeiro e pagamentos.** No topo ficam **Montagem**, **Frete** e o **Resumo do pedido**; embaixo, BV do decorador e Desconto no pedido. | ![](img/pedido/fin-tela.jpg) |
| 2 | **Montagem** é calculada pelos ajudantes e caminhões do frete, com o desconto automático da empresa (Parâmetros). | ![](img/pedido/fin-montagem.jpg) |
| 3 | **Frete** é calculado pelo volume (m³) e pela distância do galpão. Clique na caixa **Distância** para corrigir o km. | ![](img/pedido/fin-frete.jpg) |
| 4 | **Ajustar** troca o valor calculado por um valor seu. É obrigatório escrever o motivo; "Voltar ao automático" desfaz. (Só aparece para quem tem a permissão em Parâmetros.) | ![](img/pedido/fin-ajustar.jpg) |
| 5 | **BV do decorador** mostra a comissão pela regra do cadastro do cliente. Dá para dividir entre a titular e pessoas da equipe, ou marcar "BV negociado diferente neste pedido" (com o motivo). | ![](img/pedido/fin-bv.jpg) |
| 6 | **Desconto no pedido**: escreva o valor em locação, frete, montagem ou customização. Marque "Mostrar este desconto no pedido" para ele aparecer no documento. | ![](img/pedido/fin-desconto.jpg) |
| 7 | **Confira o Resumo do pedido**: locação, descontos, customizações, sublocados, frete, montagem e o total. | ![](img/pedido/fin-resumo.jpg) |
| 8 | **Monte os pagamentos.** "Falta distribuir" mostra quanto do total ainda não está em nenhuma parcela. | ![](img/pedido/fin-pagamentos.jpg) |
| 9 | **+ Parcela** acrescenta um pagamento. Em cada linha: vencimento, valor, forma (PIX, cartão, transferência, boleto, dinheiro) e o ícone de cobrança (QR do PIX). | ![](img/pedido/fin-parcela.jpg) |
| 10 | **O botão +** ao lado de BV e Crédito abate do pedido um BV ou um crédito que o cliente já tem. | ![](img/pedido/fin-abatimento.jpg) |
| 11 | **Observação para o Financeiro**: escreva o que foi combinado (ex.: entrada em dinheiro na entrega). O Financeiro vê no A receber. | ![](img/pedido/fin-obs.jpg) |

> **Resultado esperado:** aparece "✓ Distribuído" e o Falta distribuir fica em R$ 0,00.

> **Atenção:** o pedido **não salva** com valor faltando distribuir, passando do total ou com parcela sem vencimento, valor ou forma. Parcela já paga fica travada (selo "Pago") e não pode ser mudada nem removida.

### 7. Contrato e clientes finais

> **Para que serve:** gerar o contrato de locação com os dados certos de quem contrata.
> **Quem faz:** o Comercial.
> **Antes de começar:** ter o modelo de contrato cadastrado (Comercial → Contratos) e os dados do cliente final (nome e CPF/CNPJ).

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Contrato** e responda **Este pedido tem contrato?** Com "Não", o pedido segue sem contrato e sem clientes finais. | ![](img/pedido/contrato-pergunta.jpg) |
| 2 | **Com "Sim"**, à esquerda cadastre os **clientes finais** (nome completo, CPF ou CNPJ, RG, telefone, e-mail, endereço) e, à direita, aparece o contrato já preenchido. Dá para editar o texto deste pedido, restaurar o modelo, visualizar, imprimir e gerar PDF. | ![](img/pedido/contrato-tela.jpg) |

> **Atenção:** pedido **Reservado** com contrato exige pelo menos um cliente final com nome e CPF/CNPJ válido.

### 8. O documento do pedido (imprimir, PDF e link)

> **Para que serve:** mandar ao cliente o pedido bonito, com fotos, valores e a forma de pagar.
> **Quem faz:** o Comercial.
> **Antes de começar:** salve o pedido (o link do cliente só existe depois de salvo).

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra a etapa Pedido.** Aparece o documento como o cliente vai receber: logo da empresa, situação (Orçamento, Pré-reserva até…, Reservado), local, datas, os ambientes com os itens, o resumo e a programação de pagamento. | ![](img/pedido/doc-tela.jpg) |
| 2 | **Escolha o formato:** "Fotos no final" (em pé) ou "Horizontal · fotos ao lado". | ![](img/pedido/doc-layout.jpg) |
| 3 | **Mostrar no pedido:** marque ou desmarque Renderizações e Planta. | ![](img/pedido/doc-mostrar.jpg) |
| 4 | **Link do pedido** mostra o endereço e o código para o cliente abrir o pedido no celular e pagar por PIX. | ![](img/pedido/doc-link.jpg) |
| 5 | **Imprimir** ou **Gerar PDF** (no PDF, escolha "Salvar como PDF" na janela da impressora). | ![](img/pedido/doc-pdf.jpg) |

> **Resultado esperado:** o cliente recebe o PDF ou o link com o pedido completo.

> **Dica:** em Orçamento, o documento traz um aviso azul dizendo que os móveis ainda não estão reservados; em Pré-reserva, um aviso amarelo com a validade. O texto desses avisos é editado em Parâmetros → Comercial.

### 9. Mudar a situação e salvar

> **Para que serve:** transformar o orçamento em pré-reserva ou reserva (ou cancelar) e gravar o pedido.
> **Quem faz:** o Comercial.
> **Antes de começar:** todos os dados obrigatórios e os pagamentos distribuídos.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Escolha a situação** no canto esquerdo: Orçamento, Pré-reserva, Reservado ou Cancelado. | ![](img/pedido/dados-situacao.jpg) |
| 2 | **Pré-reserva pede a validade** ("Até"): data em que a reserva termina se o cliente não confirmar. Pré-reserva vencida continua segurando os móveis e aparece em vermelho na Central. | — |
| 3 | **Cancelar** pede o motivo (lista de Parâmetros → Comercial). "Outro motivo" exige uma observação. | — |
| 4 | **Clique em Salvar** (ou Ctrl+S). Se algo estiver faltando, o sistema leva você até o campo e explica. | ![](img/pedido/dados-salvar.jpg) |
| 5 | **E-mail ao cliente:** depois de salvar, o sistema pode perguntar "Deseja enviar um e-mail de confirmação?" (se os e-mails estiverem ligados em Parâmetros → E-mails). | — |

> **Resultado esperado:** o pedido aparece na Central com a nova situação. Reservado entra no Cronograma, no Painel Logístico e no A receber do Financeiro.

> **Atenção:** se faltar estoque para reservar, o sistema não salva e diz qual peça e quantas faltam. Diminua a quantidade, troque a peça ou use uma sublocação.

> **Dica:** se você fechar a tela sem salvar, o sistema guarda um rascunho **neste computador**. Ao abrir o mesmo pedido de novo ele pergunta "Recuperar alterações?". Sim traz o que você tinha feito; Não descarta.

### 10. Ver o histórico do pedido

> **Para que serve:** saber quem mudou o quê e quando.
> **Quem faz:** qualquer pessoa que veja o pedido.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra a etapa Histórico.** Cada linha mostra a data, quem fez e o que mudou (situação, datas, itens, valores, pagamentos, contrato, conferências). | ![](img/pedido/historico-tela.jpg) |

### 11. Pedido extra (itens a mais depois de fechado)

> **Para que serve:** acrescentar móveis a um pedido que já foi reservado ou entregue, sem mexer no pedido original.
> **Quem faz:** o Comercial.
> **Antes de começar:** o pedido principal precisa estar Reservado e a coleta ainda não pode ter começado.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **No pedido principal, clique em + Pedido extra** (ao lado do nome do cliente). | — |
| 2 | **Escolha os itens** no catálogo como num pedido normal. Cliente, local, data do evento e coleta vêm do principal e ficam travados; a entrega do extra pode ser até a coleta. | — |
| 3 | **Monte os pagamentos do extra** e salve. Ele ganha o número do principal com barra (ex.: 61/2). | — |

> **Resultado esperado:** o extra aparece na Central logo abaixo do principal, ligado por uma linha. Da coleta em diante, ele segue junto com o principal.

### 12. Pedido que já está na operação

> **Para que serve:** entender por que alguns campos ficam travados.

Quando a Triagem começa a separar (ou o carregamento começa), **os itens e os dados do pedido ficam travados**: aparecem como texto, sem caixa para editar. Continuam livres: plantas, financeiro e pagamentos, contrato, sublocados e serviços. Para mudar itens, a Triagem precisa **devolver o pedido ao Comercial**.

### Atalhos de teclado

| Tecla | O que faz |
|---|---|
| Alt 1 a Alt 7 | Vai para a etapa (Dados, Catálogo, Ambientes e lista, Plantas, Financeiro, Contrato, Pedido) |
| Alt → / Alt ← | Próxima / anterior etapa |
| F2 | Abre o catálogo |
| F4 | Vai para a pesquisa do catálogo |
| + | Cria um ambiente novo |
| Alt M | Abre o 3D |
| Ctrl S | Salva |
| F1 | Mostra todos os atalhos |

### Erros comuns e o que fazer

| Mensagem que aparece | O que quer dizer | O que fazer |
|---|---|---|
| Informe o local do evento (ou outro campo) | Falta um dado obrigatório | Preencha o campo indicado e salve de novo |
| Falta distribuir R$ … | A soma das parcelas é menor que o total | Acerte os valores ou use + Parcela |
| Passou R$ … | A soma das parcelas é maior que o total | Diminua alguma parcela |
| Faltam N unidades de … | Não há estoque livre nas datas | Diminua a quantidade, troque a peça ou faça sublocação |
| Aguardando contagem no estoque | A peça está bloqueada pela contagem geral | Fale com o estoque ou escolha outra peça |
| Itens travados | O pedido já está com a operação | Peça à Triagem para devolver ao Comercial |
| Pré-reserva sem data | Pré-reserva precisa de validade | Preencha o "Até" |
| Recuperar alterações? | Existe um rascunho não salvo neste computador | Sim para continuar de onde parou; Não para descartar |

### Confira se aprendeu

- [ ] Sei achar um pedido na Central pela pesquisa e pelas abas.
- [ ] Sei criar um pedido com cliente, datas e local.
- [ ] Sei colocar móveis pelo catálogo, em ambientes diferentes.
- [ ] Sei incluir componente, sublocação e serviço na Lista Completa.
- [ ] Sei conferir frete, montagem e descontos.
- [ ] Sei distribuir os pagamentos até aparecer "Distribuído".
- [ ] Sei gerar o PDF e o link do pedido.
- [ ] Sei transformar orçamento em pré-reserva e em reservado.
- [ ] Sei criar um pedido extra.

### Glossário

| Termo | O que quer dizer |
|---|---|
| Orçamento | Proposta sem reserva de móveis |
| Pré-reserva | Reserva com validade, enquanto o cliente decide |
| Reservado | Pedido fechado, que entra na operação |
| Ambiente | Parte do evento (Cerimônia, Lounge, Bar…) onde ficam os móveis |
| Disponível no período | Peças livres entre a entrega e a coleta |
| Reposição | Valor cobrado se a peça for perdida ou danificada |
| Componente | Peça que faz parte de um kit e não é alugada sozinha no catálogo |
| Sublocação | Item alugado de uma empresa parceira |
| BV | Comissão do decorador sobre a locação |
| Diárias | Número de dias cobrados num evento de vários dias |
| Pedido extra | Itens a mais de um pedido já fechado (número com barra) |
