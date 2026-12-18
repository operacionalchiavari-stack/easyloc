// Catálogo auditável: cada indicador tem significado, período, atribuição e SQL
// fixos. Nenhuma fórmula SQL é recebida da interface ou configurada pelo cliente.
const indicadores = [];
const fontes = {
  comercial: {
    area: 'Comercial',
    fonte: 'Pedidos',
    from: 'separacoes_pedidos t left join funcionarios_acesso f on f.id=t.criado_por and f.empresa_id=t.empresa_id',
    pessoa: 't.criado_por',
    setor: 'f.setor',
    dia: "(t.criado_em at time zone 'America/Sao_Paulo')::date",
    ref: 't.id::text',
    descricao: "'Pedido '||t.numero_pedido",
    permissao: 'comercial.pedidos.visualizar',
  },
  contatos: {
    area: 'Comercial',
    fonte: 'Acompanhamentos comerciais',
    from: 'comercial_contatos t left join funcionarios_acesso f on f.id=t.autor_id and f.empresa_id=t.empresa_id',
    pessoa: 't.autor_id',
    setor: 'f.setor',
    dia: "(t.criado_em at time zone 'America/Sao_Paulo')::date",
    ref: 't.id::text',
    descricao: "'Contato comercial registrado'",
    permissao: 'comercial.pedidos.visualizar',
  },
  retornos: {
    area: 'Comercial',
    fonte: 'Retornos agendados',
    from: 'comercial_retornos t left join funcionarios_acesso f on f.id=t.responsavel_id and f.empresa_id=t.empresa_id',
    pessoa: 't.responsavel_id',
    setor: 'f.setor',
    dia: 't.prazo',
    ref: 't.id::text',
    descricao: "'Retorno com prazo em '||t.prazo::text",
    permissao: 'comercial.pedidos.visualizar',
  },
  producao: {
    area: 'Produção',
    fonte: 'Etapas de produção',
    from: 'producao_etapas t',
    pessoa: 't.responsavel',
    setor: 't.setor',
    dia: "(t.concluida_em at time zone 'America/Sao_Paulo')::date",
    ref: 't.id::text',
    descricao: 't.nome',
    permissao: 'producao.ordens.visualizar',
  },
  os: {
    area: 'Manutenção',
    fonte: 'Ordens de serviço do acervo',
    from: 'acervo_os t',
    pessoa: 't.concluido_por',
    setor: 't.setor',
    dia: "(t.concluido_em at time zone 'America/Sao_Paulo')::date",
    ref: 't.id::text',
    descricao: "'O.S. '||t.numero::text",
    permissao: 'estoque.itens.visualizar',
  },
  acervo: {
    area: 'Acervo',
    fonte: 'Registros da Gestão do acervo',
    from: 'acervo_retornos t',
    pessoa: null,
    setor: null,
    dia: "(t.criado_em at time zone 'America/Sao_Paulo')::date",
    ref: 't.id::text',
    descricao: "'Registro do acervo: '||t.tipo",
    permissao: 'estoque.itens.visualizar',
  },
  qualidade: {
    area: 'Qualidade',
    fonte: 'Inspeções de qualidade',
    from: 'qualidade_inspecoes t left join funcionarios_acesso f on f.id=t.criado_por and f.empresa_id=t.empresa_id',
    pessoa: 't.criado_por',
    setor: 'f.setor',
    dia: "(t.criado_em at time zone 'America/Sao_Paulo')::date",
    ref: 't.id::text',
    descricao: "'Inspeção: '||coalesce(t.dados->>'status','sem resultado')",
    permissao: 'estoque.itens.visualizar',
  },
  inventario: {
    area: 'Estoque',
    fonte: 'Itens de inventários aprovados',
    from: 'acervo_inventario_itens t join acervo_inventarios inv on inv.id=t.inventario_id and inv.empresa_id=t.empresa_id left join funcionarios_acesso f on f.id=t.contado_por and f.empresa_id=t.empresa_id',
    pessoa: 't.contado_por',
    setor: 'f.setor',
    dia: "(inv.aprovado_em at time zone 'America/Sao_Paulo')::date",
    ref: "t.inventario_id::text||':'||t.item_id::text",
    descricao: "'Contagem aprovada: '||inv.nome",
    permissao: 'estoque.itens.visualizar',
    where: "inv.status='aprovado'",
  },
  protecao: {
    area: 'Proteção de materiais',
    fonte: 'Conferências de capas e caixas concluídas',
    from: 'capas_contagens t left join funcionarios_acesso f on f.id=t.usuario_id and f.empresa_id=t.empresa_id',
    pessoa: 't.usuario_id',
    setor: 'f.setor',
    dia: "(t.concluida_em at time zone 'America/Sao_Paulo')::date",
    ref: 't.id::text',
    descricao: "'Conferência de proteção: '||t.etapa",
    permissao: 'estoque.itens.visualizar',
    where: 't.concluida_em is not null',
  },
  rh: {
    area: 'Pessoas',
    fonte: 'Ocorrências registradas no RH',
    from: 'controle_rh_ocorrencias t',
    pessoa: 't.funcionario_id',
    setor: 't.setor',
    dia: 't.data_ocorrencia',
    ref: 't.id::text',
    descricao: 't.tipo',
    permissao: 'rh.ocorrencias.visualizar',
  },
  apontamentos: {
    area: 'Logística',
    fonte: 'Apontamentos de execução',
    from: 'operacao_apontamentos t join operacao_etapas e on e.id=t.etapa_id and e.empresa_id=t.empresa_id left join funcionarios_acesso f on f.id=t.funcionario_id and f.empresa_id=t.empresa_id',
    pessoa: 't.funcionario_id',
    setor: 'f.setor',
    dia: "(t.inicio at time zone 'America/Sao_Paulo')::date",
    ref: 't.id::text',
    descricao: 'e.nome',
    permissao: 'logistica.cronograma.visualizar',
  },
  campo: {
    area: 'Logística',
    fonte: 'Registros de campo',
    from: 'operacao_registros t',
    pessoa: null,
    setor: null,
    dia: "(t.criado_em at time zone 'America/Sao_Paulo')::date",
    ref: 't.id::text',
    descricao: "'Registro: '||t.tipo",
    permissao: 'logistica.cronograma.visualizar',
  },
  operacionais: {
    area: 'Operação',
    fonte: 'Ocorrências operacionais automáticas',
    from: 'operacao_casos_automaticos t',
    pessoa: null,
    setor: null,
    dia: "(t.primeira_deteccao at time zone 'America/Sao_Paulo')::date",
    ref: 't.id::text',
    descricao: "coalesce(t.dados->>'descricao','Ocorrência operacional')",
    permissao: 'geral.ocorrencias.visualizar',
    where: "coalesce(t.dados->>'status','') not in ('cancelada','em_revisao')",
  },
  posvenda: {
    area: 'Pós-venda',
    fonte: 'Contatos do pós-venda',
    from: 'posvenda_contatos t left join funcionarios_acesso f on f.id=t.feito_por and f.empresa_id=t.empresa_id',
    pessoa: 't.feito_por',
    setor: 'f.setor',
    dia: "(t.concluido_em at time zone 'America/Sao_Paulo')::date",
    ref: 't.id::text',
    descricao: "'Contato de pós-venda concluído'",
    permissao: 'comercial.posvenda.visualizar',
    where: 't.concluido_em is not null',
  },
  compras: {
    area: 'Compras',
    fonte: 'Recebimentos de compras concluídos',
    from: 'almox_recebimentos t left join funcionarios_acesso f on f.id=t.concluido_por and f.empresa_id=t.empresa_id',
    pessoa: 't.concluido_por',
    setor: 'f.setor',
    dia: "(t.concluido_em at time zone 'America/Sao_Paulo')::date",
    ref: 't.id::text',
    descricao: "'Recebimento '||t.numero::text",
    permissao: 'estoque.compras.visualizar',
    where: 't.concluido_em is not null',
  },
  baixas: {
    area: 'Financeiro',
    fonte: 'Baixas financeiras não estornadas',
    from: 'fin_baixas t',
    pessoa: null,
    setor: null,
    dia: 't.data',
    ref: 't.id::text',
    descricao: "'Baixa financeira: '||t.tipo",
    permissao: 'financeiro.contas_receber.visualizar',
    where: 't.estornado_em is null',
  },
  receber: {
    area: 'Financeiro',
    fonte: 'Títulos a receber por vencimento',
    from: 'fin_receber t',
    pessoa: null,
    setor: null,
    dia: 't.vencimento',
    ref: 't.id::text',
    descricao: "'Título a receber'",
    permissao: 'financeiro.contas_receber.visualizar',
    where: 't.cancelado_em is null',
  },
  pagar: {
    area: 'Financeiro',
    fonte: 'Títulos a pagar por vencimento',
    from: 'fin_pagar t',
    pessoa: null,
    setor: null,
    dia: 't.vencimento',
    ref: 't.id::text',
    descricao: "'Título a pagar'",
    permissao: 'financeiro.contas_pagar.visualizar',
    where: 't.cancelado_em is null',
  },
};
function add(fonte, chave, nome, descricao, valor = '1', opts = {}) {
  const f = { ...fontes[fonte], ...opts };
  const unidade = opts.unidade || 'quantidade';
  indicadores.push({
    ...f,
    registro: f.descricao,
    chave,
    nome,
    descricao,
    valor,
    base: opts.base || '1',
    unidade,
    agregacao:
      opts.agregacao || (unidade === 'percentual' ? 'percentual' : 'soma'),
    direcao: opts.direcao || 'minimo',
    escopos: [
      'empresa',
      ...(f.setor ? ['setor'] : []),
      ...(f.pessoa ? ['pessoa'] : []),
    ],
    atribuicao:
      opts.atribuicao ||
      (f.pessoa
        ? 'Pessoa vinculada ao registro; setor atual do cadastro, salvo quando o registro guarda o setor.'
        : 'Resultado coletivo; não atribui culpa ou autoria individual.'),
    ressalva:
      opts.ressalva ||
      'Sem registros válidos no período, o resultado fica como dados insuficientes. Não há pontuação automática por ausência de informação.',
  });
}
const reservado =
  "t.status_comercial in ('aprovado','enviado','finalizado') and coalesce(t.status,'')<>'cancelado'";
const carteira =
  'Considera pedidos criados no período e sua situação atual. Não representa a data histórica de fechamento da venda. A atribuição é ao criador do pedido.';
add(
  'comercial',
  'pedidos_criados',
  'Pedidos criados',
  'Quantidade de pedidos cadastrados no período.',
  '1',
  { ressalva: carteira },
);
add(
  'comercial',
  'carteira_confirmada',
  'Pedidos confirmados da carteira',
  'Pedidos criados no período que atualmente estão confirmados.',
  '1',
  { where: reservado, ressalva: carteira },
);
add(
  'comercial',
  'valor_carteira',
  'Valor confirmado da carteira',
  'Soma do valor total dos pedidos confirmados criados no período.',
  't.valor_total',
  {
    where: reservado,
    unidade: 'moeda',
    permissao_extra: 'comercial.pedidos.valores',
    ressalva: carteira,
  },
);
add(
  'comercial',
  'ticket_carteira',
  'Ticket médio da carteira',
  'Valor médio dos pedidos confirmados criados no período.',
  't.valor_total',
  {
    where: reservado,
    unidade: 'moeda',
    agregacao: 'media',
    permissao_extra: 'comercial.pedidos.valores',
    ressalva: carteira,
  },
);
add(
  'comercial',
  'conversao_carteira',
  'Conversão da carteira',
  'Percentual dos pedidos criados no período que atualmente estão confirmados.',
  `case when ${reservado} then 1 else 0 end`,
  { unidade: 'percentual', ressalva: carteira },
);
add(
  'comercial',
  'cancelados_carteira',
  'Cancelamentos da carteira',
  'Pedidos criados no período que atualmente estão cancelados.',
  '1',
  {
    where: "t.status_comercial='cancelado' or t.status='cancelado'",
    direcao: 'maximo',
    ressalva: carteira,
  },
);
add(
  'contatos',
  'contatos_comerciais',
  'Contatos comerciais realizados',
  'Acompanhamentos efetivamente registrados, por autor.',
);
add(
  'retornos',
  'retornos_concluidos',
  'Retornos comerciais concluídos',
  'Retornos com prazo no período que têm conclusão registrada.',
  '1',
  {
    where: 't.concluido_em is not null',
    atribuicao:
      'Responsável designado para o retorno; não necessariamente quem registrou a conclusão.',
  },
);
add(
  'retornos',
  'retornos_no_prazo',
  'Retornos comerciais no prazo',
  'Percentual de retornos vencidos até hoje concluídos até o prazo.',
  "case when (t.concluido_em at time zone 'America/Sao_Paulo')::date<=t.prazo then 1 else 0 end",
  {
    unidade: 'percentual',
    where: "t.prazo<=(now() at time zone 'America/Sao_Paulo')::date",
    atribuicao:
      'Responsável designado para o retorno. Retornos futuros não entram na base.',
  },
);
add(
  'retornos',
  'retornos_atrasados',
  'Retornos comerciais em atraso',
  'Retornos com prazo vencido no período e sem conclusão.',
  '1',
  {
    where:
      "t.concluido_em is null and t.prazo<(now() at time zone 'America/Sao_Paulo')::date",
    direcao: 'maximo',
  },
);
add(
  'producao',
  'etapas_produzidas',
  'Etapas de produção concluídas',
  'Etapas com conclusão registrada no período.',
  '1',
  { where: "t.estado='concluida'" },
);
add(
  'producao',
  'pecas_produzidas',
  'Peças produzidas',
  'Quantidade feita informada nas etapas concluídas.',
  't.quantidade_feita',
  {
    where: "t.estado='concluida'",
    ressalva:
      'Etapas sem quantidade feita não entram na soma. Uma peça que passa por várias etapas pode aparecer em cada etapa.',
  },
);
add(
  'producao',
  'producao_no_prazo',
  'Produção concluída no prazo',
  'Percentual de etapas concluídas até o fim previsto.',
  'case when t.fim_previsto is null then null when t.concluida_em<=t.fim_previsto then 1 else 0 end',
  { where: "t.estado='concluida'", unidade: 'percentual' },
);
add(
  'producao',
  'tempo_producao',
  'Tempo médio de produção',
  'Horas corridas entre início e conclusão das etapas.',
  'case when t.concluida_em>=t.iniciada_em then extract(epoch from(t.concluida_em-t.iniciada_em))/3600 end',
  {
    where: "t.estado='concluida'",
    unidade: 'horas',
    agregacao: 'media',
    direcao: 'maximo',
    ressalva:
      'Tempo corrido, incluindo pausas; não representa horas trabalhadas líquidas.',
  },
);
add(
  'producao',
  'producao_pendente_atrasada',
  'Etapas de produção vencidas',
  'Etapas com prazo vencido no período e ainda não concluídas.',
  '1',
  {
    dia: "(t.fim_previsto at time zone 'America/Sao_Paulo')::date",
    where: "t.fim_previsto<now() and t.estado not in ('concluida','cancelada')",
    direcao: 'maximo',
  },
);
add(
  'os',
  'os_concluidas',
  'Ordens de serviço concluídas',
  'O.S. concluídas no período.',
  '1',
  {
    where: "t.status='concluida'",
    atribuicao: 'Pessoa que concluiu a O.S.; setor informado na própria ordem.',
  },
);
add(
  'os',
  'pecas_os',
  'Peças em O.S. concluídas',
  'Soma das quantidades das O.S. concluídas.',
  't.quantidade',
  { where: "t.status='concluida'" },
);
add(
  'os',
  'os_no_prazo',
  'O.S. concluídas no prazo',
  'Percentual de ordens concluídas até o prazo registrado.',
  "case when t.prazo is null then null when (t.concluido_em at time zone 'America/Sao_Paulo')::date<=t.prazo then 1 else 0 end",
  { where: "t.status='concluida'", unidade: 'percentual' },
);
add(
  'os',
  'tempo_os',
  'Tempo médio das O.S.',
  'Dias corridos entre abertura e conclusão da ordem.',
  'case when t.concluido_em>=t.criado_em then extract(epoch from(t.concluido_em-t.criado_em))/86400 end',
  {
    where: "t.status='concluida'",
    unidade: 'dias',
    agregacao: 'media',
    direcao: 'maximo',
  },
);
add(
  'os',
  'os_abertas',
  'Ordens de serviço abertas',
  'Ordens abertas no período.',
  '1',
  {
    dia: "(t.criado_em at time zone 'America/Sao_Paulo')::date",
    pessoa: 't.criado_por',
    atribuicao: 'Pessoa que abriu a O.S., não quem executou o serviço.',
  },
);
add(
  'os',
  'os_atrasadas',
  'Ordens de serviço vencidas',
  'Ordens com prazo vencido no período que continuam abertas.',
  '1',
  {
    dia: 't.prazo',
    where:
      "t.prazo<(now() at time zone 'America/Sao_Paulo')::date and t.status not in ('concluida','cancelada')",
    pessoa: null,
    direcao: 'maximo',
  },
);
add(
  'acervo',
  'avarias_acervo',
  'Peças com avaria registrada',
  'Quantidade dos registros de avaria abertos no período.',
  't.quantidade',
  { where: "t.tipo='avaria'", direcao: 'maximo' },
);
add(
  'acervo',
  'faltas_acervo',
  'Peças com falta registrada',
  'Quantidade dos registros de falta abertos no período.',
  't.quantidade',
  {
    where: "t.tipo='falta'",
    direcao: 'maximo',
    ressalva:
      'Falta registrada não é perda confirmada. O registro não determina quem causou a falta.',
  },
);
add(
  'acervo',
  'baixas_acervo',
  'Peças baixadas do acervo',
  'Quantidade dos registros criados no período atualmente baixados.',
  't.quantidade',
  {
    where: "t.estado='baixado'",
    direcao: 'maximo',
    ressalva:
      'Situação atual dos registros criados no período; não é a data histórica da baixa.',
  },
);
add(
  'qualidade',
  'inspecoes',
  'Inspeções realizadas',
  'Inspeções registradas no período.',
);
add(
  'qualidade',
  'aprovacao_qualidade',
  'Aprovação na qualidade',
  'Percentual de inspeções aprovadas, inclusive com observação.',
  "case when t.dados->>'status' in ('Aprovado','Aprovado com observação') then 1 when t.dados->>'status'='Reprovado' then 0 end",
  {
    unidade: 'percentual',
    atribuicao:
      'Pessoa que realizou a inspeção. Não representa responsabilidade pela fabricação ou pela avaria.',
  },
);
add(
  'qualidade',
  'reprovacoes_qualidade',
  'Reprovações na qualidade',
  'Inspeções com resultado reprovado.',
  '1',
  {
    where: "t.dados->>'status'='Reprovado'",
    direcao: 'maximo',
    atribuicao:
      'Pessoa que registrou a inspeção; não atribui a ela a causa da reprovação.',
  },
);
add(
  'inventario',
  'itens_contados',
  'Itens contados em inventários',
  'Linhas com contagem em inventários aprovados.',
  'case when t.contado is not null then 1 end',
);
add(
  'inventario',
  'assertividade_inventario',
  'Assertividade dos inventários',
  'Percentual de linhas em que a contagem coincide com o saldo-base.',
  'case when t.contado is null or t.saldo_base is null then null when t.contado=t.saldo_base then 1 else 0 end',
  { unidade: 'percentual' },
);
add(
  'inventario',
  'divergencia_inventario',
  'Diferença absoluta nos inventários',
  'Soma das diferenças absolutas entre contado e saldo-base.',
  'abs(t.contado-t.saldo_base)',
  { direcao: 'maximo' },
);
add(
  'protecao',
  'conferencias_protecao',
  'Conferências de proteção concluídas',
  'Conferências de capas e caixas efetivamente concluídas.',
);
add(
  'protecao',
  'protecao_danificada',
  'Proteções danificadas nas conferências',
  'Soma das quantidades danificadas informadas.',
  't.danificadas',
  {
    direcao: 'maximo',
    ressalva:
      'Pode registrar a mesma proteção em etapas diferentes. Mede apontamentos, não perdas únicas.',
  },
);
add(
  'protecao',
  'protecao_aplicada',
  'Confirmação de proteção aplicada',
  'Percentual das conferências com resposta explícita positiva para aplicação.',
  'case when t.protecao_aplicada is true then 1 when t.protecao_aplicada is false then 0 end',
  { unidade: 'percentual' },
);
add(
  'rh',
  'ocorrencias_rh',
  'Ocorrências registradas no RH',
  'Registros de ocorrências vinculados à pessoa no período.',
  '1',
  { direcao: 'maximo' },
);
for (const [chave, nome, tipos] of [
  ['atrasos_rh', 'Atrasos registrados', ['atraso', 'atrasos']],
  ['faltas_rh', 'Faltas registradas', ['falta', 'faltas']],
  [
    'advertencias_rh',
    'Advertências registradas',
    ['advertencia', 'advertencias'],
  ],
  ['sem_uniforme_rh', 'Registros sem uniforme', ['sem uniforme']],
  ['sem_epi_rh', 'Registros sem EPI', ['sem epi']],
  [
    'uso_celular_rh',
    'Uso de celular registrado',
    ['uso de celular', 'uso celular'],
  ],
  [
    'ausencia_jornada_rh',
    'Ausências de jornada',
    ['ausencia de jornada', 'ausencia jornada'],
  ],
  [
    'reconhecimentos_rh',
    'Reconhecimentos registrados',
    ['reconhecimento', 'reconhecimentos'],
  ],
])
  add(
    'rh',
    chave,
    nome,
    'Ocorrências do RH classificadas explicitamente nessa categoria.',
    '1',
    {
      direcao: chave === 'reconhecimentos_rh' ? 'minimo' : 'maximo',
      where: `lower(translate(t.tipo,'ÁÀÂÃÉÊÍÓÔÕÚÇáàâãéêíóôõúç','AAAAEEIOOOUCaaaaeeiooouc')) in (${tipos.map((t) => "'" + t + "'").join(',')})`,
    },
  );
add(
  'apontamentos',
  'apontamentos_iniciados',
  'Execuções com início registrado',
  'Apontamentos de início registrados nas etapas.',
);
add(
  'apontamentos',
  'inicio_pontual',
  'Inícios registrados no horário',
  'Percentual de apontamentos iniciados até o horário programado.',
  "case when e.data is null or e.hora is null then null when t.inicio<=((e.data+e.hora) at time zone 'America/Sao_Paulo') then 1 else 0 end",
  {
    unidade: 'percentual',
    ressalva:
      'Compara o registro de início com o horário exato programado, sem tolerância adicional. Não comprova o horário físico de chegada.',
  },
);
add(
  'apontamentos',
  'horas_apontadas',
  'Horas corridas de execução',
  'Soma do tempo entre início e fim dos apontamentos.',
  'case when t.fim>=t.inicio then extract(epoch from(t.fim-t.inicio))/3600 end',
  {
    unidade: 'horas',
    ressalva:
      'Horas corridas, sem descontar pausas. Não equivale a produtividade ou jornada de ponto.',
  },
);
add(
  'campo',
  'registros_campo',
  'Registros de campo realizados',
  'Quantidade de registros de campo enviados no período.',
);
add(
  'posvenda',
  'contatos_posvenda',
  'Contatos de pós-venda concluídos',
  'Contatos com conclusão registrada no período.',
);
add(
  'posvenda',
  'posvenda_no_prazo',
  'Pós-venda concluído no prazo',
  'Percentual dos contatos concluídos até o prazo registrado.',
  "case when t.prazo is null then null when (t.concluido_em at time zone 'America/Sao_Paulo')::date<=t.prazo then 1 else 0 end",
  { unidade: 'percentual' },
);
add(
  'posvenda',
  'posvenda_atencao',
  'Contatos com atenção sinalizada',
  'Contatos concluídos em que foi marcada necessidade de atenção.',
  '1',
  {
    where: 't.concluido_em is not null and t.atencao is true',
    direcao: 'maximo',
    atribuicao:
      'Pessoa que concluiu o contato; não significa que ela causou a insatisfação.',
  },
);
add(
  'compras',
  'recebimentos_compras',
  'Recebimentos de compras concluídos',
  'Recebimentos conferidos e concluídos no período.',
);
add(
  'compras',
  'valor_compras_recebidas',
  'Valor dos recebimentos concluídos',
  'Soma do valor total dos recebimentos concluídos.',
  't.valor_total',
  { unidade: 'moeda', direcao: 'maximo' },
);
add(
  'baixas',
  'valor_recebido',
  'Valores recebidos',
  'Soma dos valores das baixas de recebimento não estornadas.',
  't.valor',
  { where: "t.estornado_em is null and t.tipo='receber'", unidade: 'moeda' },
);
add(
  'baixas',
  'valor_pago',
  'Valores pagos',
  'Soma dos valores das baixas de pagamento não estornadas.',
  't.valor',
  {
    where: "t.estornado_em is null and t.tipo='pagar'",
    unidade: 'moeda',
    direcao: 'maximo',
    permissao: 'financeiro.contas_pagar.visualizar',
  },
);
add(
  'baixas',
  'juros_pagos',
  'Juros pagos',
  'Soma dos juros das baixas de pagamento não estornadas.',
  't.juros',
  {
    where: "t.estornado_em is null and t.tipo='pagar'",
    unidade: 'moeda',
    direcao: 'maximo',
    permissao: 'financeiro.contas_pagar.visualizar',
  },
);
add(
  'baixas',
  'descontos_concedidos',
  'Descontos financeiros concedidos',
  'Descontos nas baixas de recebimento não estornadas.',
  't.desconto',
  {
    where: "t.estornado_em is null and t.tipo='receber'",
    unidade: 'moeda',
    direcao: 'maximo',
  },
);
add(
  'receber',
  'saldo_receber_vencido',
  'Saldo a receber vencido',
  'Saldo atual em aberto de títulos com vencimento no período anterior a hoje.',
  't.aberto',
  {
    where:
      "t.cancelado_em is null and t.vencimento<(now() at time zone 'America/Sao_Paulo')::date and t.aberto>0",
    unidade: 'moeda',
    direcao: 'maximo',
  },
);
add(
  'receber',
  'titulos_receber_vencidos',
  'Títulos a receber vencidos',
  'Quantidade atual de títulos vencidos e ainda abertos.',
  '1',
  {
    where:
      "t.cancelado_em is null and t.vencimento<(now() at time zone 'America/Sao_Paulo')::date and t.aberto>0",
    direcao: 'maximo',
  },
);
add(
  'pagar',
  'saldo_pagar_vencido',
  'Saldo a pagar vencido',
  'Saldo atual em aberto dos títulos vencidos no período anterior a hoje.',
  't.aberto',
  {
    where:
      "t.cancelado_em is null and t.vencimento<(now() at time zone 'America/Sao_Paulo')::date and t.aberto>0",
    unidade: 'moeda',
    direcao: 'maximo',
  },
);
add(
  'pagar',
  'titulos_pagar_vencidos',
  'Títulos a pagar vencidos',
  'Quantidade atual de títulos vencidos e ainda não quitados.',
  '1',
  {
    where:
      "t.cancelado_em is null and t.vencimento<(now() at time zone 'America/Sao_Paulo')::date and t.aberto>0",
    direcao: 'maximo',
  },
);
add(
  'operacionais',
  'ocorrencias_operacionais',
  'Ocorrências operacionais detectadas',
  'Ocorrências detectadas no período, inclusive resolvidas, excluindo canceladas e em revisão.',
  '1',
  { direcao: 'maximo' },
);
const tipos = [
  ['atraso_inicio', 'Atrasos de início'],
  ['carregamento_incompleto', 'Carregamentos incompletos'],
  ['entrega_incompleta', 'Entregas incompletas'],
  ['coleta_incompleta', 'Coletas incompletas'],
  ['confirmacao_entrega_atrasada', 'Confirmações de entrega fora do horário'],
  ['confirmacao_coleta_atrasada', 'Confirmações de coleta fora do horário'],
  ['retorno_pendente', 'Triagens de volta pendentes'],
  ['equipe_sem_escala', 'Etapas sem equipe escalada'],
  ['equipe_incompleta', 'Escalas com confirmações insuficientes'],
  ['caminhao_sem_escala', 'Etapas sem caminhão programado'],
  ['checklist_incompleto', 'Checklists incompletos'],
  ['evidencia_ausente', 'Evidências obrigatórias ausentes'],
  ['posicionamento_incorreto', 'Posicionamentos incorretos confirmados'],
  ['uniforme_reprovado', 'Uniformes reprovados em campo'],
  ['chegada_fora_area', 'Chegadas registradas fora da área'],
  ['checkin_ausente', 'Check-ins não registrados'],
  ['checkin_atrasado', 'Check-ins fora do horário'],
  ['checkout_ausente', 'Check-outs não registrados'],
  ['avaria_entrega', 'Avarias identificadas na entrega'],
  ['divergencia_entrega', 'Diferenças entre conferências de entrega'],
  ['divergencia_desmontagem_retorno', 'Diferenças entre desmontagem e retorno'],
  ['protecao_insuficiente', 'Proteção insuficiente'],
  ['sem_protecao', 'Proteção não aplicada'],
  ['saida_sem_registro', 'Saídas sem registro'],
  ['envio_reprovado', 'Envios após reprovação'],
  ['revisao_sem_registro', 'Envios sem revisão registrada'],
  ['troca_solicitada', 'Trocas solicitadas'],
  ['alerta_motorista', 'Alertas do motorista'],
  ['feedback_operacional_negativo', 'Relatos operacionais negativos'],
  ['perda', 'Perdas confirmadas'],
  ['divergencia_inventario', 'Divergências de inventário detectadas'],
  ['estoque_material_negativo', 'Saldos negativos de proteção'],
];
for (const [tipo, nome] of tipos)
  add(
    'operacionais',
    'op_' + tipo,
    nome,
    'Casos detectados automaticamente nessa categoria, pelo dia da primeira detecção.',
    '1',
    {
      where: `coalesce(t.dados->>'status','') not in ('cancelada','em_revisao') and t.dados->>'tipo'='${tipo}'`,
      direcao: 'maximo',
    },
  );
module.exports = { indicadores, fontes };
