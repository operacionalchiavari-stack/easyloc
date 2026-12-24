import { resultadoMetasPessoa } from './bonus-metas.mjs?v=20261218';
import { situacaoPagamentoPessoa } from './bonus-pagamentos.mjs?v=20261218';
import { funcionariosPremiacao, extratoPremiacao, ilustracaoPremio, normalizarPremio } from './bonus-premiacoes.mjs?v=20261218';
const $ = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const num = (v) => Number(v) || 0;
const money = (v) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    num(v),
  );
const fmt = (v) =>
  new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(num(v));
const monthName = (m) =>
  new Date(m + "-15T12:00:00").toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
const call = (fn, ...args) => window.CentralDados.chamar(fn, args);
const badge = (t, cls = "neutral") =>
  `<span class="cm-badge ${cls}">${esc(t)}</span>`;
const stat = (t, v, desc) =>
  `<article class="cm-stat"><span>${esc(t)}</span><strong>${esc(v)}</strong><small>${esc(desc)}</small></article>`;
const empty = (t, d) =>
  `<div class="bn-empty"><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`;
const table = (headers, rows) =>
  `<div class="bn-scroll"><table class="bn-table"><thead><tr>${headers.map((x) => `<th scope="col">${esc(x)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
const person = (p) =>
  `<div class="bn-person"><span class="bn-avatar">${esc(
    (p.nome || "?")
      .split(" ")
      .slice(0, 2)
      .map((x) => x[0])
      .join(""),
  )}</span><div><strong>${esc(p.nome)}</strong><small>${esc(p.setor || "Supervisão")}</small></div></div>`;
const S = {
  tab: "apuracao",
  mes: "",
  ctx: null,
  data: null,
  busy: false,
  sequence: 0,
};
let toastTimer;
function toast(t) {
  $("bonusToast").textContent = t;
  $("bonusToast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("bonusToast").hidden = true), 4500);
}
function fail(e) {
  $("bonusAviso").textContent = e.message || String(e);
  $("bonusAviso").hidden = false;
}
function action(label, attrs = "", disabled = false) {
  return `<button class="cm-button cm-primary" type="button" ${attrs} ${disabled ? "disabled" : ""}>${label}</button>`;
}
function dialog(title, body) {
  $("bonusDialogCorpo").innerHTML =
    `<header class="cm-dialog-head"><h2 id="bonusDialogTitulo">${esc(title)}</h2><button class="cm-close" type="button" data-close aria-label="Fechar">✕</button></header><div class="bn-dialog-body">${body}<div class="cm-alert" id="bonusDialogErro" role="alert" hidden></div></div>`;
  $("bonusDialog").showModal();
}
function allPeople(d) {
  return [
    ...[
      ...(d.funcionariosEstofados || []),
      ...(d.funcionariosEstrutura || []),
    ].map((p) => ({
      ...p,
      aptoBonus: p.aptoBonus === true && num(p.salarioBruto) > 0,
      motivoBonus:
        p.motivoBonus ||
        (num(p.salarioBruto) > 0 ? "" : "Salário não informado"),
    })),
    ...(d.nomeSupervisor
      ? [
          {
            id: d.supervisorId,
            nome: d.nomeSupervisor,
            setor: "Supervisão",
            chave: "SUP:" + d.supervisorId,
            valorCalculadoFechado: d.valorCalculadoSupervisor,
            valorPagoFechado: d.valorPagoSupervisor,
            tetoBonus: d.tetoSupervisor,
            salarioBruto: d.salarioSupervisor,
            aptoBonus: d.salarioSupervisor > 0,
            motivoBonus: d.salarioSupervisor > 0 ? "" : "Salário não informado",
          },
        ]
      : []),
  ];
}
function peopleTable(d) {
  const people = allPeople(d);
  return people.length
    ? table(
        [
          "Pessoa / setor",
          "Salário bruto",
          "Metas",
          "Calculado",
          "Teto",
          "Bônus apurado",
          "Pagamento",
        ],
        people.map((p) => {
          const meta = resultadoMetasPessoa(p, S.data.metas, S.mes);
          const pagamento = situacaoPagamentoPessoa(p, S.data.pagamentos, S.mes, S.data.fechamento.fechado);
          const detalhePagamento = pagamento.pago != null ? `${money(pagamento.pago)} de ${money(pagamento.devido)}` : pagamento.texto;
          return `<tr><td>${person(p)}${p.aptoBonus ? "" : `<small class="bn-muted" style="display:block">${esc(p.motivoBonus || "Não recebe")}</small>`}</td><td class="bn-numeric">${num(p.salarioBruto) > 0 ? money(p.salarioBruto) : 'Não informado'}</td><td class="bn-metas-pessoa" title="${esc(meta.titulo || meta.detalhe)}">${badge(meta.texto, meta.classe)}${meta.titulo ? `<small>${esc(meta.detalhe)}</small>` : ""}</td><td class="bn-numeric">${money(p.valorCalculadoFechado)}</td><td class="bn-numeric">${money(p.tetoBonus)}</td><td class="bn-numeric"><strong>${money(p.valorPagoFechado)}</strong></td><td class="bn-pagamento-pessoa" title="${esc(detalhePagamento)}">${badge(pagamento.texto, pagamento.classe)}</td></tr>`;
        }),
      )
    : empty(
        "Nenhum participante neste mês",
        "Cadastre as pessoas e os setores com grupo de comissão nos parâmetros de Recursos Humanos.",
      );
}
// Apuração (dez/2026): os pedidos do mês com a matriz de complexidade e quanto vai para cada setor.
const GRUPOS = [
  { id: "estofados", nome: "Estofados", cx: "personalizacao", nota: "score", valor: "valorComissao", comissao: "comissao" },
  { id: "estrutura", nome: "Estrutura · pintura", cx: "pintura", nota: "scorePintura", valor: "valorComissaoPintura", comissao: "comissaoPintura" },
];
const pct = (v) => (v == null ? "—" : fmt(v) + "%");
const iniciais = (n) => esc(String(n || "?").split(" ").filter(Boolean).slice(0, 2).map((x) => x[0]).join(""));
const fotoCli = (e) =>
  e.clienteFoto
    ? `<img class="bn-cli-foto" src="${esc(e.clienteFoto)}" alt="" loading="lazy">`
    : `<span class="bn-cli-foto">${iniciais(e.cliente)}</span>`;
// Setores de cada grupo e quantas pessoas cada um tem (o dinheiro do grupo é dividido por pessoa).
function setoresDoGrupo(calc) {
  const r = {};
  for (const g of GRUPOS) {
    const lista = calc[g.id === "estofados" ? "funcionariosEstofados" : "funcionariosEstrutura"] || [];
    const m = new Map();
    lista.forEach((f) => {
      const k = f.setor || "Sem setor";
      const o = m.get(k) || { setor: k, pessoas: 0, calculado: 0, pago: 0 };
      o.pessoas++; o.calculado += num(f.valorCalculadoFechado); o.pago += num(f.valorPagoFechado);
      m.set(k, o);
    });
    r[g.id] = { total: lista.length, setores: [...m.values()] };
  }
  return r;
}
function notaCx(e, g) {
  const st = e.matriz?.setores?.[g.cx];
  if (st && st.status !== "completo") return null;
  return num(e[g.nota]);
}
function celulaGrupo(e, g) {
  const nota = notaCx(e, g), valor = num(e[g.valor]);
  return `<td class="bn-ev-g"><span class="bn-nota ${nota == null ? "pend" : nota >= 75 ? "alta" : nota >= 50 ? "media" : "baixa"}">${pct(nota)}</span><strong class="bn-ev-v">${money(valor)}</strong></td>`;
}
function eventoEscolhido(d) {
  const ev = d.previa.eventos || [];
  return ev.find((e, i) => (e.pedidoId || e.numero || String(i)) === S.evSel) || ev[0] || null;
}
function tabelaEventos(d) {
  const ev = d.previa.eventos || [];
  if (!ev.length) return empty("Nenhum pedido neste mês", "Entram os pedidos reservados com evento no mês.");
  const sel = eventoEscolhido(d);
  const linhas = ev.map((e, i) => {
    const k = e.pedidoId || e.numero || String(i), ativo = e === sel;
    const total = num(e.valorComissao) + num(e.valorComissaoPintura);
    return `<tr class="bn-ev ${ativo ? "aberto" : ""}" data-ev="${esc(k)}" tabindex="0" aria-selected="${ativo}"><td><span class="bn-ped">${esc(e.numero)}</span></td><td><div class="bn-cli">${fotoCli(e)}<div><strong>${esc(e.cliente)}</strong><small>${esc([e.data, e.local].filter(Boolean).join(" · "))}</small></div></div></td><td class="bn-numeric">${money(e.valorLocacao)}</td>${GRUPOS.map((g) => celulaGrupo(e, g)).join("")}<td class="bn-numeric"><strong>${money(total)}</strong></td></tr>`;
  });
  const soma = (c) => ev.reduce((t, e) => t + num(e[c]), 0);
  return `<div class="bn-scroll"><table class="bn-table bn-eventos bn-tab-ped"><thead><tr><th>Pedido</th><th>Cliente</th><th class="bn-numeric">Locação</th>${GRUPOS.map((g) => `<th>${esc(g.nome)}<small>nota · comissão</small></th>`).join("")}<th class="bn-numeric">Comissão</th></tr></thead><tbody>${linhas.join("")}</tbody><tfoot><tr><td colspan="2">${ev.length} ${ev.length === 1 ? "pedido" : "pedidos"}</td><td class="bn-numeric">${money(soma("valorLocacao"))}</td><td class="bn-ev-g"><strong>${money(soma("valorComissao"))}</strong></td><td class="bn-ev-g"><strong>${money(soma("valorComissaoPintura"))}</strong></td><td class="bn-numeric"><strong>${money(soma("valorComissao") + soma("valorComissaoPintura"))}</strong></td></tr></tfoot></table></div>`;
}
function tabelaSetores(calc, setGrupo) {
  const linhas = [];
  for (const g of GRUPOS) {
    const info = setGrupo[g.id];
    const ev = num(calc[g.id === "estofados" ? "eventosEstofados" : "eventosEstrutura"]);
    const os = num(calc[g.id === "estofados" ? "osEstofados" : "osEstrutura"]);
    if (!info.total) {
      linhas.push(`<tr><td><strong>${esc(g.nome)}</strong><small class="bn-muted" style="display:block">Nenhuma pessoa neste grupo</small></td><td>—</td><td class="bn-numeric">${money(ev)}</td><td class="bn-numeric">${money(os)}</td><td class="bn-numeric">${money(ev + os)}</td><td class="bn-numeric">—</td></tr>`);
      continue;
    }
    info.setores.forEach((s) => {
      const f = s.pessoas / info.total;
      linhas.push(`<tr><td><strong>${esc(s.setor)}</strong><small class="bn-muted" style="display:block">${esc(g.nome)}</small></td><td>${s.pessoas}</td><td class="bn-numeric">${money(ev * f)}</td><td class="bn-numeric">${money(os * f)}</td><td class="bn-numeric">${money(s.calculado)}</td><td class="bn-numeric"><strong>${money(s.pago)}</strong>${s.pago < s.calculado - 0.005 ? `<small class="bn-muted" style="display:block">limitado pelo teto</small>` : ""}</td></tr>`);
    });
  }
  if (calc.nomeSupervisor) linhas.push(`<tr><td><strong>Supervisão</strong><small class="bn-muted" style="display:block">${fmt(calc.percentualSupervisor)}% do que a equipe recebe</small></td><td>1</td><td class="bn-numeric">—</td><td class="bn-numeric">—</td><td class="bn-numeric">${money(calc.valorCalculadoSupervisor)}</td><td class="bn-numeric"><strong>${money(calc.valorPagoSupervisor)}</strong></td></tr>`);
  return `<div class="bn-scroll"><table class="bn-table"><thead><tr><th>Setor</th><th>Pessoas</th><th class="bn-numeric">Dos eventos</th><th class="bn-numeric">Das O.S.</th><th class="bn-numeric">Calculado</th><th class="bn-numeric">A receber</th></tr></thead><tbody>${linhas.join("")}</tbody></table></div>`;
}
// O pedido no mesmo formato que vai para o cliente (o documento do PDF/link), montado por pedido-documento.mjs.
const PDOC = new Map();
const LARGURA_DOC = 880;
function pedidoDocHtml(numero) {
  const x = PDOC.get(numero);
  if (!x) { carregarPedidoDoc(numero); return `<p class="bn-muted">Carregando o pedido…</p>`; }
  if (x.erro) return `<p class="bn-muted">Não foi possível abrir o pedido: ${esc(x.erro)}</p>`;
  return `<button type="button" class="bn-pdoc-folha" data-pdoc-abrir="${esc(numero)}" title="Abrir o pedido em tamanho real"><div class="bn-pdoc-papel">${x.doc.mod.pedidoPreviewHtml(x.doc.model, { decorador: x.doc.decorador, empresa: x.doc.empresa, layout: "final" })}</div></button><button type="button" class="cm-button cm-quiet bn-pdoc-btn" data-pdoc-abrir="${esc(numero)}">Abrir o pedido</button>`;
}
function ajustarPedidoDoc() {
  document.querySelectorAll(".bn-pdoc-folha").forEach((f) => {
    const papel = f.querySelector(".bn-pdoc-papel"); if (!papel) return;
    const z = Math.min(1, f.clientWidth / LARGURA_DOC);
    papel.style.width = LARGURA_DOC + "px"; papel.style.zoom = z;
  });
}
async function carregarPedidoDoc(numero) {
  if (PDOC.has(numero) || carregarPedidoDoc.vai?.[numero]) return;
  (carregarPedidoDoc.vai = carregarPedidoDoc.vai || {})[numero] = true;
  try {
    const sb = window.supabaseClient;
    let emp = "";
    try { emp = window.top.__CONTEXT?.empresa_id || ""; } catch (e) {}
    emp = emp || sessionStorage.getItem("empresa_id") || window.__CONTEXT?.empresa_id || "";
    const { data: p, error } = await sb.from("separacoes_pedidos").select("id").eq("empresa_id", emp).eq("numero_pedido", numero).limit(1).maybeSingle();
    if (error || !p) throw new Error(error?.message || "pedido não encontrado");
    const { montarDocumentoPedido } = await import("../../Comercial/Pedidos/pedido-documento.mjs?v=20261219-um-clique");
    PDOC.set(numero, { doc: await montarDocumentoPedido(sb, emp, p.id) });
  } catch (e) {
    PDOC.set(numero, { erro: e.message || String(e) });
  }
  const host = document.querySelector(`[data-pdoc="${CSS.escape(numero)}"]`);
  if (host) { host.innerHTML = pedidoDocHtml(numero); ajustarPedidoDoc(); }
}
function abrirPedidoDoc(numero) {
  const x = PDOC.get(numero); if (!x?.doc) return;
  x.doc.mod.abrirVisualizacaoPedido({ titulo: x.doc.titulo, model: x.doc.model, empresa: x.doc.empresa, decorador: x.doc.decorador });
}
window.addEventListener("resize", () => ajustarPedidoDoc());
function renderDistribuicao() {
  const d = S.data;
  const fechado = d.fechamento.fechado;
  const calc = fechado ? d.fechamento : d.previa.calculo;
  const setGrupo = setoresDoGrupo(calc);
  return `<section class="bn-liquidacao">
    <div class="cm-section-heading bn-distribuicao-heading"><div class="bn-distribuicao-controls">${fechado ? '' : action("Revisar fechamento", "data-review-close", !S.ctx.podeEditar || S.mes > S.ctx.mesAtual)}</div></div>
    <div class="bn-liquidacao-grid"><aside class="bn-card bn-fechamentos-lateral" aria-label="Histórico de fechamentos">${historicoFechamentos()}</aside><div class="bn-liquidacao-tabelas">
      <section class="bn-card bn-liquidacao-secao"><h3>Quanto vai para cada setor</h3>${tabelaSetores(calc, setGrupo)}</section>
      <section class="bn-card bn-liquidacao-secao"><h3>Por pessoa</h3>${peopleTable(calc)}</section>
    </div></div>
  </section>`;
}
// Aba Ordens de serviço da Apuração (dez/2026): mesma forma da de Pedidos; à direita, a foto do dano e o que foi feito.
const OSDB = { carregado: false, vai: false, mapa: new Map(), erro: "" };
const ACAO_OS = { criada: "O.S. aberta", encaminhar: "Passou para outro setor", concluida: "Serviço concluído", reprovada: "Reprovada na qualidade", aprovada: "Aprovada na qualidade", liberada: "Liberada" };
function osEscolhida(os) { return os.find((o) => String(o.os) === S.osSel) || os[0] || null; }
function tabelaOS(os) {
  if (!os.length) return empty("Nenhuma O.S. concluída no período", "Entram as ordens de serviço concluídas no mês selecionado.");
  const sel = osEscolhida(os);
  const linhas = os.map((o) => {
    const ativo = o === sel, x = OSDB.mapa.get(String(o.os));
    const foto = x?.foto_dano || x?.foto_url || "";
    return `<tr class="bn-ev ${ativo ? "aberto" : ""}" data-osn="${esc(o.os)}" tabindex="0" aria-selected="${ativo}"><td><span class="bn-ped">${esc(o.os)}</span></td><td><div class="bn-cli">${foto ? `<img class="bn-cli-foto bn-os-foto" src="${esc(foto)}" alt="" loading="lazy">` : `<span class="bn-cli-foto bn-os-foto"></span>`}<div><strong>${esc(o.item)}</strong><small>${esc([o.data, o.pedido ? "Pedido " + o.pedido : ""].filter(Boolean).join(" · "))}</small></div></div></td><td>${esc(o.setor)}</td><td class="bn-numeric">${fmt(o.qtd)}</td><td class="bn-numeric">${money(o.reposicao)}</td><td class="bn-numeric">${fmt(o.comissao)}%</td><td class="bn-numeric"><strong>${money(o.total)}</strong></td></tr>`;
  });
  const soma = (c) => os.reduce((t, o) => t + num(o[c]), 0);
  return `<div class="bn-scroll bn-sem-rolagem"><table class="bn-table bn-eventos bn-tab-os"><colgroup><col style="width:9%"><col style="width:33%"><col style="width:14%"><col style="width:8%"><col style="width:14%"><col style="width:10%"><col style="width:12%"></colgroup><thead><tr><th>O.S.</th><th>Item</th><th>Setor</th><th class="bn-numeric">Qtd.</th><th class="bn-numeric">Reposição</th><th class="bn-numeric">Comissão</th><th class="bn-numeric">Bônus</th></tr></thead><tbody>${linhas.join("")}</tbody><tfoot><tr><td colspan="3">${os.length} ${os.length === 1 ? "ordem" : "ordens"}</td><td class="bn-numeric">${fmt(soma("qtd"))}</td><td class="bn-numeric">${money(soma("reposicao"))}</td><td></td><td class="bn-numeric"><strong>${money(soma("total"))}</strong></td></tr></tfoot></table></div>`;
}
async function carregarOSDB() {
  if (OSDB.carregado || OSDB.vai) return;
  OSDB.vai = true;
  try {
    let emp = "";
    try { emp = window.top.__CONTEXT?.empresa_id || ""; } catch (e) {}
    emp = emp || sessionStorage.getItem("empresa_id") || window.__CONTEXT?.empresa_id || "";
    const { data, error } = await window.supabaseClient.rpc("acervo_ordens", { p_empresa: emp });
    if (error) throw error;
    (data || []).forEach((o) => OSDB.mapa.set(String(o.numero), o));
    OSDB.emp = emp;
  } catch (e) { OSDB.erro = e.message || String(e); }
  OSDB.carregado = true; OSDB.vai = false;
  if (S.tab === "apuracao" && S.apuAba === "os") render();
}
function fotoPessoaOS(x) {
  if (/^https?:/.test(x.solicitante_foto || "")) return x.solicitante_foto;
  if (!x.solicitante_usuario || !OSDB.emp) return "";
  return window.supabaseClient.storage.from("avatares").getPublicUrl(OSDB.emp + "/" + x.solicitante_usuario + ".jpg").data?.publicUrl || "";
}
function osDetalheHtml(o) {
  if (!OSDB.carregado) { carregarOSDB(); return `<p class="bn-muted">Carregando a ordem de serviço…</p>`; }
  const x = OSDB.mapa.get(String(o.os));
  if (!x) return `<p class="bn-muted">${OSDB.erro ? "Não foi possível abrir a O.S.: " + esc(OSDB.erro) : "Detalhes desta O.S. não encontrados."}</p>`;
  const fotos = [...new Set([...(x.fotos_dano || []), x.foto_dano].filter(Boolean))];
  const nomeItem = String(x.item || o.item || "").replace(/\s*\((?:L|A|P)\).*$/, "");
  const dt = (v) => (v ? new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
  const hist = (Array.isArray(x.historico) ? x.historico : []).slice().sort((a, b) => String(a.em || "").localeCompare(String(b.em || "")));
  const fotoP = fotoPessoaOS(x);
  return `<div class="bn-osd">
    <div class="bn-osd-fotos">${fotos.length ? fotos.map((f, i) => `<button type="button" class="bn-osd-foto ${i === 0 ? "grande" : ""}" data-osfoto="${esc(f)}"><img src="${esc(f)}" alt="Foto do dano" loading="lazy"></button>`).join("") : `<div class="bn-osd-semfoto">Sem foto do dano</div>`}</div>
    <div class="bn-osd-item">${x.foto_url ? `<img src="${esc(x.foto_url)}" alt="">` : ""}<div><strong>${esc(nomeItem)}</strong><small>${esc(fmt(x.quantidade || o.qtd))} un.${x.pedido ? " · Pedido " + esc(x.pedido) : ""}${x.onde ? " · " + esc(x.onde) : ""}</small></div></div>
    ${x.motivo ? `<div class="bn-osd-bloco"><h4>Dano</h4><p>${esc(x.motivo)}</p></div>` : ""}
    <dl class="bn-pdoc-info bn-osd-info"><div><dt>Setores</dt><dd>${esc((x.fluxo || [x.setor]).filter(Boolean).join(" → "))}</dd></div><div><dt>Aberta em</dt><dd>${esc(dt(x.data).slice(0, 10))}</dd></div><div><dt>Concluída em</dt><dd>${esc(x.data_conclusao ? String(x.data_conclusao).slice(0, 10).split("-").reverse().join("/") : "—")}</dd></div><div><dt>Comissão</dt><dd>${money(o.total)}</dd></div></dl>
    <div class="bn-osd-bloco"><h4>Quem enviou</h4><div class="bn-cli">${fotoP ? `<img class="bn-cli-foto" src="${esc(fotoP)}" alt="">` : `<span class="bn-cli-foto">${iniciais(x.solicitante)}</span>`}<div><strong>${esc(x.solicitante || "—")}</strong>${x.responsavel ? `<small>Responsável: ${esc(x.responsavel)}</small>` : ""}</div></div></div>
    <div class="bn-osd-bloco"><h4>O que foi feito</h4>${hist.length ? `<ol class="bn-osd-linha">${hist.map((h) => `<li><span class="bn-osd-quando">${esc(dt(h.em))}</span><strong>${esc(ACAO_OS[h.acao] || h.acao || "")}${h.setor ? " · " + esc(h.setor) : ""}</strong>${h.motivo ? `<p>${esc(h.motivo)}</p>` : ""}${h.nome || h.por ? `<small>${esc(h.nome || h.por)}</small>` : ""}</li>`).join("")}</ol>` : `<p class="bn-muted">Sem registros.</p>`}</div>
  </div>`;
}
function verFotoOS(url) {
  const fotos = [...document.querySelectorAll("[data-osfoto]")].map((b) => b.dataset.osfoto);
  let i = Math.max(0, fotos.indexOf(url));
  const dlg = document.createElement("dialog"); dlg.className = "bn-osd-visor";
  const pintar = () => { dlg.innerHTML = `<button type="button" class="bn-osd-x" aria-label="Fechar">×</button>${fotos.length > 1 ? `<button type="button" class="bn-osd-seta e" aria-label="Anterior">‹</button><button type="button" class="bn-osd-seta d" aria-label="Próxima">›</button>` : ""}<img src="${esc(fotos[i])}" alt="Foto do dano">`; };
  pintar();
  dlg.addEventListener("click", (e) => { if (e.target.closest(".bn-osd-x") || e.target === dlg) dlg.close(); else if (e.target.closest(".e")) { i = (i - 1 + fotos.length) % fotos.length; pintar(); } else if (e.target.closest(".d")) { i = (i + 1) % fotos.length; pintar(); } });
  dlg.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") { i = (i - 1 + fotos.length) % fotos.length; pintar(); } if (e.key === "ArrowRight") { i = (i + 1) % fotos.length; pintar(); } });
  dlg.addEventListener("close", () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}
function renderApuracao() {
  const d = S.data;
  const fechado = d.fechamento.fechado;
  const calc = fechado ? d.fechamento : d.previa.calculo;
  $("bonusStatus").innerHTML = badge(
    fechado ? "Fechado" : "Em apuração",
    fechado ? "success" : "neutral",
  );
  const setGrupo = setoresDoGrupo(calc);
  const os = d.previa.ordens || [];
  const sel = eventoEscolhido(d);
  const aba = S.apuAba === "os" ? "os" : "pedidos";
  const tabOS = tabelaOS(os);
  const osSel = osEscolhida(os);
  return (
    `<div class="cm-summary">${stat(fechado ? "Bônus fechado" : "Prévia de bônus", money(calc.totalGeral), "Manutenção e supervisão")}${stat("Pedidos do mês", (d.previa.eventos || []).length, "Com evento no mês")}${stat("Comissão dos eventos", money(num(calc.eventosEstofados) + num(calc.eventosEstrutura)), "Locação × complexidade × comissão")}${stat("Comissão das O.S.", money(num(calc.osEstofados) + num(calc.osEstrutura)), "Reposição × quantidade × comissão")}</div>
  <div class="bn-apu-grade">
  <section class="bn-card"><nav class="bn-apu-abas el-tabs" role="tablist" aria-label="Pedidos e ordens de serviço"><button type="button" role="tab" data-apu-aba="pedidos" aria-selected="${aba === "pedidos"}">Pedidos <span class="bn-apu-n">${(d.previa.eventos || []).length}</span></button><button type="button" role="tab" data-apu-aba="os" aria-selected="${aba === "os"}">Ordens de serviço <span class="bn-apu-n">${os.length}</span></button></nav>${aba === "os" ? tabOS : tabelaEventos(d)}</section>
  ${aba === "os" ? `<section class="bn-card bn-apu-det">${osSel ? `<div data-osdet="${esc(osSel.os)}">${osDetalheHtml(osSel)}</div>` : `<p class="bn-muted">Escolha uma O.S. na lista.</p>`}</section>` : `<section class="bn-card bn-apu-det">${sel ? "" : `<p class="bn-muted">Escolha um pedido na lista.</p>`}${sel ? `<div class="bn-pdoc" data-pdoc="${esc(sel.numero)}">${pedidoDocHtml(sel.numero)}</div>` : ""}</section>`}
  </div>`
  );
}

function field(label, name, value, small = "", max = 100) {
  return `<label>${esc(label)}<input type="number" name="${esc(name)}" value="${esc(value ?? 0)}" min="0" max="${max}" step="0.01" required ${!S.ctx.podeEditar ? "disabled" : ""}>${small ? `<small>${esc(small)}</small>` : ""}</label>`;
}
function historicoFechamentos() {
  // Todos os meses do ano até o mês atual (e o escolhido), cada um dizendo se já foi fechado ou ainda está aberto.
  const ano = S.mes.slice(0, 4);
  const fechados = new Map((S.data.pagamentos.meses || []).filter((m) => m.mes.startsWith(ano)).map((m) => [m.mes, m]));
  const atual = S.ctx?.mesAtual || S.mes;
  const ate = ano < atual.slice(0, 4) ? ano + "-12" : ano > atual.slice(0, 4) ? S.mes : atual;
  // Começa no primeiro mês já fechado (antes disso o sistema ainda não fechava bônus); sem nenhum, só o mês escolhido.
  const meses = new Set([...fechados.keys(), S.mes]);
  const inicio = [...fechados.keys()].sort()[0];
  if (inicio) for (let m = 1; m <= 12; m++) { const k = ano + "-" + String(m).padStart(2, "0"); if (k >= inicio && k <= ate) meses.add(k); }
  const lista = [...meses].sort((x, y) => y.localeCompare(x));
  return `<h3>Fechamentos <span>${esc(ano)}</span></h3><div class="bn-fechamentos-lista">${lista.map((mes) => {
    const f = fechados.get(mes);
    const sub = f ? "Fechado em " + esc(f.dataFechamento) : mes === atual ? "Mês atual, ainda em apuração" : "Ainda não foi fechado";
    return `<button class="bn-fechamento-item ${f ? "is-fechado" : "is-aberto"}" type="button" data-open-month="${esc(mes)}" aria-pressed="${mes === S.mes}"><span><strong>${esc(monthName(mes))}</strong><small>${sub}</small></span><span class="bn-fechamento-selo">${f ? "Fechado" : "Em aberto"}</span></button>`;
  }).join("")}</div>`;
}
function paymentRows() {
  return S.data.pagamentos.pessoas
    .filter((p) => p.valores[S.mes])
    .map((p) => ({ ...p, ...p.valores[S.mes] }));
}
function renderPagamentos() {
  const rows = paymentRows();
  const devido = rows.reduce((t, p) => t + num(p.devido), 0),
    pago = rows.reduce((t, p) => t + num(p.pago), 0);
  return `<div class="cm-summary">${stat("Bônus devido", money(devido), "Conforme fechamento do mês")}${stat("Pagamento registrado", money(pago), "Valor informado na conferência")}${stat("Saldo a pagar", money(rows.reduce((t, p) => t + Math.max(0, num(p.devido) - num(p.pago)), 0)), "Diferenças positivas por pessoa")}${stat("Pessoas", rows.length, "Participantes do fechamento")}</div><div class="bn-note">Informe o total já pago por pessoa. Salvar atualiza esse total; não soma uma nova parcela e não realiza uma transferência bancária.</div><section class="bn-card"><div class="cm-section-heading"><div><h2>Conferência de pagamentos</h2><p>${esc(monthName(S.mes))} · Valores do fechamento preservados.</p></div>${action("Revisar pagamentos", "data-review-payments", !S.ctx.podeEditar || !rows.length)}</div>${
    rows.length
      ? table(
          [
            "Pessoa / setor",
            "Bônus devido",
            "Total pago (R$)",
            "Situação",
            "Última atualização",
          ],
          rows.map(
            (p, i) =>
              `<tr><td>${person(p)}</td><td class="bn-numeric">${money(p.devido)}</td><td><input aria-label="Total pago a ${esc(p.nome)}" data-payment="${i}" type="number" min="0" step="0.01" value="${p.pago === null ? "" : esc(p.pago)}" ${!S.ctx.podeEditar ? "disabled" : ""}></td><td>${badge(p.pago === null ? "Sem registro" : num(p.pago) > num(p.devido) ? "Acima do devido" : num(p.pago) >= num(p.devido) ? "Quitado" : "Parcial", num(p.pago) >= num(p.devido) ? "success" : "warning")}</td><td>${esc(p.atualizadoEm || "—")}</td></tr>`,
          ),
        )
      : empty(
          "Este mês ainda não tem pagamentos para conferir",
          "Primeiro revise e grave o fechamento de manutenção e supervisão.",
        )
  }</section>`;
}
const paineisPremios = () => S.data.historicoPremios || [S.data.premios];
const itensPremios = () => paineisPremios().flatMap((p) => (p.meses || []).flatMap((m) => (m.pessoas || []).flatMap((p) => (p.itens || []).map((i) => ({ ...i, mes: i.mes || m.mes })))));
const fotoPresente = (item) => [item?.fotoId, item?.fotoEntregaId].find((f) => /^https?:\/\//i.test(f || '')) || '';
const dataPremio = (d) => d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—';
function imagemPresente(item) {
  const foto = fotoPresente(item);
  if (!foto) return ilustracaoPremio(item?.descricao || '');
  return `<span class="bn-presente-foto-wrap">${ilustracaoPremio('')}<img class="bn-presente-foto" src="${esc(foto)}" alt="${esc(item.descricao)}" loading="lazy"></span>`;
}
function mesRegistroPremio(item) {
  const meses = paineisPremios().flatMap((p) => p.meses || []);
  return item?.mes ? meses.find((m) => m.mes === item.mes && m.fechado) : meses.filter((m) => m.fechado && m.mes <= S.mes).sort((a, b) => b.mes.localeCompare(a.mes))[0];
}
function renderPremios() {
  const calc = S.data.fechamento.fechado ? S.data.fechamento : S.data.previa.calculo;
  const pessoas = funcionariosPremiacao(S.data.metas, calc, paineisPremios(), S.data.pagamentos);
  const selecionado = pessoas.find((p) => p.chave === S.premioPessoa) || pessoas[0];
  S.premioPessoa = selecionado?.chave || '';
  const extrato = extratoPremiacao(paineisPremios(), S.premioPessoa, S.mes);
  const presente = extrato.presentes.find((p) => p.id === S.premioItem) || extrato.presentes[0];
  S.premioItem = presente?.id || '';
  const m = mesRegistroPremio();
  const podeComprar = S.ctx.podeEditar && m?.pessoas?.some((p) => p.chave === S.premioPessoa);
  const busca = normalizarPremio(S.premioBusca);
  const movimentos = extrato.linhas.map((l) => `<tr>
    <td>${l.data ? dataPremio(l.data) : esc(l.mes.split('-').reverse().join('/'))}</td>
    <td>${esc(l.descricao)}${l.tipo === 'entrada' ? `<small>${esc(monthName(l.mes))}</small>` : ''}</td>
    <td class="bn-numeric bn-extrato-entrada">${l.tipo === 'entrada' ? '+ ' + money(l.valor) : '—'}</td>
    <td class="bn-numeric bn-extrato-saida">${l.tipo === 'saida' ? '− ' + money(l.valor) : '—'}</td>
    <td class="bn-numeric"><strong>${money(l.saldo)}</strong></td>
  </tr>`).join('');
  return `<section class="bn-premios">
    <div class="cm-section-heading bn-premios-top"><h2>Premiações</h2><div class="bn-premios-controls"></div></div>
    <div class="bn-premios-grid">
      <aside class="bn-card bn-premios-pessoas"><h3>Funcionários <span>${pessoas.length}</span></h3>
        <input id="bonusBuscaPremio" class="cm-input" type="search" placeholder="Buscar funcionário" aria-label="Buscar funcionário" value="${esc(S.premioBusca || '')}">
        <div class="bn-premios-lista">${pessoas.map((p) => `<button type="button" class="bn-premio-pessoa" data-premio-pessoa="${esc(p.chave)}" data-nome="${esc(normalizarPremio(p.nome))}" aria-pressed="${p.chave === S.premioPessoa}" ${busca && !normalizarPremio(p.nome).includes(busca) ? 'hidden' : ''}>${person(p)}${p.ativo === false ? '<small>Inativo</small>' : ''}</button>`).join('') || '<p class="bn-premio-vazio">Nenhum funcionário cadastrado.</p>'}</div>
      </aside>
      <section class="bn-card bn-premios-extrato"><div class="bn-premios-heading"><div><h3>Extrato</h3><p>${esc(selecionado?.nome || 'Selecione um funcionário')}</p></div>${action('Registrar compra', 'data-new-prize', !podeComprar)}</div>
        <div class="bn-extrato-resumo"><div><span>Entradas</span><strong class="bn-extrato-entrada">${money(extrato.entradas)}</strong></div><div><span>Saídas</span><strong>${money(extrato.saidas)}</strong></div><div><span>Saldo disponível</span><strong>${money(extrato.saldo)}</strong></div></div>
        ${S.data.historicoPremiosIncompleto ? '<p class="bn-premio-vazio" role="status">Parte do histórico não pôde ser carregada. Use Atualizar para tentar novamente.</p>' : ''}
        ${movimentos ? `<div class="bn-scroll"><table class="bn-table bn-extrato-table"><thead><tr><th>Data / período</th><th>Movimentação</th><th>Entrada</th><th>Saída</th><th>Saldo</th></tr></thead><tbody>${movimentos}</tbody></table></div>` : '<p class="bn-premio-vazio">Nenhuma movimentação de premiação até este mês.</p>'}
      </section>
      <section class="bn-card bn-premios-presentes"><h3>Presentes <span>${extrato.presentes.length}</span></h3>
        ${presente ? `<div class="bn-presente-preview"><button type="button" class="bn-presente-imagem" data-premio-imagem="${esc(presente.id)}" aria-label="Ampliar prévia de ${esc(presente.descricao)}">${imagemPresente(presente)}</button>
          <small class="bn-presente-legenda">${fotoPresente(presente) ? 'Foto do presente' : normalizarPremio(presente.descricao).includes('demonstracao') ? 'Ilustração de demonstração' : 'Sem foto cadastrada'}</small>
          <h4>${esc(presente.descricao)}</h4><div class="bn-presente-valor"><strong>${money(presente.valor)}</strong><span>${dataPremio(presente.dataCompra)}</span></div>
          ${presente.link && /^https?:\/\//i.test(presente.link) ? `<a class="cm-link" href="${esc(presente.link)}" target="_blank" rel="noopener noreferrer">Ver referência</a>` : ''}
          ${S.ctx.podeEditar ? `<div class="bn-presente-acoes"><button type="button" class="cm-button cm-quiet" data-edit-prize="${esc(presente.id)}">Editar</button><button type="button" class="cm-button cm-quiet" data-delete-prize="${esc(presente.id)}">Excluir</button></div>` : ''}
        </div><div class="bn-presentes-lista">${extrato.presentes.map((p) => `<button type="button" class="bn-presente-item" data-premio-preview="${esc(p.id)}" aria-pressed="${p.id === presente.id}"><span class="bn-presente-miniatura">${imagemPresente(p)}</span><span><strong>${esc(p.descricao)}</strong><small>${money(p.valor)} · ${dataPremio(p.dataCompra)}</small></span></button>`).join('')}</div>` : '<p class="bn-premio-vazio">Os presentes desta pessoa aparecerão aqui com uma prévia da imagem.</p>'}
      </section>
    </div>
  </section>`;
}
function restaurarBarraBonus() {
  const barra = document.querySelector("#bonusApp .bn-toolbar");
  const periodo = document.querySelector("#bonusApp .bn-period");
  periodo.append($("bonusStatus"));
  barra.append(periodo, $("bonusExportar"));
  barra.hidden = false;
  return barra;
}
function render() {
  const barra = restaurarBarraBonus();
  document
    .querySelectorAll("[data-btab]")
    .forEach((b) =>
      b.dataset.btab === S.tab
        ? b.setAttribute("aria-current", "page")
        : b.removeAttribute("aria-current"),
    );
  $("bonusConteudo").innerHTML = {
    apuracao: renderApuracao,
    distribuicao: renderDistribuicao,
    pagamentos: renderPagamentos,
    premios: renderPremios,
  }[S.tab]();
  $("bonusStatus").innerHTML = badge(
    S.data.fechamento.fechado ? "Fechado" : "Em apuração",
    S.data.fechamento.fechado ? "success" : "neutral",
  );
  $("bonusExportar").disabled = false;
  // Apuração: sem Exportar CSV; as áreas sobem para a linha do mês (mês fica à direita)
  barra.querySelector(".bn-subnav")?.remove();
  $("bonusExportar").hidden = true;
  const sub = $("bonusConteudo").querySelector(":scope > .bn-subnav");
  if (sub) barra.prepend(sub);
  // Apuração: os números do mês ficam na linha do mês de referência
  barra.querySelector(".cm-summary")?.remove();
  const resumo = S.tab === "apuracao" && $("bonusConteudo").querySelector(":scope > .cm-summary");
  if (resumo) { resumo.classList.add("bn-resumo-linha"); barra.prepend(resumo); }
  const controles = $("bonusConteudo").querySelector(".bn-distribuicao-controls");
  if (controles) {
    controles.prepend($("bonusStatus"));
    controles.parentElement.hidden = S.data.fechamento.fechado;
    barra.hidden = true;
  }
  const controlesPremios = $('bonusConteudo').querySelector('.bn-premios-controls');
  $('bonusStatus').hidden = S.tab === 'premios';
  if (controlesPremios) {
    controlesPremios.append(barra.querySelector('.bn-period'));
    barra.hidden = true;
    const busca = $('bonusBuscaPremio');
    busca.oninput = () => {
      S.premioBusca = busca.value;
      const termo = normalizarPremio(busca.value);
      document.querySelectorAll('[data-premio-pessoa]').forEach((b) => { b.hidden = !b.dataset.nome.includes(termo); });
    };
    const lista = document.querySelector('.bn-premios-lista');
    lista.scrollTop = S.premioScroll || 0;
    lista.onscroll = () => { S.premioScroll = lista.scrollTop; };
  }
  ajustarPedidoDoc();
}
async function carregarMetasBonus() {
  try {
    const ctx = await window.aguardarContexto?.();
    const empresa = ctx?.empresa_id || window.__CONTEXT?.empresa_id || sessionStorage.getItem('empresa_id');
    if (!empresa) return null;
    const { data, error } = await window.supabaseClient.rpc('metas_contexto', { p_empresa: empresa });
    return error || !Array.isArray(data?.metas) ? null : data;
  } catch (_) { return null; }
}
async function load() {
  restaurarBarraBonus();
  const seq = ++S.sequence;
  S.busy = true;
  $("bonusApp").setAttribute("aria-busy", "true");
  $("bonusAviso").hidden = true;
  $("bonusExportar").disabled = true;
  $("bonusConteudo").innerHTML =
    '<div class="cm-loading"><span class="cm-spinner"></span>Reunindo os resultados do mês…</div>';
  try {
    const ctx = await call("centralBonusContexto");
    if (seq !== S.sequence) return;
    S.ctx = ctx;
    if (!S.mes) {
      S.mes = ctx.mesAtual;
      $("bonusMes").value = S.mes;
    }
    const mes = S.mes;
    const [
      previa,
      fechamento,
      pagamentos,
      premios,
      metas,
    ] = await Promise.all([
      call("centralBonusPrevia", mes),
      call("fechamentoCentralObter", mes),
      call("pagamentosBonusCentralObter", mes.slice(0, 4)),
      call("premiacoesObter", mes.slice(0, 4)),
      carregarMetasBonus(),
    ]);
    if (seq !== S.sequence) return;
    const historicoPremios = [premios];
    let historicoPremiosIncompleto = false;
    const anosAnteriores = (premios.anosDisponiveis || []).filter((a) => String(a) < mes.slice(0, 4));
    if (S.tab === 'premios' && anosAnteriores.length) {
      const resultados = await Promise.allSettled(anosAnteriores.map((a) => call('premiacoesObter', String(a))));
      for (const r of resultados) {
        if (r.status === 'fulfilled') historicoPremios.push(r.value);
        else historicoPremiosIncompleto = true;
      }
    }
    if (seq !== S.sequence) return;
    S.data = {
      previa,
      fechamento,
      pagamentos,
      premios,
      metas,
      historicoPremios,
      historicoPremiosIncompleto,
      historicoPremiosPronto: S.tab === 'premios' || !anosAnteriores.length,
    };
    render();
    $("bonusAtualizado").textContent =
      "Atualizado às " +
      new Date().toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      });
  } catch (e) {
    if (seq === S.sequence) {
      S.data = null;
      $("bonusConteudo").innerHTML = empty(
        "Não foi possível reunir os dados",
        "Use Atualizar para tentar novamente.",
      );
      fail(e);
    }
  } finally {
    if (seq === S.sequence) {
      S.busy = false;
      $("bonusApp").setAttribute("aria-busy", "false");
    }
  }
}
async function mutate(button, fn) {
  if (S.busy || !S.ctx.podeEditar) return;
  S.busy = true;
  S.saving = true;
  $("bonusApp").setAttribute("aria-busy", "true");
  $("bonusMes").disabled = true;
  button.disabled = true;
  $("bonusDialogErro").hidden = true;
  try {
    await fn();
    $("bonusDialog").close();
    await load();
    toast("Registro salvo.");
  } catch (e) {
    $("bonusDialogErro").textContent = e.message;
    $("bonusDialogErro").hidden = false;
  } finally {
    S.busy = false;
    S.saving = false;
    $("bonusMes").disabled = false;
    $("bonusApp").setAttribute("aria-busy", "false");
    button.disabled = false;
  }
}
function reviewClose() {
  if (!S.ctx.podeEditar || S.data.fechamento.fechado || S.mes > S.ctx.mesAtual)
    return;
  const d = S.data.previa.calculo;
  dialog(
    "Revisar fechamento",
    `<p>Você vai fechar <strong>${esc(monthName(S.mes))}</strong> para manutenção e supervisão. O servidor confere novamente os resultados ao confirmar. Se a distribuição mudar, será necessário atualizar a prévia. Este registro é definitivo e não representa pagamento.</p>${S.mes === S.ctx.mesAtual ? '<div class="bn-note">Este mês ainda está em andamento. Registros posteriores não serão incluídos neste fechamento.</div>' : ""}<div class="bn-totals"><div><span>Prévia total</span><strong>${money(d.totalGeral)}</strong></div><div><span>Participantes</span><strong>${allPeople(d).length}</strong></div></div><p>Confira os critérios, o RH, os salários e as fontes na apuração antes de prosseguir.</p><label><input type="checkbox" id="bonusConfirmarFechamento"> Conferi os valores e quero fechar este mês.</label><div class="bn-form-foot">${action("Confirmar fechamento", 'id="bonusFechar"', true)}</div>`,
  );
  $("bonusConfirmarFechamento").onchange = (e) =>
    ($("bonusFechar").disabled = !e.target.checked);
  $("bonusFechar").onclick = (e) =>
    mutate(e.currentTarget, () =>
      call("fechamentoCentralSalvar", S.mes, S.data.previa.assinatura),
    );
}
function reviewPayments() {
  const rows = paymentRows(),
    changes = [];
  for (const el of document.querySelectorAll("[data-payment]")) {
    if (!el.checkValidity()) {
      el.reportValidity();
      return;
    }
    const p = rows[Number(el.dataset.payment)],
      v = el.value === "" ? null : Number(el.value);
    if (v !== p.pago)
      changes.push({
        mes: S.mes,
        chave: p.chave,
        valorPago: v,
        nome: p.nome,
        devido: p.devido,
      });
  }
  if (!changes.length) {
    toast("Nenhum valor alterado.");
    return;
  }
  dialog(
    "Revisar pagamentos",
    `<p>Os totais informados abaixo substituirão o registro anterior de ${esc(monthName(S.mes))}. Campo vazio remove o registro de pagamento.</p>${table(
      ["Pessoa", "Total informado", "Conferência"],
      changes.map(
        (p) =>
          `<tr><td>${esc(p.nome)}</td><td>${p.valorPago === null ? "Remover registro" : money(p.valorPago)}</td><td>${num(p.valorPago) > num(p.devido) ? badge("Acima do devido", "warning") : "—"}</td></tr>`,
      ),
    )}<div class="bn-form-foot">${action("Confirmar registros", 'id="bonusSalvarPagamentos"')}</div>`,
  );
  $("bonusSalvarPagamentos").onclick = (e) =>
    mutate(e.currentTarget, () =>
      call(
        "pagamentosBonusCentralSalvar",
        changes.map(({ mes, chave, valorPago }) => ({ mes, chave, valorPago })),
        "",
        S.mes.slice(0, 4),
      ),
    );
}
function photoLinks(x) {
  return [
    [x.fotoId, "Foto da compra"],
    [x.fotoEntregaId, "Foto da entrega"],
  ]
    .filter(([url]) => /^https?:\/\//i.test(url || ""))
    .map(
      ([url, label]) =>
        `<p><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a></p>`,
    )
    .join("");
}
function prizesPerson(i) {
  const m = S.data.premios.meses.find((m) => m.mes === S.mes),
    p = m.pessoas[i];
  const items = p.itens
    .map(
      (x) =>
        `<div><strong>${esc(x.descricao)}</strong><small>${money(x.valor)} · ${esc(x.dataCompra)}${x.link && /^https?:\/\//i.test(x.link) ? ` · <a href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">Ver referência</a>` : ""}</small>${photoLinks(x)}${S.ctx.podeEditar ? `<div class="bn-actions" style="margin-top:12px"><button class="cm-button cm-quiet" type="button" data-edit-prize="${esc(x.id)}">Editar</button><button class="cm-button cm-quiet" type="button" data-delete-prize="${esc(x.id)}">Excluir</button></div>` : ""}</div>`,
    )
    .join("");
  dialog(
    "Compras de " + p.nome,
    `<p>Saldo disponível: <strong>${money(p.saldo)}</strong>.</p>${p.itens.length ? `<div class="bn-detail-list">${items}</div>` : empty("Sem compras registradas", "O saldo continua disponível para premiação.")}`,
  );
}
function prizeForm(item) {
  const m = mesRegistroPremio(item);
  if (!m?.fechado || !S.ctx.podeEditar) return;
  dialog(
    item ? "Editar compra" : "Registrar compra",
    `<p>Crédito de ${esc(monthName(m.mes))}</p><form id="bonusCompra"><div class="bn-form-grid"><label class="bn-wide">Pessoa<select name="chave" required>${m.pessoas.map((p) => `<option value="${esc(p.chave)}" ${(item?.chave || S.premioPessoa) === p.chave ? "selected" : ""}>${esc(p.nome)} · saldo ${money(p.saldo)}</option>`).join("")}</select></label><label class="bn-wide">Descrição<input name="descricao" maxlength="300" value="${esc(item?.descricao || "")}" required></label><label>Valor (R$)<input name="valor" type="number" min="0" step="0.01" value="${item?.valor ?? ""}" required></label><label>Data da compra<input name="dataCompra" type="date" value="${esc(item?.dataCompra || new Date().toISOString().slice(0, 10))}" required></label><label class="bn-wide">Link da compra (opcional)<input name="link" type="url" value="${esc(item?.link || "")}"></label><label>Foto da compra (opcional)<input name="foto" type="file" accept="image/jpeg,image/png,image/webp"></label><label>Foto da entrega (opcional)<input name="fotoEntrega" type="file" accept="image/jpeg,image/png,image/webp"></label></div><div class="bn-form-foot">${action("Salvar compra", 'id="bonusSalvarCompra"')}</div></form>`,
  );
  $("bonusSalvarCompra").onclick = async (e) => {
    const form = $("bonusCompra");
    if (!form.reportValidity()) return;
    const f = new FormData(form),
      pe = m.pessoas.find((p) => p.chave === f.get("chave"));
    // A compra não pode passar do saldo do bônus sem a pessoa perceber (antes ficava saldo negativo sem aviso).
    const ext = extratoPremiacao(paineisPremios(), pe.chave, "9999-12"), valorNovo = Number(f.get("valor")) || 0;
    const disponivel = Math.round(((ext?.saldo || 0) + (item && item.chave === pe.chave ? Number(item.valor) || 0 : 0)) * 100) / 100;
    const botao = e.currentTarget;
    if (valorNovo > disponivel) {
      const msg = `O saldo de ${pe.nome} é ${money(disponivel)} e esta compra é de ${money(valorNovo)}. O saldo vai ficar negativo em ${money(valorNovo - disponivel)}. Registrar mesmo assim?`;
      const ok = window.confirmarGlobal ? await window.confirmarGlobal(msg, "Compra maior que o saldo") : confirm(msg);
      if (!ok) return;
    }
    mutate(botao, async () => {
      const photo = async (key) => {
        const file = f.get(key);
        if (!file?.size) return null;
        if (file.size > 10 * 1024 * 1024) throw Error("A foto passa de 10 MB.");
        return {
          mimeType: file.type,
          base64: await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = reject;
            r.readAsDataURL(file);
          }),
        };
      };
      const gravado = await call("premiacoesSalvarItem", {
        id: item?.id,
        mes: m.mes,
        chave: pe.chave,
        nome: pe.nome,
        descricao: f.get("descricao"),
        valor: Number(f.get("valor")),
        dataCompra: f.get("dataCompra"),
        link: f.get("link"),
        foto: await photo("foto"),
        fotoEntrega: await photo("fotoEntrega"),
      });
      S.premioPessoa = pe.chave;
      S.premioItem = gravado?.id || item?.id || '';
    });
  };
}
function exportCSV() {
  let rows;
  if (S.tab === "pagamentos")
    rows = [
      ["Pessoa", "Setor", "Devido", "Pago"],
      ...paymentRows().map((p) => [p.nome, p.setor, p.devido, p.pago ?? ""]),
    ];
  else if (S.tab === "fechamentos")
    rows = [
      ["Competência", "Registro", "Fechado em"],
      ...S.data.pagamentos.meses.map((m) => [
        m.mes,
        m.idFechamento,
        m.dataFechamento,
      ]),
    ];
  else if (S.tab === "premios")
    rows = [
      ["Pessoa", "Saldo anterior", "Bônus", "Disponível", "Utilizado", "Saldo"],
      ...(S.data.premios.meses.find((m) => m.mes === S.mes)?.pessoas || []).map(
        (p) => [
          p.nome,
          p.saldoAnterior,
          p.bonus,
          p.disponivel,
          p.usado,
          p.saldo,
        ],
      ),
    ];
  else {
    const d = S.data.fechamento.fechado
      ? S.data.fechamento
      : S.data.previa.calculo;
    rows = [
      [
        "Competência",
        "Situação",
        "Pessoa",
        "Setor",
        "Elegível",
        "Calculado",
        "Teto",
        "Bônus",
      ],
      ...allPeople(d).map((p) => [
        S.mes,
        S.data.fechamento.fechado ? "Fechado" : "Prévia",
        p.nome,
        p.setor,
        p.aptoBonus ? "Sim" : "Não",
        p.valorCalculadoFechado,
        p.tetoBonus,
        p.valorPagoFechado,
      ]),
    ];
  }
  const safe = (v) => {
    let s = String(v ?? "");
    if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const url = URL.createObjectURL(
      new Blob(
        ["\uFEFF" + rows.map((r) => r.map(safe).join(";")).join("\r\n")],
        { type: "text/csv;charset=utf-8" },
      ),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = "bonus-" + S.mes + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function alternarEvento(tr) {
  const k = tr.dataset.ev;
  S.evSel = k;
  render();
  document.querySelector(`[data-ev="${CSS.escape(k)}"]`)?.focus();
}
document.addEventListener("click", (e) => {
  const ft = e.target.closest("[data-osfoto]");
  if (ft) return verFotoOS(ft.dataset.osfoto);
  const to = e.target.closest("tr[data-osn]");
  if (to && S.data) { S.osSel = to.dataset.osn; render(); document.querySelector(`[data-osn="${CSS.escape(S.osSel)}"]`)?.focus(); return; }
  const tr = e.target.closest("tr[data-ev]");
  if (tr && S.data) return alternarEvento(tr);
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.apuAba && S.data) { S.apuAba = b.dataset.apuAba; render(); return; }
  if (b.dataset.pdocAbrir) { abrirPedidoDoc(b.dataset.pdocAbrir); return; }
  if (b.hasAttribute("data-close")) {
    if (!S.saving) $("bonusDialog").close();
    return;
  }
  if (S.busy || !S.data) return;
  if (b.dataset.btab) {
    S.tab = b.dataset.btab;
    if (S.tab === 'premios' && !S.data.historicoPremiosPronto) { load(); return; }
    render();
  }
  if (b.dataset.premioPessoa) { S.premioPessoa = b.dataset.premioPessoa; S.premioItem = ''; render(); return; }
  if (b.dataset.premioPreview) { S.premioItem = b.dataset.premioPreview; render(); return; }
  if (b.dataset.premioImagem) {
    const item = itensPremios().find((i) => i.id === b.dataset.premioImagem);
    if (item) dialog(item.descricao, `<div class="bn-presente-ampliado">${imagemPresente(item)}</div>${item.fotoEntregaId && item.fotoEntregaId !== fotoPresente(item) && /^https?:\/\//i.test(item.fotoEntregaId) ? `<h3>Foto da entrega</h3><img class="bn-presente-entrega" src="${esc(item.fotoEntregaId)}" alt="Foto da entrega do presente">` : ''}`);
    return;
  }
  if (b.hasAttribute("data-review-close")) reviewClose();
  if (b.hasAttribute("data-review-payments")) reviewPayments();
  if (b.dataset.openMonth) {
    S.mes = b.dataset.openMonth;
    $("bonusMes").value = S.mes;
    S.tab = "distribuicao";
    load();
  }
  if (b.hasAttribute("data-person")) {
    const d = S.data.fechamento.fechado
        ? S.data.fechamento
        : S.data.previa.calculo,
      p = allPeople(d)[Number(b.dataset.person)];
    dialog(
      "Cálculo de " + p.nome,
      `<p>${esc(p.setor)} · ${S.data.fechamento.fechado ? "Valor fechado" : "Prévia do mês"}.</p><div class="bn-totals"><div><span>Calculado</span><strong>${money(p.valorCalculadoFechado)}</strong></div><div><span>Teto individual</span><strong>${money(p.tetoBonus)}</strong></div><div><span>Bônus apurado</span><strong>${money(p.valorPagoFechado)}</strong></div></div><p>${esc(p.motivoBonus || (!p.salarioBruto && p.setor !== "Supervisão" ? "Salário não informado." : p.limitadoPeloTeto ? "O valor foi limitado pelo teto individual." : "Recebe a parte do grupo."))}</p><p>O valor do grupo (eventos × complexidade × comissão, mais as O.S.) é dividido igualmente entre os integrantes. O que passa do teto não é redistribuído.</p>`,
    );
  }
  if (b.hasAttribute("data-new-prize")) prizeForm();
  if (b.hasAttribute("data-prizes")) prizesPerson(Number(b.dataset.prizes));
  if (b.dataset.editPrize) {
    const item = itensPremios().find((i) => i.id === b.dataset.editPrize);
    $("bonusDialog").close();
    prizeForm(item);
  }
  if (b.dataset.deletePrize) {
    const id = b.dataset.deletePrize;
    dialog(
      "Excluir compra",
      `<p>A compra será removida e o saldo de premiação será recalculado.</p><div class="bn-form-foot">${action("Confirmar exclusão", 'id="bonusExcluirCompra"')}</div>`,
    );
    $("bonusExcluirCompra").onclick = (e) =>
      mutate(e.currentTarget, () => call("premiacoesExcluirItem", id));
  }
});
$("bonusAtualizar")?.addEventListener('click', () => {
  if (!S.busy) load();
});
$("bonusMes").onchange = (e) => {
  if (!e.target.validity.valid || !e.target.value) return;
  S.mes = e.target.value;
  load();
};
$("bonusExportar").onclick = () => {
  if (!S.busy && S.data) exportCSV();
};
$("bonusDialog").addEventListener("cancel", (e) => {
  if (S.saving) e.preventDefault();
});
(async () => {
  try {
    if (window.aguardarContexto) await window.aguardarContexto();
    await load();
  } catch (e) {
    fail(e);
    $("bonusApp").setAttribute("aria-busy", "false");
  }
})();

document.addEventListener("keydown", (e) => {
  const to = e.target.closest?.("tr[data-osn]");
  if (to && S.data && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); S.osSel = to.dataset.osn; render(); document.querySelector(`[data-osn="${CSS.escape(S.osSel)}"]`)?.focus(); return; }
  const tr = e.target.closest?.("tr[data-ev]");
  if (tr && S.data && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); alternarEvento(tr); }
});
document.addEventListener('error', (e) => {
  if (e.target.matches?.('.bn-presente-foto')) e.target.hidden = true;
}, true);
