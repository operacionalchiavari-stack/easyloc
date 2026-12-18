export function situacaoPagamentoPessoa(pessoa, pagamentos, mes, fechado) {
  if (!fechado) return { texto: 'Em apuração', classe: 'neutral' };
  const devido = Math.round((Number(pessoa.valorPagoFechado) || 0) * 100);
  if (devido <= 0) return { texto: 'Sem valor a pagar', classe: 'neutral' };
  if (!Array.isArray(pagamentos?.pessoas)) return { texto: 'Indisponível', classe: 'neutral' };
  const registro = pagamentos.pessoas.find((p) => p.chave === pessoa.chave)?.valores?.[mes];
  if (registro?.pago == null) return { texto: 'Não pago', classe: 'warning' };
  const pago = Math.round(Number(registro.pago) * 100);
  if (!Number.isFinite(pago) || pago < 0) return { texto: 'Indisponível', classe: 'neutral' };
  if (pago === 0) return { texto: 'Não pago', classe: 'warning' };
  return { texto: pago >= devido ? 'Pago' : 'Parcial', classe: pago >= devido ? 'success' : 'warning', pago: pago / 100, devido: devido / 100 };
}
