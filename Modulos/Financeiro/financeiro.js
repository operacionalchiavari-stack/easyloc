/* =====================================================
   FINANCEIRO (out/2026) — baseado no Financeiro da Tecnoweld.
   Banco: supabase/migrations/20261018000100_financeiro.sql (tabelas fin_*). Toda gravação de
   título/baixa passa pelas funções fin_* (conferem a permissão); cadastros (contas, categorias,
   centros de custo) gravam direto nas tabelas.
   Pedido aprovado vira contas a receber sozinho (fin_sincronizar_pedido), cada parcela dividida
   em locação / frete / montagem, cada parte na sua conta (CNPJ + PIX) — aqui aparecem agrupadas
   por pedido, com a divisão sinalizada.
===================================================== */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const brl = (n) => (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const hoje = () => new Date().toISOString().slice(0, 10);
  const dataBr = (d) => (d ? new Date(String(d).slice(0, 10) + "T12:00:00").toLocaleDateString("pt-BR") : "-");
  const somaDias = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const num = (v) => { const t = String(v ?? "").trim(); if (!t) return 0; return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t) || 0; };
  const DIV = { locacao: "Locação", frete: "Frete", montagem: "Montagem", outro: "Outro" };
  // Pagamento do pedido (28/11/2026: sem a divisão Locação / Frete / Montagem). Contas antigas de uma divisão (pagas
  // antes da mudança) dizem de qual divisão eram.
  const parcelaTxt = (t) => t.componente === "pedido" || !DIV[t.componente] ? (Number(t.parcelas) > 1 ? "Pagamento " + t.parcela + " de " + t.parcelas : "Pagamento")
    : "Parcela " + t.parcela + "/" + t.parcelas + " · " + DIV[t.componente];
  const TIPOS_CONTA = { corrente: "Conta corrente", poupanca: "Poupança", caixa: "Caixa físico (dinheiro)", aplicacao: "Aplicação", digital: "Conta digital", gateway: "Gateway de pagamento" };
  const FORMAS = ["PIX", "Boleto", "Transferência", "Cartão de crédito", "Cartão de débito", "Dinheiro", "Cheque"];

  const S = {
    sb: null, emp: null, aba: "geral",
    contas: [], saldos: {}, cfg: {}, cats: [], ccs: [], receber: [], pagar: [], fornecedores: [], clientes: [], pedidos: {},
    cartoes: [], faturas: [], fechParcelas: [], fotoFree: {},
    filtroR: { busca: "", status: "abertos", div: "", conta: "" }, filtroP: { busca: "", status: "abertos", cat: "", conta: "", prazo: "" },
    concConta: "", dre: { ini: null, fim: null }
  };

  function avisar(msg, titulo = "Financeiro", tipo = "aviso") { window.alerta ? window.alerta(msg, titulo, tipo) : alert(msg); }
  async function confirmar(msg, titulo = "Confirmar") {
    return typeof window.confirmarGlobal === "function" ? window.confirmarGlobal(msg, titulo, { confirmarTexto: "Confirmar", cancelarTexto: "Voltar", tipo: "warning" }) : confirm(msg);
  }
  async function rpc(nome, args) {
    const { data, error } = await S.sb.rpc(nome, args);
    if (error) throw new Error(error.message || "Erro no financeiro");
    return data;
  }
  async function todos(tabela, colunas, ajustar) {
    const out = [];
    for (let de = 0; ; de += 1000) {
      let q = S.sb.from(tabela).select(colunas).eq("empresa_id", S.emp).range(de, de + 999);
      if (ajustar) q = ajustar(q);
      const { data, error } = await q;
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    return out;
  }

  function periodoTitulos() {
    return S.periodoTitulos || (S.periodoTitulos = new Date().toLocaleDateString('sv-SE').slice(0, 7));
  }
  function limitarHistorico(q) {
    if (!q.or) return q;
    const ini = periodoTitulos() + '-01', fim = mesFim(ini);
    return q.or('and(status.neq.cancelado,aberto.gt.0.005),and(vencimento.gte.' + ini + ',vencimento.lte.' + fim + '),and(programado_para.gte.' + ini + ',programado_para.lte.' + fim + ')');
  }
  async function completarGrupos(receber) {
    // A partial payment history must never change a group's total or remaining balance.
    const pedidos = [...new Set(receber.map(t => t.pedido_id).filter(Boolean))];
    const grupos = [...new Set(receber.filter(t => !t.pedido_id).map(t => t.grupo).filter(Boolean))];
    const rows = new Map(receber.map(t => [t.id, t]));
    for (const [field, ids] of [['pedido_id', pedidos], ['grupo', grupos]]) {
      for (let i = 0; i < ids.length; i += 100) {
        for (const row of await todos('fin_receber', '*', q => q.in(field, ids.slice(i, i + 100)).order('id'))) rows.set(row.id, row);
      }
    }
    return [...rows.values()];
  }
  function mostrarPeriodoHistorico() {
    const precisa = ['recebidos', 'pagos'].includes(S.aba) || S.aba === 'receber' && ['todos', 'cancelados'].includes(S.filtroR.status) || S.aba === 'pagar' && ['todos', 'cancelados'].includes(S.filtroP.status);
    let bar = $('finPeriodoHistorico');
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'finPeriodoHistorico'; bar.className = 'fin-barra-ferr';
      bar.innerHTML = '<label>Histórico por vencimento <input type="month" id="finHistoricoMes"></label><small>Escolha o mês para consultar contas encerradas. Contas em aberto continuam disponíveis.</small>';
      $('finConteudo').before(bar);
      bar.querySelector('input').addEventListener('change', async e => { if (!/^\d{4}-\d{2}$/.test(e.target.value)) return; S.periodoTitulos = e.target.value; e.target.disabled = true; try { await recarregar(); } finally { e.target.disabled = false; } });
    }
    bar.hidden = !precisa;
    bar.style.display = precisa ? '' : 'none';
    if (bar.querySelector('input').value !== periodoTitulos()) bar.querySelector('input').value = periodoTitulos();
  }

  // ---------------------------------------------------------------- dados
  async function carregar() {
    S.carga = (S.carga || 0) + 1;
    await rpc("fin_preparar", { p_empresa: S.emp });
    const [contas, cfg, cats, ccs, receberInicial, pagar, saldos, forn, cli] = await Promise.all([
      todos("fin_contas", "*", (q) => q.order("nome")),
      S.sb.from("fin_config").select("*").eq("empresa_id", S.emp).maybeSingle().then((r) => r.data || {}),
      todos("fin_categorias", "*", (q) => q.order("ordem")),
      todos("fin_centros_custo", "*", (q) => q.order("nome")),
      todos("fin_receber", "*", (q) => limitarHistorico(q).order("vencimento").order('id')),
      todos("fin_pagar", "*", (q) => limitarHistorico(q).order("vencimento").order('id')),
      rpc("fin_saldos", { p_empresa: S.emp }),
      todos("fornecedores", "id,nome_razao_social,nome_fantasia,documento,foto_url", (q) => q.order("nome_razao_social")).catch(() => todos("fornecedores", "id,nome_razao_social,nome_fantasia,documento", (q) => q.order("nome_razao_social"))).catch(() => []),
      todos("clientes_empresas", "id,nome_razao,cpf_cnpj,catalogo_logo_url", (q) => q.order("nome_razao")).catch(() => todos("clientes_empresas", "id,nome_razao,cpf_cnpj", (q) => q.order("nome_razao"))).catch(() => [])
    ]);
    const receber = await completarGrupos(receberInicial);
    S.contas = contas; S.cfg = cfg; S.cats = cats; S.ccs = ccs; S.receber = receber; S.pagar = pagar;
    // alterações de data pedidas pelo Comercial fora do limite (28/11/2026)
    S.reagPend = await todos("comercial_reagendamentos", "*", (q) => q.eq("status", "pendente").order("solicitado_em")).catch(() => []);
    // Baixa manual (Parâmetros > Financeiro, nov/2026): sem ela, recebimento e pagamento só pela conciliação em Bancos.
    S.baixaManual = await S.sb.from("empresa_financeiro").select("baixa_manual_receber,baixa_manual_pagar").eq("empresa_id", S.emp).maybeSingle().then((r) => r.data || {}).catch(() => ({}));
    S.fornecedores = forn; S.clientes = cli;
    // cartões de crédito e faturas (Conciliações → Cartões) e parcelas dos fechamentos de parceiros (aba Fechamentos)
    S.complementosProntos = false;
    // recebimentos previstos (nov/2026): parcelas dos pedidos em pré-reserva e em orçamento (ainda não são contas a receber)
    S.prevLista = await rpc("fin_recebimentos_previstos", { p_empresa: S.emp }).catch(() => []) || [];
    S.saldos = {}; (saldos || []).forEach((s) => { S.saldos[s.conta_id] = Number(s.saldo) || 0; });
    S.recebidoEm = {};
    const baixas = [], receberIds = receber.map(t => t.id);
    for (let i = 0; i < receberIds.length; i += 150) baixas.push(...await todos("fin_baixas", "receber_id,data,estornado_em", q => q.in('receber_id', receberIds.slice(i, i + 150))).catch(() => []));
    baixas.forEach((b) => { if (b.estornado_em || !b.receber_id) return; const d = String(b.data || "").slice(0, 10); if (d > (S.recebidoEm[b.receber_id] || "")) S.recebidoEm[b.receber_id] = d; });
    const ids = [...new Set(receber.map((r) => r.pedido_id).filter(Boolean))];
    S.pedidos = {};
    for (let i = 0; i < ids.length; i += 100) {
      const { data } = await S.sb.from("separacoes_pedidos").select("id,numero_pedido,cliente_id,cliente_nome,tipo_evento,data_evento,data_evento_fim,data_entrega,data_coleta,local_nome,valor_total,status_comercial,obs_fin:observacoes->>financeiro").in("id", ids.slice(i, i + 100));
      (data || []).forEach((p) => { S.pedidos[p.id] = p; });
    }
    // CNPJ de cada pedido (28/11/2026): escolhido no primeiro pagamento pelo link ou quando o pedido vira Reservado
    S.cnpjPedido = {};
    for (let i = 0; i < ids.length; i += 200) {
      try { ((await rpc("fin_pedidos_cnpj", { p_empresa: S.emp, p_pedidos: ids.slice(i, i + 200) })) || []).forEach((x) => { S.cnpjPedido[x.pedido_id] = x; }); } catch (e) { console.error(e); break; }
    }
    // bolinha de Conciliações (nov/2026): conta os lançamentos do extrato ainda sem conciliar já ao abrir o Financeiro,
    // não só quando a aba é aberta
    try { S.bancosPend = ((await rpc("fin_bancos_resumo", { p_empresa: S.emp })) || []).reduce((s, r) => s + Number(r.pendentes || 0), 0); } catch (e) { console.error(e); }
    contadores();
  }


  async function lerIds(tabela, colunas, campo, ids) {
    const result=[]; ids=[...new Set(ids.filter(Boolean))];
    for(let i=0;i<ids.length;i+=100)result.push(...await todos(tabela,colunas,q=>q.in(campo,ids.slice(i,i+100)).order('id')));
    return result;
  }
  async function carregarComplementos(aba) {
    if(!['pagar','pagos','fechamentos','bancos','contas','conciliacao','gateways'].includes(aba))return;
    if(S.complementosProntos)return S.complementosProntos;
    const generation = S.carga;
    S.complementosProntos = (async()=>{
      const [cartoes,faturas,seed,freelancers]=await Promise.all([
        todos('fin_cartoes','*',q=>q.order('nome')).catch(()=>[]),
        lerIds('fin_cartao_faturas','id,cartao_id,vencimento,virada,conferida_em,valor_banco','id',S.pagar.map(t=>t.fatura_id)).catch(()=>[]),
        lerIds('fin_fechamento_parcelas','id,numero,vencimento,valor,fechamento_id','id',S.pagar.map(t=>t.fechamento_parcela_id)).catch(()=>[]),
        lerIds('logistica_fechamentos','id,pagar_id,free_id','pagar_id',S.pagar.filter(t=>t.origem==='free').map(t=>t.id)).catch(()=>[])
      ]);
      const ids=seed.map(p=>p.fechamento_id);
      const [parcelas,fechamentos,fotos]=await Promise.all([
        lerIds('fin_fechamento_parcelas','id,numero,vencimento,valor,fechamento_id','fechamento_id',ids).catch(()=>[]),
        lerIds('fin_fechamentos','id,referencia,nf_numero,nf_arquivo_url,status','id',ids).catch(()=>[]),
        lerIds('free_cadastros','id,foto_url','id',freelancers.map(t=>t.free_id)).catch(()=>[])
      ]);
      if (generation !== S.carga) return;
      const totals=new Map(),meta=new Map(fechamentos.map(f=>[f.id,f]));parcelas.forEach(p=>totals.set(p.fechamento_id,(totals.get(p.fechamento_id)||0)+1));
      S.cartoes=cartoes;S.faturas=faturas;S.fechParcelas=parcelas.map(p=>({...p,...Object.fromEntries(['referencia','nf_numero','nf_arquivo_url'].map(k=>[k,meta.get(p.fechamento_id)?.[k]||''])),total:totals.get(p.fechamento_id)}));
      const porPessoa=new Map(fotos.map(p=>[p.id,p.foto_url]));S.fotoFree=Object.fromEntries(freelancers.filter(f=>f.pagar_id&&porPessoa.has(f.free_id)).map(f=>[f.pagar_id,porPessoa.get(f.free_id)]));
    })().catch(e=>{S.complementosProntos=false;throw e;});
    return S.complementosProntos;
  }

  // Ponto de equilíbrio (dez/2026): olha 7 meses inteiros por competência. O carregamento normal só traz o que está em
  // aberto e o que vence no mês, então os meses passados apareciam quase zerados. Lê o histórico à parte, sem mexer em S.
  async function dadosDoPonto() {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 6);
    const ini = d.toLocaleDateString("sv-SE"), fim = mesFim(new Date().toLocaleDateString("sv-SE").slice(0, 7) + "-01");
    const [rec, pag] = await Promise.all(["fin_receber", "fin_pagar"].map((t) => todos(t, "*", (q) => q.gte("competencia", ini).lte("competencia", fim).order("id"))));
    const junta = (a, b) => [...new Map(a.concat(b).map((t) => [t.id, t])).values()];
    const pedidos = { ...S.pedidos }, faltam = rec.map((t) => t.pedido_id).filter((id) => id && !pedidos[id]);
    (await lerIds("separacoes_pedidos", "id,numero_pedido,cliente_id,cliente_nome,tipo_evento,data_evento,data_evento_fim,data_entrega,data_coleta,local_nome,valor_total,status_comercial,obs_fin:observacoes->>financeiro", "id", faltam)).forEach((p) => { pedidos[p.id] = p; });
    return { ...S, receber: junta(rec, S.receber), pagar: junta(pag, S.pagar), pedidos };
  }

  const conta = (id) => S.contas.find((c) => c.id === id);
  // observação do Comercial para o Financeiro (21/12/2026): observacoes.financeiro do pedido (texto)
  const obsFin = (p) => { const v = String((p && p.obs_fin) || "").trim(); return /^[{[]/.test(v) ? "" : v; };
  // Número do pedido no card vermelho da Central de Pedidos (nov/2026)
  const numeroPedidoCard = (n) => '<span class="fin-num-card" title="Pedido ' + esc(n || "") + '">' + esc(n || "—") + "</span>";
  // Foto de quem recebe no A pagar (nov/2026): fornecedor (cadastro de fornecedores), decorador do BV (cadastro de cliente:
  // na conta de BV o fornecedor_id é o id do cliente) ou freelancer (cadastro do freelancer); sem foto, iniciais.
  function fotoFavorecido(t, cls = "peq") {
    const nome = String(t.fornecedor_nome || "").trim();
    let url = null;
    if (t.origem === "bv") url = (S.clientes || []).find((c) => c.id === t.fornecedor_id)?.catalogo_logo_url;
    else if (t.origem === "free") url = S.fotoFree?.[t.id];
    else url = (S.fornecedores || []).find((f) => f.id === t.fornecedor_id)?.foto_url;
    const ini = nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";
    return '<span class="fin-cli-foto ' + cls + '" title="' + esc(nome) + '"><i>' + esc(ini) + "</i>" + (url ? '<img src="' + esc(url) + '" alt="" loading="lazy" onerror="this.remove()">' : "") + "</span>";
  }
  // Foto do cliente (nov/2026): a do catálogo (clientes_empresas.catalogo_logo_url), pelo cliente_id ou pelo nome; sem foto, iniciais.
  function fotoCliente(ped, t, cls = "") {
    const id = ped?.cliente_id || t?.cliente_id, nome = String(ped?.cliente_nome || t?.cliente_nome || "").trim();
    const c = (S.clientes || []).find((x) => id && x.id === id) || (nome ? (S.clientes || []).find((x) => String(x.nome_razao || "").trim().toLowerCase() === nome.toLowerCase()) : null);
    const ini = (nome || c?.nome_razao || "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";
    return '<span class="fin-cli-foto ' + cls + '" title="' + esc(nome || c?.nome_razao || "") + '"><i>' + esc(ini) + "</i>" + (c?.catalogo_logo_url ? '<img src="' + esc(c.catalogo_logo_url) + '" alt="" loading="lazy" onerror="this.remove()">' : "") + "</span>";
  }
  const cat = (id) => S.cats.find((c) => c.id === id);
  // (nov/2026, trazido da Tecnoweld) parcela no cartão: mostra o cartão e a fatura; ela é paga junto com a fatura (conciliação do banco)
  const cartaoTag = (t) => { if (!t.cartao_id) return ""; const c = (S.cartoes || []).find((x) => x.id === t.cartao_id);
    return '<small class="fin-cartao-tag" title="Paga junto com a fatura do cartão (Conciliações → Cartões)">💳 ' + esc((c?.nome || "Cartão") + (c?.final ? " final " + c.final : "")) + " · fatura " + dataBr(t.vencimento) + (t.cartao_compra_em ? " · compra " + dataBr(t.cartao_compra_em) : "") + "</small>"; };
  // mesma regra do banco (fin_cartao_datas): compra no dia em que vira ou depois vai para a fatura seguinte
  function cartaoVencimento(c, compra, parcela) {
    const d = new Date(compra + "T12:00:00"), ult = (y, m) => new Date(y, m + 1, 0).getDate();
    let y = d.getFullYear(), m = d.getMonth();
    if (d.getDate() >= Math.min(c.dia_virada, ult(y, m))) m += 1;
    m += Math.max(1, parcela) - 1;
    if (!(c.dia_vencimento > c.dia_virada)) m += 1;
    const dv = new Date(y, m, 1); y = dv.getFullYear(); m = dv.getMonth();
    return y + "-" + String(m + 1).padStart(2, "0") + "-" + String(Math.min(c.dia_vencimento, ult(y, m))).padStart(2, "0");
  }
  const vencido = (t) => ["aberto", "parcial", "pendente", "aprovado", "programado"].includes(t.status) && (t.programado_para || t.vencimento) < hoje();
  // Aviso de vencimento em A receber (out/2026): bolinha piscando ao lado da data. Até 3 dias (e vencido) em vermelho,
  // até 7 dias em amarelo. Usa a data local: hoje() é em UTC e viraria o dia às 21h no Brasil.
  function diasParaVencer(t) {
    if (["recebido", "cancelado"].includes(t.status) || !(Number(t.aberto) > 0.005) || !t.vencimento) return null;
    const dia = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
    return Math.round((dia(String(t.vencimento).slice(0, 10)) - dia(new Date().toLocaleDateString("sv-SE"))) / 86400000);
  }
  // Abas rápidas de A receber: cada conta em aberto cai em uma só
  const PRAZOS = [["vencidos", "Vencidos", (d) => d < 0], ["semana", "Próximos 7 dias", (d) => d >= 0 && d <= 7]];
  const noPrazo = (t, chave) => { const d = diasParaVencer(t); return d !== null && PRAZOS.find(([k]) => k === chave)[2](d); };
  // A pagar (nov/2026): os mesmos atalhos de vencimento de A receber, pela data programada (senão o vencimento)
  function diasParaPagar(t) {
    if (["pago", "cancelado"].includes(t.status) || !(Number(t.aberto) > 0.005)) return null;
    const v = String(t.programado_para || t.vencimento || "").slice(0, 10); if (!v) return null;
    const dia = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
    return Math.round((dia(v) - dia(new Date().toLocaleDateString("sv-SE"))) / 86400000);
  }
  const noPrazoP = (t, chave) => { const d = diasParaPagar(t); return d !== null && PRAZOS.find(([k]) => k === chave)[2](d); };
  function alertaVenc(t) {
    if (S.recebidoEm?.[t.id] && Number(t.aberto) <= 0.005) return "";
    const dias = diasParaVencer(t);
    if (dias === null || dias > 7) return "";
    const txt = dias < -1 ? "Venceu há " + -dias + " dias" : dias === -1 ? "Venceu ontem" : dias === 0 ? "Vence hoje" : dias === 1 ? "Vence amanhã" : "Vence em " + dias + " dias";
    return '<span class="fin-venc-alerta ' + (dias <= 3 ? "vermelho" : "amarelo") + '" tabindex="0" role="img" aria-label="' + txt + '" data-dica="' + txt + '" data-dica-cor="' + (dias <= 3 ? "vermelho" : "amarelo") + '" data-dica2="Vencimento ' + dataBr(t.programado_para || t.vencimento) + '"><i aria-hidden="true"></i></span>';
  }
  // mesmo aviso do A receber no A pagar (pela data programada, senão o vencimento): até 3 dias e vencido em vermelho, até 7 em amarelo
  function alertaPagar(t) {
    const dias = diasParaPagar(t);
    if (dias === null || dias > 7) return "";
    const txt = dias < -1 ? "Venceu há " + -dias + " dias" : dias === -1 ? "Venceu ontem" : dias === 0 ? "Vence hoje" : dias === 1 ? "Vence amanhã" : "Vence em " + dias + " dias";
    return '<span class="fin-venc-alerta ' + (dias <= 3 ? "vermelho" : "amarelo") + '" tabindex="0" role="img" aria-label="' + txt + '" data-dica="' + txt + '" data-dica-cor="' + (dias <= 3 ? "vermelho" : "amarelo") + '" data-dica2="Vencimento ' + dataBr(t.programado_para || t.vencimento) + '"><i aria-hidden="true"></i></span>';
  }
  function statusR(t) {
    if (t.status === "cancelado") return ["cancelado", "Cancelado"];
    if (t.status === "recebido") return ["recebido", "Recebido"];
    if (vencido(t)) return ["vencido", "Vencido"];
    if (t.status === "parcial") return ["parcial", "Parcial"];
    return ["aberto", "Em aberto"];
  }
  function statusP(t) {
    if (t.status === "cancelado") return ["cancelado", "Cancelado"];
    if (t.status === "pago") return ["pago", "Pago"];
    if (t.manutencao_confirmada === false) return ["aguardando", "Aguardando serviço"];
    if (t.requer_aprovacao && t.aprovacao === "pendente") return ["aguardando", "Aguardando aprovação"];
    if (t.aprovacao === "reprovada") return ["vencido", "Reprovado"];
    if (vencido(t)) return ["vencido", "Vencido"];
    if (t.status === "parcial") return ["parcial", "Parcial"];
    if (t.status === "programado") return ["programado", "Programado " + dataBr(t.programado_para)];
    if (t.status === "aprovado") return ["aprovado", "Aprovado"];
    return ["aberto", "Pendente"];
  }
  function contadores() {
    const nR = S.receber.filter((t) => vencido(t)).length, nP = S.pagar.filter((t) => vencido(t) || (t.requer_aprovacao && t.aprovacao === "pendente" && t.status !== "cancelado")).length;
    document.querySelector('[data-cont="receber"]').textContent = nR || "";
    document.querySelector('[data-cont="pagar"]').textContent = nP || "";
    // Recebimentos previstos (nov/2026): bolinha amarela com quantos pedidos em pré-reserva/orçamento têm previsão
    const nPrev = new Set((S.prevLista || []).map((x) => x.pedido_id).filter(Boolean)).size, ePrev = document.querySelector('[data-cont="previstos"]');
    if (ePrev) { ePrev.textContent = nPrev || ""; ePrev.title = nPrev ? nPrev + " pedido(s) com recebimento previsto" : ""; }
    // pedidos do Comercial para trocar a data de uma parcela (28/11/2026)
    const nReag = (S.reagPend || []).filter((r) => S.receber.some((t) => t.id === r.receber_id)).length;
    document.querySelectorAll('[data-cont="reag"],[data-cont="reag-geral"]').forEach((e) => { e.textContent = nReag ? "⇄ " + nReag : ""; e.title = nReag ? nReag + " pedido(s) do Comercial para trocar a data de recebimento" : ""; });
    const eBan = document.querySelector('[data-cont="bancos"]');
    if (eBan && S.bancosPend != null) eBan.textContent = S.bancosPend || "";
  }
  // Agência, conta, CNPJ/CPF e chave PIX ficam cifrados no banco (cofre): a tela só mostra a máscara.
  const CAMPOS_COFRE = ["agencia", "conta", "titular_documento", "pix_chave"];
  const vis = (c, k) => { const v = c && c[k]; if (!v) return ""; if (String(v).startsWith("cofre:")) return (c.cofre_mascaras || {})[k] || "••••"; return String(v); };
  function contaHtml(id) {
    const c = conta(id);
    if (!c) return '<div class="fin-conta-cel sem">Sem conta</div>';
    return '<div class="fin-conta-cel"><b>' + esc(c.nome) + "</b><small>" + esc([vis(c, "titular_documento"), c.pix_chave ? "PIX " + vis(c, "pix_chave") : ""].filter(Boolean).join(" · ")) + "</small></div>";
  }
  const opcoesContas = (sel, vazio = "Sem conta") => '<option value="">' + vazio + "</option>" + S.contas.filter((c) => c.ativo || c.id === sel).map((c) => '<option value="' + c.id + '"' + (c.id === sel ? " selected" : "") + ">" + esc(c.nome + (c.titular_documento ? " · " + vis(c, "titular_documento") : "")) + "</option>").join("");
  const opcoesCats = (tipo, sel) => '<option value="">Sem categoria</option>' + S.cats.filter((c) => c.tipo === tipo && (c.ativo || c.id === sel)).map((c) => '<option value="' + c.id + '"' + (c.id === sel ? " selected" : "") + ">" + esc((c.codigo ? c.codigo + " " : "") + c.nome) + "</option>").join("");
  const opcoesCcs = (sel) => '<option value="">Sem centro de custo</option>' + S.ccs.filter((c) => c.ativo || c.id === sel).map((c) => '<option value="' + c.id + '"' + (c.id === sel ? " selected" : "") + ">" + esc(c.nome) + "</option>").join("");
  const opcoesFormas = (sel) => '<option value="">-</option>' + FORMAS.map((f) => "<option" + (f === sel ? " selected" : "") + ">" + f + "</option>").join("");

  // ---------------------------------------------------------------- modal
  let aoConfirmar = null;
  function modal(titulo, corpo, botoes, montar) {
    $("finModalTitulo").textContent = titulo;
    $("finModal").classList.remove("fin-modal-detalhe"); $("finModal").style.zoom = "";
    // caixa nova a cada janela: os eventos da janela anterior não podem disparar nesta
    const velho = $("finModalCorpo"), novo = velho.cloneNode(false); velho.replaceWith(novo);
    $("finModalCorpo").innerHTML = corpo;
    $("finModalRodape").innerHTML = (botoes || []).map((b, i) => '<button type="button" class="fin-btn ' + (b.classe || "") + '" data-bt="' + i + '">' + esc(b.rotulo) + "</button>").join("");
    aoConfirmar = botoes || [];
    const dlg = $("finModal");
    if (!dlg.open) dlg.showModal();
    montar?.($("finModalCorpo"));
  }
  function fecharModal() { const d = $("finModal"); if (d.open) d.close(); }
  function campos(raiz) { const o = {}; raiz.querySelectorAll("[name]").forEach((el) => { o[el.name] = el.type === "checkbox" ? el.checked : el.value; }); return o; }
  function erroModal(msg) { let e = $("finModalCorpo").querySelector(".fin-erro"); if (!e) { e = document.createElement("p"); e.className = "fin-erro"; $("finModalCorpo").appendChild(e); } e.textContent = msg; }
  async function executar(fn, ok) {
    try { await fn(); fecharModal(); if (ok) avisar(ok, "Financeiro", "sucesso"); await recarregar(); }
    catch (e) { console.error(e); erroModal(e.message || String(e)); }
  }

  // ---------------------------------------------------------------- abas
  async function recarregar() {
    S.histMes = null; // o histórico de datas do dia é lido de novo
    try { await carregar(); } catch (e) { console.error(e); mostrarAviso("Não foi possível carregar o financeiro: " + (e.message || e)); return; }
    Promise.resolve((window.FinanceiroPosicaoFinal?.atualizarIndicador || window.FinanceiroPendencias)?.(S.sb, S.emp)).catch(e => console.error('Pendências da posição final:', e));
    await pintar();
  }
  function mostrarAviso(msg) { $("finAviso").hidden = !msg; $("finAviso").textContent = msg || ""; }
  // Abas que juntam duas telas (out/2026, para caber tudo numa linha): a aba é a primeira tela e as duas partes
  // aparecem como botões pequenos logo abaixo (#finSubAbas). S.aba continua sendo o nome da tela de dentro.
  const GRUPOS_ABA = {
    // Decoradores: uma tela só, sem linha de sub-abas (Registrar crédito fica na linha da busca do decorador, nov/2026)
    // (28/11) o painel gerencial mora dentro da DRE; Lucro por evento e Ponto de equilíbrio viraram abas próprias
    dre: [["dre", "DRE"], ["plano", "Plano de contas"]], // (28/11) o painel gerencial saiu da DRE: fica só o botão que abre o Painel do CFO
    lucro: [["lucro", "Lucro por evento"]] // (28/11) "Lançar custos dos eventos" saiu a pedido (?aba=resultados ainda abre)
    // Fechamentos (Compras, sublocação, transporte) virou aba própria em nov/2026 (antes era sub-aba de A pagar)
  };
  const abaDoGrupo = (aba) => (aba === "contas" || aba === "conciliacao" || aba === "gateways") ? "bancos" : Object.keys(GRUPOS_ABA).find((g) => GRUPOS_ABA[g].some(([k]) => k === aba)) || aba;
  function pintarSubAbas() {
    const nav = $("finSubAbas"); if (!nav) return;
    const grupo = GRUPOS_ABA[abaDoGrupo(S.aba)];
    nav.hidden = !grupo;
    nav.innerHTML = (grupo && grupo.length > 1 ? grupo.map(([k, t]) => '<button type="button" data-subaba="' + k + '" class="' + (k === S.aba ? "ativa" : "") + '" aria-pressed="' + (k === S.aba) + '">' + t + "</button>").join("") : "") +
      (abaDoGrupo(S.aba) === "dre" ? '<a class="fin-btn claro fin-painel-cfo" id="finPainelCfo" href="painel-cfo.html?empresa=' + encodeURIComponent(S.emp || "") + '" target="_blank" rel="noopener">Painel gerencial ↗</a>' : "");
  }
  let pintura = 0;
  async function pintar() {
    const atual = ++pintura, aba = S.aba;
    // algo mudou no banco enquanto a pessoa estava numa aba de trabalho: relê antes de mostrar a aba nova
    if (S.desatualizado && ABAS_AO_VIVO.has(aba)) { S.desatualizado = false; S.histMes = null; try { await carregar(); } catch (e) { console.error(e); } if (atual !== pintura) return; }
    $('finConteudo').classList.toggle('fin-bv-extrato', S.aba === 'bv');
    document.querySelectorAll("#finAbas [data-aba]").forEach((b) => b.classList.toggle("ativa", b.dataset.aba === abaDoGrupo(S.aba)));
    pintarSubAbas();
    try { await Promise.all([window.FinanceiroRecursos?.(aba),carregarComplementos(aba)]); }
    catch (e) { if (atual === pintura) mostrarAviso(e.message); return; }
    if (atual !== pintura || aba !== S.aba) return;
    mostrarPeriodoHistorico();
    $('finConteudo').classList.toggle('fin-bv-extrato', S.aba === 'bv');
    document.querySelectorAll("#finAbas [data-aba]").forEach((b) => b.classList.toggle("ativa", b.dataset.aba === abaDoGrupo(S.aba)));
    pintarSubAbas();
    const ger = (modo, dados) => window.FinanceiroGerencial.render({ S: dados || S, esc, brl, dataBr, modal, fecharModal, avisar, rpc, modo, fotoCliente, irPara: (aba) => { S.aba = aba; pintar(); } });
    const f = { geral: pintarGeral, gerencial: () => { S.aba = "dre"; pintar(); } /* ?aba=gerencial antigo cai na DRE */, lucro: () => ger("lucro"), ponto: async () => { const dados = await dadosDoPonto(); if (atual === pintura) return ger("ponto", dados); }, receber: () => { if (S.filtroR.status === "recebidos") S.filtroR = { ...S.filtroR, status: "abertos" }; return pintarReceber(); }, recebidos: () => { S.filtroR = { ...S.filtroR, status: "recebidos", prazo: "" }; return pintarReceber(); }, previstos: pintarPrevistos, pagar: () => { if (S.filtroP.status === "pagos") S.filtroP = { ...S.filtroP, status: "abertos" }; return pintarPagar(); }, pagos: () => { S.filtroP = { ...S.filtroP, status: "pagos", prazo: "" }; return pintarPagar(); }, fechamentos: () => window.FinanceiroFechamentos.render(ctxClara()), bv: () => window.FinanceiroBV.render({ S, rpc, brl, esc, dataBr, card, recarregar, registrarCredito }), resultados: () => window.FinanceiroGestao.resultados({ S, rpc, brl, esc, dataBr, recarregar }), posicao: () => window.FinanceiroPosicaoFinal.render({ S, rpc, brl, esc, dataBr, recarregar }), bancos: pintarConciliacao, cnpjs: () => window.FinanceiroCnpjs.render(ctxClara()), clara: () => window.FinanceiroClara.chat(ctxClara()), gateways: () => { window.FinanceiroClara?.irPara?.("gateways"); S.aba = "bancos"; return pintarConciliacao(); }, contas: pintarConciliacao, conciliacao: pintarConciliacao, dre: pintarDre, plano: pintarPlano }[S.aba];
    try { await f(); } catch (e) { if (atual === pintura) { console.error(e); $("finConteudo").innerHTML = '<div class="fin-vazio">Erro: ' + esc(e.message || e) + "</div>"; } }
  }

  // ---------------------------------------------------------------- recebimentos previstos
  // Aba "Recebimentos previstos" (nov/2026, igual à Tecnoweld): uma linha por parcela dos pedidos em pré-reserva e em
  // orçamento, em ordem de vencimento, em amarelo. Quando o pedido vira Reservado, as parcelas vão para A receber.
  async function pintarPrevistos() {
    try { S.prevLista = (await rpc("fin_recebimentos_previstos", { p_empresa: S.emp })) || []; contadores(); }
    catch (e) { $("finConteudo").innerHTML = '<div class="fin-vazio">Não foi possível carregar: ' + esc(e.message) + "</div>"; return; }
    S.prevFiltro = S.prevFiltro || { busca: "", sit: "", ini: "", fim: "" };
    // dados do pedido (cliente, local, entrega, coleta) para a tabela ficar igual à de A receber (nov/2026)
    const faltam = [...new Set(S.prevLista.map((x) => x.pedido_id).filter((id) => id && !S.pedidos[id]))];
    for (let i = 0; i < faltam.length; i += 100) {
      const { data } = await S.sb.from("separacoes_pedidos").select("id,numero_pedido,cliente_id,cliente_nome,tipo_evento,data_evento,data_evento_fim,data_entrega,data_coleta,local_nome,valor_total,status_comercial,obs_fin:observacoes->>financeiro").in("id", faltam.slice(i, i + 100));
      (data || []).forEach((p) => { S.pedidos[p.id] = p; });
    }
    desenharPrevistos();
  }
  function desenharPrevistos() {
    const box = $("finConteudo"), f = S.prevFiltro, hj = hoje(), b = f.busca.trim().toLowerCase();
    const base = (S.prevLista || []).filter((x) => { const d = String(x.dia || "").slice(0, 10);
      return (!b || [x.pedido_numero, x.cliente_nome, S.pedidos[x.pedido_id]?.local_nome].join(" ").toLowerCase().includes(b)) && (!f.ini || d >= f.ini) && (!f.fim || (d && d <= f.fim)); });
    const conta = (sit) => base.filter((x) => !sit || x.situacao === sit);
    const lista = conta(f.sit).sort((a, c) => String(a.dia || "9999").localeCompare(String(c.dia || "9999")) || String(a.pedido_numero).localeCompare(String(c.pedido_numero), "pt-BR", { numeric: true }) || a.parcela - c.parcela);
    const total = lista.reduce((t, x) => t + Number(x.valor || 0), 0), pedidos = new Set(lista.map((x) => x.pedido_id)).size;
    const chip = (k, rot) => { const n = new Set(conta(k).map((x) => x.pedido_id)).size; return '<button type="button" class="fin-prazo' + (f.sit === k ? " ativa" : "") + '" data-prev-sit="' + k + '" aria-pressed="' + (f.sit === k) + '">' + rot + '<span class="fin-prev-n">' + n + "</span></button>"; };
    // mesmas colunas de A receber › por data: Pedido (card vermelho) · Cliente (foto + evento) · Local (nov/2026)
    const linha = (x) => { const d = String(x.dia || "").slice(0, 10), vencida = d && d < hj, ped = S.pedidos[x.pedido_id] || null;
      const meta = ped ? metaPedido(ped).filter((m) => m !== ped.local_nome) : ["Evento " + (x.data_evento ? dataBr(x.data_evento) : "—")];
      return "<tr><td><b>" + (d ? dataBr(d) : "Sem data") + '</b><small class="fin-parcela-venc">' + (x.sem_parcelas ? "Data do evento" : x.parcelas > 1 ? "Pagamento " + x.parcela + " de " + x.parcelas : "Pagamento") + "</small>" + (vencida ? '<span class="fin-venc-alerta vermelho"><i aria-hidden="true"></i>Já deveria ter entrado</span>' : "") + "</td>" +
        '<td class="fin-num-ped">' + numeroPedidoCard(x.pedido_numero || ped?.numero_pedido) + "</td>" +
        '<td class="fin-quem"><div class="fin-quem-foto">' + fotoCliente(ped, x, "peq") + "<div>" + esc((ped && ped.cliente_nome) || x.cliente_nome || "—") + '<small class="fin-linha-meta">' + esc(meta.concat(["pedido " + brl(x.valor_pedido)]).join(" · ")) + "</small></div></div></td>" +
        '<td class="fin-local">' + esc((ped && ped.local_nome) || "—") + "</td>" +
        '<td><span class="fin-pre-selo">' + esc(SIT_PREV[x.situacao] || x.situacao) + "</span>" + (x.pre_reserva_ate ? '<small class="fin-parcela-venc">até ' + dataBr(x.pre_reserva_ate) + "</small>" : "") + "</td>" + '<td class="num">' + brl(x.valor) + "</td>" +
        '<td class="num"><a class="fin-btn peq claro" href="../Comercial/Pedidos/pedido.html?pedido=' + encodeURIComponent(x.pedido_id) + '&modo=editar">Abrir pedido</a></td></tr>'; };
    const tinhaFoco = document.activeElement?.id === "fpvBusca";
    box.innerHTML = '<div class="fin-barra-ferr fin-barra-uma"><input type="search" id="fpvBusca" class="fin-busca-linha" placeholder="Buscar pedido, cliente ou local" aria-label="Buscar pedido, cliente ou local" value="' + esc(f.busca) + '">' +
      '<div class="fin-prazos" role="group" aria-label="Situação do pedido">' + chip("", "Todos") + chip("pre_reserva", "Pré-reserva") + chip("orcamento", "Orçamento") + "</div>" +
      '<div class="fin-periodo" role="group" aria-label="Período de vencimento"><label>De<input type="date" id="fpvIni" value="' + esc(f.ini) + '"></label><label>Até<input type="date" id="fpvFim" value="' + esc(f.fim) + '"></label></div>' +
      '<span class="fin-esp"></span><b class="fin-prev-total">' + pedidos + " pedido(s) · " + brl(total) + "</b></div>" +
      (lista.length ? '<section class="fin-pedido fin-receber-data fin-previstos-tab"><div class="fin-rolar"><table class="fin-tabela"><thead><tr><th>Vencimento</th><th>Pedido</th><th>Cliente</th><th>Local</th><th>Situação</th><th class="num">Valor</th><th></th></tr></thead><tbody>' +
        lista.map(linha).join("") + "</tbody></table></div></section>" : '<div class="fin-vazio">Nenhum recebimento previsto com esses filtros.</div>') +
      '<p class="fin-agenda-ajuda">Parcelas dos pedidos em pré-reserva e em orçamento. Quando o pedido vira Reservado, elas passam para A receber.</p>';
    const inp = $("fpvBusca");
    inp.addEventListener("input", () => { f.busca = inp.value; clearTimeout(S.prevT); S.prevT = setTimeout(desenharPrevistos, 250); });
    if (tinhaFoco) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    box.querySelectorAll("[data-prev-sit]").forEach((bt) => bt.addEventListener("click", () => { f.sit = bt.dataset.prevSit; desenharPrevistos(); }));
    $("fpvIni").addEventListener("change", (e) => { f.ini = e.target.value; desenharPrevistos(); });
    $("fpvFim").addEventListener("change", (e) => { f.fim = e.target.value; desenharPrevistos(); });
  }

  // ---------------------------------------------------------------- visão geral
  // Calendário financeiro em destaque na Visão geral (out/2026, igual ao da Tecnoweld): um quadro por mês com entradas (E),
  // saídas (S) e o saldo previsto de cada dia (fin_fluxo); verde = saldo positivo, amarelo = no saldo mínimo das contas
  // ou abaixo, vermelho = negativo. Passar o mouse (ou clicar) num dia mostra os recebimentos e pagamentos dele.
  const mesIni = (d) => d.slice(0, 8) + "01";
  const mesFim = (d) => { const x = new Date(d.slice(0, 8) + "01T12:00:00"); x.setMonth(x.getMonth() + 1); x.setDate(0); return x.toISOString().slice(0, 10); };
  const mesSoma = (d, n) => { const x = new Date(d.slice(0, 8) + "01T12:00:00"); x.setMonth(x.getMonth() + n); return x.toISOString().slice(0, 10); };
  const mesNome = (d) => { const t = new Date(d.slice(0, 8) + "01T12:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); return t.charAt(0).toUpperCase() + t.slice(1); };
  const compacto = (n) => { const v = Number(n) || 0, a = Math.abs(v); return (v < 0 ? "-" : "") + (a >= 1e6 ? (a / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mi" : a >= 1e3 ? (a / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : a.toLocaleString("pt-BR", { maximumFractionDigits: 0 })); };
  const diaDoTitulo = (t) => String(t.programado_para || t.vencimento || "").slice(0, 10);
  // Fluxo Real x Previsto (nov/2026, igual à Tecnoweld). Previsto = o real + as parcelas dos pedidos em pré-reserva e em
  // orçamento (fin_recebimentos_previstos), em amarelo. Só entra no saldo o que vence de hoje em diante.
  // Como ver o fluxo de caixa (26/11/2026): Calendário (um mês) | Resumo (tabela de 12 meses) | Gráfico (12 meses)
  const vistaFluxo = () => { if (!S.fluxoVista) { try { S.fluxoVista = localStorage.getItem("fin_fluxo_vista") || "calendario"; } catch (_) { S.fluxoVista = "calendario"; } } return ["calendario", "resumo", "grafico"].includes(S.fluxoVista) ? S.fluxoVista : "calendario"; };
  const modoFluxo = () => { if (!S.fluxoModo) { try { S.fluxoModo = localStorage.getItem("fin_fluxo_modo") === "previsto" ? "previsto" : "real"; } catch (_) { S.fluxoModo = "real"; } } return S.fluxoModo; };
  const SIT_PREV = { pre_reserva: "Pré-reserva", orcamento: "Orçamento" };
  const prevDoDia = (dia) => (S.prevLista || []).filter((x) => String(x.dia || "").slice(0, 10) === dia);

  async function pintarGeral() {
    if (vistaFluxo() !== "calendario") S.fluxoModo = "real"; // Resumo/Gráfico mostram sempre o Real
    // Visão geral em duas colunas (out/2026): calendário à esquerda; saldos por conta e a receber por divisão à direita.
    // Os cartões de totais saíram a pedido do usuário.
    $("finConteudo").innerHTML = '<div class="fin-geral-2col"><div class="fin-geral-cal">' +
      '<section class="fin-bloco fin-calendario" id="finCalendario">' +
      '<header class="fin-cal-topo"><div class="fin-cal-tit">' +
      '<div class="fin-fluxo-modo" role="group" aria-label="Tipo de fluxo de caixa"><button type="button" data-fluxo-modo="real" aria-pressed="' + (vistaFluxo() === "calendario" && modoFluxo() === "real") + '">Real</button>' +
      '<button type="button" data-fluxo-modo="previsto" aria-pressed="' + (vistaFluxo() === "calendario" && modoFluxo() === "previsto") + '">Previsto</button></div>' +
      '<div class="fin-fluxo-modo fin-fluxo-vista" role="group" aria-label="Como ver o fluxo de caixa">' + [["resumo", "Resumo"], ["grafico", "Gráfico"]].map(([k, t]) => '<button type="button" data-fluxo-vista="' + k + '" aria-pressed="' + (vistaFluxo() === k) + '">' + t + "</button>").join("") + "</div></div>" +
      '<div class="fin-cal-nav"><button type="button" class="fin-cal-seta" data-cal="-1" aria-label="Mês anterior">‹</button><strong id="finCalMes"></strong>' +
      '<button type="button" class="fin-cal-seta" data-cal="1" aria-label="Próximo mês">›</button><button type="button" class="btn secondary" data-cal="hoje">Hoje</button></div></header>' +
      '<div class="fin-cal-semana"><span>Dom</span><span>Seg</span><span>Ter</span><span>Qua</span><span>Qui</span><span>Sex</span><span>Sáb</span></div>' +
      '<div class="fin-cal-dias" id="finCalDias"><div class="fin-vazio">Carregando…</div></div>' +
      '<div class="fin-resumo-meses" id="finResumoMeses"></div>' +
      '<p class="fin-fluxo-nota" id="finFluxoNota"></p>' +
      '<footer class="fin-cal-legenda"><span><i class="positivo"></i> Saldo positivo</span><span><i class="alerta"></i> No saldo mínimo ou abaixo</span><span><i class="negativo"></i> Saldo negativo</span></footer>' +
      "</section></div>" +
      '<aside class="fin-geral-lado"><section class="fin-bloco" id="finAgendaDia"></section></aside></div>';
    S.calMes = S.calMes || mesIni(hoje());
    $("finCalendario").dataset.vista = vistaFluxo();
    $("finCalendario").addEventListener("click", (ev) => {
      const v = ev.target.closest("[data-fluxo-vista]");
      // Resumo/Gráfico saem do Previsto (26/11/2026): mostram o Real, sem o amarelo, e Real/Previsto ficam desmarcados
      if (v) {
        S.fluxoVista = v.dataset.fluxoVista; S.fluxoModo = "real";
        try { localStorage.setItem("fin_fluxo_vista", S.fluxoVista); localStorage.setItem("fin_fluxo_modo", "real"); } catch (_) {}
        const cal = $("finCalendario"); cal.dataset.vista = S.fluxoVista; cal.classList.remove("fin-cal-previsto");
        cal.querySelectorAll("[data-fluxo-vista]").forEach((x) => x.setAttribute("aria-pressed", String(x === v)));
        cal.querySelectorAll("[data-fluxo-modo]").forEach((x) => x.setAttribute("aria-pressed", "false"));
        pintarCalendario(); return;
      }
      const m = ev.target.closest("[data-fluxo-modo]");
      // Real/Previsto também volta para o calendário (o botão "Calendário" saiu, 26/11/2026)
      if (m) { S.fluxoModo = m.dataset.fluxoModo; try { localStorage.setItem("fin_fluxo_modo", S.fluxoModo); } catch (_) {} $("finCalendario").querySelectorAll("[data-fluxo-modo]").forEach((x) => x.setAttribute("aria-pressed", String(x === m))); irMesCalendario(S.calMes); return; }
      const b = ev.target.closest("[data-cal]");
      if (b) { S.calMes = b.dataset.cal === "hoje" ? mesIni(hoje()) : mesSoma(S.calMes, Number(b.dataset.cal)); pintarCalendario(); return; }
      const dia = ev.target.closest("[data-dia]");
      if (dia) { S.calDia = dia.dataset.dia; $("finCalDias").querySelectorAll(".fin-cal-dia.selecionado").forEach((d) => d.classList.remove("selecionado")); dia.classList.add("selecionado"); fecharDetalheDia(); pintarAgendaDia(); }
    });
    pintarAgendaDia();
    await pintarCalendario();
  }

  // Agenda do dia (nov/2026, igual à da Tecnoweld): coluna à direita da Visão geral com as contas do dia escolhido no
  // calendário, em abas Entradas / Saídas / Pré-reservas. Cada conta em 3 linhas: nome e valor; parcela, vencimento e a
  // data combinada; conta e "Alterar data". Hoje também lista as contas vencidas e ainda em aberto (marcadas VENCIDA).
  function pintarAgendaDia() {
    const box = $("finAgendaDia"); if (!box) return;
    const dia = S.calDia || hoje(), hj = hoje();
    const pendente = (t) => !["cancelado", "pago", "recebido"].includes(t.status) && Number(t.aberto) > 0.005;
    const noDia = (t) => diaDoTitulo(t) === dia || (dia === hj && pendente(t) && diaDoTitulo(t) && diaDoTitulo(t) < dia);
    const nome = (t, tipo) => (t.pedido_id && S.pedidos[t.pedido_id] ? "Pedido " + (S.pedidos[t.pedido_id].numero_pedido || t.pedido_numero || "") + " · " : "") + (t.cliente_nome || t.fornecedor_nome || t.descricao || (tipo === "pagar" ? "Pagamento" : "Recebimento"));
    const item = (t, tipo) => {
      const atrasada = pendente(t) && diaDoTitulo(t) < hj;
      const nomeConta = conta(t.conta_id)?.nome;
      return '<article class="fin-agenda-item fin-ag2"><div class="fin-ag2-topo"><strong>' + (atrasada ? '<span class="fin-agenda-venc">VENCIDA ' + dataBr(diaDoTitulo(t)) + "</span> " : "") + esc(nome(t, tipo)) + '</strong><span class="fin-agenda-valor">' + brl(pendente(t) ? t.aberto : t.valor) + "</span></div>" +
        (tipo === "receber" ? reagSinal(t) : "") + '<small class="fin-ag2-info">' + esc([parcelaTxt(t), "venc. " + dataBr(t.vencimento) + (t.programado_para ? " · combinado " + dataBr(t.programado_para) : ""), pendente(t) ? "" : (tipo === "pagar" ? "pago" : "recebido")].filter(Boolean).join(" · ")) + "</small>" +
        '<div class="fin-ag2-pe">' + (nomeConta ? '<small class="fin-agenda-cnpj" title="' + esc(nomeConta) + '">' + esc(nomeConta) + "</small>" : '<small class="fin-agenda-cnpj">Sem conta</small>') +
        (pendente(t) ? '<button type="button" class="fin-btn peq claro" data-reagendar="' + esc(t.id) + '" data-tipo="' + tipo + '">Alterar data</button>' : "") + "</div></article>";
    };
    // (28/11) contas de parceiro que esperam o fechamento (fretes, Uber): uma linha por parceiro e período, como a fatura do cartão
    const itemPeriodo = (g) => {
      const t = g[0], total = g.reduce((s, x) => s + Number(pendente(x) ? x.aberto : x.valor), 0), atrasada = diaDoTitulo(t) < hj;
      return '<article class="fin-agenda-item fin-ag2 fin-ag-periodo"><div class="fin-ag2-topo"><strong>' + (atrasada ? '<span class="fin-agenda-venc">A PROGRAMAR</span> ' : "") +
        '<span class="fin-pre-selo">Fechamento</span> ' + esc(t.fornecedor_nome || "Parceiro") + '</strong><span class="fin-agenda-valor">' + brl(total) + "</span></div>" +
        '<small class="fin-ag2-info">' + esc(g.length + " lançamento(s) · período fecha em " + dataBr(t.vencimento) + " · o Financeiro programa o pagamento em Fechamentos") + "</small>" +
        '<div class="fin-ag2-pe"><small class="fin-agenda-cnpj">Aguardando o fechamento</small><button type="button" class="fin-btn peq claro" data-ir-fechamento="' + esc(t.fornecedor_id) + '">Abrir fechamento</button></div></article>';
    };
    const grupo = (tipo, lista) => {
      const grupos = new Map(), soltos = [];
      lista.forEach((t) => { if (tipo === "pagar" && t.aguardando_fechamento && !t.fechamento_id && t.fornecedor_id && ["frete", "uber"].includes(t.origem)) { const k = t.fornecedor_id + "|" + t.vencimento; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(t); } else soltos.push(t); });
      const html = [...grupos.values()].map(itemPeriodo).join("") + soltos.map((t) => item(t, tipo)).join("");
      return '<section class="fin-agenda-grupo" data-direcao="' + (tipo === "pagar" ? "saida" : "entrada") + '">' + (html || '<p class="fin-vazio">Nenhuma conta neste dia.</p>') + "</section>";
    };
    const entradas = S.receber.filter((t) => t.status !== "cancelado" && noDia(t));
    const saidas = S.pagar.filter((t) => t.status !== "cancelado" && noDia(t));
    const comPrevisto = modoFluxo() === "previsto";
    const pre = comPrevisto ? (S.prevLista || []).filter((x) => { const d = String(x.dia || "").slice(0, 10); return d === dia || (dia === hj && d && d < dia); }) : [];
    // contas fixas previstas do dia (Plano de contas): só previsão, some quando a conta de verdade é lançada
    const fixas = (S.calFixas || []).filter((x) => String(x.dia).slice(0, 10) === dia);
    const fixasHtml = fixas.map((x) => '<article class="fin-agenda-item fin-agenda-prev fin-ag2"><div class="fin-ag2-topo"><strong><span class="fin-pre-selo">Conta fixa</span> ' + esc(x.titulo) + '</strong><span class="fin-agenda-valor">' + brl(x.valor) + '</span></div><small class="fin-ag2-info">' + esc(x.detalhe || "Previsão") + "</small></article>").join("");
    const preHtml = '<section class="fin-agenda-grupo" data-direcao="entrada">' + (pre.length ? pre.map((x) => '<article class="fin-agenda-item fin-agenda-prev fin-ag2"><div class="fin-ag2-topo"><strong>' +
      (String(x.dia).slice(0, 10) < hj ? '<span class="fin-agenda-venc">JÁ DEVERIA TER ENTRADO</span> ' : "") + '<span class="fin-pre-selo">' + esc(SIT_PREV[x.situacao] || "Previsto") + "</span> " +
      esc("Pedido " + (x.pedido_numero || "") + (x.cliente_nome ? " · " + x.cliente_nome : "")) + '</strong><span class="fin-agenda-valor">' + brl(x.valor) + '</span></div><small class="fin-ag2-info">' +
      esc([x.sem_parcelas ? "Sem parcelas: valor total na data do evento" : (x.parcelas > 1 ? "Pagamento " + x.parcela + " de " + x.parcelas : "Pagamento"), x.forma || "", x.pre_reserva_ate ? "pré-reserva até " + dataBr(x.pre_reserva_ate) : ""].filter(Boolean).join(" · ")) + "</small></article>").join("")
      : '<p class="fin-vazio">Nenhum recebimento previsto neste dia.</p>') + '<p class="fin-agenda-ajuda">Parcelas dos pedidos em pré-reserva e em orçamento: ainda não são contas a receber.</p></section>';
    // Histórico do dia (28/11/2026): contas que estavam neste dia e mudaram de data, ou vieram para ele
    const mesDia = mesIni(dia);
    if (S.histMes !== mesDia && !S.histCarregando) {
      S.histCarregando = true;
      rpc("fin_historico_datas", { p_empresa: S.emp, p_ini: mesSoma(mesDia, -1), p_fim: mesFim(mesSoma(mesDia, 1)) })
        .then((d) => { S.hist = d || []; S.histMes = mesDia; }).catch((e) => { console.error(e); S.hist = []; S.histMes = mesDia; })
        .finally(() => { S.histCarregando = false; pintarAgendaDia(); });
    }
    const hist = S.histMes === mesDia ? (S.hist || []).filter((h) => String(h.de).slice(0, 10) === dia || String(h.para).slice(0, 10) === dia) : [];
    const SIT_H = { alterada: ["ok", "Data alterada"], aguardando: ["espera", "Aguardando o Financeiro"], recusada: ["recusada", "Recusada"] };
    const histHtml = '<section class="fin-agenda-grupo">' + (S.histMes !== mesDia ? '<p class="fin-vazio">Carregando…</p>' : hist.length ? hist.map((h) => {
      const saiu = String(h.de).slice(0, 10) === dia, [cls, rot] = SIT_H[h.situacao] || ["", h.situacao];
      const quando = new Date(h.quando);
      return '<article class="fin-agenda-item fin-ag2 fin-hist-item"><div class="fin-ag2-topo"><strong><span class="fin-hist-tipo ' + (h.tipo === "pagar" ? "saida" : "entrada") + '">' + (h.tipo === "pagar" ? "Saída" : "Entrada") + "</span> " + esc(h.nome || "") + '</strong><span class="fin-agenda-valor">' + brl(h.valor) + "</span></div>" +
        '<div class="fin-hist-datas">' + (saiu ? "Saiu deste dia → <b>" + dataBr(h.para) + "</b>" : "Veio de <b>" + dataBr(h.de) + "</b> para este dia") + ' <span class="fin-hist-st ' + cls + '">' + rot + "</span></div>" +
        '<small class="fin-ag2-info">' + esc((h.quem || "") + " · " + quando.toLocaleDateString("pt-BR") + " " + quando.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) + (h.motivo ? " · " + h.motivo : "")) + "</small></article>";
    }).join("") : '<p class="fin-vazio">Nenhuma conta deste dia teve a data alterada.</p>') + "</section>";
    let aba = ["receber", "pagar", "previsto", "historico"].includes(S.agendaAba) ? S.agendaAba : "receber";
    if (aba === "previsto" && !comPrevisto) aba = "receber";
    const tabBt = (k, rot, n) => '<button type="button" role="tab" id="finAgendaTab_' + k + '" aria-controls="finAgendaPainel" aria-selected="' + (aba === k) + '" data-agenda-aba="' + k + '">' + rot + " <span>" + n + "</span></button>";
    const painel = aba === "pagar" ? (saidas.length || !fixas.length ? grupo("pagar", saidas) : "") + fixasHtml : aba === "previsto" ? preHtml : aba === "historico" ? histHtml : grupo("receber", entradas);
    box.innerHTML = reagAgendaHtml() + // título "Agenda do dia · data" saiu a pedido (26/11/2026)
      '<div class="fin-agenda-abas" role="tablist" aria-label="Movimentações do dia">' +
      tabBt("receber", "Entradas", entradas.length) + tabBt("pagar", "Saídas", saidas.length + fixas.length) + (comPrevisto ? tabBt("previsto", "Previsto", pre.length) : "") + tabBt("historico", "Histórico", S.histMes === mesDia ? hist.length : "") + "</div>" +
      '<div id="finAgendaPainel" role="tabpanel" aria-labelledby="finAgendaTab_' + aba + '">' + painel + "</div>";
    box.querySelectorAll("[data-agenda-aba]").forEach((b) => b.addEventListener("click", () => {
      S.agendaAba = b.dataset.agendaAba; pintarAgendaDia();
      box.querySelector('[data-agenda-aba="' + S.agendaAba + '"]').focus();
    }));
    box.querySelectorAll("[data-reagendar]").forEach((b) => b.addEventListener("click", () => reagendarTitulo(b.dataset.tipo, b.dataset.reagendar)));
    box.querySelectorAll("[data-ir-fechamento]").forEach((b) => b.addEventListener("click", () => { window.FinanceiroFechamentos?.focar?.(b.dataset.irFechamento); S.aba = "fechamentos"; pintar(); }));
    box.querySelectorAll("[data-reag]").forEach((b) => b.addEventListener("click", () => decidirReag(b.dataset.reag, b.dataset.acao === "aprovar")));
    box.querySelectorAll("[data-reag-dia]").forEach((b) => b.addEventListener("click", () => { S.calDia = b.dataset.reagDia; S.calMes = mesIni(S.calDia); S.agendaAba = "receber"; pintarCalendario(); pintarAgendaDia(); }));
  }
  // Pedidos do Comercial para trocar a data de recebimento, no topo da Agenda do dia (28/11/2026)
  function reagAgendaHtml() {
    const ps = (S.reagPend || []).map((r) => ({ r, t: S.receber.find((x) => x.id === r.receber_id) })).filter((x) => x.t);
    if (!ps.length) return "";
    return '<section class="fin-reag-agenda"><div class="fin-reag-agenda-topo"><strong>⇄ Troca de data pedida pelo Comercial</strong><span class="fin-reag-n">' + ps.length + "</span></div>" +
      ps.map(({ r, t }) => {
        const ped = t.pedido_id ? S.pedidos[t.pedido_id] : null;
        return '<article class="fin-reag-item"><div class="fin-ag2-topo"><strong>' + esc((ped ? "Pedido " + (ped.numero_pedido || t.pedido_numero || "") + " · " : "") + ((ped && ped.cliente_nome) || t.cliente_nome || "")) + '</strong><span class="fin-agenda-valor">' + brl(t.aberto) + "</span></div>" +
          '<div class="fin-reag-datas"><button type="button" class="fin-reag-de" data-reag-dia="' + esc(diaDoTitulo(t)) + '" title="Ver este dia no calendário">' + dataBr(r.vencimento) + "</button><span>→</span><b>" + dataBr(r.data_nova) + "</b><small>" + r.dias + " dias do vencimento</small></div>" +
          '<small class="fin-ag2-info">' + esc(parcelaTxt(t) + " · " + (r.solicitado_nome || "Comercial") + ": " + r.motivo) + "</small>" +
          '<div class="fin-ag2-pe"><span></span><span class="fin-reag-bts"><button type="button" class="fin-btn peq claro" data-reag="' + r.id + '" data-acao="recusar">Recusar</button><button type="button" class="fin-btn peq" data-reag="' + r.id + '" data-acao="aprovar">Aprovar</button></span></div></article>';
      }).join("") + "</section>";
  }

  async function reagendarTitulo(tipo, id) {
    const t = (tipo === "receber" ? S.receber : S.pagar).find((x) => x.id === id); if (!t) return;
    const { data: hist, error } = await S.sb.from("fin_auditoria").select("antes,depois,descricao,created_at").eq("empresa_id", S.emp).eq("entidade", "fin_" + tipo).eq("entidade_id", id).eq("acao", "reagendamento").order("created_at", { ascending: false });
    if (error) return avisar(error.message, "Alterar data", "erro");
    modal(tipo === "receber" ? "Alterar a data do recebimento" : "Alterar a data do pagamento",
      "<p>" + esc(t.cliente_nome || t.fornecedor_nome || t.descricao) + " · <b>" + brl(t.aberto) + "</b></p><p>Vencimento original: " + dataBr(t.vencimento) + (t.programado_para ? " · combinado hoje: " + dataBr(t.programado_para) : "") + "</p>" +
      '<div class="fin-form"><label>Nova data combinada<input type="date" name="data" value="' + diaDoTitulo(t) + '" required></label><label class="inteiro">Motivo / combinado<textarea name="motivo" required placeholder="Ex.: cliente confirmou o pagamento para sexta"></textarea></label></div>' +
      "<h4>Histórico de alterações de data</h4>" + ((hist || []).length ? '<ul class="fin-agenda-historico">' + hist.map((h) => "<li><b>" + dataBr(h.antes?.programado_para || h.antes?.vencimento) + " → " + dataBr(h.depois?.programado_para) + "</b><small>" + esc(h.descricao || "") + " · " + dataBr(h.created_at) + "</small></li>").join("") + "</ul>" : "<p>Nenhuma alteração anterior.</p>"),
      [{ rotulo: "Cancelar", classe: "claro", acao: fecharModal }, { rotulo: "Salvar nova data", acao: async () => {
        const d = campos($("finModalCorpo"));
        if (!d.data || String(d.motivo || "").trim().length < 3) return erroModal("Informe a nova data e o combinado.");
        await executar(() => rpc("fin_reagendar_titulo", { p_empresa: S.emp, p_tipo: tipo, p_id: id, p_data: d.data, p_motivo: d.motivo.trim() }), "Data alterada. O fluxo de caixa foi recalculado.");
      } }]);
  }


  async function pintarCalendario() {
    const caixa = $("finCalDias"); if (!caixa) return;
    fecharDetalheDia();
    const ini = S.calMes, fim = mesFim(S.calMes);
    if (periodoTitulos() !== ini.slice(0, 7)) { S.periodoTitulos = ini.slice(0, 7); await carregar(); if (S.calMes !== ini || S.aba !== 'geral') return; }
    $("finCalMes").textContent = mesNome(ini);
    let fluxo = [];
    try {
      const [fl, fx] = await Promise.all([rpc("fin_fluxo", { p_empresa: S.emp, p_ini: ini, p_fim: fim, p_conta: null }), rpc("fin_contas_fixas_previstas", { p_empresa: S.emp, p_ini: ini, p_fim: fim }).catch(() => [])]);
      if (S.calMes !== ini || S.aba !== 'geral') return;
      fluxo = fl || []; S.calFixas = fx || [];
      if (S.calMes === ini) pintarAgendaDia();
    }
    catch (e) { console.error(e); caixa.innerHTML = '<div class="fin-vazio">Não foi possível carregar o calendário.</div>'; return; }
    if (S.calMes !== ini) return; // trocou de mês enquanto carregava
    const previsto = modoFluxo() === "previsto", hj0 = hoje();
    $("finCalendario")?.classList.toggle("fin-cal-previsto", previsto && vistaFluxo() === "calendario");
    const notaEl = $("finFluxoNota");
    if (notaEl) notaEl.textContent = previsto
      ? "Previsto: o real mais as parcelas dos pedidos em pré-reserva e/ou em orçamento, conforme Parâmetros › Financeiro (em amarelo). Pedido sem parcelas entra com o valor total na data do evento. Só entra no saldo o que vence de hoje em diante."
      : "Real: contas a receber e a pagar lançadas, mais a previsão das contas fixas.";
    // previsto: soma por dia e o que vence entre hoje e o começo do mês (para o saldo dos meses seguintes)
    const prevMap = new Map(); let prevAntes = 0;
    if (previsto) (S.prevLista || []).forEach((x) => { const d = String(x.dia || "").slice(0, 10); if (!d) return; const v = Number(x.valor) || 0;
      if (d >= ini && d <= fim) prevMap.set(d, (prevMap.get(d) || 0) + v); else if (d >= hj0 && d < ini) prevAntes += v; });
    let prevAcum = prevAntes;
    const porDia = new Map(fluxo.map((d) => [String(d.dia).slice(0, 10), d]));
    S.calFluxo = porDia;
    const minimo = S.contas.filter((c) => c.ativo).reduce((s, c) => s + (Number(c.saldo_minimo) || 0), 0);
    const primeiro = new Date(ini + "T12:00:00"), qtd = Number(fim.slice(8, 10)), vazios = primeiro.getDay(), hj = hoje();
    let html = "";
    for (let i = 0; i < vazios; i++) html += '<span class="fin-cal-dia vazio" aria-hidden="true"></span>';
    for (let d = 1; d <= qtd; d++) {
      const chave = ini.slice(0, 8) + String(d).padStart(2, "0"), r = porDia.get(chave) || {};
      const entra = Number(r.previsto_entrada || 0) + Number(r.realizado_entrada || 0), sai = Number(r.previsto_saida || 0) + Number(r.realizado_saida || 0);
      const prevRec = prevMap.get(chave) || 0;
      if (chave >= hj0) prevAcum += prevRec;
      const saldo = Number(r.saldo_previsto || 0) + (previsto ? prevAcum : 0), estado = !porDia.has(chave) ? "neutro" : saldo < 0 ? "negativo" : saldo <= minimo ? "alerta" : "positivo";
      html += '<button type="button" class="fin-cal-dia ' + estado + (prevRec > 0.005 ? " previsto" : "") + (chave === hj ? " hoje" : "") + (chave === S.calDia ? " selecionado" : "") + '" data-dia="' + chave + '" aria-label="' + esc(dataBr(chave) + ": entradas " + brl(entra) + ", saídas " + brl(sai) + ", saldo " + brl(saldo)) + '">' +
        '<span class="fin-cal-num">' + d + (S.receber.some((t) => diaDoTitulo(t) === chave && (S.reagPend || []).some((r) => r.receber_id === t.id)) ? '<i class="fin-cal-reag" title="O Comercial pediu para trocar a data de um recebimento deste dia">⇄</i>' : "") + '</span><span class="fin-cal-valores"><span class="e">E: ' + compacto(entra) + '</span><span class="s">S: ' + compacto(sai) + '</span><b>Saldo: ' + compacto(saldo) + "</b>" + (prevRec > 0.005 ? '<span class="pv" title="Recebimento previsto (pré-reserva e orçamento)">Previsto: ' + compacto(prevRec) + "</span>" : "") + "</span></button>";
    }
    const resto = (7 - ((vazios + qtd) % 7)) % 7;
    for (let i = 0; i < resto; i++) html += '<span class="fin-cal-dia vazio" aria-hidden="true"></span>';
    caixa.innerHTML = html; // o cartão que abria ao passar o mouse no dia saiu (nov/2026, pedido do usuário): o dia fica na Agenda ao lado
    pintarResumoMeses();
  }
  // Resumo dos meses (26/11/2026): embaixo do calendário, vários meses juntos (2 antes, o atual e 9 depois), um por linha.
  // Mesma conta do calendário (fin_fluxo; no Previsto soma as pré-reservas/orçamentos de hoje em diante). Clicar leva o
  // calendário para o mês.
  // volta ao calendário já no mês escolhido (clique na tabela ou no gráfico)
  function irMesCalendario(m) {
    S.calMes = m; S.fluxoVista = "calendario"; try { localStorage.setItem("fin_fluxo_vista", "calendario"); } catch (_) {}
    const cal = $("finCalendario"); if (cal) { cal.dataset.vista = "calendario"; cal.querySelectorAll("[data-fluxo-vista]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.fluxoVista === "calendario"))); }
    pintarCalendario();
  }
  // Gráfico dos 12 meses: entradas × saídas por mês (barras lado a lado) e, embaixo, o saldo no fim de cada mês (linha).
  // Entradas azul, saídas laranja (par validado para daltonismo); valores escritos no gráfico e ao passar o mouse.
  function graficoMesesHtml(L, previsto) {
    const W = 760, H1 = 230, H2 = 150, pe = 56, pd = 10, top = 22, base = 26, n = L.length, larg = (W - pe - pd) / n;
    const max = Math.max(1, ...L.map((l) => Math.max(l.ent, l.sai)));
    const eixo = (v) => top + (H1 - top - base) * (1 - v / max);
    const ab = (m) => { const t = new Date(m + "T12:00:00").toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""); return t + "/" + m.slice(2, 4); };
    const k = (v) => compacto(v);
    let barras = "";
    L.forEach((l, i) => {
      const x0 = pe + i * larg, bw = Math.min(22, (larg - 10) / 2);
      const ye = eixo(l.ent), ys = eixo(l.sai), y0 = eixo(0);
      barras += '<g class="fgm-mes' + (l.tipo === "atual" ? " atual" : "") + '" data-mes-graf="' + l.m + '" tabindex="0" role="button" aria-label="' + esc(mesNome(l.m) + ": entradas " + brl(l.ent) + ", saídas " + brl(l.sai) + ", resultado " + brl(l.res)) + '">' +
        "<title>" + esc(mesNome(l.m) + "\nEntradas: " + brl(l.ent) + "\nSaídas: " + brl(l.sai) + "\nResultado: " + brl(l.res) + (l.saldo == null ? "" : "\nSaldo no fim do mês: " + brl(l.saldo))) + "</title>" +
        '<rect class="fgm-alvo" x="' + x0 + '" y="' + top + '" width="' + larg + '" height="' + (H1 - top) + '"></rect>' +
        (l.ent > 0.004 ? '<rect x="' + (x0 + larg / 2 - bw - 1) + '" y="' + ye + '" width="' + bw + '" height="' + Math.max(1, y0 - ye) + '" rx="3" fill="#2a78d6"></rect>' : "") +
        (l.sai > 0.004 ? '<rect x="' + (x0 + larg / 2 + 1) + '" y="' + ys + '" width="' + bw + '" height="' + Math.max(1, y0 - ys) + '" rx="3" fill="#eb6834"></rect>' : "") +
        '<text class="fgm-rot" x="' + (x0 + larg / 2) + '" y="' + (H1 - 8) + '">' + ab(l.m) + "</text></g>";
    });
    const grade = [0, 0.5, 1].map((f) => { const v = max * f, y = eixo(v); return '<line class="fgm-grade" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + y + '" y2="' + y + '"></line><text class="fgm-eixo" x="' + (pe - 6) + '" y="' + (y + 4) + '">' + k(v) + "</text>"; }).join("");
    // saldo no fim do mês
    const sd = L.filter((l) => l.saldo != null);
    let linha = "";
    if (sd.length) {
      const smax = Math.max(0, ...sd.map((l) => l.saldo)), smin = Math.min(0, ...sd.map((l) => l.saldo)), faixa = smax - smin || 1;
      const ys = (v) => 16 + (H2 - 16 - 26) * (1 - (v - smin) / faixa);
      const pts = L.map((l, i) => (l.saldo == null ? null : [pe + i * larg + larg / 2, ys(l.saldo), l])).filter(Boolean);
      linha = '<line class="fgm-zero" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + ys(0) + '" y2="' + ys(0) + '"></line><text class="fgm-eixo" x="' + (pe - 6) + '" y="' + (ys(0) + 4) + '">R$ 0</text>' +
        '<polyline class="fgm-linha" points="' + pts.map((p) => p[0] + "," + p[1]).join(" ") + '"></polyline>' +
        pts.map((p) => '<g class="fgm-ponto" data-mes-graf="' + p[2].m + '"><title>' + esc(mesNome(p[2].m) + "\nSaldo no fim do mês: " + brl(p[2].saldo)) + '</title><circle cx="' + p[0] + '" cy="' + p[1] + '" r="5" class="' + (p[2].saldo < 0 ? "neg" : "") + '"></circle>' +
          '<text class="fgm-val" x="' + p[0] + '" y="' + (p[1] - 9) + '">' + k(p[2].saldo) + "</text></g>").join("") +
        L.map((l, i) => '<text class="fgm-rot" x="' + (pe + i * larg + larg / 2) + '" y="' + (H2 - 6) + '">' + ab(l.m) + "</text>").join("");
    }
    return '<div class="fgm"><div class="fgm-tit"><strong>Entradas e saídas por mês</strong><span class="fgm-leg"><i style="background:#2a78d6"></i>Entradas<i style="background:#eb6834"></i>Saídas</span></div>' +
      '<svg class="fgm-svg" viewBox="0 0 ' + W + " " + H1 + '" role="img" aria-label="Entradas e saídas por mês">' + grade + barras + "</svg>" +
      '<div class="fgm-tit"><strong>Saldo no fim do mês</strong>' + (previsto ? '<span class="fgm-nota">com as pré-reservas e orçamentos</span>' : "") + "</div>" +
      (linha ? '<svg class="fgm-svg" viewBox="0 0 ' + W + " " + H2 + '" role="img" aria-label="Saldo no fim do mês">' + linha + "</svg>" : '<div class="fin-vazio">Sem saldo para mostrar.</div>') +
      '<p class="fgm-dica">Clique num mês para abrir o calendário dele.</p></div>';
  }
  function ligarGraficoMeses(box) {
    box.querySelectorAll("[data-mes-graf]").forEach((g) => {
      g.addEventListener("click", () => irMesCalendario(g.dataset.mesGraf));
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); irMesCalendario(g.dataset.mesGraf); } });
    });
  }
  async function pintarResumoMeses() {
    const box = $("finResumoMeses"); if (!box) return;
    const vista = vistaFluxo();
    if (vista === "calendario") { box.innerHTML = ""; return; }
    if (!box.innerHTML) box.innerHTML = '<div class="fin-vazio">Carregando…</div>';
    const atual = mesIni(hoje()), ini = mesSoma(atual, -2), fim = mesFim(mesSoma(atual, 9)), modo = modoFluxo(), hj = hoje();
    const chave = ini + "|" + modo;
    if (S.resumoMeses?.chave !== chave) {
      try { S.resumoMeses = { chave, fluxo: (await rpc("fin_fluxo", { p_empresa: S.emp, p_ini: ini, p_fim: fim, p_conta: null })) || [] }; }
      catch (e) { console.error(e); box.innerHTML = '<div class="fin-vazio">Não foi possível carregar o resumo dos meses.</div>'; return; }
      if (modoFluxo() !== modo || !$("finResumoMeses")) return;
    }
    const previsto = modo === "previsto";
    const minimo = S.contas.filter((c) => c.ativo).reduce((a, c) => a + (Number(c.saldo_minimo) || 0), 0);
    const prev = previsto ? (S.prevLista || []) : [];
    const meses = []; for (let m = ini; m <= fim; m = mesSoma(m, 1)) meses.push(m);
    let saldoAnt = null; // mês sem movimento fica com o saldo do mês anterior
    const linhas = meses.map((m) => {
      const f = mesFim(m), dias = S.resumoMeses.fluxo.filter((d) => { const k = String(d.dia).slice(0, 10); return k >= m && k <= f; });
      let ent = dias.reduce((a, d) => a + Number(d.previsto_entrada || 0) + Number(d.realizado_entrada || 0), 0);
      const sai = dias.reduce((a, d) => a + Number(d.previsto_saida || 0) + Number(d.realizado_saida || 0), 0);
      const pre = prev.filter((x) => { const d = String(x.dia || "").slice(0, 10); return d >= m && d <= f; }).reduce((a, x) => a + (Number(x.valor) || 0), 0);
      ent += pre;
      const ult = dias.length ? dias[dias.length - 1] : null;
      // no Previsto o saldo soma as pré-reservas/orçamentos que vencem de hoje até o fim do mês (igual ao calendário)
      const preAcum = prev.filter((x) => { const d = String(x.dia || "").slice(0, 10); return d >= hj && d <= f; }).reduce((a, x) => a + (Number(x.valor) || 0), 0);
      const saldo = ult ? Number(ult.saldo_previsto || 0) + preAcum : saldoAnt == null ? null : saldoAnt + pre;
      saldoAnt = saldo;
      const estado = saldo == null ? "neutro" : saldo < 0 ? "negativo" : saldo <= minimo ? "alerta" : "positivo";
      return { m, ent, sai, pre, res: ent - sai, saldo, estado, tipo: m < atual ? "passado" : m === atual ? "atual" : "futuro" };
    });
    const tag = { passado: "realizado", atual: "mês atual", futuro: previsto ? "previsto" : "a vencer" };
    if (vista === "grafico") { box.innerHTML = graficoMesesHtml(linhas, previsto); ligarGraficoMeses(box); return; }
    box.innerHTML = '<table class="fin-tabela fin-resumo-tab' + (previsto ? " is-previsto" : "") + '"><thead><tr><th>Mês</th><th class="num">Entradas</th><th class="num">Saídas</th><th class="num">Resultado do mês</th><th class="num">Saldo no fim do mês</th></tr></thead><tbody>' +
      linhas.map((l) => '<tr class="fin-rm-' + l.tipo + (l.m === S.calMes ? " fin-rm-sel" : "") + '" data-resumo-mes="' + l.m + '">' +
        "<td><b>" + esc(mesNome(l.m)) + "</b><small>" + tag[l.tipo] + "</small></td>" +
        '<td class="num">' + brl(l.ent) + (l.pre > 0.005 ? '<small class="fin-rm-pre">' + brl(l.pre) + " de pré-reservas</small>" : "") + "</td>" +
        '<td class="num">' + brl(-l.sai) + "</td>" +
        '<td class="num"><b>' + brl(l.res) + "</b></td>" +
        '<td class="num fin-rm-saldo ' + l.estado + '">' + (l.saldo == null ? "—" : brl(l.saldo)) + "</td></tr>").join("") +
      "</tbody></table>";
  }

  function fecharDetalheDia() { const p = document.getElementById("finCalDetalhe"); if (p) p.hidden = true; }

  const card = (rot, val, sub, cls = "") => '<div class="fin-card ' + cls + '"><span>' + esc(rot) + "</span><strong>" + val + "</strong><small>" + esc(sub) + "</small></div>";

  // ---------------------------------------------------------------- a receber (agrupado por pedido, com a divisão)
  function filtrarR() {
    const f = S.filtroR, b = f.busca.trim().toLowerCase();
    return S.receber.filter((t) => {
      if (['recebidos', 'cancelados', 'todos'].includes(f.status) && ['recebido', 'cancelado'].includes(t.status) && String(t.vencimento || '').slice(0, 7) !== periodoTitulos()) return false;
      if (f.prazo && !noPrazo(t, f.prazo)) return false;
      if (f.status === "abertos" && !["aberto", "parcial"].includes(t.status)) return false;
      if (f.status === "vencidos" && !vencido(t)) return false;
      if (f.status === "recebidos" && t.status !== "recebido") return false;
      if (f.status === "cancelados" && t.status !== "cancelado") return false;
      if (f.status !== "cancelados" && f.status !== "todos" && t.status === "cancelado") return false;
      if (f.div && t.componente !== f.div) return false;
      if (f.conta === "sem" ? t.conta_id : (f.conta && t.conta_id !== f.conta)) return false;
      if (b && ![t.cliente_nome, t.pedido_numero, t.descricao, t.documento].join(" ").toLowerCase().includes(b)) return false;
      return true;
    });
  }
  // A receber pode ser visto agrupado por pedido (padrão) ou "por data": cada parcela numa linha, em ordem de
  // vencimento (botão ao lado de "+ Novo recebimento"; a escolha fica guardada no navegador).
  const ICONE_LISTA = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/></svg>';
  const ICONE_GRUPO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="7" rx="1.5"/><rect x="3" y="14" width="18" height="7" rx="1.5"/></svg>';
  function modoReceber() { if (!S.recModo) { try { S.recModo = localStorage.getItem("fin_receber_modo") || "pedido"; } catch (_) { S.recModo = "pedido"; } } return S.recModo; }
  function acoesR(t) {
    // receber: só pela conciliação em Bancos (ou lançando no caixa, se foi em dinheiro)
    return '<td><div class="acoes">' +
      (S.baixaManual?.baixa_manual_receber && Number(t.aberto) > 0.005 && t.status !== "cancelado" ? '<button class="fin-btn peq verde" data-r-baixar="' + t.id + '">Recebido</button>' : "") +
      "</div></td>";
  }
  // Situação do pedido inteiro (todas as parcelas, sem olhar os filtros): quanto já entrou e quanto falta para quitar.
  const ST_PEDIDO = { orcamento: "Orçamento", pre_reserva: "Pré-reserva", aprovado: "Reservado", finalizado: "Reservado", enviado: "Reservado", cancelado: "Cancelado" };
  function situacaoPedido(chave) {
    const ts = S.receber.filter((x) => (x.pedido_id || x.grupo) === chave && x.status !== "cancelado");
    const total = ts.reduce((s, x) => s + Number(x.valor), 0), aberto = ts.reduce((s, x) => s + Number(x.aberto), 0);
    const vencidoV = ts.filter(vencido).reduce((s, x) => s + Number(x.aberto), 0);
    const abertas = ts.filter((x) => Number(x.aberto) > 0.005).sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)));
    return { ts, total, aberto, recebido: Math.max(0, total - aberto), vencido: vencidoV, pct: total > 0 ? Math.floor(((total - aberto) / total) * 100) : 0,
      pagas: ts.filter((x) => Number(x.aberto) <= 0.005).length, proxima: abertas[0] || null, abertas };
  }
  const barraPago = (pct) => '<span class="fin-pago-barra" role="img" aria-label="' + pct + '% pago"><i style="width:' + Math.min(100, Math.max(0, pct)) + '%"></i></span>';
  // Coluna "Falta no pedido" de cada parcela: o que falta para o pedido ficar quitado e, embaixo, quanto ainda vai faltar
  // depois que esta parcela for paga (as parcelas em aberto em ordem de vencimento).
  function faltaNoPedido(t) {
    const sit = situacaoPedido(t.pedido_id || t.grupo);
    if (sit.aberto <= 0.005) return '<td class="num fin-falta"><b class="fin-quitado">Quitado</b>' + barraPago(100) + "</td>";
    const i = sit.abertas.findIndex((x) => x.id === t.id);
    const depois = i >= 0 ? sit.abertas.slice(i + 1).reduce((s, x) => s + Number(x.aberto), 0) : null;
    // (28/11) "65% pago · depois desta" saiu da célula: aparece num cartão branco ao passar o mouse (js/ui/dica-card.js)
    const d2 = depois != null ? "Depois desta: " + (depois > 0.005 ? brl(depois) : "quitado") : "";
    return '<td class="num fin-falta" tabindex="0" data-dica="' + sit.pct + '% pago" data-dica2="' + esc(d2) + '"><b>' + brl(sit.aberto) + "</b>" + barraPago(sit.pct) + "</td>";
  }
  // Quando foi recebido e se foi no prazo: "Recebido em 02/11 · 3 dias depois do vencimento".
  // Pagamento parcial mostra a data do último recebimento.
  function recebidoEmHtml(t) {
    const d = S.recebidoEm?.[t.id];
    if (!d) return '<td class="fin-receb-em"><span class="fin-receb-nada">—</span></td>';
    const venc = String(t.vencimento || "").slice(0, 10);
    const dias = venc ? Math.round((new Date(d + "T12:00:00") - new Date(venc + "T12:00:00")) / 864e5) : 0;
    const prazo = !venc ? "" : dias === 0 ? '<small class="ok">no dia do vencimento</small>' : dias < 0 ? '<small class="ok">' + -dias + " dia" + (dias === -1 ? "" : "s") + " antes</small>" : '<small class="atraso">' + dias + " dia" + (dias === 1 ? "" : "s") + " depois</small>";
    return '<td class="fin-receb-em"><b>' + dataBr(d) + "</b>" + prazo + "</td>";
  }
  const metaPedido = (ped) => [ped.tipo_evento, ped.data_evento ? "Evento " + dataBr(ped.data_evento) + (ped.data_evento_fim && ped.data_evento_fim !== ped.data_evento ? " a " + dataBr(ped.data_evento_fim) : "") : "",
    ped.local_nome, ped.data_entrega ? "Entrega " + dataBr(ped.data_entrega) : "", ped.data_coleta ? "Coleta " + dataBr(ped.data_coleta) : ""].filter(Boolean);
  function receberPorData(lista) {
    const ord = ["locacao", "frete", "montagem", "outro"];
    const base = lista.slice().sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)) || String(a.pedido_numero || "").localeCompare(String(b.pedido_numero || ""), "pt-BR", { numeric: true }) || a.parcela - b.parcela || ord.indexOf(a.componente) - ord.indexOf(b.componente));
    const linhas = window.FinanceiroOrdenar.ordenar(base, window.FinanceiroOrdenar.guardada("receber"), (t) => { const p = t.pedido_id ? S.pedidos[t.pedido_id] : null;
      return { venc: t.vencimento, comp: t.competencia, valor: t.valor, nome: (p && p.cliente_nome) || t.cliente_nome, pedido: (p && p.numero_pedido) || t.pedido_numero }; });
    if (!linhas.length) return "";
    const total = linhas.reduce((s, t) => s + Number(t.valor), 0), aberto = linhas.reduce((s, t) => s + Number(t.aberto), 0);
    const page = S.recPaginaData = window.FinanceiroOrdenar.pagina("receber-data", linhas, JSON.stringify([S.filtroR, periodoTitulos(), window.FinanceiroOrdenar.guardada("receber")]));
    return '<section class="fin-pedido fin-receber-data"><div class="fin-pedido-topo fin-pedido-linha"><strong>Por data</strong><small>' + linhas.length + " parcela(s)" +
      '</small><div class="fin-pedido-tot">Total <b>' + brl(total) + "</b><span>Em aberto <b>" + brl(aberto) + "</b></span></div></div>" +
      '<div class="fin-rolar"><table class="fin-tabela"><thead><tr><th class="fin-col-comp" aria-label="Observação e vencimento"></th><th>Vencimento</th><th>Pedido</th><th>Cliente</th><th>Local</th><th>Conta (CNPJ · PIX)</th><th class="num">Valor</th><th>Status</th><th class="num">Falta no pedido</th><th></th></tr></thead><tbody>' +
      page.rows.map((t) => {
        const [cls, rot] = statusR(t), ped = t.pedido_id ? S.pedidos[t.pedido_id] : null;
        const numPed = ped ? numeroPedidoCard(ped.numero_pedido || t.pedido_numero) : '<span class="fin-sem-pedido">' + esc(t.descricao || "Lançamento") + "</span>";
        const quem = esc((ped && ped.cliente_nome) || t.cliente_nome || "—") + (ped ? '<small class="fin-linha-meta">' + esc(metaPedido(ped).filter((x) => x !== ped.local_nome).join(" · ")) + "</small>" : "");
        // Nov/2026: parcela embaixo do vencimento e sem a coluna "Recebido" (linha mais fina, mais espaço para pedido · cliente).
        return '<tr class="fin-linha-click" data-r-linha="' + t.id + '" tabindex="0" title="Ver detalhes">' + "<td class=\"fin-col-comp\">" + '<div class="fin-icones">' + window.FinanceiroComentarios.botao(t, "receber") + alertaVenc(t) + "</div></td>" + "<td>" + "<b>" + dataBr(t.vencimento) + "</b>" + '<small class="fin-parcela-venc">' + esc(parcelaTxt(t)) + "</small>" + reagSinal(t) + "</td>" + '<td class="fin-num-ped">' + numPed + '</td><td class="fin-quem"><div class="fin-quem-foto">' + fotoCliente(ped, t, "peq") + "<div>" + quem + '</div></div></td><td class="fin-local">' + esc((ped && ped.local_nome) || "—") + '</td><td>' + contaHtml(t.conta_id) +
          '</td><td class="num">' + brl(t.valor) + (Number(t.recebido) > 0 && Number(t.recebido) < Number(t.valor) ? '<small class="fin-parcial">recebido ' + brl(t.recebido) + "</small>" : "") + "</td>" + '<td><span class="fin-status ' + cls + '">' + rot + "</span></td>" + faltaNoPedido(t) + acoesR(t) + "</tr>";
      }).join("") + "</tbody></table></div></section>" + page.html;
  }
  /* Busca que filtra enquanto a pessoa digita (21/11/2026): a tela é redesenhada a cada filtro, então devolve o cursor ao campo
     novo no mesmo lugar. Enter e o "x" do campo continuam funcionando. */
  let buscaTimer = 0;
  function buscaAoDigitar(id, aplicar){
    const inp = $(id); if (!inp) return;
    const rodar = () => {
      clearTimeout(buscaTimer);
      const pos = inp.selectionStart;
      aplicar();
      const novo = $(id);
      if (novo){ novo.focus(); try { novo.setSelectionRange(pos, pos); } catch (_) {} }
    };
    inp.addEventListener("input", () => { clearTimeout(buscaTimer); buscaTimer = setTimeout(rodar, 220); });
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") rodar(); });
    inp.addEventListener("search", rodar);
  }
  function pintarReceber() {
    const f = S.filtroR, lista = filtrarR(), porData = modoReceber() === "data";
    const grupos = new Map();
    lista.forEach((t) => { const k = t.pedido_id || t.grupo; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(t); });
    const ordemR = window.FinanceiroOrdenar.guardada("receber");
    const gruposOrd = window.FinanceiroOrdenar.ordenar([...grupos.values()], ordemR, (ts) => {
      const p = ts[0].pedido_id ? S.pedidos[ts[0].pedido_id] : null, ab = ts.filter((t) => Number(t.aberto) > 0.005), vs = (ab.length ? ab : ts).map((t) => String(t.vencimento || "")).sort();
      return { venc: ordemR === "venc_desc" ? vs[vs.length - 1] : vs[0], comp: ts.map((t) => String(t.competencia || "9999")).sort()[0], valor: ts.reduce((a, t) => a + Number(t.valor || 0), 0),
        nome: (p && p.cliente_nome) || ts[0].cliente_nome, pedido: (p && p.numero_pedido) || ts[0].pedido_numero };
    });
    const pagina = window.FinanceiroOrdenar.pagina('receber', gruposOrd, JSON.stringify([f, porData, periodoTitulos(), ordemR]));
    const html = porData ? receberPorData(lista) : pagina.rows.map((ts) => {
      ts.sort((a, b) => a.parcela - b.parcela || ["locacao", "frete", "montagem", "outro"].indexOf(a.componente) - ["locacao", "frete", "montagem", "outro"].indexOf(b.componente));
      const t0 = ts[0], ped = t0.pedido_id ? S.pedidos[t0.pedido_id] : null;
      const sit = situacaoPedido(t0.pedido_id || t0.grupo), todosDoGrupo = sit.ts, total = sit.total, aberto = sit.aberto;
      const divs = [...new Set(todosDoGrupo.map((x) => x.componente))].filter((d) => DIV[d] && d !== "outro");
      const dif = ped && Math.abs(Number(ped.valor_total) - total) > 0.05;
      const titulo = ped ? numeroPedidoCard(ped.numero_pedido || t0.pedido_numero) + "</strong>" + fotoCliente(ped, t0) + "<strong>" + esc(ped.cliente_nome || t0.cliente_nome || "") : esc(t0.descricao) + (t0.cliente_nome ? " · " + esc(t0.cliente_nome) : "");
      const sub = ped ? (ped.status_comercial ? '<span class="fin-ped-st">' + esc(ST_PEDIDO[ped.status_comercial] || ped.status_comercial) + "</span>" : "") : esc(t0.documento || "Lançamento manual");
      const cnpjP = ped && S.cnpjPedido && S.cnpjPedido[t0.pedido_id];
      const subCnpj = cnpjP ? ' <span class="fin-cnpj-ped" title="CNPJ escolhido ' + (cnpjP.origem === "reserva" ? "quando o pedido virou Reservado" : "no primeiro pagamento") + '">CNPJ · ' + esc(cnpjP.razao_social) + "</span>" : "";
      return '<article class="fin-pedido"><div class="fin-pedido-topo fin-pedido-linha">' + (!ped && t0.cliente_nome ? fotoCliente(ped, t0) : "") + "<strong>" + titulo + "</strong><small>" + sub + subCnpj + '</small><div class="fin-divisoes">' +
        divs.map((d) => { const v = todosDoGrupo.filter((x) => x.componente === d).reduce((s, x) => s + Number(x.valor), 0); return '<span class="fin-chip ' + d + '">' + DIV[d] + " " + brl(v) + "</span>"; }).join("") +
        (dif ? '<span class="fin-alerta-dif" title="As parcelas somam ' + brl(total) + " e o pedido está em " + brl(ped.valor_total) + '">As parcelas somam ' + brl(total) + " e o pedido está em " + brl(ped.valor_total) + "</span>" : "") +
        '</div>' + (ped && aberto > 0.005 ? '<button type="button" class="fin-btn peq claro fin-link-pag" data-link-pag="' + t0.pedido_id + '" title="Pedido digital: o cliente vê o pedido e paga pelo mesmo link">Link do pedido</button>' : "") +
        (obsFin(ped) ? '<span class="fin-obs-fin" tabindex="0" data-dica="Observação do Comercial" data-dica2="' + esc(obsFin(ped)) + '" aria-label="Observação do Comercial: ' + esc(obsFin(ped)) + '">✎ Obs. do Comercial</span>' : "") +
        '<div class="fin-pedido-tot">Total <b>' + brl(total) + "</b></div></div>" +
        '<div class="fin-rolar"><table class="fin-tabela"><thead><tr><th class="fin-col-comp" aria-label="Observação e vencimento"></th><th>Vencimento</th><th>Pagamento</th><th>Conta (CNPJ · PIX)</th><th class="num">Valor</th><th class="num">Recebido</th><th>Status</th><th class="num">Falta no pedido</th><th></th></tr></thead><tbody>' +
        ts.map((t) => {
          const [cls, rot] = statusR(t);
          return '<tr class="fin-linha-click" data-r-linha="' + t.id + '" tabindex="0" title="Ver detalhes">' + "<td class=\"fin-col-comp\">" + '<div class="fin-icones">' + window.FinanceiroComentarios.botao(t, "receber") + alertaVenc(t) + "</div></td>" + "<td>" + dataBr(t.vencimento) + reagSinal(t) + "</td>" + "<td>" + esc(parcelaTxt(t)) + "</td><td>" + contaHtml(t.conta_id) +
            '</td><td class="num">' + brl(t.valor) + '</td><td class="num">' + brl(t.recebido) + "</td>" + '<td><span class="fin-status ' + cls + '">' + rot + "</span></td>" +
            faltaNoPedido(t) + acoesR(t) + "</tr>";
        }).join("") + "</tbody></table></div></article>";
    }).join("");
    $("finConteudo").innerHTML = reagendamentosHtml() +
      '<div class="fin-barra-ferr"><input type="search" id="frBusca" placeholder="Buscar cliente, pedido, descrição" value="' + esc(f.busca) + '">' +
      (S.aba === "recebidos" ? "" : '<select id="frStatus">' + [["abertos", "Em aberto"], ["vencidos", "Vencidos"], ["cancelados", "Cancelados"], ["todos", "Todos"]].map(([v, r]) => '<option value="' + v + '"' + (f.status === v ? " selected" : "") + ">" + r + "</option>").join("") + "</select>") +
      '<select id="frConta"><option value="">Todas as contas</option><option value="sem"' + (f.conta === "sem" ? " selected" : "") + ">Sem conta</option>" + S.contas.map((c) => '<option value="' + c.id + '"' + (f.conta === c.id ? " selected" : "") + ">" + esc(c.nome) + "</option>").join("") + "</select>" +
      (S.aba === "recebidos" ? "" : '<div class="fin-prazos" role="group" aria-label="Filtrar por vencimento">' + PRAZOS.map(([k, r]) => { const n = S.receber.filter((t) => noPrazo(t, k)).length; return '<button type="button" class="fin-prazo' + (f.prazo === k ? " ativa" : "") + '" data-prazo="' + k + '" aria-pressed="' + (f.prazo === k) + '">' + r + (n ? '<span class="fin-prazo-n">' + n + "</span>" : "") + "</button>"; }).join("") + "</div>") +
      window.FinanceiroOrdenar.select("frOrdem", "receber", "Cliente", true) +
      '<span class="fin-esp"></span><button type="button" class="fin-modo-btn" id="frModo" aria-pressed="' + porData + '" title="' + (porData ? "Agrupar por pedido" : "Ver por data, cada parcela numa linha") + '" aria-label="' + (porData ? "Agrupar por pedido" : "Ver por data, cada parcela numa linha") + '">' + (porData ? ICONE_GRUPO : ICONE_LISTA) + '</button>' +
      (S.aba === "recebidos" ? "" : '<button class="fin-btn" id="frNovo">+ Novo recebimento</button>') + '</div>' +
      (html || '<div class="fin-vazio">Nenhuma conta a receber com esses filtros. Pedido aprovado aparece aqui sozinho, dividido em locação, frete e montagem.</div>');
    if (!porData && pagina.html) { $('finConteudo').insertAdjacentHTML('beforeend', pagina.html); pagina.bind($('finConteudo'), pintarReceber); }
    if (porData && S.recPaginaData) S.recPaginaData.bind($('finConteudo'), pintarReceber);
    const at = () => { const status = $("frStatus")?.value || "recebidos"; S.filtroR = { busca: $("frBusca").value, status, div: "", conta: $("frConta").value, prazo: status === "abertos" ? S.filtroR.prazo : "" }; pintarReceber(); };
    // clicar de novo na aba escolhida volta a mostrar tudo em aberto
    $("finConteudo").querySelectorAll("[data-prazo]").forEach((b) => b.addEventListener("click", () => { S.filtroR = { ...S.filtroR, status: "abertos", prazo: S.filtroR.prazo === b.dataset.prazo ? "" : b.dataset.prazo }; pintarReceber(); }));
    buscaAoDigitar("frBusca", at);
    ["frStatus", "frConta"].forEach((id) => $(id)?.addEventListener("change", at));
    $("frOrdem").addEventListener("change", (e) => { window.FinanceiroOrdenar.guardar("receber", e.target.value); pintarReceber(); });
    $("frNovo")?.addEventListener("click", () => novoTitulo("receber"));
    $("finConteudo").querySelectorAll("[data-reag]").forEach((b) => b.addEventListener("click", () => decidirReag(b.dataset.reag, b.dataset.acao === "aprovar")));
    $("frModo").addEventListener("click", () => { S.recModo = porData ? "pedido" : "data"; try { localStorage.setItem("fin_receber_modo", S.recModo); } catch (_) {} pintarReceber(); });
  }

  // Pedidos do Comercial para mudar a data de uma parcela além do limite de Parâmetros › Comercial (28/11/2026)
  function reagendamentosHtml() {
    const ps = (S.reagPend || []).filter((r) => S.receber.some((t) => t.id === r.receber_id));
    if (!ps.length) return "";
    return '<section class="fin-reag"><div class="fin-reag-topo"><strong>Alterações de data pedidas pelo Comercial</strong><span class="fin-reag-n">' + ps.length + "</span><small>Passaram do limite de dias do vencimento e precisam da sua aprovação</small></div>" +
      '<div class="fin-rolar"><table class="fin-tabela"><thead><tr><th>Pedido</th><th>Cliente</th><th>Pagamento</th><th class="num">Em aberto</th><th>Vencimento</th><th>Nova data</th><th>Motivo</th><th>Pedido por</th><th></th></tr></thead><tbody>' +
      ps.map((r) => {
        const t = S.receber.find((x) => x.id === r.receber_id), ped = t.pedido_id ? S.pedidos[t.pedido_id] : null;
        return "<tr><td>" + numeroPedidoCard((ped && ped.numero_pedido) || t.pedido_numero || "—") + "</td><td>" + esc((ped && ped.cliente_nome) || t.cliente_nome || "—") + "</td><td>" + esc(parcelaTxt(t)) + '</td><td class="num">' + brl(t.aberto) +
          "</td><td>" + dataBr(r.vencimento) + (r.data_anterior && r.data_anterior !== r.vencimento ? '<small class="fin-linha-meta">combinada ' + dataBr(r.data_anterior) + "</small>" : "") +
          "</td><td><b>" + dataBr(r.data_nova) + '</b><small class="fin-linha-meta">' + r.dias + " dias do vencimento</small></td><td>" + esc(r.motivo) + "</td><td>" + esc(r.solicitado_nome || "") + '<small class="fin-linha-meta">' + dataBr(r.solicitado_em) + "</small></td>" +
          '<td><div class="acoes"><button type="button" class="fin-btn peq" data-reag="' + r.id + '" data-acao="aprovar">Aprovar</button><button type="button" class="fin-btn peq claro" data-reag="' + r.id + '" data-acao="recusar">Recusar</button></div></td></tr>';
      }).join("") + "</tbody></table></div></section>";
  }
  // na linha da parcela: o Comercial pediu outra data (clicar leva ao quadro de aprovação)
  function reagSinal(t) {
    const r = (S.reagPend || []).find((x) => x.receber_id === t.id);
    return r ? '<span class="fin-reag-sinal" title="' + esc((r.solicitado_nome || "Comercial") + ": " + r.motivo) + '">⇄ Comercial pediu ' + dataBr(r.data_nova) + "</span>" : "";
  }
  function decidirReag(id, aprovar) {
    const r = (S.reagPend || []).find((x) => x.id === id); if (!r) return;
    modal(aprovar ? "Aprovar a nova data" : "Recusar a nova data",
      '<p>Nova data pedida: <b>' + dataBr(r.data_nova) + "</b> (" + r.dias + " dias do vencimento " + dataBr(r.vencimento) + ").<br>Motivo do Comercial: " + esc(r.motivo) + '</p><div class="fin-form"><label class="inteiro">' + (aprovar ? "Observação (opcional)" : "Motivo da recusa") + '<textarea name="motivo"></textarea></label></div>',
      [{ rotulo: "Voltar", classe: "claro", acao: fecharModal },
       { rotulo: aprovar ? "Aprovar" : "Recusar", acao: () => executar(async () => {
          const motivo = $("finModalCorpo").querySelector("[name=motivo]").value.trim();
          if (!aprovar && motivo.length < 3) throw new Error("Informe o motivo da recusa.");
          await rpc("fin_reagendamento_decidir", { p_empresa: S.emp, p_id: id, p_aprovar: aprovar, p_motivo: motivo });
        }, aprovar ? "Nova data aprovada." : "Pedido recusado.") }]);
  }

  // ---------------------------------------------------------------- a pagar
  function pintarPagar() {
    window.FinanceiroPagarLista.render({host: $('finConteudo'), S, esc, brl, dataBr, PRAZOS, noPrazoP, vencido, statusP, cat, contaHtml, fotoFavorecido, cartaoTag, alertaPagar, buscaAoDigitar, detalhesPagar, novoTitulo});
  }

  // ---------------------------------------------------------------- títulos: novo, editar, baixar, detalhes
  function novoTitulo(tipo) {
    const rec = tipo === "receber";
    const lista = rec ? S.clientes.map((c) => c.nome_razao) : S.fornecedores.map((f) => f.nome_fantasia || f.nome_razao_social);
    modal(rec ? "Novo recebimento" : "Novo pagamento",
      '<datalist id="finParte">' + lista.map((n) => '<option value="' + esc(n) + '">').join("") + "</datalist>" +
      '<div class="fin-form">' +
      '<label class="inteiro">' + (rec ? "Cliente" : "Fornecedor") + '<input name="parte" list="finParte" autocomplete="off"></label>' +
      '<label class="inteiro">Descrição<input name="descricao" required></label>' +
      "<label>Documento / NF<input name=\"documento\"></label>" +
      (rec ? "" : '<label>Código de barras<input name="codigo_barras"></label>') +
      '<label>Categoria<select name="categoria_id">' + opcoesCats(rec ? "entrada" : "saida", null) + "</select></label>" +
      '<label>Centro de custo<select name="centro_custo_id">' + opcoesCcs(null) + "</select></label>" +
      '<label>Conta<select name="conta_id">' + opcoesContas(null) + "</select></label>" +
      '<label>Forma<select name="forma">' + opcoesFormas("PIX") + "</select></label>" +
      (rec ? "" : '<label data-cc-campo hidden>Cartão<select name="cartao_id"><option value="">Escolha o cartão</option>' + (S.cartoes || []).filter((c) => c.ativo).map((c) => '<option value="' + c.id + '">' + esc(c.nome + (c.final ? " · final " + c.final : "")) + "</option>").join("") + "</select></label>" +
        '<label data-cc-campo hidden>Data da compra<input type="date" name="cartao_compra_em" value="' + hoje() + '"></label>') +
      '<label>Emissão<input type="date" name="emissao" value="' + hoje() + '"></label>' +
      '<label>Competência<input type="date" name="competencia" required value="' + hoje() + '"><small>Data a que a receita ou despesa pertence.</small></label>' +
      '<p class="fin-sub">Valor e parcelas</p>' +
      '<label>Valor total<input name="valor" inputmode="decimal" placeholder="0,00"></label>' +
      '<label>Parcelas<input type="number" name="parcelas" min="1" max="60" value="1"></label>' +
      '<label>1º vencimento<input type="date" name="vencimento" value="' + hoje() + '"></label>' +
      '<label>Intervalo (dias)<input type="number" name="intervalo" min="1" value="30"></label>' +
      (rec ? "" : '<label class="check inteiro"><input type="checkbox" name="requer_aprovacao"> Precisa de aprovação antes de pagar</label>') +
      '<label class="inteiro">Observações<textarea name="observacoes"></textarea></label>' +
      '<p class="fin-info" id="finParcelasPrev"></p></div>',
      [{ rotulo: "Cancelar", classe: "claro", acao: fecharModal }, { rotulo: "Salvar", acao: () => salvarNovo(tipo) }],
      (corpo) => {
        const emissao = corpo.querySelector('[name="emissao"]'), competencia = corpo.querySelector('[name="competencia"]');
        let competenciaManual = false;
        competencia.addEventListener("input", () => { competenciaManual = true; });
        emissao.addEventListener("input", () => { if (!competenciaManual) competencia.value = emissao.value; });
        const prev = () => {
          const d = campos(corpo), cc = !rec && d.forma === "Cartão de crédito";
          corpo.querySelectorAll("[data-cc-campo]").forEach((x) => { x.hidden = !cc; });
          const venc = corpo.querySelector("[name=vencimento]"), inter = corpo.querySelector("[name=intervalo]");
          if (venc) venc.closest("label").hidden = cc; if (inter) inter.closest("label").hidden = cc;
          if (cc && !(S.cartoes || []).some((c) => c.ativo)) { $("finParcelasPrev").textContent = "Nenhum cartão cadastrado: cadastre em Conciliações → Cartões → Configurar cartões."; return; }
          const p = parcelasDe(d);
          $("finParcelasPrev").textContent = p.length ? (cc && d.cartao_id ? "Cada parcela vence na fatura em que cai: " : "") + p.map((x, i) => (i + 1) + "ª " + dataBr(x.vencimento) + " " + brl(x.valor)).join(" · ") : (cc ? "Escolha o cartão e informe o valor." : "Informe o valor.");
        };
        corpo.addEventListener("input", prev); prev();
      });
  }
  function parcelasDe(d) {
    const total = num(d.valor), n = Math.max(1, parseInt(d.parcelas, 10) || 1), passo = Math.max(1, parseInt(d.intervalo, 10) || 30);
    const cartao = d.forma === "Cartão de crédito" && d.cartao_id ? (S.cartoes || []).find((c) => c.id === d.cartao_id) : null;
    if (d.forma === "Cartão de crédito" && !cartao && d.cartao_id !== undefined) return [];
    if (total <= 0 || (!cartao && !d.vencimento) || (cartao && !d.cartao_compra_em)) return [];
    const base = Math.round((total / n) * 100) / 100;
    return Array.from({ length: n }, (_, i) => ({ vencimento: cartao ? cartaoVencimento(cartao, d.cartao_compra_em, i + 1) : somaDias(d.vencimento, i * passo), valor: i === n - 1 ? Math.round((total - base * (n - 1)) * 100) / 100 : base }));
  }
  async function salvarNovo(tipo) {
    const d = campos($("finModalCorpo")), rec = tipo === "receber";
    const parc = parcelasDe(d);
    if (!d.descricao.trim()) return erroModal("Informe a descrição.");
    if (!d.competencia) return erroModal("Informe a competência.");
    if (!rec && d.forma === "Cartão de crédito" && !d.cartao_id) return erroModal("Escolha o cartão de crédito (cadastre em Conciliações → Cartões).");
    if (!parc.length) return erroModal("Informe o valor e o vencimento.");
    const nome = d.parte.trim();
    const achado = rec ? S.clientes.find((c) => c.nome_razao === nome) : S.fornecedores.find((f) => (f.nome_fantasia || f.nome_razao_social) === nome);
    const cab = { descricao: d.descricao, documento: d.documento, categoria_id: d.categoria_id, centro_custo_id: d.centro_custo_id, conta_id: d.conta_id, forma: d.forma, emissao: d.emissao, competencia: d.competencia, observacoes: d.observacoes };
    if (rec) Object.assign(cab, { cliente_id: achado?.id || "", cliente_nome: nome, componente: "outro" });
    else Object.assign(cab, { fornecedor_id: achado?.id || "", fornecedor_nome: nome, codigo_barras: d.codigo_barras, requer_aprovacao: !!d.requer_aprovacao },
      d.forma === "Cartão de crédito" && d.cartao_id ? { cartao_id: d.cartao_id, cartao_compra_em: d.cartao_compra_em } : {});
    await executar(() => rpc("fin_criar_titulo", { p_empresa: S.emp, p_tipo: tipo, p_cab: cab, p_parcelas: parc }), rec ? "Recebimento lançado." : "Pagamento lançado.");
  }

  function composicaoPagar(t) {
    if (!Array.isArray(t.rateio) || !t.rateio.length) return "";
    return '<section class="fpd-bloco"><h5>Composição por plano de contas</h5><p>Distribuição proporcional desta parcela. Frete e desconto acompanham os itens.</p>' +
      '<table class="fin-tabela"><thead><tr><th>Plano de contas / itens</th><th class="num">Valor</th></tr></thead><tbody>' +
      t.rateio.map(r => '<tr><td><b>' + esc(cat(r.categoria_id)?.nome || "Sem categoria") + '</b>' +
        (r.itens || []).map(i => '<small style="display:block">' + esc(i.nome || "Item") + (i.finalidade ? ' · ' + esc(i.finalidade) : '') + '</small>').join('') +
        '</td><td class="num">' + brl(Number(t.valor) * Number(r.fator)) + '</td></tr>').join('') + '</tbody></table></section>';
  }
  function editarTitulo(tipo, id) {
    const t = (tipo === "receber" ? S.receber : S.pagar).find((x) => x.id === id);
    if (!t) return;
    const rec = tipo === "receber", semBaixa = Number(rec ? t.recebido : t.pago) === 0;
    const rateio = !rec && Array.isArray(t.rateio) && t.rateio.length ? t.rateio : null;
    modal("Editar " + (rec ? "recebimento" : "pagamento"),
      '<div class="fin-form">' +
      (rec && t.origem === "pedido" ? '<p class="fin-info"><b>' + esc(parcelaTxt(t)) + "</b> do pedido " + esc(t.pedido_numero || "") + ". O valor vem do pedido; aqui você escolhe a conta que recebe.</p>" : "") +
      '<label class="inteiro">Conta que ' + (rec ? "recebe" : "paga") + '<select name="conta_id">' + opcoesContas(t.conta_id) + "</select></label>" +
      '<label class="inteiro">Descrição<input name="descricao" value="' + esc(t.descricao) + '"></label>' +
      '<label>Documento<input name="documento" value="' + esc(t.documento || "") + '"></label>' +
      '<label>Forma<select name="forma">' + opcoesFormas(t.forma) + "</select></label>" +
      '<label>Vencimento<input type="date" name="vencimento" value="' + t.vencimento + '"' + (semBaixa ? "" : " disabled") + "></label>" +
      (!rec || t.origem !== "pedido" ? '<label>Valor<input name="valor" value="' + String(t.valor).replace(".", ",") + '"' + (semBaixa ? "" : " disabled") + "></label>" : "<label></label>") +
      '<label>Competência<input type="date" name="competencia" required value="' + esc(t.competencia || t.emissao || t.vencimento || "") + '"><small>Data a que a receita ou despesa pertence.</small></label>' +
      (rateio ? '<div class="inteiro"><b>Composição por plano de contas</b>' + rateio.map((r,i) => '<label>' +
        esc((r.itens || []).map(x => x.nome).join(', ') || 'Parte ' + (i+1)) + ' · ' + brl(Number(t.valor)*Number(r.fator)) +
        '<select name="rateio_' + i + '">' + opcoesCats('saida',r.categoria_id) + '</select></label>').join('') +
        '<label>Motivo da correção<textarea name="motivo_classificacao" maxlength="1000"></textarea></label></div>' :
      '<label>Categoria<select name="categoria_id">' + opcoesCats(rec ? "entrada" : "saida", t.categoria_id) + "</select></label>") +
      '<label>Centro de custo<select name="centro_custo_id">' + opcoesCcs(t.centro_custo_id) + "</select></label>" +
      (rec ? "" : '<label class="inteiro">Código de barras<input name="codigo_barras" value="' + esc(t.codigo_barras || "") + '"></label>') +
      '<label class="inteiro">Observações<textarea name="observacoes">' + esc(t.observacoes || "") + "</textarea></label></div>",
      [{ rotulo: "Cancelar", classe: "claro", acao: fecharModal }, { rotulo: "Salvar", acao: async () => {
        const d = campos($("finModalCorpo")), dados = {};
        if (!d.competencia) return erroModal("Informe a competência.");
        if (d.competencia !== t.competencia) dados.competencia = d.competencia;
        if (rateio && rateio.some((r,i) => d['rateio_'+i] !== r.categoria_id)) {
          if (String(d.motivo_classificacao || '').trim().length < 5) return erroModal('Informe o motivo da correção da classificação.');
          dados.rateio = rateio.map((r,i) => ({categoria_id:d['rateio_'+i]}));
          dados.motivo_classificacao = d.motivo_classificacao.trim();
          dados.rateio_versao = t.updated_at;
        }
        if (d.conta_id !== (t.conta_id || "")) dados.conta_id = d.conta_id;
        ["descricao", "documento", "forma", "categoria_id", "centro_custo_id", "observacoes", "codigo_barras"].forEach((k) => { if (k in d && d[k] !== (t[k] || "")) dados[k] = d[k]; });
        if (semBaixa && d.vencimento && d.vencimento !== t.vencimento) dados.vencimento = d.vencimento;
        if (semBaixa && "valor" in d && num(d.valor) !== Number(t.valor)) dados.valor = num(d.valor);
        if (!Object.keys(dados).length) return fecharModal();
        await executar(() => rpc("fin_editar_titulo", { p_empresa: S.emp, p_tipo: tipo, p_id: id, p_dados: dados }), "Salvo.");
      } }]);
  }

  function registrarCredito(cliente, clientes) {
    modal('Registrar crédito do decorador', '<div class="fin-form"><p class="fin-info inteiro">Registre um crédito já reconhecido, como um valor pago a maior. Ele ficará disponível na conta corrente até a devolução. Este lançamento não registra uma nova entrada de dinheiro no caixa.</p>' +
      '<label class="inteiro">Decorador<select name="cliente">' + '<option value="">Escolha o decorador</option>' + clientes.map(c=>'<option value="'+esc(c.id)+'"'+(c.id===cliente?' selected':'')+'>'+esc(c.nome_razao)+'</option>').join('') + '</select></label>' +
      '<label>Origem<select name="tipo"><option value="pagamento_maior">Pagamento a maior</option><option value="adiantamento">Adiantamento</option><option value="ajuste">Ajuste</option><option value="outro">Outro crédito</option></select></label>' +
      '<label>Valor<input name="valor" inputmode="decimal" placeholder="0,00"></label><label>Data<input name="data" type="date" value="'+hoje()+'"></label><label class="inteiro">Observação obrigatória<textarea name="obs" required rows="3" placeholder="Explique a origem do crédito e identifique o pedido ou recebimento"></textarea></label></div>',
      [{rotulo:'Cancelar',classe:'claro',acao:fecharModal},{rotulo:'Registrar crédito',acao:async()=>{
        const d=campos($('finModalCorpo'));
        if(!d.cliente || num(d.valor)<=0 || !d.data || !d.obs.trim()){erroModal('Informe o decorador, valor, data e a observação do crédito.');return;}
        await executar(()=>rpc('fin_cliente_registrar_credito',{p_empresa:S.emp,p_cliente:d.cliente,p_tipo:d.tipo,p_valor:num(d.valor),p_data:d.data,p_obs:d.obs.trim()}),'Crédito registrado na conta corrente.');
      }}]);
  }
  // Registrar recebimento/pagamento à mão saiu (30/out/2026): o reconhecimento é pela conciliação em Bancos
  // ou, se foi em dinheiro, por um lançamento no caixa físico.

  async function detalhes(tipo, id) {
    const t = (tipo === "receber" ? S.receber : S.pagar).find((x) => x.id === id);
    if (!t) return;
    const rec = tipo === "receber";
    const { data: baixas } = await S.sb.from("fin_baixas").select("*").eq("empresa_id", S.emp).eq(rec ? "receber_id" : "pagar_id", id).order("data");
    const [cls, rot] = rec ? statusR(t) : statusP(t);
    const linhas = [
      ["Status", '<span class="fin-status ' + cls + '">' + esc(rot) + "</span>"],
      rec ? ["Cliente", esc(t.cliente_nome || "-")] : ["Fornecedor", esc(t.fornecedor_nome || "-")],
      rec && t.pedido_numero ? ["Pedido", esc(t.pedido_numero) + " · " + esc(parcelaTxt(t))] : null,
      ["Descrição", esc(t.descricao)], ["Documento", esc(t.documento || "-")], ["Parcela", t.parcela + " de " + t.parcelas],
      ["Vencimento", dataBr(t.vencimento) + (t.programado_para ? " · programado " + dataBr(t.programado_para) : "")],
      ["Valor", brl(t.valor)], [rec ? "Recebido" : "Pago", brl(rec ? t.recebido : t.pago)], ["Em aberto", brl(t.aberto)],
      ["Conta", contaHtml(t.conta_id)], ["Categoria", esc(cat(t.categoria_id)?.nome || "-")], ["Forma", esc(t.forma || "-")],
      t.cancelamento_motivo ? ["Cancelado", esc(t.cancelamento_motivo)] : null, t.observacoes ? ["Observações", esc(t.observacoes)] : null
    ].filter(Boolean);
    modal(rec ? "Conta a receber" : "Conta a pagar",
      '<table class="fin-tabela"><tbody>' + linhas.map(([a, b]) => '<tr><th style="width:160px">' + a + "</th><td>" + b + "</td></tr>").join("") + "</tbody></table>" +
      '<h4 style="margin:18px 0 8px">Baixas</h4>' + ((baixas || []).length ? '<table class="fin-tabela"><thead><tr><th>Data</th><th>Conta</th><th class="num">Valor</th><th class="num">Líquido</th><th>Origem</th><th></th></tr></thead><tbody>' +
        baixas.map((b) => "<tr" + (b.estornado_em ? ' style="opacity:.5;text-decoration:line-through"' : "") + "><td>" + dataBr(b.data) + "</td><td>" + esc(conta(b.conta_id)?.nome || "-") + '</td><td class="num">' + brl(b.valor) + '</td><td class="num">' + brl(b.liquido) + "</td><td>" + esc({ manual: "Manual", gateway: "PIX do gateway", conciliacao: "Extrato" }[b.origem] || b.origem) + (b.estornado_em ? " · estornada" : "") + "</td><td>" +
          (b.estornado_em || b.origem === "conciliacao" ? "" : '<button type="button" class="fin-btn peq verm" data-estornar="' + b.id + '">Estornar</button>') + "</td></tr>").join("") + "</tbody></table>" : '<p class="fin-vazio">Nenhuma baixa.</p>'),
      [t.origem !== 'bv' && t.status !== "cancelado" && Number(rec ? t.recebido : t.pago) === 0 ? { rotulo: "Cancelar título", classe: "verm", acao: () => cancelar(tipo, id) } : null, { rotulo: "Fechar", classe: "claro", acao: fecharModal }].filter(Boolean),
      (corpo) => corpo.addEventListener("click", async (e) => {
        const b = e.target.closest("[data-estornar]"); if (!b) return;
        const motivo = prompt("Motivo do estorno:"); if (!motivo) return;
        await executar(() => rpc("fin_estornar_baixa", { p_empresa: S.emp, p_baixa: b.dataset.estornar, p_motivo: motivo }), "Baixa estornada.");
      }));
  }
  function caberNaTela() {
    const d = $("finModal"); d.style.zoom = "";
    requestAnimationFrame(() => { const alto = d.getBoundingClientRect().height, livre = innerHeight - 24;
      if (alto > livre) d.style.zoom = String(Math.max(0.72, livre / alto)); });
  }
  // Detalhes da conta a receber (28/11): mesma janela da conta a pagar; abre ao clicar na linha.
  // Quem pagou pelo link (dez/2026): nome e CPF informados pelo cliente antes de gerar o PIX (CPF cifrado; "Ver CPF"
  // abre pela função financeiro-protegido, com permissão e registro).
  function pagadoresHtml(lista) {
    const vistos = new Set(), unicos = (lista || []).filter((x) => { const k = (x.pagador_nome || "") + "|" + (x.pagador_mascara || ""); if (vistos.has(k)) return false; vistos.add(k); return true; });
    if (!unicos.length) return "";
    return '<section class="fpd-bloco"><h5>Quem pagou pelo link</h5><ul class="fpd-pagadores">' + unicos.map((x) =>
      "<li><div><b>" + esc(x.pagador_nome) + '</b><small><span data-doc-pagador="' + x.id + '">CPF ' + esc(x.pagador_mascara || "—") + "</span> · " + (x.paid_at || x.status === "approved" ? "pagou em " + dataBr(String(x.paid_at || x.created_at).slice(0, 10)) : "gerou o PIX em " + dataBr(String(x.created_at).slice(0, 10))) + "</small></div>" +
      '<button type="button" class="fin-btn peq claro" data-ver-pagador="' + x.id + '">Ver CPF</button></li>').join("") + "</ul></section>";
  }
  async function verDocumentoPagador(btn) {
    btn.disabled = true;
    try {
      const { data, error } = await S.sb.functions.invoke("financeiro-protegido", { body: { action: "revelar_pagador", empresa_id: S.emp, pagamento_id: btn.dataset.verPagador } });
      let msg = data?.error || "";
      if (error && !msg) { try { msg = (await error.context?.json?.())?.error || ""; } catch (_) { /* sem corpo */ } msg = msg || error.message; }
      if (msg) throw new Error(msg);
      const alvo = document.querySelector('[data-doc-pagador="' + btn.dataset.verPagador + '"]');
      if (alvo) alvo.textContent = (data.documento.length === 14 ? "CNPJ " : "CPF ") + data.documento.replace(data.documento.length === 14 ? /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/ : /^(\d{3})(\d{3})(\d{3})(\d{2})$/, data.documento.length === 14 ? "$1.$2.$3/$4-$5" : "$1.$2.$3-$4");
      btn.remove();
    } catch (err) { btn.disabled = false; avisar(err.message || String(err)); }
  }
  async function detalhesReceber(id) {
    const t = S.receber.find((x) => x.id === id);
    if (!t) return;
    const ler = (p) => Promise.resolve(p).then((r) => (r && r.data) || []).catch(() => []);
    const [baixas, rastro, pixPagadores] = await Promise.all([
      ler(S.sb.from("fin_baixas").select("*").eq("empresa_id", S.emp).eq("receber_id", id).order("data")),
      lerRastro("receber", id),
      ler(S.sb.from("payment_gateway_payments").select("id,pagador_nome,pagador_mascara,status,paid_at,created_at,amount").eq("empresa_id", S.emp).eq("receber_id", id).not("pagador_nome", "is", null).order("created_at", { ascending: false }))
    ]);
    if (t.pedido_id && !S.pedidos[t.pedido_id]) {
      const ped = await ler(S.sb.from("separacoes_pedidos").select("id,numero_pedido,cliente_nome,tipo_evento,data_evento,data_evento_fim,data_entrega,data_coleta,local_nome,valor_total,status_comercial,obs_fin:observacoes->>financeiro").eq("id", t.pedido_id));
      if (ped[0]) S.pedidos[ped[0].id] = ped[0];
    }
    const p = t.pedido_id ? S.pedidos[t.pedido_id] || {} : null;
    const [cls, rot] = statusR(t), c = cat(t.categoria_id), cc = S.ccs.find((x) => x.id === t.centro_custo_id);
    const aberto = !["recebido", "cancelado"].includes(t.status);
    const rec = Number(t.recebido) || 0, pct = Number(t.valor) > 0 ? Math.min(100, Math.round((rec / Number(t.valor)) * 100)) : 0;
    const prazo = prazoTexto({ ...t, status: aberto ? t.status : "pago" }), info = (r, v) => (v ? '<div class="fpd-info"><span>' + r + "</span><b>" + v + "</b></div>" : "");
    let origemHtml = "";
    if (p) {
      const evento = p.data_evento ? dataBr(p.data_evento) + (p.data_evento_fim && p.data_evento_fim !== p.data_evento ? " a " + dataBr(p.data_evento_fim) : "") : "";
      const dados = [p.tipo_evento && ["Evento", esc(p.tipo_evento)], evento && ["Data", evento], p.local_nome && ["Local", esc(p.local_nome)], p.data_entrega && ["Entrega", dataBr(p.data_entrega)], p.data_coleta && ["Coleta", dataBr(p.data_coleta)], p.valor_total && ["Valor do pedido", brl(p.valor_total)]].filter(Boolean);
      const sit = t.pedido_id ? situacaoPedido(t.pedido_id) : null;
      origemHtml = '<article class="fpd-pedido"><header><div class="fpd-ped-quem">' + fotoCliente(p, t, "peq") + '<span class="fpd-selo">Pedido ' + esc(p.numero_pedido || t.pedido_numero || "—") + "</span><strong>" + esc(p.cliente_nome || t.cliente_nome || "Pedido") + "</strong></div>" +
        '<a class="fpd-abrir" href="../Comercial/Pedidos/pedido.html?pedido=' + encodeURIComponent(t.pedido_id) + '&modo=editar">Abrir pedido →</a></header>' +
        (dados.length ? '<div class="fpd-ped-dados">' + dados.map(([a, b]) => "<div><span>" + a + "</span><b>" + b + "</b></div>").join("") + "</div>" : "") +
        (obsFin(p) ? '<div class="fpd-obs fpd-obs-fin"><span>Observação do Comercial para o Financeiro</span><p>' + esc(obsFin(p)) + "</p></div>" : "") +
        (sit ? '<div class="fpd-ped-pago"><div class="fpd-barra"><i style="width:' + sit.pct + '%"></i></div><small>Pedido: ' + brl(sit.recebido) + " recebido de " + brl(sit.total) + " · " + sit.pagas + " de " + sit.ts.length + " parcela(s) pagas</small></div>" : "") + "</article>";
    } else {
      origemHtml = '<div class="fpd-fech"><span class="fpd-selo claro">' + esc({ manual: "Manual", conciliacao: "Conciliação", caixa: "Caixa" }[t.origem] || "Lançamento") + "</span><div><b>" + esc(t.cliente_nome || "Sem cliente") + "</b><small>Conta a receber lançada à mão, sem pedido</small></div></div>";
    }
    const baixasHtml = baixas.length ? '<ul class="fpd-linha-tempo">' + baixas.map((b) => '<li class="' + (b.estornado_em ? "estornada" : "") + '"><i></i><div><b>' + brl(b.valor) + "</b> em " + dataBr(b.data) + "<small>" + esc(conta(b.conta_id)?.nome || "Sem conta") + " · " + esc({ manual: "Manual", gateway: "PIX do link de pagamento", conciliacao: "Extrato do banco" }[b.origem] || b.origem || "") + (b.estornado_em ? " · estornada" : "") + "</small></div>" +
      (b.estornado_em || b.origem === "conciliacao" ? "" : '<button type="button" class="fin-btn peq verm" data-estornar="' + b.id + '">Estornar</button>') + "</li>").join("") + "</ul>" : '<p class="fpd-vazio">Nenhum recebimento ainda. O recebimento é reconhecido pela conciliação em Conciliações ou pelo PIX do link de pagamento.</p>';
    const corpo =
      '<div class="fpd">' +
      '<section class="fpd-topo"><div class="fpd-quem"><span class="fpd-origem">' + esc(t.pedido_id ? "Pedido " + (p?.numero_pedido || t.pedido_numero || "") : "Conta a receber") + "</span><h4>" + esc(t.cliente_nome || p?.cliente_nome || "Sem cliente") + '</h4><p class="fpd-para"><span>Para que é</span>' + esc(t.descricao || parcelaTxt(t)) + "</p>" + '<p class="fpd-para-sub">' + esc([parcelaTxt(t), c && (c.nome + (cc ? " · " + cc.nome : ""))].filter(Boolean).join(" · ")) + "</p>" + '<span class="fin-status ' + cls + '">' + esc(rot) + "</span></div>" +
      '<div class="fpd-valor receber"><span>' + (aberto ? "Em aberto" : "Valor") + "</span><strong>" + brl(aberto ? t.aberto : t.valor) + "</strong><small>Vencimento " + dataBr(t.vencimento) + (t.programado_para ? " · combinado " + dataBr(t.programado_para) : "") + (prazo ? ' · <em class="' + (prazo.startsWith("vencido") ? "atraso" : "") + '">' + prazo + "</em>" : "") + "</small>" +
      '<div class="fpd-barra" title="' + pct + '% recebido"><i style="width:' + pct + '%"></i></div><small>' + brl(rec) + " recebido de " + brl(t.valor) + "</small></div></section>" +
      '<div class="fpd-cols"><div class="fpd-col">' +
      '<section class="fpd-bloco"><h5>De onde vem esta conta</h5>' + origemHtml + "</section>" +
      '<section class="fpd-bloco"><h5>Quem gerou e quando</h5>' + rastroHtml(rastro) + "</section>" +
      '</div><div class="fpd-col">' +
      '<section class="fpd-bloco"><h5>Informações</h5><div class="fpd-grade">' +
      info("Conta que recebe", esc(conta(t.conta_id)?.nome || "")) + info("Forma", esc(t.forma || "")) + info("Documento", esc(t.documento || "")) +
      info("Competência", t.competencia ? dataBr(t.competencia) : "") + info("Emissão", t.emissao ? dataBr(t.emissao) : "") + info("Lançado em", t.created_at ? dataHora(t.created_at) : "") +
      "</div>" + (t.observacoes ? '<div class="fpd-obs"><span>Observações</span><p>' + esc(t.observacoes) + "</p></div>" : "") +
      (t.cancelamento_motivo ? '<div class="fpd-obs"><span>Cancelamento</span><p>' + esc(t.cancelamento_motivo) + "</p></div>" : "") + "</section>" +
      pagadoresHtml(pixPagadores) +
      '<section class="fpd-bloco"><h5>Recebimentos</h5>' + baixasHtml + "</section></div></div></div>";
    const botoes = [
      t.status !== "cancelado" && rec === 0 ? { rotulo: "Cancelar conta", classe: "verm", acao: () => cancelar("receber", id) } : null,
      aberto ? { rotulo: "Alterar data", classe: "claro", acao: () => { fecharModal(); reagendarTitulo("receber", id); } } : null,
      S.baixaManual?.baixa_manual_receber && aberto ? { rotulo: "Marcar como recebido", classe: "verde", acao: () => { fecharModal(); baixar("receber", id); } } : null,
      t.status !== "cancelado" ? { rotulo: "Editar", classe: "claro", acao: () => editarTitulo("receber", id) } : null,
      { rotulo: "Fechar", classe: "claro", acao: fecharModal }
    ].filter(Boolean);
    modal("Conta a receber", corpo, botoes, (cx) => cx.addEventListener("click", async (e) => {
      const vp = e.target.closest("[data-ver-pagador]"); if (vp) { verDocumentoPagador(vp); return; }
      const b = e.target.closest("[data-estornar]"); if (!b) return;
      const motivo = prompt("Motivo do estorno:"); if (!motivo) return;
      await executar(() => rpc("fin_estornar_baixa", { p_empresa: S.emp, p_baixa: b.dataset.estornar, p_motivo: motivo }), "Baixa estornada.");
    }));
    $("finModal").classList.add("fin-modal-detalhe"); caberNaTela();
  }
  // Detalhes da conta a pagar (nov/2026): abre ao clicar na linha. Mostra de onde veio a conta (pedido do evento,
  // fechamento de frete/Uber/freelancer, BV, compra), a classificação, os pagamentos e as ações (programar, editar,
  // aprovar, cancelar), que saíram da linha da tabela.
  const ORIGEM_P = { manual: "Lançamento manual", compra: "Compra (pedido de compra)", frete: "Fechamento de frete", uber: "Corridas de Uber", free: "Pagamento de freelancer", bv: "BV do decorador", manutencao_predial: "Manutenção predial", conciliacao: "Conciliação bancária", caixa: "Caixa físico" };
  const CUSTO_CAT = { equipe: "Equipe", frete: "Frete", uber: "Uber", terceiros: "Terceiros", personalizacao: "Personalização", reparo: "Reparo", impostos: "Impostos", outros: "Outros" };
  const FECH_PREF = { frete: "FR", uber: "UB", free: "FL" };
  function prazoTexto(t) {
    if (["pago", "cancelado"].includes(t.status) || !t.vencimento) return "";
    const d = Math.round((new Date(t.vencimento + "T12:00:00") - new Date(hoje() + "T12:00:00")) / 864e5);
    if (d === 0) return "vence hoje";
    return d > 0 ? "vence em " + d + (d === 1 ? " dia" : " dias") : "vencido há " + -d + (d === -1 ? " dia" : " dias");
  }
  // (28/11) "Quem gerou e quando": linha do tempo de como a conta nasceu, com foto, nome, dia e horário.
  const iniciais = (n) => String(n || "?").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase() || "?";
  const dataHora = (v) => { if (!v) return ""; const d = new Date(v); return isNaN(d) ? "" : d.toLocaleDateString("pt-BR") + " às " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
  async function lerRastro(tipo, id) {
    try { const r = await rpc("fin_titulo_rastro", { p_empresa: S.emp, p_tipo: tipo, p_id: id }); return (r && r.eventos) || []; } catch (e) { console.error(e); return []; }
  }
  function rastroHtml(eventos) {
    const lista = eventos.filter((e) => e && e.o_que).sort((a, b) => String(a.quando || "").localeCompare(String(b.quando || "")));
    if (!lista.length) return '<p class="fpd-vazio">Sem registro de quem gerou esta conta.</p>';
    return '<ol class="fpd-rastro">' + lista.map((e) => {
      const foto = e.quem_id ? '<img src="' + S.sb.storage.from("avatares").getPublicUrl(S.emp + "/" + e.quem_id + ".jpg").data.publicUrl + '" alt="" onerror="this.remove()">' : "";
      return '<li class="' + (e.conta ? "conta" : "") + '"><span class="fpd-av">' + esc(e.quem === "Sistema" ? "⚙" : iniciais(e.quem)) + foto + "</span><div><b>" + esc(e.o_que) + "</b><small>" +
        esc([e.quem, dataHora(e.quando)].filter(Boolean).join(" · ")) + "</small></div></li>";
    }).join("") + "</ol>";
  }
  async function detalhesPagar(id) {
    const t = S.pagar.find((x) => x.id === id);
    if (!t) return;
    const ler = (p) => Promise.resolve(p).then((r) => (r && r.data) || []).catch(() => []);
    const [baixas, custos, fechs, bvs, compras] = await Promise.all([
      ler(S.sb.from("fin_baixas").select("*").eq("empresa_id", S.emp).eq("pagar_id", id).order("data")),
      ler(S.sb.from("fin_custos_evento").select("pedido_id,categoria,descricao,valor,cancelado_em").eq("empresa_id", S.emp).eq("pagar_id", id)),
      ler(S.sb.from("logistica_fechamentos").select("tipo,numero,beneficiario,total,vencimento,obs,status,criado_por_nome,criado_em").eq("empresa_id", S.emp).eq("pagar_id", id)),
      ler(S.sb.from("fin_bv_partes").select("pedido_id,cliente_id,percentual,valor,ativo").eq("empresa_id", S.emp).eq("pagar_id", id)),
      t.origem === "compra" && t.origem_id ? ler(S.sb.from("compras_registros").select("numero,status").eq("id", t.origem_id)) : []
    ]);
    const rastro = await lerRastro("pagar", id);
    const porPedido = {};
    custos.filter((c) => !c.cancelado_em).forEach((c) => { (porPedido[c.pedido_id] ||= []).push({ rot: CUSTO_CAT[c.categoria] || c.categoria, desc: c.descricao, valor: c.valor }); });
    bvs.filter((b) => b.ativo !== false).forEach((b) => { (porPedido[b.pedido_id] ||= []).push({ rot: "BV", desc: "BV de " + Number(b.percentual || 0).toLocaleString("pt-BR") + "% da locação", valor: b.valor }); });
    const ids = Object.keys(porPedido).filter((x) => !S.pedidos[x]);
    if (ids.length) {
      const peds = await ler(S.sb.from("separacoes_pedidos").select("id,numero_pedido,cliente_nome,tipo_evento,data_evento,data_evento_fim,data_entrega,data_coleta,local_nome,valor_total,status_comercial,obs_fin:observacoes->>financeiro").in("id", ids));
      peds.forEach((p) => { S.pedidos[p.id] = p; });
    }
    const [cls, rot] = statusP(t), c = cat(t.categoria_id), cc = S.ccs.find((x) => x.id === t.centro_custo_id);
    const aberto = !["pago", "cancelado"].includes(t.status), aguard = t.requer_aprovacao && t.aprovacao === "pendente" && t.status !== "cancelado";
    const bloqueado = t.manutencao_confirmada === false;
    const pago = Number(t.pago) || 0, pct = Number(t.valor) > 0 ? Math.min(100, Math.round((pago / Number(t.valor)) * 100)) : 0;
    const prazo = prazoTexto(t), info = (r, v) => (v ? '<div class="fpd-info"><span>' + r + "</span><b>" + v + "</b></div>" : "");
    const pedidosHtml = Object.entries(porPedido).map(([pid, itens]) => {
      const p = S.pedidos[pid] || {};
      const evento = p.data_evento ? dataBr(p.data_evento) + (p.data_evento_fim && p.data_evento_fim !== p.data_evento ? " a " + dataBr(p.data_evento_fim) : "") : "";
      const dados = [p.tipo_evento && ["Evento", esc(p.tipo_evento)], evento && ["Data", evento], p.local_nome && ["Local", esc(p.local_nome)], p.data_entrega && ["Entrega", dataBr(p.data_entrega)], p.data_coleta && ["Coleta", dataBr(p.data_coleta)]].filter(Boolean);
      return '<article class="fpd-pedido"><header><div><span class="fpd-selo">Pedido ' + esc(p.numero_pedido || "—") + "</span><strong>" + esc(p.cliente_nome || "Pedido") + "</strong></div>" +
        '<a class="fpd-abrir" href="../Comercial/Pedidos/pedido.html?pedido=' + encodeURIComponent(pid) + '&modo=editar">Abrir pedido →</a></header>' +
        (dados.length ? '<div class="fpd-ped-dados">' + dados.map(([a, b]) => "<div><span>" + a + "</span><b>" + b + "</b></div>").join("") + "</div>" : "") +
        '<ul class="fpd-custos">' + itens.map((i) => "<li><span>" + esc(i.rot) + "</span><em>" + esc(i.desc || "") + "</em><b>" + brl(i.valor) + "</b></li>").join("") + "</ul></article>";
    }).join("");
    const fechHtml = fechs.map((f) => '<div class="fpd-fech"><span class="fpd-selo claro">' + (FECH_PREF[f.tipo] || "FC") + "-" + String(f.numero).padStart(4, "0") + "</span><div><b>" + esc(f.beneficiario) + "</b><small>Fechado" + (f.criado_por_nome ? " por " + esc(f.criado_por_nome) : "") + (f.criado_em ? " em " + dataBr(f.criado_em) : "") + (f.obs ? " · " + esc(f.obs) : "") + "</small></div><b>" + brl(f.total) + "</b></div>").join("");
    const comp = compras[0];
    const compraHtml = comp ? '<div class="fpd-fech"><span class="fpd-selo claro">PC-' + String(comp.numero).padStart(4, "0") + "</span><div><b>Pedido de compra</b><small>Situação: " + esc(comp.status || "-") + "</small></div></div>" : "";
    const origemHtml = fechHtml + compraHtml + pedidosHtml;
    const baixasHtml = baixas.length ? '<ul class="fpd-linha-tempo">' + baixas.map((b) => '<li class="' + (b.estornado_em ? "estornada" : "") + '"><i></i><div><b>' + brl(b.valor) + "</b> em " + dataBr(b.data) + "<small>" + esc(conta(b.conta_id)?.nome || "Sem conta") + " · " + esc({ manual: "Manual", gateway: "PIX do gateway", conciliacao: "Extrato do banco" }[b.origem] || b.origem || "") + (b.estornado_em ? " · estornada" : "") + "</small></div>" +
      (b.estornado_em || b.origem === "conciliacao" ? "" : '<button type="button" class="fin-btn peq verm" data-estornar="' + b.id + '">Estornar</button>') + "</li>").join("") + "</ul>" : '<p class="fpd-vazio">Nenhum pagamento registrado. O pagamento é reconhecido pela conciliação em Conciliações.</p>';
    const corpo =
      '<div class="fpd">' +
      '<section class="fpd-topo"><div class="fpd-quem"><span class="fpd-origem">' + esc(ORIGEM_P[t.origem] || t.origem || "Lançamento") + "</span><h4>" + esc(t.fornecedor_nome || "Sem fornecedor") + '</h4><p class="fpd-para"><span>Para que é</span>' + esc(t.descricao || "—") + (t.parcelas > 1 ? " · parcela " + t.parcela + " de " + t.parcelas : "") + "</p>" + (c ? '<p class="fpd-para-sub">' + esc(c.nome + (cc ? " · " + cc.nome : "")) + "</p>" : "") + '<span class="fin-status ' + cls + '">' + esc(rot) + "</span></div>" +
      '<div class="fpd-valor"><span>' + (aberto ? "Em aberto" : "Valor") + "</span><strong>" + brl(aberto ? t.aberto : t.valor) + "</strong><small>Vencimento " + dataBr(t.vencimento) + (prazo ? ' · <em class="' + (prazo.startsWith("vencido") ? "atraso" : "") + '">' + prazo + "</em>" : "") + "</small>" +
      '<div class="fpd-barra" title="' + pct + '% pago"><i style="width:' + pct + '%"></i></div><small>' + brl(pago) + " pago de " + brl(t.valor) + "</small></div></section>" +
      (bloqueado ? '<p class="fpd-alerta">Pagar somente depois da confirmação do serviço em Compras → Serviços.</p>' : "") +
      (aguard ? '<p class="fpd-alerta amarelo">Esta conta precisa de aprovação antes de ser paga.</p>' : "") +
      (t.aprovacao === "reprovada" ? '<p class="fpd-alerta">Reprovada' + (t.aprovacao_obs ? ": " + esc(t.aprovacao_obs) : "") + "</p>" : "") +
      '<div class="fpd-cols"><div class="fpd-col">' +
      (origemHtml ? '<section class="fpd-bloco"><h5>De onde vem esta conta</h5>' + origemHtml + "</section>" : "") +
      composicaoPagar(t) +
      '<section class="fpd-bloco"><h5>Quem gerou e quando</h5>' + rastroHtml(rastro) + "</section>" +
      '</div><div class="fpd-col">' +
      '<section class="fpd-bloco"><h5>Informações</h5><div class="fpd-grade">' +
      info("Documento", esc(t.documento || "")) + info("Forma de pagamento", esc(t.forma || "")) + info("Conta que paga", esc(conta(t.conta_id)?.nome || "")) +
      info("Categoria", esc(c?.nome || "")) + info("Centro de custo", esc(cc?.nome || "")) + info("Programado para", t.programado_para ? dataBr(t.programado_para) : "") +
      info("Emissão", t.emissao ? dataBr(t.emissao) : "") + info("Competência", t.competencia ? dataBr(t.competencia) : "") +
      info("Aprovação", t.requer_aprovacao ? ({ pendente: "Aguardando", aprovada: "Aprovada" + (t.aprovado_em ? " em " + dataBr(t.aprovado_em) : ""), reprovada: "Reprovada" }[t.aprovacao] || "") : "") +
      info("Lançado em", t.created_at ? dataHora(t.created_at) : "") +
      "</div>" + (t.codigo_barras ? '<div class="fpd-codigo"><span>Código de barras</span><code>' + esc(t.codigo_barras) + '</code><button type="button" class="fin-btn peq claro" data-copiar-cb>Copiar</button></div>' : "") +
      (t.observacoes ? '<div class="fpd-obs"><span>Observações</span><p>' + esc(t.observacoes) + "</p></div>" : "") +
      (t.cancelamento_motivo ? '<div class="fpd-obs"><span>Cancelamento</span><p>' + esc(t.cancelamento_motivo) + "</p></div>" : "") + "</section>" +
      '<section class="fpd-bloco"><h5>Pagamentos</h5>' + baixasHtml + "</section></div></div></div>";
    const botoes = [
      t.origem !== "bv" && t.status !== "cancelado" && pago === 0 ? { rotulo: "Cancelar conta", classe: "verm", acao: () => cancelar("pagar", id) } : null,
      aguard ? { rotulo: "Reprovar", classe: "verm", acao: () => { fecharModal(); aprovar(id, false); } } : null,
      aguard ? { rotulo: "Aprovar", acao: () => { fecharModal(); aprovar(id, true); } } : null,
      aberto && !aguard && !bloqueado && t.aprovacao !== "reprovada" ? { rotulo: "Programar pagamento", classe: "claro", acao: () => programar(id) } : null,
      S.baixaManual?.baixa_manual_pagar && aberto && !aguard && !bloqueado && t.aprovacao !== "reprovada" ? { rotulo: "Marcar como pago", classe: "verde", acao: () => { fecharModal(); baixar("pagar", id); } } : null,
      t.status !== "cancelado" ? { rotulo: "Editar", classe: "claro", acao: () => editarTitulo("pagar", id) } : null,
      { rotulo: "Fechar", classe: "claro", acao: fecharModal }
    ].filter(Boolean);
    modal("Conta a pagar", corpo, botoes, (cx) => cx.addEventListener("click", async (e) => {
      if (e.target.closest("[data-copiar-cb]")) { try { await navigator.clipboard.writeText(t.codigo_barras); avisar("Código copiado.", "Financeiro", "sucesso"); } catch (_) {} return; }
      const b = e.target.closest("[data-estornar]"); if (!b) return;
      const motivo = prompt("Motivo do estorno:"); if (!motivo) return;
      await executar(() => rpc("fin_estornar_baixa", { p_empresa: S.emp, p_baixa: b.dataset.estornar, p_motivo: motivo }), "Baixa estornada.");
    }));
    $("finModal").classList.add("fin-modal-detalhe"); caberNaTela();
  }
  // Baixa manual (nov/2026): só aparece com a opção ligada em Parâmetros > Financeiro; o banco confere de novo (fin_baixar).
  function baixar(tipo, id) {
    const t = (tipo === "receber" ? S.receber : S.pagar).find((x) => x.id === id);
    if (!t) return;
    const rec = tipo === "receber";
    modal(rec ? "Marcar como recebido" : "Marcar como pago",
      '<div class="fin-form"><p class="fin-info">' + esc(rec ? (t.pedido_numero ? "Pedido " + t.pedido_numero + " · " : "") + parcelaTxt(t) + " · " + (t.cliente_nome || "") : (t.fornecedor_nome || "") + " · " + t.descricao) + " — em aberto <b>" + brl(t.aberto) + "</b></p>" +
      '<p class="fin-info fin-aviso-baixa">Baixa manual, sem a conciliação: quando o extrato do banco chegar, ignore a linha deste valor na conciliação para não contar duas vezes.</p>' +
      '<label>Data<input type="date" name="data" max="' + hoje() + '" value="' + hoje() + '"></label>' +
      '<label>Valor<input name="valor" inputmode="decimal" value="' + String(t.aberto).replace(".", ",") + '"></label>' +
      '<label>Juros<input name="juros" inputmode="decimal" placeholder="0,00"></label>' +
      '<label>Multa<input name="multa" inputmode="decimal" placeholder="0,00"></label>' +
      '<label>Desconto<input name="desconto" inputmode="decimal" placeholder="0,00"></label>' +
      '<label>Tarifa<input name="tarifa" inputmode="decimal" placeholder="0,00"></label>' +
      '<label class="inteiro">Conta<select name="conta">' + opcoesContas(t.conta_id, "Escolha a conta") + "</select></label>" +
      '<label>Forma<select name="forma">' + opcoesFormas(t.forma) + "</select></label>" +
      '<label>Observação<input name="obs"></label></div>',
      [{ rotulo: "Cancelar", classe: "claro", acao: fecharModal }, { rotulo: rec ? "Confirmar recebimento" : "Confirmar pagamento", classe: "verde", acao: async () => {
        const d = campos($("finModalCorpo"));
        if (!d.conta) return erroModal("Escolha a conta.");
        if (!(num(d.valor) > 0)) return erroModal("Informe o valor.");
        await executar(() => rpc("fin_baixar", { p_empresa: S.emp, p_tipo: tipo, p_id: id, p_data: d.data, p_valor: num(d.valor), p_juros: num(d.juros), p_multa: num(d.multa), p_desconto: num(d.desconto), p_tarifa: num(d.tarifa), p_conta: d.conta, p_forma: d.forma || null, p_obs: d.obs || null }), rec ? "Recebimento registrado." : "Pagamento registrado.");
      } }]);
  }
  async function cancelar(tipo, id) {
    const motivo = prompt("Motivo do cancelamento:"); if (!motivo) return;
    await executar(() => rpc("fin_cancelar_titulo", { p_empresa: S.emp, p_tipo: tipo, p_id: id, p_motivo: motivo }), "Título cancelado.");
  }
  async function aprovar(id, sim) {
    const obs = sim ? "" : prompt("Motivo da reprovação:"); if (!sim && !obs) return;
    try { await rpc("fin_aprovar_pagar", { p_empresa: S.emp, p_id: id, p_aprovar: sim, p_obs: obs || null }); await recarregar(); } catch (e) { avisar(e.message, "Aprovação", "erro"); }
  }
  function programar(id) {
    const t = S.pagar.find((x) => x.id === id);
    modal("Programar pagamento", '<div class="fin-form"><label>Data do pagamento<input type="date" name="data" value="' + (t.programado_para || t.vencimento) + '"></label><label>Conta<select name="conta">' + opcoesContas(t.conta_id) + "</select></label></div>",
      [{ rotulo: "Cancelar", classe: "claro", acao: fecharModal }, { rotulo: "Programar", acao: async () => { const d = campos($("finModalCorpo")); await executar(() => rpc("fin_programar_pagar", { p_empresa: S.emp, p_id: id, p_data: d.data, p_conta: d.conta || null }), "Pagamento programado."); } }]);
  }

  // ---------------------------------------------------------------- contas e PIX
  // Cadastro das contas: mora na aba CNPJs (seção Contas bancárias, 28/11/2026), desenhado em `alvo`.
  function pintarContas(alvo = $("finConteudo")) {
    const cfg = S.cfg || {};
    alvo.innerHTML =
      // 28/11/2026: o dinheiro do pedido vai para a conta do CNPJ escolhido no link; esta conta só vale sem CNPJ cadastrado
      '<section class="fin-bloco"><h3>Conta padrão dos pedidos <small>usada só enquanto não há CNPJ cadastrado com conta ativa</small></h3><div class="fin-padroes">' +
      [["conta_locacao", "Conta dos pedidos"], ["conta_gateway", "PIX recebido pelo gateway (opcional)"]].map(([k, r]) =>
        '<label class="fin-form" style="display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:600;color:#5f5b54">' + r + '<select data-cfg="' + k + '" style="height:40px;border:1px solid #e1dbcf;border-radius:10px;padding:0 12px">' + opcoesContas(cfg[k], k === "conta_gateway" ? "Mesma conta" : "Sem conta") + "</select></label>").join("") +
      '<div><button class="fin-btn" id="fcSalvarCfg">Salvar</button></div></div>' +
      '<p class="fin-info" style="margin-top:12px">Com CNPJs cadastrados, cada pedido recebe na conta do CNPJ escolhido no primeiro pagamento (aba CNPJs).</p></section>' +
      '<div class="fin-barra-ferr"><span class="fin-esp"></span><button class="fin-btn claro" id="fcTransf">Transferir entre contas</button><button class="fin-btn claro" id="fcAjuste">Ajustar saldo</button><button class="fin-btn" id="fcNova">+ Nova conta</button></div>' +
      (S.contas.length ? '<div class="fin-contas-grade">' + S.contas.map((c) => {
        const s = S.saldos[c.id] || 0;
        return '<article class="fin-conta' + (c.ativo ? "" : " inativa") + '"><h4 class="fin-conta-tit">' + logoContaHtml(c) + esc(c.nome) + "</h4>" +
          '<div class="linha">' + esc(TIPOS_CONTA[c.tipo] || c.tipo) + (c.banco ? " · " + esc(c.banco) : "") + (c.agencia || c.conta ? " · ag " + esc(vis(c, "agencia") || "-") + " cc " + esc(vis(c, "conta") || "-") : "") + "</div>" +
          '<div class="linha"><b>Titular:</b> ' + esc(c.titular_nome || "-") + (c.titular_documento ? " · " + esc(vis(c, "titular_documento")) : "") + "</div>" +
          '<div class="linha"><b>PIX:</b> ' + esc(c.pix_chave ? vis(c, "pix_chave") + (c.pix_tipo ? " (" + c.pix_tipo + ")" : "") : "-") + "</div>" +
          '<div class="saldo' + (s < 0 ? " neg" : "") + '">' + brl(s) + "</div>" +
          '<div><button class="fin-btn peq claro" data-c-editar="' + c.id + '">Editar</button></div></article>';
      }).join("") + "</div>" : '<div class="fin-vazio">Nenhuma conta ainda. Cadastre as contas de cada CNPJ (locação, frete, montagem) com o PIX de cada uma.</div>');
    $("fcSalvarCfg").addEventListener("click", async () => {
      const dados = {}; document.querySelectorAll("[data-cfg]").forEach((s) => { dados[s.dataset.cfg] = s.value; });
      try { await rpc("fin_salvar_config", { p_empresa: S.emp, p_dados: dados }); avisar("Contas do pedido salvas.", "Financeiro", "sucesso"); await recarregar(); } catch (e) { avisar(e.message, "Financeiro", "erro"); }
    });
    $("fcNova").addEventListener("click", () => editarConta(null));
    $("fcTransf").addEventListener("click", transferir);
    $("fcAjuste").addEventListener("click", ajustar);
  }
  const logoContaHtml = (c, cls = "") => '<span class="fin-logo-conta ' + cls + '">' + (c.logo_url ? '<img src="' + esc(c.logo_url) + '" alt="">' : esc(iniciaisConta(c.nome))) + "</span>";
  const iniciaisConta = (nome) => String(nome || "").replace(/^conta\s+/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "C";
  // Foto escolhida → PNG de no máximo 256px (mantém o fundo transparente do logo).
  function logoPng(arquivo) {
    if (arquivo.size > 5 * 1024 * 1024) return Promise.reject(new Error("Imagem grande demais (até 5 MB)."));
    return new Promise((ok, falha) => {
      const img = new Image(), url = URL.createObjectURL(arquivo);
      img.onload = () => {
        const lado = 256, esc2 = Math.min(1, lado / Math.max(img.naturalWidth || lado, img.naturalHeight || lado));
        const w = Math.max(1, Math.round((img.naturalWidth || lado) * esc2)), h = Math.max(1, Math.round((img.naturalHeight || lado) * esc2));
        const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
        cv.getContext("2d").drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        cv.toBlob((b) => (b ? ok(b) : falha(new Error("Não foi possível ler a imagem."))), "image/png");
      };
      img.onerror = () => { URL.revokeObjectURL(url); falha(new Error("Não foi possível ler a imagem.")); };
      img.src = url;
    });
  }
  function editarConta(id) {
    const c = id ? conta(id) : { tipo: "corrente", ativo: true, saldo_inicial: 0, saldo_minimo: 0, saldo_inicial_data: hoje() };
    // foto da conta (logo do banco): escolhida aqui, enviada ao salvar (bucket empresas-logos, pasta <empresa>/bancos/)
    let logo = { url: c.logo_url || "", arquivo: null, remover: false };
    modal(id ? "Editar conta" : "Nova conta",
      '<div class="fin-form">' +
      '<div class="inteiro fin-logo-campo"><span class="fin-logo-prev" id="fcLogoPrev"></span><div><b>Foto da conta</b><small>Logo do banco, para reconhecer a conta na lista (PNG, JPG ou SVG).</small>' +
      '<div class="fin-logo-acoes"><label class="fin-btn peq claro" style="cursor:pointer">Escolher foto<input type="file" id="fcLogoArq" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></label><button type="button" class="fin-btn peq verm" id="fcLogoTirar">Remover</button></div></div></div>' +
      '<label class="inteiro">Nome da conta<input name="nome" value="' + esc(c.nome || "") + '" placeholder="Ex.: Chiavari Locações · Itaú"></label>' +
      '<label>Tipo<select name="tipo">' + Object.entries(TIPOS_CONTA).map(([v, r]) => '<option value="' + v + '"' + (c.tipo === v ? " selected" : "") + ">" + r + "</option>").join("") + "</select></label>" +
      '<label>Banco<input name="banco" value="' + esc(c.banco || "") + '"></label>' +
      '<label>Agência<input name="agencia"></label>' +
      '<label>Conta<input name="conta"></label>' +
      '<p class="fin-sub">Titular e PIX</p>' +
      '<label>Titular (razão social)<input name="titular_nome" value="' + esc(c.titular_nome || "") + '"></label>' +
      '<label>CNPJ / CPF<input name="titular_documento" data-mascara="cpfcnpj"></label>' +
      '<label>Tipo da chave PIX<select name="pix_tipo"><option value="">-</option>' + ["cnpj", "cpf", "email", "telefone", "aleatoria"].map((v) => '<option value="' + v + '"' + (c.pix_tipo === v ? " selected" : "") + ">" + { cnpj: "CNPJ", cpf: "CPF", email: "E-mail", telefone: "Telefone", aleatoria: "Aleatória" }[v] + "</option>").join("") + "</select></label>" +
      '<label>Chave PIX<input name="pix_chave"></label>' +
      '<p class="fin-sub">Saldo</p>' +
      '<label>Saldo inicial<input name="saldo_inicial" inputmode="decimal" value="' + String(c.saldo_inicial ?? 0).replace(".", ",") + '"></label>' +
      '<label>Data do saldo inicial<input type="date" name="saldo_inicial_data" value="' + (c.saldo_inicial_data || hoje()) + '"></label>' +
      '<label>Saldo mínimo (alerta)<input name="saldo_minimo" inputmode="decimal" value="' + String(c.saldo_minimo ?? 0).replace(".", ",") + '"></label>' +
      '<label class="check"><input type="checkbox" name="ativo"' + (c.ativo ? " checked" : "") + "> Conta ativa</label>" +
      '<label class="inteiro">Observações<textarea name="observacoes">' + esc(c.observacoes || "") + "</textarea></label></div>",
      [{ rotulo: "Cancelar", classe: "claro", acao: fecharModal }, { rotulo: "Salvar", acao: async () => {
        const d = campos($("finModalCorpo"));
        if (!d.nome.trim()) return erroModal("Informe o nome da conta.");
        const linha = { nome: d.nome.trim(), tipo: d.tipo, banco: d.banco || null, titular_nome: d.titular_nome || null,
          pix_tipo: d.pix_tipo || null, saldo_inicial: num(d.saldo_inicial), saldo_inicial_data: d.saldo_inicial_data || hoje(), saldo_minimo: num(d.saldo_minimo), ativo: !!d.ativo, observacoes: d.observacoes || null };
        // campo protegido só vai se a pessoa digitou (em branco = fica como está)
        const corpo = $("finModalCorpo");
        CAMPOS_COFRE.forEach((k) => { const inp = corpo.querySelector('[name="' + k + '"]'); if (window.EasyLocCofre ? EasyLocCofre.mudou(inp) : true) linha[k] = d[k] || null; });
        await executar(async () => {
          const { data, error } = await S.sb.functions.invoke("financeiro-protegido", { body: { action: "salvar_conta", empresa_id: S.emp, conta_id: id || null, conta: linha } });
          let msg = data && data.error;
          if (error && !msg) { try { msg = (await error.context.json()).error; } catch (_) { msg = error.message; } }
          if (msg) throw new Error(msg);
          const contaId = id || data?.id;
          if (contaId && (logo.arquivo || logo.remover)) {
            let url = null;
            if (logo.arquivo) {
              const caminho = S.emp + "/bancos/" + contaId + "-" + Date.now() + ".png";
              const up = await S.sb.storage.from("empresas-logos").upload(caminho, logo.arquivo, { contentType: "image/png", upsert: true });
              if (up.error) throw new Error("A conta foi salva, mas a foto não subiu: " + up.error.message);
              url = S.sb.storage.from("empresas-logos").getPublicUrl(caminho).data.publicUrl;
            }
            const r = await S.sb.from("fin_contas").update({ logo_url: url }).eq("id", contaId).eq("empresa_id", S.emp);
            if (r.error) throw new Error("A conta foi salva, mas a foto não: " + r.error.message);
          }
        }, "Conta salva.");
      } }], (corpo) => {
        const prev = corpo.querySelector("#fcLogoPrev");
        const pintarLogo = () => { prev.innerHTML = logo.url ? '<img src="' + esc(logo.url) + '" alt="">' : esc(iniciaisConta(c.nome || "Conta")); corpo.querySelector("#fcLogoTirar").hidden = !logo.url; };
        pintarLogo();
        corpo.querySelector("#fcLogoArq").addEventListener("change", async (e) => {
          const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
          try { logo.arquivo = await logoPng(f); logo.url = URL.createObjectURL(logo.arquivo); logo.remover = false; pintarLogo(); }
          catch (er) { erroModal(er.message || "Não foi possível ler a imagem."); }
        });
        corpo.querySelector("#fcLogoTirar").addEventListener("click", () => { logo = { url: "", arquivo: null, remover: true }; pintarLogo(); });
        const podeVer = !!window.EasyLocPermissions?.hasPermission?.("financeiro.dados_bancarios.ver");
        CAMPOS_COFRE.forEach((k) => {
          const inp = corpo.querySelector('[name="' + k + '"]');
          if (!window.EasyLocCofre) { inp.value = c[k] && !String(c[k]).startsWith("cofre:") ? c[k] : ""; return; }
          EasyLocCofre.preparar(inp, { protegido: !!c[k], mascara: vis(c, k), podeRevelar: podeVer && !!id, revelar: async () => (await revelarConta(id, [k]))[k] });
        });
      });
  }
  async function revelarConta(id, camposPedidos) {
    const { data, error } = await S.sb.functions.invoke("financeiro-protegido", { body: { action: "revelar", empresa_id: S.emp, conta_id: id, campos: camposPedidos } });
    let msg = data && data.error;
    if (error && !msg) { try { msg = (await error.context.json()).error; } catch (_) { msg = error.message; } }
    if (msg) throw new Error(msg);
    return (data && data.valores) || {};
  }
  function transferir() {
    modal("Transferir entre contas", '<div class="fin-form"><label>De<select name="de">' + opcoesContas(null, "Escolha") + '</select></label><label>Para<select name="para">' + opcoesContas(null, "Escolha") + '</select></label><label>Data<input type="date" name="data" value="' + hoje() + '"></label><label>Valor<input name="valor" inputmode="decimal"></label><label class="inteiro">Descrição<input name="descricao"></label></div>',
      [{ rotulo: "Cancelar", classe: "claro", acao: fecharModal }, { rotulo: "Transferir", acao: async () => { const d = campos($("finModalCorpo")); await executar(() => rpc("fin_transferir", { p_empresa: S.emp, p_de: d.de || null, p_para: d.para || null, p_data: d.data, p_valor: num(d.valor), p_descricao: d.descricao || null }), "Transferência registrada."); } }]);
  }
  function ajustar() {
    modal("Ajustar saldo", '<div class="fin-form"><label>Conta<select name="conta">' + opcoesContas(null, "Escolha") + '</select></label><label>Tipo<select name="direcao"><option value="entrada">Entrada (aumenta)</option><option value="saida">Saída (diminui)</option></select></label><label>Data<input type="date" name="data" value="' + hoje() + '"></label><label>Valor<input name="valor" inputmode="decimal"></label><label class="inteiro">Motivo<input name="motivo"></label></div>',
      [{ rotulo: "Cancelar", classe: "claro", acao: fecharModal }, { rotulo: "Ajustar", acao: async () => { const d = campos($("finModalCorpo")); await executar(() => rpc("fin_ajustar_saldo", { p_empresa: S.emp, p_conta: d.conta || null, p_direcao: d.direcao, p_data: d.data, p_valor: num(d.valor), p_motivo: d.motivo }), "Saldo ajustado."); } }]);
  }

  // ---------------------------------------------------------------- conciliação
  function lerOfx(txt) {
    const out = [];
    const blocos = txt.split(/<STMTTRN>/i).slice(1);
    const tag = (b, t) => { const m = b.match(new RegExp("<" + t + ">([^<\\r\\n]*)", "i")); return m ? m[1].trim() : ""; };
    blocos.forEach((b, i) => {
      const dt = tag(b, "DTPOSTED"), v = Number(tag(b, "TRNAMT").replace(",", "."));
      if (!dt || !v) return;
      out.push({ fitid: tag(b, "FITID") || dt + "-" + v + "-" + i, data: dt.slice(0, 4) + "-" + dt.slice(4, 6) + "-" + dt.slice(6, 8), valor: v, descricao: tag(b, "MEMO") || tag(b, "NAME") });
    });
    return out;
  }
  // Conciliação = Clara, a assistente financeira (financeiro-clara.js).
  const ctxClara = () => ({ verFechamentoNoPagar: (fid) => { S.focoFech = fid; S.filtroP = { ...S.filtroP, status: "abertos", prazo: "" }; S.aba = "pagar"; pintar(); }, verFaturaNoPagar: (fid) => { S.focoFat = fid; S.filtroP = { ...S.filtroP, status: "abertos", prazo: "" }; S.aba = "pagar"; pintar(); }, pintarContas, logoContaHtml, S, rpc, brl, esc, dataBr, avisar, confirmar, modal, fecharModal, erroModal, campos, carregar, recarregar, todos, lerOfx, opcoesCats, opcoesCcs });
  async function pintarConciliacao() {
    if (!window.FinanceiroClara) { $("finConteudo").innerHTML = '<div class="fin-vazio">A assistente não carregou. Recarregue a página.</div>'; return; }
    await window.FinanceiroClara.render(ctxClara());
  }


  // ---------------------------------------------------------------- DRE
  // DRE (nov/2026): Caixa e Competência lado a lado, as duas só com o realizado (o que passou pela conciliação).
  // Caixa = data do recebimento/pagamento; Competência = data de competência da conta (pedido = data do evento).
  const DRE_REGIMES = ["caixa", "competencia"];
  const dreFuncao = (R) => (R === "competencia" ? "fin_dre_centros" : "fin_dre_caixa_centros");
  const dreClasse = (R) => (R === "competencia" ? "fin-dre-comp" : "fin-dre-caixa");
  // Caixa = recebido/pago no período (o que passou pela conciliação). Competência = valor inteiro das contas cuja
  // competência cai no período, pago ou não (como a DRE do contador). O número usado vai em "v".
  async function dreLinhas(R) {
    const k = R === "competencia" ? "previsto" : "realizado";
    const L = ((await rpc(dreFuncao(R), { p_empresa: S.emp, p_ini: S.dre.ini, p_fim: S.dre.fim })) || []).map((l) => ({ ...l, v: Number(l[k] || 0) }));
    return aplicarDescontosDre(L, R).filter((l) => Math.abs(l.v) > 0.004);
  }
  // Descontos separados (27/11/2026): as contas a receber ficam líquidas, mas a DRE mostra a receita bruta (líquido +
  // desconto) e os descontos em linhas próprias logo abaixo ("Descontos comerciais" e "Desconto automático de frete e
  // montagem"). O resultado não muda. Dados de fin_dre_descontos (S.dreDesc, lido em pintarDre).
  const DESC_NAT = { comercial: { id: "desc-comercial", nome: "Descontos comerciais" }, automatico: { id: "desc-automatico", nome: "Desconto automático de frete e montagem" } };
  const DESC_COMP = { locacao: "Locação", frete: "Frete", montagem: "Montagem" };
  const cc0 = (v) => v || "-";
  function aplicarDescontosDre(L, R, desc) {
    const D = (desc || S.dreDesc || []).filter((x) => x.regime === R);
    const achar = (tipo, cat, cc) => L.find((y) => y.tipo === tipo && cc0(y.categoria_id) === cat && cc0(y.centro_id) === cc);
    D.forEach((x) => {
      const v = Number(x.valor || 0);
      let l = achar("entrada", cc0(x.categoria_id), cc0(x.centro_id));
      if (!l) L.push((l = { tipo: "entrada", categoria_id: x.categoria_id, centro_id: x.centro_id, codigo: x.codigo, categoria: x.categoria, centro: x.centro, v: 0 }));
      l.v += v;
      const n = DESC_NAT[x.natureza] || DESC_NAT.comercial;
      let d = achar("desconto", n.id, cc0(x.centro_id));
      if (!d) L.push((d = { tipo: "desconto", categoria_id: n.id, centro_id: x.centro_id, codigo: "", categoria: n.nome, centro: x.centro, v: 0 }));
      d.v += v;
    });
    return L;
  }
  // descontos no formato dos lançamentos da DRE. comoDesconto = linha "Descontos…" (negativo); senão volta para a receita bruta
  function descontosLanc(R, el, comoDesconto) {
    const cat = el.dataset.cat || "", cc = el.dataset.cc || "";
    return (S.dreDesc || []).filter((x) => x.regime === R).filter((x) => {
      const n = DESC_NAT[x.natureza] || DESC_NAT.comercial;
      if (cat && (comoDesconto ? n.id : cc0(x.categoria_id)) !== cat) return false;
      return !cc || cc0(x.centro_id) === cc;
    }).map((x) => {
      const n = DESC_NAT[x.natureza] || DESC_NAT.comercial;
      return { id: "d|" + x.receber_id + "|" + x.natureza + "|" + (x.data || ""), chave: "d|" + x.receber_id + "|" + x.natureza, tipo: comoDesconto ? "saida" : "entrada",
        realizado: Number(x.valor || 0), previsto: Number(x.valor || 0), competencia: x.competencia, pago_em: x.data, vencimento: x.vencimento,
        pedido_numero: x.pedido_numero, quem: x.cliente || "", categoria: comoDesconto ? n.nome : (x.codigo ? x.codigo + " " : "") + x.categoria, centro: x.centro,
        descricao: (comoDesconto ? n.nome : "Desconto dado (volta para a receita bruta)") + " · " + (DESC_COMP[x.componente] || x.componente),
        valor_titulo: Number(x.valor_titulo || 0), status: "" };
    });
  }
  // Provas da DRE (nov/2026): os lançamentos que formam a soma da linha clicada, igual ao Painel gerencial.
  async function abrirProvaDre(el) {
    const R = el.dataset.regime || "caixa", comp = R === "competencia", tipo = el.dataset.tipo || null;
    let L;
    if (tipo === "desconto") L = descontosLanc(R, el, true);
    else try {
      L = await rpc("fin_dre_lancamentos", { p_empresa: S.emp, p_ini: S.dre.ini, p_fim: S.dre.fim, p_regime: R, p_tipo: tipo, p_categoria: el.dataset.cat || null, p_centro: el.dataset.cc || null });
    } catch (e) { avisar(e.message || "Não foi possível abrir os lançamentos.", "DRE", "erro"); return; }
    const titulo = el.dataset.rot + " · " + (comp ? "Competência" : "Caixa") + " · " + dataBr(S.dre.ini) + " a " + dataBr(S.dre.fim);
    if (!alternarDetDre(el, titulo)) return;
    if (comp) L = (L || []).map((l) => ({ ...l, realizado: Number(l.previsto || 0) }));
    if (tipo === "entrada") L = [...(L || []), ...descontosLanc(R, el, false)];
    mostrarLancDre(R, titulo, L, comp ? "valor das contas com competência no período, pago ou não" : "recebido ou pago no período (pela conciliação)", comp ? "Valor da competência" : null, el);
  }
  // janela com os lançamentos (usada pelas linhas da DRE e pelo quadro da diferença)
  // Detalhamento embaixo do que foi clicado (26/11/2026, no lugar da janela): na tabela da DRE abre uma linha logo abaixo;
  // nos gráficos, um quadro logo abaixo do gráfico. Um aberto por vez; clicar de novo no mesmo fecha.
  function fecharDetDre() { document.querySelectorAll(".fin-dre-det").forEach((x) => x.remove()); document.querySelectorAll(".fin-dre-aberta").forEach((x) => x.classList.remove("fin-dre-aberta")); }
  function alternarDetDre(alvo, chave) {
    const ja = document.querySelector(".fin-dre-det");
    const mesma = ja && ja.dataset.chave === chave;
    fecharDetDre();
    return !mesma;
  }
  function mostrarLancDre(R, titulo, L, nota, colValor, alvo) {
    const comp = R === "competencia";
    const sinal = (l) => (l.tipo === "entrada" ? 1 : -1);
    L = (L || []).filter((l) => Math.abs(Number(l.realizado || 0)) > 0.004);
    const sr = L.reduce((a, l) => a + sinal(l) * Number(l.realizado || 0), 0);
    const SIT = { aberto: "Em aberto", parcial: "Parcial", recebido: "Recebido", pago: "Pago", pendente: "Pendente", aprovado: "Aprovado", programado: "Programado" };
    const dataCol = comp ? "Competência" : "Recebido / pago em", outraCol = comp ? "Recebido / pago em" : "Competência", pagoCol = colValor || "Recebido / pago";
    const linhas = L.map((l) => ({ ...l, data: comp ? l.competencia : l.pago_em, outra: comp ? l.pago_em : l.competencia, quem2: (l.pedido_numero ? "Pedido " + l.pedido_numero + " · " : "") + (l.quem || ""), parc: l.parcelas > 1 ? l.parcela + "/" + l.parcelas : "" }));
    // valor positivo verde, negativo vermelho (zero sem cor)
    const val = (v, forte) => { const n = Number(v) || 0; return '<td class="num' + (n > 0.004 ? " v-pos" : n < -0.004 ? " v-neg" : "") + '">' + (forte ? "<b>" + brl(n) + "</b>" : brl(n)) + "</td>"; };
    // tabela sem rolagem lateral: descrição embaixo do cliente, centro embaixo da categoria; o texto quebra linha
    // 26/11 (pedido do usuário): sem título, botões nem linha de resumo — só a tabela (clicar de novo no valor fecha)
    const corpo = (L.length ? '<div class="gr-rolar gr-detalhe fin-dre-lanc-rolar"><table class="gr-planilha fin-dre-lanc"><colgroup><col class="c-data"><col class="c-data"><col class="c-data"><col class="c-quem2"><col class="c-cat2"><col class="c-conta"><col class="c-val"><col class="c-val"><col class="c-sit"></colgroup>' +
        "<thead><tr><th>" + dataCol + "</th><th>" + outraCol + "</th><th>Vencimento</th><th>Cliente / fornecedor</th><th>Categoria e centro de custo</th><th>Conta</th>" +
        '<th class="num">Valor da conta</th><th class="num">' + pagoCol + "</th><th>Situação</th></tr></thead><tbody>" +
        linhas.map((l) => "<tr><td>" + dataBr(l.data) + "</td><td>" + dataBr(l.outra) + "</td><td>" + dataBr(l.vencimento) + "</td>" +
          "<td>" + esc(l.quem2) + ((l.descricao || l.parc || l.documento) ? "<small>" + esc(l.descricao || "") + (l.parc ? " (" + l.parc + ")" : "") + (l.documento && !String(l.descricao || "").includes(l.documento) ? " · Doc. " + esc(l.documento) : "") + "</small>" : "") + "</td>" +
          "<td>" + esc(l.categoria) + "<small>" + esc(l.centro) + "</small></td><td>" + esc(l.conta || "") + "</td>" +
          val(l.valor_titulo) + val(sinal(l) * Number(l.realizado || 0), true) + "<td>" + esc(SIT[l.status] || l.status || "") + "</td></tr>").join("") +
        '<tr class="derivada"><th colspan="7">Total</th>' + val(sr, true) + "<td></td></tr></tbody></table></div>" : '<div class="fin-vazio">Nenhum lançamento.</div>');
    const tr = alvo && alvo.closest("tr"), tabela = tr && tr.closest("table.fin-dre-tres");
    let det;
    if (tabela) {
      det = document.createElement("tr"); det.className = "fin-dre-det";
      det.innerHTML = '<td colspan="' + tr.children.length + '"><div class="fin-dre-det-caixa">' + corpo + "</div></td>";
      tr.after(det); tr.classList.add("fin-dre-aberta");
    } else {
      const ancora = (alvo && alvo.closest(".fdg-card, .fdg-tiles")) || $("finConteudo").lastElementChild;
      det = document.createElement("div"); det.className = "fin-dre-det fin-dre-det-bloco";
      det.innerHTML = '<div class="fin-dre-det-caixa">' + corpo + "</div>";
      ancora.after(det);
    }
    det.dataset.chave = titulo;
    // cor do detalhamento = cor da coluna clicada (Caixa azul, Competência verde, Diferença cinza)
    det.classList.add(alvo && alvo.classList.contains("c-dif") ? "det-dif" : R === "competencia" ? "det-comp" : "det-caixa");
    det.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  // Painel da DRE (26/11/2026), no lugar de "De onde vem a diferença": leitura de diretor financeiro sobre o dinheiro dos
  // eventos. Cores fixas pelo significado: verde-água = adiantado (competência depois), azul = do próprio período,
  // laranja = atrasado (competência antes), cinza = em aberto. Todo número aparece escrito (não só na cor).
  const GCOR = { depois: "#1baf7a", periodo: "#2a78d6", antes: "#eb6834", aberto: "#c4cad3" };
  const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const mesRot = (m) => MES_CURTO[Number(m.slice(5, 7)) - 1] + "/" + m.slice(2, 4);
  const brlCurto = (v) => { const a = Math.abs(v); const t = a >= 1e6 ? (a / 1e6).toFixed(1).replace(".", ",") + " mi" : a >= 1e3 ? (a / 1e3).toFixed(1).replace(".", ",").replace(",0", "") + " mil" : Math.round(a) + ""; return (v < 0 ? "−" : "") + "R$ " + t; };
  function dreGraficosHtml(G) {
    const ini = S.dre.ini, fim = S.dre.fim, iniM = ini.slice(0, 7), fimM = fim.slice(0, 7);
    const fase = (c) => (!c ? "periodo" : c < ini ? "antes" : c > fim ? "depois" : "periodo");
    const faseMes = (m) => (m < iniM ? "antes" : m > fimM ? "depois" : "periodo");
    const ent = G.filter((x) => Number(x.rec_periodo) > 0.004);
    const doPer = G.filter((x) => x.competencia >= ini && x.competencia <= fim);
    const soma = (l, k) => l.reduce((a, x) => a + Number(x[k] || 0), 0);
    const entrou = soma(ent, "rec_periodo"), receita = soma(doPer, "valor_titulo"), falta = soma(doPer, "aberto");
    const tile = (rot, v, sub, alvo) => '<button type="button" class="fdg-tile" data-dreg="' + alvo + '"><span>' + rot + "</span><b>" + brl(v) + "</b><small>" + sub + "</small></button>";
    const tiles = '<div class="fdg-tiles">' +
      tile("Entrou no período", entrou, ent.length + " recebimento(s)", "entrou") +
      tile("Receita dos eventos do período", receita, "pela competência", "receita") +
      tile("Ainda a receber desses eventos", falta, receita > 0 ? Math.round((falta / receita) * 100) + "% da receita do período" : "—", "falta") + "</div>";

    // 1. De qual mês é o dinheiro que entrou
    const porMes = new Map();
    ent.forEach((x) => { const m = String(x.competencia || ini).slice(0, 7); porMes.set(m, (porMes.get(m) || 0) + Number(x.rec_periodo)); });
    const meses = [...porMes.keys()].sort(), maxM = Math.max(1, ...porMes.values());
    const g1 = '<section class="fin-bloco fdg-card"><h3>De qual mês é o dinheiro que entrou</h3><p class="fdg-sub">Recebido no período, separado pelo mês de competência (mês do evento).</p>' +
      (meses.length ? '<div class="fdg-colunas">' + meses.map((m) => {
        const v = porMes.get(m), f = faseMes(m);
        return '<button type="button" class="fdg-col" data-dreg="mes:' + m + '" data-tip="' + esc(mesRot(m) + " · " + brl(v) + " · " + ({ antes: "evento de mês anterior", periodo: "evento do período", depois: "sinal de evento futuro" })[f]) + '">' +
          '<span class="fdg-col-val">' + brlCurto(v) + '</span><span class="fdg-col-bar" style="height:' + Math.max(3, (v / maxM) * 100) + "%;background:" + GCOR[f] + '"></span><span class="fdg-col-rot">' + mesRot(m) + "</span></button>";
      }).join("") + "</div>" : '<div class="fin-vazio">Nada recebido no período.</div>') +
      '<div class="fdg-leg"><span><i style="background:' + GCOR.antes + '"></i>Eventos de meses anteriores</span><span><i style="background:' + GCOR.periodo + '"></i>Eventos do período</span><span><i style="background:' + GCOR.depois + '"></i>Sinais de eventos futuros</span></div></section>';

    return '<div class="fdg">' + tiles + g1 + '</div><div class="fdg-tip" id="fdgTip" hidden></div>';
  }
  function abrirGraficoDre(alvo, el) {
    const G = S.dreGraf || [], ini = S.dre.ini, fim = S.dre.fim, per = dataBr(ini) + " a " + dataBr(fim);
    const como = (l, k) => l.map((x) => ({ ...x, tipo: "entrada", realizado: Number(x[k] || 0) }));
    const doPer = G.filter((x) => x.competencia >= ini && x.competencia <= fim);
    let tit = "", L = [], nota = "", col = "Recebido / pago";
    if (alvo === "entrou") { tit = "Entrou no período"; L = como(G, "rec_periodo"); nota = "recebido no período (pela conciliação)"; }
    else if (alvo === "receita") { tit = "Receita dos eventos do período"; L = como(doPer, "valor_titulo"); nota = "valor das contas com competência no período"; col = "Valor"; }
    else if (alvo === "falta" || alvo === "seg:aberto") { tit = "Ainda a receber dos eventos do período"; L = como(doPer, "aberto"); nota = "valor em aberto das contas com competência no período"; col = "Em aberto"; }
    else if (alvo.startsWith("mes:")) { const m = alvo.slice(4); tit = "Recebido no período · eventos de " + mesRot(m); L = como(G.filter((x) => String(x.competencia || "").slice(0, 7) === m), "rec_periodo"); nota = "recebido no período com competência em " + mesRot(m); }
    else if (alvo.startsWith("seg:")) {
      const k = { antes: "rec_antes", periodo: "rec_periodo", depois: "rec_depois" }[alvo.slice(4)];
      tit = { rec_antes: "Recebido antes do período", rec_periodo: "Recebido no período", rec_depois: "Recebido depois do período" }[k] + " · eventos do período";
      L = como(doPer, k); nota = "contas com competência no período";
    } else if (alvo.startsWith("ped:")) { const k = alvo.slice(4); L = como(G.filter((x) => (x.pedido_id || x.id) === k), "rec_periodo"); tit = L[0] ? (L[0].pedido_numero ? "Pedido " + L[0].pedido_numero + " · " : "") + (L[0].quem || "") : "Pedido"; nota = "recebido no período"; }
    if (!alternarDetDre(el, tit + " · " + per)) return;
    mostrarLancDre(alvo === "receita" || alvo === "falta" || alvo.startsWith("seg:") ? "competencia" : "caixa", tit + " · " + per, L, nota, col, el);
  }
  function ligarGraficosDre() {
    const tip = $("fdgTip"), box = $("finConteudo");
    box.querySelectorAll("[data-dreg]").forEach((b) => b.addEventListener("click", () => abrirGraficoDre(b.dataset.dreg, b)));
    box.querySelectorAll("[data-tip]").forEach((b) => {
      const mostra = (e) => { if (!tip) return; tip.textContent = b.dataset.tip; tip.hidden = false; const r = b.getBoundingClientRect(); tip.style.left = (e && e.clientX ? e.clientX : r.left + r.width / 2) + "px"; tip.style.top = r.top - 8 + "px"; };
      b.addEventListener("mousemove", mostra); b.addEventListener("focus", () => mostra());
      b.addEventListener("mouseleave", () => { if (tip) tip.hidden = true; }); b.addEventListener("blur", () => { if (tip) tip.hidden = true; });
    });
  }
  // DRE em uma tabela só (26/11/2026): Caixa | Competência | Diferença lado a lado, com as mesmas linhas.
  // Cada valor abre os lançamentos que o formam (Diferença = os que entraram/saíram fora do mês de competência).
  function dreTabelaTres(caixa, comp, ccSel) {
    const ccOk = (x) => ccSel == null || (x.centro_id || "-") === ccSel;
    const cx = caixa.filter(ccOk), cp = comp.filter(ccOk);
    const chave = (x) => x.tipo + "|" + (x.categoria_id || "-") + "|" + (ccSel == null ? (x.centro_id || "-") : "");
    const mapa = new Map();
    [[cx, "cx"], [cp, "cp"]].forEach(([l, k]) => l.forEach((x) => {
      const id = chave(x);
      if (!mapa.has(id)) mapa.set(id, { tipo: x.tipo === "entrada" || x.tipo === "desconto" ? x.tipo : "saida", categoria_id: x.categoria_id || "-", centro_id: x.centro_id || "-", codigo: x.codigo, categoria: x.categoria, centro: x.centro, cx: 0, cp: 0 });
      mapa.get(id)[k] += Number(x.v || 0);
    }));
    const itens = [...mapa.values()];
    const nomeCat = (x) => (x.codigo ? x.codigo + " " : "") + (x.categoria || "Sem categoria");
    // três células clicáveis: caixa, competência e diferença (despesas negativas)
    // % de cada valor sobre as receitas da mesma coluna (análise vertical): receitas = 100%, despesas = peso, resultado = margem
    const baseCx = caixa.filter((x) => x.tipo === "entrada").reduce((a, x) => a + Number(x.v || 0), 0);
    const baseCp = comp.filter((x) => x.tipo === "entrada").reduce((a, x) => a + Number(x.v || 0), 0);
    const pctTd = (v, base, cls) => '<td class="pct ' + cls + '">' + (base > 0.004 ? (Math.round((v / base) * 1000) / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%" : "—") + "</td>";
    const cel = (tipo, cat, cc, rot, sinal, vcx, vcp) => {
      const a = (R) => ' tabindex="0" data-dre-prova="1" data-regime="' + R + '" data-tipo="' + (tipo || "") + '" data-cat="' + (cat == null ? "" : cat) + '" data-cc="' + (cc == null ? "" : cc) + '" data-rot="' + esc(rot) + '"';
      const d = ' tabindex="0" data-dre-difcel="1" data-tipo="' + (tipo || "") + '" data-cat="' + (cat == null ? "" : cat) + '" data-cc="' + (cc == null ? "" : cc) + '" data-rot="' + esc(rot) + '"';
      return '<td class="fin-dre-gap" aria-hidden="true"></td><td class="num c-caixa ini-caixa fin-dre-prova"' + a("caixa") + ">" + brl(sinal * vcx) + "</td>" + pctTd(sinal * vcx, baseCx, "c-caixa") +
        '<td class="fin-dre-gap" aria-hidden="true"></td><td class="num c-comp ini-comp fin-dre-prova"' + a("competencia") + ">" + brl(sinal * vcp) + "</td>" + pctTd(sinal * vcp, baseCp, "c-comp") +
        '<td class="fin-dre-gap" aria-hidden="true"></td><td class="num c-dif ini-dif fin-dre-prova"' + d + ">" + brl(sinal * (vcx - vcp)) + "</td>";
    };
    const comCentro = ccSel == null;
    const ccTd = (x) => (comCentro ? "<td" + (x.centro_id === "-" ? ' class="fin-dre-semcc"' : "") + ">" + esc(x.centro || "Sem centro de custo") + "</td>" : "");
    const vazio = comCentro ? "<td></td>" : "";
    const bloco = (rot, tipo, sinal) => {
      const l = itens.filter((x) => x.tipo === tipo);
      const s = (g, k) => g.reduce((a, x) => a + x[k], 0);
      // BV (comissão dos decoradores) é a primeira linha das despesas, logo depois do título (27/11/2026)
      const ehBv = (cid) => { const c = (S.cats || []).find((k) => k.id === cid); return c ? c.chave === "bv_decoradores" : /\(BV\)/.test(nomeCat(l.find((x) => x.categoria_id === cid)) || ""); };
      const cats = [...new Set(l.map((x) => x.categoria_id))].sort((a, b) => (ehBv(b) - ehBv(a)) || nomeCat(l.find((x) => x.categoria_id === a)).localeCompare(nomeCat(l.find((x) => x.categoria_id === b)), "pt-BR", { numeric: true }));
      return '<tr class="grupo"><td>' + rot + "</td>" + vazio + cel(tipo, null, ccSel, rot, sinal, s(l, "cx"), s(l, "cp")) + "</tr>" +
        cats.map((cid) => {
          const g = l.filter((x) => x.categoria_id === cid).sort((a, b) => String(a.centro).localeCompare(String(b.centro)));
          if (g.length === 1) return "<tr><td>" + esc(nomeCat(g[0])) + "</td>" + ccTd(g[0]) + cel(tipo, cid, comCentro ? g[0].centro_id : ccSel, nomeCat(g[0]), sinal, g[0].cx, g[0].cp) + "</tr>";
          return '<tr class="fin-dre-cat"><td>' + esc(nomeCat(g[0])) + '</td><td class="fin-dre-semcc">' + g.length + " centros</td>" + cel(tipo, cid, null, nomeCat(g[0]), sinal, s(g, "cx"), s(g, "cp")) + "</tr>" +
            g.map((x) => '<tr class="fin-dre-sub"><td></td>' + ccTd(x) + cel(tipo, cid, x.centro_id, nomeCat(x) + " · " + (x.centro || "Sem centro de custo"), sinal, x.cx, x.cp) + "</tr>").join("");
        }).join("");
    };
    const temDesc = itens.some((x) => x.tipo === "desconto");
    const liq = (k) => itens.reduce((a, x) => a + (x.tipo === "entrada" ? 1 : x.tipo === "desconto" ? -1 : 0) * x[k], 0);
    const celFixa = (vcx, vcp) => '<td class="fin-dre-gap" aria-hidden="true"></td><td class="num c-caixa ini-caixa">' + brl(vcx) + "</td>" + pctTd(vcx, baseCx, "c-caixa") +
      '<td class="fin-dre-gap" aria-hidden="true"></td><td class="num c-comp ini-comp">' + brl(vcp) + "</td>" + pctTd(vcp, baseCp, "c-comp") +
      '<td class="fin-dre-gap" aria-hidden="true"></td><td class="num c-dif ini-dif">' + brl(vcx - vcp) + "</td>";
    const tot = (k) => itens.reduce((a, x) => a + (x.tipo === "entrada" ? 1 : -1) * x[k], 0);
    return '<table class="fin-tabela fin-dre fin-dre-tres"><thead>' +
      '<tr class="fin-dre-sup"><th colspan="' + (comCentro ? 2 : 1) + '"></th><th class="fin-dre-gap" aria-hidden="true"></th><th colspan="2" class="sup c-caixa ini-caixa">DRE de caixa<small>recebido e pago no período</small></th><th class="fin-dre-gap" aria-hidden="true"></th><th colspan="2" class="sup c-comp ini-comp">DRE por competência<small>contas com competência no período</small></th><th class="fin-dre-gap" aria-hidden="true"></th><th class="sup c-dif ini-dif">Diferença<small>caixa − competência</small></th></tr>' +
      '<tr><th>Categoria</th>' + (comCentro ? "<th>Centro de custo</th>" : "") +
      '<th class="fin-dre-gap" aria-hidden="true"></th><th class="num c-caixa ini-caixa">Valor</th><th class="pct c-caixa" title="Parte das receitas de caixa">%</th><th class="fin-dre-gap" aria-hidden="true"></th><th class="num c-comp ini-comp">Valor</th><th class="pct c-comp" title="Parte das receitas por competência">%</th><th class="fin-dre-gap" aria-hidden="true"></th><th class="num c-dif ini-dif">Valor</th></tr></thead><tbody>' +
      (temDesc ? bloco("Receita bruta", "entrada", 1) + bloco("(−) Descontos concedidos", "desconto", -1) +
        '<tr class="grupo fin-dre-liquida"><td>Receita líquida</td>' + vazio + celFixa(liq("cx"), liq("cp")) + "</tr>" : bloco("Receitas", "entrada", 1)) +
      '<tr class="fin-dre-espaco" aria-hidden="true"><td></td>' + vazio + '<td class="fin-dre-gap"></td><td class="num c-caixa ini-caixa"></td><td class="pct c-caixa"></td><td class="fin-dre-gap"></td><td class="num c-comp ini-comp"></td><td class="pct c-comp"></td><td class="fin-dre-gap"></td><td class="num c-dif ini-dif"></td></tr>' +
      bloco("Despesas", "saida", -1) +
      '<tr class="total"><td>Resultado</td>' + vazio + cel("", null, ccSel, "Resultado", 1, tot("cx"), tot("cp")) + "</tr></tbody></table>";
  }
  // lançamentos da coluna Diferença de uma linha
  async function abrirDifCelula(el) {
    if (!alternarDetDre(el, el.dataset.rot + " · Diferença · " + dataBr(S.dre.ini) + " a " + dataBr(S.dre.fim))) return;
    const args = { p_empresa: S.emp, p_ini: S.dre.ini, p_fim: S.dre.fim, p_tipo: el.dataset.tipo || null, p_categoria: el.dataset.cat || null, p_centro: el.dataset.cc || null };
    let cx = [], cp = [];
    const tipoD = el.dataset.tipo || "";
    if (tipoD !== "desconto") {
      try { [cx, cp] = await Promise.all([rpc("fin_dre_lancamentos", { ...args, p_regime: "caixa" }), rpc("fin_dre_lancamentos", { ...args, p_regime: "competencia" })]); }
      catch (e) { avisar(e.message || "Não foi possível abrir os lançamentos.", "DRE", "erro"); return; }
    }
    if (tipoD === "desconto" || tipoD === "entrada") {
      const como = tipoD === "desconto";
      cx = [...(cx || []), ...descontosLanc("caixa", el, como).map((l) => ({ ...l, id: l.chave }))];
      cp = [...(cp || []), ...descontosLanc("competencia", el, como).map((l) => ({ ...l, id: l.chave }))];
    }
    const m = new Map();
    (cx || []).forEach((l) => { const x = m.get(l.id); if (x) x.entrou += Number(l.realizado || 0); else m.set(l.id, { ...l, entrou: Number(l.realizado || 0), comp: 0 }); });
    (cp || []).forEach((l) => { const x = m.get(l.id) || { ...l, entrou: 0 }; x.comp = Number(l.previsto || 0); x.competencia = l.competencia; m.set(l.id, x); });
    const L = [...m.values()].map((x) => {
      const d = x.entrou - x.comp;
      const motivo = x.comp === 0 ? (x.competencia > S.dre.fim ? "Entrou adiantado (evento depois do período)" : "Entrou atrasado (evento antes do período)")
        : x.entrou === 0 ? "Da competência do período, não entrou no período" : "Da competência do período, entrou só uma parte no período";
      return { ...x, realizado: d, descricao: motivo + (x.descricao ? " · " + x.descricao : "") };
    });
    mostrarLancDre("caixa", el.dataset.rot + " · Diferença · " + dataBr(S.dre.ini) + " a " + dataBr(S.dre.fim), L, "recebido ou pago no período menos o valor da competência (positivo = o caixa ficou acima da competência)", "Diferença", el);
  }
  async function pintarDre() {
    if (!S.dre.ini) { const d = new Date(); S.dre.ini = new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10); S.dre.fim = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10); }
    S.dreDesc = (await rpc("fin_dre_descontos", { p_empresa: S.emp, p_ini: S.dre.ini, p_fim: S.dre.fim }).catch(() => [])) || [];
    const [caixa, comp, graf] = await Promise.all([...DRE_REGIMES.map(dreLinhas), rpc("fin_dre_graficos", { p_empresa: S.emp, p_ini: S.dre.ini, p_fim: S.dre.fim }).catch(() => [])]);
    S.dreGraf = graf || [];
    let html;
    if (!caixa.length && !comp.length) html = '<div class="fin-vazio">Nada recebido ou pago no período.</div>';
    else if (S.dre.modo === "centros") {
      const centros = [...new Map([...caixa, ...comp].map((l) => [l.centro_id || "-", l.centro || "Sem centro de custo"])).entries()].sort((a, b) => (a[0] === "-") - (b[0] === "-") || String(a[1]).localeCompare(String(b[1])));
      html = centros.map(([id, nome]) => '<section class="fin-bloco fin-dre-bloco' + (id === "-" ? " cl-sem-centro" : "") + '"><h3>' + esc(nome) + "</h3>" + dreTabelaTres(caixa, comp, id) + "</section>").join("");
    } else html = '<section class="fin-bloco fin-dre-bloco"><h3>DRE</h3>' + dreTabelaTres(caixa, comp, null) + "</section>";
    $("finConteudo").innerHTML = barraDre() + '<section class="fin-bloco fin-dre-meses" id="fdMeses"><div class="fin-vazio">Carregando os meses…</div></section>' + html + dreGraficosHtml(S.dreGraf);
    { const nav = $("finSubAbas"), barra = $("finConteudo").querySelector(".fin-barra-ferr");
      if (nav && barra && !nav.hidden) { barra.classList.add("fin-subabas-acoes", "fin-dre-barra-topo"); nav.querySelector(".fin-dre-barra-topo")?.remove(); nav.appendChild(barra); } }
    ligarBarraDre();
    pintarDreMeses();
  }
  // Resumo mês a mês em % (27/11/2026): mesmas linhas da DRE (categoria e centro de custo), uma coluna por mês com o
  // quanto cada linha representa da receita bruta daquele mês. Só %, para comparar a variação de uma despesa entre meses.
  // 12 meses terminando no mês do fim do período; Competência (padrão) ou Caixa. Célula 30% acima da média da linha fica
  // destacada (despesa/desconto subiu).
  async function pintarDreMeses() {
    const host = $("fdMeses"); if (!host) return;
    const reg = S.dreMesesReg || "competencia", comp = reg === "competencia";
    const fim = new Date(S.dre.fim + "T12:00:00"), meses = [];
    for (let i = 11; i >= 0; i--) {
      const a = new Date(fim.getFullYear(), fim.getMonth() - i, 1), b = new Date(a.getFullYear(), a.getMonth() + 1, 0);
      const f = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      meses.push({ ini: f(a), fim: f(b), rot: MES_CURTO[a.getMonth()] + "/" + String(a.getFullYear()).slice(2) });
    }
    const chaveAtual = reg + "|" + S.dre.fim;
    let dados;
    try {
      dados = await Promise.all(meses.map(async (m) => {
        const [L, D] = await Promise.all([rpc(dreFuncao(reg), { p_empresa: S.emp, p_ini: m.ini, p_fim: m.fim }), rpc("fin_dre_descontos", { p_empresa: S.emp, p_ini: m.ini, p_fim: m.fim }).catch(() => [])]);
        const k = comp ? "previsto" : "realizado";
        return aplicarDescontosDre((L || []).map((l) => ({ ...l, v: Number(l[k] || 0) })), reg, D || []).filter((l) => Math.abs(l.v) > 0.004);
      }));
    } catch (e) { host.innerHTML = '<div class="fin-vazio">Não foi possível carregar os meses.</div>'; return; }
    const analises = await rpc("fin_dre_analises_lista", { p_empresa: S.emp, p_ini: meses[0].ini, p_fim: meses[11].fim }).catch(() => []);
    if ($("fdMeses") !== host || (S.dreMesesReg || "competencia") + "|" + S.dre.fim !== chaveAtual) return;
    const linhas = new Map(), base = dados.map((L) => L.filter((x) => x.tipo === "entrada").reduce((a, x) => a + x.v, 0));
    const tipoDe = (x) => (x.tipo === "entrada" || x.tipo === "desconto" ? x.tipo : "saida");
    dados.forEach((L, i) => L.forEach((x) => {
      const t = tipoDe(x), id = t + "|" + cc0(x.categoria_id) + "|" + cc0(x.centro_id);
      if (!linhas.has(id)) linhas.set(id, { tipo: t, categoria_id: cc0(x.categoria_id), centro_id: cc0(x.centro_id), nome: (x.codigo ? x.codigo + " " : "") + (x.categoria || "Sem categoria"), centro: x.centro || "Sem centro de custo", v: Array(12).fill(0) });
      linhas.get(id).v[i] += x.v;
    }));
    const pct = (v, b) => (b > 0.004 ? (v / b) * 100 : null);
    const fmt = (p) => (p == null ? "–" : (Math.round(p * 10) / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%");
    const ehBv = (cid) => { const c = (S.cats || []).find((k) => k.id === cid); return !!c && c.chave === "bv_decoradores"; };
    const ordem = (t) => [...linhas.values()].filter((x) => x.tipo === t).sort((a, b) => (ehBv(b.categoria_id) - ehBv(a.categoria_id)) || a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }) || a.centro.localeCompare(b.centro));
    const somaTipo = (t) => Array.from({ length: 12 }, (_, i) => [...linhas.values()].filter((x) => x.tipo === t).reduce((a, x) => a + x.v[i], 0));
    // células: o mês destacado (30% acima da média da linha) guarda os dados para o cartão (S.fdm.linhas)
    S.fdm = { meses, base, reg, linhas: [], analises: analises || [] };
    const celulas = (vals, destacar, info) => {
      const ps = vals.map((v, i) => pct(v, base[i]));
      const ok = ps.filter((p) => p != null && Math.abs(p) > 0.04), media = ok.length ? ok.reduce((a, p) => a + p, 0) / ok.length : 0;
      const idx = info ? S.fdm.linhas.push({ ...info, v: vals }) - 1 : -1;
      return ps.map((p, i) => { const alta = destacar && p != null && ok.length > 2 && p > media * 1.3 && p - media > 0.5;
        const salva = alta && idx >= 0 && analisesDe(info, i).length > 0;
        return '<td class="num' + (alta ? " fdm-alta" : "") + (salva ? " fdm-salva" : "") + '"' + (alta && idx >= 0 ? ' tabindex="0" data-fdm="' + idx + "|" + i + '"' : "") + ">" + (p != null && Math.abs(p) < 0.05 ? "–" : fmt(p)) + (salva ? '<i class="fdm-salva-ic" title="Tem análise salva" aria-label="Tem análise salva"></i>' : "") + "</td>"; }).join("");
    };
    const linha = (x, destacar) => "<tr><td>" + esc(x.nome) + '</td><td class="fdm-cc">' + esc(x.centro) + "</td>" + celulas(x.v, destacar, { nome: x.nome, centro: x.centro, tipo: x.tipo, cat: x.categoria_id, cc: x.centro_id }) + "</tr>";
    // categoria com mais de um centro: uma linha com o total ("N centros") e os centros embaixo, sem repetir o nome
    const linhasTipo = (t, destacar) => {
      const L = ordem(t), cats = [...new Set(L.map((x) => x.categoria_id))];
      return cats.map((cid) => {
        const g = L.filter((x) => x.categoria_id === cid);
        if (g.length === 1) return linha(g[0], destacar);
        const soma = Array.from({ length: 12 }, (_, i) => g.reduce((a, x) => a + x.v[i], 0));
        return '<tr class="fdm-cat"><td>' + esc(g[0].nome) + '</td><td class="fdm-cc"><i>' + g.length + " centros</i></td>" + celulas(soma, destacar, { nome: g[0].nome, centro: g.length + " centros", tipo: g[0].tipo, cat: g[0].categoria_id, cc: null }) + "</tr>" +
          g.map((x) => '<tr class="fdm-sub"><td></td><td class="fdm-cc">' + esc(x.centro) + "</td>" + celulas(x.v, destacar) + "</tr>").join("");
      }).join("");
    };
    const grupo = (rot, vals, cls) => '<tr class="grupo' + (cls ? " " + cls : "") + '"><td colspan="2">' + rot + "</td>" + celulas(vals, false) + "</tr>";
    const temDesc = ordem("desconto").length > 0;
    const rec = somaTipo("entrada"), des = somaTipo("desconto"), sai = somaTipo("saida");
    const corpo = !linhas.size ? '<tr><td colspan="14" class="fin-vazio">Nada nos últimos 12 meses.</td></tr>' :
      grupo(temDesc ? "Receita bruta" : "Receitas", rec) + linhasTipo("entrada", false) +
      (temDesc ? grupo("(−) Descontos concedidos", des) + linhasTipo("desconto", true) + grupo("Receita líquida", rec.map((v, i) => v - des[i])) : "") +
      grupo("Despesas", sai) + linhasTipo("saida", true) +
      grupo("Resultado", rec.map((v, i) => v - des[i] - sai[i]), "fdm-res");
    host.innerHTML = '<div class="fdm-topo"><h3>Mês a mês em % da receita bruta</h3><div class="cl-dre-modo fdm-reg" role="group" aria-label="Regime">' +
      '<button type="button" data-fdm-reg="competencia" class="' + (comp ? "ativa" : "") + '">Competência</button><button type="button" data-fdm-reg="caixa" class="' + (comp ? "" : "ativa") + '">Caixa</button></div>' +
      '<span class="fdm-leg"><i></i> acima da média da linha</span></div>' +
      '<div class="fdm-rolar"><table class="fin-tabela fdm-tabela"><thead><tr><th>Categoria</th><th>Centro de custo</th>' + meses.map((m) => '<th class="num">' + m.rot + "</th>").join("") + "</tr></thead><tbody>" + corpo + "</tbody></table></div>";
    ligarCartaoFdm(host);
    host.querySelectorAll("[data-fdm-reg]").forEach((b) => b.addEventListener("click", () => { S.dreMesesReg = b.dataset.fdmReg; host.innerHTML = '<div class="fin-vazio">Carregando os meses…</div>'; pintarDreMeses(); }));
  }

  // Cartão do mês destacado (27/11/2026): passar o mouse (ou focar) num % em vermelho do "Mês a mês" mostra o mês contra a
  // média dos outros meses, a evolução da linha e o botão para a Clara analisar o que foi diferente.
  // (28/11) análises da Clara salvas numa variação: chave = regime + mês + categoria + centro ("*" = categoria com vários centros)
  function analisesDe(L, i) {
    if (!S.fdm || !L) return [];
    const m = S.fdm.meses[i], cat = String(L.cat ?? "-"), cc = L.cc ? String(L.cc) : "*";
    return (S.fdm.analises || []).filter((a) => a.regime === S.fdm.reg && String(a.mes).slice(0, 7) === m.ini.slice(0, 7) && a.categoria === cat && a.centro === cc);
  }
  let fdmFixo = false;
  function ligarCartaoFdm(host) {
    let card = document.getElementById("fdmCartao");
    const fechar = () => { card.hidden = true; fdmFixo = false; card.classList.remove("fixo"); };
    if (!card) { card = document.createElement("div"); card.id = "fdmCartao"; card.className = "fdm-cartao"; card.hidden = true; card.setAttribute("role", "dialog"); document.body.appendChild(card);
      card.addEventListener("mouseenter", () => clearTimeout(card._fecharT)); card.addEventListener("mouseleave", () => { if (!fdmFixo) card._fecharT = setTimeout(() => (card.hidden = true), 250); });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !card.hidden) { card.hidden = true; fdmFixo = false; card.classList.remove("fixo"); } });
      addEventListener("scroll", (e) => { if (!fdmFixo && !card.contains(e.target)) card.hidden = true; }, true); }
    const agendarFechar = () => { if (!fdmFixo) card._fecharT = setTimeout(() => (card.hidden = true), 250); };
    const pctTxt = (p) => (Math.round(p * 10) / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
    const abrir = (td, fixar) => {
      if (fdmFixo && !fixar && card.dataset.fdm !== td.dataset.fdm) return;
      clearTimeout(card._fecharT);
      if (fixar) fdmFixo = true;
      card.dataset.fdm = td.dataset.fdm;
      const [r, i] = td.dataset.fdm.split("|").map(Number), L = S.fdm.linhas[r], M = S.fdm.meses, B = S.fdm.base;
      const ps = L.v.map((v, k) => (B[k] > 0.004 ? (v / B[k]) * 100 : null));
      const outros = ps.map((p, k) => [p, k]).filter(([p, k]) => k !== i && p != null && Math.abs(p) > 0.04);
      const media = outros.reduce((a, [p]) => a + p, 0) / (outros.length || 1);
      const mediaVal = outros.reduce((a, [, k]) => a + L.v[k], 0) / (outros.length || 1), mediaRec = outros.reduce((a, [, k]) => a + B[k], 0) / (outros.length || 1);
      const max = Math.max(...ps.map((p) => p || 0), media) || 1, W = 420, H = 74, bw = W / 12;
      const svg = '<svg viewBox="0 0 ' + W + " " + (H + 14) + '" class="fdm-cartao-graf" aria-hidden="true">' + ps.map((p, k) => { const h = p ? Math.max(2, (p / max) * H) : 0;
          return '<rect x="' + (k * bw + 3) + '" y="' + (H - h) + '" width="' + (bw - 6) + '" height="' + h + '" rx="2" fill="' + (k === i ? "#c4302b" : "#c9d3e0") + '"/><text x="' + (k * bw + bw / 2) + '" y="' + (H + 11) + '" text-anchor="middle">' + M[k].rot.slice(0, 3) + "</text>"; }).join("") +
        '<line x1="0" x2="' + W + '" y1="' + (H - (media / max) * H) + '" y2="' + (H - (media / max) * H) + '" stroke="#6b6b6b" stroke-dasharray="4 3"/></svg>';
      const dPts = ps[i] - media, causa = L.v[i] > mediaVal * 1.1 ? "o valor gasto subiu" : B[i] < mediaRec * 0.9 ? "a receita do mês caiu" : "o valor e a receita mudaram juntos";
      const salvas = analisesDe(L, i);
      const salvasHtml = salvas.length ? '<div class="fdm-cartao-salvas"><span class="fdm-salvas-rot">Análise' + (salvas.length > 1 ? "s" : "") + " salva" + (salvas.length > 1 ? "s" : "") + "</span>" + salvas.map((a) =>
        '<div class="fdm-salva-item"><p>' + esc(a.texto) + '</p><small>' + esc([a.por, a.em ? new Date(a.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : ""].filter(Boolean).join(" · ")) +
        ' <button type="button" class="fin-link" data-fdm-excluir="' + a.id + '">Excluir</button></small></div>').join("") + "</div>" : "";
      card.innerHTML = '<div class="fdm-cartao-cab"><div><b>' + esc(L.nome) + "</b><small>" + esc(L.centro || "") + " · " + M[i].rot + " · " + (S.fdm.reg === "caixa" ? "Caixa" : "Competência") + "</small></div>" +
        '<button type="button" class="fdm-pin' + (fdmFixo ? " ativo" : "") + '" aria-pressed="' + fdmFixo + '" title="' + (fdmFixo ? "Desafixar" : "Fixar este cartão") + '" aria-label="' + (fdmFixo ? "Desafixar" : "Fixar este cartão") + '"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76V6h6v4.76l2.4 2.6A1 1 0 0 1 16.66 15H7.34a1 1 0 0 1-.74-1.64z"/><path d="M8 3h8"/></svg></button>' +
        (fdmFixo ? '<button type="button" class="fdm-fechar" aria-label="Fechar">×</button>' : "") + "</div>" +
        '<div class="fdm-cartao-num"><div class="mes"><span>Neste mês</span><strong>' + pctTxt(ps[i]) + "</strong><small>" + brl(L.v[i]) + "</small></div>" +
        '<div><span>Média dos outros meses</span><strong>' + pctTxt(media) + "</strong><small>" + brl(mediaVal) + "</small></div>" +
        '<div class="dif"><span>Diferença</span><strong>+' + (Math.round(dPts * 10) / 10).toLocaleString("pt-BR") + " pts</strong><small>" + (media > 0.04 ? Math.round((ps[i] / media - 1) * 100) + "% acima" : "") + "</small></div></div>" +
        svg + '<p class="fdm-cartao-leg">Receita bruta do mês ' + brl(B[i]) + " (média " + brl(mediaRec) + "). O que mais pesou: " + causa + ".</p>" +
        salvasHtml + '<button type="button" class="fin-btn fdm-cartao-clara">Pedir à Clara para analisar este mês</button>';
      card.hidden = false; card.classList.toggle("fixo", fdmFixo);
      const rc = td.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
      let top = rc.bottom + 8; if (top + h > innerHeight - 8) top = rc.top - h - 8;
      card.style.left = Math.max(8, Math.min(rc.left + rc.width / 2 - w / 2, innerWidth - w - 8)) + "px"; card.style.top = Math.max(8, top) + "px";
      card.querySelector(".fdm-cartao-clara").onclick = () => { fdmFixo = false; card.classList.remove("fixo"); pedirClaraMes(L, i, ps, media, mediaVal, mediaRec, td); };
      card.querySelector(".fdm-pin").onclick = () => { fdmFixo = !fdmFixo; abrir(td, fdmFixo); };
      const bx = card.querySelector(".fdm-fechar"); if (bx) bx.onclick = fechar;
      card.querySelectorAll("[data-fdm-excluir]").forEach((b) => b.onclick = async () => {
        if (!(await (window.confirmarGlobal ? window.confirmarGlobal("Excluir esta análise salva?") : confirm("Excluir esta análise salva?")))) return;
        try { await rpc("fin_dre_analise_excluir", { p_empresa: S.emp, p_id: b.dataset.fdmExcluir }); S.fdm.analises = S.fdm.analises.filter((a) => a.id !== b.dataset.fdmExcluir);
          if (!analisesDe(L, i).length) { td.classList.remove("fdm-salva"); td.querySelector(".fdm-salva-ic")?.remove(); }
          abrir(td, fdmFixo); } catch (e) { avisar(e.message, "DRE", "erro"); }
      });
    };
    host.querySelectorAll("[data-fdm]").forEach((td) => {
      td.addEventListener("mouseenter", () => abrir(td));
      td.addEventListener("focus", () => abrir(td));
      td.addEventListener("click", () => abrir(td, true));
      td.addEventListener("mouseleave", agendarFechar);
    });
  }
  // A resposta da Clara aparece numa linha fina logo abaixo da linha da tabela (27/11/2026), sem sair da DRE.
  async function pedirClaraMes(L, i, ps, media, mediaVal, mediaRec, td) {
    const M = S.fdm.meses, B = S.fdm.base, reg = S.fdm.reg;
    const card0 = document.getElementById("fdmCartao"); if (card0) card0.hidden = true;
    const tr = td && td.closest("tr"); if (!tr) return;
    const chave = td.dataset.fdm, prox = tr.nextElementSibling;
    if (prox && prox.classList.contains("fdm-clara") && prox.dataset.fdmClara === chave) { prox.remove(); return; }
    if (prox && prox.classList.contains("fdm-clara")) prox.remove();
    const linhaClara = document.createElement("tr"); linhaClara.className = "fdm-clara"; linhaClara.dataset.fdmClara = chave;
    linhaClara.innerHTML = '<td colspan="' + tr.children.length + '"><div class="fdm-clara-caixa"><span class="fdm-clara-rot">Clara · ' + esc(M[i].rot) + '</span><span class="fdm-clara-txt"><i class="fdm-clara-pensa"><b></b><b></b><b></b></i> analisando os lançamentos…</span><button type="button" class="fdm-clara-x" aria-label="Fechar">×</button></div></td>';
    tr.after(linhaClara);
    linhaClara.querySelector(".fdm-clara-x").onclick = () => linhaClara.remove();
    let lanc = [];
    if (L.tipo !== "desconto") {
      try { lanc = (await rpc("fin_dre_lancamentos", { p_empresa: S.emp, p_ini: M[i].ini, p_fim: M[i].fim, p_regime: reg, p_tipo: L.tipo === "entrada" ? "entrada" : "saida", p_categoria: L.cat === "-" ? "-" : L.cat, p_centro: L.cc || null })) || []; } catch (_) { lanc = []; }
    }
    const v = (l) => Number(reg === "competencia" ? l.previsto : l.realizado) || 0;
    const pt = (p) => (p == null ? "–" : (Math.round(p * 10) / 10).toLocaleString("pt-BR") + "%");
    const texto = "Analise a DRE (" + (reg === "caixa" ? "caixa" : "competência") + "). Em " + M[i].rot + ", a linha \"" + L.nome + "\"" + (L.centro ? " (" + L.centro + ")" : "") +
      " ficou em " + pt(ps[i]) + " da receita bruta, contra média de " + pt(media) + " nos outros meses. Valor no mês: " + brl(L.v[i]) + " (média " + brl(mediaVal) + "). Receita bruta do mês: " + brl(B[i]) + " (média " + brl(mediaRec) + ").\n" +
      "Mês a mês: " + M.map((m, k) => m.rot + " " + pt(ps[k]) + " (" + brl(L.v[k]) + ")").join("; ") + ".\n" +
      (lanc.length ? "Lançamentos desta linha no mês:\n" + lanc.filter((l) => Math.abs(v(l)) > 0.004).sort((a, b) => v(b) - v(a)).slice(0, 30).map((l) => "- " + brl(v(l)) + " · " + [l.quem, l.pedido_numero ? "pedido " + l.pedido_numero : "", l.descricao, l.competencia ? "competência " + dataBr(l.competencia) : ""].filter(Boolean).join(" · ")).join("\n") + "\n" : "") +
      "O que teve de diferente nesse mês? Foi a despesa que subiu ou a receita que caiu? Quais lançamentos explicam a diferença?\n" +
      "Responda em no máximo 2 frases curtas, diretas, citando os valores e os lançamentos que explicam. Sem títulos, sem listas, sem recomendações longas.";
    const txt = linhaClara.querySelector(".fdm-clara-txt");
    try {
      const { data, error } = await S.sb.functions.invoke("financeiro-assistente", { body: { action: "conversar", empresa_id: S.emp, mensagens: [{ role: "user", content: texto }] } });
      if (error || (data && data.erro)) throw new Error((data && data.erro) || error.message);
      const limpo = String((data && data.resposta) || "Sem resposta.").replace(/\*\*|__|#+\s?|^\s*[-•]\s+/gm, "").replace(/\s*\n+\s*/g, " ").trim();
      txt.textContent = limpo; txt.title = "Clique para ver tudo";
      txt.onclick = () => linhaClara.classList.toggle("aberta");
      // (28/11) gostou da análise? salva na variação (fica registrada no cartão da célula)
      const bs = document.createElement("button"); bs.type = "button"; bs.className = "fdm-clara-salvar"; bs.textContent = "Salvar análise";
      linhaClara.querySelector(".fdm-clara-x").before(bs);
      bs.onclick = async () => {
        bs.disabled = true; bs.textContent = "Salvando…";
        try {
          const id = await rpc("fin_dre_analise_salvar", { p_empresa: S.emp, p_regime: reg, p_mes: M[i].ini, p_categoria: String(L.cat ?? "-"), p_centro: L.cc ? String(L.cc) : "*",
            p_linha: L.nome + (L.centro ? " · " + L.centro : ""), p_percentual: ps[i], p_media: media, p_valor: L.v[i], p_texto: limpo });
          S.fdm.analises.unshift({ id, regime: reg, mes: M[i].ini, categoria: String(L.cat ?? "-"), centro: L.cc ? String(L.cc) : "*", texto: limpo, em: new Date().toISOString(), por: sessionStorage.getItem("usuario_nome") || "" });
          if (!td.classList.contains("fdm-salva")) { td.classList.add("fdm-salva"); td.insertAdjacentHTML("beforeend", '<i class="fdm-salva-ic" title="Tem análise salva" aria-label="Tem análise salva"></i>'); }
          bs.textContent = "Salva ✓"; bs.classList.add("ok");
        } catch (e) { bs.disabled = false; bs.textContent = "Salvar análise"; avisar("Não foi possível salvar: " + e.message, "DRE", "erro"); }
      };
    } catch (e) { txt.textContent = "A Clara não conseguiu responder agora: " + e.message; }
  }
  function barraDre() {
    return '<div class="fin-barra-ferr"><div class="cl-dre-modo" role="group" aria-label="Ver por">' + [["categorias", "Por categoria"], ["centros", "Por centro de custo"]].map(([k, t]) => '<button type="button" data-dre-modo="' + k + '" class="' + ((S.dre.modo || "categorias") === k ? "ativa" : "") + '">' + t + "</button>").join("") + "</div>" +
      '<label>De <input type="date" id="fdIni" value="' + S.dre.ini + '"></label><label>Até <input type="date" id="fdFim" value="' + S.dre.fim + '"></label><button class="fin-btn claro" id="fdOk">Atualizar</button>' +
      "</div>";
  }
  function ligarBarraDre() {
    $("fdOk").addEventListener("click", () => { S.dre = { ...S.dre, ini: $("fdIni").value, fim: $("fdFim").value }; pintarDre(); });
    document.querySelectorAll("[data-dre-modo]").forEach((b) => b.addEventListener("click", () => { S.dre.modo = b.dataset.dreModo; pintarDre(); }));
    $("finConteudo").querySelectorAll("[data-dre-difcel]").forEach((td) => {
      td.addEventListener("click", () => abrirDifCelula(td));
      td.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirDifCelula(td); } });
    });
    $("finConteudo").querySelectorAll("[data-dre-prova]").forEach((tr) => {
      tr.addEventListener("click", () => abrirProvaDre(tr));
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirProvaDre(tr); } });
    });
    ligarGraficosDre();
  }

  // ---------------------------------------------------------------- plano de contas
  function pintarPlano() {
    const arv = (tipo, natureza) => {
      const categorias = S.cats.filter((c) => c.tipo === tipo && (!natureza || (ehFixaCat(c) ? "fixo" : "variavel") === natureza));
      const ids = new Set(categorias.map((c) => c.id)), vistos = new Set();
      const ramo = (c, nivel) => {
        if (vistos.has(c.id)) return "";
        vistos.add(c.id);
        return linhaCat(c, nivel) + categorias.filter((f) => f.pai_id === c.id).map((f) => ramo(f, nivel + 1)).join("");
      };
      // Uma filha com natureza diferente do grupo aparece no seu próprio bloco.
      const linhas = categorias.filter((c) => !ids.has(c.pai_id)).map((c) => ramo(c, 0)).join("");
      return linhas + categorias.filter((c) => !vistos.has(c.id)).map((c) => ramo(c, 0)).join("");
    };
    $("finConteudo").innerHTML = '<div class="fin-grade fin-grade-plano"><section class="fin-bloco"><h3>Plano de contas <button class="fin-btn peq" id="fpcNova">+ Categoria</button></h3><p class="cl-dica">O selo Automático mostra quais categorias recebem valores de outros módulos; a origem aparece abaixo do selo. As demais são preenchidas por lançamentos ou conciliação. O centro de custo de cada categoria vale para os títulos que não têm centro próprio, na DRE e no extrato.</p><table class="fin-tabela fin-plano"><thead><tr><th>Categoria</th><th>Centro de custo</th><th title="Para o ponto de equilíbrio no Gerencial">Fixo ou variável</th><th class="num" title="Contas fixas: valor previsto, entra no fluxo de caixa">Previsão</th><th title="Contas fixas: dia em que a previsão entra no fluxo de caixa">Dia do pagamento</th><th></th></tr></thead><tbody>' +
      '<tr class="grupo"><td colspan="6">Entradas</td></tr>' + arv("entrada") + '<tr class="grupo"><td colspan="6">Saídas · Custos variáveis</td></tr>' + arv("saida", "variavel") + '<tr class="grupo"><td colspan="6">Saídas · Custos fixos</td></tr>' + arv("saida", "fixo") + "</tbody></table></section>" +
      '<section class="fin-bloco"><h3>Centros de custo <button class="fin-btn peq" id="fpcCc">+ Centro de custo</button></h3><table class="fin-tabela"><tbody>' +
      S.ccs.map((c) => "<tr" + (c.ativo ? "" : ' style="opacity:.5"') + "><td>" + esc((c.codigo ? c.codigo + " · " : "") + c.nome) + '</td><td class="num"><button class="fin-btn peq claro" data-cc-tog="' + c.id + '">' + (c.ativo ? "Desativar" : "Ativar") + "</button></td></tr>").join("") + "</tbody></table></section></div>";
    $("finConteudo").querySelectorAll("[data-cat-nat]").forEach((sel) => sel.addEventListener("change", async () => {
      const id = sel.dataset.catNat, v = sel.value || null;
      // variável não tem previsão de conta fixa: limpa; marcar Fixo já pede a previsão (pode deixar para depois)
      const limpa = v === "variavel" ? { previsao_meses: null, previsao_dia: null } : {};
      const r = await S.sb.from("fin_categorias").update({ natureza: v, ...limpa }).eq("id", id).eq("empresa_id", S.emp);
      if (r.error) { avisar(r.error.message || "Não foi possível salvar.", "Financeiro", "erro"); return; }
      const c = S.cats.find((x) => x.id === id); if (c) Object.assign(c, { natureza: v }, limpa);
      if (v === "fixo") { pintarPlano(); previsaoFixa(id); return; }
      avisar("Categoria marcada como " + (v === "variavel" ? "variável" : v === "fixo" ? "fixa" : "automática") + ".", "Financeiro", "sucesso");
      pintarPlano();
    }));
    $("finConteudo").querySelectorAll("[data-cat-prev]").forEach((b) => b.addEventListener("click", () => previsaoFixa(b.dataset.catPrev)));
    $("finConteudo").querySelectorAll("[data-cat-cc]").forEach((sel) => sel.addEventListener("change", async () => {
      const id = sel.dataset.catCc, v = sel.value || null;
      const r = await S.sb.from("fin_categorias").update({ centro_custo_id: v }).eq("id", id).eq("empresa_id", S.emp);
      if (r.error) { avisar(r.error.message || "Não foi possível salvar.", "Financeiro", "erro"); return; }
      const c = S.cats.find((x) => x.id === id); if (c) c.centro_custo_id = v;
      avisar("Centro de custo da categoria salvo.", "Financeiro", "sucesso");
    }));
    $("fpcNova").addEventListener("click", () => {
      modal("Nova categoria", '<div class="fin-form"><label>Tipo<select name="tipo"><option value="entrada">Entrada</option><option value="saida">Saída</option></select></label><label>Código<input name="codigo" placeholder="Ex.: 4.4"></label><label class="inteiro">Nome<input name="nome"></label><label class="inteiro">Dentro de<select name="pai_id"><option value="">(principal)</option>' + S.cats.filter((c) => !c.pai_id).map((c) => '<option value="' + c.id + '">' + esc(c.codigo + " " + c.nome) + "</option>").join("") + "</select></label></div>",
        [{ rotulo: "Cancelar", classe: "claro", acao: fecharModal }, { rotulo: "Salvar", acao: async () => { const d = campos($("finModalCorpo")); if (!d.nome.trim()) return erroModal("Informe o nome."); await executar(async () => { const r = await S.sb.from("fin_categorias").insert({ empresa_id: S.emp, tipo: d.tipo, codigo: d.codigo || null, nome: d.nome.trim(), pai_id: d.pai_id || null, ordem: 100 }); if (r.error) throw r.error; }, "Categoria criada."); } }]);
    });
    $("fpcCc").addEventListener("click", () => {
      modal("Novo centro de custo", '<div class="fin-form"><label>Código<input name="codigo"></label><label>Nome<input name="nome"></label></div>',
        [{ rotulo: "Cancelar", classe: "claro", acao: fecharModal }, { rotulo: "Salvar", acao: async () => { const d = campos($("finModalCorpo")); if (!d.nome.trim()) return erroModal("Informe o nome."); await executar(async () => { const r = await S.sb.from("fin_centros_custo").insert({ empresa_id: S.emp, codigo: d.codigo || null, nome: d.nome.trim() }); if (r.error) throw r.error; }, "Centro de custo criado."); } }]);
    });
  }
  // Contas fixas (nov/2026, igual à Tecnoweld, com valor previsto POR MÊS): 12 valores (janeiro a dezembro, repetem todo
  // ano) + dia do pagamento. Mês sem valor = sem previsão. Entra no fluxo de caixa como saída prevista daquele dia; no
  // mês, o que for lançado de verdade na categoria abate a previsão (fin_contas_fixas_previstas). Não cria conta a pagar.
  const MES3 = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const mesesPrev = (c) => Array.isArray(c.previsao_meses) && c.previsao_meses.length === 12 ? c.previsao_meses.map((x) => Number(x) || 0) : null;
  const ehFixaCat = (c) => c.tipo === "saida" && (c.natureza ? c.natureza === "fixo" : (window.FinanceiroGerencial?.naturezaDe ? window.FinanceiroGerencial.naturezaDe(c, S.cats) : "fixo") === "fixo");
  function previsaoCels(c) {
    const nada = '<span class="fin-dre-semcc">—</span>';
    if (c.tipo !== "saida") return '<td class="num">' + nada + "</td><td>" + nada + "</td>";
    const ms = mesesPrev(c);
    if (ms && ms.some((v) => v > 0) && c.previsao_dia) {
      const com = ms.filter((v) => v > 0), total = com.reduce((a, b) => a + b, 0);
      const igual = com.length === 12 && com.every((v) => Math.abs(v - com[0]) < 0.005);
      const titulo = ms.map((v, i) => MES3[i] + ": " + (v > 0 ? brl(v) : "—")).join(" · ");
      const rot = igual ? brl(com[0]) + " por mês" : "Varia por mês · " + brl(total) + " no ano";
      const mesHoje = new Date().getMonth();
      return '<td class="num"><button type="button" class="fin-btn peq claro" data-cat-prev="' + c.id + '" title="' + esc(titulo) + '">' + esc(rot) + "</button>" +
        (igual ? "" : '<small class="fin-prev-mes">' + MES3[mesHoje] + ": " + (ms[mesHoje] > 0 ? brl(ms[mesHoje]) : "sem previsão") + "</small>") +
        '</td><td><button type="button" class="fin-btn peq claro" data-cat-prev="' + c.id + '">Dia ' + c.previsao_dia + "</button></td>";
    }
    if (c.natureza === "fixo") return '<td class="num"><button type="button" class="fin-btn peq verm" data-cat-prev="' + c.id + '" title="Conta fixa sem previsão">Preencher previsão</button></td><td>' + nada + "</td>";
    if (ehFixaCat(c)) return '<td class="num"><button type="button" class="fin-btn peq claro" data-cat-prev="' + c.id + '">Informar previsão</button></td><td>' + nada + "</td>";
    return '<td class="num">' + nada + "</td><td>" + nada + "</td>";
  }
  function previsaoFixa(id) {
    const c = cat(id); if (!c) return;
    const MESES_L = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
    const ms = mesesPrev(c) || Array(12).fill(0), tem = ms.some((v) => v > 0) && c.previsao_dia;
    const fmt = (v) => (v > 0 ? Number(v).toFixed(2).replace(".", ",") : "");
    modal("Conta fixa · " + c.nome, "<p>Informe quanto deve ser pago em cada mês (repete todo ano). Mês em branco fica sem previsão. A previsão entra no fluxo de caixa no dia do pagamento; quando a conta de verdade é lançada nesta categoria, ela ocupa o lugar da previsão (só fica a diferença).</p>" +
      '<div class="fin-form"><label>Dia do pagamento *<input name="dia" type="number" min="1" max="31" value="' + esc(c.previsao_dia || "") + '"></label>' +
      '<label>Mesmo valor em todos os meses<span class="fin-prev-todos"><input name="todos" inputmode="decimal" placeholder="Ex.: 1.200,00"><button type="button" class="fin-btn peq claro" id="finPrevTodos">Repetir</button></span></label></div>' +
      '<div class="fin-prev-meses">' + MESES_L.map((m, i) => "<label>" + m + '<input name="m' + (i + 1) + '" inputmode="decimal" value="' + fmt(ms[i]) + '"></label>').join("") + "</div>" +
      '<p class="fin-prev-total">Total no ano: <b id="finPrevTotal"></b></p>',
      [{ rotulo: "Cancelar", classe: "claro", acao: fecharModal },
        tem ? { rotulo: "Tirar a previsão", classe: "claro", acao: async () => { await executar(async () => { const r = await S.sb.from("fin_categorias").update({ previsao_meses: null, previsao_dia: null }).eq("id", id).eq("empresa_id", S.emp); if (r.error) throw r.error; }, "Previsão retirada."); } } : null,
        { rotulo: "Salvar", acao: async () => {
          const d = campos($("finModalCorpo")), dia = Number(d.dia || 0);
          const meses = MESES_L.map((_, i) => Math.round(num(d["m" + (i + 1)]) * 100) / 100);
          if (meses.some((v) => v < 0)) return erroModal("Os valores não podem ser negativos.");
          if (!meses.some((v) => v > 0)) return erroModal("Informe o valor previsto de pelo menos um mês.");
          if (!(dia >= 1 && dia <= 31)) return erroModal("Informe o dia do pagamento (1 a 31).");
          await executar(async () => { const r = await S.sb.from("fin_categorias").update({ natureza: "fixo", previsao_meses: meses, previsao_dia: dia }).eq("id", id).eq("empresa_id", S.emp); if (r.error) throw r.error; }, "Previsão da conta fixa salva. Ela já entra no fluxo de caixa.");
        } }].filter(Boolean));
    const corpo = $("finModalCorpo");
    const total = () => { $("finPrevTotal").textContent = brl(MESES_L.reduce((a, _, i) => a + num(corpo.querySelector('[name="m' + (i + 1) + '"]').value), 0)); };
    corpo.addEventListener("input", total); total();
    $("finPrevTodos").addEventListener("click", () => {
      const v = num(corpo.querySelector('[name="todos"]').value);
      if (!(v > 0)) return erroModal("Informe o valor para repetir.");
      corpo.querySelectorAll('.fin-prev-meses input').forEach((el) => { el.value = fmt(v); }); total();
    });
  }
  // Fixo ou variável (ponto de equilíbrio do Gerencial). "Automático" mostra o que vale hoje (regra em financeiro-gerencial.js).
  function naturezaSelect(c) {
    if (c.tipo === "entrada") return '<span class="fin-dre-semcc">—</span>';
    const auto = window.FinanceiroGerencial?.naturezaDe ? window.FinanceiroGerencial.naturezaDe({ ...c, natureza: null }, S.cats) : "fixo";
    const op = (v, t) => '<option value="' + v + '"' + ((c.natureza || "") === v ? " selected" : "") + ">" + t + "</option>";
    return '<select class="fin-cat-cc fin-cat-nat" data-cat-nat="' + c.id + '" aria-label="Fixo ou variável: ' + esc(c.nome) + '">' +
      op("", "Automático (" + (auto === "variavel" ? "variável" : "fixo") + ")") + op("fixo", "Fixo") + op("variavel", "Variável") + "</select>";
  }
  const ORIGENS_PLANO = {
    locacao: "Pedidos · valor de locação",
    frete: "Pedidos · frete cobrado do cliente",
    montagem: "Pedidos · montagem cobrada do cliente",
    personalizacao: "Pedidos · personalizações e customizações",
    fretes: "Fretes · cobranças e fechamentos de transportadores",
    equipe_free: "Equipe free · pagamentos enviados ao financeiro",
    uber: "Corridas de aplicativo · fechamentos",
    almoxarifado: "Compras · parcelas de materiais e insumos",
    sublocacao: "Terceirizações · fechamentos de parceiros",
    bv_decoradores: "Posição final · comissões de decoradores aprovadas"
  };
  function origemPlano(c) {
    const origem = ORIGENS_PLANO[c.chave];
    return origem ? '<span class="fin-plano-origem"><span class="fin-plano-auto">Automático</span><small>' + esc(origem) + '</small></span>' : "";
  }
  const linhaCat = (c, nivel) => "<tr" + (c.ativo ? "" : ' style="opacity:.5"') + '><td style="padding-left:' + (10 + nivel * 22) + 'px">' + esc((c.codigo ? c.codigo + " " : "") + c.nome) + origemPlano(c) + '</td><td><select class="fin-cat-cc" data-cat-cc="' + c.id + '" aria-label="Centro de custo de ' + esc(c.nome) + '"><option value="">— nenhum —</option>' +
    S.ccs.filter((x) => x.ativo || x.id === c.centro_custo_id).map((x) => '<option value="' + x.id + '"' + (x.id === c.centro_custo_id ? " selected" : "") + ">" + esc(x.nome) + "</option>").join("") + '</select></td><td>' + naturezaSelect(c) + "</td>" + previsaoCels(c) + '<td class="num"><button class="fin-btn peq claro" data-cat-tog="' + c.id + '">' + (c.ativo ? "Desativar" : "Ativar") + "</button></td></tr>";

  // ---------------------------------------------------------------- eventos
  function ligar() {
    window.FinanceiroComentarios.ligar($('finConteudo'), {
      contexto: async () => ({sb: S.sb, empresa: S.emp}),
      obter: (tipo, id) => (tipo === 'receber' ? S.receber : S.pagar).find(t => t.id === id)
    });
    $("finAbas").addEventListener("click", (e) => { const b = e.target.closest("[data-aba]"); if (!b) return; S.aba = b.dataset.aba; pintar(); });
    $("finSubAbas")?.addEventListener("click", (e) => { const b = e.target.closest("[data-subaba]"); if (!b || b.dataset.subaba === S.aba) return; S.aba = b.dataset.subaba; pintar(); });
    $("finModalRodape").addEventListener("click", (e) => { const b = e.target.closest("[data-bt]"); if (!b) return; aoConfirmar?.[Number(b.dataset.bt)]?.acao(); });
    $("finModal").addEventListener("click", (e) => { if (e.target.closest("[data-fechar]")) fecharModal(); });
    $("finConteudo").addEventListener("keydown", (e) => {
      const tr = (e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-r-linha]") ? e.target : null;
      if (tr) { e.preventDefault(); detalhesReceber(tr.dataset.rLinha); }
    });
    $("finConteudo").addEventListener("click", async (e) => {
      const linhaP = !e.target.closest("button, a, input, select, textarea, label, .fin-com-ed") && e.target.closest("[data-p-linha]");
      if (linhaP) { detalhesPagar(linhaP.dataset.pLinha); return; }
      const linhaR = !e.target.closest("button, a, input, select, textarea, label, .fin-com-ed") && e.target.closest("[data-r-linha]");
      if (linhaR) { detalhesReceber(linhaR.dataset.rLinha); return; }
      const b = e.target.closest("button"); if (!b) return;
      const d = b.dataset;
      if (d.linkPag) { const p = S.pedidos[d.linkPag] || {}; window.EasyLocLinkPagamento?.abrir({ empresaId: S.emp, pedidoId: d.linkPag, numero: p.numero_pedido || "", cliente: p.cliente_nome || "", telefone: p.telefone || "" }); }
      else if (d.rBaixar) baixar("receber", d.rBaixar);
      else if (d.pBaixar) baixar("pagar", d.pBaixar);
      else if (d.rEditar) editarTitulo("receber", d.rEditar);
      else if (d.rVer) detalhesReceber(d.rVer);
      else if (d.pEditar) editarTitulo("pagar", d.pEditar);
      else if (d.pVer) detalhesPagar(d.pVer);
      else if (d.pAprovar) aprovar(d.pAprovar, true);
      else if (d.pReprovar) aprovar(d.pReprovar, false);
      else if (d.pProgramar) programar(d.pProgramar);
      else if (d.cEditar) editarConta(d.cEditar);
      else if (d.catTog) { const c = cat(d.catTog); const r = await S.sb.from("fin_categorias").update({ ativo: !c.ativo }).eq("id", c.id).eq("empresa_id", S.emp); if (r.error) avisar(r.error.message); await recarregar(); }
      else if (d.ccTog) { const c = S.ccs.find((x) => x.id === d.ccTog); const r = await S.sb.from("fin_centros_custo").update({ ativo: !c.ativo }).eq("id", c.id).eq("empresa_id", S.emp); if (r.error) avisar(r.error.message); await recarregar(); }
    });
  }

  // Cor dos valores no Financeiro inteiro (out/2026): todo valor em reais que aparece sozinho num elemento
  // ("R$ 1.200,00", "-R$ 50,00") fica verde se positivo e vermelho se negativo; zero fica como está. Vale para todas as
  // abas (inclusive as desenhadas em outros arquivos) porque roda sempre que o conteúdo muda.
  const VALOR_BRL = /^[-−–]?\s*R\$\s*[-−–]?\s*\d{1,3}(\.\d{3})*,\d{2}$/;
  function colorirValores(raiz) {
    if (!raiz) return;
    raiz.querySelectorAll("td, th, strong, b, span, small, div, p").forEach((el) => {
      if (el.children.length || el.closest("button, select, option, .fin-chip, .fin-status, .fin-ped-nums, .fin-falta, .fe-val, .pla-total, .fdg-sem-cor")) return;
      const t = el.textContent.replace(/ /g, " ").trim();
      if (!VALOR_BRL.test(t)) { el.classList.remove("fin-valor-pos", "fin-valor-neg"); return; }
      const negativo = /[-−–]/.test(t), zero = !/[1-9]/.test(t);
      el.classList.toggle("fin-valor-neg", negativo && !zero);
      el.classList.toggle("fin-valor-pos", !negativo && !zero);
    });
  }
  let coloracaoAgendada = 0;
  function vigiarValores() {
    const raiz = $("finConteudo"); if (!raiz) return;
    new MutationObserver(() => { cancelAnimationFrame(coloracaoAgendada); coloracaoAgendada = requestAnimationFrame(() => { colorirValores(raiz); mostrarPeriodoHistorico(); }); })
      .observe(raiz, { childList: true, subtree: true, characterData: true });
    colorirValores(raiz);
  }

  async function iniciar() {
    ligar();
    vigiarValores();
    const ctx = await window.aguardarContexto?.();
    S.sb = window.supabaseClient;
    S.emp = ctx?.empresa_id || window.__CONTEXT?.empresa_id;
    if (!S.sb || !S.emp) { $("finConteudo").innerHTML = '<div class="fin-vazio">Entre no sistema para ver o financeiro.</div>'; return; }
    const aba = new URLSearchParams(location.search).get("aba");
    if (aba && document.querySelector('#finAbas [data-aba="' + abaDoGrupo(aba) + '"]')) S.aba = aba;
    await recarregar();
    window.finalizarCarregamentoModulo?.();
    vigiarMudancas();
  }

  // Ao vivo (dez/2026): sem consulta em intervalo. Quando uma conta, recebimento, pagamento ou pedido muda no banco,
  // as abas de lista são relidas na hora (mantendo a rolagem). Nas abas de trabalho (conciliação, Clara, posição final,
  // DRE, plano de contas…) nada é mexido: os dados novos entram quando a pessoa trocar de aba.
  const ABAS_AO_VIVO = new Set(["geral", "receber", "recebidos", "previstos", "pagar", "pagos", "bv", "lucro", "ponto"]);
  function vigiarMudancas() {
    window.EasyLocAoVivo?.vigiar({
      nome: "financeiro",
      empresa: S.emp,
      tabelas: ["fin_receber", "fin_pagar", "fin_baixas", "fin_movimentos", "fin_contas", "fin_cartao_faturas", "fin_fechamentos", "fin_posicoes_finais", "comercial_reagendamentos", "separacoes_pedidos"],
      aoMudar: async () => {
        if (!ABAS_AO_VIVO.has(S.aba)) { S.desatualizado = true; return; }
        const y = window.scrollY;
        await recarregar();
        window.scrollTo({ top: y, behavior: "instant" });
      },
    });
  }
  iniciar().catch((e) => { console.error(e); $("finConteudo").innerHTML = '<div class="fin-vazio">Não foi possível abrir o financeiro.</div>'; });
})();
