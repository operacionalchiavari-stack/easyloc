// Relatórios do Financeiro por e-mail para a diretoria (17/12/2026).
//  rotina        chamada pelo banco a cada 15 min (cabeçalho x-app-push-segredo): manda o que estiver na hora e os alertas
//  previa        (login) o HTML de um relatório, com os dados de hoje ou de exemplo, para "Ver como fica" em Parâmetros
//  enviar_agora  (login) manda o relatório agora para a lista de e-mails dele (teste)
// Dados: fin_relatorio_dados (mesmas contas das telas do Financeiro). Envio: conexão de e-mail da empresa (Resend).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.93.3";
import { segundaEtapaPendente, MENSAGEM_2FA } from "../_shared/dois-fatores.ts";
import { decifrar } from "../_shared/cofre.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const resposta = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f-]{36}$/i;
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as any)[c]);
const brl = (v: unknown) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtData = (v: unknown) => { const m = String(v || "").slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const fmtCurta = (v: unknown) => fmtData(v).slice(0, 5);
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaSemana = (v: string) => DIAS[new Date(v + "T12:00:00Z").getUTCDay()];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const NOMES: Record<string, string> = { diario: "Resumo diário", semanal: "Resumo semanal", mensal: "Fechamento do mês", alertas: "Alertas do Financeiro" };

// hora de São Paulo
function agoraSP() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const dia = `${p.year}-${p.month}-${p.day}`;
  const semana = ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 } as any)[p.weekday] || 1;
  return { dia, hora: `${p.hour === "24" ? "00" : p.hour}:${p.minute}`, semana, diaMes: Number(p.day) };
}
const somaDias = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

async function resend(chave: string, corpo: unknown) {
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + chave, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = String(d?.message || d?.error || r.statusText);
    if (/only send testing emails to your own email address/i.test(msg)) throw new Error("Sem domínio próprio, o Resend só entrega no e-mail da conta Resend" + (msg.match(/\(([^)]+)\)/)?.[1] ? " (" + msg.match(/\(([^)]+)\)/)![1] + ")" : "") + ".");
    throw new Error("Resend: " + msg);
  }
  return d;
}

async function logoQuadrada(url: string) {
  if (!url) return false;
  try {
    const b = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let w = 0, h = 0;
    if (b[0] === 0x89 && b[1] === 0x50) { const v = new DataView(b.buffer); w = v.getUint32(16); h = v.getUint32(20); }
    else if (b[0] === 0xff && b[1] === 0xd8) { let i = 2; while (i < b.length) { if (b[i] !== 0xff) break; const m = b[i + 1], len = (b[i + 2] << 8) + b[i + 3]; if (m >= 0xc0 && m <= 0xc3) { h = (b[i + 5] << 8) + b[i + 6]; w = (b[i + 7] << 8) + b[i + 8]; break; } i += 2 + len; } }
    return w > 0 && h > 0 && w / h < 1.6;
  } catch (_) { return false; }
}

/* ---------- pedaços do e-mail ---------- */
const S_TIT = "font-size:16px;font-weight:bold;color:#1f2020;margin:0 0 8px";
const secao = (titulo: string, corpo: string, nota = "") => `<tr><td style="padding:20px 28px 0"><div style="${S_TIT}">${esc(titulo)}</div>${nota ? `<div style="font-size:12.5px;color:#6b6b6b;margin:-4px 0 8px">${esc(nota)}</div>` : ""}${corpo}</td></tr>`;
const cor = (v: number) => (v < 0 ? "#b42318" : v > 0 ? "#1f7a44" : "#1f2020");
function cartoes(itens: { rotulo: string; valor: string; cor?: string; sub?: string }[]) {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>${itens.map((c) => `<td style="padding:4px;width:${Math.floor(100 / itens.length)}%;vertical-align:top"><div style="border:1px solid #e3e7ec;border-radius:10px;padding:10px 12px;background:#fafbfc">
    <div style="font-size:11.5px;color:#6b6b6b">${esc(c.rotulo)}</div><div style="font-size:18px;font-weight:bold;color:${c.cor || "#1f2020"};margin-top:2px;white-space:nowrap">${c.valor}</div>${c.sub ? `<div style="font-size:11.5px;color:#6b6b6b;margin-top:2px">${esc(c.sub)}</div>` : ""}</div></td>`).join("")}</tr></table>`;
}
function tabela(cab: string[], linhas: string[][], alinhar: ("l" | "r")[] = []) {
  if (!linhas.length) return `<div style="font-size:13px;color:#6b6b6b;padding:6px 0">Nada.</div>`;
  const a = (i: number) => (alinhar[i] === "r" ? "right" : "left");
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">
    <tr>${cab.map((c, i) => `<td style="padding:5px 6px;font-size:11px;color:#6b6b6b;text-transform:uppercase;border-bottom:1px solid #e3e7ec;text-align:${a(i)}">${esc(c)}</td>`).join("")}</tr>
    ${linhas.map((l) => `<tr>${l.map((c, i) => `<td style="padding:6px;font-size:13px;color:#1f2020;border-bottom:1px solid #f0f2f5;text-align:${a(i)};${alinhar[i] === "r" ? "white-space:nowrap" : ""}">${c}</td>`).join("")}</tr>`).join("")}</table>`;
}
const pedido = (n: unknown) => (n ? ` · Pedido ${esc(n)}` : "");

function corpoDiario(d: any, s: any) {
  let h = "";
  const saldoTotal = (d.saldos || []).reduce((t: number, c: any) => t + Number(c.saldo || 0), 0);
  if (s.saldos) h += secao("Saldo nas contas", cartoes([{ rotulo: "Saldo total", valor: brl(saldoTotal), cor: cor(saldoTotal) }, { rotulo: "A receber em aberto", valor: brl(d.aberto?.receber) }, { rotulo: "A pagar em aberto", valor: brl(d.aberto?.pagar) }])
    + ((d.saldos || []).length ? `<div style="height:8px"></div>` + tabela(["Conta", "Saldo"], d.saldos.map((c: any) => [esc(c.nome), `<span style="color:${cor(c.saldo)}">${brl(c.saldo)}</span>`]), ["l", "r"]) : ""));
  if (s.ontem) h += secao("Ontem", cartoes([{ rotulo: "Entrou", valor: brl(d.ontem?.entrou), cor: "#1f7a44" }, { rotulo: "Saiu", valor: brl(d.ontem?.saiu), cor: "#b42318" }, { rotulo: "Resultado", valor: brl((d.ontem?.entrou || 0) - (d.ontem?.saiu || 0)), cor: cor((d.ontem?.entrou || 0) - (d.ontem?.saiu || 0)) }])
    + ((d.ontem?.recebimentos || []).length ? `<div style="height:8px"></div>` + tabela(["Recebido de", "Valor"], d.ontem.recebimentos.map((r: any) => [esc(r.quem) + pedido(r.pedido), brl(r.valor)]), ["l", "r"]) : "")
    + ((d.ontem?.pagamentos || []).length ? `<div style="height:8px"></div>` + tabela(["Pago a", "Valor"], d.ontem.pagamentos.map((r: any) => [esc(r.quem) + (r.descricao ? ` · ${esc(r.descricao)}` : ""), brl(r.valor)]), ["l", "r"]) : ""));
  if (s.hoje) {
    const tr = (d.hoje_receber || []).reduce((t: number, x: any) => t + Number(x.valor || 0), 0), tp = (d.hoje_pagar || []).reduce((t: number, x: any) => t + Number(x.valor || 0), 0);
    h += secao("Vence hoje", cartoes([{ rotulo: "A receber hoje", valor: brl(tr), sub: `${(d.hoje_receber || []).length} conta(s)` }, { rotulo: "A pagar hoje", valor: brl(tp), sub: `${(d.hoje_pagar || []).length} conta(s)` }])
      + ((d.hoje_receber || []).length ? `<div style="height:8px"></div>` + tabela(["A receber de", "Valor"], d.hoje_receber.slice(0, 15).map((r: any) => [esc(r.quem) + pedido(r.pedido), brl(r.valor)]), ["l", "r"]) : "")
      + ((d.hoje_pagar || []).length ? `<div style="height:8px"></div>` + tabela(["A pagar a", "Valor"], d.hoje_pagar.slice(0, 15).map((r: any) => [esc(r.quem) + (r.descricao ? ` · ${esc(r.descricao)}` : ""), brl(r.valor)]), ["l", "r"]) : ""));
  }
  if (s.vencidos) h += blocoVencidos(d, false);
  if (s.proximos) h += blocoFluxo(d.fluxo, "Próximos 7 dias", "Saldo previsto ao fim de cada dia, com o que vence.");
  if (s.previstos && Number(d.previstos?.valor)) h += secao("Pré-reservas e orçamentos (próximos 7 dias)", cartoes([{ rotulo: "Pode entrar se confirmarem", valor: brl(d.previstos.valor), sub: `${d.previstos.qtd} parcela(s), fora do saldo` }]));
  if (s.aprovacao && Number(d.aprovacao?.qtd)) h += secao("Contas aguardando aprovação", cartoes([{ rotulo: "Para aprovar", valor: brl(d.aprovacao.valor), sub: `${d.aprovacao.qtd} conta(s)` }]));
  return h;
}

function blocoVencidos(d: any, listas = true) {
  const v = d.vencidos || {};
  return secao("Vencidos em aberto", cartoes([{ rotulo: "A receber vencido", valor: brl(v.receber?.valor), cor: Number(v.receber?.valor) ? "#b42318" : undefined, sub: `${v.receber?.qtd || 0} conta(s)` },
    { rotulo: "A pagar vencido", valor: brl(v.pagar?.valor), cor: Number(v.pagar?.valor) ? "#b42318" : undefined, sub: `${v.pagar?.qtd || 0} conta(s)` }])
    + (listas || (v.receber_lista || []).length ? ((v.receber_lista || []).length ? `<div style="height:8px"></div>` + tabela(["Maiores atrasos a receber", "Venceu", "Valor"], v.receber_lista.map((r: any) => [esc(r.quem) + pedido(r.pedido), `${fmtCurta(r.vencimento)} · ${r.dias} dia(s)`, brl(r.valor)]), ["l", "l", "r"]) : "") : ""));
}

function blocoFluxo(fluxo: any[], titulo: string, nota: string) {
  const f = fluxo || [];
  return secao(titulo, tabela(["Dia", "Entra", "Sai", "Saldo previsto"], f.map((x: any) => [`${diaSemana(x.dia)} ${fmtCurta(x.dia)}`, Number(x.entrada) ? brl(x.entrada) : "–", Number(x.saida) ? brl(x.saida) : "–",
    `<b style="color:${cor(Number(x.saldo))}">${brl(x.saldo)}</b>`]), ["l", "r", "r", "r"]), nota);
}

function corpoSemanal(d: any, s: any) {
  let h = "";
  const saldoTotal = (d.saldos || []).reduce((t: number, c: any) => t + Number(c.saldo || 0), 0);
  if (s.saldos) h += secao("Saldo nas contas hoje", cartoes([{ rotulo: "Saldo total", valor: brl(saldoTotal), cor: cor(saldoTotal) }, { rotulo: "A receber em aberto", valor: brl(d.aberto?.receber) }, { rotulo: "A pagar em aberto", valor: brl(d.aberto?.pagar) }]));
  if (s.semana_passada) {
    const r = (d.semana?.entrou || 0) - (d.semana?.saiu || 0);
    h += secao(`Semana passada (${fmtCurta(d.semana?.ini)} a ${fmtCurta(d.semana?.fim)})`, cartoes([{ rotulo: "Entrou", valor: brl(d.semana?.entrou), cor: "#1f7a44" }, { rotulo: "Saiu", valor: brl(d.semana?.saiu), cor: "#b42318" }, { rotulo: "Resultado", valor: brl(r), cor: cor(r) }])
      + `<div style="height:8px"></div>` + cartoes([{ rotulo: "Eventos realizados", valor: String(d.eventos_passados?.qtd || 0), sub: brl(d.eventos_passados?.valor) }, { rotulo: "Pedidos fechados", valor: String(d.fechados?.qtd || 0), sub: brl(d.fechados?.valor) }]));
  }
  if (s.proxima_semana) h += blocoFluxo((d.fluxo || []).slice(0, 7), "Semana que vem", "O que vence em cada dia e o saldo previsto.");
  if (s.eventos) h += secao("Eventos da semana que vem", tabela(["Data", "Pedido", "Local", "Valor"], (d.eventos_proximos || []).map((e: any) => [`${diaSemana(e.data)} ${fmtCurta(e.data)}`, `${esc(e.numero)} · ${esc(e.cliente)}`, esc(e.local || ""), brl(e.valor)]), ["l", "l", "l", "r"]));
  if (s.inadimplencia) h += blocoVencidos(d, true);
  if (s.pagar_vencidos && (d.vencidos?.pagar_lista || []).length) h += secao("Contas a pagar vencidas", tabela(["Fornecedor", "Venceu", "Valor"], d.vencidos.pagar_lista.map((r: any) => [esc(r.quem) + (r.descricao ? ` · ${esc(r.descricao)}` : ""), `${fmtCurta(r.vencimento)} · ${r.dias} dia(s)`, brl(r.valor)]), ["l", "l", "r"]));
  if (s.menor_saldo) {
    const f = (d.fluxo || []) as any[];
    const menor = f.reduce((m: any, x: any) => (!m || Number(x.saldo) < Number(m.saldo) ? x : m), null);
    if (menor) h += secao("Menor saldo previsto nos próximos 30 dias", cartoes([{ rotulo: `${diaSemana(menor.dia)} ${fmtData(menor.dia)}`, valor: brl(menor.saldo), cor: cor(Number(menor.saldo)), sub: Number(menor.saldo) < 0 ? "Atenção: saldo negativo" : "" }]));
  }
  return h;
}

function corpoMensal(d: any, s: any) {
  let h = "";
  const dre = d.dre || {}, c = dre.competencia || {}, k = dre.caixa || {}, ca = dre.competencia_ant || {}, ka = dre.caixa_ant || {};
  const rc = (c.entrada || 0) - (c.saida || 0), rk = (k.entrada || 0) - (k.saida || 0);
  if (s.dre) h += secao("Resultado do mês", cartoes([{ rotulo: "Receitas (competência)", valor: brl(c.entrada) }, { rotulo: "Despesas (competência)", valor: brl(c.saida) }, { rotulo: "Resultado (competência)", valor: brl(rc), cor: cor(rc), sub: c.entrada ? `Margem ${((rc / c.entrada) * 100).toFixed(1).replace(".", ",")}%` : "" }])
    + `<div style="height:8px"></div>` + cartoes([{ rotulo: "Entrou no caixa", valor: brl(k.entrada) }, { rotulo: "Saiu do caixa", valor: brl(k.saida) }, { rotulo: "Resultado de caixa", valor: brl(rk), cor: cor(rk) }]),
    "Competência: pela data do evento/conta. Caixa: pelo dia em que o dinheiro entrou ou saiu.");
  if (s.comparacao) {
    const varia = (a: number, b: number) => (b ? `${a >= b ? "+" : ""}${(((a - b) / Math.abs(b)) * 100).toFixed(1).replace(".", ",")}%` : "–");
    const l = (r: string, a: number, b: number) => [esc(r), brl(a), brl(b), varia(a, b)];
    h += secao("Comparação com o mês anterior", tabela(["", "Este mês", "Mês anterior", "Variação"], [l("Receitas", c.entrada || 0, ca.entrada || 0), l("Despesas", c.saida || 0, ca.saida || 0), l("Resultado", rc, (ca.entrada || 0) - (ca.saida || 0)), l("Entrou no caixa", k.entrada || 0, ka.entrada || 0), l("Saiu do caixa", k.saida || 0, ka.saida || 0)], ["l", "r", "r", "r"]), "Por competência, menos as duas linhas de caixa.");
  }
  if (s.despesas) h += secao("Para onde foi o dinheiro", tabela(["Categoria", "Valor", "% das despesas"], (dre.despesas || []).map((x: any) => [esc(x.categoria), brl(x.valor), c.saida ? `${((x.valor / c.saida) * 100).toFixed(1).replace(".", ",")}%` : "–"]), ["l", "r", "r"]), "As 10 maiores despesas do mês (competência).");
  if (s.eventos) {
    const e = d.eventos || {}; const sobra = (e.receita || 0) - (e.custos || 0);
    h += secao("Eventos do mês", cartoes([{ rotulo: "Eventos", valor: String(e.qtd || 0), sub: `${e.revisados || 0} com custos revisados` }, { rotulo: "Receita", valor: brl(e.receita) }, { rotulo: "Custos lançados", valor: brl(e.custos) }, { rotulo: "Sobra", valor: brl(sobra), cor: cor(sobra), sub: e.receita ? `Margem ${((sobra / e.receita) * 100).toFixed(1).replace(".", ",")}%` : "" }])
      + ((e.lista || []).length ? `<div style="height:8px"></div>` + tabela(["Pedido", "Receita", "Custos", "Sobra"], (e.lista || []).slice(0, 12).map((x: any) => [`${esc(x.numero)} · ${esc(x.cliente)} · ${fmtCurta(x.data)}`, brl(x.receita), brl(x.custos), `<span style="color:${cor(x.sobra)}">${brl(x.sobra)}</span>`]), ["l", "r", "r", "r"]) : ""));
  }
  if (s.cnpjs && (d.cnpjs || []).length) h += secao("Recebido por CNPJ", tabela(["CNPJ", "Entrou", "Mínimo", "Máximo"], d.cnpjs.map((x: any) => [esc(x.nome), brl(x.entrou), x.entrada_min ? brl(x.entrada_min) : "–", x.entrada_max ? brl(x.entrada_max) : "sem máximo"]), ["l", "r", "r", "r"]));
  if (s.posicao) h += blocoVencidos(d, true) + secao("Em aberto hoje", cartoes([{ rotulo: "A receber", valor: brl(d.aberto?.receber) }, { rotulo: "A pagar", valor: brl(d.aberto?.pagar) }]));
  return h;
}

function corpoAlertas(lista: { titulo: string; texto: string; bom?: boolean }[]) {
  return lista.map((a) => `<tr><td style="padding:14px 28px 0"><div style="border-left:4px solid ${a.bom ? "#1f7a44" : "#b42318"};background:${a.bom ? "#eef8f1" : "#fdf4f3"};border-radius:8px;padding:12px 14px">
    <div style="font-size:15px;font-weight:bold;color:${a.bom ? "#1f6b3c" : "#7a1a12"}">${esc(a.titulo)}</div><div style="font-size:13.5px;color:#1f2020;margin-top:4px">${a.texto}</div></div></td></tr>`).join("");
}

function moldura(empresa: any, quadrada: boolean, titulo: string, subtitulo: string, corpo: string) {
  const nome = esc(empresa?.nome || "");
  const logo = !empresa?.logo_url ? `<strong style="font-size:20px;color:#fff">${nome}</strong>`
    : quadrada ? `<div style="width:220px;height:60px;overflow:hidden"><img src="${esc(empresa.logo_url)}" alt="${nome}" width="220" height="220" style="display:block;width:220px;height:220px;margin-top:-80px"></div>`
    : `<img src="${esc(empresa.logo_url)}" alt="${nome}" style="max-height:52px;max-width:220px">`;
  return `<!doctype html><html><body style="margin:0;background:#f3f5f6;font-family:Arial,Helvetica,sans-serif;color:#1f2020">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f5f6;padding:24px 0"><tr><td align="center">
<table role="presentation" width="640" cellspacing="0" cellpadding="0" style="max-width:640px;width:100%;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#5a5a55;padding:18px 28px"><table role="presentation" width="100%"><tr><td>${logo}</td><td align="right" style="color:#fff;font-size:12px;opacity:.85">Financeiro</td></tr></table></td></tr>
<tr><td style="padding:24px 28px 0"><div style="font-size:21px;font-weight:bold;color:#1f2020">${esc(titulo)}</div><div style="font-size:13.5px;color:#6b6b6b;margin-top:4px">${esc(subtitulo)}</div></td></tr>
${corpo}
<tr><td style="padding:24px 28px;color:#6b6b6b;font-size:12px">E-mail automático do Financeiro${nome ? " da " + nome : ""}. Os números são os mesmos das telas do sistema; para mudar o que chega ou quem recebe: Parâmetros › Financeiro › Relatórios por e-mail.</td></tr>
</table></td></tr></table></body></html>`;
}

/* ---------- dados de exemplo (só para "Ver como fica") ---------- */
function exemplo(tipo: string, ref: string, empresa: any) {
  const f = Array.from({ length: tipo === "diario" ? 7 : 30 }, (_, i) => ({ dia: somaDias(ref, i), entrada: [8500, 0, 12400, 3200, 0, 0, 6800][i % 7], saida: [3200, 1800, 0, 4500, 900, 0, 2600][i % 7], saldo: 0 }));
  let s = 48250; f.forEach((x) => { s += x.entrada - x.saida; x.saldo = s; });
  const base: any = { tipo, ref, empresa, saldos: [{ nome: "Bradesco Locação", saldo: 38420.5 }, { nome: "Itaú Frete", saldo: 7310.2 }, { nome: "Caixa da loja", saldo: 2519.3 }],
    aberto: { receber: 186400, pagar: 42300 }, fluxo: f,
    vencidos: { receber: { qtd: 4, valor: 12850 }, pagar: { qtd: 1, valor: 1800 },
      receber_lista: [{ quem: "Marina Albuquerque Decor", pedido: "1234", vencimento: somaDias(ref, -12), dias: 12, valor: 6400 }, { quem: "Studio Flor & Cia", pedido: "1211", vencimento: somaDias(ref, -5), dias: 5, valor: 4250 }, { quem: "Casa Bela Eventos", pedido: "1198", vencimento: somaDias(ref, -2), dias: 2, valor: 2200 }],
      pagar_lista: [{ quem: "Tecidos Aurora", descricao: "Tecido linho", vencimento: somaDias(ref, -3), dias: 3, valor: 1800 }] } };
  if (tipo === "diario") Object.assign(base, { ontem: { entrou: 14200, saiu: 5300, recebimentos: [{ quem: "Ateliê Lume", pedido: "1240", valor: 8700 }, { quem: "Bia Rocha Decorações", pedido: "1236", valor: 5500 }], pagamentos: [{ quem: "Transportes Caminho Certo", descricao: "Fretes da semana", valor: 3500 }, { quem: "Copel", descricao: "Energia", valor: 1800 }] },
    hoje_receber: [{ quem: "Marina Albuquerque Decor", pedido: "1250", valor: 8500 }], hoje_pagar: [{ quem: "Folha de pagamento", descricao: "Adiantamento", valor: 3200 }], previstos: { valor: 22600, qtd: 5 }, aprovacao: { qtd: 2, valor: 4100 } });
  if (tipo === "semanal") Object.assign(base, { semana: { ini: somaDias(ref, -7), fim: somaDias(ref, -1), entrou: 52300, saiu: 31800 }, eventos_passados: { qtd: 6, valor: 74800 }, fechados: { qtd: 4, valor: 61200 },
    eventos_proximos: [{ numero: "1250", cliente: "Marina Albuquerque Decor", data: somaDias(ref, 2), local: "Espaço Jardim das Flores", valor: 18750 }, { numero: "1252", cliente: "Ateliê Lume", data: somaDias(ref, 5), local: "Fazenda Vale Verde", valor: 24300 }] });
  if (tipo === "mensal") Object.assign(base, { mes: { ini: somaDias(ref.slice(0, 8) + "01", -1).slice(0, 8) + "01", fim: somaDias(ref.slice(0, 8) + "01", -1) }, dre: { competencia: { entrada: 284000, saida: 198500 }, caixa: { entrada: 251300, saida: 187200 }, competencia_ant: { entrada: 241000, saida: 176300 }, caixa_ant: { entrada: 230500, saida: 171000 },
      despesas: [{ categoria: "Folha de pagamento", valor: 68400 }, { categoria: "Fretes", valor: 31200 }, { categoria: "Montadores e equipe free", valor: 24800 }, { categoria: "Sublocação de móveis", valor: 18600 }, { categoria: "Impostos", valor: 17900 }, { categoria: "Aluguel do galpão", valor: 15000 }] },
    eventos: { qtd: 22, receita: 284000, custos: 96300, revisados: 18, lista: [{ numero: "1198", cliente: "Casa Bela Eventos", data: somaDias(ref, -20), receita: 32400, custos: 9800, sobra: 22600 }, { numero: "1211", cliente: "Studio Flor & Cia", data: somaDias(ref, -14), receita: 21800, custos: 8900, sobra: 12900 }] },
    cnpjs: [{ nome: "Chiavari Locações Ltda", entrou: 168000, entrada_min: 150000, entrada_max: 180000 }, { nome: "Chiavari Eventos ME", entrou: 83300, entrada_min: 60000, entrada_max: null }] });
  return base;
}

function montar(tipo: string, d: any, secoes: any) {
  const ref = String(d.ref);
  if (tipo === "diario") return { assunto: `Resumo financeiro de ${fmtData(ref)}`, titulo: "Resumo do dia", sub: `${diaSemana(ref)}, ${fmtData(ref)}`, corpo: corpoDiario(d, secoes) };
  if (tipo === "semanal") return { assunto: `Resumo financeiro da semana (${fmtCurta(somaDias(ref, -7))} a ${fmtCurta(somaDias(ref, -1))})`, titulo: "Resumo da semana", sub: `Semana passada e a semana que vem · ${fmtData(ref)}`, corpo: corpoSemanal(d, secoes) };
  const ini = String(d.mes?.ini || ref); const mes = `${MESES[Number(ini.slice(5, 7)) - 1]} de ${ini.slice(0, 4)}`;
  return { assunto: `Fechamento financeiro de ${mes}`, titulo: `Fechamento de ${mes}`, sub: `Resultado, despesas, eventos e posição`, corpo: corpoMensal(d, secoes) };
}

// alertas novos (cada um sai uma vez só: referência gravada em fin_relatorios_envios)
function listarAlertas(d: any, cfg: any) {
  const out: { ref: string; titulo: string; texto: string; bom?: boolean }[] = [];
  if (cfg.saldo_negativo?.ativo && d.saldo_negativo) out.push({ ref: `saldo_negativo:${d.ref}`, titulo: "Saldo previsto vai ficar negativo", texto: `No dia <b>${fmtData(d.saldo_negativo.dia)}</b> o saldo previsto das contas fica em <b style="color:#b42318">${brl(d.saldo_negativo.saldo)}</b>.` });
  if (cfg.saldo_minimo?.ativo) (d.saldo_minimo || []).forEach((c: any) => out.push({ ref: `saldo_minimo:${c.conta}:${d.ref}`, titulo: `${c.conta} abaixo do saldo mínimo`, texto: `Saldo de ${brl(c.saldo)}; o mínimo cadastrado é ${brl(c.minimo)}.` }));
  if (cfg.pagar_grande?.ativo) (d.pagar_grande || []).forEach((p: any) => out.push({ ref: `pagar:${p.id}`, titulo: "Conta alta vencendo", texto: `${esc(p.quem)}${p.descricao ? " · " + esc(p.descricao) : ""}: <b>${brl(p.valor)}</b>, vence em ${fmtData(p.vencimento)}.` }));
  if (cfg.recebimento_grande?.ativo) (d.recebimento_grande || []).forEach((r: any) => out.push({ ref: `receb:${r.id}`, bom: true, titulo: "Recebimento alto", texto: `${esc(r.quem)}${pedido(r.pedido)}: <b style="color:#1f7a44">${brl(r.valor)}</b> em ${fmtData(r.data)}.` }));
  if (cfg.cancelado_grande?.ativo) (d.cancelado_grande || []).forEach((p: any) => out.push({ ref: `cancel:${p.id}`, titulo: "Pedido cancelado de valor alto", texto: `Pedido ${esc(p.numero)} · ${esc(p.cliente)}: <b>${brl(p.valor)}</b>${p.motivo ? `. Motivo: ${esc(p.motivo)}` : ""}.` }));
  if (cfg.atraso?.ativo) (d.atraso || []).forEach((r: any) => out.push({ ref: `atraso:${r.id}`, titulo: "Recebimento atrasado", texto: `${esc(r.quem)}${pedido(r.pedido)}: <b>${brl(r.valor)}</b> vencido há ${r.dias} dia(s) (${fmtData(r.vencimento)}).` }));
  return out;
}
const opcoesAlertas = (a: any) => ({ dias_saldo: a.saldo_negativo?.dias, valor_pagar: a.pagar_grande?.valor, dias_pagar: a.pagar_grande?.dias, valor_receb: a.recebimento_grande?.valor, valor_cancel: a.cancelado_grande?.valor, valor_atraso: a.atraso?.valor, dias_atraso: a.atraso?.dias });

async function conexao(empresa: string) {
  const { data: c } = await admin.from("email_config").select("*").eq("empresa_id", empresa).maybeSingle();
  if (!(c as any)?.api_key || !(c as any)?.remetente_email) return null;
  const chave = await decifrar((c as any).api_key, `email:${empresa}:api_key`);
  const verificado = (c as any).dominio_status === "verified";
  const nome = String((c as any).remetente_nome || "").replace(/[<>"]/g, "").trim();
  const email = verificado ? (c as any).remetente_email : "onboarding@resend.dev";
  return { chave, from: nome ? `${nome} <${email}>` : email, reply: (c as any).responder_para || undefined };
}

async function dados(empresa: string, tipo: string, ref: string, opcoes: any = {}) {
  const { data, error } = await admin.rpc("fin_relatorio_dados", { p_empresa: empresa, p_tipo: tipo, p_ref: ref, p_opcoes: opcoes });
  if (error) throw new Error(error.message);
  return data as any;
}

// manda um relatório; a referência impede repetir (o "claim" é a própria linha única)
async function mandar(empresa: string, tipo: string, referencia: string, emails: string[], html: string, assunto: string, por: string | null) {
  const { error: e1 } = await admin.from("fin_relatorios_envios").insert({ empresa_id: empresa, tipo, referencia, para: emails, assunto, criado_por: por });
  if (e1) { if (/duplicate|unique/i.test(e1.message)) return { pulado: true }; throw new Error(e1.message); }
  try {
    const cx = await conexao(empresa);
    if (!cx) throw new Error("Conexão de e-mail não configurada (Gestão › Integrações › E-mail).");
    await resend(cx.chave, { from: cx.from, to: emails, reply_to: cx.reply, subject: assunto, html });
    await admin.from("fin_relatorios_envios").update({ status: "enviado" }).eq("empresa_id", empresa).eq("tipo", tipo).eq("referencia", referencia);
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await admin.from("fin_relatorios_envios").update({ status: "erro", erro: msg }).eq("empresa_id", empresa).eq("tipo", tipo).eq("referencia", referencia);
    throw e;
  }
}

async function rotina() {
  const { data: lista } = await admin.from("fin_relatorios_config").select("empresa_id, config");
  const agora = agoraSP(); const feitos: string[] = [];
  for (const linha of (lista || []) as any[]) {
    const empresa = linha.empresa_id;
    const { data: cfg } = await admin.rpc("fin_relatorios_mesclar", { p_salvo: linha.config });
    const c = cfg as any;
    const emp = await dados(empresa, "alertas", agora.dia, opcoesAlertas(c.alertas)).catch(() => null);
    const empresaInfo = emp?.empresa || {}; const quadrada = await logoQuadrada(empresaInfo.logo_url);
    const vez = (r: any, ok: boolean) => r?.ativo && (r.emails || []).length && ok && agora.hora >= String(r.hora || "07:00");
    try {
      if (vez(c.diario, true)) { const d = await dados(empresa, "diario", agora.dia); const m = montar("diario", d, c.diario.secoes); const res = await mandar(empresa, "diario", agora.dia, c.diario.emails, moldura(empresaInfo, quadrada, m.titulo, m.sub, m.corpo), m.assunto, null); if (!(res as any).pulado) feitos.push("diario"); }
    } catch (e) { console.error("diario", empresa, e); }
    try {
      if (vez(c.semanal, agora.semana === Number(c.semanal.dia_semana || 1))) { const d = await dados(empresa, "semanal", agora.dia); const m = montar("semanal", d, c.semanal.secoes); const res = await mandar(empresa, "semanal", agora.dia, c.semanal.emails, moldura(empresaInfo, quadrada, m.titulo, m.sub, m.corpo), m.assunto, null); if (!(res as any).pulado) feitos.push("semanal"); }
    } catch (e) { console.error("semanal", empresa, e); }
    try {
      if (vez(c.mensal, agora.diaMes === Number(c.mensal.dia || 1))) { const d = await dados(empresa, "mensal", agora.dia); const m = montar("mensal", d, c.mensal.secoes); const res = await mandar(empresa, "mensal", agora.dia.slice(0, 7), c.mensal.emails, moldura(empresaInfo, quadrada, m.titulo, m.sub, m.corpo), m.assunto, null); if (!(res as any).pulado) feitos.push("mensal"); }
    } catch (e) { console.error("mensal", empresa, e); }
    try {
      if (c.alertas?.ativo && (c.alertas.emails || []).length && emp) {
        const novos: any[] = [];
        for (const a of listarAlertas(emp, c.alertas)) {
          const { error } = await admin.from("fin_relatorios_envios").insert({ empresa_id: empresa, tipo: "alerta", referencia: a.ref, para: c.alertas.emails, assunto: a.titulo, status: "enviado" });
          if (!error) novos.push(a);
        }
        if (novos.length) await mandar(empresa, "alertas", "lote:" + new Date().toISOString(), c.alertas.emails, moldura(empresaInfo, quadrada, novos.length === 1 ? novos[0].titulo : `${novos.length} alertas do Financeiro`, `${fmtData(agora.dia)} às ${agora.hora}`, corpoAlertas(novos)),
          novos.length === 1 ? `Alerta: ${novos[0].titulo}` : `${novos.length} alertas do Financeiro`, null);
      }
    } catch (e) { console.error("alertas", empresa, e); }
  }
  return { ok: true, feitos };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resposta({ error: "Método não permitido" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === "rotina") {
      const seg = Deno.env.get("APP_PUSH_SEGREDO") || "";
      if (!seg || req.headers.get("x-app-push-segredo") !== seg) return resposta({ error: "Não autorizado" }, 401);
      return resposta(await rotina());
    }
    const authorization = req.headers.get("authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token) return resposta({ error: "Sessão necessária" }, 401);
    const { data: { user }, error: eu } = await admin.auth.getUser(token);
    if (eu || !user) return resposta({ error: "Sessão inválida" }, 401);
    if (await segundaEtapaPendente(authorization)) return resposta({ error: MENSAGEM_2FA }, 403);
    const empresa = String(body.empresa_id || "");
    if (!UUID.test(empresa)) return resposta({ error: "Pedido inválido" }, 400);
    const pode = async (k: string) => (await admin.rpc("funcionario_pode", { p_empresa: empresa, p_usuario: user.id, p_chave: k })).data === true;
    if (!(await pode("financeiro.fluxo.visualizar")) && !(await pode("configuracoes.empresa.editar"))) return resposta({ error: "Sem acesso aos relatórios do Financeiro" }, 403);
    const tipo = String(body.tipo || "diario");
    if (!NOMES[tipo]) return resposta({ error: "Relatório inválido" }, 400);
    const { data: cfgRow } = await admin.from("fin_relatorios_config").select("config").eq("empresa_id", empresa).maybeSingle();
    const cfg = (await admin.rpc("fin_relatorios_mesclar", { p_salvo: body.config || (cfgRow as any)?.config || {} })).data as any;
    const hoje = agoraSP().dia;
    const ref = tipo === "mensal" ? hoje.slice(0, 8) + "01" : hoje;
    let d: any;
    if (tipo === "alertas") {
      d = body.exemplo ? { empresa: (await dados(empresa, "alertas", hoje, opcoesAlertas(cfg.alertas))).empresa, ref: hoje, saldo_negativo: { dia: somaDias(hoje, 9), saldo: -12350 }, saldo_minimo: [{ conta: "Itaú Frete", saldo: 1200, minimo: 5000 }],
        pagar_grande: [{ id: "x1", quem: "Folha de pagamento", descricao: "Salários de dezembro", vencimento: somaDias(hoje, 2), valor: 68400 }], recebimento_grande: [{ id: "x2", quem: "Marina Albuquerque Decor", pedido: "1234", data: hoje, valor: 18750 }],
        cancelado_grande: [{ id: "x3", numero: "1240", cliente: "Ateliê Lume", valor: 24300, motivo: "Evento adiado" }], atraso: [{ id: "x4", quem: "Studio Flor & Cia", pedido: "1211", vencimento: somaDias(hoje, -12), dias: 12, valor: 4250 }] }
        : await dados(empresa, "alertas", hoje, opcoesAlertas(cfg.alertas));
    } else d = body.exemplo ? exemplo(tipo, ref, (await dados(empresa, "alertas", hoje)).empresa) : await dados(empresa, tipo, ref);
    const quadrada = await logoQuadrada(d.empresa?.logo_url);
    let assunto: string, html: string;
    if (tipo === "alertas") {
      const lista = listarAlertas(d, cfg.alertas);
      assunto = lista.length ? `${lista.length} alertas do Financeiro` : "Alertas do Financeiro";
      html = moldura(d.empresa, quadrada, lista.length ? `${lista.length} alertas do Financeiro` : "Nenhum alerta agora", `${fmtData(hoje)}`, lista.length ? corpoAlertas(lista) : `<tr><td style="padding:14px 28px 0;font-size:14px;color:#4f4f4f">Nenhuma das situações ligadas aconteceu agora.</td></tr>`);
    } else { const m = montar(tipo, d, cfg[tipo].secoes); assunto = m.assunto; html = moldura(d.empresa, quadrada, m.titulo, m.sub, m.corpo); }
    if (body.action === "previa") return resposta({ assunto, html, para: cfg[tipo].emails || [] });
    if (body.action === "enviar_agora") {
      const emails = (cfg[tipo].emails || []) as string[];
      if (!emails.length) return resposta({ error: "Coloque pelo menos um e-mail neste relatório." }, 400);
      await mandar(empresa, "teste", `${tipo}:${new Date().toISOString()}`, emails, html, "[Teste] " + assunto, user.id);
      return resposta({ ok: true, para: emails });
    }
    return resposta({ error: "Ação desconhecida" }, 400);
  } catch (e) {
    console.error(e);
    return resposta({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
