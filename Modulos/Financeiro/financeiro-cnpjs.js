// Financeiro › CNPJs (28/11/2026, etapa 1). Cadastro dos CNPJs da empresa (prioridade, mínimo e máximo mensal de
// entrada e de saída, conta ligada), regras Sim/Não e o painel do mês: quanto entrou/saiu no caixa em cada CNPJ
// (fin_cnpjs_painel) e qual CNPJ recebe agora pela regra de prioridade e metas. O cadastro das contas bancárias
// fica em Bancos e cartões › Configurar contas.
(function () {
  "use strict";
  const T = { mes: null, dados: null, sel: null, aba: "presos", peds: {}, tela: "cnpjs" };
  // [chave, pergunta, explicação do Sim, explicação do Não], por assunto
  const GRUPOS = [
    ["Como o sistema escolhe o CNPJ", [
      ["encher_minimos", "Levar todos os CNPJs ao mínimo antes de seguir a prioridade?", "Sim: o primeiro CNPJ (pela prioridade) que ainda não bateu o mínimo do mês recebe primeiro.", "Não: segue a prioridade e só passa para o próximo CNPJ quando o anterior chega ao máximo."],
      ["pedido_inteiro", "Escolher o CNPJ olhando o pedido inteiro?", "Sim: confere se todas as parcelas cabem no CNPJ, cada uma no mês em que vence.", "Não: olha só a parcela que está sendo paga."],
      ["so_com_gateway", "Escolher só CNPJs que recebem PIX pelo link?", "Sim: CNPJ sem gateway conectado na conta fica de fora da escolha.", "Não: pode escolher um CNPJ sem gateway; o cliente não consegue pagar por PIX no link e a equipe recebe de outro jeito."],
      ["cheios_ultimo", "Com todos os CNPJs no máximo, mandar para o último da prioridade?", "Sim: vai para o último.", "Não: vai para o que passaria menos do máximo."]
    ]],
    ["Depois que o pedido tem um CNPJ", [
      ["passar_maximo", "Parcela seguinte vai para o CNPJ do pedido mesmo passando do máximo?", "Sim: vai para ele, e o painel avisa que passou do teto.", "Não: só essa parcela vai para o próximo CNPJ com espaço."],
      ["extra_mesmo_cnpj", "Pedido extra vai para o CNPJ do pedido principal?", "Sim: os pedidos extras são pagos no mesmo CNPJ do principal.", "Não: cada pedido extra escolhe o CNPJ dele, como um pedido novo."],
      ["escolher_na_reserva", "Escolher o CNPJ quando o pedido vira Reservado?", "Sim: o CNPJ já fica definido na reserva.", "Não: o CNPJ é escolhido no primeiro pagamento."]
    ]],
    ["Como contar o mês de cada CNPJ", [
      ["contar_qr", "Contar o PIX gerado e ainda não pago?", "Sim: enquanto o QR vale, o valor já ocupa o mês do CNPJ (evita mandar dois clientes para o mesmo CNPJ e passar do máximo).", "Não: só conta o que entrou de verdade."],
      ["cartao_bruto", "No cartão, contar o valor bruto?", "Sim: conta o valor que o cliente pagou.", "Não: conta o líquido, já sem a taxa."]
    ]]
  ];
  const REGRAS = GRUPOS.flatMap((g) => g[1]);
  const num = (v) => { const t = String(v ?? "").replace(/[R$\s]/g, ""); if (!t) return null; const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return Number.isFinite(n) ? n : null; };
  const fmtNum = (v) => v == null || v === "" ? "" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtCnpj = (c) => String(c || "").replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  const mesAtual = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); };
  const mesNome = (m) => { const t = new Date(m + "-01T12:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); return t.charAt(0).toUpperCase() + t.slice(1); };

  async function render(C) {
    const box = document.getElementById("finConteudo");
    T.mes = T.mes || mesAtual();
    box.innerHTML = '<div class="fin-vazio">Carregando os CNPJs…</div>';
    T.peds = {};
    try { T.dados = await C.rpc("fin_cnpjs_painel", { p_empresa: C.S.emp, p_mes: T.mes + "-01" }); }
    catch (e) { box.innerHTML = '<div class="fin-vazio">Não foi possível carregar os CNPJs: ' + C.esc(e.message || e) + "</div>"; return; }
    desenhar(C);
  }

  function medidor(C, rot, feito, mn, mx, cor) {
    mn = Number(mn || 0); feito = Number(feito || 0);
    const teto = mx == null ? null : Number(mx);
    const escala = Math.max(teto ?? 0, mn, feito, 1) * (teto == null ? 1.15 : 1);
    const pct = (v) => Math.min(100, (v / escala) * 100).toFixed(1) + "%";
    let sit, cls;
    if (teto != null && feito > teto) { sit = "Passou do máximo em " + C.brl(feito - teto); cls = "verm"; }
    else if (teto != null && feito >= teto) { sit = "No máximo"; cls = "verm"; }
    else if (feito < mn) { sit = "Falta " + C.brl(mn - feito) + " para o mínimo"; cls = "amar"; }
    else { sit = teto == null ? "Mínimo batido · sem máximo" : "Cabe mais " + C.brl(teto - feito) + " até o máximo"; cls = "verde"; }
    return '<div class="fcn-med"><div class="fcn-med-top"><span>' + rot + '</span><b>' + C.brl(feito) + "</b></div>" +
      '<div class="fcn-barra"><i class="fcn-barra-feito ' + cor + '" style="width:' + pct(feito) + '"></i>' +
      (mn ? '<i class="fcn-marca min" style="left:' + pct(mn) + '" title="Mínimo ' + C.esc(C.brl(mn)) + '"></i>' : "") +
      (teto != null ? '<i class="fcn-marca max" style="left:' + pct(teto) + '" title="Máximo ' + C.esc(C.brl(teto)) + '"></i>' : "") + "</div>" +
      '<div class="fcn-med-lim"><span>Mín. ' + C.brl(mn) + "</span><span>" + (teto == null ? "Sem máximo" : "Máx. " + C.brl(teto)) + "</span></div>" +
      '<div class="fcn-sit ' + cls + '">' + C.esc(sit) + "</div></div>";
  }

  function regrasHtml(esc, r) {
    return '<p class="fcn-regras-intro">Cada regra muda como o sistema escolhe o CNPJ que recebe o pagamento do cliente. Vale para os próximos pagamentos; o que já foi pago não muda.</p>' +
      GRUPOS.map(([tit, regras]) => '<section class="fin-bloco fcn-regras"><h3>' + esc(tit) + '</h3><div class="fcn-regras-lista">' +
        regras.map(([k, p, s, n]) => { const v = r[k] !== false && !(k === "escolher_na_reserva" && r[k] == null);
          return '<div class="fcn-regra"><div><b>' + esc(p) + "</b><small>" + esc(v ? s : n) + '</small></div><div class="fcn-simnao" role="group" aria-label="' + esc(p) + '"><button type="button" data-regra="' + k + '" data-v="1" class="' + (v ? "ativa" : "") + '" aria-pressed="' + v + '">Sim</button><button type="button" data-regra="' + k + '" data-v="0" class="' + (v ? "" : "ativa") + '" aria-pressed="' + !v + '">Não</button></div></div>'; }).join("") +
        "</div></section>").join("");
  }

  // Limites de cada CNPJ (mínimo e máximo do mês, de entrada e de saída), todos numa tabela só
  const CAMPOS_LIM = [["entrada_min", "Mínimo"], ["entrada_max", "Máximo"], ["saida_min", "Mínimo"], ["saida_max", "Máximo"]];
  function limitesHtml(C, lista) {
    const { esc, brl } = C;
    if (!lista.length) return '<div class="fin-vazio">Nenhum CNPJ cadastrado. Cadastre os CNPJs na aba CNPJs e depois coloque os limites aqui.</div>';
    const soma = (k) => lista.filter((c) => c.ativo).reduce((t, c) => t + Number(c[k] || 0), 0);
    const semMax = (k) => lista.some((c) => c.ativo && c[k] == null);
    const tot = (k) => k.endsWith("_max") && semMax(k) ? "Sem máximo" : brl(soma(k));
    const mesBr = (m) => m ? mesNome(String(m).slice(0, 7)) : "";
    const origem = (c) => c.limite_proprio ? '<span class="fcn-lim-orig proprio">Definido para ' + esc(mesNome(T.mes)) + '</span><button type="button" class="fcn-lim-voltar" data-lim-voltar="' + c.id + '" title="Apagar o limite deste mês e voltar a usar o do mês anterior">Usar o do mês anterior</button>'
      : '<span class="fcn-lim-orig">' + (c.limite_mes ? "Igual a " + esc(mesBr(c.limite_mes)) : "Sem limite definido em meses anteriores") + "</span>";
    return '<section class="fin-bloco fcn-lim"><div class="fin-tabela-wrap"><table class="fin-tabela fcn-lim-tab"><thead>' +
      '<tr><th rowspan="2">Prioridade</th><th rowspan="2">CNPJ</th><th rowspan="2">Limite deste mês</th><th colspan="2" class="fcn-lim-grupo ent">Entrada no mês (o que entra no caixa)</th><th rowspan="2" class="fcn-lim-gap" aria-hidden="true"></th><th colspan="2" class="fcn-lim-grupo sai">Saída no mês (o que é pago)</th></tr>' +
      '<tr>' + CAMPOS_LIM.map(([k, rot]) => '<th class="num' + (k.startsWith("entrada") ? " fcn-lim-ent" : " fcn-lim-sai") + '">' + rot + "</th>").join("") + "</tr></thead><tbody>" +
      lista.map((c, i) => '<tr data-lim="' + c.id + '"' + (c.ativo ? "" : ' class="inativo"') + '><td><span class="fcn-prio">' + (i + 1) + "º</span></td>" +
        "<td><b>" + esc(c.razao_social) + '</b><small class="fcn-ped-obs">' + esc(fmtCnpj(c.cnpj)) + (c.ativo ? "" : " · inativo") + "</small></td><td>" + origem(c) + "</td>" +
        CAMPOS_LIM.map(([k]) => (k === "saida_min" ? '<td class="fcn-lim-gap" aria-hidden="true"></td>' : "") + '<td class="num' + (k.startsWith("entrada") ? " fcn-lim-ent" : " fcn-lim-sai") + '"><input class="fcn-lim-in" data-campo="' + k + '" inputmode="decimal" placeholder="' + (k.endsWith("_max") ? "Sem máximo" : "0,00") + '" value="' + fmtNum(c[k] == null ? null : (Number(c[k]) || (k.endsWith("_min") ? "" : c[k]))) + '" aria-label="' + esc(c.razao_social + " · " + (k.startsWith("entrada") ? "entrada " : "saída ") + (k.endsWith("_min") ? "mínima" : "máxima")) + '"></td>').join("") + "</tr>").join("") +
      '</tbody><tfoot><tr><td></td><td colspan="2">Soma dos CNPJs ativos</td>' + CAMPOS_LIM.map(([k]) => (k === "saida_min" ? '<td class="fcn-lim-gap" aria-hidden="true"></td>' : "") + '<td class="num' + (k.startsWith("entrada") ? " fcn-lim-ent" : " fcn-lim-sai") + '">' + tot(k) + "</td>").join("") + "</tr></tfoot></table></div>" +
      '<div class="fcn-lim-rodape"><span class="fin-erro" id="fcnLimErro" hidden></span><span class="fin-esp"></span><button type="button" class="fin-btn" id="fcnLimSalvar" disabled>Salvar limites</button></div></section>';
  }
  function ligarLimites(C, lista) {
    const bt = document.getElementById("fcnLimSalvar"); if (!bt) return;
    const err = document.getElementById("fcnLimErro");
    const ler = () => lista.map((c) => { const tr = document.querySelector('tr[data-lim="' + c.id + '"]'); const v = {};
      for (const [k] of CAMPOS_LIM) { const t = tr.querySelector('[data-campo="' + k + '"]').value.trim(); v[k] = t === "" ? (k.endsWith("_min") ? 0 : null) : num(t); v["_" + k] = t; }
      return { c, v }; });
    const mudou = ({ c, v }) => CAMPOS_LIM.some(([k]) => (v[k] == null ? null : Number(v[k])) !== (c[k] == null ? (k.endsWith("_min") ? 0 : null) : Number(c[k])));
    const conferir = () => {
      const linhas = ler(); let msg = "";
      for (const { c, v } of linhas) {
        for (const [k] of CAMPOS_LIM) if (v["_" + k] && v[k] == null) { msg = "Valor inválido em " + c.razao_social + "."; break; }
        if (!msg && v.entrada_max != null && v.entrada_max < v.entrada_min) msg = c.razao_social + ": o máximo de entrada não pode ser menor que o mínimo.";
        if (!msg && v.saida_max != null && v.saida_max < v.saida_min) msg = c.razao_social + ": o máximo de saída não pode ser menor que o mínimo.";
        if (msg) break;
      }
      document.querySelectorAll("tr[data-lim]").forEach((tr, i) => tr.classList.toggle("mudou", mudou(linhas[i])));
      err.hidden = !msg; err.textContent = msg;
      bt.disabled = !!msg || !linhas.some(mudou);
      return msg ? null : linhas.filter(mudou);
    };
    document.querySelectorAll(".fcn-lim-in").forEach((inp) => {
      inp.addEventListener("input", conferir);
      inp.addEventListener("blur", () => { const n = num(inp.value); if (inp.value.trim() && n != null) inp.value = fmtNum(n); conferir(); });
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && !bt.disabled) bt.click(); });
    });
    document.querySelectorAll("[data-lim-voltar]").forEach((b) => b.addEventListener("click", async () => {
      try { await C.rpc("fin_cnpj_limites_salvar", { p_empresa: C.S.emp, p_mes: T.mes + "-01", p_itens: [{ cnpj_id: b.dataset.limVoltar, remover: true }] }); C.avisar("Limite deste mês apagado.", "CNPJs", "sucesso"); await render(C); }
      catch (e) { err.hidden = false; err.textContent = e.message || String(e); }
    }));
    bt.addEventListener("click", async () => {
      const alterar = conferir(); if (!alterar || !alterar.length) return;
      bt.disabled = true; bt.textContent = "Salvando…";
      try {
        await C.rpc("fin_cnpj_limites_salvar", { p_empresa: C.S.emp, p_mes: T.mes + "-01", p_itens: alterar.map(({ c, v }) => ({ cnpj_id: c.id, entrada_min: v.entrada_min, entrada_max: v.entrada_max, saida_min: v.saida_min, saida_max: v.saida_max })) });
        C.avisar((alterar.length === 1 ? "Limite salvo" : "Limites salvos") + " para " + mesNome(T.mes) + ". Os meses seguintes usam esses valores até terem os deles.", "CNPJs", "sucesso");
        await render(C);
      } catch (e) { err.hidden = false; err.textContent = e.message || String(e); bt.disabled = false; bt.textContent = "Salvar limites"; }
    });
  }

  function desenhar(C) {
    const { esc, brl, S } = C, d = T.dados || {}, lista = d.cnpjs || [], r = d.regras || {};
    const box = document.getElementById("finConteudo");
    const nomeDe = (id) => (lista.find((c) => c.id === id) || {}).razao_social;
    // (28/11) ao abrir a aba sempre vem um CNPJ selecionado: o primeiro da lista (a ordem da prioridade)
    if (T.sel && !lista.some((c) => c.id === T.sel)) T.sel = null;
    if (!T.sel && lista.length) T.sel = lista[0].id;
    const cartao = (c, i) => {
      const ag = [c.id === d.recebendo_agora ? '<span class="fcn-tag rec">Recebendo agora</span>' : "", c.id === d.pagando_agora ? '<span class="fcn-tag pag">Pagando agora</span>' : ""].join("");
      const contas = (c.contas || []).length ? c.contas.map((k) => '<span class="fcn-conta">' + C.logoContaHtml(k, "peq") + esc(k.nome) + (k.ativo ? "" : " (inativa)") + "</span>").join("") : '<span class="fcn-sem-conta">Sem conta ligada: não recebe nem paga</span>';
      return '<article class="fcn-card' + (c.ativo ? "" : " inativo") + (T.sel === c.id ? " sel" : "") + '" data-id="' + c.id + '" tabindex="0" title="Ver os pedidos deste CNPJ">' +
        '<header><span class="fcn-prio" title="Prioridade">' + (i + 1) + 'º</span><div class="fcn-tit"><b>' + esc(c.razao_social) + "</b><small>CNPJ " + esc(fmtCnpj(c.cnpj)) + (c.ativo ? "" : " · inativo") + "</small></div>" + ag + "</header>" +
        '<div class="fcn-contas">' + contas + "</div>" +
        '<div class="fcn-meds">' + medidor(C, "Entrou no mês", c.entrou, c.entrada_min, c.entrada_max, "ent") + medidor(C, "Saiu no mês", c.saiu, c.saida_min, c.saida_max, "sai") + "</div>" +
        '<div class="fcn-info">' + (Number(c.reservado) > 0 ? '<span>Reservado em QR aberto <b>' + brl(c.reservado) + '</b></span>' : "") +
          '<span>' + (Number(c.pedidos) || 0) + ' pedido(s) preso(s) a este CNPJ' + (Number(c.a_receber) > 0 ? ' · <b>' + brl(c.a_receber) + '</b> ainda a receber' : "") + '</span>' +
          ((c.contas || []).length && !(c.contas || []).some((k) => k.gateway) ? '<span class="fcn-sem-gw">A conta não tem gateway conectado: o cliente não consegue pagar por PIX no link (conecte em Gateways)</span>' : "") + '</div>' +
        (c.observacoes ? '<p class="fcn-obs">' + esc(c.observacoes) + "</p>" : "") +
        '<footer><button type="button" class="fin-btn peq claro" data-sub="' + c.id + '"' + (i === 0 ? " disabled" : "") + ' title="Subir na prioridade">↑</button><button type="button" class="fin-btn peq claro" data-desce="' + c.id + '"' + (i === lista.length - 1 ? " disabled" : "") + ' title="Descer na prioridade">↓</button><span class="fin-esp"></span><button type="button" class="fin-btn peq claro" data-editar="' + c.id + '">Editar</button><button type="button" class="fin-btn peq verm" data-excluir="' + c.id + '">Excluir</button></footer></article>';
    };
    box.innerHTML =
      '<div class="fin-barra-ferr fin-barra-uma"><nav class="fin-subabas fcn-telas" role="tablist"><button type="button" role="tab" data-fcn-tela="cnpjs" class="' + (T.tela === "cnpjs" ? "ativa" : "") + '" aria-selected="' + (T.tela === "cnpjs") + '">CNPJs</button><button type="button" role="tab" data-fcn-tela="limites" class="' + (T.tela === "limites" ? "ativa" : "") + '" aria-selected="' + (T.tela === "limites") + '">Limites</button><button type="button" role="tab" data-fcn-tela="regras" class="' + (T.tela === "regras" ? "ativa" : "") + '" aria-selected="' + (T.tela === "regras") + '">Regras</button></nav>' +
      (T.tela !== "regras" ? '<label class="fcn-mes">Mês<input type="month" id="fcnMes" value="' + esc(T.mes) + '"></label>' : "") + (T.tela === "cnpjs" ? '<span class="fin-esp"></span><button type="button" class="fin-btn" id="fcnNovo">+ Novo CNPJ</button>' : "") + "</div>" +
      (T.tela === "regras" ? regrasHtml(esc, r) : T.tela === "limites" ? limitesHtml(C, lista) : lista.length ? '<div class="fcn-grade">' + lista.map(cartao).join("") + '</div><section id="fcnPedidos" class="fcn-peds"' + (T.sel ? "" : " hidden") + "></section>" : '<div class="fin-vazio">Nenhum CNPJ cadastrado. Cadastre cada CNPJ com a conta dele e a prioridade; o mínimo e o máximo do mês ficam na aba Limites.</div>') +
      "";

    box.querySelectorAll("[data-fcn-tela]").forEach((b) => b.addEventListener("click", () => { T.tela = b.dataset.fcnTela; desenhar(C); }));
    document.getElementById("fcnMes")?.addEventListener("change", (e) => { if (e.target.value) { T.mes = e.target.value; render(C); } });
    document.getElementById("fcnNovo")?.addEventListener("click", () => editar(C, null));
    box.querySelectorAll(".fcn-card").forEach((a) => {
      const abrir = (e) => { if (e.target.closest("button, a, input, select")) return; if (T.sel === a.dataset.id) return; T.sel = a.dataset.id; desenhar(C); }; // (28/11) sempre um selecionado: clicar no já escolhido não fecha
      a.addEventListener("click", abrir);
      a.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === a) { e.preventDefault(); abrir(e); } });
    });

    if (T.sel) pedidos(C, lista.find((c) => c.id === T.sel));
    box.querySelectorAll("[data-editar]").forEach((b) => b.addEventListener("click", () => editar(C, b.dataset.editar)));
    box.querySelectorAll("[data-excluir]").forEach((b) => b.addEventListener("click", () => excluir(C, b.dataset.excluir)));
    const mover = async (id, dir) => {
      const ids = lista.map((c) => c.id), i = ids.indexOf(id), j = i + dir;
      if (j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      try { await C.rpc("fin_cnpj_ordenar", { p_empresa: S.emp, p_ids: ids }); await render(C); } catch (e) { C.avisar(e.message, "CNPJs", "erro"); }
    };
    box.querySelectorAll("[data-sub]").forEach((b) => b.addEventListener("click", () => mover(b.dataset.sub, -1)));
    box.querySelectorAll("[data-desce]").forEach((b) => b.addEventListener("click", () => mover(b.dataset.desce, 1)));
    if (T.tela === "limites") ligarLimites(C, lista);
    box.querySelectorAll("[data-regra]").forEach((b) => b.addEventListener("click", async () => {
      const novo = { ...r, [b.dataset.regra]: b.dataset.v === "1" };
      if (!!r[b.dataset.regra] === novo[b.dataset.regra]) return;
      try { await C.rpc("fin_cnpj_regras_salvar", { p_empresa: S.emp, p_regras: novo }); T.dados.regras = novo; desenhar(C); C.avisar("Regra salva.", "CNPJs", "sucesso"); }
      catch (e) { C.avisar(e.message, "CNPJs", "erro"); }
    }));
  }

  // Pedidos do CNPJ escolhido (clicar no cartão): os presos que ainda faltam receber e os que já pagaram nas contas dele
  async function pedidos(C, cnpj) {
    const el = document.getElementById("fcnPedidos"); if (!el || !cnpj) return;
    const { esc, brl, dataBr } = C;
    if (!T.peds[cnpj.id]) {
      el.innerHTML = '<div class="fin-vazio">Carregando os pedidos…</div>';
      try { T.peds[cnpj.id] = await C.rpc("fin_cnpj_pedidos", { p_empresa: C.S.emp, p_cnpj: cnpj.id }) || []; }
      catch (e) { el.innerHTML = '<div class="fin-vazio">Não foi possível carregar os pedidos: ' + esc(e.message || e) + "</div>"; return; }
      if (T.sel !== cnpj.id) return;
    }
    const todos = T.peds[cnpj.id];
    const presos = todos.filter((p) => p.preso && Number(p.aberto) > 0.005);
    const pagos = todos.filter((p) => Number(p.recebido_cnpj) > 0.005);
    const lista = T.aba === "pagos" ? pagos : presos;
    const foto = (p) => { const ini = String(p.cliente || "").split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase() || "?";
      return '<span class="fin-cli-foto peq"><i>' + esc(ini) + "</i>" + (p.foto ? '<img src="' + esc(p.foto) + '" alt="" loading="lazy" onerror="this.remove()">' : "") + "</span>"; };
    const soma = (arr, k) => arr.reduce((t, p) => t + Number(p[k] || 0), 0);
    const linha = (p) => {
      const quit = Number(p.aberto) <= 0.005;
      const sit = T.aba === "pagos"
        ? (quit ? '<span class="fin-status recebido">Quitado</span>' : '<span class="fin-status aberto">Falta ' + brl(p.aberto) + "</span>") + (p.preso ? "" : '<small class="fcn-ped-obs">Não está preso a este CNPJ</small>')
        : '<span class="fin-status aberto">Falta ' + brl(p.aberto) + "</span>" + (p.proximo_vencimento ? '<small class="fcn-ped-obs">Próximo vencimento ' + dataBr(p.proximo_vencimento) + "</small>" : "");
      return "<tr><td>" + '<span class="fin-num-card">' + esc(p.numero || "—") + "</span></td>" +
        '<td class="fin-quem"><div class="fin-quem-foto">' + foto(p) + "<div>" + esc(p.cliente || "—") + '<small class="fin-linha-meta">' + esc(p.local || "") + "</small></div></div></td>" +
        "<td>" + (p.evento ? dataBr(p.evento) : "—") + "</td>" +
        '<td class="num">' + brl(p.valor) + "</td>" +
        '<td class="num"><b>' + brl(p.recebido_cnpj) + "</b>" + (p.ultimo_recebimento ? '<small class="fcn-ped-obs">último em ' + dataBr(p.ultimo_recebimento) + "</small>" : "") +
          (Number(p.recebido_outros) > 0.005 ? '<small class="fcn-ped-obs">+ ' + brl(p.recebido_outros) + " em outras contas</small>" : "") + "</td>" +
        "<td>" + sit + "</td>" +
        '<td class="num"><a class="fin-btn peq claro" href="../Comercial/Pedidos/pedido.html?pedido=' + encodeURIComponent(p.pedido_id) + '&modo=editar">Abrir pedido</a></td></tr>';
    };
    el.innerHTML = '<header class="fcn-peds-topo"><div><h3 class="fcn-h3">Pedidos · ' + esc(cnpj.razao_social) + "</h3></div>" +
      '<div class="fcn-peds-abas" role="tablist"><button type="button" role="tab" data-fcn-aba="presos" aria-selected="' + (T.aba !== "pagos") + '" class="' + (T.aba !== "pagos" ? "ativa" : "") + '">Presos · faltam receber <b>' + presos.length + "</b></button>" +
      '<button type="button" role="tab" data-fcn-aba="pagos" aria-selected="' + (T.aba === "pagos") + '" class="' + (T.aba === "pagos" ? "ativa" : "") + '">Já pagaram neste CNPJ <b>' + pagos.length + "</b></button></div>" +
      "</header>" +
      (lista.length
        ? '<div class="fcn-peds-resumo">' + (T.aba === "pagos" ? "Recebido neste CNPJ <b>" + brl(soma(lista, "recebido_cnpj")) + "</b>" : "Ainda a receber <b>" + brl(soma(lista, "aberto")) + "</b>") + "</div>" +
          '<div class="fin-tabela-wrap"><table class="fin-tabela fcn-peds-tab"><thead><tr><th>Pedido</th><th>Cliente</th><th>Evento</th><th class="num">Valor do pedido</th><th class="num">Recebido neste CNPJ</th><th>Situação</th><th></th></tr></thead><tbody>' + lista.map(linha).join("") + "</tbody></table></div>"
        : '<div class="fin-vazio">' + (T.aba === "pagos" ? "Nenhum pedido pagou nas contas deste CNPJ ainda." : "Nenhum pedido preso a este CNPJ com valor a receber.") + "</div>");
    el.hidden = false;
    el.querySelectorAll("[data-fcn-aba]").forEach((b) => b.addEventListener("click", () => { T.aba = b.dataset.fcnAba; pedidos(C, cnpj); }));
  }

  function editar(C, id) {
    const { esc, S } = C, lista = (T.dados && T.dados.cnpjs) || [];
    const c = id ? lista.find((x) => x.id === id) : { ativo: true, entrada_min: 0, saida_min: 0, contas: [] };
    const minha = (c.contas || [])[0]?.id || "";
    const contas = (S.contas || []).filter((k) => k.tipo !== "caixa" && (k.ativo || k.id === minha) && (!k.cnpj_id || k.cnpj_id === id));
    const outrasLigadas = (S.contas || []).filter((k) => k.cnpj_id && k.cnpj_id !== id).length;
    C.modal(id ? "Editar CNPJ" : "Novo CNPJ",
      '<div class="fin-form">' +
      '<label class="inteiro">Razão social<input name="razao_social" value="' + esc(c.razao_social || "") + '"></label>' +
      '<label>CNPJ<input name="cnpj" data-mascara="cnpj" value="' + esc(c.cnpj || "") + '"></label>' +
      '<label>Conta que recebe e paga<select name="conta"><option value="">Sem conta</option>' + contas.map((k) => '<option value="' + k.id + '"' + (k.id === minha ? " selected" : "") + ">" + esc(k.nome) + "</option>").join("") + "</select></label>" +
      (outrasLigadas ? '<p class="fin-info inteiro">Contas já ligadas a outro CNPJ não aparecem na lista.</p>' : "") +
      '<p class="fin-info inteiro">O mínimo e o máximo de cada mês ficam na aba Limites.</p>' +
      '<label class="check"><input type="checkbox" name="ativo"' + (c.ativo ? " checked" : "") + "> CNPJ ativo</label>" +
      '<label class="inteiro">Observações<textarea name="observacoes">' + esc(c.observacoes || "") + "</textarea></label></div>",
      [{ rotulo: "Cancelar", classe: "claro", acao: C.fecharModal }, { rotulo: "Salvar", acao: async () => {
        const f = C.campos(document.getElementById("finModalCorpo"));
        const doc = String(f.cnpj || "").replace(/\D/g, "");
        if (!f.razao_social.trim()) return C.erroModal("Informe a razão social.");
        if (doc.length !== 14) return C.erroModal("Informe o CNPJ com 14 números.");
        const v = { entrada_min: c.entrada_min ?? 0, entrada_max: c.entrada_max ?? null, saida_min: c.saida_min ?? 0, saida_max: c.saida_max ?? null };
        try {
          await C.rpc("fin_cnpj_salvar", { p_empresa: S.emp, p_id: id, p_dados: { razao_social: f.razao_social.trim(), cnpj: doc, ...v, ativo: !!f.ativo, observacoes: f.observacoes || "" }, p_contas: f.conta ? [f.conta] : [] });
          C.fecharModal(); C.avisar("CNPJ salvo.", "CNPJs", "sucesso"); await C.recarregar();
        } catch (e) { C.erroModal(e.message || String(e)); }
      } }]);
  }

  async function excluir(C, id) {
    const c = ((T.dados && T.dados.cnpjs) || []).find((x) => x.id === id);
    if (!c || !(await C.confirmar("Excluir o CNPJ " + c.razao_social + "? As contas dele continuam cadastradas, só deixam de estar ligadas a um CNPJ.", "Excluir CNPJ"))) return;
    const r = await C.S.sb.from("fin_cnpjs").delete().eq("id", id).eq("empresa_id", C.S.emp);
    if (r.error) return C.avisar(r.error.message, "CNPJs", "erro");
    C.avisar("CNPJ excluído.", "CNPJs", "sucesso"); await C.recarregar();
  }

  window.FinanceiroCnpjs = { render };
})();
