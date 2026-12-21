(function () {
  'use strict';
  const BASE = new URL('../../', document.currentScript.src);
  const FUSO = 'America/Sao_Paulo';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const hoje = () => new Intl.DateTimeFormat('en-CA', {timeZone:FUSO}).format(new Date());
  const dia = value => new Intl.DateTimeFormat('en-CA', {timeZone:FUSO}).format(new Date(value));
  const hora = value => new Intl.DateTimeFormat('pt-BR', {timeZone:FUSO,hour:'2-digit',minute:'2-digit'}).format(new Date(value));
  const data = iso => new Date(iso + 'T12:00:00Z');
  const somar = (iso, n) => { const d=data(iso);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10); };
  // O calendário termina no último dia do mês (sem dias do mês seguinte).
  const ultimoDia = mes => { const d=data(mes);d.setUTCMonth(d.getUTCMonth()+1,0);return d.toISOString().slice(0,10); };
  const tipos = {pessoal:'Pessoal',reuniao:'Reunião',tarefa:'Tarefa',operacao:'Operação'};
  function corItem(item) {
    if(item.tipo!=='operacao')return 'na-'+item.tipo;
    const etapa=String(item.etapa||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const nome=['descarregamento','carregamento','desmontagem','montagem','evento'].find(n=>etapa.includes(n)) ||
      (/triagem|separacao|conferencia/.test(etapa)?'triagem':'outra');
    return 'na-etapa-'+nome;
  }
  // Tarefas (19/12/2026): as minhas viram um item cada; as que eu passei para outros viram um item por grupo.
  function tarefasItens(lista, eu) {
    const hojeIso=hoje(),itens=[],grupos=new Map();
    for(const t of lista){
      if(t.responsavel_id===eu)itens.push({chave:'t:'+t.id,id:t.id,grupo:t.grupo_id,tipo:'tarefa',minha:true,titulo:t.descricao,data:t.prazo,hora:t.hora||'',concluida:t.concluida,atrasada:!t.concluida&&t.prazo<hojeIso,observacao:t.observacao,criador:t.criado_por===eu?'':t.criado_por_nome,criadoPorMim:t.criado_por===eu,reuniao:t.reuniao_id?{id:t.reuniao_id,titulo:t.reuniao_titulo}:null,pessoas:t.reuniao_id?'Da reunião '+(t.reuniao_titulo||''):(t.criado_por!==eu&&t.criado_por_nome?'Passada por '+t.criado_por_nome:'')});
      else if(t.criado_por===eu){const g=grupos.get(t.grupo_id)||{chave:'g:'+t.grupo_id,id:t.grupo_id,grupo:t.grupo_id,tipo:'tarefa',titulo:t.descricao,data:t.prazo,hora:t.hora||'',observacao:t.observacao,criadoPorMim:true,pessoasLista:[]};g.pessoasLista.push({id:t.id,nome:t.responsavel_nome,concluida:t.concluida,concluida_em:t.concluida_em});grupos.set(t.grupo_id,g);}
    }
    for(const g of grupos.values()){const feitas=g.pessoasLista.filter(p=>p.concluida).length;g.concluida=feitas===g.pessoasLista.length;g.atrasada=!g.concluida&&g.data<hojeIso;g.pessoas='Para '+g.pessoasLista.map(p=>p.nome).join(', ')+' · '+feitas+' de '+g.pessoasLista.length+' concluíram';itens.push(g);}
    return itens;
  }
  const instancias = new WeakMap();
  function navegar(url) { if(window.shellNavigate)window.shellNavigate(url);else if(window.parent!==window&&window.parent.shellNavigate)window.parent.shellNavigate(url);else location.href=new URL(url,BASE).href; }
  async function paginas(consulta) { let lista=[];for(let inicio=0;;inicio+=1000){const r=await consulta().range(inicio,inicio+999);if(r.error)throw r.error;lista.push(...(r.data||[]));if((r.data||[]).length<1000)return lista;} }

  async function montar(raiz) {
    if(!raiz || instancias.has(raiz))return;
    const S={nPessoal:0,nReuniao:0,convites:[],selecionado:hoje(),mes:hoje().slice(0,7)+'-01',filtro:'todos',itens:[],falhas:[],carregando:true,versao:0};
    instancias.set(raiz,S);
    raiz.classList.add('nossa-agenda');
    const completo=raiz.hasAttribute('data-agenda-completa');
    raiz.innerHTML=`<header class="na-cabecalho"><div class="na-titulo"><h2>Agenda</h2></div><div class="na-acoes">${completo?'':'<button type="button" data-na="completa">Abrir agenda completa <span aria-hidden="true">↗</span></button>'}<button type="button" class="na-principal" data-na="novo">＋ Novo</button></div></header><div class="na-filtros" role="group" aria-label="Filtrar agenda">${[['todos','Tudo'],['convite','Convites'],['pessoal','Meus compromissos'],['reuniao','Reuniões'],['tarefa','Tarefas'],['operacao','Operação']].map(([k,v])=>`<button type="button" data-filtro="${k}" aria-pressed="${k==='todos'}">${v}${['convite','pessoal','reuniao'].includes(k)?`<b class="na-filtro-n" data-n="${k}" hidden></b>`:''}</button>`).join('')}<span class="na-privacidade">Seus itens pessoais são privados</span></div><div class="na-aviso" role="status" hidden></div><div class="na-layout"><section class="na-calendario" aria-label="Calendário"><div class="na-cal-topo"><h3></h3><div><button type="button" data-na="anterior" aria-label="Mês anterior">‹</button><button type="button" data-na="hoje">Hoje</button><button type="button" data-na="proximo" aria-label="Próximo mês">›</button></div></div><div class="na-semana" aria-hidden="true">${['DOM','SEG','TER','QUA','QUI','SEX','SÁB'].map(d=>`<span>${d}</span>`).join('')}</div><div class="na-dias" role="group" aria-label="Dias do mês"></div><div class="na-legenda"><span class="na-pessoal">● Pessoal</span><span class="na-reuniao">● Reuniões</span><span class="na-tarefa">● Tarefas</span><span class="na-etapa-triagem">● Triagem</span><span class="na-etapa-carregamento">● Carregamento</span><span class="na-etapa-montagem">● Montagem</span><span class="na-etapa-desmontagem">● Desmontagem</span><span class="na-etapa-descarregamento">● Descarregamento</span></div></section><section class="na-programacao" aria-live="polite"><div class="na-dia-titulo"></div><div class="na-lista"></div><div class="na-links"><button type="button" data-na="reunioes">Ver reuniões ↗</button><button type="button" data-na="cronograma">Ver cronograma ↗</button></div></section></div>`;
    raiz.querySelector('.na-legenda').append(raiz.querySelector('.na-privacidade'));
    raiz.querySelector('.na-cabecalho').prepend(raiz.querySelector('.na-filtros'));
    await window.aguardarContexto?.();
    S.ctx=window.__CONTEXT||window.parent?.__CONTEXT||{};
    S.sb=window.supabaseClient||window.parent?.supabaseClient;
    if(!S.ctx.usuario_id && S.sb?.auth){const r=await S.sb.auth.getUser();S.ctx={...S.ctx,usuario_id:r.data?.user?.id};}

    function pintar() {
      if(!raiz.isConnected)return;
      const visiveis=S.itens.filter(i=>S.filtro==='todos'||(S.filtro==='convite'?i.convite:i.tipo===S.filtro));
      const contagem={convite:S.convites.length,pessoal:S.nPessoal||0,reuniao:S.nReuniao||0};raiz.querySelectorAll('.na-filtro-n').forEach(n=>{const v=contagem[n.dataset.n]||0;n.textContent=v;n.hidden=!v;});
      raiz.querySelectorAll('[data-filtro]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filtro===S.filtro)));
      raiz.querySelector('.na-cal-topo h3').textContent=data(S.mes).toLocaleDateString('pt-BR',{timeZone:FUSO,month:'long',year:'numeric'});
      const inicio=somar(S.mes,-data(S.mes).getUTCDay());
      raiz.querySelector('.na-dias').innerHTML=Array.from({length:data(S.mes).getUTCDay()+Number(ultimoDia(S.mes).slice(8))},(_,n)=>{
        const chave=somar(inicio,n),itens=visiveis.filter(i=>i.data===chave),contagens=[...new Set(itens.map(corItem))];
        return `<button type="button" class="na-dia${chave.slice(0,7)!==S.mes.slice(0,7)?' na-fora':''}${chave===hoje()?' na-hoje':''}" data-dia="${chave}" aria-pressed="${chave===S.selecionado}" ${chave===hoje()?'aria-current="date"':''} aria-label="${esc(data(chave).toLocaleDateString('pt-BR',{timeZone:FUSO,dateStyle:'full'}))}, ${itens.length} compromisso(s)"><span class="na-numero">${Number(chave.slice(8))}</span><span class="na-previas">${itens.slice(0,2).map(i=>`<span class="na-previa ${corItem(i)}${i.convite?' na-previa-convite':''}" title="${esc([i.etapa,i.hora,i.titulo].filter(Boolean).join(' - '))}">${esc(i.titulo)}</span>`).join('')}${itens.length>2?`<small>+${itens.length-2} atividades</small>`:''}</span><span class="na-pontos" aria-hidden="true">${contagens.map(t=>`<i class="${t}"></i>`).join('')}</span></button>`;
      }).join('');
      const modoConvites=S.filtro==='convite';
      const lista=modoConvites?[...S.convites].sort((a,b)=>(a.data+(a.hora||'')).localeCompare(b.data+(b.hora||''))):visiveis.filter(i=>i.data===S.selecionado).sort((a,b)=>(a.hora||'99:99').localeCompare(b.hora||'99:99')||a.titulo.localeCompare(b.titulo));
      raiz.querySelector('.na-dia-titulo').innerHTML=modoConvites?`<div><span>ESPERANDO SUA RESPOSTA</span><h3>Convites</h3></div><b>${lista.length}</b>`:`<div><span>${S.selecionado===hoje()?'HOJE':'PROGRAMAÇÃO DO DIA'}</span><h3>${esc(data(S.selecionado).toLocaleDateString('pt-BR',{timeZone:FUSO,weekday:'long',day:'numeric',month:'long'}))}</h3></div><b>${lista.length}</b>`;
      raiz.querySelector('.na-lista').innerHTML=S.carregando?'<div class="na-vazio" role="status">Carregando sua agenda…</div>':lista.length?lista.map(i=>`<article class="na-item na-${i.tipo} ${corItem(i)}${i.convite?' na-com-convite':''}${i.atrasada?' na-atrasada':''}${i.concluida?' na-feita':''}"><div class="na-hora">${modoConvites?`<small class="na-hora-dia">${esc(data(i.data).toLocaleDateString('pt-BR',{timeZone:FUSO,weekday:'short',day:'2-digit',month:'2-digit'}))}</small>`:''}${esc(i.hora||(i.tipo==='tarefa'?'Prazo':'Dia todo'))}</div>${i.minha?`<button type="button" class="na-check${i.concluida?' ok':''}" data-concluir="${esc(i.id)}" data-v="${!i.concluida}" aria-label="${i.concluida?'Reabrir':'Concluir'} tarefa"></button>`:''}<div class="na-item-corpo"><div class="na-item-tipo">${tipos[i.tipo]}${i.etapa?' · '+esc(i.etapa):''}${i.atrasada?' · Atrasada':''}${i.concluida?' · Concluída':''}</div><button type="button" class="na-item-abrir" data-item="${esc(i.chave)}">${esc(i.titulo)}</button>${i.local?`<p>${esc(i.local)}</p>`:''}${i.pessoas?`<small>${esc(i.pessoas)}</small>`:''}${i.tipo==='pessoal'?'<small class="na-so-voce">Somente você</small>':''}${i.convite?`<div class="na-convite"><span>Convite de ${esc(i.organizador||'um colega')} · você vai?</span><div><button type="button" class="na-sim" data-responder="confirmado" data-reuniao="${esc(i.id)}">Sim, vou</button><button type="button" class="na-nao" data-responder="recusado" data-reuniao="${esc(i.id)}">Não vou</button></div></div>`:''}</div><span class="na-item-seta" aria-hidden="true">↗</span></article>`).join(''):`<div class="na-vazio"><span aria-hidden="true">☀</span><h4>${modoConvites?'Nenhum convite esperando resposta':S.falhas.length?'Programação disponível':'Nenhum compromisso por aqui'}</h4><p>${S.falhas.length?'Algumas fontes não puderam ser carregadas. Tente novamente.':'Selecione outro dia ou adicione um compromisso ou uma tarefa.'}</p><button type="button" data-na="novo">＋ Adicionar compromisso</button></div>`;
      const aviso=raiz.querySelector('.na-aviso');aviso.hidden=!S.falhas.length;aviso.innerHTML=S.falhas.length?`Não foi possível carregar: ${S.falhas.map(esc).join(', ')}. <button type="button" data-na="atualizar">Tentar novamente</button>`:'';
    }
    async function carregar() {
      const versao=++S.versao;S.carregando=true;S.falhas=[];S.itens=[];pintar();
      const de=somar(S.mes,-data(S.mes).getUTCDay()),ate=ultimoDia(S.mes),sb=S.sb,emp=S.ctx.empresa_id,usuario=S.ctx.usuario_id;
      if(!sb||!emp||!usuario){S.carregando=false;S.falhas=['sua sessão'];pintar();return;}
      const fontes=await Promise.allSettled([
        sb.rpc('reunioes_listar',{p_empresa:emp,p_de:de,p_ate:ate}).then(r=>{if(r.error)throw r.error;return (r.data||[]).filter(i=>i.status!=='cancelada'&&i.minha_resposta!=='recusado').map(i=>({chave:'r:'+i.id,id:i.id,tipo:'reuniao',convite:i.minha_resposta==='pendente'&&!i.sou_organizador,organizador:i.organizador_nome,titulo:i.titulo,data:dia(i.inicio),hora:hora(i.inicio),local:i.local,pessoas:(i.participantes||[]).map(p=>p.nome).join(', ')}));}),
        paginas(()=>sb.from('operacao_etapas').select('id,nome,data,hora,pedido:separacoes_pedidos!inner(id,numero_pedido,cliente_nome,local_nome,status,status_comercial),pessoas:operacao_etapa_pessoas(nome,papel)').eq('empresa_id',emp).gte('data',de).lte('data',ate).order('data').order('id')).then(lista=>lista.filter(i=>i.pedido&&['aprovado','enviado','finalizado'].includes(i.pedido.status_comercial)&&i.pedido.status!=='cancelado').map(i=>({chave:'o:'+i.id,id:i.id,pedido:i.pedido.id,tipo:'operacao',titulo:i.pedido.cliente_nome||'Pedido '+i.pedido.numero_pedido,etapa:i.nome,data:i.data,hora:(i.hora||'').slice(0,5),local:i.pedido.local_nome,pessoas:(i.pessoas||[]).map(p=>p.nome).join(', ')}))),
        sb.rpc('agenda_tarefas',{p_empresa:emp,p_de:de,p_ate:ate}).then(r=>{if(r.error)throw r.error;return tarefasItens(r.data||[],usuario);}),
        paginas(()=>sb.from('agenda_pessoal').select('id,titulo,data,hora,local,descricao').eq('empresa_id',emp).eq('usuario_id',usuario).gte('data',de).lte('data',ate).order('data').order('id')).then(lista=>lista.map(i=>({...i,chave:'p:'+i.id,tipo:'pessoal',hora:(i.hora||'').slice(0,5)})))
      ]);
      if(versao!==S.versao)return;
      try{const rp=await sb.from('agenda_pessoal').select('data,hora').eq('empresa_id',emp).eq('usuario_id',usuario).gte('data',hoje()).limit(1000);if(rp.error)throw rp.error;
        const h=hoje(),agoraH=new Intl.DateTimeFormat('pt-BR',{timeZone:FUSO,hour:'2-digit',minute:'2-digit'}).format(new Date());
        S.nPessoal=(rp.data||[]).filter(i=>i.data>h||!i.hora||String(i.hora).slice(0,5)>agoraH).length;}catch(e){console.warn('[Agenda] compromissos futuros',e);}
      try{const rc=await sb.rpc('reunioes_listar',{p_empresa:emp,p_de:hoje(),p_ate:somar(hoje(),365)});if(rc.error)throw rc.error;if(versao!==S.versao)return;const agoraMs=Date.now();S.nReuniao=(rc.data||[]).filter(i=>i.status==='agendada'&&new Date(i.inicio).getTime()>agoraMs&&(i.sou_organizador||i.minha_resposta==='confirmado')).length;S.convites=(rc.data||[]).filter(i=>i.status==='agendada'&&i.minha_resposta==='pendente'&&!i.sou_organizador&&new Date(i.inicio).getTime()>Date.now()).map(i=>({chave:'r:'+i.id,id:i.id,tipo:'reuniao',convite:true,organizador:i.organizador_nome,titulo:i.titulo,data:dia(i.inicio),hora:hora(i.inicio),local:i.local,pessoas:(i.participantes||[]).map(p=>p.nome).join(', ')}));}catch(e){console.warn('[Agenda] convites',e);}
      fontes.forEach((r,n)=>{if(r.status==='fulfilled')S.itens.push(...r.value);else{S.falhas.push(['reuniões','operação','tarefas','compromissos pessoais'][n]);console.warn('[Agenda]',r.reason);}});
      S.carregando=false;pintar();
    }
    // Permissões e lista de pessoas, lidas uma vez.
    async function permissoes() {
      if(!S.perm)S.perm=S.sb.rpc('agenda_permissoes',{p_empresa:S.ctx.empresa_id}).then(r=>r.error?{}:(r.data||{})).catch(()=>({}));
      return S.perm;
    }
    async function pessoasEquipe() {
      if(!S.pessoas)S.pessoas=S.sb.rpc('reunioes_pessoas',{p_empresa:S.ctx.empresa_id}).then(r=>{if(r.error)throw r.error;return r.data||[];}).catch(e=>{S.pessoas=null;throw e;});
      return S.pessoas;
    }
    // Foto da pessoa: a da conta (bucket público avatares); sem foto ficam as iniciais.
    const fotoPessoa=p=>{const ini=String(p.nome||'?').trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase();let url='';try{url=S.sb.storage.from('avatares').getPublicUrl(`${S.ctx.empresa_id}/${p.id}.jpg`).data?.publicUrl||'';}catch{}return `<span class="na-av" aria-hidden="true">${esc(ini)}${url?`<img src="${esc(url)}" alt="" loading="lazy" onerror="this.remove()">`:''}</span>`;};
    const semAcento=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    // Escolha de pessoas: busca + chips. Devolve a função que lê os ids escolhidos.
    function ligarPessoas(caixa, lista, semEu) {
      const escolhidos=new Map(),busca=caixa.querySelector('input'),res=caixa.querySelector('.na-pessoas-lista'),chips=caixa.querySelector('.na-chips');
      const candidatos=lista.filter(p=>!(semEu&&p.id===S.ctx.usuario_id));
      const pintarChips=()=>{chips.innerHTML=[...escolhidos.values()].map(p=>`<span class="na-chip">${fotoPessoa(p)}${esc(p.nome)}<button type="button" data-tirar="${esc(p.id)}" aria-label="Tirar ${esc(p.nome)}">×</button></span>`).join('')||'<small class="na-chips-vazio">Ninguém escolhido ainda</small>';};
      const pintarLista=()=>{const q=semAcento(busca.value.trim());const achados=candidatos.filter(p=>!escolhidos.has(p.id)&&(!q||semAcento(p.nome+' '+(p.setor||'')+' '+(p.cargo||'')).includes(q))).slice(0,8);
        res.innerHTML=achados.map(p=>`<button type="button" data-pegar="${esc(p.id)}">${fotoPessoa(p)}<span><b>${esc(p.nome)}</b>${p.setor||p.cargo?`<small>${esc([p.setor,p.cargo].filter(Boolean).join(' · '))}</small>`:''}</span></button>`).join('')||(q?'<small class="na-chips-vazio">Ninguém com esse nome</small>':'');res.hidden=!busca.matches(':focus')&&!q;};
      busca.addEventListener('input',pintarLista);busca.addEventListener('focus',pintarLista);
      busca.addEventListener('blur',()=>setTimeout(()=>{if(!caixa.contains(document.activeElement))res.hidden=true;},150));
      busca.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();res.querySelector('[data-pegar]')?.click();}});
      caixa.addEventListener('mousedown',e=>{if(e.target.closest('[data-pegar]'))e.preventDefault();});
      caixa.addEventListener('click',e=>{const pegar=e.target.closest('[data-pegar]'),tirar=e.target.closest('[data-tirar]');
        if(pegar){const p=candidatos.find(x=>x.id===pegar.dataset.pegar);if(p)escolhidos.set(p.id,p);busca.value='';pintarChips();pintarLista();busca.focus();}
        if(tirar){escolhidos.delete(tirar.dataset.tirar);pintarChips();pintarLista();}});
      pintarChips();res.hidden=true;
      return ()=>[...escolhidos.keys()];
    }
    const pessoasHtml=(rotulo,nome)=>`<div class="na-pessoas" data-pessoas="${nome}"><span class="na-rotulo">${rotulo}</span><div class="na-chips"></div><input type="search" placeholder="Procure pelo nome ou setor" autocomplete="off"><div class="na-pessoas-lista" hidden></div></div>`;

    async function novo(aba, item) {
      const perm=item?{}:await permissoes();
      const abas=[['pessoal','Pessoal'],perm.compartilhar&&['reuniao','Com outras pessoas'],perm.tarefas&&['tarefa','Tarefa']].filter(Boolean);
      let atual=item?'pessoal':(abas.find(a=>a[0]===aba)?aba:'pessoal');
      const d=document.createElement('dialog');d.className='na-dialog na-dialog-novo';
      const diaPadrao=esc(item?.data||S.selecionado);
      d.innerHTML=`<header><div><span data-sobre></span><h3 data-titulo></h3></div><button type="button" data-fechar aria-label="Fechar">×</button></header>
      ${abas.length>1?`<div class="na-tipos" role="tablist" aria-label="O que você quer marcar">${abas.map(([k,v])=>`<button type="button" role="tab" data-aba="${k}">${v}</button>`).join('')}</div>`:''}
      <form data-painel="pessoal"><label>Título<input name="titulo" required maxlength="180" value="${esc(item?.titulo||'')}"></label><div class="na-form-dupla"><label>Data<input name="data" type="date" required value="${diaPadrao}"></label><label>Horário <small>(opcional)</small><input name="hora" type="time" value="${esc(item?.hora||'')}"></label></div><label>Local<input name="local" maxlength="300" value="${esc(item?.local||'')}"></label><label>Observações<textarea name="descricao" maxlength="4000" rows="3">${esc(item?.descricao||'')}</textarea></label><p class="na-form-erro" role="alert"></p><footer>${item?'<button type="button" data-excluir>Excluir</button>':''}<button type="button" data-fechar>Cancelar</button><button type="submit" class="na-principal">Salvar compromisso</button></footer></form>
      ${perm.compartilhar?`<form data-painel="reuniao" hidden><label>Título<input name="titulo" required maxlength="180"></label><div class="na-form-tripla"><label>Data<input name="data" type="date" required value="${diaPadrao}"></label><label>Horário<input name="hora" type="time" required></label><label>Duração<select name="duracao">${[[30,'30 min'],[60,'1 hora'],[90,'1h30'],[120,'2 horas'],[180,'3 horas'],[240,'4 horas']].map(([v,t])=>`<option value="${v}"${v===60?' selected':''}>${t}</option>`).join('')}</select></label></div>${pessoasHtml('Convidados','convidados')}<div class="na-form-dupla"><label>Local <small>(opcional)</small><input name="local" maxlength="300"></label><label>Link da videochamada <small>(opcional)</small><input name="link" type="url" placeholder="https://"></label></div><label>Assunto ou pauta <small>(opcional)</small><textarea name="pauta" maxlength="4000" rows="3"></textarea></label><label>Quem pode ver<select name="visibilidade"><option value="participantes">Só os convidados</option><option value="empresa">Toda a equipe</option><option value="confidencial">Confidencial</option></select></label><p class="na-form-nota">Os convidados recebem o convite na agenda e no celular e respondem Sim ou Não, como nas Reuniões.</p><p class="na-form-erro" role="alert"></p><footer><button type="button" data-fechar>Cancelar</button><button type="submit" class="na-principal">Enviar convite</button></footer></form>`:''}
      ${perm.tarefas?`<form data-painel="tarefa" hidden><label>O que precisa ser feito<input name="titulo" required maxlength="600"></label>${pessoasHtml('Para quem','responsaveis')}<div class="na-form-dupla"><label>Prazo<input name="data" type="date" required value="${diaPadrao}"></label><label>Horário <small>(opcional)</small><input name="hora" type="time"></label></div><label>Detalhes <small>(opcional)</small><textarea name="observacao" maxlength="4000" rows="3"></textarea></label><p class="na-form-nota">Cada pessoa recebe o aviso no celular, vê a tarefa na agenda no dia do prazo e marca quando concluir. Você acompanha quem já concluiu.</p><p class="na-form-erro" role="alert"></p><footer><button type="button" data-fechar>Cancelar</button><button type="submit" class="na-principal">Passar tarefa</button></footer></form>`:''}`;
      raiz.append(d);d.showModal();d.addEventListener('close',()=>d.remove());d.querySelectorAll('[data-fechar]').forEach(b=>b.onclick=()=>d.close());
      const sobre={pessoal:'VISÍVEL SOMENTE PARA VOCÊ',reuniao:'COMPROMISSO COM OUTRAS PESSOAS',tarefa:'TAREFA PARA OUTRAS PESSOAS'};
      const tit={pessoal:item?'Seu compromisso':'Novo compromisso pessoal',reuniao:'Novo compromisso com convidados',tarefa:'Nova tarefa'};
      const leitores={};
      async function mostrar(k){
        atual=k;d.querySelector('[data-sobre]').textContent=sobre[k];d.querySelector('[data-titulo]').textContent=tit[k];
        d.querySelectorAll('[data-aba]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.aba===k)));
        d.querySelectorAll('form[data-painel]').forEach(f=>f.hidden=f.dataset.painel!==k);
        const form=d.querySelector(`form[data-painel="${k}"]`);
        const caixa=form.querySelector('[data-pessoas]');
        if(caixa&&!leitores[k]){caixa.querySelector('input').disabled=true;try{leitores[k]=ligarPessoas(caixa,await pessoasEquipe(),k==='reuniao');}catch(e){form.querySelector('.na-form-erro').textContent='Não foi possível carregar a lista de pessoas.';}finally{caixa.querySelector('input').disabled=false;}}
        form.querySelector('input[name="titulo"]')?.focus();
      }
      d.querySelectorAll('[data-aba]').forEach(b=>b.onclick=()=>mostrar(b.dataset.aba));
      const erro=(form,e)=>{form.querySelector('.na-form-erro').textContent=e.code==='42P01'||e.code==='PGRST205'?'Esta função ainda precisa ser ativada no sistema.':e.message||'Não foi possível salvar. Tente novamente.';};
      const voltarPara=dataIso=>{S.selecionado=dataIso;S.mes=dataIso.slice(0,7)+'-01';};
      // Pessoal
      const fp=d.querySelector('form[data-painel="pessoal"]');
      fp.onsubmit=async e=>{e.preventDefault();const f=new FormData(fp),bt=e.submitter;bt.disabled=true;try{if(!S.sb||!S.ctx.empresa_id||!S.ctx.usuario_id)throw new Error('Entre novamente no sistema.');const dados={titulo:String(f.get('titulo')).trim(),data:f.get('data'),hora:f.get('hora')||null,local:f.get('local'),descricao:f.get('descricao')};if(!dados.titulo)throw new Error('Informe o título do compromisso.');const r=item?await S.sb.from('agenda_pessoal').update(dados).eq('id',item.id).eq('empresa_id',S.ctx.empresa_id).eq('usuario_id',S.ctx.usuario_id).select('id').single():await S.sb.from('agenda_pessoal').insert({...dados,empresa_id:S.ctx.empresa_id,usuario_id:S.ctx.usuario_id}).select('id').single();if(r.error)throw r.error;voltarPara(dados.data);d.close();await carregar();}catch(err){erro(fp,err);}finally{bt.disabled=false;}};
      const excluir=fp.querySelector('[data-excluir]');if(excluir)excluir.onclick=async()=>{if(!confirm('Excluir este compromisso pessoal?'))return;excluir.disabled=true;try{const r=await S.sb.from('agenda_pessoal').delete().eq('id',item.id).eq('empresa_id',S.ctx.empresa_id).eq('usuario_id',S.ctx.usuario_id).select('id').single();if(r.error)throw r.error;d.close();await carregar();}catch(err){erro(fp,err);}finally{excluir.disabled=false;}};
      // Com outras pessoas = reunião (mesmo convite do módulo Reuniões)
      const fr=d.querySelector('form[data-painel="reuniao"]');
      if(fr)fr.onsubmit=async e=>{e.preventDefault();const f=new FormData(fr),bt=e.submitter;bt.disabled=true;try{
        const ids=leitores.reuniao?.()||[];if(!ids.length)throw new Error('Escolha pelo menos uma pessoa para convidar.');
        const titulo=String(f.get('titulo')).trim();if(titulo.length<2)throw new Error('Dê um título para o compromisso.');
        const r=await S.sb.rpc('reuniao_salvar',{p_empresa:S.ctx.empresa_id,p_dados:{titulo,inicio:`${f.get('data')}T${f.get('hora')}:00-03:00`,duracao_min:Number(f.get('duracao'))||60,local:f.get('local'),link:f.get('link'),pauta:f.get('pauta'),visibilidade:f.get('visibilidade'),participantes:ids.map(id=>({funcionario_id:id}))}});
        if(r.error)throw r.error;voltarPara(String(f.get('data')));d.close();await carregar();
      }catch(err){erro(fr,err);}finally{bt.disabled=false;}};
      // Tarefa
      const ft=d.querySelector('form[data-painel="tarefa"]');
      if(ft)ft.onsubmit=async e=>{e.preventDefault();const f=new FormData(ft),bt=e.submitter;bt.disabled=true;try{
        const ids=leitores.tarefa?.()||[];if(!ids.length)throw new Error('Escolha pelo menos uma pessoa.');
        const r=await S.sb.rpc('agenda_tarefa_criar',{p_empresa:S.ctx.empresa_id,p_descricao:String(f.get('titulo')).trim(),p_prazo:f.get('data'),p_hora:f.get('hora')||null,p_observacao:f.get('observacao'),p_responsaveis:ids});
        if(r.error)throw r.error;voltarPara(String(f.get('data')));d.close();await carregar();
      }catch(err){erro(ft,err);}finally{bt.disabled=false;}};
      mostrar(atual);
    }

    async function responder(b) {
      const botoes=b.closest('.na-convite')?.querySelectorAll('button')||[b];botoes.forEach(x=>x.disabled=true);
      try{const r=await S.sb.rpc('reuniao_responder',{p_id:b.dataset.reuniao,p_resposta:b.dataset.responder});if(r.error)throw r.error;await carregar();}
      catch(err){alert(err.message||'Não foi possível responder o convite.');botoes.forEach(x=>x.disabled=false);}
    }
    async function concluir(b) {
      b.disabled=true;
      try{const r=await S.sb.rpc('reuniao_tarefa_concluir',{p_id:b.dataset.concluir,p_concluida:b.dataset.v==='true'});if(r.error)throw r.error;await carregar();}
      catch(err){alert(err.message||'Não foi possível atualizar a tarefa.');b.disabled=false;}
    }

    function verTarefa(t) {
      const d=document.createElement('dialog');d.className='na-dialog na-dialog-tarefa';
      const prazo=data(t.data).toLocaleDateString('pt-BR',{timeZone:FUSO,weekday:'long',day:'numeric',month:'long'})+(t.hora?' às '+t.hora:'');
      const situacao=t.concluida?'<span class="na-sel na-sel-ok">Concluída</span>':t.atrasada?'<span class="na-sel na-sel-atraso">Atrasada</span>':'<span class="na-sel">Em aberto</span>';
      const lista=t.pessoasLista?`<div class="na-tarefa-pessoas"><span class="na-rotulo">Quem recebeu</span>${t.pessoasLista.map(p=>`<div class="na-tarefa-pessoa"><span>${esc(p.nome)}</span>${p.concluida?`<span class="na-sel na-sel-ok">Concluiu${p.concluida_em?' em '+new Date(p.concluida_em).toLocaleDateString('pt-BR',{timeZone:FUSO,day:'2-digit',month:'2-digit'}):''}</span>`:`<span class="na-sel${t.atrasada?' na-sel-atraso':''}">${t.atrasada?'Atrasada':'Em aberto'}</span>`}</div>`).join('')}</div>`:'';
      d.innerHTML=`<header><div><span>TAREFA</span><h3>${esc(t.titulo)}</h3></div><button type="button" data-fechar aria-label="Fechar">×</button></header>
      <dl class="na-tarefa-dados"><div><dt>Prazo</dt><dd>${esc(prazo)}</dd></div><div><dt>Situação</dt><dd>${situacao}</dd></div>${t.criador?`<div><dt>Passada por</dt><dd>${esc(t.criador)}</dd></div>`:''}${t.reuniao?`<div><dt>Reunião</dt><dd>${esc(t.reuniao.titulo||'')}</dd></div>`:''}</dl>
      ${t.observacao?`<p class="na-tarefa-obs">${esc(t.observacao)}</p>`:''}${lista}
      <p class="na-form-erro" role="alert"></p><footer>${t.criadoPorMim&&!t.reuniao?'<button type="button" data-excluir-tarefa>Excluir tarefa</button>':''}${t.reuniao?'<button type="button" data-abrir-reuniao>Abrir reunião ↗</button>':''}<button type="button" data-fechar>Fechar</button>${t.minha?`<button type="button" class="na-principal" data-alternar>${t.concluida?'Reabrir tarefa':'Marcar como concluída'}</button>`:''}</footer>`;
      raiz.append(d);d.showModal();d.addEventListener('close',()=>d.remove());d.querySelectorAll('[data-fechar]').forEach(b=>b.onclick=()=>d.close());
      const msg=e=>{d.querySelector('.na-form-erro').textContent=e.message||'Não foi possível atualizar a tarefa.';};
      const alt=d.querySelector('[data-alternar]');if(alt)alt.onclick=async()=>{alt.disabled=true;try{const r=await S.sb.rpc('reuniao_tarefa_concluir',{p_id:t.id,p_concluida:!t.concluida});if(r.error)throw r.error;d.close();await carregar();}catch(e){msg(e);alt.disabled=false;}};
      const ex=d.querySelector('[data-excluir-tarefa]');if(ex)ex.onclick=async()=>{if(!confirm('Excluir esta tarefa para todas as pessoas que a receberam?'))return;ex.disabled=true;try{const r=await S.sb.rpc('agenda_tarefa_excluir',{p_grupo:t.grupo});if(r.error)throw r.error;d.close();await carregar();}catch(e){msg(e);ex.disabled=false;}};
      const ab=d.querySelector('[data-abrir-reuniao]');if(ab)ab.onclick=()=>{d.close();navegar('Modulos/Gestao/Reunioes/reunioes.html?id='+encodeURIComponent(t.reuniao.id));};
    }
    raiz.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b||b.closest('dialog'))return;
      if(b.dataset.concluir){concluir(b);return;}
      if(b.dataset.responder){responder(b);return;}
      if(b.dataset.filtro){S.filtro=b.dataset.filtro;pintar();return;}
      if(b.dataset.dia){if(S.filtro==='convite')S.filtro='todos';S.selecionado=b.dataset.dia;if(S.selecionado.slice(0,7)!==S.mes.slice(0,7)){S.mes=S.selecionado.slice(0,7)+'-01';carregar();}else pintar();return;}
      if(b.dataset.item){const i=S.itens.find(i=>i.chave===b.dataset.item)||S.convites.find(i=>i.chave===b.dataset.item);if(i?.tipo==='pessoal')novo('pessoal',i);else if(i?.tipo==='tarefa')verTarefa(i);else if(i?.tipo==='reuniao')navegar('Modulos/Gestao/Reunioes/reunioes.html?id='+encodeURIComponent(i.id));else if(i)navegar('Modulos/Comercial/Pedidos/pedido.html?pedido='+encodeURIComponent(i.pedido)+'&modo=editar');return;}
      const acao=b.dataset.na;
      if(acao==='novo')novo();
      if(acao==='completa')navegar('Modulos/Gestao/Agenda/agenda.html');
      if(acao==='reunioes')navegar('Modulos/Gestao/Reunioes/reunioes.html');
      if(acao==='cronograma')navegar('Modulos/Chiavari/Cronograma/cronograma.html');
      if(acao==='atualizar')carregar();
      if(acao==='hoje'){S.selecionado=hoje();S.mes=hoje().slice(0,7)+'-01';carregar();}
      if(acao==='anterior'||acao==='proximo'){const d=data(S.mes);d.setUTCMonth(d.getUTCMonth()+(acao==='proximo'?1:-1));S.mes=d.toISOString().slice(0,10);S.selecionado=S.mes;carregar();}
    });
    S.atualizar=carregar;
    await carregar();
  }
  window.AcervoAgenda={montar,atualizar:raiz=>instancias.get(raiz)?.atualizar?.()};
  const completa=document.querySelector('[data-agenda-completa]');if(completa)montar(completa);
})();
