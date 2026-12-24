// Aba "Pedidos a separar" do Almoxarifado novo (16/11/2026): materiais das ordens de produção, separados por pedido
// (mesma tela que ficava em "Materiais da produção" no almoxarifado antigo).
import {montarTriagemMateriais,contarPedidosPendentesMateriais} from '../Producao/materiais-triagem.mjs?v=20261224-pacotes';
let controlador,carregando,ultimos=[];
function atualizarContador(dados){
  if(dados)ultimos=dados.itens||[];
  const el=document.getElementById('toSeparateBadge');if(!el)return;
  const n=contarPedidosPendentesMateriais(ultimos)+(window.AlmoxEventos?.pendentes?.()||0);el.textContent=String(n);el.hidden=!n;
  el.title=n===1?'1 pedido com materiais para separar':n+' pedidos com materiais para separar';
}
window.AlmoxMateriaisProducao={
  // Os materiais dos eventos (almox-eventos.js) entram no mesmo quadro.
  eventosMudaram(){atualizarContador();controlador?.redesenharFila?.();},
  async abrirAba(){
    window.AlmoxEventos?.atualizar?.();
    if(controlador)return controlador.atualizar();
    if(carregando)return carregando;
    const root=document.getElementById('toseparateTab');if(!root)return;
    carregando=(async()=>{try{
      root.innerHTML='<div class="acv-card"><p class="empty-state">Carregando materiais da produção…</p></div>';
      await window.aguardarContexto?.();
      const sb=window.TecnoweldAPI.getClient(),empresa=window.empresaAlmox();if(!empresa)throw Error('Empresa não identificada.');
      const sessao=await sb.auth?.getSession?.();
      root.innerHTML='<div class="acv-card acv-producao" id="almoxMateriaisProducao"></div><div id="eventosPainel" hidden></div>';
      controlador=montarTriagemMateriais(root.firstElementChild,{sb,empresa,fotosNaFila:true,cartoesExtras:()=>window.AlmoxEventos?.cartoes?.()||[],usuario:sessao?.data?.session?.user?.id||'',
        aoEstoqueAlterado:()=>window.carregarDashboard?.(),aoAtualizarDados:atualizarContador});
      await controlador.atualizar();
    }catch(e){root.innerHTML='<div class="acv-card"><p class="empty-state">Não foi possível carregar os materiais: '+window.escAlmox(e.message)+'</p></div>';controlador=null;}finally{carregando=null;}})();
    return carregando;
  },
  suspender(){controlador?.pararCamera?.();}
};
// Conta os pedidos já ao abrir a tela (bolinha da aba).
window.aguardarContexto?.().then(()=>window.AlmoxMateriaisProducao.abrirAba());
