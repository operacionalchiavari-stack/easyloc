/* Rotas das telas de Compras. Os detalhes são páginas, com os mesmos controladores das listas. */
(() => {
  'use strict';
  const rotas={
    pedido:{arquivo:'pedido-compra.html',param:'pedido',tab:'orders',alvo:'orderDetailDialog'},
    cotacao:{arquivo:'cotacao.html',param:'cotacao',tab:'quotations',alvo:'proposalsDialog'},
    'nova-cotacao':{arquivo:'nova-cotacao.html',param:'necessidades',tab:'needs-avulsa',alvo:'quoteBuilderDialog'},
    servico:{arquivo:'servico.html',param:'servico',tab:'needs-servicos',alvo:'servicoConteudo'},
    divergencia:{arquivo:'divergencia.html',param:'rnc',tab:'rnc',alvo:'divergenciaConteudo'}
  };
  const pagina=document.body.dataset.comprasPagina||'';
  function url(tipo,id){const r=rotas[tipo];const u=new URL(r.arquivo,location.href);if(id)u.searchParams.set(r.param,id);return u.pathname+u.search;}
  function ir(tipo,id,hash=''){location.assign(url(tipo,id)+hash);}
  function voltar(tab){location.assign('compras.html?tab='+encodeURIComponent(tab||rotas[pagina]?.tab||'needs-op'));}
  function mostrar(id){
    const el=document.getElementById(id);if(!el)return;
    el.hidden=false;document.querySelector('[data-pagina-estado]')?.remove();
    el.querySelectorAll('form[method="dialog"]').forEach(form=>{form.removeAttribute('method');form.addEventListener('submit',e=>{if(e.submitter?.value==='cancel'){e.preventDefault();voltar();}});});
    el.querySelectorAll('button[value="cancel"]').forEach(b=>{
      b.type='button';b.onclick=()=>voltar();
      if(b.closest('header')&&b.classList.contains('icon-btn')){b.className='btn btn-secondary pv-back-btn';b.textContent='Voltar';b.setAttribute('aria-label','Voltar');b.closest('header').prepend(b);}
      else if(b.textContent.trim()==='Fechar')b.textContent='Voltar';
    });
    const h=el.querySelector('h2');if(h)document.title=h.textContent+' · Compras';
  }
  function erro(mensagem){
    if(!pagina)return;
    const el=document.querySelector('[data-pagina-estado]');if(!el)return;
    el.setAttribute('role','alert');el.replaceChildren();
    const p=document.createElement('p');p.textContent=mensagem;const b=document.createElement('a');b.href='compras.html?tab='+rotas[pagina].tab;b.textContent='Voltar para Compras';el.append(p,b);
  }
  window.ComprasNavegacao={pagina,eh:tipo=>pagina===tipo,url,ir,voltar,mostrar,erro};
})();
