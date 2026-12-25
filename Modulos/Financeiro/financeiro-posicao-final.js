(function(){
 'use strict';
 let selecionado=null, busca='', rodada=0, aba='pendentes';
 const soma=(a,k)=>a.reduce((t,x)=>t+(Number(x[k])||0),0);
 function indicadorPendentes(total){
  const aba=document.querySelector('#finAbas [data-aba="posicao"]');if(!aba)return;
  let badge=aba.querySelector('[data-cont="posicao"]');
  if(!badge){badge=document.createElement('span');badge.dataset.cont='posicao';badge.className='fin-conta-aba fin-posicao-contador';badge.setAttribute('aria-live','polite');aba.append(badge);}
  badge.textContent=total?String(total):'';badge.hidden=!total;
  aba.classList.toggle('fin-posicao-pendente',total>0);
  aba.setAttribute('aria-label','Posição final'+(total?' · '+total+' pedido(s) pendente(s)':''));
 }
 async function atualizarIndicador(sb,empresa){
  const pedidos=await window.PedidoFluxo.fila(sb,empresa,'posicao_final'),ids=[...new Set(pedidos.map(p=>p.id))],confirmados=new Set();
  for(let i=0;i<ids.length;i+=200){const {data,error}=await sb.from('fin_posicoes_finais').select('pedido_id,status').eq('empresa_id',empresa).in('pedido_id',ids.slice(i,i+200));if(error)throw Error(error.message);(data||[]).filter(p=>p.status==='confirmado').forEach(p=>confirmados.add(p.pedido_id));}
  indicadorPendentes(ids.filter(id=>!confirmados.has(id)).length);
 }
 function previewEvidencia(link){
  document.querySelector('dialog.pf-preview-evidencia')?.close();
  const anterior=document.activeElement,modal=document.createElement('dialog'),fechar=document.createElement('button'),imagem=document.createElement('img'),legenda=document.createElement('p');
  modal.className='pf-preview-evidencia';modal.setAttribute('aria-label','Prévia da evidência');
  fechar.type='button';fechar.className='pf-preview-fechar';fechar.textContent='×';fechar.setAttribute('aria-label','Fechar prévia');
  imagem.src=link.href;imagem.alt=link.querySelector('img')?.alt||'Evidência da ocorrência';
  legenda.textContent=link.title||'';
  imagem.onerror=()=>{imagem.hidden=true;legenda.textContent='Não foi possível carregar a foto. Feche a prévia e tente novamente.';};
  fechar.onclick=()=>modal.close();modal.addEventListener('click',ev=>{if(ev.target===modal)modal.close();});
  modal.addEventListener('close',()=>{modal.remove();if(anterior?.isConnected)anterior.focus();},{once:true});
  modal.append(fechar,imagem,legenda);document.body.append(modal);modal.showModal();fechar.focus();
 }
 async function render(ctx){
  const {S,rpc,brl,esc,dataBr}=ctx, host=document.getElementById('finConteudo'), n=++rodada;
  const ativo=()=>n===rodada&&S.aba==='posicao';
  host.innerHTML='<div class="fin-vazio">Carregando posições finais…</div>';
  const pedidos=await window.PedidoFluxo.fila(S.sb,S.emp,'posicao_final');
  const posicoes=[];
  for(let de=0;;de+=1000){
   const {data,error}=await S.sb.from('fin_posicoes_finais').select('pedido_id,status').eq('empresa_id',S.emp).order('pedido_id').range(de,de+999);
   if(error)throw error;posicoes.push(...(data||[]));if(!data||data.length<1000)break;
  }
  if(!ativo())return;
  const estados=new Map(posicoes.map(x=>[x.pedido_id,x.status]));
  const {data:motivosNaoCobrar,error:erroMotivos}=await S.sb.from('fin_posicao_motivos').select('id,nome,ativo,ordem').eq('empresa_id',S.emp).order('ordem').order('nome');
  if(erroMotivos)throw Error('Não foi possível carregar os motivos: '+erroMotivos.message);if(!ativo())return;
  // Foto do decorador (nov/2026): a mesma do catálogo (clientes_empresas.catalogo_logo_url), pelo cliente_id ou pelo nome.
  const fotos=new Map();
  try{
   const ids=[...new Set(pedidos.map(p=>p.cliente_id).filter(Boolean))];
   const nomes=[...new Set(pedidos.filter(p=>!p.cliente_id&&p.cliente_nome).map(p=>p.cliente_nome))];
   for(let i=0;i<ids.length;i+=150){const {data}=await S.sb.from('clientes_empresas').select('id,nome_razao,catalogo_logo_url').eq('empresa_id',S.emp).in('id',ids.slice(i,i+150));(data||[]).forEach(c=>{fotos.set('id:'+c.id,c.catalogo_logo_url);});}
   for(let i=0;i<nomes.length;i+=150){const {data}=await S.sb.from('clientes_empresas').select('nome_razao,catalogo_logo_url').eq('empresa_id',S.emp).in('nome_razao',nomes.slice(i,i+150));(data||[]).forEach(c=>{fotos.set('nome:'+String(c.nome_razao).trim().toLowerCase(),c.catalogo_logo_url);});}
  }catch(_){}
  if(!ativo())return;
  const fotoDe=p=>(p.cliente_id&&fotos.get('id:'+p.cliente_id))||fotos.get('nome:'+String(p.cliente_nome||'').trim().toLowerCase())||'';
  const iniciais=n=>String(n||'?').trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'?';
  const avatar=(p,cls)=>{const u=fotoDe(p);let img='';try{const x=new URL(u);if(['https:','http:'].includes(x.protocol))img='<img src="'+esc(x.href)+'" alt="" loading="lazy" onerror="this.remove()">';}catch{}return '<span class="pf-avatar '+(cls||'')+'" aria-hidden="true"><b>'+esc(iniciais(p.cliente_nome))+'</b>'+img+'</span>';};
  const concluido=p=>estados.get(p.id)==='confirmado';
  host.innerHTML='<div class="pf-layout"><aside class="pf-lateral"><nav class="el-tabs pf-abas" role="tablist" aria-label="Posições finais"><button type="button" role="tab" data-pf-aba="pendentes">Pendentes <span class="tab-badge" data-pf-cont></span></button><button type="button" role="tab" data-pf-aba="concluidos">Concluídos</button></nav><input type="search" aria-label="Buscar pedido na posição final" placeholder="Pedido, cliente ou local" value="'+esc(busca)+'"><div class="pf-lista"></div></aside><section class="pf-detalhe"><div class="fin-vazio">Selecione um pedido para conferir a posição final.</div></section></div>';
  const lista=host.querySelector('.pf-lista'), detalhe=host.querySelector('.pf-detalhe');let abertura=0,b=null,linhas=[],bvSel=null;
  function listar(){
   const filtro=busca.toLocaleLowerCase('pt-BR');
   host.querySelectorAll('[data-pf-aba]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.pfAba===aba)));
   const pend=pedidos.filter(p=>!concluido(p)).length, cont=host.querySelector('[data-pf-cont]');if(cont)cont.textContent=pend?String(pend):'';indicadorPendentes(pend);
   lista.innerHTML=pedidos.filter(p=>(aba==='concluidos')===concluido(p)).filter(p=>[p.numero_pedido,p.cliente_nome,p.local_nome].join(' ').toLocaleLowerCase('pt-BR').includes(filtro)).map(p=>'<button type="button" class="pf-pedido '+(concluido(p)?'is-concluido':'is-pendente')+'" data-id="'+esc(p.id)+'" aria-current="'+(p.id===selecionado)+'">'+avatar(p)+'<span class="pf-pedido-txt"><strong class="pf-pedido-numero" aria-label="Pedido '+esc(p.numero_pedido)+'">'+esc(p.numero_pedido)+'</strong><span>'+esc(p.cliente_nome)+'</span><small>'+esc(p.local_nome||'')+' · '+dataBr(p.data_evento)+'</small><small>'+(concluido(p)?'Posição confirmada':estados.has(p.id)?'Em análise':'A conferir')+'</small></span></button>').join('')||'<div class="pf-vazio">'+(aba==='concluidos'?'Nenhum pedido concluído.':'Nenhum pedido pendente.')+'</div>';
  }
  host.querySelector('.pf-abas').addEventListener('click',e=>{const t=e.target.closest('[data-pf-aba]');if(!t||t.dataset.pfAba===aba)return;aba=t.dataset.pfAba;listar();const primeiro=lista.querySelector('[data-id]');if(primeiro)abrir(primeiro.dataset.id);else{selecionado=null;detalhe.innerHTML='<div class="fin-vazio">Nenhum pedido nesta aba.</div>';}});
  host.querySelector('input[type=search]').addEventListener('input',e=>{busca=e.target.value;listar();});
  lista.addEventListener('click',e=>{const bt=e.target.closest('[data-id]');if(bt)abrir(bt.dataset.id);});
  async function abrir(id){
   selecionado=id;listar();const req=++abertura;detalhe.innerHTML='<div class="fin-vazio">Carregando pedido…</div>';
   try{const dados=await rpc('fin_posicao_final_base',{p_empresa:S.emp,p_pedido:id});if(window.EvidenciasOperacao){try{const ids=[...new Set([id,...(dados.pedido.extras||[]).map(p=>p.id)].filter(Boolean))];dados.evidencias=(await Promise.all(ids.map(pedido=>window.EvidenciasOperacao.carregar(S.sb,S.emp,pedido)))).flat();}catch(e){dados.evidenciasErro=e.message;}}try{dados.divergencias=await rpc('fin_posicao_divergencias',{p_empresa:S.emp,p_pedido:id})||[];}catch(_){dados.divergencias=[];}try{const ids=[...new Set([id,...(dados.pedido.extras||[]).map(p=>p.id)].filter(Boolean))];const {data:cfgs}=await S.sb.from('separacoes_pedidos').select('id,observacoes->pagamento_config').in('id',ids);dados.abatimentos=abatimentosDe((cfgs||[]).map(c=>c.pagamento_config));}catch(_){dados.abatimentos=null;}if(!ativo()||req!==abertura)return;b=dados;montar();}
   catch(e){if(ativo()&&req===abertura)detalhe.innerHTML='<p class="pf-erro" role="alert">'+esc(e.message)+'</p>';}
  }
  function evidenciasDoItem(item,evidencias=b.evidencias||[]){
   const chave=String(item.chave||'').replace(/^(credito|avaria|desaparecido):/,'');
   return evidencias.filter(e=>{
    if(String(e.chave)!==chave)return false;
    const tipo=['danificado','desistencia','nao_encontrado'].includes(e.descricao)?e.descricao:null;
    if(item.tipo==='avaria')return !tipo||tipo==='danificado';
    if(item.tipo==='desaparecido')return e.etapa==='coleta'&&(!tipo||tipo==='nao_encontrado');
    return e.etapa==='entrega'&&(!tipo||tipo==='desistencia'||tipo==='nao_encontrado');
   });
  }
  function financeiroUnificado(){
   const recebido=p=>Number(p.valor||0)+Number(p.juros||0)+Number(p.multa||0)-Number(p.desconto||0);
   const linhasTitulos=b.titulos.filter(t=>t.status!=='cancelado'||b.pagamentos.some(p=>p.receber_id===t.id));
   const recebidoCel=(pagos,juros,desconto,total)=>{
    if(!pagos.length)return '<span class="pf-nota">\u2014</span>';
    const det=pagos.map(p=>brl(recebido(p))+' em '+dataBr(p.data)+' \u00b7 '+(p.forma||'forma n\u00e3o informada')+(p.estornado_em?' (estornado)':'')).join(' | ')+(juros?' | Juros / multa: '+brl(juros):'')+(desconto?' | Desconto: '+brl(desconto):'');
    return '<span class="pf-recebido" tabindex="0" data-dica="'+esc(pagos.length+(pagos.length>1?' recebimentos':' recebimento'))+'" data-dica2="'+esc(det)+'"><strong>'+brl(total)+'</strong><small class="pf-nota">'+dataBr(pagos[pagos.length-1].data)+(pagos.length>1?' \u00b7 '+pagos.length+' vezes':'')+'</small></span>';
   };
   return '<div class="pf-bloco"><h4>Pagamentos do pedido</h4><div class="pf-scroll"><table class="pf-tabela pf-financeiro-unificado"><thead><tr><th>Descri\u00e7\u00e3o</th><th>Vencimento</th><th>Valor</th><th>Recebido</th><th>Em aberto</th></tr></thead><tbody>'+linhasTitulos.map(t=>{
    const pagos=b.pagamentos.filter(p=>p.receber_id===t.id),validos=pagos.filter(p=>!p.estornado_em),juros=validos.reduce((v,p)=>v+Number(p.juros||0)+Number(p.multa||0),0),desconto=soma(validos,'desconto');
    return '<tr'+(t.status!=='cancelado'&&Number(t.aberto)<=0.004?' class="pf-quitado"':'')+'><td>'+esc(t.descricao)+((b.pedido.extras||[]).length&&t.pedido_numero?'<small class="pf-titulo-pedido">Pedido '+esc(t.pedido_numero)+'</small>':'')+(t.status==='cancelado'?'<small class="pf-nota">Cancelado</small>':'')+'</td><td>'+dataBr(t.vencimento)+'</td><td>'+brl(t.valor)+'</td><td>'+recebidoCel(pagos,juros,desconto,Number(t.recebido||0)+Number(t.compensado||0))+'</td><td><strong>'+brl(t.aberto)+'</strong><small class="pf-nota">'+(t.status==='cancelado'?'Cancelado':Number(t.aberto)>0?'Em aberto':'Quitado')+'</small></td></tr>';
   }).join('')+b.pagamentos.filter(p=>!linhasTitulos.some(t=>t.id===p.receber_id)).map(p=>'<tr><td>Recebimento sem t\u00edtulo dispon\u00edvel</td><td>\u2014</td><td>\u2014</td><td>'+recebidoCel([p],0,0,recebido(p))+'</td><td>\u2014</td></tr>').join('')+'</tbody></table>'+(linhasTitulos.length||b.pagamentos.length?'':'<div class="pf-vazio">Nenhum t\u00edtulo ou pagamento registrado.</div>')+'</div></div>';
  }
  // BV do decorador (nov/2026): o Comercial indicou no pedido quem recebe e quanto; aqui o Financeiro aprova (pode
  // descontar, ex.: itens danificados) ou não. Só ao confirmar a posição final o BV aprovado vai para Contas a pagar.
  const bvParteFinal=(pt,total,desc)=>total>0?Math.round(Number(pt.valor||0)*(total-desc)/total*100)/100:0;
  function blocoBv(final){
   const v=b.bv; if(!v)return '';
   const ini=(n)=>String(n||'?').trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase();
   const pessoa=(pt)=>{let img='';try{const u=new URL(pt.foto);if(['https:','http:'].includes(u.protocol))img='<img src="'+esc(u.href)+'" alt="" loading="lazy" onerror="this.remove()">';}catch{}return '<span class="pf-avatar" aria-hidden="true"><b>'+esc(ini(pt.nome))+'</b>'+img+'</span><b>'+esc(pt.nome)+'</b>';};
   const total=Number(v.valor||0), decidido=v.aprovacao!=='pendente';
   const desc=decidido?Number(v.desconto||0):(bvSel.decisao==='aprovar'?Number(bvSel.desconto||0):0);
   const aprovado=decidido?v.aprovacao==='aprovado':bvSel.decisao==='aprovar', reprovado=decidido?v.aprovacao==='reprovado':bvSel.decisao==='reprovar';
   const aprovar=()=>'<div class="pf-cobrar-botoes pf-bv-botoes" role="group" aria-label="Aprovar o BV do pedido">'+[['aprovar','Sim'],['reprovar','N\u00e3o']].map(([k,t])=>'<button type="button" data-bv-decisao="'+k+'" value="'+(k==='aprovar'?'cobrar':'dispensar')+'" aria-pressed="'+((k==='aprovar'&&aprovado)||(k==='reprovar'&&reprovado))+'" '+(decidido||final?'disabled':'')+'>'+t+'</button>').join('')+'</div>';
   const usar=()=>'<div class="pf-cobrar-botoes pf-bv-botoes" role="group" aria-label="Utilizar BV para abater saldos em aberto">'+[[true,'Sim'],[false,'N\u00e3o']].map(([k,t])=>'<button type="button" data-bv-saldos="'+k+'" value="'+(k?'cobrar':'dispensar')+'" aria-pressed="'+(bvSel.utilizarSaldos===k)+'" '+(decidido||final||reprovado?'disabled':'')+'>'+t+'</button>').join('')+'</div>';
   const linhasBv=(v.partes||[]).map(pt=>'<tr><td><div class="pf-bv-pessoa">'+pessoa(pt)+'</div></td><td>'+brl(v.base)+'</td><td>'+esc(String(pt.percentual).replace('.',','))+'%</td><td>'+brl(pt.valor)+'</td><td><strong data-bv-parte="'+esc(pt.cliente_id)+'">'+brl(valorBvParte(pt))+'</strong></td><td>'+aprovar()+'</td><td>'+usar()+'</td></tr>').join('');
   const cab='<h4>BV do decorador <small class="pf-bv-sub">'+esc(String(v.percentual).replace('.',','))+'% sobre a locação de '+brl(v.base)+(v.manual?' · negociado no pedido':'')+'</small><span class="pf-info" tabindex="0" data-dica="Quando o BV é pago" data-dica2="O BV só vai para Contas a pagar quando a posição final for confirmada com o BV aprovado. O desconto é repartido entre as pessoas na proporção de cada parte." aria-label="Quando o BV é pago">i</span></h4>'+(v.observacao?'<p class="pf-nota">'+esc(v.observacao)+'</p>':'');
   const tabela='<div class="pf-scroll"><table class="pf-tabela pf-bv-tabela"><thead><tr><th>Quem recebe</th><th>Valor da loca&#231;&#227;o</th><th>Parte</th><th>BV indicado</th><th>A pagar</th><th>Aprovar o BV?</th><th class="pf-bv-usar-titulo">Utilizar BV para abater saldos em aberto?</th></tr></thead><tbody>'+linhasBv+'</tbody></table></div>';
   if(decidido||final){
    const st=v.aprovacao==='aprovado'?'<span class="pf-bv-st ok">BV aprovado'+(v.legado?' (antes da aprovação na Posição final)':'')+'</span>':v.aprovacao==='reprovado'?'<span class="pf-bv-st nao">BV não aprovado</span>':'<span class="pf-bv-st">Aguardando decisão</span>';
    return '<div class="pf-bloco pf-bv">'+cab+tabela+'<div class="pf-bv-res">'+st+(Number(v.desconto)>0?'<span>Desconto no BV: <b>'+brl(v.desconto)+'</b></span>':'')+(v.motivo?'<span>Motivo: '+esc(v.motivo)+'</span>':'')+(v.aprovacao==='aprovado'?'<span>Em Contas a pagar: <b>'+brl(v.valor_aprovado??v.valor)+'</b></span>':'')+'</div></div>';
   }
   return '<div class="pf-bloco pf-bv">'+cab+tabela+'</div>';
  }
  function blocoPosicaoFinal(final){
   const editavel=b.bv&&b.bv.aprovacao==='pendente'&&!final;
   const motivo=editavel?'<div class="pf-bv-decisao"><label class="pf-bv-campo pf-bv-motivo" data-bv-motivo-area '+(bvSel.decisao==='reprovar'?'':'hidden')+'><span>Motivo para n\u00e3o aprovar</span><input type="text" maxlength="500" data-bv-motivo value="'+esc(bvSel.motivo||'')+'"></label></div>':'';
   return '<section class="pf-bloco pf-fechamento"><h4>Posi\u00e7\u00e3o final</h4>'+motivo+'<div data-pf-composicao aria-live="polite"></div><label class="pf-bv-data-pagamento" data-pf-vencimento-area hidden><span>Vencimento da parcela única</span><input type="date" data-pf-vencimento-receber value="'+esc(bvSel.vencimentoReceber||'')+'" '+(final?'disabled':'required')+'></label><label class="pf-bv-data-pagamento" data-bv-data-area hidden><span>Data de pagamento do BV</span><input type="date" data-bv-data-pagamento value="'+esc(bvSel.dataPagamento||'')+'" '+(final?'disabled':'required')+'></label></section>';
  }
  function valorBvParte(pt){
   const v=b.bv;if(v.aprovacao==='reprovado'||(v.aprovacao==='pendente'&&bvSel.decisao==='reprovar'))return 0;
   const c=composicaoFinal();
   if(c.porPessoa)return Math.max(0,Number(pt.valor||0)-Number(c.porPessoa[pt.cliente_id]||0));
   return bvParteFinal(pt,Number(v.valor||0),v.aprovacao==='aprovado'?Number(v.desconto||0):Number(bvSel.desconto||0));
  }
  function separarSaldos(c,usar){
   return {...c,saldo:Math.round((Number(c.aberto||0)+Number(c.cobrancasOriginais||0)-Number(c.creditos||0)-Number(c.abatimento||0))*100)/100,saldoDecorador:Number(c.bv||0),utilizarSaldos:usar,dataPagamento:bvSel?.dataPagamento||null,vencimentoReceber:bvSel?.vencimentoReceber||null};
  }
  function composicaoFinal(){
   if(b.salvo?.status==='confirmado'&&b.salvo?.bv?.composicao_saldos)return separarSaldos(b.salvo.bv.composicao_saldos,b.salvo.bv.utilizar_saldos);
   const cent=v=>Math.round(Number(v||0)*100),final=b.salvo?.status==='confirmado';
   const titulos=b.titulos.filter(t=>t.status!=='cancelado'),tituloOcorrencia=titulos.find(t=>t.id===b.salvo?.receber_id);
   const aberto=titulos.filter(t=>!b.salvo?.receber_id||t.id!==b.salvo.receber_id).reduce((n,t)=>n+cent(t.aberto),0);
   const cobrancasAtuais=final?cent(tituloOcorrencia?.aberto):linhas.filter(x=>x.decisao==='cobrar').reduce((n,x)=>n+cent(valorFinal(x)),0);
   const creditos=final?cent(b.credito_titulo?.aberto??b.salvo?.credito):linhas.filter(x=>x.tipo==='credito'&&x.decisao==='credito').reduce((n,x)=>n+cent(x.valor),0);
   const v=b.bv,aprovado=v&&(v.aprovacao==='aprovado'||(v.aprovacao==='pendente'&&bvSel?.decisao==='aprovar'));
   const desconto=aprovado?cent(v.aprovacao==='aprovado'?v.desconto:bvSel.desconto):0;
   const bv=aprovado?(v.aprovacao==='aprovado'?cent(v.valor_aprovado??v.valor):Math.max(0,cent(v.valor)-desconto)):0;
   const abatimento=aprovado&&bvSel?.compensar?Math.min(desconto,final?cent(b.salvo?.bv?.compensado):cobrancasAtuais):0;
   const cobrancasOriginais=final?cobrancasAtuais+abatimento:cobrancasAtuais;
   const cobrancas=final?cobrancasAtuais:Math.max(0,cobrancasAtuais-abatimento);
   const novo=b.salvo?.status!=='confirmado'&&v?.aprovacao==='pendente';
   const cliente=(pedidos.find(p=>p.id===b.pedido.id)||{}).cliente_id||b.pedido.cliente_id;
   const parteCliente=(v?.partes||[]).filter(pt=>pt.cliente_id===cliente).reduce((n,pt)=>n+cent(pt.valor),0);
   const usar=novo&&aprovado&&bvSel.utilizarSaldos===true;
   const abater=usar?Math.min(parteCliente,aberto+cobrancasAtuais):0;
   const abaterPedido=Math.min(aberto,abater),abaterOcorrencias=abater-abaterPedido;
   const pendentes=linhas.some(x=>x.decisao==='pendente')||!!(v&&v.aprovacao==='pendente'&&(!bvSel?.decisao||(bvSel.decisao==='aprovar'&&bvSel.utilizarSaldos===null)));
   if(novo)return separarSaldos({aberto:aberto/100,cobrancasOriginais:cobrancasAtuais/100,abatimento:abater/100,cobrancas:(cobrancasAtuais-abaterOcorrencias)/100,creditos:creditos/100,bv:aprovado?(cent(v.valor)-abater)/100:0,desconto:0,pendentes,porPessoa:cliente?{[cliente]:abater/100}:{},abaterPedido:abaterPedido/100,abaterOcorrencias:abaterOcorrencias/100},bvSel.utilizarSaldos);
   return separarSaldos({aberto:aberto/100,cobrancasOriginais:cobrancasOriginais/100,abatimento:abatimento/100,cobrancas:cobrancas/100,creditos:creditos/100,bv:bv/100,desconto:desconto/100,pendentes},bvSel?.utilizarSaldos);
  }
  function pintarPosicaoFinal(){
   const c=composicaoFinal(),area=detalhe.querySelector('[data-pf-composicao]');if(!area)return;
   const dataArea=detalhe.querySelector('[data-bv-data-area]');if(dataArea)dataArea.hidden=!(c.saldoDecorador>0);
   const vencimentoArea=detalhe.querySelector('[data-pf-vencimento-area]');if(vencimentoArea){vencimentoArea.hidden=!(c.saldo>0);vencimentoArea.remove();}
   area.innerHTML='<dl class="pf-composicao">'+[
    ['Em aberto do pedido',c.aberto,''],['Ocorr\u00eancias aprovadas',c.cobrancasOriginais,'+'],['Saldos quitados com o BV',c.abatimento,'\u2212'],['Cr\u00e9ditos aprovados',c.creditos,'\u2212']
   ].map(([nome,valor,sinal])=>'<div><dt>'+nome+'</dt><dd>'+sinal+' '+brl(valor)+'</dd></div>').join('')+'</dl><div class="pf-saldo-final '+(c.saldo<0?'credito':c.saldo>0?'custo':'zerado')+'"><span>'+(c.saldo<0?'Saldo a favor do cliente final':c.saldo>0?'Saldo a cobrar do cliente final':'Saldo do cliente final quitado')+'</span><strong>'+brl(Math.abs(c.saldo))+'</strong></div>'+(b.bv?'<div class="pf-decorador-saldo"><span>BV a receber pelo decorador</span><strong>'+brl(c.saldoDecorador)+'</strong></div>':'')+(c.utilizarSaldos===false&&c.saldoDecorador>0?'<p class="pf-fechamento-nota">Comiss\u00e3o preservada: os saldos do cliente final n\u00e3o ser\u00e3o abatidos do BV.</p>':'')+(c.pendentes?'<p class="pf-fechamento-nota">Pr\u00e9via: conclua as decis\u00f5es das ocorr\u00eancias e do BV para fechar os saldos.</p>':'');
   if(vencimentoArea)area.querySelector('.pf-saldo-final').after(vencimentoArea);
  }

  function ligarBv(){
   if(!b.bv||b.bv.aprovacao!=='pendente'||b.salvo?.status==='confirmado')return;
   const pintar=()=>{
    detalhe.querySelectorAll('[data-bv-decisao]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.bvDecisao===bvSel.decisao)));
    detalhe.querySelectorAll('[data-bv-saldos]').forEach(x=>{x.setAttribute('aria-pressed',String(String(bvSel.utilizarSaldos)===x.dataset.bvSaldos));x.disabled=bvSel.decisao==='reprovar';});
    detalhe.querySelector('[data-bv-motivo-area]').hidden=bvSel.decisao!=='reprovar';
    resumir();
   };
   detalhe.querySelectorAll('[data-bv-decisao]').forEach(x=>x.addEventListener('click',()=>{bvSel.decisao=x.dataset.bvDecisao;pintar();}));
   detalhe.querySelectorAll('[data-bv-saldos]').forEach(x=>x.addEventListener('click',()=>{bvSel.utilizarSaldos=x.dataset.bvSaldos==='true';pintar();}));
   detalhe.querySelector('[data-bv-motivo]').addEventListener('input',e=>bvSel.motivo=e.target.value);
  }

  function validarBv(confirmar){
   if(!confirmar||!b.bv)return true;
   if(composicaoFinal().saldoDecorador>0&&!bvSel.dataPagamento){window.alerta?.('Informe a data de pagamento do BV.','BV','aviso');detalhe.querySelector('[data-bv-data-pagamento]')?.focus();return false;}
   if(b.bv.aprovacao!=='pendente')return true;
   if(!bvSel.decisao){window.alerta?.('Decida se o BV deste pedido será aprovado.','BV','aviso');return false;}
   if(bvSel.decisao==='aprovar'&&bvSel.utilizarSaldos===null){window.alerta?.('Decida se o BV deve abater os saldos em aberto.','BV','aviso');return false;}
   if(bvSel.decisao==='reprovar'&&!bvSel.motivo.trim()){window.alerta?.('Informe o motivo para não aprovar o BV.','BV','aviso');return false;}
   return true;
  }
  function valorFinal(x){return x.tipo==='credito'?(x.decisao==='credito'?Number(x.valor||0):0):x.decisao==='cobrar'?Math.max(0,Number(x.valor||0)-Number(x.desconto||0)):0;}
  function seletorNaoCobrar(x,i){
   const id=x.justificativa_id||'',historico=!!x.justificativa,valor=historico?(id||'__historico__'):'';
   const opcoes=(motivosNaoCobrar||[]).filter(m=>m.ativo&&String(m.id)!==String(historico?id:''));
   return '<select data-justificativa="'+i+'" aria-label="Motivo para n\u00e3o cobrar '+esc(x.nome)+'" '+(x.decisao==='dispensar'?'':'hidden')+'><option value="">'+(opcoes.length||historico?'Selecione o motivo':'Cadastre em Par\u00e2metros > Financeiro')+'</option>'+(historico?'<option value="'+esc(valor)+'" data-nome="'+esc(x.justificativa)+'" selected>'+esc(x.justificativa)+'</option>':'')+opcoes.map(m=>'<option value="'+esc(m.id)+'" data-nome="'+esc(m.nome)+'">'+esc(m.nome)+'</option>').join('')+'</select>';
  }
  function blocoMotivoNaoCobrar(x,i,final){
   if(x.tipo==='credito')return '<tr class="pf-motivo-linha pf-linha-'+x.decisao+'" data-motivo-nao="'+i+'" '+(x.decisao==='sem_credito'?'':'hidden')+'><td colspan="8"><div class="pf-nao-cobrar-motivo"><span class="pf-motivo-rotulo">Motivo para n\u00e3o dar o cr\u00e9dito</span>'+(final?'<p>'+esc(x.justificativa)+'</p>':'<input type="text" maxlength="500" data-justificativa-texto="'+i+'" aria-label="Motivo para n\u00e3o dar o cr\u00e9dito de '+esc(x.nome)+'" placeholder="Ex.: item n\u00e3o entregue a pedido do cliente, sem desconto combinado" value="'+esc(x.justificativa||'')+'">')+'</div></td></tr>';
   return '<tr class="pf-motivo-linha pf-linha-'+x.decisao+'" data-motivo-nao="'+i+'" '+(x.decisao==='dispensar'?'':'hidden')+'><td colspan="8"><div class="pf-nao-cobrar-motivo"><span class="pf-motivo-rotulo">Motivo para n\u00e3o cobrar</span>'+(final?'<p>'+esc(x.justificativa)+'</p>':seletorNaoCobrar(x,i))+'</div></td></tr>';
  }
  function campoCobranca(x,i,final){
   const cre=x.tipo==='credito';
   return '<div class="pf-cobrar-botoes" role="group" aria-label="'+(cre?'Dar cr\u00e9dito de ':'Cobrar ')+esc(x.nome)+'">'+(cre?[['credito','Sim'],['sem_credito','N\u00e3o']]:[['cobrar','Sim'],['dispensar','N\u00e3o']]).map(([valor,nome])=>'<button type="button" data-decisao="'+i+'" value="'+valor+'" aria-pressed="'+(x.decisao===valor)+'" '+(final?'disabled':'')+'>'+nome+'</button>').join('')+'</div>';
  }
  function blocoMotivoDesconto(x,i,final){
   if(x.tipo==='credito')return '';
   return '<tr class="pf-motivo-linha pf-motivo-desconto-linha pf-linha-'+x.decisao+'" data-motivo-desconto-linha="'+i+'" '+(x.decisao==='cobrar'&&Number(x.desconto)>0?'':'hidden')+'><td colspan="8"><div class="pf-nao-cobrar-motivo"><span class="pf-motivo-rotulo">Motivo do desconto</span>'+(final?'<p>'+esc(x.motivo_desconto||'')+'</p>':'<input type="text" maxlength="500" data-motivo-desconto="'+i+'" aria-label="Motivo do desconto de '+esc(x.nome)+'" placeholder="Informe o motivo do desconto" value="'+esc(x.motivo_desconto||'')+'">')+'</div></td></tr>';
  }
  function campoDesconto(x,i,final){
   if(x.tipo==='credito')return '<td>—</td>';
   if(final)return '<td>'+brl(x.desconto)+'</td>';
   return '<td><div class="pf-desconto" data-desconto-area="'+i+'" '+(x.decisao==='cobrar'?'':'hidden')+'><input type="text" inputmode="decimal" data-desconto="'+i+'" aria-label="Desconto de '+esc(x.nome)+'" value="'+brl(x.desconto)+'"></div><small data-sem-desconto="'+i+'" '+(x.decisao==='cobrar'?'hidden':'')+'>—</small></td>';
  }
  function validarDescontos(){
   for(const x of linhas){if(x.decisao==='sem_credito'&&!String(x.justificativa||'').trim()){window.alerta?.('Informe o motivo para n\u00e3o dar o cr\u00e9dito de '+x.nome,'Cr\u00e9dito','aviso');return false;}if(x.decisao!=='cobrar')continue;
    if(!Number.isFinite(Number(x.desconto||0))||Number(x.desconto)<0||Number(x.desconto)>Number(x.valor||0)){window.alerta?.('O desconto não pode superar o valor da ocorrência: '+x.nome,'Desconto','aviso');return false;}
    if(Number(x.desconto)>0&&!x.motivo_desconto?.trim()){window.alerta?.('Informe o motivo do desconto de '+x.nome,'Desconto','aviso');return false;}
   }return true;
  }
  async function documento(){
   if(!validarDescontos())return;
   const atual={...b,posicaoFinal:composicaoFinal()},itensDocumento=linhas.map(x=>({...x}));
   try{
    let evidencias=atual.evidencias||[];
    if(window.EvidenciasOperacao){const ids=[...new Set([atual.pedido.id,...(atual.pedido.extras||[]).map(p=>p.id)].filter(Boolean))];evidencias=(await Promise.all(ids.map(id=>window.EvidenciasOperacao.carregar(S.sb,S.emp,id)))).flat();}
    const ocorrencias=itensDocumento.map(x=>({...x,evidencias:evidenciasDoItem(x,evidencias)}));
    const modulo=await import('./financeiro-posicao-documento.mjs?v=20261210-status-numero');
    const {data,error}=await S.sb.from('empresas').select('nome,logo_url').eq('id',S.emp);if(error)throw Error(error.message);
    let endereco=atual.pedido.observacoes?.projeto_comercial?.dados?.evento?.endereco||'';
    if(atual.pedido.local_id){const {data:locais,error}=await S.sb.from('locais_empresas').select('endereco,numero_endereco').eq('empresa_id',S.emp).eq('id',atual.pedido.local_id);if(error)throw Error(error.message);const local=locais?.[0];if(local?.endereco)endereco=[local.endereco,local.numero_endereco&&!local.endereco.includes(String(local.numero_endereco))?local.numero_endereco:''].filter(Boolean).join(', ');}
    modulo.abrirDocumentoPosicao({base:atual,linhas:ocorrencias,empresa:data?.[0],decorador:{nome:atual.pedido.cliente_nome,logo_url:fotoDe(pedidos.find(p=>p.id===atual.pedido.id)||atual.pedido)},endereco});
   }catch(e){window.alerta?.(e.message,'Documento','erro');}
  }
  function montar(){
   const final=b.salvo?.status==='confirmado', mesmaFonte=b.salvo?.fonte===b.fonte;
   const decisoes=new Map((mesmaFonte?b.salvo?.itens||[]:[]).map(x=>[x.chave,x]));
   {const sv=b.salvo?.bv||{};bvSel={decisao:sv.decisao||null,desconto:Number(sv.desconto||0),motivo:sv.motivo||'',compensar:sv.compensar===true,utilizarSaldos:typeof sv.utilizar_saldos==='boolean'?sv.utilizar_saldos:null,dataPagamento:sv.data_pagamento||'',vencimentoReceber:sv.vencimento_receber||sv.unificacao?.vencimento||''};}
   linhas=final?b.salvo.itens:b.itens.map(x=>({...x,decisao:decisoes.get(x.chave)?.decisao||'pendente',justificativa:decisoes.get(x.chave)?.justificativa||'',justificativa_id:decisoes.get(x.chave)?.justificativa_id||null,desconto:Number(decisoes.get(x.chave)?.desconto||0),motivo_desconto:decisoes.get(x.chave)?.motivo_desconto||''}));
   {const ordem={credito:0,avaria:1,desaparecido:2};linhas=[...linhas].sort((a,c)=>(ordem[a.tipo]??9)-(ordem[c.tipo]??9));}
   detalhe.classList.add('fdg-sem-cor');
   detalhe.innerHTML='<header class="pf-cabecalho"><div class="pf-cab-cliente">'+avatar(pedidos.find(p=>p.id===b.pedido.id)||b.pedido,'grande')+'<div><h3>Pedido #'+esc(b.pedido.numero_pedido)+((b.pedido.extras||[]).length?' <small class="pf-extras">+ '+(b.pedido.extras||[]).map(x=>esc(x.numero)).join(', ')+'</small>':'')+'</h3><p>'+esc(b.pedido.cliente_nome)+' · '+esc(b.pedido.local_nome||'')+'</p></div></div><span class="pf-status '+(final?'ok':'')+'"'+(!final&&b.entrega_confirmada&&b.coleta_confirmada?' hidden':'')+'>'+(final?'Posi\u00e7\u00e3o confirmada':!b.entrega_confirmada?'Aguardando entrega':!b.coleta_confirmada?'Aguardando coleta':'')+'</span><div class="pf-resumo"></div></header><section id="pfPagamentosPedido" aria-label="Pagamentos do pedido" hidden>'+financeiroUnificado()+'</section>' +
    (b.salvo&&!mesmaFonte?'<p class="pf-erro">Entrega, coleta ou preços foram alterados após esta análise. '+(final?'Os lançamentos confirmados abaixo preservam o fechamento original; revise a diferença antes de novos acertos.':'As decisões anteriores precisam ser revistas.')+'</p>':'')+
    '<div class="pf-bloco"><h4>Créditos e ocorrências do evento</h4>'+divergenciasHtml(final)+'<div class="pf-scroll"><table class="pf-tabela pf-ocorrencias"><thead><tr><th>Item</th><th>Fotos</th><th>Qtd.</th><th>Valor unitário</th><th>Valor total</th><th>Desconto</th><th>Valor final</th><th>Cobrar / crédito</th></tr></thead><tbody>'+linhas.map((x,i)=>'<tr data-linha="'+i+'" data-tipo="'+esc(x.tipo)+'" class="pf-linha-'+x.decisao+'"><td><div class="pf-item">'+foto(x.foto_url)+'<div class="pf-item-txt"><b class="pf-item-nome" title="'+esc(x.nome)+'">'+esc(nomeSemMedidas(x.nome))+'</b>'+(medidasDe(x.nome)?'<small class="pf-item-medidas">'+esc(medidasDe(x.nome))+'</small>':'')+'<span class="pf-item-linha"><span class="pf-tipo pf-tipo-'+esc(x.tipo)+'">'+({credito:'Não entregue · crédito',avaria:'Avaria',desaparecido:'Não encontrado'}[x.tipo])+'</span>'+(x.motivo?'<span class="pf-info" tabindex="0" data-dica="'+esc(x.motivo)+'" data-dica2="Observação da confirmação" aria-label="Observação: '+esc(x.motivo)+'">i</span>':'')+'</span></div></div></td><td class="pf-fotos-coluna"><div class="pf-evidencias-item" data-evidencias-item="'+i+'"><span class="pf-sem-fotos">Sem fotos</span></div></td><td>'+esc(x.quantidade)+'</td><td>'+(x.unitario===null||x.unitario===undefined?'<small class="pf-nota">Sem preço</small>':brl(x.unitario))+'</td><td>'+(x.valor===null?'<small class="pf-nota">Sem preço</small>':brl(x.valor))+'</td>'+campoDesconto(x,i,final)+'<td><strong data-valor-cobrar="'+i+'">'+brl(valorFinal(x))+'</strong></td><td>'+campoCobranca(x,i,final)+'</td></tr>'+blocoMotivoNaoCobrar(x,i,final)+blocoMotivoDesconto(x,i,final)).join('')+'</tbody></table>'+(linhas.length?'':'<div class="pf-vazio">Nenhum item não entregue, avariado ou desaparecido nas confirmações registradas.</div>')+'</div></div>'+
    blocoBv(final)+blocoPosicaoFinal(final)+

    '<p class="pf-erro" role="alert" hidden></p><div class="pf-acoes"><span class="pf-info pf-info-rodape" tabindex="0" data-dica="Como a posição final é calculada" data-dica2="O crédito usa a locação dos itens não entregues. Avarias e itens não encontrados usam o valor de reposição. Ao confirmar, a cobrança entra em A receber e o crédito na conta do decorador." aria-label="Como a posição final é calculada">i</span><button type="button" class="fin-btn claro" data-documento>Gerar documento</button>'+(final?'<span class="pf-nota">Confirmada em '+dataBr(b.salvo.confirmado_em)+'. Lançamentos gerados uma única vez.</span>':'<button type="button" class="fin-btn claro" data-salvar>Salvar análise</button><button type="button" class="fin-btn" data-confirmar '+(!b.entrega_confirmada||!b.coleta_confirmada||(b.divergencias||[]).length?'disabled':'')+((b.divergencias||[]).length?' title="Resolva as divergências de contagem antes de confirmar"':'')+'>Confirmar posição final</button>')+'</div>';
   const cabecalhos=[...detalhe.querySelectorAll('.pf-ocorrencias th')].map(el=>el.textContent);detalhe.querySelectorAll('.pf-ocorrencias tbody tr[data-linha]').forEach(tr=>[...tr.children].forEach((td,i)=>td.dataset.label=cabecalhos[i]));
   detalhe.querySelectorAll('[data-evidencias-item]').forEach(galeria=>{
    const fotos=evidenciasDoItem(linhas[Number(galeria.dataset.evidenciasItem)]);
    if(fotos.length&&window.EvidenciasOperacao){
     window.EvidenciasOperacao.render(galeria,fotos,[],()=>{});
     galeria.querySelectorAll('a').forEach(link=>{link.removeAttribute('target');link.onclick=ev=>{ev.preventDefault();previewEvidencia(link);};});
    }
    else if(b.evidenciasErro){const nota=document.createElement('small');nota.className='pf-nota';nota.textContent='N\u00e3o foi poss\u00edvel carregar as fotos.';galeria.append(nota);}
   });
   detalhe.querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>img.remove()));
   detalhe.querySelectorAll('[data-decisao]').forEach(el=>el.addEventListener('click',()=>{const i=Number(el.dataset.decisao);linhas[i].decisao=el.value;detalhe.querySelectorAll('[data-decisao="'+i+'"]').forEach(botao=>botao.setAttribute("aria-pressed",String(botao.value===el.value)));if(el.value!=='cobrar'){linhas[i].desconto=0;linhas[i].motivo_desconto='';const campo=detalhe.querySelector('[data-desconto="'+i+'"]');if(campo)campo.value=brl(0);const motivo=detalhe.querySelector('[data-motivo-desconto="'+i+'"]');if(motivo){motivo.value='';motivo.hidden=true;}}const q=sel=>detalhe.querySelector(sel);const ml=q('[data-motivo-desconto-linha="'+i+'"]');if(ml){ml.className='pf-motivo-linha pf-motivo-desconto-linha pf-linha-'+el.value;ml.hidden=el.value!=='cobrar'||!(Number(linhas[i].desconto)>0);}const da=q('[data-desconto-area="'+i+'"]');if(da)da.hidden=el.value!=='cobrar';const sd=q('[data-sem-desconto="'+i+'"]');if(sd)sd.hidden=el.value==='cobrar';q('[data-linha="'+i+'"]').className='pf-linha-'+el.value;const mn=q('[data-motivo-nao="'+i+'"]');if(mn){mn.className='pf-motivo-linha pf-linha-'+el.value;mn.hidden=!['dispensar','sem_credito'].includes(el.value);}const js=q('[data-justificativa="'+i+'"]');if(js)js.hidden=el.value!=='dispensar';if(el.value!=='sem_credito'&&linhas[i].tipo==='credito'){linhas[i].justificativa='';const t=q('[data-justificativa-texto="'+i+'"]');if(t)t.value='';}resumir();}));
   detalhe.querySelectorAll('[data-justificativa-texto]').forEach(el=>el.addEventListener('input',()=>{const x=linhas[Number(el.dataset.justificativaTexto)];x.justificativa=el.value;x.justificativa_id=null;}));
   detalhe.querySelectorAll('[data-justificativa]').forEach(el=>el.addEventListener('change',()=>{const x=linhas[Number(el.dataset.justificativa)];x.justificativa_id=el.value&&el.value!=='__historico__'?el.value:null;x.justificativa=el.value?(el.selectedOptions[0]?.dataset.nome||''):'';}));
   detalhe.querySelectorAll('[data-desconto]').forEach(el=>el.addEventListener('input',()=>{const i=Number(el.dataset.desconto),v=Number(el.value.replace(/\D/g,'')||0)/100;linhas[i].desconto=v;el.value=brl(v);detalhe.querySelector('[data-motivo-desconto-linha="'+i+'"]').hidden=v===0;detalhe.querySelector('[data-motivo-desconto="'+i+'"]').hidden=v===0;resumir();}));
   detalhe.querySelectorAll('[data-motivo-desconto]').forEach(el=>el.addEventListener('input',()=>linhas[Number(el.dataset.motivoDesconto)].motivo_desconto=el.value));
   ligarBv();
   detalhe.querySelector('[data-pf-vencimento-receber]')?.addEventListener('input',e=>{bvSel.vencimentoReceber=e.target.value;});
   detalhe.querySelector('[data-bv-data-pagamento]')?.addEventListener('input',e=>{bvSel.dataPagamento=e.target.value;});
   detalhe.querySelector('[data-documento]').onclick=documento;
   detalhe.querySelector('.pf-resumo').addEventListener('click',e=>{const botao=e.target.closest('[data-pf-pagamentos]');if(!botao)return;const painel=detalhe.querySelector('#pfPagamentosPedido');painel.hidden=!painel.hidden;botao.setAttribute('aria-expanded',String(!painel.hidden));botao.querySelector('[aria-hidden]').innerHTML=painel.hidden?'&#9662;':'&#9652;';});
   detalhe.querySelector('[data-salvar]')?.addEventListener('click',()=>salvar(false));detalhe.querySelector('[data-confirmar]')?.addEventListener('click',()=>salvar(true));resumir();
  }
  // 25/12/2026: divergências de contagem em aberto (falta / sobra da volta e do descarregamento). Enquanto houver, a
  // posição final não pode ser confirmada: se a peça ficou no evento, o cliente precisa ser acionado.
  function divergenciasHtml(final){
   const lista=b.divergencias||[];if(!lista.length||final)return '';
   const etapa=e=>({retorno:'Triagem da volta',descarregamento:'Descarregamento'}[e]||e||'');
   return '<div class="pf-divergencias" role="alert"><p><strong>'+lista.length+' divergência(s) de contagem em aberto.</strong> Resolva na Gestão do acervo › Divergências antes de confirmar. Se a peça ficou no evento, acione o cliente.</p><table class="pf-tabela"><thead><tr><th>Item</th><th>Situação</th><th>Saiu</th><th>Voltou</th><th>Onde</th></tr></thead><tbody>'+lista.map(d=>'<tr><td><div class="pf-item">'+foto(d.foto)+'<div class="pf-item-txt"><b class="pf-item-nome" title="'+esc(d.item_nome)+'">'+esc(nomeSemMedidas(d.item_nome))+'</b>'+((b.pedido.extras||[]).length&&d.pedido_numero?'<small class="pf-item-medidas">Pedido '+esc(d.pedido_numero)+'</small>':'')+'</div></div></td><td><span class="pf-div-tipo pf-div-'+esc(d.tipo)+'">'+(d.tipo==='falta'?'Faltam '+esc(Math.abs(Number(d.quantidade||0))):esc(Math.abs(Number(d.quantidade||0)))+' a mais')+'</span></td><td>'+esc(d.esperado??'—')+'</td><td>'+esc(d.conferido??'—')+'</td><td>'+esc(etapa(d.etapa))+'</td></tr>').join('')+'</tbody></table></div>';
  }
  // nome e medidas separados: "(L) … (A) … (P) …" vai numa linha menor embaixo do nome
  function medidasDe(n){const m=String(n||'').match(/\(L\)[\s\S]*$/);return m?m[0].replace(/\s+/g,' ').trim():'';}
  function nomeSemMedidas(n){return String(n||'').replace(/\s*\(L\)[\s\S]*$/,'').replace(/\s+/g,' ').trim()||String(n||'');}
  function foto(url){try{const u=new URL(url);return ['https:','http:'].includes(u.protocol)?'<img src="'+esc(u.href)+'" alt="" loading="lazy">':'';}catch{return '';}}
  // 25/12/2026: descontos e abatimentos dados no pedido (BV descontado, crédito do cliente / saldo da conta). Sem isto a conta
  // "pedido − recebido" não fecha: o pedido mostra o valor cheio e as contas a receber já vêm com o abatimento.
  function numBr(v){if(typeof v==='number')return v;const s=String(v??'').trim();if(!s)return 0;const n=Number(s.includes(',')?s.replace(/\./g,'').replace(',','.'):s);return Number.isFinite(n)?n:0;}
  function abatimentosDe(cfgs){const r={bv:0,credito:0};(cfgs||[]).forEach(c=>{if(!c)return;r.bv+=numBr(c.descontoBvPedido)+numBr(c.descontoBV)+numBr(c.abatidoBV);r.credito+=numBr(c.creditoCliente);});r.total=Math.round((r.bv+r.credito)*100)/100;return r;}
  function resumir(){
   detalhe.querySelectorAll('[data-valor-cobrar]').forEach(el=>el.textContent=brl(valorFinal(linhas[Number(el.dataset.valorCobrar)])));
   pintarPosicaoFinal();
   (b.bv?.partes||[]).forEach(pt=>{const el=detalhe.querySelector('[data-bv-parte="'+CSS.escape(pt.cliente_id)+'"]');if(el)el.textContent=brl(valorBvParte(pt));});
   const titulos=b.titulos.filter(t=>t.status!=='cancelado');
   const aberto=soma(titulos,'aberto'),pago=b.pagamentos.filter(p=>!p.estornado_em).reduce((t,p)=>t+Number(p.valor)+Number(p.juros||0)+Number(p.multa||0)-Number(p.desconto||0),0);
   const expandido=!detalhe.querySelector('#pfPagamentosPedido').hidden;
   const ab=b.abatimentos;const abHtml=ab&&ab.total>0.004?'<div class="pf-resumo-desconto" tabindex="0" data-dica="Descontos e abatimentos do pedido" data-dica2="'+esc([ab.bv>0.004?'BV descontado: '+brl(ab.bv):'',ab.credito>0.004?'Crédito / saldo do cliente: '+brl(ab.credito):''].filter(Boolean).join(' | '))+'"><small>Descontos</small><strong>− '+brl(ab.total)+'</strong></div>':'';detalhe.querySelector('.pf-resumo').classList.toggle('com-desconto',!!abHtml);detalhe.querySelector('.pf-resumo').innerHTML='<div><small>Pedido</small><strong>'+brl(b.pedido.valor_total)+'</strong></div>'+abHtml+'<div class="pf-resumo-recebido"><button type="button" data-pf-pagamentos aria-controls="pfPagamentosPedido" aria-expanded="'+expandido+'"><small>Recebido <span aria-hidden="true">'+(expandido?'&#9652;':'&#9662;')+'</span></small><strong>'+brl(pago)+'</strong></button></div><div><small>Em aberto</small><strong>'+brl(aberto)+'</strong></div>';
  }
  async function salvar(confirmar){
   if(!validarDescontos()||!validarBv(confirmar))return;
   if(confirmar&&composicaoFinal().saldo>0&&!bvSel.vencimentoReceber){window.alerta?.('Informe o vencimento da parcela unificada.','Posi\u00e7\u00e3o final','aviso');detalhe.querySelector('[data-pf-vencimento-receber]')?.focus();return false;}
   // Nov/2026 (teste do usuário final, item 11): confirmar é definitivo; pergunta antes, mostrando o que falta receber.
   if(confirmar){
    const fechamento=composicaoFinal();
    const saldo=fechamento.saldo>0.004?brl(fechamento.saldo):'';
    const texto='Confirmar a posição final do pedido #'+(b.pedido.numero_pedido||'')+'? A cobrança e o crédito são lançados agora e não podem ser refeitos.'+(b.bv&&b.bv.aprovacao==='pendente'?(bvSel.decisao==='aprovar'?' O BV restante ('+brl(composicaoFinal().bv)+') vai para Contas a pagar.':' O BV não será pago.'):'')+(saldo?' Parcela unificada de '+saldo+' com vencimento em '+dataBr(bvSel.vencimentoReceber)+'.':fechamento.saldo<0?' Saldo a favor do cliente final: '+brl(Math.abs(fechamento.saldo))+'.':' Saldo do cliente final quitado.');
    const ok=typeof window.confirmarGlobal==='function'?await window.confirmarGlobal(texto,'Confirmar posição final',{confirmarTexto:'Confirmar',cancelarTexto:'Voltar'}):confirm(texto);
    if(!ok)return;
   }
   const erro=detalhe.querySelector('[role=alert]'),botoes=detalhe.querySelectorAll('.pf-acoes button'),req=abertura,analisado=b;erro.hidden=true;botoes.forEach(x=>x.disabled=true);
   try{
    const salvo=await rpc('fin_posicao_final_salvar_unificada',{p_empresa:S.emp,p_pedido:analisado.pedido.id,p_fonte:analisado.fonte,p_versao:analisado.salvo?.versao||0,p_decisoes:linhas.map(x=>({chave:x.chave,decisao:x.decisao,justificativa:x.justificativa,justificativa_id:x.justificativa_id||null,desconto:Number(x.desconto||0),motivo_desconto:x.motivo_desconto||''})),p_confirmar:confirmar,p_bv:b.bv?{decisao:b.bv.aprovacao==='pendente'?bvSel.decisao:b.bv.aprovacao==='aprovado'?'aprovar':'reprovar',desconto:0,motivo:bvSel.motivo||'',compensar:false,utilizar_saldos:b.bv.aprovacao==='pendente'?bvSel.utilizarSaldos:false,data_pagamento:bvSel.dataPagamento||null}:null,p_vencimento:bvSel.vencimentoReceber||null});
    estados.set(salvo.pedido.id,salvo.salvo.status);if(salvo.salvo.status==='confirmado')aba='concluidos';
    if(confirmar)window.alerta?.('Posição final do pedido #'+(salvo.pedido?.numero_pedido||analisado.pedido.numero_pedido||'')+' confirmada.','Posição final','sucesso');
    if(confirmar&&ctx.recarregar){await ctx.recarregar();return;}
    if(!ativo()||req!==abertura)return;b={...salvo,evidencias:analisado.evidencias,evidenciasErro:analisado.evidenciasErro};listar();montar();
   }catch(e){if(ativo()&&req===abertura){erro.textContent=e.message;erro.hidden=false;botoes.forEach(x=>x.disabled=false);if(!b.coleta_confirmada||!b.entrega_confirmada||(b.divergencias||[]).length)detalhe.querySelector('[data-confirmar]')?.setAttribute('disabled','');}}
  }
  {const sel=pedidos.find(p=>p.id===selecionado);if(sel)aba=concluido(sel)?'concluidos':'pendentes';}
  listar();
  if(selecionado&&pedidos.some(p=>p.id===selecionado))await abrir(selecionado);
  else{const primeiro=lista.querySelector('[data-id]');if(primeiro)await abrir(primeiro.dataset.id);}
 }
 window.FinanceiroPosicaoFinal={render,atualizarIndicador};
})();
