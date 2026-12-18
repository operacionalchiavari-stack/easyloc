export const normalizarPremio = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export function funcionariosPremiacao(contexto, calculo, paineis = [], pagamentos) {
  const mapa = new Map();
  const porId = new Map();
  const adicionar = (p) => {
    if (!p?.chave) return;
    mapa.set(p.chave, { ...mapa.get(p.chave), ...p });
    porId.set(p.id || p.chave.replace(/^(RH|SUP):/, ''), p.chave);
  };
  for (const painel of paineis) for (const mes of painel?.meses || []) for (const p of mes.pessoas || []) adicionar(p);
  for (const p of pagamentos?.pessoas || []) adicionar(p);
  for (const p of [...(calculo?.funcionariosEstofados || []), ...(calculo?.funcionariosEstrutura || [])]) adicionar(p);
  if (calculo?.supervisorId) adicionar({ chave: 'SUP:' + calculo.supervisorId, id: calculo.supervisorId, nome: calculo.nomeSupervisor, setor: 'Supervisão' });
  for (const p of contexto?.pessoas || []) {
    const chave = porId.get(p.id) || 'RH:' + p.id;
    adicionar({ ...p, chave });
  }
  return [...mapa.values()].sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
}

export function extratoPremiacao(paineis, chave, limite) {
  const meses = new Map();
  for (const painel of paineis || []) for (const m of painel?.meses || []) if (m.fechado && m.mes <= limite) meses.set(m.mes, m);
  const periodos = [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes));
  const linhas = [], presentes = [];
  let saldo = 0, entradas = 0, saidas = 0, iniciou = false;
  const centavos = (v) => Math.round((Number(v) || 0) * 100);
  for (const mes of periodos) {
    const p = (mes.pessoas || []).find((p) => p.chave === chave);
    if (!p) continue;
    if (!iniciou) {
      iniciou = true;
      saldo = centavos(p.saldoAnterior);
      if (saldo) linhas.push({ id: 'anterior', tipo: 'anterior', descricao: 'Saldo anterior', mes: mes.mes, valor: saldo / 100, saldo: saldo / 100 });
    } else if (centavos(p.saldoAnterior) !== saldo) {
      const diferenca = centavos(p.saldoAnterior) - saldo;
      saldo = centavos(p.saldoAnterior);
      linhas.push({ id: 'anterior:' + mes.mes, tipo: 'anterior', descricao: 'Saldo de períodos anteriores', mes: mes.mes, valor: diferenca / 100, saldo: saldo / 100 });
    }
    const bonus = centavos(p.bonus);
    if (bonus) {
      saldo += bonus; entradas += bonus;
      linhas.push({ id: 'bonus:' + mes.mes, tipo: 'entrada', descricao: 'Crédito de bônus', mes: mes.mes, valor: bonus / 100, saldo: saldo / 100 });
    }
    const itens = [...(p.itens || [])].sort((a, b) => String(a.dataCompra || '').localeCompare(String(b.dataCompra || '')) || String(a.id).localeCompare(String(b.id)));
    for (const item of itens) {
      const valor = centavos(item.valor);
      saldo -= valor; saidas += valor;
      const presente = { ...item, chave, mes: mes.mes };
      presentes.push(presente);
      linhas.push({ id: item.id, tipo: 'saida', descricao: item.descricao, mes: mes.mes, data: item.dataCompra, valor: valor / 100, saldo: saldo / 100 });
    }
  }
  return { linhas, presentes: presentes.reverse(), saldo: saldo / 100, entradas: entradas / 100, saidas: saidas / 100 };
}

// Ilustrações nativas para os exemplos fictícios; fotos reais continuam sendo usadas quando disponíveis.
export function ilustracaoPremio(descricao) {
  const texto = normalizarPremio(descricao);
  const demo = texto.includes('demonstracao');
  const figura = texto.includes('fone')
    ? '<path d="M74 123v-20a46 46 0 0 1 92 0v20" fill="none" stroke="#536b7b" stroke-width="12"/><rect x="60" y="106" width="29" height="49" rx="13" fill="#e8bd78"/><rect x="151" y="106" width="29" height="49" rx="13" fill="#e8bd78"/>'
    : texto.includes('ferramenta')
      ? '<rect x="57" y="89" width="126" height="74" rx="12" fill="#536b7b"/><path d="M97 89V70h46v19" fill="none" stroke="#536b7b" stroke-width="9"/><path d="M57 116h126" stroke="#8fa7b5" stroke-width="5"/><rect x="111" y="108" width="18" height="21" rx="4" fill="#e8bd78"/>'
      : texto.includes('livro')
        ? '<path d="M50 68q35-14 70 5v98q-35-19-70-5zm70 5q35-19 70-5v98q-35-14-70 5z" fill="#e8bd78" stroke="#b88f52" stroke-width="3"/><path d="M120 73v98M65 90l38 5m-38 14 38 5m34-19 38-5m-38 24 38-5" fill="none" stroke="#fff8e9" stroke-width="4"/>'
        : '<rect x="49" y="72" width="142" height="91" rx="12" fill="#536b7b"/><path d="M49 100h142M120 72v91" stroke="#e8bd78" stroke-width="10"/><path d="M120 76C72 77 89 35 110 55l10 21c48 1 31-41 10-21z" fill="none" stroke="#e8bd78" stroke-width="6"/>';
  return `<svg viewBox="0 0 240 210" role="img" aria-label="${demo ? 'Ilustração de demonstração do presente' : 'Presente sem foto cadastrada'}"><rect width="240" height="210" rx="16" fill="#f2f5f7"/><circle cx="120" cy="111" r="80" fill="#e7edf0"/>${figura}</svg>`;
}
