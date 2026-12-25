/* Divergências de contagem (out/2026): Triagem e Expedição só registram as contagens; aqui o sistema pede a CONTAGEM GERAL
   do item no galpão (uma contagem vale para todas as divergências abertas do item), compara com o que deveria estar lá
   (estoque − manutenção − peças fora em outros eventos), sugere o resultado de cada divergência e o gestor confirma com o
   motivo (Parâmetros). Faltou de verdade: mostra em quais eventos a peça pode ter ficado. */
(function(){
 'use strict';
 const num=v=>v==null||v===''?null:Number(v);
 const fmt=v=>v==null?'—':Number(v).toLocaleString('pt-BR');
 const dataBr=v=>v?new Date(String(v).slice(0,10)+'T12:00:00').toLocaleDateString('pt-BR'):'-';
 const dataHora=v=>v?new Date(v).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
 let motivos=null;

 // distribui o que a contagem geral mostrou entre as divergências abertas do item
 function sugestoes(g,divs){
  const D=g.contado==null?null:Number(g.contado)-Number(g.esperado);
  const res=new Map();if(D==null)return {D,res};
  let perda=Math.max(0,-D),extra=Math.max(0,D);
  // Nov/2026 (teste do usuário final, item 6): a mesma peça que faltou no descarregamento e na triagem da volta do mesmo
  // pedido é UMA falta só. A perda é distribuída por pedido; as divergências do mesmo pedido recebem o mesmo resultado.
  const porPedido=new Map();
  divs.filter(d=>d.tipo==='falta').sort((a,b)=>String(a.criado_em).localeCompare(String(b.criado_em))).forEach(d=>{const k=String(d.pedido?.id||d.pedido?.numero||d.id);const l=porPedido.get(k)||[];l.push(d);porPedido.set(k,l);});
  porPedido.forEach(l=>{const q=Math.max(...l.map(d=>Number(d.quantidade||0)));const p=Math.min(q,perda);perda-=p;l.forEach((d,i)=>res.set(d.id,{final:Number(d.esperado)-p,perda:p,mesma:i>0}));});
  divs.filter(d=>d.tipo==='sobra').forEach(d=>{const a=Number(d.conferido)-Number(d.esperado),e=Math.min(a,extra);extra-=e;res.set(d.id,{final:Number(d.esperado)+e});});
  return {D,res,perdaSobrando:perda};
 }
 function situacao(d,final){return Number(final)===Number(d.esperado)?'bateu':'continua';}
 // Sem a coluna "Resolução" (pedido do usuário): o resultado de cada divergência é o que a contagem geral sugere; o gestor
 // escolhe um motivo por situação (faltou de verdade / erro de contagem / veio a mais…) e confirma todas do item juntas.
 function gruposMotivo(divs,res){
  const grupos=new Map();
  divs.forEach(d=>{const fin=res.get(d.id)?.final;const sit=situacao(d,fin);const chave=d.tipo+'|'+sit;
   const g=grupos.get(chave)||{chave,d,fin,sit,divs:[],rotulo:d.tipo==='falta'?(sit==='bateu'?'Faltou na contagem, mas as peças estão no galpão':'Faltou de verdade (vira perda)'):(sit==='bateu'?'Veio a mais por erro de contagem':'Veio a mais de verdade')};
   g.divs.push(d);grupos.set(chave,g);});
  return [...grupos.values()];
 }
 function resultadoTexto(d,s){if(!s)return '';const fin=Number(s.final);
  if(d.tipo==='falta'){if(s.mesma)return 'Mesma peça da outra contagem deste pedido';const perda=Number(d.esperado)-fin;return perda>0?'Perda de '+fmt(perda):'Peças no galpão';}
  const a=fin-Number(d.esperado);return a>0?fmt(a)+' a mais confirmada(s)':'Erro de contagem';}
 function opcoesMotivo(d,final,esc){const sit=situacao(d,final);return '<option value="">Escolha o motivo</option>'+(motivos||[]).filter(m=>m.etapa==='divergencia_'+d.tipo&&(!m.situacao||m.situacao===sit)).map(m=>'<option value="'+esc(m.id)+'">'+esc(m.nome)+'</option>').join('');}

 // histórico compacto numa linha só (rótulo pequeno em cima do número); diferente do que saiu fica destacado
 function historico(d,esc){
  const h=d.historico||{};
  const par=(a,b)=>b!=null&&a!=null&&Number(a)!==Number(b)?'<span class="dv-h-v"><s>'+fmt(a)+'</s>→<b>'+fmt(b)+'</b></span>':'<b>'+fmt(b??a)+'</b>';
  const difere=v=>v!=null&&Number(v)!==Number(h.saiu)?' is-dif':'';
  const cel=(rot,html,cls,title)=>'<span class="dv-h'+(cls||'')+'" title="'+esc(title||rot)+'"><small>'+rot+'</small>'+html+'</span>';
  return '<div class="dv-hist">'+cel('Saiu','<b>'+fmt(h.saiu)+'</b>','','Saiu (pedido)')+cel('Carregamento','<b>'+fmt(h.carregamento)+'</b>',difere(h.carregamento))+
   cel('Desmontagem','<b>'+fmt(h.desmontagem)+'</b>',difere(h.desmontagem),'Desmontagem'+(h.desmontagem_por?' · contado por '+h.desmontagem_por:''))+
   cel('Descarregamento',par(h.descarregamento_1,h.descarregamento),difere(h.descarregamento))+cel('Triagem da volta',par(h.triagem_1,h.triagem),difere(h.triagem))+'</div>'+
   (h.desmontagem_por?'<small class="dv-h-por">Desmontagem contada por '+esc(h.desmontagem_por)+'</small>':'');
 }

 window.AcervoDivergencias={
  async render({host,sb,empresa,esc,msg}){
   host.innerHTML='<div class="ac-card">Carregando divergências…</div>';
   const rpc=async(n,a)=>{const {data,error}=await sb.rpc(n,{p_empresa:empresa,...a});if(error)throw Error(error.message);return data;};
   if(!motivos){const {data}=await sb.from('logistica_motivos').select('id,nome,etapa,situacao,ativo').eq('empresa_id',empresa).in('etapa',['divergencia_falta','divergencia_sobra']).eq('ativo',true).order('nome');motivos=data||[];}
   let dados;
   try{dados=await rpc('acervo_divergencias',{});}catch(e){host.innerHTML='<div class="ac-card">'+esc(e.message)+'</div>';return;}
   const podeResolver=dados?.pode!==false;
   const pend=dados.contagens.filter(g=>g.status==='pendente');
   const badge=document.querySelector('[data-aba="divergencias"] .tab-badge');if(badge)badge.textContent=pend.length||'';
   const abertas=dados.divergencias.filter(d=>!d.resolvida_em),resolvidas=dados.divergencias.filter(d=>d.resolvida_em).sort((a,b)=>String(b.resolvida_em).localeCompare(String(a.resolvida_em)));
   // Tabela (pedido do usuário: "não quero em formato de card... podem ser muitos itens"; depois "esteticamente mais bonita,
   // melhor distribuída... histórico de contagem como um ícone"): uma linha por divergência. Item, contagem geral e
   // confirmação ocupam as linhas do mesmo item (rowspan): uma contagem e um Confirmar valem para todas elas.
   const ICONE_HIST='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v4h4"/><path d="M12 7v5l3 2"/></svg>';
   // 26/12/2026 (pedido do usuário): agrupado por PEDIDO, com Pedido e Decorador em colunas separadas. A contagem geral e a
   // confirmação continuam sendo do ITEM: aparecem na primeira linha do item; nas outras, um aviso aponta para ela.
   const fotosCli=host.__dvFotos||(host.__dvFotos=new Map());
   const nomesCli=[...new Set(abertas.map(d=>d.pedido?.cliente).filter(n=>n&&!fotosCli.has(n)))];
   if(nomesCli.length){try{const {data}=await sb.from('clientes_empresas').select('nome_razao,catalogo_logo_url').eq('empresa_id',empresa).in('nome_razao',nomesCli);nomesCli.forEach(n=>fotosCli.set(n,''));(data||[]).forEach(c=>fotosCli.set(c.nome_razao,c.catalogo_logo_url||''));}catch{}}
   const iniciais=n=>String(n||'?').trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase();
   const decoradorHtml=n=>{const f=fotosCli.get(n);return '<div class="dv-deco">'+(/^https?:/.test(f||'')?'<img src="'+esc(f)+'" alt="">':'<span class="dv-deco-ini">'+esc(iniciais(n))+'</span>')+'<b>'+esc(n||'Sem cliente')+'</b></div>';};
   const itemCel=(g,it)=>{const foto=/^https?:/.test(it.foto||'')?'<img src="'+esc(window.AcervoImagens?.exibicao(it.foto,192) || it.foto)+'" alt="">':'';
    const contado=g&&g.contado!=null;
    return '<div class="dv-item-id"><span class="dv-foto">'+foto+'</span><div><b class="dv-item-nome" title="'+esc(it.nome||'Item')+'">'+esc(it.nome||'Item')+'</b><small>'+esc(it.codigo||'')+'</small>'+(g?'<span class="dv-status '+(contado?'contada':'pend')+'">'+(contado?'Contado · falta confirmar':(dados.bloqueia?'Bloqueado · aguardando contagem':'Aguardando contagem'))+'</span>':'')+'</div></div>';};
   const contagemHtml=(g,divs,D,perdaSobrando)=>{const contado=g.contado!=null;
    return (!contado&&!podeResolver?'<small class="dv-espera">Aguardando a contagem geral</small>':!contado
     ?'<form class="dv-contar" data-contar="'+esc(g.id)+'"><label><span>Quantas há no galpão?</span><input type="number" min="0" step="1" inputmode="numeric" required title="Conte tudo que está no galpão, inclusive o que acabou de voltar" aria-label="Quantas unidades deste item há no galpão agora"></label><button class="btn primary">Registrar</button></form>'
     :'<div class="dv-conta"><div class="dv-conta-num"><span><small>Deveria ter</small><b class="dv-deveria">'+fmt(g.esperado)+'</b></span><span><small>Contado</small><b class="dv-contado'+(D<0?' is-perda':D>0?' is-sobra':' is-ok')+'">'+fmt(g.contado)+'</b></span></div><small class="dv-conta-conta">Estoque '+fmt(g.estoque)+' − manutenção '+fmt(g.manutencao)+' − fora '+fmt(g.fora)+(g.contado_por?' · contado por '+esc(g.contado_por):'')+'</small></div>'+
      '<p class="dv-sugestao '+(D<0?'is-perda':'is-ok')+'">'+(D===0?'Bateu: as peças estão no galpão.':D<0?'Faltam <b>'+fmt(-D)+'</b> no galpão.':'<b>'+fmt(D)+'</b> a mais no galpão.')+
      (perdaSobrando>0?' '+fmt(perdaSobrando)+' sem divergência que explique: confira o estoque.':'')+'</p>');};
   const confirmarHtml=(g,divs,res)=>{const contado=g.contado!=null;
    return contado&&!podeResolver&&divs.length?'<small class="dv-espera">Quem tem a permissão “Resolver divergências de contagem” confirma.</small>':!contado?'<small class="dv-espera">Faça a contagem geral primeiro</small>':!divs.length?'':
     '<form class="dv-confirmar" data-confirmar-item="'+esc(g.item_id)+'">'+gruposMotivo(divs,res).map(gr=>'<label><span>'+esc(gr.rotulo)+(gr.divs.length>1?' · '+gr.divs.length+' pedidos':'')+'</span><select data-motivo-grupo="'+esc(gr.chave)+'">'+opcoesMotivo(gr.d,gr.fin,esc)+'</select></label>').join('')+'<button class="btn primary">Confirmar'+(divs.length>1?' as '+divs.length:'')+'</button></form>';};
   const histHtml=d=>{const h=d.historico||{},volta=h.triagem??h.descarregamento;return '<details class="dv-hist-pop"><summary title="Histórico das contagens" aria-label="Ver o histórico das contagens do Pedido '+esc(d.pedido.numero)+'">'+ICONE_HIST+'<span>'+fmt(h.saiu)+' → '+fmt(volta)+'</span></summary><div class="dv-hist-box"><strong>Histórico das contagens · Pedido '+esc(d.pedido.numero)+'</strong>'+historico(d,esc)+'</div></details>';};
   const houveHtml=(d,sug)=>'<div class="dv-houve"><span class="dv-tipo '+(d.tipo==='falta'?'falta':'sobra')+'">'+(d.tipo==='falta'?'Faltou '+fmt(d.quantidade):fmt(Number(d.conferido)-Number(d.esperado))+' a mais')+'</span><small class="dv-etapa">'+(d.etapa==='descarregamento'?'no descarregamento':'na triagem da volta')+'</small>'+(sug&&!sug.mesma?'<span class="dv-resultado'+(d.tipo==='falta'&&Number(d.esperado)-Number(sug.final)>0?' is-perda':'')+'">'+esc(resultadoTexto(d,sug))+'</span>':'')+'</div>';
   const tabelaPendentes=()=>{
    const porItem=new Map(pend.map(g=>[g.item_id,g]));
    const calc=new Map();pend.forEach(g=>{const divs=abertas.filter(d=>d.item_id===g.item_id);calc.set(g.item_id,{divs,...sugestoes(g,divs)});});
    const ordem=[...abertas].filter(d=>porItem.has(d.item_id)).sort((a,b)=>String(a.pedido?.numero).localeCompare(String(b.pedido?.numero),'pt-BR',{numeric:true})||String(a.item_id).localeCompare(String(b.item_id)));
    const grupos=new Map();ordem.forEach(d=>{const k=String(d.pedido?.id||d.pedido?.numero||'-');if(!grupos.has(k))grupos.set(k,[]);grupos.get(k).push(d);});
    // 26/12/2026: cada pedido num card próprio (pedido do usuário). As colunas têm a mesma largura em todos (colgroup).
    const visto=new Set(),cards=[];let html='';
    const fechar=()=>{if(html)cards.push(html);html='';};
    grupos.forEach(todas=>{fechar();const p=todas[0].pedido||{};
     // a mesma peça que faltou no descarregamento e na triagem da volta do mesmo pedido fica numa linha só
     const porIt=new Map();todas.forEach(d=>{if(!porIt.has(d.item_id))porIt.set(d.item_id,[]);porIt.get(d.item_id).push(d);});
     const lista=[...porIt.values()],span=lista.length;
     lista.forEach((ds,i)=>{const d=ds[0],g=porItem.get(d.item_id),c=calc.get(d.item_id),primeiro=!visto.has(d.item_id);visto.add(d.item_id);
      html+='<tr data-div="'+esc(d.id)+'" class="'+(i===0?'dv-ped-ini':'dv-ped-cont')+'">'+
       (i===0?'<td class="dv-c-pedido" rowspan="'+span+'"><b class="dv-num">'+esc(p.numero||'-')+'</b><small>'+dataBr(p.data)+'</small><small>'+esc(p.local||'')+'</small></td><td class="dv-c-deco" rowspan="'+span+'">'+decoradorHtml(p.cliente)+'</td>':'')+
       '<td class="dv-c-item">'+itemCel(g,g.item||{})+'</td><td class="dv-c-houve">'+ds.map(x=>houveHtml(x,c.res.get(x.id))).join('')+'</td><td class="dv-c-hist">'+histHtml(d)+'</td>'+
       (primeiro?'<td class="dv-c-contagem">'+contagemHtml(g,c.divs,c.D,c.perdaSobrando)+'</td><td class="dv-c-confirmar">'+confirmarHtml(g,c.divs,c.res)+'</td>'
        :'<td class="dv-c-contagem" colspan="2"><small class="dv-espera">Este item também está num pedido acima: conte e confirme lá (vale para os '+c.divs.length+' pedidos).</small></td>')+'</tr>';});
    });
    fechar();
    pend.filter(g=>!calc.get(g.item_id).divs.length).forEach(g=>{const c=calc.get(g.item_id);
     html+='<tr class="dv-ped-ini"><td class="dv-c-pedido">—</td><td class="dv-c-deco"><small class="dv-espera">Sem pedido</small></td><td class="dv-c-item">'+itemCel(g,g.item||{})+'</td><td class="dv-c-houve" colspan="2"><small class="dv-espera">Sem divergência aberta</small></td><td class="dv-c-contagem">'+contagemHtml(g,[],c.D,c.perdaSobrando)+'</td><td class="dv-c-confirmar"></td></tr>';});
    fechar();
    const cols='<colgroup><col class="dv-col-ped"><col class="dv-col-deco"><col class="dv-col-item"><col class="dv-col-houve"><col class="dv-col-hist"><col class="dv-col-cont"><col class="dv-col-conf"></colgroup>';
    const cab='<thead><tr><th>Pedido</th><th>Decorador</th><th>Item</th><th>O que houve</th><th class="dv-th-hist" title="Histórico das contagens">Histórico</th><th>Contagem geral</th><th>Confirmar</th></tr></thead>';
    return '<div class="dv-cards-pedidos">'+cards.map((h,i)=>'<div class="ac-card dv-card-tabela dv-card-pedido"><div class="dv-rolar"><table class="dv-tabela dv-por-pedido'+(i?' dv-sem-cab':'')+'">'+cols+cab+'<tbody>'+h+'</tbody></table></div></div>').join('')+'</div>';
   };
   // (16/11/2026) abas Em aberto | Resolvidas (no lugar do bloco antigo de resolvidas, que era só texto)
   const verResolvidas=!!host.__dvResolvidas;
   const abas='<div class="ac-oc-barra" role="tablist" aria-label="Divergências"><button type="button" role="tab" data-dv-hist="0" aria-selected="'+!verResolvidas+'">Em aberto</button><button type="button" role="tab" data-dv-hist="1" aria-selected="'+verResolvidas+'">Resolvidas</button></div>';
   const itemDe=new Map(dados.contagens.map(g=>[g.item_id,{...(g.item||{}),contagem:g}]));
   const faltando=[...new Set(resolvidas.map(d=>d.item_id).filter(id=>id&&!itemDe.has(id)))];
   if(verResolvidas&&faltando.length){try{const {data}=await sb.from('itens').select('id,descricao_total,produto,codigo,foto_url').in('id',faltando);(data||[]).forEach(it=>itemDe.set(it.id,{nome:it.descricao_total||it.produto,codigo:it.codigo,foto:it.foto_url}));}catch{}}
   const linhaResolvida=d=>{const it=itemDe.get(d.item_id)||{},h=d.historico||{},volta=h.triagem??h.descarregamento;
    const foto=/^https?:/.test(it.foto||'')?'<img src="'+esc(window.AcervoImagens?.exibicao(it.foto,192) || it.foto)+'" alt="">':'';
    const hist='<details class="dv-hist-pop"><summary title="Histórico das contagens" aria-label="Ver o histórico das contagens do Pedido '+esc(d.pedido.numero)+'">'+ICONE_HIST+'<span>'+fmt(h.saiu)+' → '+fmt(volta)+'</span></summary><div class="dv-hist-box"><strong>Histórico das contagens · Pedido '+esc(d.pedido.numero)+'</strong>'+historico(d,esc)+'</div></details>';
    const g=it.contagem;
    return '<tr><td class="dv-c-item"><div class="dv-item-id"><span class="dv-foto">'+foto+'</span><div><b class="dv-item-nome" title="'+esc(it.nome||'Item')+'">'+esc(it.nome||'Item')+'</b><small>'+esc(it.codigo||'')+'</small></div></div></td>'
     +'<td class="dv-c-pedido"><div class="dv-ped-topo"><b>Pedido '+esc(d.pedido.numero)+'</b><span class="dv-tipo '+(d.tipo==='falta'?'falta':'sobra')+'">'+(d.tipo==='falta'?'Faltou '+fmt(d.quantidade):fmt(Number(d.conferido)-Number(d.esperado))+' a mais')+' · '+(d.etapa==='descarregamento'?'descarregamento':'triagem')+'</span></div><small>'+esc(d.pedido.cliente||'')+' · '+esc(d.pedido.local||'')+' · '+dataBr(d.pedido.data)+'</small></td>'
     +'<td class="dv-c-hist">'+hist+'</td>'
     +'<td class="dv-c-contagem">'+(g&&g.contado!=null?'<div class="dv-conta"><div class="dv-conta-num"><span><small>Deveria ter</small><b class="dv-deveria">'+fmt(g.esperado)+'</b></span><span><small>Contado</small><b class="dv-contado">'+fmt(g.contado)+'</b></span></div>'+(g.contado_por?'<small class="dv-conta-conta">contado por '+esc(g.contado_por)+'</small>':'')+'</div>':'<small class="dv-espera">—</small>')+'</td>'
     +'<td class="dv-c-resolucao"><p class="dv-resolucao-txt">'+esc(String(d.resolucao||'Resolvida').replace(/\s*—\s*[^\s—]+@[^\s—]+\s*$/,''))+'</p><small>'+esc(d.resolvido_por||'')+(d.resolvido_por?' · ':'')+dataHora(d.resolvida_em)+'</small></td></tr>';};
   host.innerHTML=abas+(verResolvidas
    ?(resolvidas.length?'<div class="ac-card dv-card-tabela"><div class="dv-rolar"><table class="dv-tabela dv-tabela-resolvidas"><thead><tr><th>Item</th><th>Pedido</th><th class="dv-th-hist" title="Histórico das contagens">Histórico</th><th>Contagem geral</th><th>Resolução</th></tr></thead><tbody>'+resolvidas.map(linhaResolvida).join('')+'</tbody></table></div></div>'
      :'<div class="ac-card dv-sem">Nenhuma divergência resolvida nos últimos 60 dias.</div>')
    :(pend.length?tabelaPendentes():'<div class="ac-card dv-sem">Nenhuma divergência de contagem pendente.</div>'));
   host.querySelectorAll('[data-dv-hist]').forEach(b=>b.onclick=()=>{host.__dvResolvidas=b.dataset.dvHist==='1';window.AcervoDivergencias.render({host,sb,empresa,esc,msg});});
   host.querySelectorAll('.dv-hist-pop').forEach(p=>p.addEventListener('toggle',()=>{if(p.open)host.querySelectorAll('.dv-hist-pop[open]').forEach(o=>{if(o!==p)o.open=false;});}));
   if(!host.__dvFora){host.__dvFora=true;document.addEventListener('click',e=>{if(!e.target.closest('.dv-hist-pop'))host.querySelectorAll('.dv-hist-pop[open]').forEach(o=>o.open=false);});}
   const recarregar=()=>window.AcervoDivergencias.render({host,sb,empresa,esc,msg});
   host.querySelectorAll('[data-contar]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button');b.disabled=true;try{await rpc('acervo_contagem_registrar',{p_contagem:f.dataset.contar,p_contado:Number(f.querySelector('input').value)});msg('Contagem geral registrada.');await recarregar();}catch(err){msg(err.message,true);b.disabled=false;}});
   host.querySelectorAll('[data-confirmar-item]').forEach(form=>form.onsubmit=async e=>{e.preventDefault();
    const g=pend.find(x=>x.item_id===form.dataset.confirmarItem);const divs=abertas.filter(d=>d.item_id===g.item_id);const {res}=sugestoes(g,divs);
    const grupos=gruposMotivo(divs,res),motivo=new Map();
    for(const gr of grupos){const v=form.querySelector('[data-motivo-grupo="'+CSS.escape(gr.chave)+'"]').value;if(!v){msg('Escolha o motivo: '+gr.rotulo+'.',true);return;}gr.divs.forEach(d=>motivo.set(d.id,v));}
    const perdas=divs.filter(d=>d.tipo==='falta'&&!res.get(d.id)?.mesma).map(d=>({d,p:Number(d.esperado)-Number(res.get(d.id)?.final)})).filter(x=>x.p>0);
    if(perdas.length&&window.confirmarGlobal&&!(await window.confirmarGlobal('Confirmar a perda de '+perdas.map(x=>x.p+' peça(s) no Pedido '+x.d.pedido.numero).join(', ')+'? Dá baixa no estoque.','Confirmar perda')))return;
    const btn=form.querySelector('button');btn.disabled=true;
    try{for(const d of divs)await rpc('acervo_divergencia_fechar',{p_id:d.id,p_contagem:Number(res.get(d.id)?.final),p_motivo:motivo.get(d.id)});msg(divs.length>1?'Divergências resolvidas.':'Divergência resolvida.');await recarregar();}
    catch(err){msg(err.message,true);btn.disabled=false;await recarregar();}});
  }
 };
})();
