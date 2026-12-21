/* Central do parceiro de sublocação (19/12/2026). Página pública: login e senha do Cadastro de Fornecedores.
   Tudo pelas funções do banco parceiro_* com o token da sessão; arquivos no bucket privado "parceiros"
   (pasta <empresa>/<chave do parceiro>/). Nunca mostra o nome do cliente nem os nossos valores. */
(function () {
  "use strict";
  const CHAVE = "central_parceiro_token";
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const dia = (v) => (v ? new Date(String(v).slice(0, 10) + "T12:00:00") : null);
  const dataCurta = (v) => (v ? dia(v).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }) : "—");
  const dataLonga = (v) => (v ? dia(v).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
  const quando = (v) => (v ? new Date(v).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
  const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const num = (v) => { const t = String(v ?? "").trim(); if (!t) return 0; return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t) || 0; };
  const iniciais = (n) => String(n || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  const RESERVA = ["pre_reserva", "aprovado", "enviado", "finalizado"];
  const S = { sb: window.supabaseClient, token: null, d: null, aba: "reservas", mes: null, busca: "", urls: {} };
  const O = window.CentralParceiroOperacao;
  const lerToken = () => { try { return localStorage.getItem(CHAVE); } catch (_) { return null; } };
  const gravarToken = (t) => { try { t ? localStorage.setItem(CHAVE, t) : localStorage.removeItem(CHAVE); } catch (_) {} };

  async function rpc(nome, args) {
    const { data, error } = await S.sb.rpc(nome, args);
    if (error) {
      if (/SESSAO_EXPIRADA/.test(error.message || "")) { gravarToken(null); S.token = null; mostrarLogin(); }
      throw new Error(String(error.message || error).replace(/^SESSAO_EXPIRADA:\s*/, ""));
    }
    return data;
  }
  function mostrarLogin() { window.ParceiroMenu?.close(); $("pcApp").hidden = true; $("pcLogin").hidden = false; setTimeout(() => $("pcUsuario").focus(), 0); }
  async function carregarLogo() {
    try { const { data } = await S.sb.rpc("catalogo_vitrine_login", {}); const url = data?.logo_url || data?.empresa?.logo_url; if (url) { $("pcLogo").src = url; $("pcLogo").hidden = false; } } catch (_) {}
  }

  // ---------- dados ----------
  async function carregar() {
    S.d = await rpc("parceiro_painel", { p_token: S.token });
    $("pcLogin").hidden = true; $("pcApp").hidden = false;
    const p = S.d.parceiro || {};
    $("pcAvatar").innerHTML = esc(iniciais(p.nome)) + (p.foto ? `<img src="${esc(p.foto)}" alt="" onerror="this.remove()">` : "");
    document.title = "Central do parceiro · " + (p.nome || "");
    pintar();
  }
  const pedidos = () => S.d?.pedidos || [];
  const fimDe = (p) => p.coleta || p.evento_fim || p.evento || p.entrega;
  const futuro = (p) => !fimDe(p) || fimDe(p) >= hoje();
  const aguardando = () => pedidos().filter((p) => RESERVA.includes(p.situacao) && futuro(p)).flatMap((p) => (p.itens || []).filter((i) => i.resposta === "aguardando"));

  function pintar() {
    O?.decorate();
    const n = { reservas: aguardando().length, estoque: (S.d.avarias || []).filter((a) => a.situacao === "aguardando").length };
    document.querySelectorAll("[data-n]").forEach((b) => { const v = n[b.dataset.n] || 0; b.textContent = v; b.hidden = !v; });
    document.querySelectorAll("[data-aba]").forEach((b) => { if (b.dataset.aba === S.aba) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    window.ParceiroMenu?.sync(S);
    $("pcBusca").hidden = S.aba !== "reservas";
    $("pcRegistrarAvaria").hidden = S.aba !== "avarias";
    const alvo = $("pcConteudo");
    const extra = O?.render(S.aba);
    if (extra != null) alvo.innerHTML = extra;
    else if (S.aba === "reservas") alvo.innerHTML = (O?.alerts() || "") + htmlReservas();
    else if (S.aba === "estoque") alvo.innerHTML = htmlEstoque();
    else if (S.aba === "manutencao") alvo.innerHTML = htmlEstoque(true);
    else if (S.aba === "avarias") { alvo.innerHTML = htmlAvarias(); assinarFotos(alvo); }
    else if (S.aba === "fechamentos") alvo.innerHTML = htmlFechamentos();
    else if (S.aba === "pagamentos") alvo.innerHTML = htmlPagamentos();
    else alvo.innerHTML = htmlCobrancas();
    assinarFotos(alvo);
    if (S.aba === "estoque") O?.openStockHistory();
  }

  // ---------- reservas ----------
  const SELO = { orcamento: ["Em orçamento · ainda não reservado", "cinza"], pre_reserva: ["Pré-reserva", "amarelo"], aprovado: ["Reservado", "verde"], enviado: ["Reservado", "verde"], finalizado: ["Reservado", "verde"], cancelado: ["Cancelado", "vermelho"] };
  function seloPedido(p) {
    const [t, c] = SELO[p.situacao] || [p.situacao, "cinza"];
    return `<span class="pc-selo ${c}">${esc(t)}${p.situacao === "pre_reserva" && p.pre_reserva_ate ? " até " + esc(dataLonga(p.pre_reserva_ate)) : ""}</span>`;
  }
  function htmlReservas() {
    const dataReserva = (p) => p.entrega || p.evento || p.coleta || "";
    const lista = pedidos().filter((p) => RESERVA.includes(p.situacao))
      .sort((a, b) => String(dataReserva(a)).localeCompare(String(dataReserva(b))) || String(a.numero).localeCompare(String(b.numero), "pt-BR", { numeric: true }));
    const q = (S.busca || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const linhas = lista.flatMap((p) => (p.itens || []).map((i) => ({ p, i })));
    const meses = new Map();
    linhas.forEach(({ p, i }) => {
      const mes = String(dataReserva(p)).slice(0, 7);
      if (!meses.has(mes)) meses.set(mes, []);
      meses.get(mes).push({ p, i });
    });
    if (!meses.size) return `<p class="pc-vazio">Nenhuma reserva com os seus itens.</p>`;
    const chaves = Array.from(meses.keys());
    if (!meses.has(S.mes)) {
      const atual = hoje().slice(0, 7);
      S.mes = chaves.find((mes) => mes >= atual) ?? chaves.filter(Boolean).pop() ?? chaves[0];
    }
    const nomeMes = (mes) => mes ? dia(mes + "-01").toLocaleDateString("pt-BR", { month: "long", year: "numeric" }) : "Sem data";
    const abas = `<nav class="pc-meses" aria-label="Meses das reservas">${chaves.map((mes) => `<button type="button" data-mes="${esc(mes)}" aria-pressed="${mes === S.mes}">${esc(nomeMes(mes))}</button>`).join("")}</nav>`;
    const reservas = meses.get(S.mes).filter(({ p, i }) => !q || [p.numero, i.nome].join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q));
    return abas + (reservas.length ? `<section class="pc-reservas-mes" aria-label="${esc(nomeMes(S.mes))}"><div class="pc-planilha-wrap"><table class="pc-planilha"><thead><tr><th>Item</th><th class="num">Qtd.</th><th>Pedido</th><th>Situação</th><th>Retirada prevista</th><th>Devolução prevista</th><th class="num">Separado</th><th class="num">Retirado</th><th class="num">Devolvido</th><th class="num">Pendente</th><th>Avaria</th></tr></thead><tbody>${reservas.map(({ p, i }) => linhaPlanilha(p, i)).join("")}</tbody></table></div></section>` : `<p class="pc-vazio">Nada encontrado com essa pesquisa neste mês.</p>`);
  }
  const dh = (d, h) => `${esc(dataCurta(d))}${h ? `<small>${esc(h)}</small>` : ""}`;
  function linhaPlanilha(p, i) {
    const reserva = RESERVA.includes(p.situacao) && futuro(p);
    const r = O?.reservation(p, i) || {};
    const movimento = O?.logistics(r.id) || { retirado: 0, devolvido: 0, pendente: 0 };
    return `<tr class="${reserva && i.resposta === "aguardando" ? "aguardando" : ""}${reserva && i.falta ? " falta" : ""}">
      <td><div class="pc-item-identidade"><span class="pc-foto">${i.foto ? `<img src="${esc(i.foto)}" alt="" loading="lazy">` : ""}</span><div><b>${esc(i.nome)}</b>${reserva && i.falta ? `<small class="pc-falta">⚠ Pedidos do período somam ${esc(i.falta.precisa)}; você tem ${esc(i.falta.disponivel)}</small>` : ""}</div></div></td>
      <td class="num pc-qtd-cel">${esc(i.quantidade)}</td>
      <td><span class="pc-num">${esc(p.numero ?? "—")}</span></td><td>${seloPedido(p)}</td>
      <td class="pc-data">${dh(p.entrega, p.hora_entrega)}</td><td class="pc-data">${dh(p.coleta, p.hora_coleta)}</td>
      <td class="num">${O?.logisticsField(r,"separacao",r.quantidade_separada || 0) ?? esc(r.quantidade_separada || 0)}</td>
      <td class="num">${O?.logisticsField(r,"retirada",movimento.retirado) ?? movimento.retirado}</td><td class="num">${O?.logisticsField(r,"devolucao",movimento.devolvido) ?? movimento.devolvido}</td><td class="num" data-pendente="${esc(r.id)}">${movimento.pendente}</td>
      <td class="num">${O?.logisticsField(r,"avaria",r.quantidade_avariada || 0) ?? esc(r.quantidade_avariada || 0)}</td></tr>`;
  }
  function acaoItem(p, i, reserva) {
    if (p.situacao === "orcamento") return `<span class="pc-nota">Só orçamento</span>`;
    if (p.situacao === "cancelado") return `<span class="pc-nota">Cancelado: pode liberar</span>`;
    if (!reserva) return i.resposta === "confirmado" ? `<span class="pc-ok">✓ Confirmado</span>` : "—";
    if (i.resposta === "confirmado") return `<span class="pc-ok">✓ Confirmado${i.respondido_em ? " " + esc(dataLonga(i.respondido_em).slice(0, 5)) : ""}</span><button type="button" class="pc-link" data-responder="${esc(i.reserva_id)}" data-v="recusado">Não tenho mais</button>`;
    if (i.resposta === "recusado") return `<span class="pc-nao" title="${esc(i.motivo || "")}">✕ Não tenho</span><button type="button" class="pc-link" data-responder="${esc(i.reserva_id)}" data-v="confirmado">Agora tenho</button>`;
    return i.reserva_id ? `<button type="button" class="pc-btn pc-mini" data-responder="${esc(i.reserva_id)}" data-v="confirmado">Confirmo</button><button type="button" class="pc-btn pc-mini pc-claro" data-responder="${esc(i.reserva_id)}" data-v="recusado">Não tenho</button>` : "—";
  }
  function responder(id, v) {
    if (v === "confirmado") return enviarResposta(id, v, null);
    modal("Não tenho este item", `<label>Por quê?<textarea name="motivo" rows="3" placeholder="Ex.: não tenho essa quantidade na data, está em manutenção…" required></textarea></label>`,
      [["Cancelar", "pc-claro", fecharModal], ["Enviar resposta", "", async (f) => { await enviarResposta(id, v, f.motivo.value); fecharModal(); }]]);
  }
  async function enviarResposta(id, v, motivo) {
    await rpc("parceiro_reserva_responder", { p_token: S.token, p_reserva: id, p_resposta: v, p_motivo: motivo });
    await carregar();
  }

  // ---------- estoque ----------
  function htmlEstoque(manutencao = false) {
    const itens = S.d.itens || [];
    const medidas = (i) => [["L", i.largura], ["A", i.altura], ["P", i.profundidade]]
      .filter(([, v]) => Number(v) > 0).map(([nome, v]) => `${nome}: ${Number(v).toLocaleString("pt-BR")} m`).join(" · ") || "—";
    return (manutencao ? "" : (O?.stockTools() || "") + `<div class="pc-estoque-layout pc-historico-aberto">`) + `<section class="pc-bloco pc-estoque-lista">
      <div class="pc-planilha-wrap"><table class="pc-planilha"><thead><tr><th></th><th>Item</th>${manutencao ? "" : '<th class="num">Seu valor unitário</th>'}<th class="num">Total</th><th class="num">Em manutenção</th><th class="num">Disponível</th>${manutencao ? "<th>Ações</th>" : ""}</tr></thead><tbody>` +
      (itens.map((i) => `<tr data-historico-item="${esc(i.id)}" data-manutencao="${manutencao}" tabindex="0" aria-label="Ver histórico de ${esc(i.nome)}"><td><span class="pc-foto">${i.foto ? `<img src="${esc(i.foto)}" alt="" loading="lazy">` : ""}</span></td><td><b>${esc(i.nome)}</b>${manutencao ? "" : `<small>${esc(medidas(i))}</small>`}${i.codigo ? `<small>Cód. ${esc(i.codigo)}</small>` : ""}${i.ativo ? "" : `<small class="pc-nao">Fora de uso</small>`}</td>
        ${manutencao ? "" : `<td class="num">${i.custo == null ? "—" : brl(i.custo)}</td>`}<td class="num">${esc(i.quantidade)}</td><td class="num">${i.manutencao ? `<span class="pc-selo amarelo">${esc(i.manutencao)}</span>` : "0"}</td><td class="num"><b>${esc(i.disponivel)}</b></td>
        ${manutencao ? `<td class="pc-acoes-estoque"><button type="button" class="pc-link" data-mov="manutencao" data-item="${esc(i.id)}"${Number(i.disponivel) > 0 ? "" : " disabled"}>Colocar em manutenção</button>${Number(i.manutencao) > 0 ? `<button type="button" class="pc-link" data-mov="volta" data-item="${esc(i.id)}">Retirar da manutenção</button>` : ""}</td>` : ""}</tr>`).join("") ||
        `<tr><td colspan="6" class="pc-vazio">Nenhum item cadastrado ainda.</td></tr>`) +
      `</tbody></table></div></section>` + (manutencao ? O?.maintenanceHistory() || "" : `<aside id="pcHistoricoLateral" class="pc-historico-lateral" aria-label="Histórico do item"><p>Nenhum item cadastrado.</p></aside></div>`);
  }
  function historicoItem(itemId, manutencao = false) {
    if (O) return O.history(itemId, manutencao).catch((e) => alert(e.message));
    const item = (S.d.itens || []).find((i) => i.id === itemId);
    if (!item) return;
    const mov = (S.d.estoque || []).filter((m) => m.item_id === itemId && ["manutencao", "volta"].includes(m.tipo) === manutencao);
    const nomeMov = { manutencao: ["Foi para manutenção", "amarelo"], volta: ["Voltou da manutenção", "verde"], baixa: ["Baixa do estoque", "vermelho"], entrada: ["Entrada no estoque", "azul"] };
    modal((manutencao ? "Histórico de manutenção" : "Histórico do estoque") + " · " + item.nome,
      `<section class="pc-bloco"><h3>${manutencao ? "Histórico de manutenção" : "Histórico do estoque"}</h3>${mov.length ? `<div class="pc-planilha-wrap"><table class="pc-planilha"><thead><tr><th>Quando</th><th>Movimento</th><th>Item</th><th class="num">Qtd.</th><th>Motivo</th><th>Quem</th></tr></thead><tbody>${mov.map((m) => { const [t, c] = nomeMov[m.tipo] || [m.tipo, "cinza"]; return `<tr><td class="pc-data">${esc(quando(m.em))}</td><td><span class="pc-selo ${c}">${t}</span></td><td><b>${esc(m.item)}</b></td><td class="num">${esc(m.quantidade)}</td><td>${esc(m.motivo || "—")}</td><td>${esc(m.por || "—")}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="pc-vazio">Nenhum movimento ainda.</p>`}</section>`, [["Fechar", "pc-claro", fecharModal]]);
  }

  function movimento(tipo, itemId) {
    if (tipo === "manutencao" && O) return O.action("manutencao", itemId);
    const itens = S.d.itens || [];
    if (!itens.length) return;
    const i = itens.find((x) => x.id === itemId) || itens[0];
    const titulo = { manutencao: "Colocar em manutenção", volta: "Voltou da manutenção", baixa: "Dar baixa (saiu do estoque)", entrada: "Entrada no estoque" }[tipo];
    const max = tipo === "volta" ? i.manutencao : tipo === "entrada" ? 9999 : i.disponivel;
    modal(titulo, `${itemId ? `<p class="pc-ajuda"><b>${esc(i.nome)}</b> · disponível ${esc(i.disponivel)}${i.manutencao ? ` · em manutenção ${esc(i.manutencao)}` : ""}</p>` : `<label>Item<select name="item" required>${itens.map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`).join("")}</select></label>`}
      <label>Quantidade<input name="qtd" type="number" min="1" max="${esc(max)}" value="1" required></label>
      <label>${tipo === "manutencao" || tipo === "baixa" ? "Motivo" : "Observação (opcional)"}<textarea name="motivo" rows="2" ${tipo === "manutencao" || tipo === "baixa" ? "required" : ""} placeholder="${tipo === "baixa" ? "Ex.: quebrou e não tem conserto" : tipo === "manutencao" ? "Ex.: estofado rasgado, vai para a costura" : ""}"></textarea></label>
      <label>Quem está registrando<input name="por" placeholder="Seu nome"></label>`,
      [["Cancelar", "pc-claro", fecharModal], ["Salvar", "", async (f) => {
        const escolhido = itemId || f.item.value;
        if (tipo === "volta") await rpc("parceiro_manutencao_retornar", { p_token: S.token, p_item: escolhido, p_quantidade: Number(f.qtd.value), p_motivo: f.motivo.value });
        else await rpc("parceiro_estoque", { p_token: S.token, p_item: escolhido, p_tipo: tipo, p_quantidade: Number(f.qtd.value) || 0, p_motivo: f.motivo.value, p_por: f.por.value });
        fecharModal(); await carregar();
      }]], (f) => {
        if (!itemId && (tipo === "baixa" || tipo === "volta")) f.item.addEventListener("change", () => { const selected=itens.find((x) => x.id === f.item.value); f.qtd.max = (tipo === "volta" ? selected?.manutencao : selected?.disponivel) || 0; });
      });
  }

  // ---------- avarias ----------
  const SITU_AVARIA = { aguardando: ["Aguardando nossa análise", "amarelo"], aceita: ["Aceita", "verde"], contestada: ["Contestada", "vermelho"] };
  function htmlAvarias() {
    const lista = S.d.avarias || [];
    return (lista.length ? `<div class="pc-planilha-wrap"><table class="pc-planilha"><thead><tr><th>Registrada em</th><th>Reserva</th><th>Item</th><th class="num">Qtd.</th><th>O que aconteceu</th><th>Fotos</th><th class="num">Valor pedido</th><th class="num">Valor aceito</th><th>Situação</th><th>Nossa resposta</th></tr></thead><tbody>` +
        lista.map((a) => { const [t, c] = SITU_AVARIA[a.situacao] || [a.situacao, "cinza"];
          return `<tr><td class="pc-data">${esc(quando(a.em))}</td><td>${a.referencia ? `<span class="pc-num">${esc(a.referencia)}</span>` : "—"}</td><td><b>${esc(a.item)}</b></td><td class="num">${esc(a.quantidade)}</td><td>${esc(a.descricao)}</td>
            <td><div class="pc-fotos">${(a.fotos || []).map((f) => `<button type="button" class="pc-foto-mini" data-ver-foto="${esc(f)}"><img data-assinar="${esc(f)}" alt=""></button>`).join("")}</div></td>
            <td class="num">${brl(a.valor)}</td><td class="num">${a.situacao === "aceita" ? brl(a.valor_aceito) : "—"}</td><td><span class="pc-selo ${c}">${t}</span></td><td>${esc(a.resposta || "—")}</td></tr>`; }).join("") + `</tbody></table></div>`
        : `<p class="pc-vazio">Nenhuma avaria registrada.</p>`);
  }
  async function assinarFotos(raiz) {
    const imgs = [...raiz.querySelectorAll("img[data-assinar]")]; const faltam = [...new Set(imgs.map((i) => i.dataset.assinar).filter((p) => !S.urls[p]))];
    if (faltam.length) { try { const { data } = await S.sb.storage.from("parceiros").createSignedUrls(faltam, 3600); (data || []).forEach((d) => { if (d.signedUrl) S.urls[d.path] = d.signedUrl; }); } catch (_) {} }
    imgs.forEach((i) => { if (S.urls[i.dataset.assinar]) i.src = S.urls[i.dataset.assinar]; });
  }
  async function subir(arquivo, pasta) {
    const p = S.d.parceiro, ext = (arquivo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${S.d.empresa.id}/${p.chave}/${pasta}/${crypto.randomUUID()}.${ext}`;
    const { error } = await S.sb.storage.from("parceiros").upload(path, arquivo, { contentType: arquivo.type || undefined });
    if (error) throw new Error("Não foi possível enviar o arquivo: " + error.message);
    return path;
  }
  function novaAvaria(pedidoId, itemId) {
    const peds = pedidos().filter((p) => p.situacao !== "orcamento");
    const itensDe = (pid) => { const p = peds.find((x) => x.id === pid); return p ? (p.itens || []).map((i) => ({ id: i.item_id, nome: i.nome })) : (S.d.itens || []).map((i) => ({ id: i.id, nome: i.nome })); };
    const opcItens = (pid) => itensDe(pid).map((i) => `<option value="${esc(i.id)}">${esc(i.nome)}</option>`).join("");
    modal("Registrar avaria", `<label>Reserva<select name="pedido"><option value="">Sem reserva</option>${peds.map((p) => `<option value="${esc(p.id)}"${p.id === pedidoId ? " selected" : ""}>${esc((S.d.reservas_portal || []).find((r) => (p.itens || []).some((i) => i.reserva_id === r.id))?.referencia || "Reserva")} · ${esc(dataCurta(p.evento))}</option>`).join("")}</select></label>
      <div class="pc-duas"><label>Item<select name="item" required>${opcItens(pedidoId)}</select></label><label>Quantidade<input name="qtd" type="number" min="1" value="1" required></label></div>
      <label>O que aconteceu<textarea name="descricao" rows="3" required placeholder="Ex.: tampo riscado, pé quebrado, tecido manchado"></textarea></label>
      <label>Valor que você vai cobrar (R$)<input name="valor" inputmode="decimal" placeholder="0,00"></label>
      <label>Fotos da avaria (obrigatório)<input name="fotos" type="file" accept="image/*" multiple required></label><div class="pc-fotos" data-previa></div>`,
      [["Cancelar", "pc-claro", fecharModal], ["Enviar avaria", "", async (f, bt) => {
        const arqs = [...(f.fotos.files || [])]; if (!arqs.length) throw new Error("Envie pelo menos uma foto da avaria.");
        if (arqs.some((a) => !/^image\//.test(a.type) || a.size > 20 * 1024 * 1024)) throw new Error("As fotos precisam ser imagens de até 20 MB.");
        bt.textContent = "Enviando fotos…";
        const paths = []; for (const a of arqs) paths.push(await subir(a, "avarias"));
        await rpc("parceiro_avaria", { p_token: S.token, p_pedido: f.pedido.value || null, p_item: f.item.value, p_quantidade: Number(f.qtd.value) || 1, p_descricao: f.descricao.value, p_valor: num(f.valor.value), p_fotos: paths });
        fecharModal(); await carregar();
      }]], (f) => {
        if (itemId) f.item.value = itemId;
        f.pedido.addEventListener("change", () => { f.item.innerHTML = opcItens(f.pedido.value); });
        f.fotos.addEventListener("change", () => { f.querySelector("[data-previa]").innerHTML = [...f.fotos.files].map((a) => `<span class="pc-foto-mini"><img src="${URL.createObjectURL(a)}" alt=""></span>`).join(""); });
      });
  }

  // ---------- pagamentos ----------
  function htmlFechamentos() {
    const lista = (S.d.pagamentos || []).filter((g) => g.aguardando_fechamento);
    const linhas = lista.flatMap((g) => (g.itens_fechamento?.length ? g.itens_fechamento : [{ nome: g.origem === "sublocacao" ? "Detalhes do item indisponíveis" : "Outros valores", total: g.valor }]).map((i) => ({ g, i })));
    return (O?.financial() || "") + `<div class="pc-planilha-wrap"><table class="pc-planilha"><thead><tr><th></th><th>Item</th><th>Evento</th><th>Vencimento</th><th class="num">Qtd.</th><th class="num">Valor unitário</th><th class="num">Total</th><th>Situação</th><th></th></tr></thead><tbody>` +
      (linhas.map(({ g, i }) => `<tr><td><span class="pc-foto">${i.foto ? `<img src="${esc(i.foto)}" alt="" loading="lazy">` : ""}</span></td><td><b>${esc(i.nome)}</b></td><td>${esc(dataLonga(i.evento))}</td><td>${esc(dataLonga(g.vencimento))}</td><td class="num">${i.quantidade == null ? "—" : esc(i.quantidade)}</td><td class="num">${i.custo == null ? "—" : brl(i.custo)}</td><td class="num">${brl(i.total)}</td><td><span class="pc-selo azul">Entra no fechamento${g.fechamento ? " · " + esc(g.fechamento) : ""}</span></td><td><button type="button" class="pc-link" data-op="divergencia" data-id="${esc(g.id)}" data-item-nome="${esc(i.nome)}">Questionar item</button></td></tr>`).join("") || `<tr><td colspan="9" class="pc-vazio">Nenhum valor aguardando fechamento.</td></tr>`) + `</tbody></table></div>` + (O?.financialHistory() || "");
  }
  function htmlPagamentos(fechamentos = false) {
    const lista = (S.d.pagamentos || []).filter((g) => Boolean(g.aguardando_fechamento) === fechamentos);
    return `<div class="pc-planilha-wrap"><table class="pc-planilha"><thead><tr><th>Referência</th><th>Vencimento</th><th class="num">Valor</th><th class="num">Pago</th><th>Situação</th><th></th></tr></thead><tbody>` +
      (lista.map((g) => { const ab = Math.max(Number(g.aberto ?? (g.valor - g.pago)) || 0, 0);
        const sit = ab <= 0.005 ? `<span class="pc-selo verde">Pago${g.pago_em ? " em " + esc(dataLonga(g.pago_em)) : ""}</span>`
          : g.aguardando_fechamento ? `<span class="pc-selo azul">Entra no fechamento${g.fechamento ? " · " + esc(g.fechamento) : ""}</span>`
          : (g.vencimento && g.vencimento < hoje()) ? `<span class="pc-selo vermelho">Em atraso</span>` : `<span class="pc-selo amarelo">Em aberto</span>`;
        return `<tr><td><b>${esc(g.descricao || g.documento || "—")}</b>${g.documento && g.descricao && !String(g.descricao).includes(g.documento) ? `<small>${esc(g.documento)}</small>` : ""}</td><td>${esc(dataLonga(g.vencimento))}</td><td class="num">${brl(g.valor)}</td><td class="num">${brl(g.pago)}</td><td>${sit}</td><td><button type="button" class="pc-link" data-op="pagamento-detalhe" data-id="${esc(g.id)}">Ver pagamentos</button></td></tr>`; }).join("") ||
        `<tr><td colspan="6" class="pc-vazio">${fechamentos ? "Nenhum valor aguardando fechamento." : "Nenhum pagamento lançado ainda."}</td></tr>`) + `</tbody></table></div>` + (O?.paymentHistory() || "");
  }

  // ---------- cobranças ----------
  const SITU_COB = { enviada: ["Enviada · aguardando conferência", "amarelo"], recebida: ["Recebida pelo financeiro", "verde"], recusada: ["Recusada", "vermelho"] };
  function htmlCobrancas() {
    const lista = S.d.cobrancas || [];
    return `<section class="pc-bloco"><h3>Enviar cobrança do período</h3><p class="pc-ajuda">Anexe a nota fiscal ou o boleto do período. Nosso financeiro confere com as reservas e as avarias aceitas.</p>
      <form class="pc-form" id="pcFormCobranca"><div class="pc-duas"><label>Referência<input name="referencia" required placeholder="Ex.: Novembro/2026"></label><label>Valor total (R$)<input name="valor" inputmode="decimal" required placeholder="0,00"></label></div>
      <label>Arquivo (nota fiscal, boleto ou PDF)<input name="arquivo" type="file" accept="application/pdf,image/*" required></label>
      <label>Observação (opcional)<textarea name="obs" rows="2"></textarea></label><p class="pc-erro" id="pcErroCob" role="alert"></p><button type="submit" class="pc-btn">Enviar cobrança</button></form></section>
      <section class="pc-bloco"><h3>Cobranças enviadas</h3>${lista.length ? `<div class="pc-planilha-wrap"><table class="pc-planilha"><thead><tr><th>Enviada em</th><th>Referência</th><th class="num">Valor</th><th>Arquivo</th><th>Situação</th><th>Resposta</th></tr></thead><tbody>${lista.map((c) => { const [t, k] = SITU_COB[c.situacao] || [c.situacao, "cinza"]; return `<tr><td class="pc-data">${esc(quando(c.em))}</td><td><b>${esc(c.referencia)}</b>${c.observacao ? `<small>${esc(c.observacao)}</small>` : ""}</td><td class="num">${brl(c.valor)}</td><td>${c.arquivo_path ? `<a href="#" data-arquivo="${esc(c.arquivo_path)}">${esc(c.arquivo_nome || "Ver arquivo")}</a>` : "—"}</td><td><span class="pc-selo ${k}">${t}</span></td><td>${esc(c.resposta || "—")}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="pc-vazio">Nenhuma cobrança enviada.</p>`}</section>`;
  }
  async function enviarCobranca(f) {
    const bt = f.querySelector("button[type=submit]"); bt.disabled = true; $("pcErroCob").textContent = "";
    try {
      const a = f.arquivo.files?.[0]; if (!a) throw new Error("Anexe o arquivo da cobrança.");
      if (a.size > 20 * 1024 * 1024) throw new Error("O arquivo precisa ter até 20 MB.");
      const path = await subir(a, "cobrancas");
      await rpc("parceiro_cobranca", { p_token: S.token, p_referencia: f.referencia.value, p_valor: num(f.valor.value), p_path: path, p_nome: a.name, p_obs: f.obs.value });
      await carregar();
    } catch (e) { $("pcErroCob").textContent = e.message; } finally { bt.disabled = false; }
  }

  // ---------- janela ----------
  function modal(titulo, corpo, botoes, montar) {
    $("pcModalTitulo").textContent = titulo; $("pcModalCorpo").innerHTML = corpo; $("pcModalErro").textContent = "";
    $("pcModalRodape").innerHTML = botoes.map(([t, c], i) => `<button type="button" class="pc-btn ${c}" data-bt="${i}">${esc(t)}</button>`).join("");
    S.botoes = botoes; $("pcModal").showModal(); montar?.($("pcModalForm"));
    setTimeout(() => $("pcModalCorpo").querySelector("input,textarea,select")?.focus(), 0);
  }
  const fecharModal = () => { if ($("pcModal").open) $("pcModal").close(); };

  function ligar() {
    $("pcFormLogin").addEventListener("submit", async (e) => {
      e.preventDefault(); $("pcErroLogin").textContent = ""; const bt = e.submitter; if (bt) bt.disabled = true;
      try {
        const r = await rpc("parceiro_login", { p_login: $("pcUsuario").value, p_senha: $("pcSenha").value });
        if (r?.erro) throw new Error(r.erro);
        S.token = r.token; gravarToken(r.token); $("pcSenha").value = ""; await carregar();
      } catch (err) { $("pcErroLogin").textContent = err.message; } finally { if (bt) bt.disabled = false; }
    });
    $("pcSair").addEventListener("click", async () => { try { await rpc("parceiro_sair", { p_token: S.token }); } catch (_) {} gravarToken(null); S.token = null; mostrarLogin(); });
    $("pcAtualizar").addEventListener("click", () => carregar().catch((e) => alert(e.message)));
    $("pcAbas").addEventListener("click", async (e) => {
      const b = e.target.closest("[data-aba]"); if (!b) return;
      S.aba = b.dataset.aba;
      pintar();
      if (S.aba === "estoque" || S.aba === "fechamentos") {
        try { await carregar(); } catch (err) { alert(err.message); }
      }
    });
    $("pcConteudo").addEventListener("click", async (e) => {
      const b = e.target.closest("button,a");
      if (!b) {
        const linha = e.target.closest("[data-historico-item]");
        if (linha) historicoItem(linha.dataset.historicoItem, linha.dataset.manutencao === "true");
        return;
      }
      try {
        if (b.dataset.mes !== undefined) { S.mes = b.dataset.mes; pintar(); $("pcConteudo").querySelector('[data-mes][aria-pressed="true"]')?.focus(); }
        else if (b.dataset.responder) { if (b.dataset.v === "confirmado") b.disabled = true; await responder(b.dataset.responder, b.dataset.v); }
        else if (b.dataset.mov) movimento(b.dataset.mov, b.dataset.item);
        else if (b.dataset.avariaPedido !== undefined) novaAvaria(b.dataset.avariaPedido || "", b.dataset.avariaItem);
        else if (b.dataset.verFoto) { const g = $("pcFotoGrande"); g.querySelector("img").src = S.urls[b.dataset.verFoto] || ""; g.showModal(); }
        else if (b.dataset.arquivo) { e.preventDefault(); const { data } = await S.sb.storage.from("parceiros").createSignedUrl(b.dataset.arquivo, 600); if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener"); }
      } catch (err) { alert(err.message); b.disabled = false; }
    });
    $("pcConteudo").addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-historico-item]")) {
        e.preventDefault(); historicoItem(e.target.dataset.historicoItem, e.target.dataset.manutencao === "true");
      }
    });
    $("pcBusca").addEventListener("input", (e) => { S.busca = e.target.value; pintar(); });
    $("pcRegistrarAvaria").addEventListener("click", () => novaAvaria(""));
    $("pcConteudo").addEventListener("submit", (e) => { if (e.target.id === "pcFormCobranca") { e.preventDefault(); enviarCobranca(e.target); } });
    $("pcModalRodape").addEventListener("click", async (e) => {
      const b = e.target.closest("[data-bt]"); if (!b) return; const f = $("pcModalForm"), [, , acao] = S.botoes[Number(b.dataset.bt)];
      if (acao === fecharModal) return fecharModal();
      if (!f.reportValidity()) return;
      const txt = b.textContent; b.disabled = true; $("pcModalErro").textContent = "";
      try { await acao(f, b); } catch (err) { $("pcModalErro").textContent = err.message; } finally { b.disabled = false; b.textContent = txt; }
    });
    $("pcModal").addEventListener("click", (e) => { if (e.target.closest("[data-fechar]")) fecharModal(); });
    $("pcFotoGrande").addEventListener("click", () => $("pcFotoGrande").close());
  }

  async function iniciar() {
    O?.init({ S, rpc, modal, fecharModal, carregar, pintar, subir, hoje, assinarFotos });
    window.ParceiroMenu?.init();
    ligar(); carregarLogo();
    S.token = lerToken();
    if (!S.token) return mostrarLogin();
    try { await carregar(); } catch (_) { mostrarLogin(); }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
