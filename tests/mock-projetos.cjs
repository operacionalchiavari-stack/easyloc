// Servidor de mentira das RPCs do catálogo (projeto_*, catalogo_*) + Storage, pra os testes de Projetos.
// Roda DENTRO da página (addInitScript) e guarda tudo em sessionStorage — variável de JS não sobrevive a navegação/recarregar.
// opts: { token, staff, decoradorCores, empresaLogo, modelos }
// Handlers de layout_*/projeto_compartilhar/projeto_previa removidos (pedido explícito do usuário: "remova o link
// do projeto, remova os layout do projeto também") — nenhum teste mais chama essas RPCs.
function installMock(opts){
  const KEY='mockdb';
  const db=JSON.parse(sessionStorage.getItem(KEY)||'null')||{projetos:[],calls:[],uploads:[],removed:[],seq:1};
  const persist=()=>sessionStorage.setItem(KEY,JSON.stringify(db));
  window.mockdb=db;
  if(opts.token) sessionStorage.setItem('catalogo_token','test');
  if(opts.staff) sessionStorage.setItem('login_ok','1');
  const ITENS=[
    {id:'1',tipo:'Item',produto:'Sofá Um',descricao_total:'Sofá Um Linho Off (L) 2.20 m (A) 0.80 m (P) 0.90 m',valor_locacao:350,valor_reposicao:4200,categoria:'Sofás',foto_url:'https://fixture/storage/v1/object/public/itens/sofa1.png',largura:2.2,altura:.8,profundidade:.9,capa_categoria:false,itens_fotos:[],itens_modelos_3d:[]},
    {id:'2',tipo:'Item',produto:'Sofá Dois',categoria:'Sofás',foto_url:'https://fixture/storage/v1/object/public/itens/sofa2.png',capa_categoria:false,itens_fotos:[],itens_modelos_3d:[]},
    {id:'3',tipo:'Item',produto:'Mesa Um',valor_locacao:120.5,valor_reposicao:980,categoria:'Mesas',foto_url:'https://fixture/storage/v1/object/public/itens/mesa1.png',capa_categoria:false,itens_fotos:[],itens_modelos_3d:[]},
  ];
  // opts.modelos: os 3 itens ganham modelo 3D (editor de cena / 3D Livre).
  if(opts.modelos) ITENS.forEach(i=>{i.itens_modelos_3d=[{url:'https://fixture/modelos/m'+i.id+'.glb',status:'ativo'}];});
  // opts.muitos: N itens a mais (com material), pra testar rolagem de listas longas.
  // opts.extras: itens a mais, do jeito que vierem (ex.: modelos 3D reais pra testar a captura do estúdio).
  if(Array.isArray(opts.extras)) ITENS.push(...opts.extras);
  // opts.cartela: Sofá Um e Sofá Dois personalizáveis; só o Sofá Um tem personalização com cartela (tinta). Mesa Um tem
  // cartela mas NÃO é personalizável (o botão não aparece).
  if(opts.cartela){ ITENS[0].personalizable=true; ITENS[1].personalizable=true; }
  if(opts.muitos) for(let n=0;n<opts.muitos;n++) ITENS.push({id:'m'+n,tipo:'Item',produto:'Peça '+n,categoria:n%2?'Cadeiras':'Estofados',material:n%3?'Madeira':'Tecido',foto_url:'https://fixture/storage/v1/object/public/itens/m'+n+'.png',capa_categoria:false,itens_fotos:[],itens_modelos_3d:[]});
  const resumo=(p)=>({id:p.id,noivos:p.noivos,data_evento:p.data_evento,local_evento:p.local_evento,status:p.status,pedido_enviado_em:p.pedido_enviado_em,atualizado_em:p.atualizado_em,foto_casal_url:(p.dados.foto_casal&&p.dados.foto_casal.url)||null,
    ambientes:p.dados.ambientes.length,itens:p.dados.ambientes.reduce((s,a)=>s+a.itens.reduce((t,i)=>t+(i.quantidade||1),0),0),renders:p.dados.ambientes.reduce((s,a)=>s+a.renders.length,0),dono:p.cliente_id==='client'?'Kelly Decor':'Equipe'});
  const visiveis=()=>db.projetos.filter(p=>opts.staff||p.cliente_id==='client');
  const achar=(id)=>{const p=visiveis().find(x=>x.id===id);if(!p) throw new Error('Projeto não encontrado');return p;};
  const ok=(data)=>({data,error:null});
  const fail=(message)=>({data:null,error:{message}});
  window.pedidoConsultarPrecosEvento=async()=>({tabela_id:'t2026',nome:'TABELA 2026',ano:2026,valores:true,
    precos:{...Object.fromEntries(ITENS.filter(i=>i.valor_locacao!=null).map(i=>[i.id,i.valor_locacao])),...(opts.precosEvento||{})}});
  const handlers={
    catalogo_validar_sessao:()=>ok({valido:true,empresa_id:'company',cliente_id:'client'}),
    funcionario_contexto:()=>ok({ativo:true,administrador_legado:true}),
    catalogo_carregar:()=>ok({empresa:{nome:'Chiavari',...(opts.empresaLogo?{logo_url:opts.empresaLogo}:{})},decorador:{nome:'Kelly Decor',...(opts.decoradorCores||{})},itens:ITENS}),
    catalogo_carregar_interno:()=>ok({empresa:{nome:'Chiavari'},decorador:null,itens:ITENS}),
    pedido_catalogo_carregar:()=>ok({empresa:{nome:'Chiavari'},decorador:null,itens:ITENS}), // catálogo dentro do pedido comercial
    pedido_catalogo_estoque:()=>ok({}),
    catalogo_capas_carregar:()=>ok({portal:'https://fixture/capa.png'}),
    catalogo_capas_carregar_interno:()=>ok({portal:'https://fixture/capa.png'}),
    biblioteca_carregar:()=>ok({fotos:[]}),
    projeto_locais_buscar:(p)=>ok([{id:'loc-1',nome:'Vale dos Desejos',endereco:'Estrada do Passatempo, 976 - Areal - RJ',lat:-22.2,lng:-43.1,tipo:'Hotel',distancia:'33,7 km',referencia:'Alberto Torres',observacoes:['Necessita Baldeação','Caminhão para em frente']},{id:'loc-2',nome:'Villa Bisutti',endereco:'Av. Brasil, 10 - São Paulo - SP',lat:-23.5,lng:-46.6}].filter(l=>l.nome.toLowerCase().includes(String(p.p_termo||'').toLowerCase()))),
    projeto_numero_pedido:(p)=>ok(opts.numeroPedido||null),
    projeto_listar:()=>ok(visiveis().map(resumo)),
    personalizacao_lista:()=>ok(opts.cartela?[{id:"pers1",vinculo_id:"1",tipo:"Pintura",preco_base:50,tipos_cartela:["Tinta"]},{id:"pers3",vinculo_id:"3",tipo:"Pintura",preco_base:20,tipos_cartela:["Tinta"]},...(opts.pinturaSemCartela?[{id:"pers2",vinculo_id:"2",tipo:"Pintura",preco_base:20,tipos_cartela:[]}]:[])]:[]),
    personalizacao_ia_do_item:p=>ok((db.fotos || []).filter(f=>String(f.personalizacao?.item_id)===String(p.p_item))),
    personalizacao_cartelas:()=>ok({tipo:"Pintura",preco_base:50,variaveis:[{tipo:"Tinta",quantidade:0.5,unidade:"L",cartelas:[{id:"c1",nome:"Cartela Suvinil",fornecedor:"Suvinil",opcoes:[{id:"o1",codigo:"SV-101",nome:"Verde Musgo",cor:"#4a6b3a",acrescimo:20},{id:"o2",codigo:"SV-202",nome:"Azul Petróleo",cor:"#22447a",acrescimo:30}]}]}]}),
    personalizacao_precos:(p)=>ok((p.p_linhas||[]).map(()=>null)),
    catalogo_creditos_saldo:()=>ok({saldo:100,custos:{tecido:3,render:5,planta:2,layout:4}}),
    projeto_obter:(p)=>{const r=achar(p.p_id);return ok({...resumo(r),dados:r.dados,slug:r.slug,pin_definido:Boolean(r.pin),pedido_observacao:r.pedido_observacao,pedido_snapshot:r.pedido_snapshot});},
    projeto_criar:(p)=>{
      if(!p.p_data_evento) return fail('Informe a data do evento');
      if(!String(p.p_local_evento||'').trim()) return fail('Informe o local do evento');
      const r={id:'proj-'+(db.seq++),cliente_id:opts.staff?null:'client',noivos:(String(p.p_noivos||'').trim()||[p.p_evento?.tipo,String(p.p_local_evento||'').trim()].filter(Boolean).join(' · ')||'Evento'),data_evento:p.p_data_evento,local_evento:p.p_local_evento.trim(),status:'rascunho',compartilhar:false,slug:null,pin:null,pedido_enviado_em:null,atualizado_em:new Date().toISOString(),
        dados:{...(p.p_evento&&Object.keys(p.p_evento).length?{evento:p.p_evento}:{}),ambientes:(p.p_ambientes||[]).filter(n=>n.trim()).map((n,i)=>({id:'amb'+db.seq+'x'+i,nome:n.trim(),itens:[],renders:[],notas:''}))}};
      db.projetos.push(r);return ok({...resumo(r),dados:r.dados,slug:null,pin_definido:false});
    },
    projeto_salvar:(p)=>{const r=achar(p.p_id);r.noivos=p.p_noivos;r.data_evento=p.p_data_evento;r.local_evento=p.p_local_evento;r.dados=p.p_dados;r.atualizado_em=new Date().toISOString();return ok(resumo(r));},
    catalogo_condicoes_pagamento:()=>ok(opts.semCondicoes?[]:[{id:'cond-1',nome:'À vista no fechamento',entrada_pct:100,parcelas:0,quitar_dias_antes:null,forma:'PIX'},{id:'cond-2',nome:'50% de entrada + saldo',entrada_pct:50,parcelas:1,quitar_dias_antes:5,forma:'PIX'}]),
    projeto_excluir:(p)=>{achar(p.p_id);db.projetos=db.projetos.filter(x=>x.id!==p.p_id);return ok({ok:true});},
    projeto_enviar_pedido:(p)=>{const r=achar(p.p_id);const total=r.dados.ambientes.reduce((s,a)=>s+a.itens.reduce((t,i)=>t+(i.quantidade||1),0),0);
      if(!total) return fail('Adicione ao menos um item ao projeto antes de enviar o pedido');
      r.status='pedido_enviado';r.pedido_enviado_em=new Date().toISOString();r.pedido_observacao=p.p_observacao||null;
      r.pedido_snapshot={total_itens:total,enviado_em:r.pedido_enviado_em,ambientes:r.dados.ambientes.map(a=>({ambiente:a.nome,itens:a.itens.map(i=>({item_id:i.item_id,quantidade:i.quantidade,nome:'Item '+i.item_id,referencia:'REF'+i.item_id}))}))};
      r.atualizado_em=r.pedido_enviado_em;return ok(resumo(r));},
    projeto_atualizar_status:(p)=>{if(!opts.staff) return fail('Sem permissão para acessar os projetos');const r=achar(p.p_id);r.status=p.p_status;return ok(resumo(r));},
  };
  function builder(value){return new Proxy({},{get(_t,prop){if(prop==='then') return (resolve)=>resolve(value);return ()=>builder(value);}});}
  window.supabaseClient={
    auth:{getSession:async()=>({data:{session:opts.staff?{user:{id:'user-1'}}:null},error:null}),getUser:async()=>({data:{user:opts.staff?{id:'user-1'}:null},error:null})},
    from(table){if(table==='usuarios_empresas') return builder({data:{empresa_id:'company'},error:null});return builder({data:[],error:null});},
    rpc:async(name,params)=>{
      db.calls.push({name,params});
      let out;try{out=handlers[name]?handlers[name](params||{}):ok(null);}catch(e){out=fail(e.message);}
      persist();return out;
    },
    functions:{invoke:async(name,o)=>{
      if(name==='catalogo-arquivos'){
        const a=o.body;
        if(a.acao==='upload')return {data:{path:a.path,token:'assinatura-de-teste'},error:null};
        if(a.acao==='remover'){db.removed.push(...a.paths);persist();return {data:{removidos:a.paths},error:null};}
        if(a.acao==='listar')return {data:{arquivos:[]},error:null};
      }
      if(opts.cartela){db.invokes=(db.invokes||[]).concat([{name,body:o&&o.body}]);persist();return{data:{providerStatus:"ok",images:[{base64:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=="}]},error:null};}
      return {data:null,error:{message:'Funcao nao simulada: '+name}};
    }},
    storage:{from(bucket){return{
      upload:async(p,blob,o)=>{db.uploads.push({bucket,path:p,type:o&&o.contentType,size:blob.size});persist();return{data:{path:p},error:null};},
      uploadToSignedUrl:async(p,token,blob,o)=>{if(token!=='assinatura-de-teste')return {error:{message:'Assinatura invalida'}};db.uploads.push({bucket,path:p,type:o&&o.contentType,size:blob.size});persist();return{data:{path:p},error:null};},
      getPublicUrl:(p)=>({data:{publicUrl:'https://fixture/storage/v1/object/public/'+bucket+'/'+p}}),
      remove:async(paths)=>{db.removed.push(...paths);persist();return{data:[],error:null};},
      list:async()=>({data:[],error:null}),
    };}},
  };
}

module.exports = { installMock };
