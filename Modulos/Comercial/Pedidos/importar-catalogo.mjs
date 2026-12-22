// Catálogo do pedido dentro da conferência da Importação de pedidos (21/12/2026). "+ Incluir item" abre o catálogo
// do pedido comercial (o mesmo da tela do pedido); "+ Incluir componente" e "+ Incluir item sublocado" abrem as
// mesmas janelas da Lista Completa. O catálogo trabalha num "projeto" montado a partir da conferência; ao concluir,
// só a DIFERENÇA (o que entrou, saiu ou mudou de quantidade) volta para a conferência.
import { carregarPrecosEvento } from "../../../js/pedido/precos-evento.mjs?v=20261130-implantacao-comercial";

const uuid = () => crypto.randomUUID();
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const T = { host: null, iframe: null, pronto: null, ultimo: null, base: null, c: null, ctx: null, precos: null, chavePrecos: "", terminar: null };

function projetoDaConferencia(c, ctx) {
  for (const a of c.ambientes) a._id ||= uuid();
  c._projeto_id ||= uuid();
  return {
    id: c._projeto_id, status: "rascunho",
    noivos: ctx.clienteNome() || "Pedido importado", data_evento: c.data_evento || null,
    data_evento_fim: c.data_evento_fim || null, local_evento: ctx.localNome() || "",
    dados: {
      ambientes: c.ambientes.map((a) => {
        const qtd = new Map();
        for (const i of a.itens) if (i.item_id && !i.servico) qtd.set(String(i.item_id), (qtd.get(String(i.item_id)) || 0) + (Number(i.quantidade) || 0));
        return { id: a._id, nome: a.nome, itens: [...qtd].map(([item_id, quantidade]) => ({ item_id, quantidade })), renders: [], notas: "" };
      }),
      plantas: [], servicos: [], terceirizados: [],
    },
  };
}

// O catálogo chama estas funções na página que o hospeda (na tela do pedido elas existem em pedido.itens.mjs).
function prepararJanela() {
  const w = window;
  w.__pedidoImportacao = true;
  w.pedidoMetadadosCatalogo = () => ({ noivos: T.ctx?.clienteNome() || "Pedido importado", data_evento: T.c?.data_evento || null, data_evento_fim: T.c?.data_evento_fim || null, local_evento: T.ctx?.localNome() || "" });
  w.pedidoProjetoCatalogo = () => structuredClone(T.ultimo);
  w.pedidoSincronizarProjetoCatalogo = (p) => { T.ultimo = structuredClone(p); return Promise.resolve(); };
  w.pedidoConsultarPrecosEvento = async () => {
    const data = T.c?.data_evento || "";
    const chave = T.ctx.empresa + ":" + data;
    if (chave !== T.chavePrecos || !T.precos) { T.chavePrecos = chave; T.precos = carregarPrecosEvento(T.ctx.sb, T.ctx.empresa, data).catch((e) => { T.precos = null; throw e; }); }
    return T.precos;
  };
  w.__pedidoGarantirPrecosEvento = async () => {};
  w.__pedidoPrecosLinhas = () => {
    const mapa = {};
    for (const a of T.c?.ambientes || []) for (const i of a.itens) if (i.item_id && !(String(i.item_id) in mapa)) mapa[String(i.item_id)] = { locacao: Number(i.valor_unitario), reposicao: Number(i.valor_reposicao) };
    return mapa;
  };
  w.__pedidoCatalogoModal = () => {};
  w.__pedidoIrPara = () => {};
  w.__salvarPedidoOperacional = () => T.terminar?.();
}

function montarTela() {
  if (T.host) return;
  const host = document.createElement("div");
  host.className = "ip-cat"; host.hidden = true;
  host.innerHTML = `<div class="ip-cat-barra"><div><b>Catálogo</b><span data-cat-amb></span></div><small>Os itens que você adicionar aqui entram na conferência. Ao terminar, clique em Concluir.</small><button type="button" class="ip-b ip-b-pri" data-cat-ok>Concluir</button></div>
    <div class="ip-cat-carregando" data-cat-carregando>Abrindo o catálogo…</div>
    <input type="hidden" id="dataEntrega"><input type="hidden" id="dataEvento"><input type="hidden" id="dataEventoFim"><input type="hidden" id="dataColeta">`;
  document.body.append(host);
  T.host = host;
  host.querySelector("[data-cat-ok]").addEventListener("click", () => T.terminar?.());
}

function esperarCatalogo() {
  if (T.pronto) return T.pronto;
  const iframe = document.createElement("iframe");
  iframe.className = "ip-cat-frame"; iframe.title = "Catálogo do pedido"; iframe.allow = "fullscreen; clipboard-write";
  iframe.src = "../Catalogo/catalogo.html?comercial=pedido";
  T.host.append(iframe); T.iframe = iframe;
  T.pronto = new Promise((ok, falhou) => {
    const inicio = Date.now();
    const olhar = () => {
      const cw = iframe.contentWindow;
      try { if (cw?.redefinirProjetoComercialPedido && cw?.catalogImportacaoAcao && cw?.sincronizarPedidoCatalogo) return ok(cw); } catch {}
      if (Date.now() - inicio > 90000) { T.pronto = null; iframe.remove(); return falhou(new Error("O catálogo não abriu. Verifique a internet e tente de novo.")); }
      setTimeout(olhar, 250);
    };
    olhar();
  });
  return T.pronto;
}

// Aplica na conferência o que mudou no catálogo. info(id) = {nome, preco, reposicao} vindo do catálogo.
export function aplicarDiferenca(c, base, final, info, porId) {
  let mudou = false;
  const contagem = (p) => { const m = new Map(); for (const a of p?.dados?.ambientes || []) for (const i of a.itens || []) m.set(a.id + "|" + i.item_id, (m.get(a.id + "|" + i.item_id) || 0) + (Number(i.quantidade) || 0)); return m; };
  const antes = contagem(base), depois = contagem(final);
  for (const a of final?.dados?.ambientes || []) if (!c.ambientes.some((x) => x._id === a.id)) { c.ambientes.push({ nome: a.nome || "Novo ambiente", itens: [], _id: a.id }); mudou = true; }
  for (const chave of new Set([...antes.keys(), ...depois.keys()])) {
    const delta = (depois.get(chave) || 0) - (antes.get(chave) || 0);
    if (!delta) continue;
    const [ambId, itemId] = chave.split("|"), amb = c.ambientes.find((x) => x._id === ambId);
    if (!amb) continue;
    const linhas = amb.itens.filter((i) => String(i.item_id) === itemId && !i.servico);
    if (delta > 0) {
      const ultima = linhas[linhas.length - 1];
      if (ultima) ultima.quantidade = (Number(ultima.quantidade) || 0) + delta;
      else {
        const it = info(itemId) || {}, cad = porId.get(itemId) || {};
        amb.itens.push({ descricao: cad.descricao_total || cad.produto || it.nome || "", codigo: "", observacao: "", quantidade: delta,
          valor_unitario: r2(it.preco ?? cad.valor_locacao ?? 0), valor_reposicao: Number(it.reposicao || cad.valor_reposicao) || 0,
          item_id: itemId, terceirizado_id: "", certo: true, servico: false, motivo: "", personalizacao: { nome: "", valor: 0 }, incluido: true });
      }
    } else {
      let tirar = -delta;
      for (const l of [...linhas].reverse()) {
        if (!tirar) break;
        const q = Number(l.quantidade) || 0, sai = Math.min(q, tirar);
        l.quantidade = q - sai; tirar -= sai;
        if (!l.quantidade) amb.itens.splice(amb.itens.indexOf(l), 1);
      }
    }
    mudou = true;
  }
  const jaTinha = new Set((base?.dados?.terceirizados || []).map((t) => t.id));
  for (const t of final?.dados?.terceirizados || []) {
    if (jaTinha.has(t.id)) continue;
    const amb = c.ambientes.find((x) => x._id === t.ambiente_id) || c.ambientes[0];
    if (!amb) continue;
    amb.itens.push({ descricao: t.nome, codigo: t.codigo || "", observacao: "", quantidade: Number(t.quantidade) || 1, valor_unitario: r2(t.valor),
      valor_reposicao: Number(t.valor_reposicao) || 0, item_id: "", terceirizado_id: t.terceirizado_id, certo: true, servico: false, motivo: "", personalizacao: { nome: "", valor: 0 }, incluido: true });
    mudou = true;
  }
  return mudou;
}

// acao: "item" (catálogo), "componente" ou "sublocado". ctx: { sb, empresa, porId, clienteNome(), localNome(), avisar(msg) }.
export async function abrirCatalogoImportacao(acao, ambIndex, c, ctx) {
  if (!c.data_evento) { ctx.avisar("Preencha a data do evento antes: o catálogo usa a tabela de preços do ano do evento."); return false; }
  if (T.terminar) return false;
  T.c = c; T.ctx = ctx;
  prepararJanela(); montarTela();
  const projeto = projetoDaConferencia(c, ctx);
  T.ultimo = structuredClone(projeto); T.base = structuredClone(projeto);
  const amb = c.ambientes[ambIndex] || c.ambientes[0];
  for (const [id, v] of [["dataEntrega", c.data_entrega], ["dataEvento", c.data_evento], ["dataEventoFim", c.data_evento_fim], ["dataColeta", c.data_coleta]]) document.getElementById(id).value = v || "";
  T.host.querySelector("[data-cat-amb]").textContent = amb ? " · " + amb.nome : "";
  T.host.querySelector("[data-cat-ok]").hidden = acao !== "item";
  T.host.classList.toggle("so-janela", acao !== "item");
  T.host.querySelector("[data-cat-carregando]").hidden = false;
  T.host.hidden = false; document.documentElement.classList.add("ip-cat-aberto");
  let fim;
  const terminou = new Promise((ok) => { fim = ok; });
  T.terminar = async () => {
    T.terminar = null;
    try { await T.iframe?.contentWindow?.sincronizarPedidoCatalogo?.(); } catch {}
    T.host.hidden = true; document.documentElement.classList.remove("ip-cat-aberto");
    const cw = T.iframe?.contentWindow;
    fim(aplicarDiferenca(c, T.base, T.ultimo, (id) => { try { return cw?.importacaoInfoItem?.(id); } catch { return null; } }, ctx.porId));
  };
  try {
    const cw = await esperarCatalogo();
    await cw.redefinirProjetoComercialPedido(structuredClone(projeto));
    T.host.querySelector("[data-cat-carregando]").hidden = true;
    await cw.catalogImportacaoAcao(acao === "item" ? "" : acao, amb?._id);
    if (acao !== "item") T.terminar?.();
  } catch (e) {
    ctx.avisar(e?.message || String(e));
    T.terminar?.();
  }
  return terminou;
}
