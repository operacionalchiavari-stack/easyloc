const camposEvento={data_entrega:'dataEntrega',hora_entrega:'horaEntrega',data_coleta:'dataColeta',hora_coleta:'horaColeta',data_fim:'dataEventoFim',tipo:'tipoEventoSelect',obs_entrega:'observacoesEntrega',obs_coleta:'observacoesColeta',obs_separacao:'observacoesSeparacao'};
const campos=[...new Set([...Object.values(camposEvento),'dataEvento','localInput','localIdHidden'])];
const valores=()=>Object.fromEntries(campos.map(id=>[id,document.getElementById(id)?.value??'']));
function preencher(dados){for(let [id,valor] of Object.entries(dados)){const el=document.getElementById(id);if(!el)continue;
  if(el.tagName==='SELECT'){const normalizar=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();const opcao=[...el.options].find(o=>normalizar(o.value)===normalizar(valor)||normalizar(o.textContent)===normalizar(valor));if(opcao)valor=opcao.value;}
  if(el.value!==String(valor??'')){el.value=valor??'';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}
}}

export function iniciarRevisaoHelena({salvar,estaSalvando}){
  window.__pedidoHelenaEstado=()=>JSON.stringify({pedido:window.__PEDIDO_ATUAL_ID||null,revisao:window.__PEDIDO_DADOS_ATUAL?.revisao??null,projeto:window.__pedidoProjetoComercial||window.__PEDIDO_DADOS_ATUAL?.observacoes?.projeto_comercial||null,itens:[...document.querySelectorAll('tr.item-row[data-item-id]')].map(r=>[r.dataset.itemId,r.querySelector('.qtd')?.innerText]),campos:valores()});
  window.__pedidoSalvarRevisaoHelena=async(revisao,evidencia)=>{
    if(estaSalvando())throw Error('Aguarde o salvamento atual antes de confirmar a revisão.');
    if(revisao.pai!==window.__pedidoHelenaEstado())throw Error('O pedido mudou desde a análise. Peça à Helena uma nova revisão.');
    const anterior=window.pedidoProjetoCatalogo(),antes=valores(),periodo=document.querySelector('.evento-fim-item')?.hidden;
    const opts={silencioso:true,evidenciaHelena:evidencia};
    try{
      const p=revisao.projeto,ev=p.dados?.evento||{},novos={};
      for(const [campo,id] of Object.entries(camposEvento))if(campo in ev && String(ev[campo]??'')!==String(anterior.dados?.evento?.[campo]??''))novos[id]=ev[campo];
      if(p.data_evento && p.data_evento!==anterior.data_evento)novos.dataEvento=p.data_evento;
      if(p.local_evento && p.local_evento!==anterior.local_evento){novos.localInput=p.local_evento;novos.localIdHidden=ev.local_id||'';}
      if('dataEventoFim' in novos)document.querySelector(`.evento-modo [data-modo="${ev.data_fim?'periodo':'dia'}"]`)?.click();
      preencher(novos);await window.pedidoSincronizarProjetoCatalogo(p);
      await salvar(opts);
      if(!opts.helenaResultado)throw Error('O pedido não foi salvo. Confira os avisos e os dados obrigatórios antes de tentar novamente.');
      return opts.helenaResultado;
    }catch(error){
      if(opts.helenaResultado)return opts.helenaResultado;
      preencher(antes);
      if(periodo!==undefined)document.querySelector(`.evento-modo [data-modo="${periodo?'dia':'periodo'}"]`)?.click();
      await window.pedidoSincronizarProjetoCatalogo(anterior);
      revisao.pai=window.__pedidoHelenaEstado();throw error;
    }
  };
}
