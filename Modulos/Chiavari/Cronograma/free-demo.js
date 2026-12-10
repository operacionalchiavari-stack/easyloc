/* Demonstração interativa. Só é ativada por ?demo=1; não acessa o banco. */
(function(){
  'use strict';
  if(new URLSearchParams(location.search).get('demo') !== '1')return;
  const chave='chiavari:free-demo:v1';
  const raiz=new URL('../../../',document.currentScript.src);
  const copia=d=>JSON.parse(JSON.stringify(d));
  const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  function dia(delta){const d=new Date();d.setDate(d.getDate()+delta);return iso(d);}
  function horario(delta,hora){return dia(delta).split('-').reverse().join('/')+' '+hora+':00';}
  function vaga(id,delta,etapa,local,valor,extra){return Object.assign({idVaga:'demo-'+id,dataISO:dia(delta),etapa,pontoEncontro:local,horario:'08:00',valor,lider:'Lucas Almeida',quantidade:4,confirmados:2,restantes:2,status:'ABERTA',fase:'AGUARDANDO',podeCancelar:true,observacao:'Use calça resistente e sapato fechado. Leve sua garrafa de água.'},extra||{});}
  function criar(){
    return {
      dia:dia(0),
      dados:{
        perfil:{nome:'Rafael Lima',status:'APROVADO',pix:'rafael@exemplo.invalid',miniatura:new URL('assets/agentes/marcos.jpg',raiz).href},
        vagas:[
          vaga('jardim',1,'Montagem','Vale dos Desejos · Itaipava',220,{horario:'07:30',quantidade:5,confirmados:3,restantes:2}),
          vaga('solar',1,'Desmontagem','Solar Real · Santa Teresa',280,{horario:'23:00',quantidade:3,confirmados:2,restantes:1,observacao:'Retorno previsto para a madrugada. Transporte de ida e volta com a equipe.'}),
          vaga('galpao',3,'Carregamento','Galpão Chiavari · Itaipava',180,{horario:'09:00',observacao:'Separação, proteção e carregamento dos móveis para os eventos do fim de semana.'}),
          vaga('convite',5,'Montagem','Locanda Bela Vista · Itaipava',240,{horario:'08:30',convite:true,observacao:'Convite para a equipe de montagem. Encontro no galpão para saída em conjunto.'})
        ],
        minhas:[
          vaga('hoje',0,'Montagem','Galpão Chiavari · Itaipava',220,{minhaStatus:'CONFIRMADO',fase:'CHECKIN',colegas:['André Souza','Bruno Costa'],observacao:'Saída com a equipe para a montagem. Faça seu check-in ao chegar ao galpão.'}),
          vaga('confirmada',2,'Montagem','Celeiro Monte Alto · Petrópolis',250,{minhaStatus:'CONFIRMADO',horario:'07:00',colegas:['André Souza','Marcos Santos'],checkinAbreEm:horario(2,'06:30'),mudanca:{dataAntes:dia(2),dataAgora:dia(2),horarioAntes:'08:00',horarioAgora:'07:00'}}),
          vaga('concluida',-3,'Montagem','Hotel Embaúba · Teresópolis',260,{minhaStatus:'CONFIRMADO',fase:'CONCLUIDO',passou:true,checkinEm:horario(-3,'07:55'),checkoutEm:horario(-3,'17:20'),horasTrabalhadas:'9h25',podeCancelar:false}),
          vaga('pendencia',-6,'Desmontagem','Espaço de eventos · Petrópolis',210,{minhaStatus:'CONFIRMADO',fase:'SEM_CHECKOUT',passou:true,checkinEm:horario(-6,'18:00'),podeCancelar:false})
        ]
      },
      divergencias:[{chave:'demo-checkout',data:dia(-6),titulo:'Saída sem check-out',descricao:'A entrada foi registrada, mas o horário de saída não foi confirmado.',tipo:'checkout',resolvida:false,explicacao:''}],
      desempenho:{nota:9.6,historico:[{motivo:'Check-out não registrado',observacao:'O registro está aguardando sua explicação.',pontos:0.4,data:dia(-6)}]}
    };
  }
  let estado;
  try{estado=JSON.parse(sessionStorage.getItem(chave)||'null');}catch(_){}
  if(!estado||estado.dia!==dia(0)||!estado.dados?.perfil||!Array.isArray(estado.dados.minhas))estado=criar();
  function salvar(){try{sessionStorage.setItem(chave,JSON.stringify(estado));}catch(_){}}
  const resposta=()=>Object.assign(copia(estado.dados),{token:'demonstracao-free'});
  async function chamar(funcao,...args){
    // Nenhuma chamada é encaminhada ao servidor, inclusive funções desconhecidas.
    if(funcao==='FREE_appCarregar'||funcao==='FREE_appLogin')return resposta();
    if(funcao==='FREE_appDivergencias')return copia(estado.divergencias);
    if(funcao==='FREE_appSair')return {};
    if(funcao==='FREE_appCadastrar')throw Error('Esta demonstração já tem um perfil fictício. Use Reiniciar para voltar ao início.');
    if(funcao==='FREE_appSalvarPix'){
      estado.dados.perfil.pix=String(args[1]||'').trim();salvar();return resposta();
    }
    if(funcao==='FREE_appDivExplicar'){
      const d=estado.divergencias.find(d=>d.chave===args[1]);if(!d)throw Error('Pendência não encontrada.');
      d.explicacao=String(args[2]||'');salvar();return copia(estado.divergencias);
    }
    const id=args[1];
    const v=estado.dados.minhas.concat(estado.dados.vagas).find(v=>v.idVaga===id);
    if(!v)throw Error('Vaga de demonstração não encontrada.');
    if(funcao==='FREE_appConfirmar'){
      if(v.status==='CANCELADA'||v.restantes<=0)throw Error('Esta vaga já está preenchida.');
      const jaConfirmado=v.minhaStatus==='CONFIRMADO';v.minhaStatus='CONFIRMADO';
      if(!jaConfirmado){v.confirmados++;v.restantes=Math.max(0,v.restantes-1);}
      estado.dados.vagas=estado.dados.vagas.filter(item=>item.idVaga!==id);
      if(!estado.dados.minhas.some(item=>item.idVaga===id))estado.dados.minhas.push(v);
    }else if(funcao==='FREE_appCancelar'){
      if(String(args[2]||'').trim().length<5)throw Error('Conte o motivo do cancelamento.');
      v.minhaStatus='CANCELADO';v.podeCancelar=false;v.motivoCancelamento=args[2];
    }else if(funcao==='FREE_appCiente'){
      v.mudanca=null;
    }else if(funcao==='FREE_appPresenca'){
      if(args[2]!=='123456')throw Error('Na demonstração, o código de presença é 123456.');
      if(v.minhaStatus!=='CONFIRMADO')throw Error('Confirme a vaga antes de registrar a presença.');
      const saida=v.fase==='TRABALHANDO';
      if(!saida&&v.fase!=='CHECKIN')throw Error('O check-in desta vaga ainda não está disponível.');
      if(saida){v.fase='CONCLUIDO';v.checkoutEm=horario(0,'17:30');v.horasTrabalhadas='9h30';v.podeCancelar=false;}
      else{v.fase='TRABALHANDO';v.checkinEm=horario(0,'08:00');}
      salvar();return Object.assign(resposta(),{registroVaga:id,registro:saida?'checkout':'checkin'});
    }else throw Error('Esta ação não está disponível na demonstração.');
    salvar();return resposta();
  }
  window.FreeDemo={chamar,desempenho:()=>copia(estado.desempenho),reiniciar(){try{sessionStorage.removeItem(chave);}catch(_){}location.reload();}};
  document.addEventListener('DOMContentLoaded',()=>{
    document.body.classList.add('free-demonstracao');
    const banner=document.createElement('aside');banner.className='free-demo-banner';banner.setAttribute('aria-label','Demonstração do aplicativo');
    banner.innerHTML='<div><strong>Demonstração</strong><span>Dados fictícios · presença: <b>123456</b></span></div><button type="button">Reiniciar</button>';
    banner.querySelector('button').addEventListener('click',()=>window.FreeDemo.reiniciar());document.body.prepend(banner);
  });
})();
