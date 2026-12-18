# Central de Metas configurável

A entrada existente `Modulos/Chiavari/CentralMetas/central.html` agora reúne
Minhas metas, Indicadores e Histórico. A tela é responsiva e cria metas em três
etapas: indicador, objetivo e revisão. Busca, filtros por área/medida/escopo,
prévia com dados reais, rascunhos, duplicação, pausa e retomada estão disponíveis.

O catálogo inicial contém **92 indicadores em 13 áreas**, com fontes e cálculos
definidos em `Scripts/metas-indicadores.cjs`. Inclui Comercial, Produção,
Manutenção, Acervo, Estoque, Qualidade, Proteção de materiais, Pessoas,
Logística, Operação, Pós-venda, Compras e Financeiro. A interface explica o
significado, a fórmula, a fonte e as limitações de cada um.

Cada empresa escolhe suas metas. Elas podem acompanhar a empresa, um setor ou
uma pessoa, conforme o vínculo disponível na fonte. Uma atribuição ao autor de
uma inspeção ou ao criador de um pedido não significa responsabilidade pelo
defeito ou autoria histórica da venda. O catálogo explica essas diferenças.
Setores e pessoas vêm dos cadastros da empresa.

## Regras de avaliação

- Período explícito de até 367 dias, com datas incluídas, usando São Paulo para
  converter os registros com horário em dias.
- Objetivo mínimo, máximo ou faixa; valores, percentuais, quantidades, horas e
  dias, conforme o indicador.
- Amostra mínima configurável. Registros incompletos não entram na base válida.
  Ausência de registros fica como dados insuficientes, sem resultado, sem
  aprovação automática e fora do índice ponderado.
- O índice é a média do cumprimento das metas ativas com resultado e já
  iniciadas, ponderada pelos pesos. Metas no objetivo recebem 100%; mínimos
  abaixo do objetivo usam resultado/objetivo; máximos ultrapassados usam
  objetivo/resultado; faixas fora do objetivo recebem 0%. Todos os valores do
  índice ficam entre 0 e 100%.
- Dados e regras continuam consultáveis com evidências (até 50 registros
  recentes na tela); o cálculo considera todos os registros elegíveis.
- Rascunhos podem ser editados. Depois de ativar, a definição fica preservada;
  mudanças de objetivo/período/participantes são feitas por duplicação.
- Pausar retira a meta do índice e não recorta os registros do período.
- O fechamento só é permitido no fim do período, exige confirmação na tela e
  preserva uma fotografia da definição, do indicador e do resultado. A meta
  fechada não reabre. O histórico permite exportar resultados em CSV.
- Revisão otimista impede sobrescrever mudanças de outra pessoa. A chave de
  requisição torna a criação idempotente após falha de conexão.

As regras anteriores de bônus, comissões, pagamentos e premiações permanecem
acessíveis por **Bônus e fechamentos**, em `bonus.html`. Os registros anteriores
não são convertidos automaticamente em novas metas. As novas metas não geram
pagamentos nem descontos automáticos na folha.

## Segurança e implementação

A migração `20261216000600_central_metas_indicadores.sql` cria catálogo, planos,
auditoria e resultados congelados, além das RPCs. Tabelas internas e função de
leitura das fontes não são acessíveis diretamente ao navegador. As consultas
exigem sessão, vínculo com a empresa, 2FA e acesso à Central. Os resultados
também respeitam o acesso ao módulo de origem; valores comerciais exigem a
permissão de valores. Configurar/ativar/fechar exige edição das configurações da
empresa. A biblioteca mostra os indicadores restritos sem expor resultados.

As consultas são fixas e versionadas; nenhuma expressão SQL é recebida do
usuário. Não se cria nem altera informação operacional ao calcular uma meta.

Para reproduzir a migração após alterar o catálogo ou o núcleo:

```powershell
node Scripts/gerar-central-metas.cjs
```

Depois que essa migração foi aplicada, evoluções do banco devem usar uma nova
migração, preservando a versão já instalada e os resultados históricos.

## Validação

```powershell
node --test tests/central-metas-indicadores.test.cjs
node tests/central-metas-indicadores-browser.cjs
```

Os testes de banco executam todos os 92 indicadores em estrutura isolada, com
dados sintéticos, e verificam agregação, datas, amostra, escopos, revisão,
idempotência, permissões e fechamento imutável. O teste de navegador usa o
mesmo cálculo SQL isolado e percorre o fluxo completo em desktop e celular.
As 92 consultas também foram validadas nas fontes do PostgreSQL vinculado em
transação desfeita, sem criar registros de negócio. A migração foi aplicada e
registrada; o catálogo não cria metas ativas na empresa.

## Bônus e fechamentos

`bonus.html`, `bonus.css` e `bonus.js` usam os mesmos estilos e dimensões da
Central. A interface reúne apuração do mês, regras editáveis, fechamentos,
conferência de pagamentos e compras de premiação, com exportação em CSV.
Manutenção/supervisão, Operação e Almoxarifado aparecem em áreas separadas.
O fechamento financeiro existente abrange manutenção e supervisão. Os valores
da Operação e do Almoxarifado não são adicionados a ele pela interface.

`centralBonusContexto` informa as permissões e os setores com grupo de comissão.
`centralBonusPrevia` calcula a distribuição no servidor com o mesmo mecanismo
do fechamento. A assinatura SHA-256 da distribuição é enviada na confirmação;
se o recálculo divergir, a nova tela exige atualizar e revisar antes de fechar.
Permissões de RH, vínculo com a empresa e 2FA continuam conferidos no servidor.

Regras mostram as alterações antes da confirmação. Cada grupo de configuração
é gravado somente quando foi alterado. As APIs anteriores de configuração,
fechamento, pagamentos e premiações são reutilizadas. Se a gravação de vários
grupos falhar após um deles ser salvo, a tela informa a gravação parcial e
permite repetir a operação. Os critérios de manutenção continuam cadastrados
por mês do calendário; eles não distinguem anos. Isso é informado na tela.

O fechamento é definitivo e não significa pagamento. O registro de pagamento
é o total já pago por pessoa no mês, não uma nova parcela. Premiações permitem
incluir/editar/excluir compras, anexar fotos e acompanhar os saldos do ciclo.
Metas personalizadas continuam sem gerar pagamentos automáticos.

### Exemplos na Acervo Demonstração

`Scripts/semear-metas-demonstracao.cjs` tem destino fixo e confere o UUID e o
nome da empresa. Sem argumentos apenas informa o destino. Com `--aplicar`,
adiciona exemplos identificados como demonstração: seis colaboradores sem
acesso ao sistema, três itens próprios, O.S., registros de avaria e RH,
oito metas (incluindo rascunho e histórico), regras de bônus e um fechamento
de exemplo no ciclo de premiação anterior, com pagamento parcial e compra.
Salários fictícios são cifrados pelo cofre. O fechamento de exemplo é produzido
pela Edge Function real. O usuário técnico temporário é removido ao terminar.

As inserções usam identificadores estáveis e não sobrescrevem registros
existentes. A transação inicial é protegida por lock; o fechamento respeita
a unicidade por empresa/mês. Repetir o script não duplica os exemplos. Não
altera Chiavari nem outras empresas, não cria pedidos ou reservas e não
transfere dinheiro. Os exemplos persistem para exploração pela interface.

```powershell
node tests/bonus-browser.cjs
$env:RUN_CENTRAL_LIVE='1'
node tests/central-metas-live.cjs
$env:CENTRAL_DEMO_UI='1'
node tests/central-metas-telas-live.cjs
```

O teste local cobre apuração, regras, fechamento, pagamento parcial,
exportação, CRUD de premiações, leitura sem edição, falha/retentativa e
responsividade. Os testes opt-in usam usuários temporários, validam o cálculo
e os endpoints reais, inclusive bloqueio de prévia divergente. A inspeção
visual da demonstração usa apenas leituras dos dados persistidos.
