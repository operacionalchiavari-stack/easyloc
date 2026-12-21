/* Operação compartilhada: usa a sessão do parceiro e as RPCs com escopo por fornecedor. */
(function () {
  "use strict";
  let C;
  let historyRequest=0;
  let historyTab="todos",historyItem=null;
  function openStockHistory() {
    const selected=item(historyItem) || C.S.d.itens?.[0];
    if(selected)history(selected.id,false,0,true);
  }
  let operationTab="disponibilidade";
  const E = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money = (v) => Number(v || 0).toLocaleString("pt-BR", {style:"currency",currency:"BRL"});
  const date = (v) => v ? new Date(String(v).slice(0,10)+"T12:00:00").toLocaleDateString("pt-BR") : "—";
  const stamp = (v) => v ? new Date(v).toLocaleString("pt-BR") : "";
  const records = () => C.S.d?.registros_portal || [];
  const reservations = () => C.S.d?.reservas_portal || [];
  const item = (id) => (C.S.d?.itens || []).find((i) => i.id===id);
  const res = (id) => reservations().find((r) => r.id===id);
  const can = (area) => C.S.d?.perfil === "administrador" || C.S.d?.perfil === area;
  const label = {alteracao:"Reserva alterada",cancelamento:"Reserva cancelada",confirmacao:"Confirmação",bloqueio:"Bloqueio externo",retirada:"Retirada",devolucao:"Devolução",ocorrencia:"Ocorrência",mensagem:"Mensagem",substituicao:"Substituição",catalogo:"Alteração de cadastro",manutencao:"Manutenção",fechamento:"Fechamento",divergencia:"Divergência",comprovante:"Comprovante de pagamento"};
  const states = {enviada:"Enviado à equipe",aprovada:"Aprovado",recusada:"Recusado",respondida:"Respondido",conferida:"Conferido",divergente:"Quantidade divergente",nova:"Novo",vista:"Visto",ativo:"Ativo",encerrado:"Encerrado",confirmado:"Confirmado",recusado:"Recusado",parcial:"Parcial",concluida:"Concluída",disponivel:"Disponível"};
  const bt = (text,action,id="",extra="") => `<button type="button" class="pc-btn pc-claro pc-mini" data-op="${action}" data-id="${E(id)}" ${extra}>${E(text)}</button>`;
  const selItems = (selected="") => (C.S.d?.itens || []).map((i) => `<option value="${E(i.id)}"${i.id===selected?" selected":""}>${E(i.nome)}</option>`).join("");
  const selRes = (selected="") => reservations().filter((r)=>!r.cancelada).map((r)=>`<option value="${E(r.id)}"${r.id===selected?" selected":""}>${E(r.referencia)} · ${E(item(r.item_id)?.nome)} · ${date(r.snapshot?.evento)}</option>`).join("");
  const table = (headers,rows) => `<div class="pc-planilha-wrap"><table class="pc-planilha"><thead><tr>${headers.map((h)=>`<th>${E(h)}</th>`).join("")}</tr></thead><tbody>${rows || `<tr><td colspan="${headers.length}" class="pc-vazio">Nenhum registro.</td></tr>`}</tbody></table></div>`;
  const photos = (list) => `<div class="pc-fotos">${(list || []).map((p)=>`<button type="button" class="pc-foto-mini" data-ver-foto="${E(p)}"><img data-assinar="${E(p)}" alt="Foto anexada"></button>`).join("")}</div>`;
  async function send(tipo,dados) { return C.rpc("parceiro_portal_registrar", {p_token:C.S.token,p_tipo:tipo,p_dados:dados}); }
  async function files(form) {
    const list = [...(form.fotos?.files || [])];
    if (list.length>8 || list.some((f)=>!f.type.startsWith("image/") || f.size>20*1024*1024)) throw new Error("Envie até 8 imagens, cada uma com até 20 MB.");
    const paths=[]; for (const f of list) paths.push(await C.subir(f,"operacao")); return paths;
  }
  function dialog(title,body,save,text="Enviar",mount) {
    C.modal(title,body,[["Cancelar","pc-claro",C.fecharModal],[text,"",async(f)=>{await save(f);C.fecharModal();await C.carregar();}]],mount);
  }
  const textField = (name="descricao",caption="Observação",required=true) => `<label>${caption}<textarea name="${name}" rows="3" maxlength="2000" ${required?"required":""}></textarea></label>`;
  const imageField = `<label>Fotos (opcional)<input type="file" name="fotos" accept="image/*" multiple></label>`;
  function init(context) {
    C=context;
    document.addEventListener("keydown",e=>{
      if(!e.target.matches('.pc-historico-abas [role="tab"]')||!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
      e.preventDefault();const tabs=[...e.target.closest('[role="tablist"]').querySelectorAll('[role="tab"]')],index=tabs.indexOf(e.target);
      const next=e.key==="Home"?tabs[0]:e.key==="End"?tabs[tabs.length-1]:tabs[(index+(e.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length];
      next.focus();next.click();
    });
    document.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.matches("[data-logistica]")){e.preventDefault();e.target.blur();}});
    let saves=Promise.resolve();
    document.addEventListener("change",e=>{
      const field=e.target.closest("[data-logistica]");if(!field)return;
      if(!field.checkValidity()){field.reportValidity();field.value=field.dataset.anterior;return;}
      const value=Number(field.value),previous=Number(field.dataset.anterior),id=field.dataset.reserva,type=field.dataset.logistica;
      if(value===previous)return;
      field.disabled=true;field.setAttribute("aria-busy","true");
      saves=saves.then(async()=>{
        try {
          const data=await C.rpc("parceiro_reserva_logistica_atualizar",{p_token:C.S.token,p_reserva:id,p_tipo:type,p_quantidade:value,p_anterior:previous});
          const r=res(id);if(r){r.quantidade_separada=data.separado;r.quantidade_avariada=data.avaria || 0;}
          if(type!=="separacao")C.S.d.registros_portal.push({reserva_id:id,tipo:type,lado:"parceiro",situacao:"conferida",dados:{quantidade:value-previous}});
          field.dataset.anterior=String(value);field.title="Salvo";
          const pending=document.querySelector(`[data-pendente="${id}"]`);if(pending)pending.textContent=data.pendente;
        } catch(err){field.value=previous;alert(err.message);}
        finally{field.disabled=false;field.removeAttribute("aria-busy");}
      });
    });
    document.addEventListener("click", async(e)=>{
      const b=e.target.closest("[data-op]"); if (!b) return;
      e.preventDefault();
      try { if(b.getAttribute("role")!=="tab")b.disabled=true; await action(b.dataset.op,b.dataset.id,b); }
      catch(err) { alert(err.message); }
      finally { if(b.isConnected) b.disabled=false; }
    });
  }
  function decorate() {
    const groups={operacao:["reservas","estoque","ocorrencias","solicitacoes","comunicacao"],estoque:["estoque","disponibilidade","solicitacoes","comunicacao"],financeiro:["fechamentos","pagamentos","solicitacoes","comunicacao"]};
    document.querySelectorAll("#pcAbas [data-aba]").forEach((b)=>{
      b.hidden=b.dataset.aba==="acessos" ? !can("administrador") : b.dataset.aba==="comunicacao" ? false : C.S.d?.perfil!=="administrador" && !groups[C.S.d?.perfil]?.includes(b.dataset.aba);
    });
    if (document.querySelector(`#pcAbas [data-aba="${C.S.aba}"]`)?.hidden) {
      C.S.aba=groups[C.S.d?.perfil]?.[0] || "reservas";
      document.querySelectorAll("[data-aba]").forEach((b)=>{if(b.dataset.aba===C.S.aba)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});
    }
  }
  function reservation(p,i) { return reservations().find((r)=>r.id===i.reserva_id) || {}; }
  function logistics(id) {
    const count=(type)=>records().filter((x)=>x.reserva_id===id&&x.tipo===type&&x.lado==="parceiro"&&x.situacao!=="recusada").reduce((n,x)=>n+Number(x.dados?.quantidade || 0),0);
    const retirado=count("retirada"),devolvido=count("devolucao");
    return {retirado,devolvido,pendente:Math.max(0,retirado-devolvido)};
  }
  function logisticsField(r,type,value) {
    if(!r.id || r.cancelada || !can("operacao")) return E(value);
    const caption={separacao:"Separado",retirada:"Retirado",devolucao:"Devolvido",avaria:"Avaria"}[type];
    return `<input class="pc-quantidade-editavel" type="number" min="0" max="${E(r.quantidade)}" step="1" required value="${E(value)}" data-logistica="${type}" data-reserva="${E(r.id)}" data-anterior="${E(value)}" aria-label="${caption} · ${E(item(r.item_id)?.nome)}" title="Edite e pressione Enter ou saia do campo para salvar">`;
  }
  function reserveActions(p,i) {
    const r=reservation(p,i); if(!r.id) return "";
    return `<div class="pc-op-acoes">${can("operacao")&&!r.cancelada?bt("Confirmar quantidade","parcial",r.id)+bt("Sugerir substituição","substituicao",r.id)+bt("Registrar retirada","retirada",r.id)+bt("Registrar devolução","devolucao",r.id):""}${bt("Conversa","conversa-reserva",r.id)}</div>`;
  }
  function reserveStatus(p,i) {
    const r=reservation(p,i);
    return `${r.situacao==="parcial"?`<span class="pc-selo amarelo">${E(r.quantidade_confirmada)} de ${E(r.quantidade)} confirmados</span>`:""}${r.situacao==="aguardando"&&r.prazo_confirmacao?`<small>Responder até ${E(stamp(r.prazo_confirmacao))}</small>`:""}${r.custo_acordado!=null?`<small>Valor acordado: ${money(r.custo_acordado)}</small>`:""}`;
  }
  function alerts() {
    const list=records().filter((r)=>["alteracao","cancelamento"].includes(r.tipo)&&r.situacao==="nova");
    return `<div class="pc-op-ferramentas">${bt("Exportar reservas","exportar-reservas")}${bt("Imprimir relação","imprimir-reservas")}</div>` + list.map((a)=>`<div class="pc-op-aviso"><span><b>${E(label[a.tipo])}</b> · ${E(res(a.reserva_id)?.referencia)} · ${E(item(a.item_id)?.nome)}${a.tipo==="alteracao"?`<small>Antes: ${date(a.dados.antes?.evento)} · ${E(a.dados.antes?.quantidade)} un. Agora: ${date(a.dados.depois?.evento)} · ${E(a.dados.depois?.quantidade)} un.</small>`:""}</span>${bt("Marcar como visto","visto",a.id)}</div>`).join("");
  }
  function cards(list) {
    return list.map((r)=>`<article class="pc-op-registro"><header><b>${E(label[r.tipo] || r.tipo)}${r.item_id?" · "+E(item(r.item_id)?.nome || "Item"):""}</b><span class="pc-selo ${r.situacao==="recusada"?"vermelho":"azul"}">${E(states[r.situacao] || r.situacao)}</span></header>
      ${r.reserva_id?`<small>${E(res(r.reserva_id)?.referencia)}</small>`:""}<p>${E(r.dados.descricao || "")}</p>
      ${r.dados.quantidade!=null?`<p>Quantidade: ${E(r.dados.quantidade)}${r.dados.retornada?` · retornaram ${E(r.dados.retornada)}`:""}</p>`:""}${r.dados.previsao?`<p>Retorno previsto: ${date(r.dados.previsao)}</p>`:""}
      ${r.tipo==="fechamento"?`<p>${date(r.dados.inicio)} a ${date(r.dados.fim)} · <b>${money(r.dados.total)}</b></p>`:""}
      ${r.dados.arquivo_path?`<p><a href="#" data-arquivo="${E(r.dados.arquivo_path)}">${E(r.dados.arquivo_nome || "Documento")}</a></p>`:""}
      ${photos(r.dados.fotos)}${r.resposta?`<p class="pc-op-resposta">${E(r.respondido_por || "Equipe")}: ${E(r.resposta)}</p>`:""}
      <footer><small>${E(r.autor)} · ${E(stamp(r.criado_em))}</small>${bt("Conversa","conversa",r.id)}</footer></article>`).join("") || `<p class="pc-vazio">Nenhum registro ainda.</p>`;
  }
  function render(aba) {
    if(aba==="operacao") {
      const choices=[["disponibilidade","Disponibilidade","estoque"],["ocorrencias","Ocorrências","operacao"],["solicitacoes","Solicitações",null],["comunicacao","Comunicação",null],["acessos","Acessos","administrador"]].filter(([, ,area])=>!area || can(area));
      if(!choices.some(([key])=>key===operationTab))operationTab=choices[0][0];
      return `<nav class="pc-meses" aria-label="Operação do parceiro">${choices.map(([key,title])=>`<button type="button" data-op="operacao-aba" data-id="${key}" aria-pressed="${key===operationTab}">${title}</button>`).join("")}</nav>`+render(operationTab);
    }
    if(aba==="disponibilidade") return `<form id="pcDisponibilidade" class="pc-op-filtros"><label>De<input name="inicio" type="date" value="${C.hoje()}" required></label><label>Até<input name="fim" type="date" value="${C.hoje()}" required></label><button class="pc-btn" type="submit">Consultar</button>${can("estoque")?bt("Bloquear por outro compromisso","bloqueio"):""}</form><div id="pcDisponibilidadeResultado"><p class="pc-ajuda">Selecione o período para consultar as reservas e bloqueios.</p></div><h3>Bloqueios externos</h3>`+table(["Item","Período","Quantidade","Motivo","Situação",""],records().filter((r)=>r.tipo==="bloqueio").map((r)=>`<tr><td>${E(item(r.item_id)?.nome)}</td><td>${date(r.dados.inicio)} a ${date(r.dados.fim)}</td><td>${E(r.dados.quantidade)}</td><td>${E(r.dados.descricao)}</td><td>${E(states[r.situacao])}</td><td>${r.situacao==="ativo"?bt("Encerrar bloqueio","encerrar",r.id):""}</td></tr>`).join(""));
    if(aba==="ocorrencias") return `<div class="pc-op-ferramentas">${bt("+ Registrar ocorrência","ocorrencia")}</div>`+cards(records().filter((r)=>r.tipo==="ocorrencia"));
    if(aba==="solicitacoes") return `<div class="pc-op-ferramentas">${can("estoque")?bt("Solicitar alteração ou novo item","catalogo"):""}</div>`+cards(records().filter((r)=>["catalogo","substituicao"].includes(r.tipo)));
    if(aba==="comunicacao") return `<div class="pc-op-ferramentas">${bt("Nova mensagem à equipe","mensagem")}</div>`+cards(records().filter((r)=>r.tipo==="mensagem"||r.resposta));
    if(aba==="acessos") return `<div class="pc-op-ferramentas">${bt("+ Novo acesso","usuario")}</div>`+table(["Nome","Login","Perfil","Situação",""],(C.S.d.usuarios_portal || []).map((u)=>`<tr><td>${E(u.nome)}</td><td>${E(u.login)}</td><td>${E(u.perfil)}</td><td>${u.ativo?"Ativo":"Desativado"}</td><td>${bt(u.ativo?"Desativar":"Reativar","usuario-ativo",u.id,`data-ativo="${!u.ativo}"`)}</td></tr>`).join(""));
    return null;
  }
  function financial() {
    return `<div class="pc-op-ferramentas">${bt("Solicitar fechamento","fechamento")}${bt("Exportar itens","exportar-fechamentos")}${bt("Imprimir conferência","imprimir-fechamentos")}</div>`;
  }
  function financialHistory() {
    return `<h3 class="pc-op-secao">Solicitações e conferências</h3>`+cards(records().filter((r)=>["fechamento","divergencia"].includes(r.tipo)))+
      `<h3 class="pc-op-secao">Fechamentos do financeiro</h3>`+table(["Referência","Período","Situação","Total","Em aberto","Parcelas"],(C.S.d.fechamentos_portal || []).map((f)=>`<tr><td>${E(f.referencia)}</td><td>${date(f.inicio)} a ${date(f.fim)}</td><td>${f.status!=="unificado"?"Em conferência":Number(f.total)>0&&Number(f.aberto)<=0?"Pago":Number(f.aberto)<Number(f.total)?"Pago parcialmente":"Pagamento programado"}</td><td>${f.status==="unificado"?money(f.total):"Em conferência"}</td><td>${f.status==="unificado"?money(f.aberto):"—"}</td><td>${(f.parcelas || []).map((p)=>`${E(p.numero)} · ${date(p.vencimento)} · ${money(p.valor)}`).join("<br>") || "A definir"}</td></tr>`).join(""));
  }
  function maintenanceHistory() { return `<h3 class="pc-op-secao">Previsões de retorno</h3>`+cards(records().filter((r)=>r.tipo==="manutencao")); }
  function paymentHistory() { return `<h3 class="pc-op-secao">Comprovantes</h3>`+cards(records().filter((r)=>r.tipo==="comprovante")); }
  function stockTools() {
    const move=(caption,type)=>`<button type="button" class="pc-btn pc-claro pc-mini" data-mov="${type}"${C.S.d.itens?.length?"":" disabled"}>${caption}</button>`;
    return `<div class="pc-op-ferramentas pc-estoque-ferramentas">${can("estoque") ? move("Entrada","entrada")+move("Baixa","baixa")+bt("Solicitar alteração de cadastro","catalogo")+bt("Manutenção","manutencao-escolher") : ""}</div>`;
  }
  async function history(id,maintenance=false,offset=0,automatic=false) {
    if(!maintenance) {
      const panel=document.getElementById("pcHistoricoLateral");if(!panel)return;
      const request=++historyRequest;
      const tabHadFocus=panel.contains(document.activeElement)&&document.activeElement.getAttribute("role")==="tab";
      historyItem=id;
      panel.dataset.item=id;panel.hidden=false;panel.closest(".pc-estoque-layout").classList.add("pc-historico-aberto");
      document.querySelectorAll(".pc-estoque-lista [data-historico-item]").forEach(row=>row.classList.toggle("pc-item-selecionado",row.dataset.historicoItem===id));
      const tabs=[["todos","Todos"],["entradas","Entradas"],["saidas","Saídas"],["manutencao","Manutenção"],["avarias","Avarias"],["cadastro","Cadastro"]];
      const header=`<div class="pc-historico-abas" role="tablist" aria-label="Tipos de histórico">${tabs.map(([key,title])=>`<button type="button" role="tab" id="pcHistoricoAba-${key}" data-op="historico-aba" data-id="${key}" aria-controls="pcHistoricoAbaConteudo" aria-selected="${key===historyTab}" tabindex="${key===historyTab?0:-1}">${title}</button>`).join("")}</div>`;
      panel.innerHTML=header+`<p role="status">Carregando histórico…</p>`;
      if(!automatic&&matchMedia("(max-width:1100px)").matches)panel.scrollIntoView({block:"nearest"});
      let d;
      try{d=await C.rpc("parceiro_historico_completo",{p_token:C.S.token,p_item:id,p_offset:offset,p_grupo:historyTab});}
      catch(err){if(request===historyRequest&&panel.isConnected)panel.innerHTML=header+`<p role="alert">${E(err.message)}</p>`;return;}
      if(request!==historyRequest || !panel.isConnected)return;
      const names={entrada:"Entrada",baixa:"Baixa",manutencao:"Manutenção",volta:"Retorno da manutenção",avaria:"Avaria",avaria_quantidade:"Avaria",catalogo:"Alteração de cadastro",substituicao:"Substituição",ocorrencia:"Ocorrência"};
      const rows=d.registros.map(m=>`<tr><td>${E(stamp(m.criado_em))}</td><td>${E(names[m.tipo] || m.tipo)}</td><td class="num">${E(m.quantidade ?? "—")}</td><td>${E(m.motivo || "—")}${m.resposta?`<small>Resposta: ${E(m.resposta)}</small>`:""}${m.fotos?.length?photos(m.fotos):""}</td><td>${E(({aguardando:"Aguardando análise",aceita:"Aceita",contestada:"Contestada",...states})[m.situacao] || m.situacao || "—")}</td><td>${E(m.por_nome || "—")}</td></tr>`).join("") || `<tr><td colspan="6">Nenhum registro deste item.</td></tr>`;
      const historyTable=table(["Data e hora","Tipo","Quantidade","Descrição","Situação","Responsável"],rows).replace('class="pc-planilha"','class="pc-planilha pc-historico-tabela" aria-label="Registros do item"');
      panel.innerHTML=header+`<div role="tabpanel" id="pcHistoricoAbaConteudo" aria-labelledby="pcHistoricoAba-${historyTab}" tabindex="0">`+historyTable+`<div class="pc-op-ferramentas">${offset?bt("Anterior","historico",id,`data-offset="${Math.max(0,offset-50)}"`):""}${offset+50<d.total?bt("Próximo","historico",id,`data-offset="${offset+50}"`):""}</div></div>`;
      C.assinarFotos(panel);if(!automatic || (tabHadFocus&&document.activeElement===document.body))panel.querySelector('[role="tab"][aria-selected="true"]').focus({preventScroll:true});return;
    }
    const d=await C.rpc("parceiro_historico_item",{p_token:C.S.token,p_item:id,p_manutencao:maintenance,p_offset:offset});
    C.modal(`Histórico · ${item(id)?.nome || "Item"}`,table(["Quando","Movimento","Quantidade","Motivo","Quem"],d.registros.map((m)=>`<tr><td>${stamp(m.criado_em)}</td><td>${E({entrada:"Entrada",baixa:"Baixa",manutencao:"Manutenção",volta:"Retorno"}[m.tipo])}</td><td>${E(m.quantidade)}</td><td>${E(m.motivo)}</td><td>${E(m.por_nome)}</td></tr>`).join(""))+`<div class="pc-op-ferramentas"><span>${offset+1}–${Math.min(offset+50,d.total)} de ${d.total}</span>${offset?bt("Anterior","historico",id,`data-offset="${Math.max(0,offset-50)}" data-manutencao="${maintenance}"`):""}${offset+50<d.total?bt("Próximo","historico",id,`data-offset="${offset+50}" data-manutencao="${maintenance}"`):""}</div>`,[["Fechar","pc-claro",C.fecharModal]]);
  }
  function thread(id,reserva=false) {
    const parent=records().find((r)=>r.id===id);
    const list=records().filter((r)=>reserva?r.reserva_id===id:r.id===id||r.parent_id===id);
    C.modal("Conversa e registros",`<div class="pc-op-thread">${cards(list)}</div>${textField("descricao","Mensagem à equipe")}`,
      [["Fechar","pc-claro",C.fecharModal],["Enviar","",async(f)=>{await send("mensagem",{descricao:f.descricao.value,...(reserva?{reserva_id:id}:{parent_id:id,reserva_id:parent?.reserva_id})});C.fecharModal();await C.carregar();}]],()=>C.assinarFotos(document.getElementById("pcModalCorpo")));
  }
  async function action(name,id,b) {
    if(name==="historico-aba"){historyTab=id;const panel=document.getElementById("pcHistoricoLateral");if(panel?.dataset.item)await history(panel.dataset.item,false,0,true);return;}
    if(name==="manutencao-escolher") {
      C.modal("Manutenção",`<div class="pc-manutencao-opcoes">${bt("Colocar em manutenção","manutencao-entrada")}${bt("Retirar da manutenção","manutencao-saida")}</div>`,[["Cancelar","pc-claro",C.fecharModal]]);return;
    }
    if(name==="manutencao-entrada") {
      C.fecharModal();
      C.modal("Item para manutenção",`<label>Item<select name="item" required>${selItems()}</select></label>`,[["Cancelar","pc-claro",C.fecharModal],["Continuar","",async(f)=>{const selected=f.item.value;C.fecharModal();await action("manutencao",selected);}]]);return;
    }
    if(name==="manutencao-saida") {
      C.fecharModal();
      const list=(C.S.d.itens || []).filter(i=>Number(i.manutencao)>0);
      if(!list.length){C.modal("Retirar da manutenção","<p>Nenhum item em manutenção.</p>",[["Fechar","pc-claro",C.fecharModal]]);return;}
      C.modal("Retirar da manutenção",`<p>Selecione os itens e a quantidade que está retornando.</p><div class="pc-retorno-lista">${list.map(i=>`<div class="pc-retorno-item" data-retorno-item="${E(i.id)}"><label><input type="checkbox" data-retorno-selecionar><span><b>${E(i.nome)}</b><small>${E(i.manutencao)} em manutenção</small></span></label><label>Quantidade<input type="number" data-retorno-quantidade min="1" max="${E(i.manutencao)}" step="1" value="${E(i.manutencao)}" required disabled aria-label="Quantidade de retorno de ${E(i.nome)}"></label></div>`).join("")}</div>${textField("motivo","Observação (opcional)",false)}`,[["Cancelar","pc-claro",C.fecharModal],["Retirar selecionados","",async(f)=>{
        const rows=[...f.querySelectorAll('[data-retorno-item]')].filter(row=>row.querySelector('[data-retorno-selecionar]').checked);
        if(!rows.length)throw new Error("Selecione pelo menos um item.");
        for(const row of rows){
          const quantity=row.querySelector('[data-retorno-quantidade]'),check=row.querySelector('[data-retorno-selecionar]');
          await C.rpc("parceiro_manutencao_retornar",{p_token:C.S.token,p_item:row.dataset.retornoItem,p_quantidade:Number(quantity.value),p_motivo:f.motivo.value});
          check.checked=false;check.disabled=true;quantity.disabled=true;
        }
        C.fecharModal();await C.carregar();
      }]],f=>f.querySelectorAll('[data-retorno-selecionar]').forEach(check=>check.addEventListener("change",()=>{check.closest('[data-retorno-item]').querySelector('[data-retorno-quantidade]').disabled=!check.checked;})));return;
    }
    if(name==="separacao") {
      const r=res(id);
      dialog("Registrar separação",`<p>${E(item(r.item_id)?.nome)}</p><label>Quantidade separada<input name="quantidade" type="number" min="0" max="${E(r.quantidade)}" step="1" value="${E(r.quantidade_separada || 0)}" required></label>`,async(f)=>C.rpc("parceiro_reserva_separar",{p_token:C.S.token,p_reserva:id,p_quantidade:Number(f.quantidade.value)}),"Salvar");return;
    }
    if(name==="operacao-aba"){operationTab=id;C.pintar();return;}
    if(name==="visto"||name==="encerrar") {await send(name,{parent_id:id});await C.carregar();return;}
    if(name==="conversa"||name==="conversa-reserva") {thread(id,name.endsWith("reserva"));return;}
    if(name==="historico") {await history(id,b.dataset.manutencao==="true",Number(b.dataset.offset));return;}
    if(name.startsWith("exportar-")||name.startsWith("imprimir-")) {exportData(name.split("-").slice(1).join("-"),name.startsWith("imprimir"));return;}
    if(name==="parcial") {
      const r=res(id); dialog(`Confirmar quantidade · ${r.referencia}`,`<p>${E(item(r.item_id)?.nome)} · solicitados ${E(r.quantidade)}</p><label>Quantidade disponível<input name="quantidade" type="number" min="0" max="${r.quantidade}" value="${r.quantidade_confirmada ?? r.quantidade}" required></label>${textField("motivo","Motivo da diferença (se houver)",false)}`,async(f)=>C.rpc("parceiro_reserva_quantidade",{p_token:C.S.token,p_reserva:id,p_quantidade:Number(f.quantidade.value),p_motivo:f.motivo.value}),"Confirmar");return;
    }
    if(name==="substituicao") {dialog("Sugerir substituição",`<label>Peça alternativa<select name="item">${selItems()}</select></label><label>Quantidade<input name="quantidade" type="number" min="1" required></label><label>Seu valor unitário<input name="valor" type="number" min="0" step="0.01" required></label>${textField()}`,async(f)=>send(name,{reserva_id:id,substituto_id:f.item.value,quantidade:Number(f.quantidade.value),valor:Number(f.valor.value),descricao:f.descricao.value}));return;}
    if(name==="retirada"||name==="devolucao") {
      dialog(name==="retirada"?"Registrar retirada":"Registrar devolução",`<p>${E(res(id)?.referencia)} · ${E(item(res(id)?.item_id)?.nome)}</p><label>Quantidade<input name="quantidade" type="number" min="1" required></label>${textField("descricao","Observação",false)}${imageField}`,async(f)=>send(name,{reserva_id:id,quantidade:Number(f.quantidade.value),descricao:f.descricao.value,fotos:await files(f)}));return;
    }
    if(name==="bloqueio") {dialog("Bloquear peças por outro compromisso",`<label>Item<select name="item">${selItems()}</select></label><div class="pc-duas"><label>Início<input name="inicio" type="date" required></label><label>Fim<input name="fim" type="date" required></label></div><label>Quantidade<input name="quantidade" type="number" min="1" required></label>${textField("descricao","Motivo")}`,async(f)=>send(name,{item_id:f.item.value,inicio:f.inicio.value,fim:f.fim.value,quantidade:Number(f.quantidade.value),descricao:f.descricao.value}));return;}
    if(name==="ocorrencia") {dialog("Registrar ocorrência",`<label>Reserva<select name="reserva"><option value="">Sem reserva</option>${selRes(id)}</select></label><label>Item<select name="item">${selItems()}</select></label><label>Tipo<select name="categoria"><option value="falta">Falta</option><option value="troca">Troca</option><option value="atraso">Atraso</option><option value="avaria">Avaria</option></select></label><label>Quantidade<input name="quantidade" type="number" min="1" value="1" required></label>${textField("descricao","O que aconteceu")}${imageField}`,async(f)=>send(name,{reserva_id:f.reserva.value || null,item_id:f.item.value,categoria:f.categoria.value,quantidade:Number(f.quantidade.value),descricao:f.descricao.value,fotos:await files(f)}));return;}
    if(name==="manutencao") {dialog("Colocar em manutenção",`<p>${E(item(id)?.nome)}</p><label>Quantidade<input name="quantidade" type="number" min="1" max="${item(id)?.disponivel}" required></label><label>Previsão de retorno<input name="previsao" type="date" min="${C.hoje()}" required></label>${textField("descricao","Problema ou motivo")}${imageField}`,async(f)=>send(name,{item_id:id,quantidade:Number(f.quantidade.value),previsao:f.previsao.value,descricao:f.descricao.value,fotos:await files(f)}),"Salvar");return;}
    if(name==="catalogo") {dialog("Solicitar alteração de cadastro",`<label>Item<select name="item"><option value="">Solicitar novo item</option>${selItems(id)}</select></label><label>Nome do item<input name="nome" maxlength="180" required></label><div class="pc-duas"><label>Seu valor unitário<input name="valor" type="number" min="0" step="0.01"></label><label>Largura (m)<input name="largura" type="number" min="0" step="0.01"></label><label>Altura (m)<input name="altura" type="number" min="0" step="0.01"></label><label>Profundidade (m)<input name="profundidade" type="number" min="0" step="0.01"></label></div>${textField("descricao","O que deve mudar")}${imageField}`,async(f)=>send(name,{item_id:f.item.value || null,nome:f.nome.value,valor:f.valor.value,largura:f.largura.value,altura:f.altura.value,profundidade:f.profundidade.value,descricao:f.descricao.value,fotos:await files(f)}));return;}
    if(name==="mensagem") {dialog("Mensagem à equipe",textField(),async(f)=>send(name,{descricao:f.descricao.value}));return;}
    if(name==="divergencia") {const nome=b.dataset.itemNome || "Item";dialog("Questionar valor · "+nome,textField("descricao","Descreva a quantidade ou valor a corrigir"),async(f)=>send(name,{titulo_id:id,descricao:nome+": "+f.descricao.value}));return;}
    if(name==="fechamento") {
      dialog("Solicitar fechamento",`<div class="pc-duas"><label>Início do período<input name="inicio" type="date" required></label><label>Fim do período<input name="fim" type="date" required></label></div><div data-previa-fechamento></div><label>Nota fiscal ou boleto (opcional)<input name="arquivo" type="file" accept="application/pdf,image/*"></label>${textField("descricao","Observação",false)}`,async(f)=>{
        const a=f.arquivo.files?.[0]; if(a&&(!["application/pdf"].includes(a.type)&&!a.type.startsWith("image/")||a.size>20*1024*1024)) throw new Error("Envie PDF ou imagem de até 20 MB.");
        const path=a?await C.subir(a,"cobrancas"):null;
        await send(name,{inicio:f.inicio.value,fim:f.fim.value,descricao:f.descricao.value,arquivo_path:path,arquivo_nome:a?.name});
      },"Enviar para conferência",(f)=>{
        f.inicio.value=C.hoje().slice(0,7)+"-01";
        const now=new Date(C.hoje()+"T12:00:00"),end=new Date(now.getFullYear(),now.getMonth()+1,0);
        f.fim.value=`${end.getFullYear()}-${String(end.getMonth()+1).padStart(2,"0")}-${String(end.getDate()).padStart(2,"0")}`;
        const preview=()=>{
          const list=(C.S.d.pagamentos || []).filter((g)=>g.aguardando_fechamento&&g.competencia>=f.inicio.value&&g.competencia<=f.fim.value);
          f.querySelector('[data-previa-fechamento]').innerHTML=table(["Item","Quantidade","Valor unitário","Total"],list.flatMap((g)=>(g.itens_fechamento || []).map((i)=>`<tr><td>${E(i.nome)}</td><td>${E(i.quantidade)}</td><td>${money(i.custo)}</td><td>${money(i.total)}</td></tr>`)).join(""))+`<p><b>Total do período: ${money(list.reduce((n,g)=>n+Number(g.valor),0))}</b></p>`;
        };f.inicio.addEventListener('change',preview);f.fim.addEventListener('change',preview);preview();
      });return;
    }
    if(name==="usuario") {dialog("Novo acesso da empresa",`<label>Nome<input name="nome" minlength="2" required autocomplete="off"></label><label>Login<input name="login" minlength="3" required autocomplete="off"></label><label>Senha<input name="senha" type="password" minlength="10" required autocomplete="new-password"></label><label>Perfil<select name="perfil"><option value="operacao">Reservas e logística</option><option value="estoque">Estoque e manutenção</option><option value="financeiro">Financeiro</option></select></label>`,async(f)=>C.rpc("parceiro_portal_usuario",{p_token:C.S.token,p_dados:{nome:f.nome.value,login:f.login.value,senha:f.senha.value,perfil:f.perfil.value}}),"Criar acesso");return;}
    if(name==="usuario-ativo") {await C.rpc("parceiro_portal_usuario",{p_token:C.S.token,p_dados:{id,ativo:b.dataset.ativo==="true"}});await C.carregar();}
    if(name==="pagamento-detalhe") {
      const list=await C.rpc("parceiro_pagamento_detalhe",{p_token:C.S.token,p_titulo:id});
      C.modal("Pagamentos registrados",table(["Data","Valor","Forma"],list.map((p)=>`<tr><td>${date(p.data)}</td><td>${money(p.valor)}</td><td>${E(p.forma || "—")}</td></tr>`).join("")),[["Fechar","pc-claro",C.fecharModal]]);
    }
  }
  function exportData(kind,print) {
    let headers,rows;
    if(kind==="fechamentos") {
      headers=["Item","Evento","Vencimento","Quantidade","Valor unitário","Total"];
      rows=(C.S.d.pagamentos || []).filter((g)=>g.aguardando_fechamento).flatMap((g)=>(g.itens_fechamento || []).map((i)=>[i.nome,date(i.evento),date(g.vencimento),i.quantidade,money(i.custo),money(i.total)]));
    } else {
      headers=["Item","Pedido","Quantidade","Retirada prevista","Devolução prevista","Separado","Retirado","Devolvido","Pendente","Avaria","Situação"];
      rows=(C.S.d.pedidos || []).flatMap((p)=>(p.itens || []).map((i)=>{
        const r=reservation(p,i),m=logistics(r.id);
        return r.cancelada?null:[i.nome,p.numero,i.quantidade,date(p.entrega),date(p.coleta),r.quantidade_separada || 0,m.retirado,m.devolvido,m.pendente,r.quantidade_avariada || 0,states[r.situacao] || r.situacao];
      })).filter(Boolean);
    }
    if(print) {
      const w=window.open("","_blank"); if(!w) throw new Error("Permita abrir a janela de impressão.");
      w.document.write(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Conferência ${E(C.S.d.parceiro.nome)}</title><style>body{font:14px Arial;padding:20px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #aaa;padding:8px;text-align:left}</style><h1>${E(C.S.d.parceiro.nome)} · ${E(kind)}</h1>${table(headers,rows.map((r)=>`<tr>${r.map((c)=>`<td>${E(c)}</td>`).join("")}</tr>`).join(""))}</html>`);w.document.close();w.print();return;
    }
    const safe=(v)=>{let s=String(v??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
    const blob=new Blob(["\uFEFF"+[headers,...rows].map((r)=>r.map(safe).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"});
    const a=document.createElement("a"),url=URL.createObjectURL(blob);a.href=url;a.download=`vimoso-${kind}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  document.addEventListener("submit",async(e)=>{
    if(e.target.id!=="pcDisponibilidade") return;
    e.preventDefault();const f=e.target,b=f.querySelector('[type="submit"]');b.disabled=true;
    try {const data=await C.rpc("parceiro_disponibilidade",{p_token:C.S.token,p_inicio:f.inicio.value,p_fim:f.fim.value});document.getElementById("pcDisponibilidadeResultado").innerHTML=table(["Item","Total","Em manutenção","Maior compromisso no período","Livre no período"],data.map((i)=>`<tr><td>${E(i.nome)}</td><td>${i.total}</td><td>${i.manutencao}</td><td>${i.comprometido}</td><td><b>${i.livre}</b></td></tr>`).join(""));}
    catch(err){alert(err.message);}finally{b.disabled=false;}
  });
  window.CentralParceiroOperacao={init,decorate,render,reservation,logistics,logisticsField,reserveActions,reserveStatus,alerts,financial,financialHistory,maintenanceHistory,paymentHistory,stockTools,openStockHistory,history,action,can};
})();
