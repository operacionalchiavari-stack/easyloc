// E-mail do fechamento do mês da Central de Metas (18/12/2026).
//  fechamento    chamada pelo banco quando um mês é fechado (cabeçalho x-app-push-segredo): manda o resumo para os e-mails
//                de Parâmetros › E-mails › Fechamento do mês (Central de Metas)
//  previa        (login) o HTML do e-mail de um mês fechado (o último, se nenhum for escolhido) ou de exemplo
//  enviar_agora  (login) manda agora, como teste, para os e-mails da tela
// Dados: o retrato gravado no fechamento (central_fechamentos.dados), o mesmo que a tela Distribuição mostra.
// Envio: a conexão de e-mail da empresa (Gestão › Integrações › E-mail, Resend).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.93.3";
import { segundaEtapaPendente, MENSAGEM_2FA } from "../_shared/dois-fatores.ts";
import { decifrar } from "../_shared/cofre.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const resposta = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f-]{36}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as any)[c]);
const num = (v: unknown) => Number(v) || 0;
const brl = (v: unknown) => num(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (m: string) => { const [a, n] = String(m).split("-"); return `${MESES[Number(n) - 1] || ""} de ${a}`; };
const dataHora = (v: unknown) => v ? new Date(String(v)).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

async function resend(chave: string, corpo: unknown) {
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + chave, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = String(d?.message || d?.error || r.statusText);
    if (/only send testing emails to your own email address/i.test(msg)) throw new Error("Sem domínio próprio, o Resend só entrega no e-mail da conta Resend.");
    throw new Error("Resend: " + msg);
  }
  return d;
}
async function conexao(empresa: string) {
  const { data: c } = await admin.from("email_config").select("*").eq("empresa_id", empresa).maybeSingle();
  if (!(c as any)?.api_key || !(c as any)?.remetente_email) return null;
  const chave = await decifrar((c as any).api_key, `email:${empresa}:api_key`);
  const verificado = (c as any).dominio_status === "verified";
  const nome = String((c as any).remetente_nome || "").replace(/[<>"]/g, "").trim();
  const email = verificado ? (c as any).remetente_email : "onboarding@resend.dev";
  return { chave, from: nome ? `${nome} <${email}>` : email, reply: (c as any).responder_para || undefined };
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

/* ---------- pedaços do e-mail (mesmo visual dos relatórios do Financeiro) ---------- */
const secao = (titulo: string, corpo: string, nota = "") => `<tr><td style="padding:20px 28px 0"><div style="font-size:16px;font-weight:bold;color:#1f2020;margin:0 0 8px">${esc(titulo)}</div>${nota ? `<div style="font-size:12.5px;color:#6b6b6b;margin:-4px 0 8px">${esc(nota)}</div>` : ""}${corpo}</td></tr>`;
function cartoes(itens: { rotulo: string; valor: string; sub?: string; cor?: string }[]) {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>${itens.map((c) => `<td style="padding:4px;width:${Math.floor(100 / itens.length)}%;vertical-align:top"><div style="border:1px solid #e3e7ec;border-radius:10px;padding:10px 12px;background:#fafbfc">
    <div style="font-size:11.5px;color:#6b6b6b">${esc(c.rotulo)}</div><div style="font-size:18px;font-weight:bold;color:${c.cor || "#1f2020"};margin-top:2px;white-space:nowrap">${c.valor}</div>${c.sub ? `<div style="font-size:11.5px;color:#6b6b6b;margin-top:2px">${esc(c.sub)}</div>` : ""}</div></td>`).join("")}</tr></table>`;
}
function tabela(cab: string[], linhas: string[][], alinhar: ("l" | "r")[] = [], rodape: string[] | null = null) {
  if (!linhas.length) return `<div style="font-size:13px;color:#6b6b6b;padding:6px 0">Ninguém neste mês.</div>`;
  const a = (i: number) => (alinhar[i] === "r" ? "right" : "left");
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">
    <tr>${cab.map((c, i) => `<td style="padding:5px 6px;font-size:11px;color:#6b6b6b;text-transform:uppercase;border-bottom:1px solid #e3e7ec;text-align:${a(i)}">${esc(c)}</td>`).join("")}</tr>
    ${linhas.map((l) => `<tr>${l.map((c, i) => `<td style="padding:6px;font-size:13px;color:#1f2020;border-bottom:1px solid #f0f2f5;text-align:${a(i)};${alinhar[i] === "r" ? "white-space:nowrap" : ""}">${c}</td>`).join("")}</tr>`).join("")}
    ${rodape ? `<tr>${rodape.map((c, i) => `<td style="padding:7px 6px;font-size:13px;font-weight:bold;color:#1f2020;border-top:1px solid #e3e7ec;text-align:${a(i)};white-space:nowrap">${c}</td>`).join("")}</tr>` : ""}</table>`;
}
function moldura(empresa: any, quadrada: boolean, titulo: string, subtitulo: string, corpo: string) {
  const nome = esc(empresa?.nome || "");
  const logo = !empresa?.logo_url ? `<strong style="font-size:20px;color:#fff">${nome}</strong>`
    : quadrada ? `<div style="width:220px;height:60px;overflow:hidden"><img src="${esc(empresa.logo_url)}" alt="${nome}" width="220" height="220" style="display:block;width:220px;height:220px;margin-top:-80px"></div>`
    : `<img src="${esc(empresa.logo_url)}" alt="${nome}" style="max-height:52px;max-width:220px">`;
  return `<!doctype html><html><body style="margin:0;background:#f3f5f6;font-family:Arial,Helvetica,sans-serif;color:#1f2020">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f5f6;padding:24px 0"><tr><td align="center">
<table role="presentation" width="640" cellspacing="0" cellpadding="0" style="max-width:640px;width:100%;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#5a5a55;padding:18px 28px"><table role="presentation" width="100%"><tr><td>${logo}</td><td align="right" style="color:#fff;font-size:12px;opacity:.85">Central de Metas</td></tr></table></td></tr>
<tr><td style="padding:24px 28px 0"><div style="font-size:21px;font-weight:bold;color:#1f2020">${esc(titulo)}</div><div style="font-size:13.5px;color:#6b6b6b;margin-top:4px">${esc(subtitulo)}</div></td></tr>
${corpo}
<tr><td style="padding:24px 28px;color:#6b6b6b;font-size:12px">E-mail automático da Central de Metas${nome ? " da " + nome : ""}. Os valores são os gravados no fechamento do mês. Para mudar quem recebe: Parâmetros › E-mails.</td></tr>
</table></td></tr></table></body></html>`;
}

// O corpo do e-mail a partir do retrato do fechamento
function montar(f: { mes: string; fechado_em?: string; fechado_por?: string; dados: any }) {
  const d = f.dados || {};
  const pessoas = [...(d.funcionariosEstofados || []).map((p: any) => ({ ...p, grupo: "Estofados" })), ...(d.funcionariosEstrutura || []).map((p: any) => ({ ...p, grupo: "Estrutura · pintura" }))];
  const eventos = num(d.eventosEstofados) + num(d.eventosEstrutura), os = num(d.osEstofados) + num(d.osEstrutura);
  // por setor: o dinheiro de cada grupo é dividido igualmente entre as pessoas
  const setores = new Map<string, any>();
  for (const p of pessoas) {
    const k = p.setor || "Sem setor";
    const s = setores.get(k) || { setor: k, grupo: p.grupo, pessoas: 0, calculado: 0, pago: 0 };
    s.pessoas++; s.calculado += num(p.valorCalculadoFechado); s.pago += num(p.valorPagoFechado);
    setores.set(k, s);
  }
  const linhasSetor = [...setores.values()].map((s) => [`<b>${esc(s.setor)}</b><br><span style="font-size:11.5px;color:#6b6b6b">${esc(s.grupo)}</span>`, String(s.pessoas), brl(s.calculado), `<b>${brl(s.pago)}</b>`]);
  if (d.nomeSupervisor) linhasSetor.push([`<b>Supervisão</b><br><span style="font-size:11.5px;color:#6b6b6b">${esc(num(d.percentualSupervisor))}% do que a equipe recebe</span>`, "1", brl(d.valorCalculadoSupervisor), `<b>${brl(d.valorPagoSupervisor)}</b>`]);
  const linhasPessoa = pessoas.map((p) => [`<b>${esc(p.nome)}</b><br><span style="font-size:11.5px;color:#6b6b6b">${esc(p.setor || "")}${p.aptoBonus === false && p.motivoBonus ? " · " + esc(p.motivoBonus) : ""}</span>`, brl(p.valorCalculadoFechado), brl(p.tetoBonus), `<b>${brl(p.valorPagoFechado)}</b>${p.limitadoPeloTeto ? `<br><span style="font-size:11px;color:#8a5a00">limitado pelo teto</span>` : ""}`]);
  if (d.nomeSupervisor) linhasPessoa.push([`<b>${esc(d.nomeSupervisor)}</b><br><span style="font-size:11.5px;color:#6b6b6b">Supervisão</span>`, brl(d.valorCalculadoSupervisor), brl(d.tetoSupervisor), `<b>${brl(d.valorPagoSupervisor)}</b>`]);
  const totalPessoas = pessoas.length + (d.nomeSupervisor ? 1 : 0);
  const corpo =
    secao("Resumo", cartoes([
      { rotulo: "Bônus do mês", valor: brl(d.totalGeral), cor: "#1f7a44", sub: `${totalPessoas} ${totalPessoas === 1 ? "pessoa" : "pessoas"}` },
      { rotulo: "Comissão dos eventos", valor: brl(eventos), sub: "Locação × complexidade × comissão" },
      { rotulo: "Comissão das O.S.", valor: brl(os), sub: "Reposição × quantidade × comissão" },
    ])) +
    secao("Quanto vai para cada setor", tabela(["Setor", "Pessoas", "Calculado", "A receber"], linhasSetor, ["l", "r", "r", "r"]), "O dinheiro de cada grupo é dividido igualmente entre as pessoas; cada uma recebe no máximo 25% do salário.") +
    secao("Por pessoa", tabela(["Pessoa", "Calculado", "Teto", "A receber"], linhasPessoa, ["l", "r", "r", "r"], ["Total", "", "", brl(d.totalGeral)]));
  const titulo = `Bônus de ${nomeMes(f.mes)} fechado`;
  const sub = [f.fechado_em ? "Fechado em " + dataHora(f.fechado_em) : "", f.fechado_por ? "por " + f.fechado_por : ""].filter(Boolean).join(" ");
  return { titulo, sub, corpo, assunto: `Central de Metas: bônus de ${nomeMes(f.mes)} fechado · ${brl(d.totalGeral)}` };
}

function exemplo(mes: string) {
  const p = (nome: string, setor: string, sal: number, calc: number, pago: number) => ({ nome, setor, salarioBruto: sal, tetoBonus: sal * 0.25, valorCalculadoFechado: calc, valorPagoFechado: pago, aptoBonus: true, limitadoPeloTeto: pago < calc });
  return { mes, fechado_em: new Date().toISOString(), fechado_por: "Exemplo", dados: {
    eventosEstofados: 1840.5, osEstofados: 620, eventosEstrutura: 1210.3, osEstrutura: 410,
    funcionariosEstofados: [p("Ana Martins", "Costura", 2400, 615.13, 600), p("Beatriz Lima", "Costura", 2200, 615.13, 550), p("Carla Souza", "Forração", 2600, 615.13, 615.13)],
    funcionariosEstrutura: [p("Lucas Santos", "Solda", 2800, 540.1, 540.1), p("Rafael Costa", "Acabamento e Pintura", 2500, 540.1, 540.1)],
    nomeSupervisor: "Clara Souza", percentualSupervisor: 10, valorCalculadoSupervisor: 284.53, valorPagoSupervisor: 284.53, tetoSupervisor: 1500, totalGeral: 3129.86 } };
}

async function empresaInfo(empresa: string) {
  const { data } = await admin.from("empresas").select("nome,logo_url").eq("id", empresa).maybeSingle();
  return { empresa: data || {}, quadrada: await logoQuadrada((data as any)?.logo_url || "") };
}
async function registrarEEnviar(empresa: string, referencia: string, emails: string[], html: string, assunto: string, por: string | null) {
  const { error: e1 } = await admin.from("fin_relatorios_envios").insert({ empresa_id: empresa, tipo: "metas_fechamento", referencia, para: emails, assunto, criado_por: por });
  if (e1) { if (/duplicate|unique/i.test(e1.message)) return { pulado: true }; throw new Error(e1.message); }
  try {
    const cx = await conexao(empresa);
    if (!cx) throw new Error("Conexão de e-mail não configurada (Gestão › Integrações › E-mail).");
    await resend(cx.chave, { from: cx.from, to: emails, reply_to: cx.reply, subject: assunto, html });
    await admin.from("fin_relatorios_envios").update({ status: "enviado" }).eq("empresa_id", empresa).eq("tipo", "metas_fechamento").eq("referencia", referencia);
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await admin.from("fin_relatorios_envios").update({ status: "erro", erro: msg }).eq("empresa_id", empresa).eq("tipo", "metas_fechamento").eq("referencia", referencia);
    throw e;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resposta({ error: "Método não permitido" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const empresa = String(body.empresa_id || "");
    if (!UUID.test(empresa)) return resposta({ error: "Pedido inválido" }, 400);

    if (body.action === "fechamento") {
      const seg = Deno.env.get("APP_PUSH_SEGREDO") || "";
      if (!seg || req.headers.get("x-app-push-segredo") !== seg) return resposta({ error: "Não autorizado" }, 401);
      const { data: cfg } = await admin.from("central_email_config").select("*").eq("empresa_id", empresa).maybeSingle();
      const emails = ((cfg as any)?.emails || []) as string[];
      if (!(cfg as any)?.ativo || !emails.length) return resposta({ ok: true, pulado: "desligado" });
      const { data: f } = await admin.from("central_fechamentos").select("*").eq("empresa_id", empresa).eq("id", String(body.fechamento_id || "")).maybeSingle();
      if (!f) return resposta({ error: "Fechamento não encontrado" }, 404);
      const info = await empresaInfo(empresa), m = montar(f as any);
      return resposta(await registrarEEnviar(empresa, (f as any).id, emails, moldura(info.empresa, info.quadrada, m.titulo, m.sub, m.corpo), m.assunto, null));
    }

    const authorization = req.headers.get("authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token) return resposta({ error: "Sessão necessária" }, 401);
    const { data: { user }, error: eu } = await admin.auth.getUser(token);
    if (eu || !user) return resposta({ error: "Sessão inválida" }, 401);
    if (await segundaEtapaPendente(authorization)) return resposta({ error: MENSAGEM_2FA }, 403);
    const pode = async (k: string) => (await admin.rpc("funcionario_pode", { p_empresa: empresa, p_usuario: user.id, p_chave: k })).data === true;
    if (!(await pode("configuracoes.empresa.editar")) && !(await pode("rh.colaboradores.visualizar"))) return resposta({ error: "Sem acesso" }, 403);

    // o fechamento escolhido, o último fechado, ou um exemplo
    let f: any = null;
    if (!body.exemplo) {
      let q = admin.from("central_fechamentos").select("*").eq("empresa_id", empresa);
      q = body.mes ? q.eq("mes", String(body.mes)) : q.order("mes", { ascending: false }).limit(1);
      const { data } = await q;
      f = (data || [])[0] || null;
    }
    const ehExemplo = !f;
    if (!f) f = exemplo(new Date().toISOString().slice(0, 7));
    const info = await empresaInfo(empresa), m = montar(f);
    const html = moldura(info.empresa, info.quadrada, m.titulo, m.sub, m.corpo);
    if (body.action === "previa") return resposta({ assunto: m.assunto, html, mes: f.mes, exemplo: ehExemplo });
    if (body.action === "enviar_agora") {
      const emails = [...new Set(((body.emails || []) as string[]).map((e) => String(e).trim().toLowerCase()).filter((e) => EMAIL.test(e)))];
      if (!emails.length) return resposta({ error: "Coloque pelo menos um e-mail." }, 400);
      await registrarEEnviar(empresa, "teste:" + new Date().toISOString(), emails, html, "[Teste] " + m.assunto, user.id);
      return resposta({ ok: true, para: emails, mes: f.mes, exemplo: ehExemplo });
    }
    return resposta({ error: "Ação desconhecida" }, 400);
  } catch (e) {
    console.error(e);
    return resposta({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
