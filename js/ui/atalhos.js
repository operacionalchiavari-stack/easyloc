/* Atalhos de teclado do Comercial (nov/2026).
   - Marcação acesa em volta do campo/botão em que está o cursor (desenhada para dentro do elemento,
     então nunca é cortada pela borda da tela).
   - Tab / Shift+Tab ficam dentro da página: do último campo volta ao primeiro (o cursor não vai para a
     barra do navegador). Com uma janela aberta, ficam dentro da janela.
   - Botão flutuante no canto inferior esquerdo com todos os atalhos (F1 ou ? também abrem).
   Página: EasyLocAtalhos.iniciar({ titulo, grupos:[{ nome, itens:[{ tecla:'alt+1', mostrar:'Alt 1', texto, acao }] }] }).
   Item sem `acao` só aparece na lista (o atalho é tratado em outro lugar).
   Dentro de um iframe cuja página-mãe usa este arquivo, basta incluir o script: a marcação e o Tab funcionam
   e as teclas com ação são repassadas para a página-mãe. */
(function(){
  if(window.EasyLocAtalhos)return;
  const mae=(()=>{try{return window.parent!==window && window.parent.EasyLocAtalhos ? window.parent.EasyLocAtalhos : null;}catch(e){return null;}})();

  const CSS=`
  html.atl-on :is(input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),select,textarea,[contenteditable=true]):focus{
    outline:2px solid var(--atl-cor,#2a78d6)!important;outline-offset:-2px!important;
    box-shadow:inset 0 0 0 4px color-mix(in srgb,var(--atl-cor,#2a78d6) 16%,transparent),0 0 0 1px color-mix(in srgb,var(--atl-cor,#2a78d6) 22%,transparent)!important;
    transition:outline-color .12s,box-shadow .12s}
  html.atl-on :is(button,a[href],[role=button],[role=tab],[tabindex]:not([tabindex="-1"]),input[type=checkbox],input[type=radio],summary,iframe):focus-visible{
    outline:2px solid var(--atl-cor,#2a78d6)!important;outline-offset:-2px!important;
    box-shadow:inset 0 0 0 3px color-mix(in srgb,var(--atl-cor,#2a78d6) 20%,transparent)!important}
  html.atl-on input[type=checkbox]:focus-visible,html.atl-on input[type=radio]:focus-visible{outline-offset:1px!important}
  .atl-fab{position:fixed;left:14px;bottom:14px;z-index:2147483000;display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 14px 0 11px;border-radius:999px;border:1px solid #d9dee5;background:rgba(255,255,255,.96);color:#2b2f36;font:600 13px Inter,system-ui,sans-serif;box-shadow:0 6px 18px rgba(15,23,42,.14);cursor:pointer;backdrop-filter:blur(6px)}
  .atl-fab:hover{border-color:var(--atl-cor,#2a78d6);color:var(--atl-cor,#2a78d6)}
  .atl-fab svg{width:18px;height:18px}
  .atl-fab kbd,.atl-pop kbd{display:inline-block;min-width:20px;padding:1px 6px;border:1px solid #cfd5dd;border-bottom-width:2px;border-radius:5px;background:#f7f8fa;color:#2b2f36;font:600 11px/1.5 'Segoe UI',system-ui,sans-serif;text-align:center}
  .atl-pop{position:fixed;left:14px;bottom:62px;z-index:2147483000;width:min(440px,calc(100vw - 28px));max-height:calc(100vh - 90px);overflow:auto;background:#fff;border:1px solid #e3e7ec;border-radius:16px;box-shadow:0 18px 48px rgba(15,23,42,.22);padding:16px 18px 14px;font:13px/1.4 Inter,system-ui,sans-serif;color:#2b2f36}
  .atl-pop[hidden]{display:none}
  .atl-pop-topo{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px}
  .atl-pop-topo strong{font:600 15px Inter,system-ui,sans-serif}
  html .atl-pop .atl-x{all:unset;box-sizing:border-box;width:30px;height:30px;display:grid;place-items:center;font-size:22px;line-height:1;color:#6b6b6b;cursor:pointer;border-radius:8px}
  html .atl-pop .atl-x:hover{background:#f1f3f6;color:#2b2f36}
  .atl-pop h4{margin:12px 0 4px;font:600 11px Inter,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#6b6b6b}
  .atl-pop ul{list-style:none;margin:0;padding:0}
  .atl-pop li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px solid #f0f2f5}
  .atl-pop li:last-child{border-bottom:0}
  .atl-pop li span.atl-k{display:inline-flex;gap:4px;flex:none}
  .atl-pop li button{all:unset;cursor:pointer;flex:1}
  .atl-pop li button:hover{color:var(--atl-cor,#2a78d6)}
  .atl-pop .atl-dica{margin:12px 0 0;color:#6b6b6b;font-size:12px}
  html.atl-on .catalog-grid-card.catalog-grid-card.catalog-grid-card:focus-visible{outline:2px solid var(--atl-cor,#2a78d6)!important;outline-offset:6px!important;border-radius:12px;box-shadow:0 0 0 6px #fff,0 0 0 9px color-mix(in srgb,var(--atl-cor,#2a78d6) 18%,transparent),0 14px 30px rgba(15,23,42,.14)!important;z-index:1}
  html.atl-on .autocomplete-list .autocomplete-item.atl-ativo{background:color-mix(in srgb,var(--atl-cor,#2a78d6) 12%,#fff)!important;box-shadow:inset 3px 0 0 var(--atl-cor,#2a78d6)!important}
  @media print{.atl-fab,.atl-pop{display:none!important}}`;

  function estilo(doc){
    if(doc.getElementById('atlEstilo'))return;
    const s=doc.createElement('style');s.id='atlEstilo';s.textContent=CSS;doc.head.append(s);
    doc.documentElement.classList.add('atl-on');
    const cor=getComputedStyle(doc.documentElement).getPropertyValue('--el-button-primary-bg').trim();
    if(cor)doc.documentElement.style.setProperty('--atl-cor',cor);
  }

  /* ---------- Tab dentro da página ---------- */
  const SEL='a[href],button,input,select,textarea,iframe,summary,[contenteditable=true],[tabindex]';
  function visivel(el){
    if(el.disabled || el.tabIndex<0 || el.closest('[inert],[hidden]'))return false;
    if(el.type==='hidden')return false;
    const r=el.getClientRects();if(!r.length)return false;
    const cs=getComputedStyle(el);return cs.visibility!=='hidden' && cs.display!=='none';
  }
  function escopo(doc){
    const modais=[...doc.querySelectorAll('dialog[open]')].filter(d=>{try{return d.matches(':modal');}catch(e){return true;}});
    return modais.at(-1)||doc;
  }
  // data-sem-tab: o Tab pula a área inteira; data-tab-so-eu: o Tab para só no elemento, nunca no que está dentro dele
  function tabavel(el){if(el.closest('[data-sem-tab]'))return false;const dono=el.parentElement?.closest('[data-tab-so-eu]');return !dono;}
  function focaveis(raiz){return [...raiz.querySelectorAll(SEL)].filter(visivel);}
  function focar(el){try{el.focus({preventScroll:false});if(el.select && /^(text|search|tel|email|number|)$/.test(el.type||''))el.select?.();}catch(e){}}
  // Chamado pelo iframe quando o Tab chega no fim (ou no começo) dele.
  function sairDoFrame(frame,paraTras){
    const lista=focaveis(escopo(document)).filter(tabavel);const i=lista.indexOf(frame);
    if(!lista.length)return;
    let alvo=paraTras?lista[i-1]:lista[i+1];
    if(!alvo)alvo=paraTras?lista.at(-1):lista[0];
    if(alvo===frame){focarDentroFrame(frame,paraTras);return;}
    if(alvo.tagName==='IFRAME')return focarDentroFrame(alvo,paraTras);
    focar(alvo);
  }
  function focarDentroFrame(frame,ultimo){
    try{const d=frame.contentDocument;const l=focaveis(escopo(d)).filter(tabavel);frame.focus();const a=ultimo?l.at(-1):l[0];if(a)a.focus();}catch(e){frame.focus();}
  }
  // O Tab é feito por aqui (não pelo navegador): assim ele nunca sai da página e pula as áreas marcadas com
  // data-sem-tab (ex.: o mapa do Google, que cria dezenas de pontos de foco e regrava o tabindex sozinho).
  function prenderTab(){
    document.addEventListener('keydown',e=>{
      if(e.key!=='Tab'||e.ctrlKey||e.altKey||e.metaKey||e.defaultPrevented)return;
      const raiz=escopo(document);const naJanela=raiz!==document;
      const lista=focaveis(raiz).filter(tabavel);if(!lista.length)return;
      const ativo=document.activeElement;
      let i=lista.indexOf(ativo);
      if(i<0 && ativo && ativo!==document.body && raiz.contains(ativo)){
        // cursor numa área sem Tab (ou num elemento fora da lista): continua a partir dela
        const depois=lista.findIndex(el=>ativo.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING);
        e.preventDefault();
        const alvo=e.shiftKey?(depois<0?lista.at(-1):lista[depois-1]||lista.at(-1)):(depois<0?lista[0]:lista[depois]);
        alvo.tagName==='IFRAME'?focarDentroFrame(alvo,e.shiftKey):focar(alvo);return;
      }
      e.preventDefault();
      if(i<0){const a=e.shiftKey?lista.at(-1):lista[0];a.tagName==='IFRAME'?focarDentroFrame(a,e.shiftKey):focar(a);return;}
      const j=i+(e.shiftKey?-1:1);
      if(j<0||j>=lista.length){
        if(mae && !naJanela && window.frameElement){window.parent.EasyLocAtalhos._sairDoFrame(window.frameElement,e.shiftKey);return;}
        const a=e.shiftKey?lista.at(-1):lista[0];a.tagName==='IFRAME'?focarDentroFrame(a,e.shiftKey):focar(a);return;
      }
      const alvo=lista[j];alvo.tagName==='IFRAME'?focarDentroFrame(alvo,e.shiftKey):focar(alvo);
    },true);
  }

  /* ---------- listas de sugestão (Cliente, Local…): setas escolhem, Enter confirma, Esc fecha ---------- */
  function setasNasListas(){
    const itens=lista=>[...lista.querySelectorAll('.autocomplete-item')].filter(el=>el.getClientRects().length);
    document.addEventListener('keydown',e=>{
      if(!['ArrowDown','ArrowUp','Enter','Escape'].includes(e.key)||e.altKey||e.ctrlKey||e.metaKey)return;
      const campoAtual=e.target;if(!campoAtual?.closest)return;
      const lista=campoAtual.closest('.autocomplete-wrapper')?.querySelector('.autocomplete-list');
      if(!lista||!lista.getClientRects().length||getComputedStyle(lista).display==='none')return;
      const l=itens(lista);if(!l.length)return;
      let i=l.findIndex(el=>el.classList.contains('atl-ativo'));
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();lista.innerHTML='';lista.style.display='none';return;}
      if(e.key==='Enter'){if(i<0)return;e.preventDefault();e.stopPropagation();l[i].click();return;}
      e.preventDefault();
      i=e.key==='ArrowDown'?(i+1)%l.length:(i<=0?l.length-1:i-1);
      l.forEach((el,k)=>el.classList.toggle('atl-ativo',k===i));
      l[i].scrollIntoView({block:'nearest'});
    },true);
    // passar o mouse também marca, para mouse e teclado andarem juntos
    document.addEventListener('mouseover',e=>{const it=e.target.closest?.('.autocomplete-list .autocomplete-item');if(!it)return;it.parentElement.querySelectorAll('.atl-ativo').forEach(x=>x.classList.remove('atl-ativo'));it.classList.add('atl-ativo');});
  }

  /* ---------- setas andam pela tela (nov/2026, pedido: "priorize as setas ao invés do Tab") ----------
     Liga com iniciar({setas:true}); dentro do iframe vale se a página-mãe ligou.
     - Num botão, chip, card etc.: a seta vai para o elemento mais perto naquela direção.
     - Num campo de texto: ↑ ↓ vão para o campo de cima/de baixo; ← → só andam pelo texto
       (no começo/fim do texto, saem do campo para o lado).
     - Data, hora, número, listas (select), texto longo e editor: as setas ficam com o campo.
     - Enter num campo de texto vai para o próximo campo (dentro de uma janela, confirma a janela). */
  let setasLigadas=false;
  const setasOn=()=>setasLigadas||Boolean(mae?._setas?.());
  const TEXTO=/^(text|search|tel|email|url|password)$/;
  // As setas ficam com o próprio campo? (dir: 'cima' | 'baixo' | 'esq' | 'dir')
  function nativo(el,dir){
    if(!el||el===document.body)return false;
    if(el.closest('[data-setas-nativas],#catalogStudio,canvas,[role=slider],[role=listbox],[role=menu],.cas-panel'))return true;
    if(el.isContentEditable)return true;
    const vertical=dir==='cima'||dir==='baixo';
    if(el.tagName==='SELECT')return false; // setas andam; Enter abre a lista
    if(el.tagName==='TEXTAREA'){
      let a=0,b=0;try{a=el.selectionStart;b=el.selectionEnd;}catch(_){return true;}
      if(a!==b)return true;
      const v=el.value||'';
      if(dir==='cima'||dir==='esq')return a!==0 && !(dir==='cima' && !v.slice(0,a).includes(String.fromCharCode(10)));
      return a!==v.length && !(dir==='baixo' && !v.slice(a).includes(String.fromCharCode(10)));
    }
    if(el.tagName==='INPUT' && !TEXTO.test(el.type||'text') && !/^(checkbox|radio|button|submit)$/.test(el.type))return !vertical; // data, hora, número: ↑ ↓ andam, ← → ficam no campo
    return false;
  }
  function vizinho(atual,dir,raiz){
    const r=atual.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
    let melhor=null,nota=Infinity;
    for(const el of focaveis(raiz).filter(tabavel)){
      if(el===atual||el.contains(atual)||atual.contains(el))continue;
      const q=el.getBoundingClientRect();if(!q.width&&!q.height)continue;
      const ex=q.left+q.width/2,ey=q.top+q.height/2;
      let prim,sec;
      if(dir==='baixo'){prim=q.top-r.bottom;if(ey<=cy+2||q.top<r.top+r.height/2)continue;sec=Math.max(0,q.left-r.right,r.left-q.right);}
      else if(dir==='cima'){prim=r.top-q.bottom;if(ey>=cy-2||q.bottom>r.bottom-r.height/2)continue;sec=Math.max(0,q.left-r.right,r.left-q.right);}
      else if(dir==='dir'){prim=q.left-r.right;if(ex<=cx+2||q.left<r.left+r.width/2)continue;sec=Math.max(0,q.top-r.bottom,r.top-q.bottom);}
      else{prim=r.left-q.right;if(ex>=cx-2||q.right>r.right-r.width/2)continue;sec=Math.max(0,q.top-r.bottom,r.top-q.bottom);}
      const n=Math.max(0,prim)+sec*3;
      if(n<nota){nota=n;melhor=el;}
    }
    return melhor;
  }
  function setasNaTela(){
    window.addEventListener('keydown',e=>{
      if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||!setasOn())return;
      const raiz=escopo(document);const naJanela=raiz!==document;
      const ativo=document.activeElement;
      if(pop && !pop.hidden && pop.contains(ativo))return;
      if(e.key==='Enter' && !e.shiftKey && ativo?.tagName==='SELECT'){try{ativo.showPicker();e.preventDefault();}catch(_){}return;}
      if(e.key==='Enter' && !e.shiftKey){
        if(!ativo||ativo.tagName!=='INPUT'||!TEXTO.test(ativo.type||'text'))return;
        if(naJanela||ativo.closest('form')?.querySelector('[type=submit]'))return; // janela/formulário: o Enter confirma
        if(ativo.closest('.autocomplete-wrapper')?.querySelector('.autocomplete-list .autocomplete-item'))return;
        const lista=focaveis(raiz).filter(tabavel);const i=lista.indexOf(ativo);const prox=lista[i+1];
        if(!prox||mae)return;
        e.preventDefault();prox.tagName==='IFRAME'?focarDentroFrame(prox,false):focar(prox);return;
      }
      const dir={ArrowDown:'baixo',ArrowUp:'cima',ArrowRight:'dir',ArrowLeft:'esq'}[e.key];
      if(!dir||e.shiftKey)return;
      if(!ativo||ativo===document.body||!raiz.contains(ativo))return;
      if(nativo(ativo,dir))return;
      if(ativo.closest('.autocomplete-wrapper')&&(dir==='baixo'||dir==='cima')&&ativo.closest('.autocomplete-wrapper').querySelector('.autocomplete-list .autocomplete-item'))return;
      if(ativo.tagName==='INPUT'&&TEXTO.test(ativo.type||'text')&&(dir==='dir'||dir==='esq')){
        const v=ativo.value||'';let ini=null,fim=null;try{ini=ativo.selectionStart;fim=ativo.selectionEnd;}catch(_){}
        if(ini===null)return;
        if(dir==='dir'&&!(ini===fim&&fim===v.length))return;
        if(dir==='esq'&&!(ini===fim&&ini===0))return;
      }
      const alvo=vizinho(ativo,dir,raiz);
      if(!alvo)return;
      e.preventDefault();
      alvo.tagName==='IFRAME'?focarDentroFrame(alvo,false):focar(alvo);
      alvo.scrollIntoView?.({block:'nearest',inline:'nearest'});
    });
  }

  /* ---------- teclas ---------- */
  const campo=el=>Boolean(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)));
  function combo(e){
    const k=e.key==='Dead'?'':e.key.length===1?e.key.toLowerCase():e.key.toLowerCase();
    let tecla=k;
    if(e.altKey && /^Digit\d$/.test(e.code))tecla=e.code.slice(5);
    else if(e.altKey && /^Key[A-Z]$/.test(e.code))tecla=e.code.slice(3).toLowerCase();
    return [e.ctrlKey||e.metaKey?'ctrl':'',e.altKey?'alt':'',e.shiftKey && tecla.length>1?'shift':'',tecla].filter(Boolean).join('+');
  }
  let cfg=null;const mapa=new Map();
  function tratar(info){
    if(info.combo==='f1' || (info.combo==='?' && !info.campo)){alternar();return true;}
    if(info.combo==='escape' && pop && !pop.hidden){fechar();return true;}
    const item=mapa.get(info.combo);
    if(!item||!item.acao)return false;
    if(item.semCampo && info.campo)return false;
    if(!item.comJanela && document.querySelector('dialog[open]') && !info.doFrame)return false;
    Promise.resolve().then(()=>item.acao()).catch(err=>console.error('Atalho',item.texto,err));
    return true;
  }
  function ouvir(){
    window.addEventListener('keydown',e=>{
      if(e.defaultPrevented||e.repeat)return;
      const info={combo:combo(e),campo:campo(document.activeElement)};
      if(mae){
        if(info.combo==='f1'||(info.combo==='?'&&!info.campo)||mae._tem(info.combo)){
          if(document.querySelector('dialog[open]') && !mae._comJanela(info.combo) && info.combo!=='f1')return;
          if(mae._tratar({...info,doFrame:true}))e.preventDefault();
        }
        return;
      }
      if(tratar(info))e.preventDefault();
    });
  }

  /* ---------- botão e lista ---------- */
  let fab=null,pop=null;
  const ICONE='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="13" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 15h10"/></svg>';
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const SETA=(d,v)=>'<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-label="seta '+(v>0?'para cima':v<0?'para baixo':d>0?'para a direita':'para a esquerda')+'" style="vertical-align:-2px"><path d="'+(v>0?'M8 13V3M4 7l4-4 4 4':v<0?'M8 3v10M4 9l4 4 4-4':d>0?'M3 8h10M9 4l4 4-4 4':'M13 8H3M7 4L3 8l4 4')+'"/></svg>';
  function kbds(t){return String(t).split(' ').map(p=>'<kbd>'+(p==='→'?SETA(1):p==='←'?SETA(-1):p==='↑'?SETA(0,1):p==='↓'?SETA(0,-1):esc(p))+'</kbd>').join('');}
  function montarLista(){
    const grupos=[...(cfg.grupos||[]),{nome:'Geral',itens:[
      {mostrar:'Tab',texto:'Próximo campo (fica dentro da página)'},
      {mostrar:'Shift Tab',texto:'Campo anterior'},
      {mostrar:'↓ ↑ Enter',texto:'Escolher numa lista de sugestões (cliente, local…)'},
      {mostrar:'Esc',texto:'Fechar a janela aberta'},
      {mostrar:'F1',texto:'Mostrar / esconder esta lista'},
    ]}];
    pop.innerHTML='<div class="atl-pop-topo"><strong>'+esc(cfg.titulo||'Atalhos do teclado')+'</strong><span role="button" tabindex="0" class="atl-x" data-atl-fechar aria-label="Fechar">×</span></div>'
      +grupos.map((g,gi)=>'<h4>'+esc(g.nome)+'</h4><ul>'+g.itens.map((it,ii)=>'<li>'+(it.acao?'<button type="button" data-atl="'+gi+'-'+ii+'">'+esc(it.texto)+'</button>':'<span>'+esc(it.texto)+'</span>')+'<span class="atl-k">'+kbds(it.mostrar||it.tecla)+'</span></li>').join('')+'</ul>').join('')
      +'<p class="atl-dica">Os atalhos funcionam mesmo com o cursor dentro de um campo (menos o “?”).</p>';
    pop.querySelectorAll('[data-atl]').forEach(b=>b.onclick=()=>{const [gi,ii]=b.dataset.atl.split('-').map(Number);fechar(false);grupos[gi].itens[ii].acao();});
    const x=pop.querySelector('[data-atl-fechar]');x.onclick=()=>fechar();x.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();fechar();}};
  }
  let antes=null;
  function abrir(){antes=document.activeElement;montarLista();pop.hidden=false;fab.setAttribute('aria-expanded','true');pop.querySelector('button')?.focus();}
  function fechar(voltar=true){if(!pop||pop.hidden)return;pop.hidden=true;fab.setAttribute('aria-expanded','false');if(voltar && antes && document.contains(antes))try{antes.focus();}catch(e){}}
  function alternar(){pop.hidden?abrir():fechar();}

  function iniciar(opcoes){
    cfg=opcoes||{};mapa.clear();if(cfg.setas)setasLigadas=true;
    for(const g of cfg.grupos||[])for(const it of g.itens)if(it.tecla)mapa.set(it.tecla,it);
    if(fab)return;
    fab=document.createElement('button');fab.type='button';fab.className='atl-fab';fab.setAttribute('aria-haspopup','dialog');fab.setAttribute('aria-expanded','false');
    fab.title='Atalhos do teclado (F1)';fab.tabIndex=-1;fab.setAttribute('data-sem-tab','');fab.innerHTML=ICONE+'<span>Atalhos</span><kbd>F1</kbd>';
    pop=document.createElement('div');pop.className='atl-pop';pop.hidden=true;pop.setAttribute('role','dialog');pop.setAttribute('aria-label','Atalhos do teclado');
    fab.onclick=alternar;
    document.addEventListener('mousedown',e=>{if(!pop.hidden && !pop.contains(e.target) && !fab.contains(e.target))fechar(false);});
    document.body.append(pop,fab);
  }

  window.EasyLocAtalhos={iniciar,abrir,fechar,
    _tratar:tratar,_tem:c=>mapa.has(c)&&Boolean(mapa.get(c).acao),_comJanela:c=>Boolean(mapa.get(c)?.comJanela),_sairDoFrame:sairDoFrame,_setas:()=>setasLigadas};
  const pronto=()=>{estilo(document);prenderTab();setasNasListas();setasNaTela();ouvir();};
  if(document.head)pronto();else document.addEventListener('DOMContentLoaded',pronto);
})();
