# Conferência geral do Acervo + Central de Ajuda (dez/2026)

Pedido do Jonatan (24/12/2026): fazer no Acervo o mesmo que foi feito na Tecnoweld — conferência geral do sistema em duas
etapas e depois a Central de Ajuda com as apostilas para imprimir. Este arquivo é a única fonte da verdade: cada sessão
começa lendo ele e termina atualizando a situação e o diário.

## Combinado
- Tudo testado na empresa **Acervo Demonstração** (`1844507d…`). Na **Chiavari** (em uso real) nada é criado, mudado ou apagado.
- Entrar como cada pessoa da demonstração por link mágico (`tests/conferencia/kit.cjs`, chave de serviço): nenhuma senha é trocada.
- Testes com o código do computador (`localhost:5599`, igual ao Live Server); publicação no fim de cada bloco de correções.
- Corrigir tudo o que for defeito, sem parar para avisar. Ideia de melhoria (algo novo) vai para "Melhorias para depois".
- Apostila: logo e identidade visual **da empresa de quem imprime** (muda de empresa para empresa).

## Etapa 1 — conferência geral (caminho principal)
| Bloco | O que | Situação |
|---|---|---|
| 1.1 | Varredura de todas as telas do menu com cada função (erros de tela, consultas que falham, sem acesso, telas vazias, rolagem lateral) | em andamento |
| 1.2 | Um pedido do começo ao fim com a conta de cada função: orçamento → pré-reserva → reservado (catálogo, 3D, contrato, financeiro, link) → triagem → expedição/carregamento → montagem (app) → entrega → coleta → descarregamento → volta às cegas → Gestão do acervo → posição final → contas → pós-venda | a fazer |
| 1.3 | Permissões: o que cada perfil vê e consegue fazer (e o que NÃO consegue) | feito |
| 1.4 | Velocidade e tempo real (telas que se atualizam sozinhas) | feito |
| 1.5 | Textos, mensagens de erro, telas vazias, próximo passo visível | feito |

## Etapa 2 — o que a primeira não olhou
| Bloco | O que | Situação |
|---|---|---|
| 2.1 | Pedido extra, cancelamento, pedido de vários dias (diárias), pré-reserva vencendo, importação de PDF | a fazer |
| 2.2 | Personalização → Produção (ordens) → Compras → Almoxarifado | Compras feito |
| 2.3 | Sublocação e central do parceiro | a fazer |
| 2.4 | Logística completa: escala automática, fretes (app do freteiro, relatório, divergências), Uber, free, câmeras, rastreamento | a fazer |
| 2.5 | Quando dá errado: divergências de contagem, avarias, O.S., controle de qualidade, ocorrências | a fazer |
| 2.6 | Financeiro completo: conciliação (Clara), cartões, CNPJs, fechamentos, DRE, ponto de equilíbrio, BV, posição final, relatórios | feito |
| 2.7 | RH (Gestão de Pessoas, freelancer), Central de Metas e bônus, Reuniões, Agenda, Ideia, Solicitações | a fazer |
| 2.8 | Apps do celular (Triagem, Expedição, Montador, Gerencial, Agentes, Câmera), app Android, site, Brindes, agentes de IA, WhatsApp/e-mail | a fazer |

## Etapa 3 — Central de Ajuda e apostilas
Padrão (igual Tecnoweld): capa de página inteira com logo e cor da empresa que imprime → Como usar + Sumário → Sobre este
módulo → lições (ficha Para que serve / Quem faz / Antes de começar; tabela Nº | O que fazer | Onde com print e retângulo
vermelho; Resultado esperado; Atenção) → Parâmetros que mudam o módulo → Para quem já domina → Erros comuns → Confira se
aprendeu → Glossário. Para nada ficar de fora: inventário de botões/abas/mensagens pelo código, tela real aberta, dados
de exemplo, roteiro de prints regerável, cruzamento item a item, revisão do PDF página por página.

## Diário
- 24/12: plano montado; kit de entrada por link mágico; varredura 1.1 feita (admin + 19 contas).
- 24/12: fluxo 1.2 (`tests/conferencia/fluxo-demo.cjs`, pedido 106): Comercial → Triagem → pagamento pelo caixa →
  carregamento → App do Montador (montagem) → entrega → desmontagem (1 Argus faltando) → coleta. Defeitos corrigidos:
  - pedido novo salvo como Reservado dava "travarPedido is not defined" e ficava em orçamento (grave, no ar desde 21/12);
  - Salvar logo depois de escolher a situação gravava a anterior;
  - Triagem aberta por `?pedido=` mostrava "Nenhum item" (itens em blocos de 22/12);
  - quem confere a Expedição sem permissão para concluir carregamento/entrega/coleta, bipar, encerrar e contar capas
    (`operacao_pode_expedir`, migrations 000600, 000800, 000900);
  - desmontagem travada: o servidor ainda exigia sacolas e lista assinada da montagem, que o app não pede desde nov
    (migration 001000);
  - fotos/nomes de itens, O.S., Compras, Complexidade e lista de funcionários sem acesso para quem tem as permissões novas
    (migrations 000200, 000300, 000400, 000500, 000700; view `funcionarios_publico`);
  - última locação consultando a tabela inexistente "locais"; cartão "Site: foto de cada estilo"; barra lateral da
    Triagem; transição do Almoxarifado; "#" no número da Expedição.
  - Coleta não vinha preenchida com a contagem do líder no app (a Entrega vinha): `coletaApp` em entregas-coletas.js.
  - Gestão do acervo: contagem geral e divergências exigiam "Editar itens"; permissão nova
    `estoque.acervo.divergencias` (copiada de quem tinha Editar itens) e a tela esconde os botões sem ela (migration 001100).
- 24/12: fluxo 1.2 completo: descarregamento (por caminhão, finalizado com pendência), triagem da volta às cegas com 2ª
  contagem, divergência resolvida (perda de 1 Argus, estoque 61→60), Posição final (cobrou R$ 1.060 de reposição),
  Pós-venda registrado. Versão 2026.12.24-1.
- 24/12: 1.3 permissões. Varredura das 19 contas + administrador e 13 tentativas diretas no banco de fazer algo fora da
  função (todas barradas). Corrigido: Painel Logístico em branco para quem só consulta o cronograma (Equipes abre só para
  leitura; Uber e disponibilidade do RH sem consulta de quem não tem planejamento); Conferência abre também para a
  Expedição; App do Montador só no menu de quem monta; ocorrências da separação sem erro para quem não tem acesso
  (001200); caminhões visíveis para quem consulta o cronograma/Expedição (001300); fotos da equipe para todos da empresa
  (001400). Nenhuma regra do banco usa permissão fora do catálogo.
- 24/12: 1.4 velocidade (`tests/perf-telas-live.cjs`, agora na demonstração). Ocorrências operacionais 5,0 → 2,3 s (o
  painel refazia o cálculo de todas as ocorrências ao abrir; a gravação e a rotina de 1 min já fazem: 001500); Painel
  Logístico 81 → 52 consultas (volume dos pedidos de uma vez, `operacao_volume_pedidos`, 001600; fotos dos decoradores
  numa consulta); Central de Metas 47 → 29 (fotos assinadas de uma vez); Gestão do acervo busca as Próximas saídas uma
  vez só (eram 3) e a pesquisa espera parar de digitar. As 45 tabelas que as telas acompanham estão no tempo real;
  conferido: mudança feita por outro aparece na Central de Pedidos em ~4,5 s. Fica: a consulta das Próximas saídas leva ~2 s.
- 24/12: 1.5 textos: lido o texto de todas as telas; só a Disponibilidade tinha "Manutencao/Disponivel" sem acento.
  Versão 2026.12.24-2.

- 24/12: 2.6 Financeiro (robô `tests/conferencia/financeiro-demo.cjs`, como a Patrícia): 19 abas abrem sem erro;
  trocar data, A pagar em parcelas com aprovação e programação, compra no cartão cai na fatura certa, conciliação OFX
  (Clara acertou as 3 linhas, desfazer reabre), caixa físico, limites e regras dos CNPJs, DRE e detalhamentos, cartão
  (fatura OFX), Painel do CFO e prévias dos 4 relatórios. Corrigido: a conciliação mostrava como "Pronta" sugestão
  que apontava para conta já paga (agora a Clara refaz antes); Fechamentos escondia o período com divergência de frete
  em aberto (só a bolinha); dados da demo com `pedido_numero` velho nas contas a receber (61 linhas).
- 24/12: 2.2 Compras (robô `tests/conferencia/compras-demo.cjs`): Camila conversa com a Carla → Vanessa cota (2
  fornecedores, propostas, comparativo, pedido de compra PC-3, pagamento) → André recebe sem XML com 2 rolos avariados →
  Vanessa decide a divergência com abatimento → a conta aparece em Fechamentos com o valor final. Corrigido: a Carla
  fechava o resumo sem perguntar o prazo; solicitação repetida não tinha como ser cancelada (`compras_galpao` ação
  `cancelar`, 001700; botão em Compras e em Minhas solicitações); cotar exigia vincular o material, contra a regra de
  vínculo opcional; o comparativo e a sugestão ignoravam o frete (R$ 138 + 25 de frete ganhava de R$ 148 sem frete);
  o abatimento virava crédito solto em vez de descontar da conta do próprio pedido (001800).

- 24/12: Almoxarifado (robô `tests/conferencia/almox-demo.cjs`, como o André): abas, entrada, saída com senha do
  solicitante, retirada e devolução de ferramenta, contagem mensal (cega → justificar → aprovar → concluir, resultado
  −R$ 27,20 conferido), separação para a produção (barra estoque insuficiente com mensagem clara), entrega de EPI.
  Corrigido: **Entrada e Saída ficavam escondidas para todo não administrador** (o controle de acesso geral não
  conhecia os nomes "Registrar entrada"/"Separar material" da tela copiada da Tecnoweld; `permissions.js` só trata chaves
  do Acervo); ler/digitar o código na Saída punha um item sem nome e valor zero (`resolve_warehouse_scan`, 001900);
  Saída só aceitava Pedido ou O.S. — EPI e material de uso geral exigiam um pedido inventado (novo destino "Uso
  interno / EPI", a entrega do EPI sai sozinha); foto das pessoas quebrada (caminho do bucket privado, agora assinada);
  compra automática do material da produção criava número novo cada vez que o estoque oscilava (reabre a mesma,
  002000); "kit" da separação para a produção virou "pacote" (no Acervo kit é conjunto de móveis).

- 24/12: RH (robô `tests/conferencia/rh-demo.cjs`, como a Simone): todas as abas da Gestão de Pessoas, programar
  férias (recusa passar do saldo), registrar exame (validade calculada), novo benefício (pede nome), ocorrência pelo
  Controle RH, desligamento (pede motivo, tira o acesso, abre o checklist) e reativar, admissão pelo cadastro.
  Corrigido: Pagamento de Freelancer mostrava "Pedido -" sem cliente e local para o RH (002100); Sofia dizia não saber
  as férias vencidas (passa a receber a situação calculada com a regra da aba Férias: 19 períodos, igual à tela);
  ocorrência gravava o responsável em branco (agora vem o nome de quem registra); reativar deixava o checklist de
  desligamento aberto em "Em andamento" (002200).

- 24/12: Produção (robô `tests/conferencia/producao-demo.cjs`, Gustavo/Luciana): fila, ordem, quantidade feita →
  conferência → próxima etapa → produção concluída; pedido sem material separado fica parado com o motivo.
  Corrigido: **toda ordem já iniciada passou a dizer "O Comercial alterou esta ordem" sem ter mudado nada** (uma coluna
  nova da importação, `importada_bestloc`, entrou no retrato da personalização; tirados também created_at/updated_at e
  normalizados os retratos guardados, 002300) — era o "Alteração aguardando revisão" dos pedidos 1 e 54; o motivo do
  bloqueio da etapa agora aparece escrito na linha (antes só ao passar o mouse). Demonstração: Gustavo e Luciana
  ficaram responsáveis por conferir pintura e forração (sem responsável, só o administrador conferia).

- 24/12: Central de Metas (`metas-demo.cjs`): metas, apuração, distribuição e premiações abrem sem erro. Corrigido: a
  compra da premiação passava do saldo do bônus sem aviso (agora pergunta).
- 24/12: Apps do celular (`app-demo.cjs`, 390px): Triagem, Expedição, Montagem, Meu bônus, Gerencial, Agentes, Avisos e
  Ajustes, sem rolagem lateral nem erro. Corrigido: **quem é de outra empresa via a logo, o nome e a foto da Chiavari**
  no app (cabeçalho, Ajustes, Meu bônus, Montador): agora é sempre a empresa de quem entrou; o cartão Catálogo e o item
  Site do menu só aparecem para a empresa dona do site.
- 24/12: Agentes de IA (`agentes-demo.cjs`, perguntas reais): Miguel e Luísa citavam datas fora do período perguntado
  (e a Luísa chamava equipes de "incompletas" sem ter o tamanho certo); Helena dizia "sem unidades livres" para peça
  bloqueada em contagem, e o catálogo do celular mostrava "Esgotado" no lugar de "Bloqueado · aguardando contagem".
  Clara e Sofia responderam certo.

- 24/12: Parâmetros (`parametros-demo.cjs`): as 16 abas abrem. Corrigido: Catálogo ("Empresa não identificada") e
  Produção (erro ao carregar) quando o sistema demorava mais de 10 s para identificar a empresa (espera agora 30 s).
- Publicado: versão 2026.12.24-4 (RH, Produção, Metas, apps e agentes).

### Noite de 25/12: pedidos diferentes de ponta a ponta (`noite.cjs`)
Cada cenário é um pedido com cliente, local, tipo, itens, ambientes, datas (um dia ou vários), forma de separar,
contrato, serviços, desconto e faltas diferentes (`.tmp/noite/cenario-N.json`). Defeitos achados e corrigidos:
- Triagem e Expedição não liam os Parâmetros da operação (regra de segurança só deixava a Logística ler): a Triagem
  dizia "liberada só 2 dias antes" com o parâmetro em 60. Migration `20261225000300`.
- Histórico de leituras da separação recusado para quem separa (pedia uma permissão que não existe). `20261225000600`.
- Triagem: Salvar não esperava a última quantidade terminar de gravar ("Ainda faltam itens" com a tela completa).
- Triagem: número digitado no momento em que a lista era redesenhada sumia (o navegador não considera o valor copiado
  como digitação e nunca gravava). Agora grava ao sair do campo.
- Triagem 1 clique: (1) com material de proteção no pedido nunca terminava (pedia a quantidade de capas, campo que
  a janela do 1 clique não tem): agora preenche o esperado; (2) Sim logo ao abrir não marcava nada (itens ainda não
  carregados); (3) a janela parecia parada enquanto gravava: botão travado com "Separando N de M…".
- Posição final: textos sem acento; o card de descontos lia o pedido direto (só quem é do Comercial podia).

## Melhorias para depois (avisar o Jonatan)
- App do Montador: salvar a conferência da entrega com menos que o previsto não pede confirmação (Triagem/desmontagem pedem).
- Escala automática deixou a desmontagem sem responsável quando todos os líderes estavam ocupados: só aparece
  "Responsável em aberto"; poderia avisar no Painel.
- Descarregamento por caminhão finaliza com pendência sem pedir 2ª contagem (a triagem da volta pede).
- Triagem da volta: dois avisos iguais empilhados ao concluir com divergência; o material de proteção continua editável
  depois de concluir.
- Cartão de crédito (fatura): compras aparecem em verde e o estorno em vermelho (cores trocadas).
- Nova cotação lista todos os fornecedores (transportadora, elétrica…), não só os de material; poderia filtrar pela categoria.
- Fornecedor com fechamento: o Comercial/Compras vê "Soma das parcelas" mas não pode dividir (correto), poderia esconder o campo.
- Almoxarifado: devolução de ferramenta é um clique, sem perguntar o estado da peça; entrada troca o custo pelo último valor (não faz média).
- Contagem: a lista de justificativas não separa as de falta e de sobra (dá para justificar sobra com "saída sem registro"); empresa nova começa sem justificativas e não consegue concluir a contagem até cadastrar.
- Carla/Compras não sugerem o material que já existe no Almoxarifado (a fita crepe pedida existia como EMB-002-01).
- Leitura de itens (`itens`) passou a ser aberta a todo funcionário ativo (precisava para fotos/nomes nas telas da
  operação); isso inclui custo e preços pela API. Decidir se separa as colunas de valores.
- RH: Pagamento de Freelancer mostra as iniciais no lugar da foto do cliente (o RH não lê o cadastro de clientes).
- Controle RH: avisos "Lançamento adicionado ao lote"/"Lote enviado" ainda são janelas do navegador, não o aviso do sistema;
  os tipos de ocorrência têm nomes diferentes entre o lançamento e os registros antigos.
- Produção: etapa "Aguardando conferência" sem ninguém com a permissão de conferir fica parada sem aviso; Parâmetros › Produção poderia avisar.
- Central de Pedidos: o botão Catálogo (F2) abre o site da Chiavari também para outras empresas.
- Agentes no app: a saudação usa o nome guardado na sessão; sem ele aparece só "Oi!".
- Admissão não abre o checklist de admissão sozinha (fica "sem checklist" até alguém iniciar).

## Dados de teste criados na demonstração
- Pedido 106 (entrega 25/12, coleta 27/12, Ateliê Flor de Lis, Villa Itaipava), 105 (fev/2027), 103 e 104 (orçamentos de
  teste, apagar no fim). Rodrigo forçado como responsável da desmontagem do 106 (conflito com o pedido 49).
