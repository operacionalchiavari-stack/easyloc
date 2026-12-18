const setorNormal = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export function resultadoMetasPessoa(pessoa, contexto, mes, escopos = ['pessoa', 'setor']) {
  if (!Array.isArray(contexto?.metas)) return { texto: 'Indisponível', classe: 'neutral', detalhe: 'Não foi possível consultar as metas.' };
  const id = pessoa.id || String(pessoa.chave || '').replace(/^(RH|SUP):/, '');
  const metas = contexto.metas.filter((m) =>
    ['ativa', 'encerrada'].includes(m.status) && escopos.includes(m.escopo) &&
    m.inicio && m.fim && m.inicio.slice(0, 7) <= mes && m.fim.slice(0, 7) >= mes &&
    (m.escopo === 'pessoa' ? id && m.pessoa_id === id : pessoa.setor && setorNormal(m.setor) === setorNormal(pessoa.setor))
  );
  if (!metas.length) return { texto: 'Sem metas', classe: 'neutral', detalhe: 'Nenhuma meta individual ou do setor neste período.' };
  const hoje = contexto.hoje || '';
  const estado = (m) => {
    const r = m.resultado || {};
    if (m.status !== 'encerrada' && (r.situacao === 'nao_iniciada' || (hoje && m.inicio > hoje))) return 'futura';
    if (r.valor == null) return 'sem_dados';
    if (r.atingida === true) return 'atingida';
    if (m.status === 'encerrada' || r.situacao === 'nao_atingida' || (hoje && m.fim < hoje)) return 'nao_atingida';
    return 'andamento';
  };
  const estados = metas.map(estado);
  const atingidas = estados.filter((s) => s === 'atingida').length;
  const detalhe = `${atingidas} de ${metas.length} atingidas`;
  const titulo = metas.map((m) => `${m.nome} (${m.escopo === 'pessoa' ? 'individual' : 'setor'})`).join('; ');
  if (atingidas === metas.length) return { texto: 'Bateu', classe: 'success', detalhe, titulo };
  if (estados.includes('nao_atingida')) return { texto: 'Não bateu', classe: 'danger', detalhe, titulo };
  if (estados.includes('sem_dados')) return { texto: 'Sem dados', classe: 'warning', detalhe, titulo };
  if (estados.every((s) => s === 'futura')) return { texto: 'Não iniciada', classe: 'neutral', detalhe, titulo };
  return { texto: 'Em andamento', classe: 'neutral', detalhe, titulo };
}
