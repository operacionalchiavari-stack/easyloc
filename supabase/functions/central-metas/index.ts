// @ts-nocheck
// Central de Metas, bônus da Operação, Premiações e Meu Bônus sem as planilhas do Google (nov/2026).
// Substitui o projeto "central" do servidor antigo (api/_gas/projetos/central). As telas continuam chamando as
// mesmas funções (mesmos nomes e respostas); o navegador manda { fn, args } e esta função responde.
// Fontes: Cadastro de Funcionários (salário pelo cofre), Controle RH (controle_rh_ocorrencias), O.S do acervo
// (acervo_os), pedidos + complexidade (central_eventos_mes + js/shared/complexidade.js, cópia em _shared),
// escala do cronograma (operacao_etapas), teto de gastos (almox_teto_gastos) e as tabelas central_*.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.93.3";
import { segundaEtapaPendente, MENSAGEM_2FA } from "../_shared/dois-fatores.ts";
import { abrirRh, indice } from "../_shared/cofre.ts";
import "../_shared/complexidade.js";

const CX = (globalThis as any).CXRegras;
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const URL_SB = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const admin = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const responder = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const TZ = "America/Sao_Paulo";

/* ---------------- utilidades ---------------- */
const texto = (v: any) => String(v ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const num = (v: any) => { const n = Number(v); return isFinite(n) ? n : 0; };
const r2 = (v: number) => Math.round(v * 100) / 100;
const mesHoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
const mesDe = (iso: any) => iso ? new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso)).slice(0, 7) : "";
const dataBR = (iso: any) => { if (!iso) return ""; const d = String(iso).slice(0, 10).split("-"); return d.length === 3 ? `${d[2]}/${d[1]}/${d[0]}` : String(iso); };
const dataHoraBR = (iso: any) => iso ? new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, dateStyle: "short", timeStyle: "short" }).format(new Date(iso)).replace(",", "") : "";
function validarMes(m: any, bloquearFuturo = false) {
  const mes = String(m || "").trim();
  if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error("Mês inválido.");
  if (bloquearFuturo && mes > mesHoje()) throw new Error("Não é possível fechar um mês futuro.");
  return mes;
}
const limitesMes = (mes: string) => { const [a, m] = mes.split("-").map(Number); const fim = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`; return { ini: `${mes}-01`, fim }; };
async function sel(q: any) { const { data, error } = await q; if (error) throw new Error(error.message); return data; }
async function rpc(nome: string, args: any, cliente = admin) { const { data, error } = await cliente.rpc(nome, args); if (error) throw new Error(error.message); return data; }

// (09/12/2026) Setores vêm do cadastro de cada empresa (Parâmetros > Recursos humanos > Setores, rh_cadastro_opcoes
// tipo "setor", ativos, na ordem cadastrada). Nada de lista fixa no código. O Almoxarifado tem indicadores próprios
// (contagem e assertividade) e por isso fica fora da lista de produção; só aparece se estiver cadastrado.
const ehAlmox = (s: any) => setorChave(s) === setorChave("Almoxarifado");
async function setoresCadastrados(emp: string) {
  const linhas = await sel(admin.from("rh_cadastro_opcoes").select("nome,ordem,grupo_comissao").eq("empresa_id", emp).eq("tipo", "setor").eq("ativo", true)
    .order("ordem", { ascending: true, nullsFirst: false }).order("nome"));
  const vistos = new Set<string>(), lista: string[] = [], grupos: Record<string, string> = {};
  for (const l of linhas || []) {
    const n = String(l.nome || "").trim(), k = setorChave(n); if (!n || vistos.has(k)) continue;
    vistos.add(k); lista.push(n); if (l.grupo_comissao) grupos[k] = l.grupo_comissao;
  }
  return { lista, grupos };
}
const setoresProducao = (ctx: any): string[] => (ctx.cfg?.setores || []).filter((s: string) => !ehAlmox(s));
function setorChave(v: any) {
  const s = texto(v);
  if (s.includes("marcenaria")) return "marcenaria";
  if (s.includes("acabamento") || s.includes("pintura")) return "acabamento e pintura";
  if (s.includes("solda")) return "solda";
  if (s.includes("costura")) return "costura";
  if (s.includes("forracao")) return "forracao";
  if (s.includes("limpeza") && s.includes("estof")) return "limpeza de estofados";
  return s;
}
// Nome do setor como está cadastrado na empresa (ou o próprio texto, se não estiver).
const nomeSetor = (ctx: any, v: any) => (ctx.cfg?.setores || []).find((s: string) => setorChave(s) === setorChave(v)) || v;
// Grupo da comissão (estofados / estrutura) marcado no cadastro do setor (Parâmetros > Recursos humanos > Setores).
function grupoDoSetor(ctx: any, setor: any) {
  return (ctx.cfg?.gruposSetor || {})[setorChave(setor)] || "";
}
const ehSupervisor = (cargo: any) => { const c = texto(cargo); return c.includes("supervisor") && c.includes("departamento de manutencao"); };

/* ---------------- configuração ---------------- */
const OPERACAO_EQUIPES = [
  { chave: "triagem", nome: "Triagem", etapas: ["triagem"], indicativos: "internos" },
  { chave: "carregamento", nome: "Carregamento", etapas: ["carregamento"], indicativos: "carregamento" },
  { chave: "montagem", nome: "Montagem", etapas: ["montagem", "desmontagem"], indicativos: "externos" },
];
function operacaoPadrao() {
  return {
    percentual: { triagem: 0.3, carregamento: 0.3, montagem: 0.5 },
    scorePadrao: { triagem: 50, carregamento: 50, montagem: 50 },
    descontoPercentual: 5, tetoDescontoItem: 0, tetoSalario: 25,
    metasCarregamento: [{ nome: "Itens esquecidos", meta: 3 }, { nome: "Itens sem capa de proteção", meta: 4 }, { nome: "Itens danificados", meta: 5 }],
    indicativos: { internos: [{ nome: "Itens danificados", meta: 5 }], externos: [{ nome: "Itens danificados", meta: 5 }] },
    membros: { triagem: [], carregamento: [], montagem: [] },
    setoresRH: { triagem: [], carregamento: [], montagem: [] }, extras: [],
  };
}
function configPadrao() {
  return {
    metasRH: { atraso: 0, semUniforme: 0, semEpi: 0, usoCelular: 0, falta: 0, advertencia: 0, ausenciaJornada: 0 },
    comissoes: { estofados: 0, pintura: 0, supervisao: 0, os: {} as Record<string, number> },
    almoxarifado: { metaContagem: 100, metaAssertividade: 85, percentualBonus: 0 },
    operacao: operacaoPadrao(),
  };
}
async function lerConfig(emp: string) {
  const linha = await sel(admin.from("central_config").select("config").eq("empresa_id", emp).maybeSingle());
  const salvo = linha?.config || {}, p = configPadrao();
  const op = { ...p.operacao, ...(salvo.operacao || {}) };
  for (const k of ["percentual", "scorePadrao", "membros", "setoresRH", "indicativos"]) op[k] = { ...p.operacao[k], ...((salvo.operacao || {})[k] || {}) };
  if (!Array.isArray(op.metasCarregamento)) op.metasCarregamento = p.operacao.metasCarregamento;
  if (!Array.isArray(op.extras)) op.extras = [];
  return {
    metasRH: { ...p.metasRH, ...(salvo.metasRH || {}) },
    comissoes: { ...p.comissoes, ...(salvo.comissoes || {}), os: { ...((salvo.comissoes || {}).os || {}) } },
    almoxarifado: { ...p.almoxarifado, ...(salvo.almoxarifado || {}) },
    operacao: op,
    ...(await setoresCadastrados(emp).then((r) => ({ setores: r.lista, gruposSetor: r.grupos }))),
  };
}
async function gravarConfig(ctx: any, parte: Record<string, any>) {
  const linha = await sel(admin.from("central_config").select("config").eq("empresa_id", ctx.emp).maybeSingle());
  const config = { ...(linha?.config || {}), ...parte };
  await sel(admin.from("central_config").upsert({ empresa_id: ctx.emp, config, atualizado_em: new Date().toISOString(), atualizado_por: ctx.user?.id || null }));
}

/* ---------------- dados ---------------- */
async function funcionarios(emp: string) {
  const lista = await sel(admin.from("funcionarios_acesso").select("id,nome,setor,cargo,cpf,salario_bruto,salario_cifrado,ativo,equipe_operacional,foto_url,pin_hash").eq("empresa_id", emp).eq("ativo", true).order("nome"));
  const saida = [];
  for (const f of lista || []) {
    let salario = num(f.salario_bruto);
    if (f.salario_cifrado) { try { salario = num(String(await abrirRh(emp, "salario", f.salario_cifrado)).replace(",", ".")); } catch (_) { salario = 0; } }
    saida.push({ id: f.id, nome: String(f.nome || "").trim(), setor: f.setor || "", cargo: f.cargo || "", salario, equipe: f.equipe_operacional || "",
      temPin: !!f.pin_hash, fotoUrl: !f.foto_url ? "" : /^https?:\/\//.test(f.foto_url) ? f.foto_url : `${URL_SB}/storage/v1/object/public/avatares/${emp}/${f.id}.jpg` });
  }
  return saida;
}
function tipoRH(v: any) {
  const t = texto(v);
  if (t.includes("atraso")) return "atraso";
  if (t.includes("uniforme")) return "semUniforme";
  if (t.includes("epi")) return "semEpi";
  if (t.includes("celular")) return "usoCelular";
  if (t.includes("falta")) return "falta";
  if (t.includes("advertencia")) return "advertencia";
  if (t.includes("ausencia") || t.includes("jornada")) return "ausenciaJornada";
  return "";
}

async function ordensDoMes(ctx: any, mes: string) {
  const { ini, fim } = limitesMes(mes);
  const lista = await sel(admin.from("acervo_os").select("id,numero,setor,fluxo,status,prazo,quantidade,criado_em,concluido_em,historico,item_id,retorno_id")
    .eq("empresa_id", ctx.emp).gte("concluido_em", ini + "T00:00:00-03:00").lt("concluido_em", fim + "T00:00:00-03:00"));
  const ids = [...new Set((lista || []).map((o: any) => o.item_id).filter(Boolean))];
  const itens = ids.length ? await sel(admin.from("itens").select("id,descricao_total,produto,valor_reposicao").in("id", ids)) : [];
  const rets = [...new Set((lista || []).map((o: any) => o.retorno_id).filter(Boolean))];
  const retornos = rets.length ? await sel(admin.from("acervo_retornos").select("id,pedido_id,motivo,origem").in("id", rets)) : [];
  const peds = [...new Set((retornos || []).map((r: any) => r.pedido_id).filter(Boolean))];
  const pedidos = peds.length ? await sel(admin.from("separacoes_pedidos").select("id,numero_pedido").in("id", peds)) : [];
  const mi = new Map((itens || []).map((i: any) => [i.id, i])), mr = new Map((retornos || []).map((r: any) => [r.id, r])), mp = new Map((pedidos || []).map((p: any) => [p.id, p]));
  return (lista || []).filter((o: any) => o.status === "concluida").map((o: any) => {
    const item: any = mi.get(o.item_id) || {}, ret: any = mr.get(o.retorno_id) || {};
    const fluxo = (Array.isArray(o.fluxo) && o.fluxo.length ? o.fluxo : [o.setor]).map((s: any) => String(s || "").trim()).filter(Boolean);
    const criada = (o.historico || []).find((h: any) => h.acao === "criada");
    return { ...o, item: item.descricao_total || item.produto || "", reposicaoUnit: num(item.valor_reposicao), fluxoLista: fluxo,
      setorFinal: fluxo[fluxo.length - 1] || o.setor, pedido: (mp.get(ret.pedido_id) as any)?.numero_pedido || "",
      dano: ret.motivo || criada?.motivo || "", reprovada: (o.historico || []).some((h: any) => h.acao === "reprovada") };
  });
}

async function eventosMes(ctx: any, mes: string) {
  const { ini, fim } = limitesMes(mes);
  const contextos = await rpc("central_eventos_mes", { p_empresa: ctx.emp, p_ini: ini, p_fim: fim });
  const c = ctx.cfg.comissoes;
  // Foto e local do cliente para a Apuração (dez/2026).
  const ids = (contextos || []).map((x: any) => x.id).filter(Boolean);
  const peds = ids.length ? await sel(admin.from("separacoes_pedidos").select("id,cliente_id,cliente_nome,local_nome").in("id", ids)) || [] : [];
  const cliIds = [...new Set(peds.map((x: any) => x.cliente_id).filter(Boolean))];
  const clis = cliIds.length ? await sel(admin.from("clientes_empresas").select("id,catalogo_logo_url").in("id", cliIds)) || [] : [];
  const fotoCli = new Map(clis.map((x: any) => [x.id, x.catalogo_logo_url || ""]));
  const infoPed = new Map(peds.map((x: any) => [x.id, { foto: fotoCli.get(x.cliente_id) || "", local: x.local_nome || "" }]));
  const pad = CX.padrao();
  return (contextos || []).map((ctxPedido: any) => {
    const p = CX.paraPainel(ctxPedido), set = p.complexidade?.setores || {};
    const nota = (id: string) => (set[id] && set[id].status === "completo") ? num(set[id].score) : 0;
    const score = nota("personalizacao"), scorePintura = nota("pintura"), valor = num(p.valorLocacao);
    return {
      data: dataBR(p.data), numero: String(p.numero || ""), cliente: p.cliente || "", valorLocacao: valor,
      score, comissao: num(c.estofados), valorComissao: r2(valor * score / 100 * num(c.estofados) / 100),
      scorePintura, comissaoPintura: num(c.pintura), valorComissaoPintura: r2(valor * scorePintura / 100 * num(c.pintura) / 100),
      scores: { triagem: set.triagem?.status === "completo" ? num(set.triagem.score) : null, carregamento: set.carregamento?.status === "completo" ? num(set.carregamento.score) : null, montagem: set.montagem?.status === "completo" ? num(set.montagem.score) : null },
      pedidoId: ctxPedido.id, complexidade: set,
      clienteFoto: (infoPed.get(ctxPedido.id) as any)?.foto || "", local: (infoPed.get(ctxPedido.id) as any)?.local || p.local || "",
      matriz: {
        pesos: { ...pad.pesos, ...(ctxPedido.config?.pesos || {}) },
        respostas: Object.fromEntries(Object.entries(p.complexidade?.respostas || {}).map(([k, v]: any) => [k, { v: v?.valor ?? null, d: v?.detalhe || v?.fonte || "" }])),
        setores: Object.fromEntries(Object.entries(set).map(([k, v]: any) => [k, { status: v?.status, score: v?.score ?? null, aplica: v?.aplica ?? null, acrescimo: num(v?.ajuste_personalizacao?.acrescimo_percentual) }])),
      },
    };
  });
}

async function listarOS(ctx: any, mes: string) {
  const os = await ordensDoMes(ctx, mes), pct = ctx.cfg.comissoes.os || {};
  return os.map((o: any) => {
    const setor = nomeSetor(ctx, o.setorFinal);
    const comissao = num(pct[setor] ?? pct[setorChave(setor)]), reposicao = r2(o.reposicaoUnit * (num(o.quantidade) || 1));
    return { data: dataBR(o.concluido_em ? new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(o.concluido_em)) : ""), os: String(o.numero), item: o.item,
      qtd: num(o.quantidade), fluxo: o.fluxoLista.join(" → "), dano: o.dano, pedido: o.pedido, detalhes: o.dano,
      reposicao, comissao, total: r2(reposicao * comissao / 100), setor };
  });
}

async function supervisor(ctx: any, pessoas?: any[]) {
  const lista = pessoas || await funcionarios(ctx.emp);
  const s = lista.find((f: any) => ehSupervisor(f.cargo));
  const percentual = num(ctx.cfg.comissoes.supervisao);
  return { ok: true, percentual, fator: percentual / 100, id: s?.id || null, nomeSupervisor: s?.nome || "", salarioSupervisor: s?.salario || 0,
    tetoSupervisor: r2((s?.salario || 0) * 0.30), aviso: s ? "" : 'Nenhum funcionário com o cargo "Supervisor Departamento de Manutenção".' };
}

// Bônus da manutenção (dez/2026): não há mais critérios de meta (setor ou RH). Recebe quem é de um setor com grupo de
// comissão; o valor é a comissão dos eventos (complexidade) e das O.S., limitado a 25% do salário.
async function distribuicao(ctx: any, mes: string) {
  const pessoas = await funcionarios(ctx.emp);
  const estofados: any[] = [], estrutura: any[] = [];
  for (const f of pessoas) {
    if (ehSupervisor(f.cargo)) continue;
    const grupo = grupoDoSetor(ctx, f.setor); if (!grupo) continue;
    const [primeiroNome, ...resto] = f.nome.split(" ");
    const item = { id: f.id, chave: "RH:" + f.id, nome: f.nome, nomeCompleto: f.nome, primeiroNome, sobrenome: resto.join(" "), cpf: "", setor: f.setor, cargo: f.cargo,
      salarioBruto: f.salario, tetoBonus: r2(f.salario * 0.25), aptoBonus: true, motivoBonus: "" };
    (grupo === "estofados" ? estofados : estrutura).push(item);
  }
  const ord = (a: any, b: any) => a.nome.localeCompare(b.nome, "pt-BR");
  estofados.sort(ord); estrutura.sort(ord);
  return { ok: true, mes, estofados, estrutura, totalEstofados: estofados.length, totalEstrutura: estrutura.length,
    aptosEstofados: estofados.length, aptosEstrutura: estrutura.length, _pessoas: pessoas };
}

/* ---------------- fechamento ---------------- */
function distribuir(total: number, lista: any[], grupo: string) {
  if (!lista.length) return [];
  const totalC = Math.max(0, Math.round(total * 100)), base = Math.floor(totalC / lista.length), resto = totalC % lista.length;
  return lista.map((f, i) => {
    const calc = base + (i < resto ? 1 : 0), sal = Math.max(0, Math.round(num(f.salarioBruto) * 100)), teto = Math.max(0, Math.round(sal * 0.25));
    const apto = f.aptoBonus === true, temSal = sal > 0, limitado = apto && temSal && calc > teto;
    const pago = apto && temSal ? Math.min(calc, teto) : 0;
    return { ordem: i + 1, grupo, id: f.id, chave: f.chave, cpf: "", nome: f.nome, setor: f.setor, cargo: f.cargo,
      salarioBruto: sal / 100, tetoBonus: teto / 100, valorCalculadoFechado: calc / 100, valorPagoFechado: pago / 100,
      valorExcedenteFechado: limitado ? (calc - teto) / 100 : 0, valorNaoDistribuidoFechado: Math.max(0, calc - pago) / 100,
      aptoBonus: apto, limitadoPeloTeto: limitado, motivoBonus: f.motivoBonus || "", fechamentoMensal: true };
  });
}
async function snapshot(ctx: any, mes: string) {
  const dist = await distribuicao(ctx, mes), eventos = await eventosMes(ctx, mes), ordens = await listarOS(ctx, mes), sup = await supervisor(ctx, dist._pessoas);
  let eventosEstofados = 0, eventosEstrutura = 0, osEstofados = 0, osEstrutura = 0;
  eventos.forEach((e: any) => { eventosEstofados += num(e.valorComissao); eventosEstrutura += num(e.valorComissaoPintura); });
  ordens.forEach((o: any) => { const g = grupoDoSetor(ctx, o.setor); if (g === "estofados") osEstofados += num(o.total); if (g === "estrutura") osEstrutura += num(o.total); });
  [eventosEstofados, eventosEstrutura, osEstofados, osEstrutura] = [eventosEstofados, eventosEstrutura, osEstofados, osEstrutura].map(r2);
  const fe = distribuir(eventosEstofados + osEstofados, dist.estofados, "estofados"), fs = distribuir(eventosEstrutura + osEstrutura, dist.estrutura, "estrutura");
  const baseC = [...fe, ...fs].reduce((t, f) => t + Math.round(f.valorPagoFechado * 100), 0);
  const salSupC = Math.round(num(sup.salarioSupervisor) * 100), tetoSupC = Math.round(salSupC * 0.30);
  const calcSupC = Math.round(baseC * num(sup.percentual) / 100), pagoSupC = salSupC > 0 ? Math.min(calcSupC, tetoSupC) : 0;
  return { eventosEstofados, osEstofados, eventosEstrutura, osEstrutura, funcionariosEstofados: fe, funcionariosEstrutura: fs,
    percentualSupervisor: num(sup.percentual), nomeSupervisor: sup.nomeSupervisor, supervisorId: sup.id, salarioSupervisor: salSupC / 100,
    tetoSupervisor: tetoSupC / 100, baseElegivelSupervisor: baseC / 100, valorCalculadoSupervisor: calcSupC / 100, valorPagoSupervisor: pagoSupC / 100,
    totalPagoFuncionarios: baseC / 100, totalGeral: (baseC + pagoSupC) / 100 };
}
const retornoFechamento = (l: any) => ({ ok: true, fechado: true, idFechamento: l.id, mes: l.mes, dataFechamento: dataHoraBR(l.fechado_em), fechadoPor: l.fechado_por || "", ...l.dados });
const assinaturaCalculo = async (dados: any) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(dados))))).map((b) => b.toString(16).padStart(2, "0")).join("");
async function fechamentos(ctx: any) { return await sel(admin.from("central_fechamentos").select("*").eq("empresa_id", ctx.emp).order("mes")) || []; }

/* ---------------- pagamentos / premiações ---------------- */
async function pagamentos(ctx: any, anoFiltro?: any) {
  const todos = await fechamentos(ctx);
  const anos = [...new Set([...todos.map((f: any) => f.mes.slice(0, 4)), mesHoje().slice(0, 4)])].sort();
  const ano = /^\d{4}$/.test(String(anoFiltro || "")) ? String(anoFiltro) : mesHoje().slice(0, 4);
  const doAno = todos.filter((f: any) => f.mes.slice(0, 4) === ano);
  const pessoas: Record<string, any> = {};
  const pessoa = (chave: string, base: any) => (pessoas[chave] = pessoas[chave] || { chave, ...base, valores: {} });
  for (const f of doAno) {
    const d = f.dados || {};
    if (d.supervisorId || d.nomeSupervisor) pessoa("SUP:" + (d.supervisorId || texto(d.nomeSupervisor)), { nome: d.nomeSupervisor, setor: "Supervisão", cargo: "Supervisor", grupo: "SUPERVISOR" }).valores[f.mes] = { devido: num(d.valorPagoSupervisor), pago: null, atualizadoEm: "" };
    [...(d.funcionariosEstofados || []), ...(d.funcionariosEstrutura || [])].forEach((x: any) => {
      pessoa(x.chave || "RH:" + x.id, { nome: x.nome, setor: x.setor, cargo: x.cargo, grupo: String(x.grupo || "").toUpperCase() }).valores[f.mes] = { devido: num(x.valorPagoFechado), pago: null, atualizadoEm: "" };
    });
  }
  const pags = await sel(admin.from("central_pagamentos").select("*").eq("empresa_id", ctx.emp).like("mes", ano + "-%"));
  for (const p of pags || []) {
    const pe = pessoas[p.chave]; if (!pe) continue;
    pe.valores[p.mes] = pe.valores[p.mes] || { devido: 0, pago: null, atualizadoEm: "" };
    pe.valores[p.mes].pago = num(p.valor_pago); pe.valores[p.mes].atualizadoEm = dataHoraBR(p.atualizado_em);
  }
  const ordem: Record<string, number> = { SUPERVISOR: 0, ESTOFADOS: 1, ESTRUTURA: 2 };
  return { ok: true, ano, anosDisponiveis: anos,
    meses: doAno.map((f: any) => ({ mes: f.mes, idFechamento: f.id, dataFechamento: dataHoraBR(f.fechado_em) })),
    pessoas: Object.values(pessoas).sort((a: any, b: any) => ((ordem[a.grupo] ?? 9) - (ordem[b.grupo] ?? 9)) || a.nome.localeCompare(b.nome)) };
}
const ehMesPremiacao = (mes: string) => { const n = Number(String(mes).split("-")[1]); return n >= 1 && n <= 12 && Math.floor((n - 1) / 2) % 2 === 0; };
async function premiacoes(ctx: any, anoFiltro?: any) {
  const painel = await pagamentos(ctx, anoFiltro), ano = painel.ano;
  const paineis = [];
  for (const a of painel.anosDisponiveis.filter((x: string) => x < ano)) paineis.push(await pagamentos(ctx, a));
  paineis.push(painel);
  const pessoas: Record<string, any> = {}, fechados: Record<string, boolean> = {};
  paineis.forEach((p: any) => {
    p.meses.forEach((m: any) => fechados[m.mes] = true);
    p.pessoas.forEach((pe: any) => { pessoas[pe.chave] = pessoas[pe.chave] || { chave: pe.chave, nome: pe.nome, setor: pe.setor, cargo: pe.cargo, grupo: pe.grupo, bonus: {} };
      Object.keys(pe.valores).forEach((m) => pessoas[pe.chave].bonus[m] = num(pe.valores[m].devido)); });
  });
  const itens = await sel(admin.from("central_premiacoes").select("*").eq("empresa_id", ctx.emp).order("criado_em"));
  const porMesChave: Record<string, any[]> = {};
  (itens || []).forEach((i: any) => {
    const item = { id: i.id, mes: i.mes, chave: i.chave, nome: i.nome || "", descricao: i.descricao, valor: num(i.valor), fotoId: i.foto_url || "", link: i.link || "", dataCompra: i.data_compra || "", fotoEntregaId: i.foto_entrega_url || "" };
    (porMesChave[i.mes + "|" + i.chave] = porMesChave[i.mes + "|" + i.chave] || []).push(item);
    if (!pessoas[i.chave]) pessoas[i.chave] = { chave: i.chave, nome: i.nome, setor: "", cargo: "", grupo: "OUTROS", bonus: {} };
  });
  const saldo: Record<string, number> = {}, porMes: Record<string, any[]> = {};
  Object.keys(fechados).filter(ehMesPremiacao).sort().forEach((mes) => {
    const linhas: any[] = [];
    Object.values(pessoas).forEach((pe: any) => {
      const bonusC = Math.round((pe.bonus[mes] || 0) * 100), antC = saldo[pe.chave] || 0, its = porMesChave[mes + "|" + pe.chave] || [];
      const usadoC = its.reduce((t, i) => t + Math.round(i.valor * 100), 0);
      if (!(mes in pe.bonus) && antC === 0 && !its.length) return;
      const disp = bonusC + antC, s = disp - usadoC; saldo[pe.chave] = s;
      linhas.push({ chave: pe.chave, nome: pe.nome, setor: pe.setor, cargo: pe.cargo, grupo: pe.grupo, bonus: bonusC / 100, saldoAnterior: antC / 100, disponivel: disp / 100, usado: usadoC / 100, saldo: s / 100, itens: its });
    });
    const ordem: Record<string, number> = { SUPERVISOR: 0, ESTOFADOS: 1, ESTRUTURA: 2 };
    linhas.sort((a, b) => ((ordem[a.grupo] ?? 9) - (ordem[b.grupo] ?? 9)) || a.nome.localeCompare(b.nome));
    porMes[mes] = linhas;
  });
  const meses = [];
  for (let n = 1; n <= 12; n++) { const mes = `${ano}-${String(n).padStart(2, "0")}`; if (ehMesPremiacao(mes)) meses.push({ mes, fechado: !!fechados[mes], pessoas: porMes[mes] || [] }); }
  return { ok: true, ano, anosDisponiveis: painel.anosDisponiveis, meses };
}
async function enviarFoto(ctx: any, foto: any, mes: string) {
  if (!foto || !foto.base64) return null;
  const tipo = /png/.test(foto.mimeType || foto.tipo || "") ? "png" : /webp/.test(foto.mimeType || foto.tipo || "") ? "webp" : "jpeg";
  const bytes = Uint8Array.from(atob(String(foto.base64).replace(/^data:[^,]+,/, "")), (c) => c.charCodeAt(0));
  if (bytes.length > 10 * 1024 * 1024) throw new Error("A foto passa de 10 MB.");
  const caminho = `${ctx.emp}/${mes}/${crypto.randomUUID()}.${tipo === "jpeg" ? "jpg" : tipo}`;
  const { error } = await admin.storage.from("central-premiacoes").upload(caminho, bytes, { contentType: "image/" + tipo });
  if (error) throw new Error("Não foi possível guardar a foto: " + error.message);
  return admin.storage.from("central-premiacoes").getPublicUrl(caminho).data.publicUrl;
}
async function apagarFoto(url: any) {
  const m = String(url || "").match(/\/object\/public\/central-premiacoes\/(.+)$/);
  if (m) await admin.storage.from("central-premiacoes").remove([decodeURIComponent(m[1])]).catch(() => {});
}

/* ---------------- Meu Bônus ---------------- */
async function extrato(ctx: any, funcionarioId: string) {
  const f = await sel(admin.from("funcionarios_acesso").select("id,nome,setor,cargo,foto_url").eq("id", funcionarioId).maybeSingle());
  if (!f) throw new Error("Cadastro não encontrado.");
  ctx.cfg = ctx.cfg || await lerConfig(ctx.emp);
  const chave = "RH:" + f.id, atual = await pagamentos(ctx, "");
  const pessoa = { nome: f.nome, setor: f.setor || "", cargo: f.cargo || "", grupo: "" };
  const meses: Record<string, any> = {};
  const todos = await fechamentos(ctx);
  for (const ano of atual.anosDisponiveis) {
    const painel = ano === atual.ano ? atual : await pagamentos(ctx, ano);
    const achada = painel.pessoas.find((p: any) => p.chave === chave);
    if (!achada) continue;
    Object.assign(pessoa, { nome: achada.nome || pessoa.nome, setor: achada.setor, cargo: achada.cargo, grupo: achada.grupo });
    Object.keys(achada.valores).forEach((mes) => {
      const v = achada.valores[mes], fe = todos.find((x: any) => x.mes === mes);
      const linha = fe ? [...(fe.dados.funcionariosEstofados || []), ...(fe.dados.funcionariosEstrutura || [])].find((x: any) => x.chave === chave) : null;
      meses[mes] = { mes, premiacao: ehMesPremiacao(mes), abastecido: num(v.devido), pago: v.pago == null ? null : num(v.pago),
        setorAtingiuMeta: linha?.setorAtingiuMeta ?? null, rhAtingiuMeta: linha?.rhAtingiuMeta ?? null, motivo: linha?.motivoBonus || "", itensPremiacao: null };
    });
  }
  let saldoPremiacao = null;
  for (const ano of atual.anosDisponiveis) {
    for (const mp of (await premiacoes(ctx, ano)).meses) {
      const l = mp.pessoas.find((p: any) => p.chave === chave); if (!l) continue;
      meses[mp.mes] = meses[mp.mes] || { mes: mp.mes, premiacao: true, abastecido: 0, pago: null, setorAtingiuMeta: null, rhAtingiuMeta: null, motivo: "", itensPremiacao: null };
      meses[mp.mes].itensPremiacao = { saldoAnterior: l.saldoAnterior, disponivel: l.disponivel, usado: l.usado, saldo: l.saldo,
        itens: l.itens.map((i: any) => ({ descricao: i.descricao, valor: i.valor, dataCompra: i.dataCompra, fotoId: i.fotoId, fotoEntregaId: i.fotoEntregaId })) };
      saldoPremiacao = l.saldo;
    }
  }
  return { ok: true, pessoa: { ...pessoa, fotoId: "", fotoUrl: !f.foto_url ? "" : /^https?:\/\//.test(f.foto_url) ? f.foto_url : `${URL_SB}/storage/v1/object/public/avatares/${ctx.emp}/${f.id}.jpg` },
    saldoPremiacao, meses: Object.keys(meses).sort().map((m) => meses[m]), atualizadoEm: dataHoraBR(new Date().toISOString()) };
}

/* ---------------- Operação ---------------- */
function mesmoNome(a: any, b: any) {
  const tk = (n: any) => texto(String(n || "").replace(/\(.*?\)/g, " ")).replace(/[^a-z ]/g, " ").split(" ").filter(Boolean);
  const ta = tk(a), tb = tk(b);
  if (!ta.length || !tb.length || ta[0] !== tb[0]) return false;
  if (ta.length === 1 || tb.length === 1) return true;
  return ta[1].slice(0, 3) === tb[1].slice(0, 3);
}
async function assinaturaDano(d: any) {
  const bruto = new TextEncoder().encode(JSON.stringify([d.id, d.itemId, d.quantidade, d.detalhes, d.pedido, d.equipePadrao]));
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bruto))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const EQUIPE_POR_ORIGEM: Record<string, string> = { separacao: "triagem", inventario: "triagem", coleta: "montagem", triagem_retorno: "" };
async function danosMes(ctx: any, mes: string) {
  const { ini, fim } = limitesMes(mes);
  const lista = await sel(admin.from("acervo_retornos").select("id,pedido_id,item_id,quantidade,motivo,origem,criado_em").eq("empresa_id", ctx.emp).eq("tipo", "avaria")
    .gte("criado_em", ini + "T00:00:00-03:00").lt("criado_em", fim + "T00:00:00-03:00"));
  const itens = await mapaPor("itens", "id,descricao_total,produto,valor_reposicao", (lista || []).map((x: any) => x.item_id));
  const pedidos = await mapaPor("separacoes_pedidos", "id,numero_pedido", (lista || []).map((x: any) => x.pedido_id));
  const ciencias = await rpc("rh_danos_ciencias", { p_empresa: ctx.emp });
  const saida = [];
  for (const r of lista || []) {
    const it: any = itens.get(r.item_id) || {}, q = num(r.quantidade) || 1, padrao = EQUIPE_POR_ORIGEM[r.origem] ?? "";
    const c = (ciencias || []).find((x: any) => x.dano_id === r.id);
    const equipe = c?.equipe || padrao;
    const base = { id: r.id, itemId: r.item_id, quantidade: q, detalhes: r.motivo || "", pedido: (pedidos.get(r.pedido_id) as any)?.numero_pedido || "", equipePadrao: padrao };
    const assinatura = await assinaturaDano(base);
    let ciencia: any = { status: "legado", equipe: "" };
    if (equipe) ciencia = !c || c.assinatura !== assinatura ? { status: "pendente", equipe, assinatura }
      : { status: c.status, equipe, assinatura, nome: c.confirmado_nome, em: c.confirmado_em, justificativa: c.justificativa, podeRevisar: ctx.podeAdmin };
    saida.push({ ...base, ciencia, os: "", item: it.descricao_total || it.produto || "", setor: "", fluxo: "", dano: equipe ? equipe[0].toUpperCase() + equipe.slice(1) : (r.origem === "avulsa" ? "Depósito" : "Evento"),
      local: equipe || (r.pedido_id ? "evento" : "interno"), reposicaoTotal: r2(num(it.valor_reposicao) * q), data: dataBR(String(r.criado_em).slice(0, 10)) });
  }
  return saida;
}
async function mapaPor(tabela: string, campos: string, ids: any[]) {
  const u = [...new Set(ids.filter(Boolean))];
  return new Map(((u.length ? await sel(admin.from(tabela).select(campos).in("id", u)) : []) || []).map((x: any) => [x.id, x]));
}
/* ---------------- Almoxarifado (meta do mês e bônus) ---------------- */
/* ---------------- Mural da Início (avisos, aniversários, reconhecimentos, metas por setor) ---------------- */
const hojeISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
async function assinarFotoFuncionario(emp: string, f: any) {
  let foto = f.foto_url || "";
  if (foto && !/^https?:\/\//i.test(foto)) {
    if (!foto.startsWith(emp + "/")) foto = "";
    else { const { data } = await admin.storage.from("funcionarios-fotos").createSignedUrl(foto, 3600); foto = data?.signedUrl || ""; }
  }
  return foto || `${URL_SB}/storage/v1/object/public/avatares/${emp}/${f.id}.jpg`;
}
async function perfisMensagens(emp: string, mensagens: any[]) {
  const ids = [...new Set(mensagens.map((m) => m.autorId).filter(Boolean))];
  if (!ids.length) return;
  const funcs = await sel(admin.from("funcionarios_acesso").select("id,nome,foto_url").in("id", ids));
  const users = await sel(admin.from("usuarios").select("id,nome").in("id", ids));
  for (const m of mensagens) {
    const f = (funcs || []).find((x: any) => x.id === m.autorId);
    const nome = f?.nome || (users || []).find((u: any) => u.id === m.autorId)?.nome;
    if (nome) m.autor = nome;
    m.foto = f ? await assinarFotoFuncionario(emp, f) : (m.foto || `${URL_SB}/storage/v1/object/public/avatares/${emp}/${m.autorId}.jpg`);
  }
}
async function colaboradoresMural(emp: string) {
  const pessoas = await sel(admin.from("funcionarios_acesso").select("id,nome,setor,data_admissao,dados_rh,foto_url").eq("empresa_id", emp).eq("ativo", true));
  const lista = [];
  for (const f of pessoas || []) {
    const nasc = String(f.dados_rh?.data_nascimento || "");
    lista.push({ id: f.id, nome: f.nome, setor: f.setor, admissao: f.data_admissao || "", foto_url: f.foto_url,
      aniversario: /^\d{4}-\d{2}-\d{2}$/.test(nasc) ? nasc.slice(8, 10) + "/" + nasc.slice(5, 7) : (f.dados_rh?.aniversario_legado || ""),
      foto: !f.foto_url ? "" : /^https?:\/\//i.test(f.foto_url) ? f.foto_url : `${URL_SB}/storage/v1/object/public/avatares/${emp}/${f.id}.jpg` });
  }
  return lista;
}
const mapaRecado = (r: any) => ({ autorId: r.autor_id, autor: r.autor, texto: r.texto, data: dataHoraBR(r.criado_em), foto: r.foto || "" });
async function recados(emp: string, destinatario?: string) {
  let q = admin.from("portal_parabens").select("*").eq("empresa_id", emp).eq("mes", mesHoje()).order("criado_em", { ascending: false }).limit(destinatario ? 30 : 40);
  if (destinatario) q = q.eq("destinatario", destinatario);
  const lista = (await sel(q) || []).map(mapaRecado);
  await perfisMensagens(emp, lista);
  return lista;
}
async function metasSetoresPortal(ctx: any, pessoas: any[]) {
  // Início: as metas por setor antigas saíram (dez/2026); fica só o que a vitrine de premiações usa.
  const mes = mesHoje(), ano = mes.slice(0, 4), avisos: string[] = [];
  const itens = await sel(admin.from("central_premiacoes").select("mes,nome,descricao,foto_entrega_url").eq("empresa_id", ctx.emp).lte("mes", mes).not("foto_entrega_url", "is", null).order("mes", { ascending: false }));
  const fotos = new Map();
  (itens || []).forEach((i: any) => {
    if (!fotos.has(i.foto_entrega_url)) fotos.set(i.foto_entrega_url, { foto: i.foto_entrega_url, mes: i.mes, nomes: new Set(), titulos: new Set() });
    const f = fotos.get(i.foto_entrega_url); if (i.nome) f.nomes.add(i.nome); if (i.descricao) f.titulos.add(i.descricao);
  });
  const grupos = new Map();
  for (const f of pessoas.filter((p) => String(p.setor || "").trim() && String(p.nome || "").trim())) {
    const k = texto(f.setor);
    if (!grupos.has(k)) grupos.set(k, { setor: f.setor.trim(), equipe: [] });
    grupos.get(k).equipe.push({ id: f.id, nome: f.nome.trim(), foto: await assinarFotoFuncionario(ctx.emp, f) });
  }
  return { mes, ano: Number(ano), atualizadoEm: new Date().toISOString(), setores: [],
    premiacoes: { itens: [...fotos.values()].slice(0, 24).map((i: any) => ({ nome: [...i.nomes].join(" · "), titulo: [...i.titulos].join(" · "), foto: i.foto, mes: i.mes })), indisponivel: false },
    avisos, equipes: [...grupos.values()].map((g: any) => ({ ...g, equipe: g.equipe.sort((a: any, b: any) => a.nome.localeCompare(b.nome, "pt-BR")) })) };
}
async function muralDados(ctx: any) {
  const hoje = hojeISO(), mesAtual = hoje.slice(5, 7), dia = hoje.slice(8, 10);
  const pessoas = await colaboradoresMural(ctx.emp);
  const avisos = ((await sel(admin.from("portal_avisos").select("*").eq("empresa_id", ctx.emp))) || [])
    .map((a: any) => ({ id: a.id, titulo: a.titulo, texto: a.texto, prioridade: a.prioridade, fixado: a.fixado, validoAte: a.valido_ate || "", publicadoEm: dataHoraBR(a.publicado_em), _em: a.publicado_em, cor: a.cor }))
    .filter((a: any) => !a.validoAte || a.validoAte >= hoje)
    .sort((a: any, b: any) => (a.fixado !== b.fixado ? (a.fixado ? -1 : 1) : a.prioridade !== b.prioridade ? (a.prioridade === "IMPORTANTE" ? -1 : 1) : String(b._em).localeCompare(String(a._em))))
    .map(({ _em, ...a }: any) => a);
  const aniversariantes = [];
  for (const c of pessoas.filter((c: any) => String(c.aniversario).slice(3, 5) === mesAtual)) {
    aniversariantes.push({ id: c.id, mensagens: await recados(ctx.emp, c.id), nome: c.nome, setor: c.setor, foto: c.foto, dia: String(c.aniversario).slice(0, 2), hoje: String(c.aniversario).slice(0, 2) === dia });
  }
  aniversariantes.sort((a, b) => a.dia.localeCompare(b.dia));
  const limite = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  const novos = pessoas.filter((c: any) => c.admissao && c.admissao >= limite && c.admissao <= hoje).map((c: any) => ({ nome: c.nome, setor: c.setor, foto: c.foto, admissao: c.admissao }));
  const limite12 = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 7);
  const prem = await sel(admin.from("central_premiacoes").select("nome,descricao,mes,data_compra,foto_url,foto_entrega_url").eq("empresa_id", ctx.emp).gte("mes", limite12));
  const reconhecimentos: any[] = [];
  (prem || []).forEach((p: any) => {
    const foto = p.foto_entrega_url || p.foto_url; if (!p.nome || !foto) return;
    const data = p.data_compra || p.mes + "-01", igual = reconhecimentos.find((x) => x.foto === foto || (texto(x.nome) === texto(p.nome) && String(x.data).slice(0, 7) === data.slice(0, 7)));
    if (igual) { if (p.descricao && !igual.titulo.split(" · ").includes(p.descricao)) igual.titulo = igual.titulo ? igual.titulo + " · " + p.descricao : p.descricao; if (data > igual.data) igual.data = data; }
    else reconhecimentos.push({ nome: p.nome, titulo: p.descricao || "", texto: "", data, foto, origem: "Central de Metas" });
  });
  reconhecimentos.sort((a, b) => String(b.data).localeCompare(String(a.data)));
  let metasSetores = null;
  try { metasSetores = await metasSetoresPortal(ctx, pessoas); } catch (e) { console.error("metas por setor", e); }
  return { hoje, avisos, aniversariantes, parabensTodos: aniversariantes.length ? await recados(ctx.emp) : [], novos, reconhecimentos: reconhecimentos.slice(0, 24),
    numeros: null, resumoDia: null, metasSetores };
}
const CORES = ["neutro", "areia", "verde", "azul", "lavanda"];
const FUNCOES_MURAL: Record<string, (ctx: any, a: any[]) => Promise<any>> = {
  muralDados: async (ctx) => muralDados(ctx),
  muralPublicarAviso: async (ctx, [dados]) => {
    const d = dados || {}, titulo = String(d.titulo || "").trim(), corpo = String(d.texto || "").trim();
    if (!titulo || !corpo || titulo.length > 120 || corpo.length > 1200) throw new Error("Informe título (até 120 caracteres) e texto (até 1200 caracteres).");
    const validade = String(d.validoAte || ""); if (validade && !/^\d{4}-\d{2}-\d{2}$/.test(validade)) throw new Error("Validade inválida.");
    await sel(admin.from("portal_avisos").insert({ id: "AVI_" + crypto.randomUUID().slice(0, 8), empresa_id: ctx.emp, titulo, texto: corpo, prioridade: d.importante ? "IMPORTANTE" : "INFO",
      fixado: !!d.fixado, valido_ate: validade || null, autor: await nomeUsuario(ctx), autor_id: ctx.user.id, cor: CORES.includes(d.cor) ? d.cor : "neutro" }));
    return { ok: true };
  },
  muralCorAviso: async (ctx, [dados]) => {
    if (!dados || !CORES.includes(dados.cor)) throw new Error("Cor inválida.");
    const r = await sel(admin.from("portal_avisos").update({ cor: dados.cor }).eq("empresa_id", ctx.emp).eq("id", String(dados.id || "")).select("id"));
    if (!r?.length) throw new Error("Aviso não encontrado.");
    return { ok: true };
  },
  muralParabens: async (ctx, [destinatario, textoRecado]) => {
    const t = String(textoRecado || "").trim(); if (!t || t.length > 300) throw new Error("Escreva uma mensagem de até 300 caracteres.");
    const id = String(destinatario || ""), mes = hojeISO().slice(5, 7);
    const ok = (await colaboradoresMural(ctx.emp)).some((c: any) => String(c.aniversario).slice(3, 5) === mes && (id === "todos" || c.id === id));
    if (!ok) throw new Error("Aniversariante indisponível.");
    await sel(admin.from("portal_parabens").insert({ empresa_id: ctx.emp, destinatario: id, mes: mesHoje(), autor_id: ctx.user.id, autor: await nomeUsuario(ctx), texto: t }));
    return id === "todos" ? recados(ctx.emp) : recados(ctx.emp, id);
  },
};


/* ---------------- roteador ---------------- */
type Ctx = { emp: string; user?: any; cfg?: any; comoUsuario?: any; podeAdmin?: boolean; pode: (k: string) => Promise<boolean> };
const FUNCOES: Record<string, (ctx: Ctx, a: any[]) => Promise<any>> = {
  centralBonusContexto: async (ctx) => ({ podeEditar: await ctx.pode("rh.colaboradores.editar"), mesAtual: mesHoje(), config: { comissoes: ctx.cfg.comissoes, setores: setoresProducao(ctx).filter((s) => !!grupoDoSetor(ctx, s)) } }),
  centralBonusPrevia: async (ctx, [mes]) => {
    const m = validarMes(mes || mesHoje());
    const [calculo, ordens, eventos] = await Promise.all([snapshot(ctx, m), listarOS(ctx, m), eventosMes(ctx, m)]);
    return { mes: m, calculo, assinatura: await assinaturaCalculo(calculo), setores: [], ordens, eventos: eventos.map(({ complexidade, ...e }: any) => e), perguntas: CX.perguntas, setoresCx: CX.setores, gerais: CX.gerais };
  },
  centralEntrar: async () => ({ ok: true, chave: "acervo" }),
  // Parâmetros > Recursos humanos > Central de Metas: só as comissões (os critérios antigos saíram em dez/2026).
  centralConfigObter: async (ctx) => ({ comissoes: ctx.cfg.comissoes, setores: setoresProducao(ctx) }),
  centralConfigSalvar: async (ctx, [novo]) => {
    await exigir(ctx, "rh.colaboradores.editar");
    const n = novo || {}, pct = (v: any) => { const x = Number(String(v ?? "").replace(",", ".")); if (!isFinite(x) || x < 0 || x > 100) throw new Error("Use percentuais entre 0 e 100."); return r2(x); };
    const os: Record<string, number> = {}; setoresProducao(ctx).forEach((s) => os[s] = pct(n.comissoes?.os?.[s] ?? 0));
    const parte = { comissoes: { estofados: pct(n.comissoes?.estofados), pintura: pct(n.comissoes?.pintura), supervisao: pct(n.comissoes?.supervisao), os } };
    await gravarConfig(ctx, parte);
    return { ok: true, ...parte, setores: setoresProducao(ctx) };
  },
  listarEventosMes: async (ctx, [mes]) => (await eventosMes(ctx, validarMes(mes || mesHoje()))).map(({ pedidoId, complexidade, scores, ...e }: any) => e),
  listarOSMes: async (ctx, [mes]) => listarOS(ctx, validarMes(mes || mesHoje())),
  listarFuncionariosDistribuicaoCentral: async (ctx, [mes]) => { const { _pessoas, ...r } = await distribuicao(ctx, validarMes(mes || mesHoje())); return r; },
  getPercentualSupervisorComissaoCentral: async (ctx) => supervisor(ctx),
  fechamentoCentralObter: async (ctx, [mes]) => {
    const m = validarMes(mes), l = await sel(admin.from("central_fechamentos").select("*").eq("empresa_id", ctx.emp).eq("mes", m).maybeSingle());
    return l ? retornoFechamento(l) : { ok: true, fechado: false, mes: m };
  },
  fechamentoCentralSalvar: async (ctx, [mes, assinaturaEsperada]) => {
    await exigir(ctx, "rh.colaboradores.editar");
    const m = validarMes(mes, true);
    const existe = await sel(admin.from("central_fechamentos").select("id").eq("empresa_id", ctx.emp).eq("mes", m).maybeSingle());
    if (existe) throw new Error("Este mês já foi fechado.");
    const dados = await snapshot(ctx, m), nome = await nomeUsuario(ctx);
    if (assinaturaEsperada && assinaturaEsperada !== await assinaturaCalculo(dados)) throw new Error("O cálculo mudou desde a prévia. Atualize a apuração e revise os valores antes de fechar.");
    const id = `FC-${m}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
    const l = await sel(admin.from("central_fechamentos").insert({ id, empresa_id: ctx.emp, mes: m, fechado_por: nome, fechado_por_id: ctx.user.id, dados }).select().single());
    return retornoFechamento(l);
  },
  pagamentosBonusCentralObter: async (ctx, [ano]) => pagamentos(ctx, ano),
  pagamentosBonusCentralValidarSenha: async () => ({ ok: true }),
  pagamentosBonusCentralSalvar: async (ctx, [lancamentos, _senha, ano]) => {
    await exigir(ctx, "rh.colaboradores.editar");
    if (!Array.isArray(lancamentos) || !lancamentos.length) throw new Error("Nenhum valor alterado para salvar.");
    const validos: Record<string, string> = {};
    for (const f of await fechamentos(ctx)) {
      const d = f.dados || {};
      if (d.supervisorId || d.nomeSupervisor) validos[f.mes + "|SUP:" + (d.supervisorId || texto(d.nomeSupervisor))] = d.nomeSupervisor;
      [...(d.funcionariosEstofados || []), ...(d.funcionariosEstrutura || [])].forEach((x: any) => validos[f.mes + "|" + x.chave] = x.nome);
    }
    for (const l of lancamentos) {
      const mes = validarMes(l?.mes), chave = String(l?.chave || "").trim(), nome = validos[mes + "|" + chave];
      if (!nome) throw new Error("Pessoa não encontrada no fechamento de " + mes + ". Atualize o painel e tente novamente.");
      const bruto = l.valorPago;
      if (bruto === null || bruto === undefined || String(bruto).trim() === "") { await sel(admin.from("central_pagamentos").delete().eq("empresa_id", ctx.emp).eq("mes", mes).eq("chave", chave)); continue; }
      const v = Number(bruto); if (!isFinite(v) || v < 0) throw new Error("Valor pago inválido para " + nome + " em " + mes + ".");
      await sel(admin.from("central_pagamentos").upsert({ empresa_id: ctx.emp, mes, chave, valor_pago: r2(v), atualizado_em: new Date().toISOString(), atualizado_por: ctx.user.id }));
    }
    return pagamentos(ctx, ano);
  },
  premiacoesObter: async (ctx, [ano]) => premiacoes(ctx, ano),
  premiacoesValidarSenha: async () => ({ ok: true }),
  premiacoesSalvarItem: async (ctx, [item]) => {
    await exigir(ctx, "rh.colaboradores.editar");
    const d = item || {}, mes = String(d.mes || "").trim();
    if (!/^\d{4}-\d{2}$/.test(mes) || !ehMesPremiacao(mes)) throw new Error("Escolha um mês de premiação.");
    if (!await sel(admin.from("central_fechamentos").select("id").eq("empresa_id", ctx.emp).eq("mes", mes).maybeSingle())) throw new Error("Este mês ainda não foi fechado.");
    const chave = String(d.chave || "").trim(); if (!chave) throw new Error("Pessoa não informada.");
    const descricao = String(d.descricao || "").trim(); if (!descricao) throw new Error("Descreva o que foi comprado.");
    const valor = Number(d.valor); if (!isFinite(valor) || valor < 0) throw new Error("Valor inválido.");
    const dataCompra = String(d.dataCompra || "").trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(dataCompra)) throw new Error("Informe a data da compra.");
    let atual: any = null;
    if (d.id) { atual = await sel(admin.from("central_premiacoes").select("*").eq("empresa_id", ctx.emp).eq("id", d.id).maybeSingle()); if (!atual) throw new Error("Item não encontrado. Recarregue a página."); }
    const foto = (await enviarFoto(ctx, d.foto, mes)) || atual?.foto_url || null, fotoEntrega = (await enviarFoto(ctx, d.fotoEntrega, mes)) || atual?.foto_entrega_url || null;
    if (atual && atual.foto_url && atual.foto_url !== foto) await apagarFoto(atual.foto_url);
    if (atual && atual.foto_entrega_url && atual.foto_entrega_url !== fotoEntrega) await apagarFoto(atual.foto_entrega_url);
    const id = d.id || "PR-" + crypto.randomUUID().slice(0, 8).toUpperCase();
    await sel(admin.from("central_premiacoes").upsert({ id, empresa_id: ctx.emp, mes, chave, nome: String(d.nome || "").trim(), descricao, valor: r2(valor),
      foto_url: foto, foto_entrega_url: fotoEntrega, link: String(d.link || "").trim() || null, data_compra: dataCompra, atualizado_em: new Date().toISOString() }));
    return { ok: true, id };
  },
  premiacoesExcluirItem: async (ctx, [id]) => {
    await exigir(ctx, "rh.colaboradores.editar");
    const atual = await sel(admin.from("central_premiacoes").select("*").eq("empresa_id", ctx.emp).eq("id", String(id || "")).maybeSingle());
    if (!atual) throw new Error("Item não encontrado.");
    await sel(admin.from("central_premiacoes").delete().eq("id", atual.id));
    await apagarFoto(atual.foto_url); await apagarFoto(atual.foto_entrega_url);
    return { ok: true };
  },
  appEquipeListar: async (ctx) => ({ ok: true, link: "", pessoas: (await funcionarios(ctx.emp)).map((f: any) => ({ id: f.id, chave: "RH:" + f.id, nome: f.nome, setor: f.setor, cargo: f.cargo,
    grupo: f.equipe ? "OPERACOES" : /costura|forracao|estofados/.test(texto(f.setor)) ? "ESTOFADOS" : "ESTRUTURA", cpf: "", precisaCpf: false, temPin: f.temPin, fotoId: "", fotoUrl: f.fotoUrl })) }),
  danoCienciaFuncionarios: async (ctx, [equipe]) => {
    const k = texto(equipe); if (!["triagem", "carregamento", "montagem", "producao"].includes(k)) throw new Error("Equipe inválida");
    return (await funcionarios(ctx.emp)).filter((f: any) => f.equipe === k).map((f: any) => ({ id: f.id, nome: f.nome, temPin: f.temPin }));
  },
  danoCienciaResponder: async (ctx, [id, funcionarioId, pin, acao, justificativa, assinaturaVista]) => {
    if (!["confirmar", "contestar"].includes(acao)) throw new Error("Ação inválida");
    const dano = await acharDano(ctx, id);
    if (!assinaturaVista || assinaturaVista !== dano.ciencia.assinatura) throw new Error("Os dados deste dano foram alterados. Atualize a tabela e confira novamente antes de confirmar.");
    if (!dano.ciencia.equipe) throw new Error("Registro anterior à confirmação de ciência");
    return rpc("rh_dano_ciencia_salvar", { p_empresa: ctx.emp, p_ator: ctx.user.id, p_dados: { id: dano.id, equipe: dano.ciencia.equipe, assinatura: dano.ciencia.assinatura, funcionario_id: funcionarioId, pin: String(pin || ""), acao, justificativa: String(justificativa || "") } });
  },
  danoCienciaRevisar: async (ctx, [id, equipe, justificativa]) => {
    if (!await ctx.pode("configuracoes.permissoes.editar")) throw new Error("A revisão da atribuição deve ser feita por um administrador.");
    const k = texto(equipe); if (!["triagem", "carregamento", "montagem", "producao"].includes(k) || String(justificativa || "").trim().length < 5) throw new Error("Escolha a equipe e explique a revisão.");
    const dano = await acharDano(ctx, id);
    return rpc("rh_dano_ciencia_salvar", { p_empresa: ctx.emp, p_ator: ctx.user.id, p_dados: { id: dano.id, equipe: k, assinatura: dano.ciencia.assinatura || "revisado", acao: "reabrir", justificativa: String(justificativa) } });
  },
};
async function acharDano(ctx: any, id: any) {
  const r = await sel(admin.from("acervo_retornos").select("criado_em").eq("empresa_id", ctx.emp).eq("id", String(id || "")).maybeSingle());
  if (!r) throw new Error("Dano não encontrado.");
  const dano = (await danosMes(ctx, mesDe(r.criado_em))).find((d: any) => d.id === String(id));
  if (!dano) throw new Error("Dano não encontrado.");
  return dano;
}
async function exigir(ctx: Ctx, chave: string) { if (!await ctx.pode(chave)) throw new Error("Você não tem permissão para alterar a Central de Metas."); }
async function nomeUsuario(ctx: any) {
  const f = await sel(admin.from("funcionarios_acesso").select("nome").eq("id", ctx.user.id).maybeSingle());
  if (f?.nome) return f.nome;
  const u = await sel(admin.from("usuarios").select("nome").eq("id", ctx.user.id).maybeSingle()).catch(() => null);
  return u?.nome || ctx.user.email || "";
}
// Funções que os apps de campo chamam sem o login do sistema (sessão própria do Meu Bônus / App do Montador).
const PUBLICAS: Record<string, (a: any[]) => Promise<any>> = {
  equipeEntrar: async ([cpfInformado, pinInformado]) => {
    const cpf = String(cpfInformado || "").replace(/\D/g, ""), pin = String(pinInformado || "").replace(/\D/g, "");
    if (cpf.length !== 11) throw new Error("Digite o CPF completo (11 números).");
    if (pin.length !== 4) throw new Error("O PIN tem 4 números.");
    let f = await rpc("rh_equipe_cadastro", { p_cpf: await indice(cpf, "cpf") });
    if (!f) f = await rpc("rh_equipe_cadastro", { p_cpf: cpf });
    const ok = f && await rpc("rh_pin_conferir", { p_empresa: f.empresa_id, p_funcionario: f.id, p_pin: pin });
    if (!ok) { await new Promise((r) => setTimeout(r, 800)); throw new Error(f ? "PIN incorreto." : "CPF ou PIN incorreto. Se ainda não tem PIN, peça ao seu gestor."); }
    const s = await rpc("central_equipe_sessao", { p_empresa: f.empresa_id, p_funcionario: f.id });
    return { ok: true, token: s.token };
  },
  equipeSair: async ([token]) => { if (token) await rpc("central_equipe_sair", { p_token: String(token) }).catch(() => {}); return { ok: true }; },
  equipeExtrato: async ([token]) => extratoPorToken(token),
  equipeExtratoMontador: async ([token]) => extratoPorToken(token),
};
async function extratoPorToken(token: any) {
  let s;
  try { s = await rpc("central_sessao_funcionario", { p_token: String(token || "") }); } catch (e) { throw new Error(/SESSAO_EXPIRADA/.test(String(e)) ? "SESSAO_EXPIRADA" : String(e instanceof Error ? e.message : e)); }
  return extrato({ emp: s.empresa_id }, s.funcionario_id);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return responder({ error: "Método não permitido" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const fn = String(body.fn || ""), args = Array.isArray(body.args) ? body.args : [];
    if (PUBLICAS[fn]) return responder({ resultado: await PUBLICAS[fn](args) });
    const mural = FUNCOES_MURAL[fn], f = FUNCOES[fn] || mural;
    if (!f) return responder({ error: "Função não encontrada: " + fn }, 404);
    const authorization = req.headers.get("authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token) return responder({ error: "Entre no sistema para usar esta tela." }, 401);
    const { data: { user }, error } = await admin.auth.getUser(token);
    if (error || !user) return responder({ error: "Entre no sistema para usar esta tela." }, 401);
    if (await segundaEtapaPendente(authorization)) return responder({ error: MENSAGEM_2FA }, 403);
    let emp = String(body.empresa_id || "");
    const vinculos = await sel(admin.from("usuarios_empresas").select("empresa_id").eq("user_id", user.id));
    if (!emp) emp = vinculos?.[0]?.empresa_id || "";
    if (!emp || !(vinculos || []).some((v: any) => v.empresa_id === emp)) return responder({ error: "Sem acesso a esta empresa." }, 403);
    const pode = async (chave: string) => (await rpc("funcionario_pode", { p_empresa: emp, p_usuario: user.id, p_chave: chave })) === true;
    // O mural e a ciência de danos são da equipe toda (quem é da empresa); o resto da Central exige o RH.
    const ver = mural || fn.startsWith("danoCiencia") ? true : await pode("rh.colaboradores.visualizar");
    if (!ver) return responder({ error: "Sem permissão para a Central de Metas." }, 403);
    const comoUsuario = createClient(URL_SB, ANON, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: authorization } } });
    const ctx: Ctx = { emp, user, pode, comoUsuario, cfg: await lerConfig(emp) };
    ctx.podeAdmin = await pode("configuracoes.permissoes.editar");
    return responder({ resultado: await f(ctx, args) });
  } catch (e) {
    return responder({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
