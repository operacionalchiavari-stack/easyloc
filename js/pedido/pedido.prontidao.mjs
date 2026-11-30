const texto = valor => String(valor ?? '').trim();

export function empresaParaContrato(empresa = {}) {
  return {
    nome: texto(empresa.razao_social || empresa.nome || empresa.nome_fantasia),
    cnpj: texto(empresa.cnpj || empresa.cpf_cnpj),
    endereco: texto(empresa.endereco || empresa.endereco_google) || [empresa.logradouro,
      empresa.numero, empresa.complemento, empresa.bairro, empresa.cidade, empresa.uf || empresa.estado, empresa.cep].map(texto).filter(Boolean).join(', '),
    telefone: texto(empresa.telefone), email: texto(empresa.email)
  };
}

export function pendenciasEmpresaContrato(empresa) {
  const dados = empresaParaContrato(empresa);
  return [['nome','nome ou razão social'],['cnpj','CNPJ'],['endereco','endereço']]
    .filter(([campo]) => !dados[campo]).map(([,rotulo]) => rotulo);
}

export function pendenciaCubagemFrete(itens, freteManual = false) {
  if(freteManual) return '';
  const semVolume = itens.filter(item => !(Number(item.volume) > 0));
  if(!semVolume.length) return '';
  const nomes = semVolume.slice(0,3).map(item => texto(item.nome) || 'Item sem nome').join(', ');
  return `O frete automático precisa do volume de todos os itens. Cadastre o volume de ${nomes}${semVolume.length>3?' e outros itens':''}, ou use “Ajustar” no frete e registre a justificativa do valor combinado.`;
}
