/* Revisão da classificação antes de emitir o pedido; não altera o pagamento agrupado. */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dados={categorias:[],necessidades:[],pedidos:[],divergencias:[]};
  function definirDados(novos){Object.assign(dados,novos);}
  function partes(registro){
    const r=registro?.classificacao_financeira ? {...registro,...registro.classificacao_financeira} : registro || {};
    if(Array.isArray(r.items))return r.items.flatMap(i=>{
      if(i.financeiro_categoria_id || i.financeiro_categoria_nome)return [i];
      const ns=(i.need_allocations||i.allocations||[]).map(a=>dados.necessidades.find(n=>n.id===a.purchase_request_id)).filter(Boolean);
      return ns.length ? ns.map(n=>({...n,nome:i.nome||i.material_nome})) : [i];
    });
    if(r.financeiro_categoria_id || r.financeiro_categoria_nome)return [r];
    const divergencia=r.rnc_id ? dados.divergencias.find(d=>d.id===r.rnc_id) : null;
    const origem=divergencia || r;
    const pedido=dados.pedidos.find(p=>p.id===(origem.order_id||origem.pedido_id));
    if(pedido){
      const itemId=origem.order_item_id;
      return partes(itemId ? {items:(pedido.items||[]).filter(i=>i.id===itemId)} : pedido);
    }
    return [r];
  }
  function html(registro,{revisao=false,origem=false}={}){
    const lista=partes(registro);
    if(!lista.length)return '<span class="subtext">A classificar</span>';
    const vistos=new Set();
    return lista.map(i=>{
      const c=dados.categorias.find(c=>c.id===i.financeiro_categoria_id);
      const nome=c?.nome||i.financeiro_categoria_nome;
      const titulo=nome ? [c?.codigo,nome].filter(Boolean).join(' ') : i.financeiro_categoria_id ? 'Categoria indisponível' : 'A classificar';
      const item=lista.length>1 ? i.nome||i.material_nome||i.descricao_item||'' : '';
      const chave=JSON.stringify([titulo,item]);if(vistos.has(chave))return '';vistos.add(chave);
      return '<div class="pv-plano-parte"><span class="cs-clamp" title="'+esc(i.financeiro_motivo||titulo)+'">'+esc(titulo)+'</span>'+
        (item ? '<small>'+esc(item)+'</small>' : '')+
        (revisao ? '<small>'+ (nome ? (i.financeiro_revisado_por ? 'Conferido em Compras' : 'Sugestão · conferir em Compras') : 'Revisar antes de emitir')+'</small>' : '')+
        (origem ? '<small>Da compra de origem</small>' : '')+'</div>';
    }).join('');
  }
  async function rpc(nome, args) {
    await window.AcervoComprasAuth.ready;
    const {data,error}=await window.supabaseClient.rpc(nome,{p_empresa:window.__CONTEXT.empresa_id,...args});
    if(error) throw Error(error.message);
    return data;
  }
  async function revisar(documento, selecionados) {
    const ctx=await rpc('compras_classificacao_contexto',{});
    const itens=(documento.items||[]).filter(i=>!selecionados || selecionados.includes(i.id));
    if(!itens.length) throw Error('Nenhum item disponível para revisão.');
    const categorias=ctx.categorias||[];
    if(!categorias.length) throw Error('Cadastre as categorias de despesa no Plano de contas antes de emitir a compra.');
    return new Promise(resolve=>{
      const d=document.createElement('dialog'); d.className='pv-dialog'; d.setAttribute('aria-label','Revisar classificação financeira');
      d.innerHTML='<form class="dialog-card"><header><h2>Conferir plano de contas</h2></header><div class="pv-classificacao-corpo">'+
        '<p>Confira a finalidade e o plano de contas de cada item. A divisão acompanha a compra até o Financeiro.</p>'+itens.map((i,index)=>{
          const necessidades=i.necessidades||[];
          const finalidade=i.finalidade||necessidades.map(n=>n.finalidade||n.motivo||n.observacao||'').filter(Boolean).join('; ');
          const sugestao=i.financeiro_categoria_id || (new Set(necessidades.map(n=>n.financeiro_categoria_id).filter(Boolean)).size===1 ? necessidades.find(n=>n.financeiro_categoria_id)?.financeiro_categoria_id : '');
          return '<fieldset data-class-item="'+esc(i.id)+'"><legend>'+esc(i.nome||i.material_nome||'Item')+'</legend>'+
            (necessidades.length ? '<p>'+esc(necessidades.map(n=>[n.material_nome,n.pedido_destino||n.order_number,n.local].filter(Boolean).join(' · ')).join('; '))+'</p>' : '')+
            '<label>Para que será usado?<textarea name="finalidade-'+index+'" required minlength="3" maxlength="1000">'+esc(finalidade)+'</textarea></label>'+
            '<label>Plano de contas<select name="categoria-'+index+'" required><option value="">Escolha a classificação</option>'+categorias.map(c=>'<option value="'+esc(c.id)+'"'+(c.id===sugestao?' selected':'')+'>'+esc([c.codigo,c.nome].filter(Boolean).join(' '))+'</option>').join('')+'</select></label>'+
            (i.financeiro_motivo ? '<small>Sugestão da IA: '+esc(i.financeiro_motivo)+'</small>' : '')+
            (necessidades.length>1 ? '<small>Este item reúne solicitações. Confira se a classificação atende à finalidade de todas elas.</small>' : '')+'</fieldset>';
        }).join('')+'<p data-erro role="alert"></p></div><footer><button type="button" class="btn btn-secondary" data-cancelar>Voltar</button><button type="submit" class="btn btn-primary">Confirmar classificação</button></footer></form>';
      let salvo=null;
      d.querySelector('[data-cancelar]').onclick=()=>d.close();
      d.addEventListener('close',()=>{d.remove();resolve(salvo);},{once:true});
      d.querySelector('form').onsubmit=async e=>{
        e.preventDefault(); const btn=d.querySelector('[type=submit]'); btn.disabled=true;
        try {
          const form=new FormData(e.target);
          salvo=await rpc('compras_classificar_itens',{p_id:documento.id,p_versao:documento.updated_at,p_itens:itens.map((i,index)=>({id:i.id,categoria_id:form.get('categoria-'+index),finalidade:form.get('finalidade-'+index)}))});
          d.close();
        } catch(error) {d.querySelector('[data-erro]').textContent=error.message;btn.disabled=false;}
      };
      document.body.append(d);d.showModal();
    });
  }
  window.ComprasClassificacao={revisar,contexto:()=>rpc('compras_classificacao_contexto',{}),definirDados,html};
})();
