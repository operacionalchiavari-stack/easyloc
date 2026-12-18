// E-mails do pedido para o cliente (16/12/2026). Serviço: Resend (https://resend.com), chave da própria empresa.
//  config_salvar     conexão: chave (cifrada no cofre), remetente, e-mail das respostas; cadastra o domínio no Resend
//  dominio_verificar pede a verificação do domínio e devolve a situação e os registros DNS
//  teste             manda um e-mail de teste
//  previa            o que sairia se o pedido fosse comunicado agora (a tela usa para perguntar)
//  enviar            manda o e-mail do pedido (modelo da situação + o que mudou desde o último e-mail) e registra
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.93.3";
import { segundaEtapaPendente, MENSAGEM_2FA } from "../_shared/dois-fatores.ts";
import { cifrar, decifrar } from "../_shared/cofre.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const url = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const resposta = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f-]{36}$/i;
const PUBLICOS = /^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|uol|bol|terra|ig|globo|globomail|r7|zipmail)\.(com|com\.br|net|net\.br)$/i;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const RESEND = "https://api.resend.com";
const ctxChave = (empresa: string) => `email:${empresa}:api_key`;
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as any)[c]);

async function resend(chave: string, caminho: string, metodo = "GET", corpo?: unknown) {
  const r = await fetch(RESEND + caminho, { method: metodo, headers: { Authorization: "Bearer " + chave, "Content-Type": "application/json" }, body: corpo ? JSON.stringify(corpo) : undefined });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = String(dados?.message || dados?.error || r.statusText || "erro");
    if (/restricted/i.test(msg)) { const e: any = new Error("restrita"); e.restrita = true; throw e; }
    if (/only send testing emails to your own email address/i.test(msg)) throw new Error("Sem domínio próprio, o Resend só entrega no e-mail da sua conta Resend" + (msg.match(/\(([^)]+)\)/)?.[1] ? " (" + msg.match(/\(([^)]+)\)/)![1] + ")" : "") + ". Mande o teste para esse e-mail.");
    if (/domain is not verified/i.test(msg)) throw new Error("O domínio do remetente ainda não foi confirmado no Resend.");
    if (r.status === 401 || /api key/i.test(msg)) throw new Error("A chave de API do Resend não foi aceita. Confira se copiou a chave inteira.");
    throw new Error("Resend: " + msg);
  }
  return dados;
}

async function pode(empresa: string, usuario: string, chave: string) {
  const { data } = await admin.rpc("funcionario_pode", { p_empresa: empresa, p_usuario: usuario, p_chave: chave });
  return data === true;
}

async function config(empresa: string) {
  const { data } = await admin.from("email_config").select("*").eq("empresa_id", empresa).maybeSingle();
  return data as any;
}

async function situacaoDominio(chave: string, id: string) {
  const d = await resend(chave, "/domains/" + id);
  return { status: String(d.status || ""), registros: (d.records || []).map((r: any) => ({ tipo: r.type, nome: r.name, valor: r.value, prioridade: r.priority ?? null, status: r.status, ttl: r.ttl })) };
}

/* ---------- pedido ---------- */
const fmtData = (v: unknown) => { const s = String(v || "").slice(0, 10); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const brl = (v: unknown) => Number.isFinite(Number(v)) ? Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "";
const situacaoTipo = (s: string) => s === "pre_reserva" ? "pre_reserva" : s === "cancelado" ? "cancelado" : ["aprovado", "finalizado", "enviado"].includes(s) ? "reservado" : "criado";
const NOMES_SITUACAO: Record<string, string> = { orcamento: "Orçamento", pre_reserva: "Pré-reserva", aprovado: "Reservado", finalizado: "Reservado", enviado: "Reservado", cancelado: "Cancelado" };

async function lerPedido(empresa: string, pedido: string) {
  const { data: p } = await admin.from("separacoes_pedidos")
    .select("id,empresa_id,numero_pedido,cliente_id,cliente_nome,tipo_evento,local_nome,data_evento,data_evento_fim,data_entrega,data_coleta,valor_total,status_comercial,pre_reserva_ate,observacoes")
    .eq("id", pedido).maybeSingle();
  if (!p || (p as any).empresa_id !== empresa) return null;
  return p as any;
}

function estadoDo(p: any) {
  const o = p.observacoes || {};
  const itens: Record<string, { n: string; q: number }> = {};
  for (const i of (Array.isArray(o.itens_comerciais) ? o.itens_comerciais : [])) {
    const id = String(i?.item_id || ""); if (!id) continue;
    const q = Number(i.quantidade_solicitada) || 0;
    itens[id] = { n: String(i.item_nome || itens[id]?.n || "Item").replace(/\s*\(L\)[\s\S]*$/, "").replace(/\s+/g, " ").trim() || "Item", q: (itens[id]?.q || 0) + q };
  }
  return {
    status: String(p.status_comercial || "orcamento"), numero: String(p.numero_pedido || ""),
    data_evento: p.data_evento || "", data_evento_fim: p.data_evento_fim || "", data_entrega: p.data_entrega || "", hora_entrega: String(o.horario_entrega || ""),
    data_coleta: p.data_coleta || "", hora_coleta: String(o.horario_coleta || ""), local: String(p.local_nome || ""),
    valor_total: Math.round((Number(p.valor_total) || 0) * 100) / 100, pre_reserva_ate: p.pre_reserva_ate || "", itens,
  };
}

function alteracoes(antes: any, agora: any) {
  const out: string[] = [];
  if (!antes) return out;
  const dataHora = (d: string, h: string) => [fmtData(d), h].filter(Boolean).join(" ") || "—";
  const periodo = (e: any) => fmtData(e.data_evento) + (e.data_evento_fim ? " a " + fmtData(e.data_evento_fim) : "");
  if (periodo(antes) !== periodo(agora)) out.push(`Data do evento: ${periodo(antes) || "—"} → ${periodo(agora) || "—"}`);
  if (dataHora(antes.data_entrega, antes.hora_entrega) !== dataHora(agora.data_entrega, agora.hora_entrega)) out.push(`Entrega: ${dataHora(antes.data_entrega, antes.hora_entrega)} → ${dataHora(agora.data_entrega, agora.hora_entrega)}`);
  if (dataHora(antes.data_coleta, antes.hora_coleta) !== dataHora(agora.data_coleta, agora.hora_coleta)) out.push(`Coleta: ${dataHora(antes.data_coleta, antes.hora_coleta)} → ${dataHora(agora.data_coleta, agora.hora_coleta)}`);
  if ((antes.local || "") !== (agora.local || "")) out.push(`Local: ${antes.local || "—"} → ${agora.local || "—"}`);
  if (antes.status !== agora.status) out.push(`Situação: ${NOMES_SITUACAO[antes.status] || antes.status} → ${NOMES_SITUACAO[agora.status] || agora.status}`);
  if (agora.status === "pre_reserva" && (antes.pre_reserva_ate || "") !== (agora.pre_reserva_ate || "")) out.push(`Pré-reserva válida até: ${fmtData(agora.pre_reserva_ate) || "—"}`);
  const ids = new Set([...Object.keys(antes.itens || {}), ...Object.keys(agora.itens || {})]);
  for (const id of ids) {
    const a = antes.itens?.[id], b = agora.itens?.[id];
    if (!a && b) out.push(`Incluído: ${b.q}× ${b.n}`);
    else if (a && !b) out.push(`Retirado: ${a.q}× ${a.n}`);
    else if (a && b && a.q !== b.q) out.push(`${b.n}: ${a.q} → ${b.q}`);
  }
  if (Number(antes.valor_total) !== Number(agora.valor_total)) out.push(`Valor total: ${brl(antes.valor_total)} → ${brl(agora.valor_total)}`);
  return out;
}

async function analisar(empresa: string, pedidoId: string) {
  const p = await lerPedido(empresa, pedidoId);
  if (!p) return { enviar: false, motivo: "Pedido não encontrado." };
  const cfgLinha = (await admin.from("email_pedido_config").select("ativo,modelos").eq("empresa_id", empresa).maybeSingle()).data as any;
  const padrao = (await admin.rpc("email_pedido_modelos_padrao")).data as any;
  if (!cfgLinha?.ativo) return { enviar: false, motivo: "E-mails do pedido desligados em Parâmetros." };
  const conexao = await config(empresa);
  if (!conexao?.api_key || !conexao?.remetente_email) return { enviar: false, motivo: "Conexão de e-mail não configurada (Gestão › Integrações › E-mail)." };
  const agora = estadoDo(p);
  const { data: est } = await admin.from("pedido_email_estado").select("estado").eq("pedido_id", pedidoId).maybeSingle();
  const antes = (est as any)?.estado || null;
  let tipo = "";
  if (!antes) tipo = situacaoTipo(agora.status);
  else if (antes.status !== agora.status) tipo = agora.status === "orcamento" ? "alterado" : situacaoTipo(agora.status);
  const mud = alteracoes(antes, agora);
  if (!tipo) { if (!mud.length) return { enviar: false, motivo: "Nada mudou desde o último e-mail." }; tipo = "alterado"; }
  const modelo = { ...(padrao?.[tipo] || {}), ...(cfgLinha.modelos?.[tipo] || {}) };
  if (modelo.ativo === false) return { enviar: false, motivo: "O e-mail desta situação está desligado em Parâmetros." };
  // e-mail do decorador do cadastro
  let cliente: any = null;
  if (p.cliente_id) cliente = (await admin.from("clientes_empresas").select("nome_razao,email").eq("id", p.cliente_id).maybeSingle()).data;
  if (!cliente && p.cliente_nome) cliente = (await admin.from("clientes_empresas").select("nome_razao,email").eq("empresa_id", empresa).eq("nome_razao", p.cliente_nome).limit(1).maybeSingle()).data;
  const para = String(cliente?.email || "").trim();
  if (!EMAIL.test(para)) return { enviar: false, motivo: "O cliente não tem e-mail no Cadastro de Clientes." };
  return { enviar: true, tipo, para, cliente: cliente?.nome_razao || p.cliente_nome || "", alteracoes: mud, modelo, pedido: p, estado: agora, conexao };
}


/* ---------- o pedido dentro do e-mail (16/12/2026: no lugar do botão "Ver o pedido") ---------- */
const separarMedidas = (nome: string) => { const t = String(nome || "").replace(/\s+/g, " ").trim(); const i = t.indexOf("(L)"); return i > 0 ? [t.slice(0, i).trim(), t.slice(i).trim()] : [t, ""]; };
function pedidoHtml(o: any, valorTotal: number) {
  const ic: any[] = Array.isArray(o?.itens_comerciais) ? o.itens_comerciais : [];
  const porItem = new Map<string, any>(); ic.forEach((i) => { if (i?.item_id && !porItem.has(i.item_id)) porItem.set(i.item_id, i); });
  const dados = o?.projeto_comercial?.dados || {};
  const ambs: any[] = Array.isArray(dados.ambientes) ? dados.ambientes : [];
  const terc: any[] = Array.isArray(dados.terceirizados) ? dados.terceirizados : [];
  const grupos: { nome: string; linhas: any[] }[] = [];
  const usados = new Map<string, number>();
  const linhaItem = (id: string, q: number) => { const i = porItem.get(id) || {}; const [nome, med] = separarMedidas(i.item_nome || "Item"); const un = Number(i.valor_locacao) || 0; return { foto: i.foto_url, nome, med, q, un, total: un * q }; };
  ambs.forEach((a) => {
    const linhas: any[] = [];
    (Array.isArray(a.itens) ? a.itens : []).forEach((x: any) => { const q = Number(x.quantidade) || 0; if (!x.item_id || q <= 0) return; usados.set(x.item_id, (usados.get(x.item_id) || 0) + q); linhas.push(linhaItem(x.item_id, q)); });
    terc.filter((t) => t.ambiente_id === a.id).forEach((t) => { const q = Number(t.quantidade) || 0; const un = Number(t.valor) || 0; if (q > 0) linhas.push({ foto: t.foto, nome: String(t.nome || "Item"), med: String(t.medidas || ""), q, un, total: un * q }); });
    if (linhas.length) grupos.push({ nome: String(a.nome || "Ambiente"), linhas });
  });
  const resto: any[] = [];
  porItem.forEach((i, id) => { const tot = ic.filter((x) => x.item_id === id).reduce((s, x) => s + (Number(x.quantidade_solicitada) || 0), 0); const q = tot - (usados.get(id) || 0); if (q > 0) resto.push(linhaItem(id, q)); });
  terc.filter((t) => !ambs.some((a) => a.id === t.ambiente_id)).forEach((t) => { const q = Number(t.quantidade) || 0; const un = Number(t.valor) || 0; if (q > 0) resto.push({ foto: t.foto, nome: String(t.nome || "Item"), med: String(t.medidas || ""), q, un, total: un * q }); });
  if (resto.length) grupos.push({ nome: grupos.length ? "Outros itens" : "Itens", linhas: resto });
  const serv: any[] = (Array.isArray(dados.servicos) ? dados.servicos : []).filter((x: any) => Number(x.quantidade) > 0);

  const td = 'style="padding:8px 6px;border-bottom:1px solid #eef0f3;vertical-align:middle;font-size:13px;color:#1f2020"';
  const tdn = 'style="padding:8px 6px;border-bottom:1px solid #eef0f3;vertical-align:middle;font-size:13px;color:#1f2020;text-align:right;white-space:nowrap"';
  const foto = (u: string) => u ? `<img src="${esc(u)}" width="56" height="44" alt="" style="display:block;width:56px;height:44px;object-fit:contain;border-radius:6px;background:#f6f7f9">` : `<div style="width:56px;height:44px;border-radius:6px;background:#f3f5f6"></div>`;
  const tabelaItens = grupos.map((g) => `
    <tr><td colspan="5" style="padding:16px 6px 6px;font-size:15px;font-weight:bold;color:#1f2020;border-bottom:2px solid #1f2020">${esc(g.nome)}</td></tr>
    ${g.linhas.map((l) => `<tr><td ${td} width="62">${foto(l.foto)}</td><td ${td}>${esc(l.nome)}${l.med ? `<div style="font-size:11.5px;color:#6b6b6b;margin-top:2px">${esc(l.med)}</div>` : ""}</td><td ${tdn}>${l.q}×</td><td ${tdn}>${brl(l.un)}</td><td ${tdn}><b>${brl(l.total)}</b></td></tr>`).join("")}`).join("");
  const tabelaServ = serv.length ? `<tr><td colspan="5" style="padding:16px 6px 6px;font-size:15px;font-weight:bold;color:#1f2020;border-bottom:2px solid #1f2020">Serviços</td></tr>${serv.map((x) => { const q = Number(x.quantidade) || 0, un = Number(x.valor) || 0; return `<tr><td ${td}></td><td ${td}>${esc(x.nome || "Serviço")}${x.data ? `<div style="font-size:11.5px;color:#6b6b6b">${esc(fmtData(x.data))}${x.hora ? " " + esc(x.hora) : ""}</div>` : ""}</td><td ${tdn}>${q}×</td><td ${tdn}>${brl(un)}</td><td ${tdn}><b>${brl(un * q)}</b></td></tr>`; }).join("")}` : "";

  const v = o?.valores || {};
  const da = o?.pagamento_config?.descontosAreas || {};
  const desconto = ["locacao", "customizacao"].reduce((s, k) => s + (Number(da[k]) || 0), 0) + (Number(v.frete_desconto) || 0) + (Number(v.montagem_desconto) || 0) + (Number(o?.pagamento_config?.descontoComercial) || 0) + (Number(da.frete) || 0) + (Number(da.montagem) || 0);
  const lr = (r: string, val: string, forte = false) => `<tr><td style="padding:5px 6px;font-size:13.5px;color:${forte ? "#1f2020" : "#4f4f4f"};${forte ? "font-weight:bold;border-top:1px solid #e3e7ec;padding-top:9px" : ""}">${esc(r)}</td><td style="padding:5px 6px;font-size:13.5px;text-align:right;white-space:nowrap;${forte ? "font-weight:bold;font-size:16px;border-top:1px solid #e3e7ec;padding-top:9px" : ""}">${val}</td></tr>`;
  const locacao = Number(v.locacao) || 0, frete = Number(v.frete_bruto ?? v.frete) || 0, mont = Number(v.montagem_bruto ?? v.montagem) || 0, servicos = Number(v.servicos) || 0;
  const resumo = [locacao ? lr("Locação", brl(locacao)) : "", servicos ? lr("Serviços", brl(servicos)) : "", frete ? lr("Frete", brl(frete)) : "", mont ? lr("Montagem", brl(mont)) : "", desconto > 0.005 ? lr("Descontos", "− " + brl(desconto)) : "", lr("Total do pedido", brl(Number(v.total) || valorTotal), true)].join("");

  const parc: any[] = (Array.isArray(o?.parcelas_financeiras) ? o.parcelas_financeiras : []).filter((x: any) => Number(x.valor) > 0)
    .sort((a: any, b: any) => String(a.vencimento || "").localeCompare(String(b.vencimento || "")));
  const pagamentos = parc.length ? `<tr><td style="padding:22px 28px 0"><div style="font-size:15px;font-weight:bold;color:#1f2020;margin-bottom:6px">Pagamentos</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">${parc.map((x, i) => `<tr><td style="padding:6px;border-bottom:1px solid #eef0f3;font-size:13px">${parc.length > 1 ? `Pagamento ${i + 1} de ${parc.length}` : "Pagamento"}</td><td style="padding:6px;border-bottom:1px solid #eef0f3;font-size:13px;color:#4f4f4f">${esc(fmtData(x.vencimento) || "A combinar")}${x.metodo ? " · " + esc(x.metodo) : ""}</td><td style="padding:6px;border-bottom:1px solid #eef0f3;font-size:13px;text-align:right;white-space:nowrap">${brl(x.valor)}</td></tr>`).join("")}</table></td></tr>` : "";

  return (grupos.length || serv.length ? `<tr><td style="padding:6px 28px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">
    <tr><td></td><td style="padding:0 6px 4px;font-size:11px;color:#6b6b6b;text-transform:uppercase">Item</td><td style="padding:0 6px 4px;font-size:11px;color:#6b6b6b;text-align:right">Qtd.</td><td style="padding:0 6px 4px;font-size:11px;color:#6b6b6b;text-align:right">Valor un.</td><td style="padding:0 6px 4px;font-size:11px;color:#6b6b6b;text-align:right">Total</td></tr>
    ${tabelaItens}${tabelaServ}</table></td></tr>` : "")
    + `<tr><td style="padding:18px 28px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#fafbfc;border:1px solid #e3e7ec;border-radius:10px;padding:8px 10px">${resumo}</table></td></tr>`
    + pagamentos;
}

// Lê o tamanho da logo (PNG/JPEG) para saber se é quadrada com a arte no meio.
async function logoInfo(emp: any) {
  const url = String(emp?.logo_url || "");
  if (!url) return emp || {};
  try {
    const b = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let w = 0, h = 0;
    if (b[0] === 0x89 && b[1] === 0x50) { const v = new DataView(b.buffer); w = v.getUint32(16); h = v.getUint32(20); }
    else if (b[0] === 0xff && b[1] === 0xd8) { let i = 2; while (i < b.length) { if (b[i] !== 0xff) break; const m = b[i + 1], len = (b[i + 2] << 8) + b[i + 3]; if (m >= 0xc0 && m <= 0xc3) { h = (b[i + 5] << 8) + b[i + 6]; w = (b[i + 7] << 8) + b[i + 8]; break; } i += 2 + len; } }
    return { ...emp, quadrada: w > 0 && h > 0 && w / h < 1.6 };
  } catch (_) { return emp || {}; }
}

function preencher(txt: string, v: Record<string, string>) { return String(txt || "").replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)); }

function montarHtml(a: any, link: string, empresa: { nome?: string; logo_url?: string }) {
  const p = a.pedido, e = a.estado, o = p.observacoes || {};
  const vars: Record<string, string> = {
    cliente: a.cliente, numero: e.numero, tipo_evento: String(p.tipo_evento || ""), data_evento: fmtData(e.data_evento) + (e.data_evento_fim ? " a " + fmtData(e.data_evento_fim) : ""),
    local: e.local, data_entrega: fmtData(e.data_entrega), hora_entrega: e.hora_entrega, data_coleta: fmtData(e.data_coleta), hora_coleta: e.hora_coleta,
    valor_total: brl(e.valor_total), pre_reserva_ate: fmtData(e.pre_reserva_ate), empresa: String(empresa?.nome || ""),
  };
  const assunto = preencher(a.modelo.assunto, vars).slice(0, 200);
  const listaTxt = a.alteracoes.length ? a.alteracoes.map((x: string) => "• " + x).join("\n") : "";
  const texto = preencher(a.modelo.texto, { ...vars, alteracoes: "\u0000ALT\u0000" });
  const blocos = texto.split(/\n{2,}/).map((b) => {
    if (b.includes("\u0000ALT\u0000")) return a.alteracoes.length ? `<ul style="margin:0 0 16px;padding-left:20px">${a.alteracoes.map((x: string) => `<li style="margin:0 0 4px">${esc(x)}</li>`).join("")}</ul>` : "";
    return `<p style="margin:0 0 16px">${esc(b).replace(/\n/g, "<br>")}</p>`;
  }).join("");
  const linha = (r: string, v: string) => v ? `<tr><td style="padding:4px 12px 4px 0;color:#6b6b6b;white-space:nowrap">${esc(r)}</td><td style="padding:4px 0;color:#1f2020">${esc(v)}</td></tr>` : "";
  const nomeEmp = esc(empresa?.nome || "");
  // Logo quadrada (arte no meio, como a da Chiavari): mostra só a faixa do meio, recortada; senão a logo inteira.
  const topo = !empresa?.logo_url ? `<strong style="font-size:20px;color:#fff">${nomeEmp}</strong>`
    : (empresa as any).quadrada ? `<div style="width:240px;height:66px;overflow:hidden"><img src="${esc(empresa.logo_url)}" alt="${nomeEmp}" width="240" height="240" style="display:block;width:240px;height:240px;margin-top:-87px"></div>`
    : `<img src="${esc(empresa.logo_url)}" alt="${nomeEmp}" style="max-height:56px;max-width:240px">`;
  const html = `<!doctype html><html><body style="margin:0;background:#f3f5f6;font-family:Arial,Helvetica,sans-serif;color:#1f2020">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f5f6;padding:24px 0"><tr><td align="center">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#5a5a55;padding:20px 28px">${topo}</td></tr>
<tr><td style="padding:28px 28px 8px;font-size:15px;line-height:1.55">${blocos}</td></tr>
<tr><td style="padding:0 28px 8px"><table role="presentation" cellspacing="0" cellpadding="0" style="font-size:14px;border-top:1px solid #e3e7ec;padding-top:12px;width:100%">
${linha("Pedido", "Nº " + vars.numero)}${linha("Situação", NOMES_SITUACAO[e.status] || "")}${linha("Evento", [vars.tipo_evento, vars.data_evento].filter(Boolean).join(" · "))}${linha("Local", vars.local)}
${linha("Entrega", [vars.data_entrega, vars.hora_entrega].filter(Boolean).join(" "))}${linha("Coleta", [vars.data_coleta, vars.hora_coleta].filter(Boolean).join(" "))}${e.status === "pre_reserva" ? linha("Reserva até", vars.pre_reserva_ate) : ""}
</table></td></tr>
${pedidoHtml(o, Number(e.valor_total) || 0)}
<tr><td style="padding:0 0 24px"></td></tr>
<tr><td style="padding:16px 28px;background:#fafbfc;color:#6b6b6b;font-size:12px">Este e-mail foi enviado automaticamente para registrar o seu pedido. Para falar com a gente, é só responder.</td></tr>
</table></td></tr></table></body></html>`;
  const textoPlano = preencher(a.modelo.texto, { ...vars, alteracoes: listaTxt });
  return { assunto, html, texto: textoPlano };
}

function remetente(c: any) {
  const verificado = c.dominio_status === "verified";
  const nome = String(c.remetente_nome || "").replace(/[<>"]/g, "").trim();
  const email = verificado ? c.remetente_email : "onboarding@resend.dev";
  return { from: nome ? `${nome} <${email}>` : email, verificado };
}

async function quem(usuario: string) {
  const { data: f } = await admin.from("funcionarios_acesso").select("nome").eq("id", usuario).maybeSingle();
  if ((f as any)?.nome) return (f as any).nome;
  const { data: u } = await admin.from("usuarios").select("nome,email").eq("id", usuario).maybeSingle();
  return (u as any)?.nome || (u as any)?.email || "";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resposta({ error: "Método não permitido" }, 405);
  try {
    const authorization = req.headers.get("authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token) return resposta({ error: "Sessão necessária" }, 401);
    const { data: { user }, error: erroUser } = await admin.auth.getUser(token);
    if (erroUser || !user) return resposta({ error: "Sessão inválida" }, 401);
    if (await segundaEtapaPendente(authorization)) return resposta({ error: MENSAGEM_2FA }, 403);
    const body = await req.json().catch(() => ({}));
    const empresa = String(body.empresa_id || "");
    if (!UUID.test(empresa)) return resposta({ error: "Pedido inválido" }, 400);
    const { data: membro } = await admin.from("usuarios_empresas").select("user_id").eq("user_id", user.id).eq("empresa_id", empresa).maybeSingle();
    if (!membro) return resposta({ error: "Sem acesso a esta empresa" }, 403);
    const acao = String(body.action || "");

    if (acao === "config_salvar" || acao === "dominio_verificar") {
      if (!(await pode(empresa, user.id, "configuracoes.integracoes.email.editar"))) return resposta({ error: "Você não tem permissão para configurar o e-mail." }, 403);
      let c = await config(empresa) || { empresa_id: empresa };
      if (acao === "config_salvar") {
        const nome = String(body.remetente_nome || "").trim().slice(0, 80);
        const email = String(body.remetente_email || "").trim().toLowerCase();
        const resp = String(body.responder_para || "").trim().toLowerCase();
        if (!nome) return resposta({ error: "Informe o nome que aparece como remetente." }, 400);
        if (!EMAIL.test(email)) return resposta({ error: "E-mail do remetente inválido." }, 400);
        if (!EMAIL.test(resp)) return resposta({ error: "E-mail para receber as respostas inválido." }, 400);
        const novaChave = String(body.api_key || "").trim();
        if (novaChave && !/^re_[A-Za-z0-9_]{10,}$/.test(novaChave)) return resposta({ error: "A chave do Resend começa com \"re_\". Confira se copiou a chave inteira." }, 400);
        const chave = novaChave || (c.api_key ? await decifrar(c.api_key, ctxChave(empresa)) : "");
        if (!chave) return resposta({ error: "Cole a chave de API do Resend." }, 400);
        const dominio = email.split("@")[1];
        // Chave "Sending access" (só envio) não lê os domínios: salva sem eles; para verificar o domínio precisa de "Full access".
        let restrita = false, lista: any = null;
        try { lista = await resend(chave, "/domains"); } catch (e: any) { if (e?.restrita) restrita = true; else throw e; }
        // E-mail de provedor público (gmail, hotmail…) não tem domínio para verificar: salva assim mesmo e os
        // e-mails saem do remetente de teste do Resend (que só entrega no e-mail da própria conta Resend).
        let dom = (lista?.data || []).find((d: any) => String(d.name).toLowerCase() === dominio);
        let sit = { status: "sem_dominio", registros: [] as any[] };
        if (restrita) { dom = null; sit = { status: PUBLICOS.test(dominio) ? "sem_dominio" : "chave_restrita", registros: [] }; }
        else if (!PUBLICOS.test(dominio)) {
          try { if (!dom) dom = await resend(chave, "/domains", "POST", { name: dominio }); sit = await situacaoDominio(chave, dom.id); }
          catch (e) { console.warn("domínio", e); dom = null; }
        } else dom = null;
        const linha: any = { empresa_id: empresa, provedor: "resend", remetente_nome: nome, remetente_email: email, responder_para: resp,
          dominio, dominio_id: dom?.id || null, dominio_status: sit.status, dominio_registros: sit.registros, atualizado_em: new Date().toISOString(), atualizado_por: user.id,
          verificado_em: sit.status === "verified" ? new Date().toISOString() : null };
        if (novaChave) { linha.api_key = await cifrar(novaChave, ctxChave(empresa)); linha.api_key_mascara = novaChave.slice(0, 5) + "••••" + novaChave.slice(-4); }
        const { error } = await admin.from("email_config").upsert(linha, { onConflict: "empresa_id" });
        if (error) throw new Error(error.message);
        return resposta({ ok: true, dominio, status: sit.status, registros: sit.registros });
      }
      if (!c.api_key || !c.dominio_id) return resposta({ error: "Salve a conexão antes de verificar o domínio." }, 400);
      const chave = await decifrar(c.api_key, ctxChave(empresa));
      await resend(chave, "/domains/" + c.dominio_id + "/verify", "POST").catch(() => null);
      const sit = await situacaoDominio(chave, c.dominio_id);
      await admin.from("email_config").update({ dominio_status: sit.status, dominio_registros: sit.registros, verificado_em: sit.status === "verified" ? new Date().toISOString() : null }).eq("empresa_id", empresa);
      return resposta({ ok: true, status: sit.status, registros: sit.registros });
    }

    // Pedido de exemplo montado pelo mesmo código do envio (visualização em Parâmetros e "Enviar teste").
    const exemplo = async (tipo: string, modeloTela: any) => {
      // Como o cliente recebe: o mesmo montarHtml do envio, com um pedido de exemplo e o modelo que está na tela.
      const padrao = (await admin.rpc("email_pedido_modelos_padrao")).data as any;
      if (!padrao?.[tipo]) throw new Error("Tipo de e-mail inválido");
      const salvo = (await admin.from("email_pedido_config").select("modelos").eq("empresa_id", empresa).maybeSingle()).data as any;
      const modelo = { ...padrao[tipo], ...(salvo?.modelos?.[tipo] || {}), ...(modeloTela && typeof modeloTela === "object" ? { assunto: String(modeloTela.assunto ?? ""), texto: String(modeloTela.texto ?? "") } : {}) };
      const hoje = new Date(); const d = (n: number) => new Date(hoje.getTime() + n * 86400000).toISOString().slice(0, 10);
      const status = ({ criado: "orcamento", pre_reserva: "pre_reserva", reservado: "aprovado", alterado: "aprovado", cancelado: "cancelado" } as any)[tipo];
      const estado = { status, numero: "1234", data_evento: d(45), data_evento_fim: "", data_entrega: d(44), hora_entrega: "08:00", data_coleta: d(46), hora_coleta: "10:00",
        local: "Espaço Jardim das Flores", valor_total: 18750, pre_reserva_ate: d(10), itens: {} };
      const alt = tipo === "alterado" ? [`Data do evento: ${fmtData(d(40))} → ${fmtData(d(45))}`, `Entrega: ${fmtData(d(39))} 08:00 → ${fmtData(d(44))} 08:00`, "Incluído: 40× Cadeira Tiffany Transparente", "Mesa Nice Retangular: 4 → 6", `Valor total: ${brl(16900)} → ${brl(18750)}`] : [];
      // Itens de verdade do cadastro (com foto), divididos em dois ambientes, para o exemplo parecer um pedido real.
      const { data: amostra } = await admin.from("itens").select("id,descricao_total,produto,foto_url").eq("empresa_id", empresa).eq("ativo", true).in("tipo", ["Kit", "Item"]).not("foto_url", "is", null).limit(5);
      const qtds = [2, 1, 40, 6, 2];
      // Empresa sem móveis com foto: completa com móveis fictícios (só para a visualização).
      const ficticios = [["Sofá Linho Off White (L) 2.20 m (A) 0.80 m (P) 0.90 m"], ["Poltrona Veludo Verde (L) 0.80 m (A) 0.85 m (P) 0.80 m"], ["Cadeira Tiffany Transparente (L) 0.40 m (A) 0.90 m (P) 0.45 m"], ["Mesa Retangular Madeira (L) 2.20 m (A) 0.76 m (P) 1.00 m"], ["Aparador Laca Branco (L) 1.80 m (A) 0.85 m (P) 0.45 m"]];
      const fontes: any[] = [...(amostra || []).map((it: any) => ({ id: it.id, nome: it.descricao_total || it.produto, foto: it.foto_url })),
        ...ficticios.map(([nome], i) => ({ id: "exemplo-" + i, nome, foto: null }))].slice(0, 5);
      const ic = fontes.map((it: any, i: number) => ({ item_id: it.id, item_nome: it.nome, foto_url: it.foto, quantidade_solicitada: qtds[i] || 1, valor_locacao: [380, 290, 18, 95, 150][i] || 100 }));
      const locacao = ic.reduce((t: number, x: any) => t + x.valor_locacao * x.quantidade_solicitada, 0);
      const total = locacao + 950 + 1200 - 300;
      estado.valor_total = total;
      const obs = {
        itens_comerciais: ic,
        projeto_comercial: { dados: { ambientes: [
          { id: "a1", nome: "Lounge", itens: ic.slice(0, 2).map((x: any) => ({ item_id: x.item_id, quantidade: x.quantidade_solicitada })) },
          { id: "a2", nome: "Mesa de convidados", itens: ic.slice(2).map((x: any) => ({ item_id: x.item_id, quantidade: x.quantidade_solicitada })) }] } },
        valores: { locacao, frete_bruto: 950, montagem_bruto: 1200, total },
        pagamento_config: { descontosAreas: { locacao: 300 } },
        parcelas_financeiras: [{ valor: Math.round(total * 0.5 * 100) / 100, vencimento: d(2), metodo: "PIX" }, { valor: Math.round(total * 0.5 * 100) / 100, vencimento: d(30), metodo: "PIX" }],
      };
      const a = { cliente: "Marina Albuquerque", modelo, estado, alteracoes: alt, pedido: { tipo_evento: "Casamento", observacoes: obs } };
      const emp = (await admin.from("empresas").select("nome,logo_url").eq("id", empresa).maybeSingle()).data || {};
      const c = await config(empresa);
      const m = montarHtml(a, "", await logoInfo(emp));
      const nome = String(c?.remetente_nome || (emp as any)?.nome || "Sua empresa");
      return { assunto: m.assunto, html: m.html, texto: m.texto, de: `${nome} <${c?.remetente_email || "pedidos@suaempresa.com.br"}>`, responder: c?.responder_para || "", para: "Marina Albuquerque <cliente@exemplo.com.br>" };
    };
    if (acao === "modelo_previa") return resposta(await exemplo(String(body.tipo || "criado"), body.modelo));

    if (acao === "teste") {
      if (!(await pode(empresa, user.id, "configuracoes.integracoes.email.editar")) && !(await pode(empresa, user.id, "configuracoes.empresa.editar")))
        return resposta({ error: "Você não tem permissão para mandar o teste." }, 403);
      const c = await config(empresa);
      if (!c?.api_key) return resposta({ error: "Configure a conexão em Gestão › Integrações › E-mail." }, 400);
      const para = String(body.para || c.remetente_email || user.email || "").trim();
      if (!EMAIL.test(para)) return resposta({ error: "E-mail de destino inválido." }, 400);
      const { from, verificado } = remetente(c);
      const chave = await decifrar(c.api_key, ctxChave(empresa));
      const ex = await exemplo(String(body.tipo || "reservado"), null);
      const r = await resend(chave, "/emails", "POST", { from, to: [para], reply_to: c.responder_para || undefined,
        subject: "[Teste] " + ex.assunto, html: ex.html, text: ex.texto });
      return resposta({ ok: true, id: r.id, para, verificado });
    }


    if (acao === "previa" || acao === "enviar") {
      const pedidoId = String(body.pedido_id || "");
      if (!UUID.test(pedidoId)) return resposta({ error: "Pedido inválido" }, 400);
      if (!(await pode(empresa, user.id, acao === "enviar" ? "comercial.pedidos.editar" : "comercial.pedidos.visualizar"))) return resposta({ error: "Sem permissão" }, 403);
      const a: any = await analisar(empresa, pedidoId);
      if (!a.enviar) return resposta({ enviar: false, motivo: a.motivo });
      const empresaDoc = a.pedido.observacoes?.empresa_snapshot || (await admin.from("empresas").select("nome,logo_url").eq("id", empresa).maybeSingle()).data || {};
      const link = /^https?:\/\//i.test(String(body.link || "")) ? String(body.link) : "";
      const m = montarHtml(a, link, await logoInfo(empresaDoc));
      const { verificado } = remetente(a.conexao);
      if (acao === "previa") return resposta({ enviar: true, tipo: a.tipo, para: a.para, cliente: a.cliente, assunto: m.assunto, alteracoes: a.alteracoes, verificado });
      const chave = await decifrar(a.conexao.api_key, ctxChave(empresa));
      const nome = await quem(user.id);
      let r: any = null, erro = "";
      try { r = await resend(chave, "/emails", "POST", { from: remetente(a.conexao).from, to: [a.para], reply_to: a.conexao.responder_para || undefined, subject: m.assunto, html: m.html, text: m.texto }); }
      catch (e) { erro = e instanceof Error ? e.message : String(e); }
      await admin.from("email_envios").insert({ empresa_id: empresa, pedido_id: pedidoId, tipo: a.tipo, para: a.para, assunto: m.assunto, corpo_html: m.html,
        alteracoes: a.alteracoes, status: erro ? "erro" : "enviado", provedor_id: r?.id || null, erro: erro || null, criado_por: user.id, criado_por_nome: nome });
      if (erro) return resposta({ error: erro }, 502);
      await admin.from("pedido_email_estado").upsert({ pedido_id: pedidoId, empresa_id: empresa, estado: a.estado, enviado_em: new Date().toISOString() }, { onConflict: "pedido_id" });
      return resposta({ ok: true, para: a.para, tipo: a.tipo, verificado });
    }
    return resposta({ error: "Ação desconhecida" }, 400);
  } catch (e) {
    console.error(e);
    return resposta({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
