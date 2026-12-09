// A data de criação e a tabela global ativa não determinam o preço do evento.
export function anoDoEvento(data) {
  const valor = String(data || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw Error('Informe a data do evento para consultar os preços.');
  return Number(valor.slice(0, 4));
}

export async function carregarPrecosEvento(supabase, empresa, dataEvento) {
  anoDoEvento(dataEvento);
  const { data, error } = await supabase.rpc('pedido_precos_evento', {
    p_empresa_id: empresa, p_data_evento: String(dataEvento).slice(0, 10)
  });
  if (error) {
    if(error.code === 'P0001') throw Error(error.message);
    if(error.code === '42501') throw Error('Você não tem permissão para consultar a tabela de preços deste pedido.');
    throw Error('Não foi possível consultar a tabela de preços. Atualize a página e tente novamente.');
  }
  if (!data || !data.tabela_id || !data.precos) throw Error('Não foi possível consultar a tabela do evento. Tente novamente.');
  return data;
}

export function aplicarPrecosEvento(itens, tabela) {
  return itens.map(item => ({ ...item, valor_locacao: tabela.precos[String(item.id)] ?? null }));
}

export function exigirPrecoEvento(item, tabela) {
  if (tabela.valores === false) return { ...item, valor_locacao: null };
  const preco = tabela.precos[String(item.id)];
  if (preco == null || !Number.isFinite(Number(preco))) {
    throw Error(`Cadastre o preço de ${item.produto || item.descricao_total || 'este item'} na ${tabela.nome}.`);
  }
  return { ...item, valor_locacao: Number(preco) };
}
