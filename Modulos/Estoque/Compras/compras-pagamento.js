/* Datas de previsão de Compras seguem o mesmo ciclo do parceiro usado pelo Financeiro. */
(function(root){
  'use strict';
  const hoje=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
  const iso=d=>d.toISOString().slice(0,10);
  function fimPeriodo(f,data){
    const d=new Date(data+'T12:00:00Z');
    if(!Number.isFinite(d.getTime()))return '';
    if(f.fechamento_periodo==='semanal'){
      const semana=Number(f.fechamento_dia_semana)||7;
      d.setUTCDate(d.getUTCDate()+(semana-(d.getUTCDay()||7)+7)%7);return iso(d);
    }
    if(f.fechamento_periodo==='quinzenal')return iso(new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()<=15?15:new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate(),12)));
    const dia=Math.max(1,Math.min(31,Number(f.fechamento_dia)||31));
    let mes=d.getUTCMonth(),ano=d.getUTCFullYear();
    let fim=new Date(Date.UTC(ano,mes,Math.min(dia,new Date(Date.UTC(ano,mes+1,0)).getUTCDate()),12));
    if(d>fim){mes++;fim=new Date(Date.UTC(ano,mes,Math.min(dia,new Date(Date.UTC(ano,mes+1,0)).getUTCDate()),12));}
    return iso(fim);
  }
  function fornecedor(o,fornecedores=[]){return fornecedores.find(f=>f.id===(o.fornecedor_id||o.fornecedor?.id))||o.fornecedor||{};}
  function contexto(o,fornecedores=[],forma=o.forma_pagamento){
    const f=fornecedor(o,fornecedores),competencia=o.competencia||o.data_compra||hoje();
    return {fornecedor:f,competencia,mensal:!!f.fechamento_mensal&&(forma||f.forma_pagamento_padrao)!=='cartao',fim:fimPeriodo(f,competencia),
      periodo:({semanal:'semanal',quinzenal:'quinzenal',mensal:'mensal'})[f.fechamento_periodo]||'mensal'};
  }
  const api={hoje,fimPeriodo,contexto};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ComprasPagamento=api;
})(typeof window==='object'?window:globalThis);
