// Limpeza e conferência das somas do que a IA leu no PDF do sistema anterior (BestLOC). JS puro: testado em node.
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const t = (v, n = 300) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const data = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) && !Number.isNaN(Date.parse(v)) ? v : "");
const hora = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || "")) ? v : "");

// A IA transcreve a tabela linha a linha; quem diz a que ambiente cada item pertence é o último título acima dele.
export function porAmbiente(linhas) {
  const out = [];
  for (const i of linhas) {
    if (i.tipo === "titulo") { out.push({ nome: t(i.titulo || i.descricao, 120) || "Evento", itens: [] }); continue; }
    const item = {
      quantidade: Number(i.quantidade) || 0, descricao: t(i.descricao, 400), codigo: String(i.codigo || "").replace(/\D/g, "").slice(0, 12),
      valor_unitario: r2(i.valor_unitario), valor_total: r2(i.valor_total), valor_reposicao: r2(i.valor_reposicao), observacao: t(i.observacao, 300),
      personalizacao_nome: t(i.personalizacao_nome, 300), personalizacao_valor: r2(i.personalizacao_valor),
    };
    if (i.tipo === "personalizacao" && out.at(-1)?.itens.length) {
      const anterior = out.at(-1).itens.at(-1);
      if (anterior.quantidade > 0 && Math.abs(item.quantidade * item.valor_unitario - item.valor_total) < 0.02) {
        anterior.personalizacao_nome = [anterior.personalizacao_nome, item.personalizacao_nome || item.descricao].filter(Boolean).join(" / ");
        anterior.personalizacao_valor = r2(anterior.personalizacao_valor + item.valor_total / anterior.quantidade);
        anterior.valor_unitario = r2(anterior.valor_unitario + item.valor_total / anterior.quantidade);
        anterior.valor_total = r2(anterior.valor_total + item.valor_total);
        anterior.observacao = [anterior.observacao, item.descricao, item.observacao].filter(Boolean).join(" · ");
        continue;
      }
    }
    if (!item.descricao) continue;
    if (!out.length) out.push({ nome: "Evento", itens: [] });
    out.at(-1).itens.push(item);
  }
  return out.filter((a) => a.itens.length);
}

// Bloco "SERVIÇOS/TAXAS" (montagem extra, baldeação...): no BestLOC ele aparece na tabela, mas o valor já está dentro de
// "Equipe de montagem e desmontagem (*)". Se o total só fechar somando o bloco por fora, ele entra em outros_valores.
function separarServicos(l) {
  const ehServico = (a) => /servi[cç]o|taxas?\b/i.test(a.nome);
  const servicos = l.ambientes.filter(ehServico).flatMap((a) => a.itens);
  if (!servicos.length) return { ...l, servicos: [] };
  const ambientes = l.ambientes.filter((a) => !ehServico(a)), extra = r2(servicos.reduce((x, i) => x + i.valor_total, 0));
  const base = l.valor_locacao + l.valor_montagem + l.valor_frete + l.outros_valores.reduce((x, o) => x + o.valor, 0) - l.desconto;
  const porFora = Math.abs(base + extra - l.valor_total) < 0.05 && Math.abs(base - l.valor_total) > 0.05;
  return { ...l, ambientes, servicos: porFora ? [] : servicos, outros_valores: porFora ? [...l.outros_valores, ...servicos.map((i) => ({ descricao: i.descricao, valor: i.valor_total }))] : l.outros_valores };
}

export const normalizarLeitura = (l) => separarServicos(normalizar(l));
function normalizar(l) {
  const ponta = (p) => ({ data: data(p?.data), hora: hora(p?.hora), periodo: t(p?.periodo, 80), local_nome: t(p?.local_nome), endereco: t(p?.endereco) });
  return {
    numero: t(l.numero, 40), situacao: t(l.situacao, 60), referencia: t(l.referencia, 40), data_evento: data(l.data_evento), data_evento_fim: data(l.data_evento_fim),
    pre_reserva_ate: data(l.pre_reserva_ate), cliente: t(l.cliente), responsavel: t(l.responsavel), telefone: t(l.telefone, 60), tipo_evento: t(l.tipo_evento, 80),
    entrega: ponta(l.entrega), coleta: ponta(l.coleta),
    ambientes: porAmbiente(l.linhas || []),
    valor_locacao: r2(l.valor_locacao), valor_montagem: r2(l.valor_montagem), valor_frete: r2(l.valor_frete), desconto: Math.abs(r2(l.desconto)),
    outros_valores: (l.outros_valores || []).map((o) => ({ descricao: t(o.descricao, 160), valor: r2(o.valor) })).filter((o) => o.valor),
    valor_total: r2(l.valor_total), condicoes_pagamento: t(l.condicoes_pagamento), observacoes: t(l.observacoes, 2000), emitido_por: t(l.emitido_por, 120),
  };
}

// Lista do que não fecha; vazia = o PDF foi lido inteiro e sem erro de valor.
export function conferirSomas(l) {
  const erros = [];
  let soma = 0;
  for (const a of l.ambientes) for (const i of a.itens) {
    soma += i.valor_total;
    if (Math.abs(i.quantidade * i.valor_unitario - i.valor_total) > 0.011 * Math.max(1, i.quantidade)) erros.push(`${a.nome}: "${i.descricao.slice(0, 60)}" — ${i.quantidade} × ${i.valor_unitario} não dá ${i.valor_total}`);
  }
  if (l.valor_locacao && Math.abs(soma - l.valor_locacao) > 0.05) erros.push(`A soma dos itens (${r2(soma)}) não bate com o valor de locação do PDF (${l.valor_locacao})`);
  const extras = l.outros_valores.reduce((s, o) => s + o.valor, 0);
  const total = r2((l.valor_locacao || soma) + l.valor_montagem + l.valor_frete + extras - l.desconto);
  if (l.valor_total && Math.abs(total - l.valor_total) > 0.05) erros.push(`Locação + montagem + frete (${total}) não bate com o total do PDF (${l.valor_total})`);
  if (!l.ambientes.length) erros.push("Nenhum item foi encontrado no PDF");
  return erros;
}
