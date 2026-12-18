// Prepara uma cópia para revisão; não toca no projeto aberto nem dispara autosave.
export function prepararRevisaoPedido(original, acoes, acharItem){
  if(!original?.dados || !Array.isArray(original.dados.ambientes))throw Error('Abra um pedido antes de revisar a solicitação.');
  const projeto=structuredClone(original),mudancas=[];
  const chave=v=>String(v||'').trim().toLocaleLowerCase('pt-BR');
  for(const acao of acoes){
    if(acao.tipo==='criar_ambiente'){
      const nome=String(acao.nome||'').trim().slice(0,60);if(!nome)throw Error('Ambiente sem nome.');
      if(!projeto.dados.ambientes.some(a=>chave(a.nome)===chave(nome))){
        projeto.dados.ambientes.push({id:crypto.randomUUID(),nome,itens:[],renders:[],notas:''});mudancas.push({campo:`Ambiente ${nome}`,antes:'Não existe',depois:'Criar ambiente'});
      }
    }else if(acao.tipo==='quantidade'){
      const item=acharItem(acao.item_id);if(!item || !Number.isInteger(acao.quantidade) || acao.quantidade<0 || acao.quantidade>999)throw Error('A solicitação contém uma peça ou quantidade inválida.');
      const nome=String(acao.ambiente||'').trim();
      if(!nome)throw Error('A Helena precisa indicar o ambiente da alteração.');
      let amb=projeto.dados.ambientes.find(a=>chave(a.nome)===chave(nome));
      if(!amb){if(!acao.quantidade)throw Error('Ambiente não encontrado.');amb={id:crypto.randomUUID(),nome,itens:[],renders:[],notas:''};projeto.dados.ambientes.push(amb);}
      const linha=amb.itens.find(i=>String(i.item_id)===String(acao.item_id)),antes=Number(linha?.quantidade)||0;
      if(antes===acao.quantidade)continue;
      if(!acao.quantidade)amb.itens=amb.itens.filter(i=>String(i.item_id)!==String(acao.item_id));
      else if(linha)linha.quantidade=acao.quantidade;
      else amb.itens.push({item_id:String(acao.item_id),quantidade:acao.quantidade});
      mudancas.push({campo:`${item.name||item.nome||item.produto||'Item'} · ${amb.nome}`,antes,depois:acao.quantidade});
    }else if(acao.tipo==='atualizar_evento'){
      const rotulos={data_evento:'Data do evento',local_evento:'Local',noivos:'Nome do evento'};
      for(const [campo,rotulo] of Object.entries(rotulos))if(acao[campo]!==undefined && projeto[campo]!==acao[campo]){
        mudancas.push({campo:rotulo,antes:projeto[campo]||'—',depois:acao[campo]||'—'});projeto[campo]=acao[campo];
      }
      const evento=projeto.dados.evento||={};
      const campos={tipo:'Tipo de evento',data_entrega:'Data de entrega',hora_entrega:'Horário de entrega',data_fim:'Último dia do evento',data_coleta:'Data de coleta',hora_coleta:'Horário de coleta',obs_entrega:'Observação de entrega',obs_coleta:'Observação de coleta',obs_separacao:'Observação de separação'};
      for(const [campo,rotulo] of Object.entries(campos))if(acao.evento && campo in acao.evento && String(evento[campo]||'')!==String(acao.evento[campo]||'')){
        mudancas.push({campo:rotulo,antes:evento[campo]||'—',depois:acao.evento[campo]||'—'});evento[campo]=acao.evento[campo];
      }
      for(const campo of ['local_id','endereco','lat','lng'])if(acao.evento && campo in acao.evento)evento[campo]=acao.evento[campo];
    }else throw Error('Essa ação não pode ser aplicada pela revisão de uma imagem.');
  }
  if(!mudancas.length)throw Error('Não há alterações para salvar. Peça à Helena para esclarecer a solicitação.');
  return {projeto,mudancas,base:JSON.stringify(original)};
}
