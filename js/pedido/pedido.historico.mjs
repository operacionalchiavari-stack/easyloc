const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fuso={timeZone:'America/Sao_Paulo'};
const dia=v=>new Date(v).toLocaleDateString('en-CA',fuso);
const iniciais=v=>String(v||'Sistema').trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase();
const tipos={conversa:'Registro da equipe',pedido:'Pedido',status:'Situação',itens:'Itens',evento:'Evento e datas',valores:'Valores',financeiro:'Recebimento',operacao:'Operação',contrato:'Contrato',catalogo:'Catálogo'};

export function criarHistoricoPedido(tela){
  const host=document.createElement('section');host.className='pedido-etapa-historico';host.hidden=true;
  host.setAttribute('aria-label','Histórico do pedido');tela.append(host);
  host.innerHTML=`<header class="pedido-historico-topo"><label class="hc-busca"><span aria-hidden="true">⌕</span><input type="search" data-hist-busca aria-label="Buscar no histórico do pedido" placeholder="Buscar informação, pessoa ou alteração"></label><h3>Histórico</h3><div class="pedido-historico-datas"><label>De <input type="date" data-hist-de></label><label>Até <input type="date" data-hist-ate></label></div></header>
    <div class="pedido-historico-compositor"></div><div class="pedido-historico-lista hc-linha-do-tempo" aria-live="polite"></div>`;
  const lista=host.querySelector('.pedido-historico-lista'),compositor=host.querySelector('.pedido-historico-compositor');
  const busca=host.querySelector('[data-hist-busca]'),de=host.querySelector('[data-hist-de]'),ate=host.querySelector('[data-hist-ate]');
  let geracao=0,linhas=[];
  function pintar(){
    const termo=busca.value.trim().toLocaleLowerCase('pt-BR'),grupos=new Map();
    const filtradas=linhas.filter(h=>{
      const data=dia(h.quando);
      return (!de.value||data>=de.value)&&(!ate.value||data<=ate.value)&&(!termo||[h.descricao,h.detalhe?.texto,h.autor,tipos[h.tipo],...(h.detalhe?.imagens||[]).map(i=>i.nome)].join(' ').toLocaleLowerCase('pt-BR').includes(termo));
    });
    filtradas.forEach(h=>{const d=dia(h.quando);if(!grupos.has(d))grupos.set(d,[]);grupos.get(d).push(h);});
    const hoje=dia(Date.now()),ontem=dia(Date.now()-86400000);
    const nomeDia=d=>d===hoje?'Hoje':d===ontem?'Ontem':new Date(d+'T12:00:00').toLocaleDateString('pt-BR',{...fuso,day:'numeric',month:'long',year:'numeric'});
    lista.innerHTML=filtradas.length?[...grupos].map(([d,itens])=>`<section class="hc-dia"><h4>${esc(nomeDia(d))}<span>${itens.length}</span></h4><ol>${itens.map(h=>`<li class="hc-item pedido-historico-registro is-${esc(h.tipo)}"><time datetime="${esc(h.quando)}">${new Date(h.quando).toLocaleTimeString('pt-BR',{...fuso,hour:'2-digit',minute:'2-digit'})}</time><span class="hc-ponto" aria-hidden="true"></span><div class="hc-item-corpo"><div class="hc-item-topo"><span class="hc-tipo">${esc(tipos[h.tipo]||h.tipo)}</span></div><h5>${esc(h.descricao)}</h5>${h.detalhe?.texto?`<p class="pedido-historico-texto">${esc(h.detalhe.texto)}</p>`:''}${h.detalhe?.imagens?.length?`<div class="hc-prints" data-hc-imagens="${esc(h.id)}">Carregando imagens…</div>`:''}<span class="hc-autor"><i class="is-${esc(h.autor_tipo||'equipe')}">${esc(iniciais(h.autor))}</i>${esc(h.autor||'Sistema')}<em>${h.autor_tipo==='decorador'?'decorador':h.autor_tipo==='sistema'?'automático':'equipe'}</em></span></div></li>`).join('')}</ol></section>`).join(''):'<p>Nenhum registro encontrado. Adicione informações ou cole os prints na caixa de registro.</p>';
    window.HistoricoConversas.render(filtradas);
  }
  busca.oninput=pintar;de.onchange=pintar;ate.onchange=pintar;
  async function carregar(){
    const atual=++geracao,pedido=window.__PEDIDO_ATUAL_ID;
    if(!pedido){compositor.textContent='Salve o pedido para adicionar informações e fotos ao histórico.';lista.replaceChildren();return;}
    if(!compositor.querySelector('form'))compositor.replaceChildren();
    const sb=window.supabaseClient,empresa=window.__CONTEXT?.empresa_id;
    window.HistoricoConversas.iniciar({sb,empresa,recarregar:carregar});
    if(!compositor.querySelector('form'))window.HistoricoConversas.abrir(pedido,{registro:true,inlineHost:compositor});
    lista.textContent='Carregando histórico…';
    try{
      const r=await sb.rpc('comercial_historico',{p_empresa_id:empresa,p_pedido:pedido,p_limite:5000});
      if(atual!==geracao)return;
      if(r.error)throw r.error;
      linhas=(Array.isArray(r.data)?r.data:[]).sort((a,b)=>new Date(b.quando)-new Date(a.quando));pintar();
    }catch(e){if(atual!==geracao)return;lista.textContent='Não foi possível carregar o histórico. ';const b=document.createElement('button');b.textContent='Tentar novamente';b.onclick=carregar;lista.append(b);}
  }
  return {host,carregar};
}
