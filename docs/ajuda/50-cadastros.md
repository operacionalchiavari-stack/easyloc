---
grupo: Cadastros
rotulo: Clientes, locais, fornecedores, itens e personalizações
tela: CadastroClientes,CadastroLocais,CadastroFornecedores,CadastroItens,Personalizacoes
---
# Cadastros

## Sobre este módulo

Os cadastros são a base de todo o sistema. O pedido usa o **cliente** e o **local**. A triagem e o estoque usam os **itens**. Compras, fretes e sublocação usam os **fornecedores**. A produção usa as **personalizações**. Se um cadastro estiver incompleto, o erro aparece lá na frente, no pedido, na separação ou no pagamento.

Onde ficam:

| Cadastro | Menu |
|---|---|
| Clientes (decoradores) | Comercial → Cadastros → Cadastro de Clientes |
| Locais de evento | Comercial → Cadastros → Cadastro de Locais |
| Fornecedores e parceiros | Estoque → Cadastros → Cadastro de Fornecedores |
| Itens, componentes e kits | Estoque → Cadastros → Cadastro de Itens |
| Personalizações, tecidos e tintas | Estoque → Cadastros → Personalizações |

Todas as listas funcionam igual: pesquisa no topo, filtros, e clique na linha para abrir. O botão **Salvar** fica sempre no canto superior direito. O lápis (✎) libera a edição de um cadastro que abriu só para leitura.

> **Atenção:** o sistema não deixa cadastrar duas vezes o mesmo CPF/CNPJ. Antes de criar, pesquise pelo nome e pelo documento.

### 1. Cadastrar um cliente

> **Para que serve:** registrar o decorador (ou cliente final) que faz pedidos.
> **Quem faz:** o Comercial.
> **Antes de começar:** tenha nome, telefone, e-mail e endereço do cliente.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Pesquise** primeiro, para não duplicar. A pesquisa acha por nome, e-mail, telefone ou documento. | ![](img/clientes/busca.jpg) |
| 2 | **Clique em + Adicionar Cliente.** | ![](img/clientes/botao-adicionar.jpg) |
| 3 | **Preencha os dados:** foto (opcional, clique no quadro), tipo de pessoa, nome ou razão social, CPF/CNPJ, inscrição estadual, **telefone** e **e-mail** (obrigatórios) e status. | ![](img/clientes/novo-1.jpg) |
| 4 | **Acesso ao site:** se o cliente vai entrar no site para montar pedidos, ative e crie a senha. **Acesso exclusivo** libera o Módulo 3D e as fotos exclusivas do cliente. | — |
| 5 | **BV (comissão):** em "Recebe BV?", escolha Sim, o % sobre a locação, **por que recebe**, **quem negociou** e **quem aprovou** (os três são obrigatórios). | — |
| 6 | **Desconto fixo:** se o cliente tem um desconto combinado em todo pedido, informe o % e o motivo. Esse desconto entra sozinho no pedido. Não acumula com o BV. | ![](img/clientes/novo-2.jpg) |
| 7 | **Endereço:** digite e **escolha na lista do Google** (é ela que guarda a localização). Complete número e ponto de referência. | — |
| 8 | **Etiquetas:** marque estilo, canal, horário, orçamento e comportamento. Elas servem para filtrar e entender o cliente. | ![](img/clientes/novo-3.jpg) |
| 9 | **Salvar** no canto superior direito. | — |

> **Resultado esperado:** o cliente aparece na lista e já pode ser escolhido no pedido.

> **Dica:** trocar o telefone do cliente troca também o contato dos pedidos reservados dele que ainda vão acontecer.

| Nº | O que fazer | Onde |
|---|---|---|
| 10 | **Para alterar**, clique na linha. O cadastro abre com o lápis no topo para editar. O CPF/CNPJ aparece escondido; **Ver** mostra o número (só quem tem permissão, e fica registrado). | ![](img/clientes/registro-1.jpg) |
| 11 | **Equipes:** o botão **Equipes** (no topo da lista) junta a decoradora titular e as assistentes/sócias que fazem pedidos em nome dela. No cadastro aparece de quais equipes o cliente faz parte. | ![](img/clientes/registro-2.jpg) |

> **Atenção:** pedido de quem é de uma equipe usa o BV da **titular**. Se a pessoa estiver em mais de uma equipe, o pedido pergunta de qual é.

### 2. Cadastrar um local de evento

> **Para que serve:** registrar o salão, sítio ou espaço do evento, com tudo que a logística precisa saber para chegar.
> **Quem faz:** o Comercial.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Cadastro de Locais** e pesquise antes. Depois clique em **+ Adicionar Local**. | ![](img/locais/tela.jpg) |
| 2 | **Nome** e **endereço completo** são obrigatórios. Escolha o endereço na lista do Google. A distância do galpão (**KM do galpão**) é calculada sozinha e é usada no frete. | ![](img/locais/novo-1.jpg) |
| 3 | **Mapa:** confira o marcador. Se o ponto não for a entrada certa, arraste o marcador e use **Centralizar no endereço** para voltar. | — |
| 4 | **Etiquetas:** tipo de local, canal, horário, orçamento e **Observações** (rígido com horário, necessita baldeação, tem escadas, caminhão para em frente…). As observações de baldeação e escada mudam o cálculo da complexidade e o frete. | ![](img/locais/novo-2.jpg) |
| 5 | **Acesso ao local:** escreva as **particularidades** (ex.: "não pode passar caminhão em cima da grama") e envie **fotos e vídeos** da entrada e do caminho do caminhão até o evento. | — |
| 6 | **Salvar.** | — |

> **Resultado esperado:** as particularidades e as fotos aparecem nos dados do pedido, no Painel Logístico e no App do Montador.

### 3. Cadastrar um fornecedor ou parceiro

> **Para que serve:** registrar quem vende para a empresa (compras), quem faz frete, quem subloca móveis e outros prestadores.
> **Quem faz:** Compras, Financeiro ou Logística.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Cadastro de Fornecedores** e clique em **Adicionar fornecedor**. | ![](img/fornecedores/tela.jpg) |
| 2 | **Obrigatórios:** foto/logo, nome ou razão social, CNPJ/CPF, tipo e endereço (Google). Em "Locação de móveis" a foto é obrigatória (ela aparece em Sublocações). | ![](img/fornecedores/novo-1.jpg) |
| 3 | **Cobra por fechamento:** marque se o parceiro cobra tudo de uma vez por período. Escolha **Mensal**, **Quinzenal** ou **Semanal** e o dia em que o período termina. As contas dele passam a ser pagas juntas, em Financeiro → Fechamentos. | ![](img/fornecedores/novo-2.jpg) |
| 4 | **Forma e condição de pagamento** padrão, telefone, e-mail, responsável e o que ele fornece. | — |
| 5 | **Etiquetas** operacional, comercial e de logística. | — |
| 6 | **Login e senha:** para transportadora (entra no Cadastro de Fretes) e para parceiro de sublocação (entra na central do parceiro para confirmar reservas, avarias e cobranças). Marque **Acesso liberado**. | — |
| 7 | **Salvar fornecedor.** | — |

> **Atenção:** o caminhão de uma transportadora só gera frete se estiver ligado a ela em Logística → Caminhões.

### 4. Cadastrar um item, componente ou kit

> **Para que serve:** registrar cada móvel e peça do acervo.
> **Quem faz:** o Estoque.
> **Antes de começar:** entenda os três tipos:
> - **Item:** peça alugada sozinha (ex.: uma cadeira).
> - **Componente:** peça que só existe para compor um kit (ex.: almofada de um sofá modular). Não aparece no catálogo.
> - **Kit:** conjunto montado com componentes (ex.: sofá = corpo + almofadas). O estoque do kit vem das peças.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Cadastro de Itens.** Filtre por Itens, Componentes ou Kits e pesquise. Clique na linha para abrir. | ![](img/itens/tela.jpg) |
| 2 | **Adicionar item/componente** cria uma peça; **Montar kit** cria um kit com os componentes. | ![](img/itens/botao-adicionar.jpg) |
| 3 | **Dados gerais → Informações principais:** produto, especificação (nome do item), código (gerado sozinho), material, cor, descrição complementar. O nome completo é montado com esses campos e as medidas. | ![](img/itens/novo-1.jpg) |
| 4 | **Classificação:** categoria (obrigatória), subcategoria, família, grupo de separação, estilo e setor de estoque. | — |
| 5 | **Dimensões e cubagem:** largura (ou diâmetro), altura e profundidade em metros. O volume é calculado e usado na escala de equipe e no caminhão. | — |
| 6 | **Informações comerciais:** fornecedor, custo, valor de locação e valor de reposição (o que se cobra se a peça for perdida). | ![](img/itens/novo-2.jpg) |
| 7 | **Exibição no site:** se aparece no site/catálogo, se é a capa da categoria, se só é alugado dentro de um kit. | ![](img/itens/novo-3.jpg) |
| 8 | **Foto principal:** **Escolher** ou **Colar** a imagem; ajuste o enquadramento. Mais fotos na aba **Galeria** (detalhes e ambientadas). | — |
| 9 | **Salvar.** | — |

> **Atenção:** a **quantidade em estoque** não se digita aqui: ela entra pela compra (Compras) e por correções da Gestão do acervo.

| Nº | O que fazer | Onde |
|---|---|---|
| 10 | **Item já cadastrado:** as abas são **Dados gerais**, **Galeria**, **Kits** (de quais kits a peça faz parte), **Histórico** (entradas, saídas de locação, retornos, manutenção), **QR Code** (etiquetas de cada unidade para imprimir) e **3D com IA** (gerar o modelo 3D a partir da foto). | ![](img/itens/registro-1.jpg) |
| 11 | **Tabelas de preço:** mostra o valor do item em cada tabela (a ativa é a usada nos pedidos). | ![](img/itens/registro-2.jpg) |
| 12 | **Condições para a complexidade**, **Material de proteção** (capa ou caixa que acompanha a peça) e **Materiais do Almoxarifado** (parafusos, sargentos que vão junto no evento). | ![](img/itens/registro-3.jpg) |

### 5. Cadastrar uma personalização

> **Para que serve:** dizer que uma peça pode ser personalizada (pintura, forração…), com os materiais, as etapas da produção e o preço.
> **Quem faz:** o Estoque ou a Produção.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Personalizações** e clique em **Adicionar personalização**. | ![](img/personalizacoes/tela.jpg) |
| 2 | **Identificação:** Item/Kit ou Componente, tipo (Pintura, Forração…), complexidade e **dias de antecedência** (quantos dias antes do carregamento o material precisa estar pronto). Escolha o item. | ![](img/personalizacoes/registro-1.jpg) |
| 3 | **Observação para a equipe de produção** (aparece na ordem de produção) e **Descrição para o cliente** (aparece no pedido). | — |
| 4 | **Materiais utilizados:** escolha os materiais do Almoxarifado e a quantidade por peça. **+ Material escolhido pelo cliente (cartela)** liga um tecido ou tinta que o cliente escolhe no pedido. | — |
| 5 | **Etapas da produção:** etapa, setor, fase e horas por peça. Pelo menos uma etapa é obrigatória. | — |
| 6 | **Formação de preço:** custo de materiais, mão de obra e o preço sugerido pela margem. Pode usar um preço manual. | ![](img/personalizacoes/registro-2.jpg) |
| 7 | **Salvar.** | — |

> **Resultado esperado:** no pedido, o item passa a ter a opção "Personalização". Quando o pedido é reservado, a ordem de produção é criada sozinha e o material entra na reserva do Almoxarifado.

| Nº | O que fazer | Onde |
|---|---|---|
| 8 | **Tecidos e tintas (cartelas):** cada cartela tem as opções (código, nome, foto, preço por metro). Ligue cada opção a um material do Almoxarifado. Opção sem material vira uma **solicitação de compra** quando um pedido reservado a usa. | ![](img/personalizacoes/aba-tecidos-e-tintas.jpg) |

### Erros comuns e o que fazer

| Mensagem | O que quer dizer | O que fazer |
|---|---|---|
| "CPF/CNPJ já cadastrado" | Esse documento já existe. | Pesquise pelo documento e use o cadastro que já existe. |
| "Escolha o endereço na lista" | O endereço foi digitado sem escolher a sugestão do Google. | Digite de novo e clique numa sugestão. |
| Campo vermelho ao salvar | Falta um dado obrigatório. | Preencha o campo marcado. |
| Quantidade em estoque não editável | O estoque não muda pela tela. | Registre a compra em Compras ou corrija pela Gestão do acervo. |
| "Adicione pelo menos uma etapa" | A personalização precisa de etapas. | Inclua a etapa em Etapas da produção. |

### Confira se aprendeu

- [ ] Sei pesquisar antes de criar, para não duplicar.
- [ ] Sei por que o endereço precisa ser escolhido na lista do Google.
- [ ] Sei a diferença entre item, componente e kit.
- [ ] Sei por que o estoque não se digita no cadastro do item.
- [ ] Sei marcar um fornecedor que cobra por fechamento.
- [ ] Sei o que a personalização gera quando o pedido é reservado.

### Glossário

- **BV:** comissão do decorador sobre a locação.
- **Componente:** peça que só existe dentro de um kit.
- **Kit:** conjunto de componentes alugado como um móvel só.
- **Valor de reposição:** quanto se cobra do cliente se a peça não voltar.
- **Cartela:** lista de tecidos ou tintas que o cliente pode escolher.
- **Fechamento:** pagamento de tudo que o parceiro fez num período.
