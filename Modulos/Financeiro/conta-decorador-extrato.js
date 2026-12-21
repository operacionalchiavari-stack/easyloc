(function () {
  // Créditos aumentam o saldo a favor do decorador; pagamentos e devoluções diminuem.
  window.montarExtratoDecorador = function (dados, titulos, saldoAtual) {
    const linhas = [], fontes = new Map();
    const dia = valor => String(valor || '').slice(0,10);
    const adicionar = (id, data, descricao, valor, fonte, extra = {}) => {
      linhas.push({ id, data:dia(data), ordem:String(data || ''), descricao, credito:valor>0?valor:0,
        debito:valor<0?-valor:0, cliente:fonte.nome, clienteId:fonte.clienteId,
        titulo:fonte.titulo, situacao:fonte.situacao, pendente:fonte.pendente, ...extra });
    };
    for (const p of dados.pedidos) {
      const t=titulos.find(t=>t.id===p.pagar_id);
      const f={nome:p.cliente_nome,clienteId:p.cliente_id,titulo:p.pagar_id,
        pendente:Number(p.saldo || 0),situacao:p.registro==='sem_registro'?'sem_registro':!p.ativo?'cancelado':Number(p.saldo)>0?'aberto':'pago'};
      if(p.pagar_id)fontes.set(p.pagar_id,f);
      // uma linha por pessoa: o BV de um pedido pode ser dividido entre a titular da equipe e quem fez (out/2026)
      const lid=p.linha_id || p.id;
      const parte=p.percentual_total!=null && Number(p.percentual)!==Number(p.percentual_total)?' (parte do BV de '+Number(p.percentual_total)+'%)':'';
      const feito=p.feito_por && p.feito_por!==p.cliente_nome?' · pedido de '+p.feito_por:'';
      // BV ainda sem decisão na Posição final não tem conta a pagar: aparece no extrato, mas não entra no saldo (dez/2026)
      if(Number(p.valor)>0 && !p.pagar_id && p.ativo){
        f.situacao='aguardando';
        adicionar('bv-'+lid,p.data_evento,'BV aguardando a Posição final',0,f,{pedido:p.numero_pedido,obs:Number(p.valor).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})+' indicado · entra no saldo quando o Financeiro aprovar'+parte+feito});
      } else if(Number(p.valor)>0){
        adicionar('bv-'+lid,t?.emissao || p.data_evento,'BV',Number(p.valor),f,{pedido:p.numero_pedido,obs:Number(p.percentual)+'% sobre '+Number(p.base_locacao || 0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})+' de locação'+parte+(p.manual?' · negociado no pedido':'')+feito,acao:true});
        if(!p.ativo || t?.status==='cancelado')adicionar('bv-cancelado-'+lid,t?.cancelado_em || t?.updated_at || p.data_evento,'Cancelamento de BV',-Number(p.valor),f,{pedido:p.numero_pedido});
      } else adicionar('pedido-'+lid,p.data_evento,'Pedido',0,f,{pedido:p.numero_pedido,obs:p.registro==='sem_registro'?'Sem BV registrado':'Sem comissão'});
    }
    for(const c of dados.creditos || []){
      const f={nome:c.fornecedor_nome,clienteId:c.fornecedor_id,titulo:c.id,pendente:c.status==='cancelado'?0:Number(c.aberto || 0),
        situacao:c.status==='cancelado'?'cancelado':Number(c.aberto)>0?'aberto':'pago'};
      fontes.set(c.id,f);
      adicionar('credito-'+c.id,c.emissao,c.descricao,Number(c.valor),f,{obs:c.observacoes,acao:true});
      if(c.status==='cancelado')adicionar('credito-cancelado-'+c.id,c.cancelado_em || c.updated_at || c.emissao,'Cancelamento · '+c.descricao,-Number(c.valor),f,{obs:c.cancelamento_motivo});
    }
    for(const p of dados.pagamentos){
      const f=fontes.get(p.pagar_id) || {nome:p.cliente_nome,clienteId:p.cliente_id,titulo:p.pagar_id,pendente:0,situacao:'pago'};
      const descricao=p.numero_pedido?'Pagamento BV':'Devolução de crédito';
      adicionar('pagamento-'+p.id,p.data,descricao,-Number(p.valor),f,{pedido:p.numero_pedido,obs:[p.conta,p.forma,p.observacoes].filter(Boolean).join(' · ')});
      if(p.estornado_em)adicionar('estorno-'+p.id,p.estornado_em,'Estorno · '+descricao,Number(p.valor),f,{pedido:p.numero_pedido,obs:p.estorno_motivo});
    }
    for(const c of dados.compensacoes || []){
      const f=fontes.get(c.credito_id);if(!f)continue;
      adicionar('compensacao-'+c.id,c.criado_em,'Crédito utilizado',-Number(c.valor),f,{pedido:c.numero_pedido,obs:c.motivo});
      if(c.estornado_em)adicionar('compensacao-estorno-'+c.id,c.estornado_em,'Estorno de compensação',Number(c.valor),f,{obs:c.estorno_motivo});
    }
    linhas.sort((a,b)=>a.data.localeCompare(b.data) || (b.credito>0)-(a.credito>0) || a.ordem.localeCompare(b.ordem) || a.id.localeCompare(b.id));
    let saldo=Math.round((saldoAtual-linhas.reduce((s,l)=>s+l.credito-l.debito,0))*100)/100;
    const inicial=saldo;
    for(const l of linhas){saldo=Math.round((saldo+l.credito-l.debito)*100)/100;l.saldo=saldo;}
    return {linhas,inicial};
  };
  // 29/11/2026: Crédito, Débito e Saldo em três blocos separados, como a DRE (caixa / competência / diferença).
  // 29/11/2026: a coluna Decorador aparece sempre; escolher um decorador funciona só como filtro.
  window.renderizarTabelaExtratoDecorador = function ({movimentos,saldoAnterior,inicio,cliente,podePagar,brl,esc,dataBr,avatar,locais}) {
    const gap = '<td class="fx-gap" aria-hidden="true"></td>', gapH = '<th class="fx-gap" aria-hidden="true"></th>';
    const vazio = '<span class="fin-ext-vazio">—</span>';
    const blocos = (cr, db, sd, neg) => gap + '<td class="num fx-cred">' + cr + '</td>' + gap + '<td class="num fx-deb">' + db + '</td>' + gap +
      '<td class="num fx-saldo' + (neg ? ' is-neg' : '') + '">' + sd + '</td>';
    return '<section class="fin-bloco fin-conta-extrato">' +
      '<div class="fin-rolar"><table class="fin-tabela fin-ext-tres fdg-sem-cor"><thead><tr><th class="fx-data">Data</th><th class="fx-ped">Pedido</th>' + '<th class="fx-decc">Decorador</th>' + '<th class="fx-local">Local</th><th>Descrição</th>' +
      gapH + '<th class="fx-sup fx-cred">Crédito<small>entra a favor do decorador</small></th>' +
      gapH + '<th class="fx-sup fx-deb">Débito<small>pago ou devolvido</small></th>' +
      gapH + '<th class="fx-sup fx-saldo">Saldo<small>a favor do decorador</small></th></tr></thead><tbody>' +
      '<tr class="fin-extrato-anterior"><td class="fx-data">—</td><td></td>' + '<td></td>' + '<td></td><td>Saldo anterior' + (inicio?' ao período':'') + '</td>' +
        blocos('', '', brl(saldoAnterior), saldoAnterior < 0) + '</tr>' +
      movimentos.map(l=>'<tr><td class="fx-data">'+dataBr(l.data)+'</td><td class="fx-ped">'+(l.pedido?'<span class="fin-num-card" title="Pedido '+esc(l.pedido)+'">'+esc(l.pedido)+'</span>':'')+'</td>'+'<td class="fx-decc"><span class="fx-dec">'+(avatar?avatar(l.clienteId,l.cliente):'')+'<span>'+esc(l.cliente || '—')+'</span></span></td>'+'<td class="fx-local">'+esc((l.pedido!=null && locais?.[String(l.pedido)]) || '—')+'</td><td><b>'+esc(l.descricao)+'</b>'+(l.obs?'<small>'+esc(l.obs)+'</small>':'')+'</td>'+
        blocos(l.credito ? '+ ' + brl(l.credito) : vazio, l.debito ? '− ' + brl(l.debito) : vazio, brl(l.saldo), l.saldo < 0) + '</tr>').join('')+
      (!movimentos.length?'<tr><td colspan="' + 12 + '" class="fin-vazio">Nenhum lançamento neste período.</td></tr>':'')+
      '</tbody></table></div><p class="fin-extrato-nota">Créditos aumentam o saldo a favor do decorador; pagamentos e devoluções diminuem. O saldo considera todos os movimentos, inclusive os ocultos pelo filtro de situação.</p></section>';
  };
})();
