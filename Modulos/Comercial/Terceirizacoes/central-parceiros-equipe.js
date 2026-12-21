/* Central do parceiro, lado da equipe (19/12/2026). Dentro de Comercial › Sublocações, ao escolher uma empresa:
   abas Itens · Reservas · Estoque · Avarias · Cobranças. Lê sublocacao_central / sublocacao_pendencias e decide avarias e
   cobranças (sublocacao_avaria_decidir / sublocacao_cobranca_decidir). O parceiro usa parceiro.html. */
(function () {
  "use strict";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const dataCurta = (v) => (v ? new Date(String(v).slice(0, 10) + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }) : "—");
  const quando = (v) => (v ? new Date(v).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
  const num = (v) => { const t = String(v ?? "").trim(); if (!t) return 0; return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t) || 0; };
  const link = () => new URL("parceiro.html", location.href).href;
  const SITU_PED = { orcamento: "Orçamento", pre_reserva: "Pré-reserva", aprovado: "Reservado", enviado: "Reservado", finalizado: "Reservado", cancelado: "Cancelado" };
  const urls = {};

  async function rpc(sb, nome, args) { const { data, error } = await sb.rpc(nome, args); if (error) throw new Error(error.message); return data; }
  async function pendencias(sb, emp) { try { return (await rpc(sb, "sublocacao_pendencias", { p_empresa: emp })) || {}; } catch (_) { return {}; } }
  const atencao = (p) => p ? (Number(p.recusadas) || 0) + (Number(p.faltas) || 0) + (Number(p.avarias) || 0) + (Number(p.cobrancas) || 0) + (Number(p.operacao) || 0) : 0;
  function bolinha(p) { const n = atencao(p); return n ? `<b class="tz-bolinha" title="Precisa da sua atenção">${n}</b>` : ""; }

  function abas(nav, p, sub, acesso, emp) {
    if (!nav) return;
    nav.hidden = !emp;
    if (!emp) { if (acesso) acesso.hidden = true; return; }
    const n = { reservas: (Number(p?.recusadas) || 0) + (Number(p?.faltas) || 0), avarias: Number(p?.avarias) || 0, cobrancas: Number(p?.cobrancas) || 0, operacao: Number(p?.operacao) || 0 };
    nav.innerHTML = [["itens", "Itens"], ["reservas", "Reservas"], ["estoque", "Estoque"], ["avarias", "Avarias"], ["cobrancas", "Cobranças"], ["operacao", "Central · solicitações"]]
      .map(([k, t]) => `<button type="button" data-sub="${k}" aria-pressed="${sub === k}">${t}${n[k] ? `<b>${n[k]}</b>` : ""}${k === "reservas" && Number(p?.aguardando) ? `<small>${Number(p.aguardando)} aguardando o parceiro</small>` : ""}</button>`).join("");
    if (acesso) { acesso.hidden = false; acesso.innerHTML = `Central do parceiro: <a href="${esc(link())}" target="_blank" rel="noopener">${esc(link())}</a> · o login e a senha ficam no Cadastro de Fornecedores`; }
  }

  async function assinar(sb, raiz) {
    const imgs = [...raiz.querySelectorAll("img[data-assinar]")], faltam = [...new Set(imgs.map((i) => i.dataset.assinar).filter((x) => !urls[x]))];
    if (faltam.length) { try { const { data } = await sb.storage.from("parceiros").createSignedUrls(faltam, 3600); (data || []).forEach((d) => { if (d.signedUrl) urls[d.path] = d.signedUrl; }); } catch (_) {} }
    imgs.forEach((i) => { if (urls[i.dataset.assinar]) { i.src = urls[i.dataset.assinar]; i.closest("a")?.setAttribute("href", urls[i.dataset.assinar]); } });
  }

  function htmlReservas(d) {
    const lista = d.reservas || [];
    if (!lista.length) return '<p class="tz-vazio">Nenhuma reserva com itens deste parceiro.</p>';
    const resp = (r) => r.situacao === "confirmado" ? `<span class="cp-selo verde">✓ Confirmado${r.respondido_em ? " em " + esc(quando(r.respondido_em).slice(0, 10)) : ""}</span>`
      : r.situacao === "recusado" ? `<span class="cp-selo vermelho">✕ Não tem</span>${r.motivo ? `<small>${esc(r.motivo)}</small>` : ""}`
      : r.situacao === "parcial" ? `<span class="cp-selo amarelo">${esc(r.quantidade_confirmada)} de ${esc(r.quantidade)} confirmados</span><small>${esc(r.motivo)}</small>`
      : `<span class="cp-selo amarelo">Aguardando o parceiro</span>`;
    return `<table class="tz-tabela cp-tabela"><thead><tr><th>Pedido</th><th>Cliente</th><th>Datas</th><th></th><th>Item</th><th class="num">Qtd.</th><th>Resposta do parceiro</th></tr></thead><tbody>` +
      lista.map((r) => `<tr class="${r.situacao === "recusado" || r.falta ? "cp-alerta" : ""}"><td><a class="cp-num" href="../Pedidos/pedido.html?pedido=${esc(r.pedido_id)}&modo=editar">${esc(r.numero)}</a><small>${esc(SITU_PED[r.situacao_pedido] || r.situacao_pedido || "")}</small></td>
        <td><b>${esc(r.cliente || "—")}</b><small>${esc(r.local || "")}</small></td><td><small>Entrega ${esc(dataCurta(r.entrega))}</small><small>Coleta ${esc(dataCurta(r.coleta))}</small></td>
        <td><span class="tz-foto">${r.foto ? `<img src="${esc(r.foto)}" alt="" loading="lazy">` : ""}</span></td><td><b>${esc(r.nosso_nome)}</b>${r.item && r.item !== r.nosso_nome ? `<small>No parceiro: ${esc(r.item)}</small>` : ""}${r.falta ? `<small class="cp-falta">⚠ Faltam peças: os pedidos do período somam ${esc(r.falta.precisa)} e o parceiro tem ${esc(r.falta.disponivel)} disponíveis</small>` : ""}</td>
        <td class="num">${esc(r.quantidade)}</td><td>${resp(r)}</td></tr>`).join("") + "</tbody></table>";
  }
  function htmlEstoque(d) {
    const lista = d.estoque || [];
    const nome = { manutencao: ["Foi para manutenção", "amarelo"], volta: ["Voltou da manutenção", "verde"], baixa: ["Baixa do estoque", "vermelho"], entrada: ["Entrada no estoque", "azul"] };
    return lista.length ? `<table class="tz-tabela cp-tabela"><thead><tr><th>Quando</th><th>Movimento</th><th>Item</th><th class="num">Qtd.</th><th>Motivo</th><th>Quem</th></tr></thead><tbody>` +
      lista.map((m) => { const [t, c] = nome[m.tipo] || [m.tipo, ""]; return `<tr><td>${esc(quando(m.em))}</td><td><span class="cp-selo ${c}">${t}</span></td><td>${esc(m.item)}</td><td class="num">${esc(m.quantidade)}</td><td>${esc(m.motivo || "—")}</td><td>${esc(m.por || "—")}</td></tr>`; }).join("") + "</tbody></table>"
      : '<p class="tz-vazio">O parceiro ainda não mexeu no estoque pela central.</p>';
  }
  function htmlAvarias(d, pode) {
    const lista = d.avarias || [];
    if (!lista.length) return '<p class="tz-vazio">Nenhuma avaria registrada pelo parceiro.</p>';
    const situ = { aguardando: ["Aguardando nossa análise", "amarelo"], aceita: ["Aceita", "verde"], contestada: ["Contestada", "vermelho"] };
    return lista.map((a) => { const [t, c] = situ[a.situacao] || [a.situacao, ""];
      return `<article class="cp-avaria"><header><div>${a.pedido ? `<a class="cp-num" href="../Pedidos/pedido.html?pedido=${esc(a.pedido_id)}&modo=editar">${esc(a.pedido)}</a>` : ""}<b>${esc(a.quantidade)} × ${esc(a.item)}</b>${a.cliente ? `<small>${esc(a.cliente)}</small>` : ""}</div><span class="cp-selo ${c}">${t}</span></header>
        <p>${esc(a.descricao)}</p><div class="cp-fotos">${(a.fotos || []).map((f) => `<a target="_blank" rel="noopener"><img data-assinar="${esc(f)}" alt=""></a>`).join("")}</div>
        <footer><span>Registrada em ${esc(quando(a.em))} · valor pedido <b>${brl(a.valor)}</b>${a.situacao === "aceita" ? ` · aceito <b>${brl(a.valor_aceito)}</b> (no Contas a pagar)` : ""}</span>${a.respondido_por ? `<span>${esc(a.respondido_por)} · ${esc(quando(a.respondido_em))}</span>` : ""}</footer>
        ${a.resposta ? `<p class="cp-resposta">${esc(a.resposta)}</p>` : ""}
        ${a.situacao === "aguardando" && pode ? `<div class="cp-decidir"><label>Valor a pagar (R$)<input data-valor value="${esc(String(a.valor).replace(".", ","))}" inputmode="decimal"></label><label>Resposta ao parceiro<input data-resposta placeholder="Obrigatória para contestar"></label><button type="button" class="btn primary" data-aceitar="${esc(a.id)}">Aceitar</button><button type="button" class="btn secondary" data-contestar="${esc(a.id)}">Contestar</button></div>` : ""}
      </article>`; }).join("");
  }
  function htmlCobrancas(d, pode) {
    const lista = d.cobrancas || [];
    if (!lista.length) return '<p class="tz-vazio">O parceiro ainda não enviou cobranças pela central.</p>';
    const situ = { enviada: ["Enviada · conferir", "amarelo"], recebida: ["Recebida", "verde"], recusada: ["Recusada", "vermelho"] };
    return `<table class="tz-tabela cp-tabela"><thead><tr><th>Enviada em</th><th>Referência</th><th class="num">Valor</th><th>Arquivo</th><th>Situação</th><th></th></tr></thead><tbody>` +
      lista.map((c) => { const [t, k] = situ[c.situacao] || [c.situacao, ""];
        return `<tr><td>${esc(quando(c.em))}</td><td><b>${esc(c.referencia)}</b>${c.observacao ? `<small>${esc(c.observacao)}</small>` : ""}</td><td class="num">${brl(c.valor)}</td>
          <td>${c.arquivo_path ? `<button type="button" class="tz-link" data-arquivo="${esc(c.arquivo_path)}">${esc(c.arquivo_nome || "Abrir")}</button>` : "—"}</td><td><span class="cp-selo ${k}">${t}</span>${c.resposta ? `<small>${esc(c.resposta)}</small>` : ""}</td>
          <td>${c.situacao === "enviada" && pode ? `<button type="button" class="tz-link" data-cob="${esc(c.id)}" data-v="recebida">Marcar como recebida</button><button type="button" class="tz-link" data-cob="${esc(c.id)}" data-v="recusada">Recusar</button>` : ""}</td></tr>`; }).join("") +
      "</tbody></table><p class=\"tz-ajuda\">A conferência do valor continua em Financeiro › Fechamentos de parceiros.</p>";
  }

  async function pintar(o) {
    const { sb, emp, fornecedor, sub, alvo, pode } = o;
    alvo.innerHTML = '<p class="tz-vazio">Carregando…</p>';
    if (sub === "operacao") return pintarOperacao(o);
    let d;
    try { d = await rpc(sb, "sublocacao_central", { p_empresa: emp, p_fornecedor: fornecedor }); }
    catch (e) { alvo.innerHTML = `<p class="tz-vazio">Não foi possível carregar: ${esc(e.message)}</p>`; return; }
    const acesso = d.acesso || {};
    const aviso = !acesso.login ? `<p class="cp-aviso">Este parceiro ainda não tem login. Crie em <a href="../../Estoque/CadastroFornecedores/fornecedores.html">Cadastro de Fornecedores</a> (Login, Senha e Acesso liberado).</p>`
      : `<p class="cp-info">Login do parceiro: <b>${esc(acesso.login)}</b> · ${acesso.ativo ? "acesso liberado" : "acesso bloqueado"}${acesso.ultimo_acesso ? " · último acesso " + esc(quando(acesso.ultimo_acesso)) : " · ainda não entrou"}</p>`;
    alvo.innerHTML = aviso + ({ reservas: htmlReservas, estoque: htmlEstoque, avarias: htmlAvarias, cobrancas: htmlCobrancas }[sub] || htmlReservas)(d, pode);
    assinar(sb, alvo);
    alvo.onclick = async (e) => {
      const b = e.target.closest("button"); if (!b) return;
      try {
        if (b.dataset.aceitar || b.dataset.contestar) {
          const art = b.closest(".cp-avaria"), resposta = art.querySelector("[data-resposta]").value, aceitar = !!b.dataset.aceitar;
          if (!aceitar && resposta.trim().length < 5) throw new Error("Explique ao parceiro por que a avaria foi contestada.");
          if (aceitar && !confirm("Aceitar a avaria? O valor entra no Contas a pagar deste parceiro.")) return;
          b.disabled = true;
          await rpc(sb, "sublocacao_avaria_decidir", { p_empresa: emp, p_avaria: b.dataset.aceitar || b.dataset.contestar, p_aceitar: aceitar, p_valor: num(art.querySelector("[data-valor]").value), p_resposta: resposta });
          await o.depois?.();
        } else if (b.dataset.cob) {
          let resposta = null;
          if (b.dataset.v === "recusada") { resposta = prompt("Por que a cobrança foi recusada? (o parceiro vê esta resposta)"); if (!resposta) return; }
          b.disabled = true;
          await rpc(sb, "sublocacao_cobranca_decidir", { p_empresa: emp, p_cobranca: b.dataset.cob, p_situacao: b.dataset.v, p_resposta: resposta });
          await o.depois?.();
        } else if (b.dataset.arquivo) {
          const { data } = await sb.storage.from("parceiros").createSignedUrl(b.dataset.arquivo, 600);
          if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
        }
      } catch (err) { (window.alerta ? window.alerta(err.message, "Sublocações", "erro") : alert(err.message)); b.disabled = false; }
    };
  }

  async function pintarOperacao(o) {
    const {sb, emp, fornecedor, alvo, pode}=o;
    let d;
    try {d=await rpc(sb,"sublocacao_portal_listar",{p_empresa:emp,p_fornecedor:fornecedor});}
    catch(e){alvo.innerHTML=`<p class="tz-vazio">${esc(e.message)}</p>`;return;}
    const nomes={bloqueio:"Bloqueio externo",retirada:"Retirada",devolucao:"Devolução",ocorrencia:"Ocorrência",mensagem:"Mensagem",substituicao:"Substituição sugerida",catalogo:"Cadastro solicitado",manutencao:"Manutenção",fechamento:"Fechamento solicitado",divergencia:"Divergência",alteracao:"Reserva alterada",cancelamento:"Cancelamento",confirmacao:"Confirmação"};
    const itens=new Map((d.itens || []).map(i=>[i.id,i.nome]));
    const reservas=new Map((d.reservas || []).map(r=>[r.id,r]));
    const recebimento=d.pode_financeiro?`<form data-portal-comprovante class="cp-decidir"><label>Pagamento<select name="titulo" required>${(d.pagamentos || []).map(p=>`<option value="${esc(p.id)}">${esc(dataCurta(p.competencia))} · ${brl(p.valor)}</option>`).join('')}</select></label><label>Comprovante<input name="arquivo" type="file" accept="application/pdf,image/*" required></label><button class="btn primary" type="submit">Enviar comprovante ao parceiro</button></form>`:"";
    const prazos=d.pode_comercial?`<details><summary>Prazo para confirmar reservas</summary><form data-portal-prazo class="cp-decidir"><label>Reserva<select name="reserva">${(d.reservas || []).filter(r=>!r.cancelada).map(r=>`<option value="${esc(r.id)}">${esc(r.referencia)} · ${esc(itens.get(r.item_id))}</option>`).join('')}</select></label><label>Responder até<input name="prazo" type="datetime-local" required></label><button class="btn primary" type="submit">Salvar prazo</button></form></details>`:"";
    alvo.innerHTML=`<p class="tz-ajuda">Solicitações da central e conferências compartilhadas. Fechamentos aprovados seguem para a conferência do Financeiro.</p>`+recebimento+prazos+(d.registros || []).map(r=>`<article class="cp-avaria" data-portal-registro="${esc(r.id)}"><header><b>${esc(nomes[r.tipo] || r.tipo)} · ${esc(itens.get(r.item_id) || reservas.get(r.reserva_id)?.referencia || "")}</b><span class="cp-selo">${esc(r.situacao)}</span></header><p>${esc(r.dados.descricao || "")}</p>
      ${r.dados.quantidade!=null?`<p>Quantidade informada: <b>${esc(r.dados.quantidade)}</b></p>`:""}${r.dados.valor!=null?`<p>Valor proposto: ${brl(r.dados.valor)}</p>`:""}${r.dados.nome?`<p>Nome proposto: ${esc(r.dados.nome)}</p>`:""}
      ${r.dados.previsao?`<p>Retorno previsto: ${esc(dataCurta(r.dados.previsao))}</p>`:""}
      ${r.tipo==="fechamento"?`<p>${esc(dataCurta(r.dados.inicio))} a ${esc(dataCurta(r.dados.fim))} · <b>${brl(r.dados.total)}</b></p><ul>${(r.dados.linhas || []).flatMap(l=>(l.itens || []).map(i=>`<li>${esc(i.quantidade)} × ${esc(i.nome)} · ${brl(i.custo)} · total ${brl(i.total)}</li>`)).join("")}</ul>`:""}
      ${r.dados.arquivo_path?`<button type="button" class="tz-link" data-portal-arquivo="${esc(r.dados.arquivo_path)}">${esc(r.dados.arquivo_nome || "Documento")}</button>`:""}
      <div class="cp-fotos">${(r.dados.fotos || []).map(f=>`<a target="_blank" rel="noopener"><img data-assinar="${esc(f)}" alt="Foto anexada"></a>`).join("")}</div>
      <small>${esc(r.autor)} · ${esc(r.lado)} · ${esc(quando(r.criado_em))}</small>${r.resposta?`<p class="cp-resposta">${esc(r.respondido_por)}: ${esc(r.resposta)}</p>`:""}
      ${( ['fechamento','divergencia'].includes(r.tipo)?d.pode_financeiro:d.pode_comercial)&&r.lado==="parceiro"&&!['confirmacao','bloqueio'].includes(r.tipo)?`<div class="cp-decidir"><label>Resposta ao parceiro<input data-portal-resposta maxlength="2000"></label>${['retirada','devolucao'].includes(r.tipo)?`<label>Quantidade conferida<input data-portal-qtd type="number" min="0" value="${esc(r.dados.quantidade)}"></label><button type="button" class="btn primary" data-portal-acao="conferida">Conferir quantidade</button>`:`<button type="button" class="btn secondary" data-portal-acao="respondida">Responder</button>${['enviada','respondida'].includes(r.situacao)&&['fechamento','catalogo','substituicao'].includes(r.tipo)?'<button type="button" class="btn primary" data-portal-acao="aprovada">Aprovar</button><button type="button" class="btn secondary" data-portal-acao="recusada">Recusar</button>':""}`}</div>`:""}</article>`).join("");
    await assinar(sb,alvo);
    alvo.onclick=async(e)=>{
      const b=e.target.closest("button");if(!b)return;
      try{
        if(b.dataset.portalArquivo){const {data,error}=await sb.storage.from('parceiros').createSignedUrl(b.dataset.portalArquivo,600);if(error)throw error;window.open(data.signedUrl,'_blank','noopener');return;}
        if(!b.dataset.portalAcao)return;
        const art=b.closest('[data-portal-registro]');b.disabled=true;
        const resposta=art.querySelector('[data-portal-resposta]').value;if(resposta.trim().length<3)throw new Error('Registre uma resposta ao parceiro.');
        const registro=d.registros.find(r=>r.id===art.dataset.portalRegistro);let foto={};
        if(b.dataset.portalAcao==='aprovada'&&registro.tipo==='catalogo'&&registro.dados.fotos?.length){
          const {data:blob,error:err}=await sb.storage.from('parceiros').download(registro.dados.fotos[0]);if(err)throw err;
          const caminho=`${emp}/terceirizacao/${crypto.randomUUID()}.jpg`;
          const up=await sb.storage.from('itens').upload(caminho,blob,{contentType:blob.type || 'image/jpeg'});if(up.error)throw up.error;
          foto={path:caminho,url:sb.storage.from('itens').getPublicUrl(caminho).data.publicUrl};
        }
        await rpc(sb,'sublocacao_portal_decidir',{p_empresa:emp,p_id:art.dataset.portalRegistro,p_acao:b.dataset.portalAcao,p_resposta:resposta,p_quantidade:art.querySelector('[data-portal-qtd]')?Number(art.querySelector('[data-portal-qtd]').value):null,p_foto:foto});
        await pintarOperacao(o);
      }catch(err){alert(err.message);b.disabled=false;}
    };
    alvo.onsubmit=async(e)=>{
      const f=e.target;if(!f.matches('[data-portal-comprovante],[data-portal-prazo]'))return;e.preventDefault();const b=f.querySelector('[type="submit"]');b.disabled=true;
      try {
        if(f.matches('[data-portal-prazo]')) await rpc(sb,'sublocacao_reserva_prazo',{p_empresa:emp,p_reserva:f.reserva.value,p_prazo:new Date(f.prazo.value).toISOString()});
        else {
          const a=f.arquivo.files?.[0];if(!a||a.size>20*1024*1024||(!a.type.startsWith('image/')&&a.type!=='application/pdf'))throw new Error('Envie PDF ou imagem de até 20 MB.');
          const path=`${emp}/${d.chave}/comprovantes/${crypto.randomUUID()}.${a.type==='application/pdf'?'pdf':(a.name.split('.').pop() || 'jpg').replace(/[^a-z0-9]/gi,'')}`;
          const {error}=await sb.storage.from('parceiros').upload(path,a,{contentType:a.type});if(error)throw error;
          await rpc(sb,'sublocacao_portal_comprovante',{p_empresa:emp,p_fornecedor:fornecedor,p_titulo:f.titulo.value,p_path:path,p_nome:a.name});
        }
        await pintarOperacao(o);
      }catch(err){alert(err.message);b.disabled=false;}
    };
  }

  window.CentralParceirosEquipe = { pendencias, bolinha, abas, pintar };
})();
